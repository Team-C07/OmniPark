"use client";
// Pagina di benvenuto (OMP-73, issue #30): «/» senza sessione; con una sessione il proxy porta
// alla schermata iniziale del ruolo. Porta il prototipo approvato: città in prospettiva su
// canvas con radar, stalli, auto, percorsi e notifiche (tutto decorativo, aria-hidden), motto,
// nastro delle finalità e pannello di accesso e registrazione in un <dialog> nativo con dentro il
// boundary :SchermataAccesso (MU_1). Niente metadata: è una pagina client, vale il titolo del
// layout radice. Stili in globals.css (classi benvenuto-*), su un contenitore fisso e non su
// html/body (OMP-72). Con cacheComponents la pagina lasciata resta nel DOM nascosta da Activity:
// la pulizia degli effetti ferma il ciclo del canvas, i timer e i listener e chiude il dialog.
import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as EventoPuntatore,
  type ReactNode,
} from "react";
import { SchermataAccesso, type Vista } from "../presentation/SchermataAccesso.tsx";

// ---- Scena della città (canvas) ----

const N = 1500;
const C = N / 2;
const BLOCCO = 150;
const R_MAX = 640;
const COLORI = {
  libero: "#2fd08f",
  occupato: "#ff4d6d",
  disabili: "#4aa8ff",
  rosa: "#e15aa8",
} as const;
const VIE = [
  "Via Roma",
  "Corso Garibaldi",
  "Piazza Municipio",
  "Via Giovanni Paolo II",
  "Via dei Mille",
];

type Punto = [number, number];
type TipoStallo = "normale" | "disabili" | "rosa";
type StalloScena = {
  x: number;
  y: number;
  vert: boolean;
  tipo: TipoStallo;
  libero: boolean;
  f: number;
  prossimo: number;
  ang: number;
  visto: boolean;
};
type AutoScena = { vert: boolean; linea: number; pos: number; v: number };
type Anello = { x: number; y: number; r: number; c: string };
type Rotta = { s: StalloScena; pts: Punto[]; lung: number; t: number };

const POSTI_NOTIFICHE: readonly Punto[] = [
  [-30, -24],
  [28, -14],
  [-24, 10],
  [30, 14],
];

/** Mappa statica (isolati, edifici, strade luminose, anelli del radar), disegnata una volta. */
function disegnaMappa(strade: readonly number[]): HTMLCanvasElement {
  const base = document.createElement("canvas");
  base.width = base.height = N;
  const b = base.getContext("2d");
  if (!b) {
    return base;
  }
  b.fillStyle = "#041d29";
  b.fillRect(0, 0, N, N);
  for (let i = 0; i < strade.length - 1; i++) {
    for (let j = 0; j < strade.length - 1; j++) {
      const x = strade[i] + 14;
      const y = strade[j] + 14;
      const w = BLOCCO - 28;
      const h = BLOCCO - 28;
      b.fillStyle = (i * 7 + j * 3) % 5 === 0 ? "#0a3346" : "#072a3a";
      b.beginPath();
      b.roundRect(x, y, w, h, 10);
      b.fill();
      b.fillStyle = "rgba(13,97,120,.35)";
      for (let k = 0; k < 3; k++) {
        const bx = x + 8 + ((i * 13 + j * 29 + k * 41) % (w - 40));
        const by = y + 8 + ((i * 31 + j * 17 + k * 23) % (h - 40));
        b.beginPath();
        b.roundRect(bx, by, 22 + ((k * 9) % 14), 18 + ((k * 13) % 16), 3);
        b.fill();
      }
    }
  }
  const linee = (stile: string, larghezza: number) => {
    b.strokeStyle = stile;
    b.lineWidth = larghezza;
    for (const p of strade) {
      b.beginPath();
      b.moveTo(p, 0);
      b.lineTo(p, N);
      b.stroke();
      b.beginPath();
      b.moveTo(0, p);
      b.lineTo(N, p);
      b.stroke();
    }
  };
  b.shadowColor = "#0d6178";
  b.shadowBlur = 16;
  linee("rgba(46,140,170,.55)", 3);
  b.shadowBlur = 0;
  b.setLineDash([10, 14]);
  linee("rgba(234,244,246,.12)", 1);
  b.setLineDash([]);
  b.strokeStyle = "rgba(140,198,63,.10)";
  b.lineWidth = 1.5;
  for (let r = 120; r <= R_MAX; r += 130) {
    b.beginPath();
    b.arc(C, C, r, 0, Math.PI * 2);
    b.stroke();
  }
  return base;
}

type ElementiScena = {
  contenitore: HTMLElement;
  piano: HTMLElement;
  canvas: HTMLCanvasElement;
  notifiche: HTMLElement;
};

/**
 * Avvia la scena e restituisce la funzione che la ferma (cancelAnimationFrame, listener, timer,
 * notifiche). Con il movimento ridotto disegna un solo fotogramma e non avvia il ciclo.
 */
function avviaCitta(
  { contenitore, piano, canvas, notifiche }: ElementiScena,
  ridotto: boolean,
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return () => {};
  }
  canvas.width = canvas.height = N;
  const strade: number[] = [];
  for (let p = 0; p <= N; p += BLOCCO) {
    strade.push(p);
  }
  const base = disegnaMappa(strade);

  let seme = 7;
  const rnd = () => (seme = (seme * 16807) % 2147483647) / 2147483647;

  const stalli: StalloScena[] = [];
  for (const p of strade) {
    for (let q = BLOCCO; q < N - 20; q += BLOCCO) {
      for (const off of [-40, 40]) {
        if (rnd() < 0.45) {
          continue;
        }
        const vert = rnd() < 0.5;
        const x = vert ? p + (rnd() < 0.5 ? -9 : 9) : q + off;
        const y = vert ? q + off : p + (rnd() < 0.5 ? -9 : 9);
        const d = Math.hypot(x - C, y - C);
        if (d > R_MAX - 20 || d < 40) {
          continue;
        }
        const t = rnd();
        stalli.push({
          x,
          y,
          vert,
          tipo: t < 0.06 ? "disabili" : t < 0.1 ? "rosa" : "normale",
          libero: rnd() < 0.4,
          f: 0,
          prossimo: 2 + rnd() * 10,
          ang: Math.atan2(y - C, x - C),
          visto: false,
        });
      }
    }
  }
  const auto: AutoScena[] = [];
  for (let k = 0; k < 26; k++) {
    const vert = k % 2 === 0;
    const linea = strade[Math.floor(rnd() * strade.length)] + (rnd() < 0.5 ? -6 : 6);
    auto.push({ vert, linea, pos: rnd() * N, v: (60 + rnd() * 90) * (rnd() < 0.5 ? -1 : 1) });
  }
  const anelli: Anello[] = [];
  let rotta: Rotta | null = null;

  const timer = new Set<number>();
  function dopo(millisecondi: number, azione: () => void) {
    const id = window.setTimeout(() => {
      timer.delete(id);
      azione();
    }, millisecondi);
    timer.add(id);
  }

  function nuovaRotta(): Rotta | null {
    const liberi = stalli.filter((s) => {
      const d = Math.hypot(s.x - C, s.y - C);
      return s.libero && s.tipo === "normale" && d < 420 && d > 180;
    });
    if (liberi.length === 0) {
      return null;
    }
    const s = liberi[Math.floor(Math.random() * liberi.length)];
    const vicina = (v: number) =>
      strade.reduce((a, p) => (Math.abs(p - v) < Math.abs(a - v) ? p : a), strade[0]);
    const pts: Punto[] = s.vert
      ? [
          [C, C],
          [vicina(s.x), C],
          [vicina(s.x), s.y],
        ]
      : [
          [C, C],
          [C, vicina(s.y)],
          [s.x, vicina(s.y)],
        ];
    let lung = 0;
    for (let i = 1; i < pts.length; i++) {
      lung += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return { s, pts, lung, t: 0 };
  }

  let iNotifica = 0;
  function mostraNotifica(r: Rotta) {
    const dist = Math.round((Math.hypot(r.s.x - C, r.s.y - C) * 0.55) / 10) * 10;
    const varianti = [
      { c: COLORI.libero, t: "Stallo libero", s: `${dist} m · ${VIE[iNotifica % VIE.length]}` },
      { c: COLORI.disabili, t: "Posto riservato", s: "rispettato" },
      { c: COLORI.rosa, t: "Stallo rosa", s: "solo per chi ne ha diritto" },
      { c: COLORI.libero, t: "Percorso pronto", s: `${Math.max(1, Math.round(dist / 250))} min` },
    ];
    const v = iNotifica % 3 === 0 ? varianti[0] : varianti[iNotifica % 4];
    const el = document.createElement("div");
    el.className = "benvenuto-notifica";
    const pallino = document.createElement("i");
    pallino.style.color = v.c;
    pallino.style.background = v.c;
    const dettaglio = document.createElement("small");
    dettaglio.textContent = v.s;
    el.append(pallino, v.t, dettaglio);
    const stile = getComputedStyle(contenitore);
    const larghezza = window.innerWidth;
    const altezza = window.innerHeight;
    const cx = (parseFloat(stile.getPropertyValue("--benvenuto-cx")) / 100) * larghezza;
    const cy = (parseFloat(stile.getPropertyValue("--benvenuto-cy")) / 100) * altezza;
    const [ox, oy] = POSTI_NOTIFICHE[iNotifica % POSTI_NOTIFICHE.length];
    const u = Math.min(larghezza, altezza) / 100;
    const telefono = larghezza < 1024;
    const minX = telefono ? 110 : larghezza * 0.56;
    el.style.left = `${Math.min(larghezza - 120, Math.max(minX, cx + ox * u * (telefono ? 1 : 1.3)))}px`;
    el.style.top = `${cy + oy * u}px`;
    notifiche.appendChild(el);
    dopo(30, () => el.classList.add("vivo"));
    dopo(3200, () => {
      el.classList.remove("vivo");
      dopo(600, () => el.remove());
    });
    iNotifica++;
  }

  let ang = -Math.PI / 2;
  let tempo = 0;
  let prossimaRotta = 2.5;

  function disegna(dt: number) {
    if (!ctx) {
      return;
    }
    tempo += dt;
    ctx.drawImage(base, 0, 0);

    // auto con scia
    for (const a of auto) {
      a.pos += a.v * dt;
      if (a.pos > N + 60) a.pos = -60;
      if (a.pos < -60) a.pos = N + 60;
      const x = a.vert ? a.linea : a.pos;
      const y = a.vert ? a.pos : a.linea;
      const dir = Math.sign(a.v);
      const L = 46;
      const x2 = a.vert ? x : x - dir * L;
      const y2 = a.vert ? y - dir * L : y;
      const g = ctx.createLinearGradient(x2, y2, x, y);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(1, "rgba(220,245,255,.9)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, 7);
      ctx.fill();
    }

    // fascio del radar
    ang += dt * 1.25;
    if (typeof ctx.createConicGradient === "function") {
      const cg = ctx.createConicGradient(ang - 1.1, C, C);
      cg.addColorStop(0, "rgba(140,198,63,0)");
      cg.addColorStop(0.175, "rgba(140,198,63,.30)");
      cg.addColorStop(0.176, "rgba(140,198,63,0)");
      cg.addColorStop(1, "rgba(140,198,63,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(C, C, R_MAX, 0, 7);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(198,240,127,.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(C, C);
    ctx.lineTo(C + Math.cos(ang) * R_MAX, C + Math.sin(ang) * R_MAX);
    ctx.stroke();

    // stalli
    for (const s of stalli) {
      if (s.tipo === "normale") {
        s.prossimo -= dt;
        if (s.prossimo < 0) {
          s.libero = !s.libero;
          s.prossimo = 4 + Math.random() * 12;
          if (s.libero) anelli.push({ x: s.x, y: s.y, r: 6, c: COLORI.libero });
        }
      }
      s.f += ((s.libero ? 1 : 0) - s.f) * Math.min(1, dt * 4);
      const diff = (((ang - s.ang) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (diff < 0.08 && !s.visto) {
        s.visto = true;
        if (s.libero || s.tipo !== "normale") {
          anelli.push({
            x: s.x,
            y: s.y,
            r: 6,
            c: s.tipo === "normale" ? COLORI.libero : COLORI[s.tipo],
          });
        }
      }
      if (diff > 1) s.visto = false;
      const colore =
        s.tipo !== "normale" ? COLORI[s.tipo] : s.f > 0.5 ? COLORI.libero : COLORI.occupato;
      const lume =
        s.tipo !== "normale"
          ? 0.6 + 0.4 * Math.sin(tempo * 3 + s.x)
          : Math.max(0, 1 - diff * 1.2) * 0.9 + 0.35;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.shadowColor = colore;
      ctx.shadowBlur = 14 * lume;
      ctx.globalAlpha = Math.min(1, 0.55 + lume * 0.5);
      ctx.fillStyle = colore;
      ctx.beginPath();
      ctx.roundRect(s.vert ? -6 : -12, s.vert ? -12 : -6, s.vert ? 12 : 24, s.vert ? 24 : 12, 3);
      ctx.fill();
      ctx.restore();
    }

    // anelli che si espandono
    for (let i = anelli.length - 1; i >= 0; i--) {
      const a = anelli[i];
      a.r += dt * 70;
      const al = 1 - a.r / 60;
      if (al <= 0) {
        anelli.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = a.c;
      ctx.globalAlpha = al;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // rotta verso uno stallo libero
    prossimaRotta -= dt;
    if (!rotta && prossimaRotta < 0) {
      rotta = nuovaRotta();
      prossimaRotta = 6;
      if (rotta) mostraNotifica(rotta);
    }
    if (rotta) {
      rotta.t += dt;
      const avanz = Math.min(1, rotta.t / 1.6) * rotta.lung;
      ctx.save();
      ctx.strokeStyle = "#c6f07f";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "#8cc63f";
      ctx.shadowBlur = 20;
      ctx.globalAlpha = rotta.t > 4.5 ? Math.max(0, 1 - (rotta.t - 4.5) / 0.8) : 1;
      ctx.beginPath();
      ctx.moveTo(rotta.pts[0][0], rotta.pts[0][1]);
      let resto = avanz;
      let punta: Punto = rotta.pts[0];
      for (let i = 1; i < rotta.pts.length && resto > 0; i++) {
        const [x0, y0] = rotta.pts[i - 1];
        const [x1, y1] = rotta.pts[i];
        const l = Math.hypot(x1 - x0, y1 - y0);
        const k = Math.min(1, resto / l);
        punta = [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
        ctx.lineTo(punta[0], punta[1]);
        resto -= l;
      }
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "#fff";
      ctx.beginPath();
      ctx.arc(punta[0], punta[1], 7, 0, 7);
      ctx.fill();
      if (avanz >= rotta.lung) {
        const p = (rotta.t * 2) % 1;
        ctx.strokeStyle = "#c6f07f";
        ctx.globalAlpha *= 1 - p;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rotta.s.x, rotta.s.y, 10 + p * 40, 0, 7);
        ctx.stroke();
      }
      ctx.restore();
      if (rotta.t > 5.3) rotta = null;
    }

    // utente al centro
    const pul = (tempo * 0.9) % 1;
    ctx.fillStyle = "rgba(74,168,255,.25)";
    ctx.beginPath();
    ctx.arc(C, C, 14 + pul * 50, 0, 7);
    ctx.globalAlpha = 1 - pul;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(C, C, 11, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#4aa8ff";
    ctx.beginPath();
    ctx.arc(C, C, 7.5, 0, 7);
    ctx.fill();
  }

  if (ridotto) {
    disegna(0);
    return () => {};
  }

  let rz = 0;
  let mx = 0;
  let my = 0;
  let tmx = 0;
  let tmy = 0;
  let ultimo = performance.now();
  let idFotogramma = 0;

  function ciclo(t: number) {
    const dt = Math.min(0.05, (t - ultimo) / 1000);
    ultimo = t;
    disegna(dt);
    rz += dt * 2.2;
    mx += (tmx - mx) * 0.05;
    my += (tmy - my) * 0.05;
    piano.style.setProperty("--rz", `${rz + mx * 12}deg`);
    piano.style.setProperty("--tx", `${56 + my * 8}deg`);
    idFotogramma = requestAnimationFrame(ciclo);
  }
  function avvia() {
    cancelAnimationFrame(idFotogramma);
    idFotogramma = requestAnimationFrame((t) => {
      ultimo = t;
      ciclo(t);
    });
  }
  const suPuntatore = (evento: PointerEvent) => {
    if (evento.pointerType !== "mouse") return;
    tmx = evento.clientX / window.innerWidth - 0.5;
    tmy = evento.clientY / window.innerHeight - 0.5;
  };
  const suVisibilita = () => {
    if (document.hidden) {
      cancelAnimationFrame(idFotogramma);
    } else {
      avvia();
    }
  };
  window.addEventListener("pointermove", suPuntatore);
  document.addEventListener("visibilitychange", suVisibilita);
  avvia();

  return () => {
    cancelAnimationFrame(idFotogramma);
    window.removeEventListener("pointermove", suPuntatore);
    document.removeEventListener("visibilitychange", suVisibilita);
    timer.forEach((id) => window.clearTimeout(id));
    timer.clear();
    notifiche.replaceChildren();
  };
}

function movimentoRidotto(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---- Nastro delle finalità ----

const FINALITA: readonly { testo: string; colore: string; icona: ReactNode }[] = [
  {
    testo: "Meno traffico parassita",
    colore: "#8cc63f",
    icona: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  },
  {
    testo: "Aria più pulita",
    colore: "#5fd3a5",
    icona: (
      <>
        <path d="M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16Z" />
        <path d="M4 21c4-6 7-9 11-11" />
      </>
    ),
  },
  {
    testo: "Stalli per disabili rispettati",
    colore: "#7cc0ff",
    icona: (
      <>
        <circle cx="12" cy="4" r="2" />
        <path d="M12 7v6h5l2 6M8 10a6 6 0 1 0 7 8" />
      </>
    ),
  },
  {
    testo: "Stalli rosa per le future mamme",
    colore: "#f08cc4",
    icona: <path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11Z" />,
  },
  {
    testo: "Paghi la sosta dal telefono",
    colore: "#8cc63f",
    icona: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10h18M7 15h3" />
      </>
    ),
  },
];

function VociNastro({ copia }: { copia: boolean }) {
  return FINALITA.map(({ testo, colore, icona }) => (
    <li key={`${copia ? "copia-" : ""}${testo}`} aria-hidden={copia || undefined}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke={colore}
        strokeWidth="2"
        strokeLinecap="round"
      >
        {icona}
      </svg>
      {testo}
    </li>
  ));
}

// ---- Pannello di accesso e registrazione ----

/** Prefisso degli id dei campi: /accesso può restare nascosta nel DOM con i suoi id. */
const PREFISSO = "benvenuto-";
const VISTE: readonly Vista[] = ["accesso", "registrazione"];
const SOGLIA_TRASCINAMENTO = 120;
const VELOCITA_CHIUSURA = 0.5;

export default function PaginaBenvenuto() {
  const contenitore = useRef<HTMLDivElement>(null);
  const piano = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const notifiche = useRef<HTMLDivElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const foglio = useRef<HTMLDivElement>(null);
  const origine = useRef<HTMLButtonElement | null>(null);
  const trascinamento = useRef<{ y0: number; dy: number; t0: number } | null>(null);
  const timerPannello = useRef<Set<number>>(new Set());
  const [pronto, setPronto] = useState(false);
  const [aperto, setAperto] = useState(false);
  const [vista, setVista] = useState<Vista>("accesso");
  const [nastroFermo, setNastroFermo] = useState(false);

  // Scena e ingresso; la pulizia ferma tutto quando Activity nasconde la pagina.
  useEffect(() => {
    const elementi = {
      contenitore: contenitore.current,
      piano: piano.current,
      canvas: canvas.current,
      notifiche: notifiche.current,
    };
    if (!elementi.contenitore || !elementi.piano || !elementi.canvas || !elementi.notifiche) {
      return;
    }
    const ferma = avviaCitta(
      {
        contenitore: elementi.contenitore,
        piano: elementi.piano,
        canvas: elementi.canvas,
        notifiche: elementi.notifiche,
      },
      movimentoRidotto(),
    );
    const idPronto = requestAnimationFrame(() => setPronto(true));
    return () => {
      cancelAnimationFrame(idPronto);
      ferma();
    };
  }, []);

  // Un dialog modale rimasto aperto nella pagina nascosta renderebbe inerte la pagina successiva.
  useEffect(() => {
    const elemento = dialogo.current;
    const timer = timerPannello.current;
    return () => {
      timer.forEach((id) => window.clearTimeout(id));
      timer.clear();
      if (elemento?.open) {
        elemento.close();
      }
    };
  }, []);

  function programma(millisecondi: number, azione: () => void) {
    const timer = timerPannello.current;
    const id = window.setTimeout(() => {
      timer.delete(id);
      azione();
    }, millisecondi);
    timer.add(id);
  }

  function fuocoSulPrimoCampo(verso: Vista, millisecondi: number) {
    programma(millisecondi, () => document.getElementById(`${PREFISSO}${verso}-email`)?.focus());
  }

  function apri(verso: Vista, evento: MouseEvent<HTMLButtonElement>) {
    origine.current = evento.currentTarget;
    setVista(verso);
    dialogo.current?.showModal();
    requestAnimationFrame(() => setAperto(true));
    fuocoSulPrimoCampo(verso, 250);
  }

  /** Chiusura animata: il foglio scende, poi dialog.close(); il resto lo fa onClose. */
  function chiudi() {
    setAperto(false);
    if (foglio.current) {
      foglio.current.style.transform = "";
    }
    programma(movimentoRidotto() ? 0 : 380, () => dialogo.current?.close());
  }

  /** Ripiego per ogni chiusura (anche quella forzata dal browser): stato pulito e focus di ritorno. */
  function suChiusura() {
    setAperto(false);
    if (foglio.current) {
      foglio.current.style.transform = "";
      foglio.current.style.transition = "";
    }
    origine.current?.focus();
  }

  /** Cambio di vista dai link del form: la vista cambia e il focus va sul primo campo. */
  function cambiaVistaDalForm(verso: Vista) {
    setVista(verso);
    fuocoSulPrimoCampo(verso, 0);
  }

  function suTastoScheda(evento: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(evento.key)) {
      return;
    }
    evento.preventDefault();
    const verso: Vista =
      evento.key === "Home"
        ? "accesso"
        : evento.key === "End"
          ? "registrazione"
          : vista === "accesso"
            ? "registrazione"
            : "accesso";
    setVista(verso);
    document.getElementById(`benvenuto-scheda-${verso}`)?.focus();
  }

  function iniziaTrascinamento(evento: EventoPuntatore<HTMLSpanElement>) {
    trascinamento.current = { y0: evento.clientY, dy: 0, t0: performance.now() };
    evento.currentTarget.setPointerCapture(evento.pointerId);
    if (foglio.current) {
      foglio.current.style.transition = "none";
    }
  }

  function trascina(evento: EventoPuntatore<HTMLSpanElement>) {
    const stato = trascinamento.current;
    if (!stato || !foglio.current) {
      return;
    }
    stato.dy = Math.max(0, evento.clientY - stato.y0);
    foglio.current.style.transform = `translateY(${stato.dy}px)`;
  }

  function fineTrascinamento() {
    const stato = trascinamento.current;
    trascinamento.current = null;
    if (!stato || !foglio.current) {
      return;
    }
    foglio.current.style.transition = "";
    const velocita = stato.dy / Math.max(1, performance.now() - stato.t0);
    if (stato.dy > SOGLIA_TRASCINAMENTO || velocita > VELOCITA_CHIUSURA) {
      chiudi();
    } else {
      foglio.current.style.transform = "";
    }
  }

  const registrazione = vista === "registrazione";
  return (
    <div ref={contenitore} className={`benvenuto${pronto ? " benvenuto-pronto" : ""}`}>
      <a href="#contenuto-benvenuto" className="salta-al-contenuto">
        Salta al contenuto
      </a>

      <div className="benvenuto-scena" aria-hidden="true">
        <div ref={piano} className="benvenuto-piano">
          <canvas ref={canvas} />
        </div>
      </div>
      <div className="benvenuto-velo" aria-hidden="true" />
      <div className="benvenuto-grana" aria-hidden="true" />
      <div className="benvenuto-pin" aria-hidden="true">
        <div className="benvenuto-ombra" />
        <svg className="benvenuto-goccia" viewBox="0 0 46 58">
          <defs>
            <linearGradient id="benvenuto-goccia-colore" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#c6f07f" />
              <stop offset="1" stopColor="#5fbf6a" />
            </linearGradient>
          </defs>
          <path
            d="M23 57C23 57 2 35 2 21.5A21 21 0 0 1 44 21.5C44 35 23 57 23 57Z"
            fill="url(#benvenuto-goccia-colore)"
          />
          <text
            x="23"
            y="29"
            textAnchor="middle"
            fontFamily="system-ui,sans-serif"
            fontWeight="900"
            fontSize="20"
            fill="#062a3a"
          >
            P
          </text>
        </svg>
      </div>
      <div ref={notifiche} aria-hidden="true" />

      <header className="benvenuto-testata">
        <p className="benvenuto-marchio">
          <Image src="/logo.png" alt="" width={34} height={34} fetchPriority="high" />
          OmniPark
        </p>
        <div className="benvenuto-live" aria-hidden="true">
          <i />
          Live
        </div>
      </header>

      <main id="contenuto-benvenuto" tabIndex={-1} className="benvenuto-contenuto">
        <h1 className="benvenuto-motto" aria-label="Trova posto. Libera la città.">
          <span className="benvenuto-riga" aria-hidden="true">
            <span className="benvenuto-parola" style={{ transitionDelay: "0.5s" }}>
              Trova
            </span>{" "}
            <span className="benvenuto-parola" style={{ transitionDelay: "0.62s" }}>
              posto.
            </span>
          </span>
          <span className="benvenuto-riga" aria-hidden="true">
            <span className="benvenuto-parola benvenuto-luce" style={{ transitionDelay: "0.8s" }}>
              Libera
            </span>{" "}
            <span className="benvenuto-parola benvenuto-luce" style={{ transitionDelay: "0.92s" }}>
              la
            </span>{" "}
            <span className="benvenuto-parola benvenuto-luce" style={{ transitionDelay: "1.04s" }}>
              città.
            </span>
          </span>
        </h1>
        <p className="benvenuto-sotto benvenuto-comparsa" style={{ transitionDelay: "1.3s" }}>
          Gli stalli liberi in tempo reale, sul tuo telefono. Meno giri a vuoto, meno smog, e i
          posti riservati restano a chi ne ha diritto.
        </p>

        {/* WCAG 2.2.2: il nastro si ferma con il mouse, con il focus e con un tocco (toggle). */}
        <div
          className="benvenuto-nastro benvenuto-comparsa"
          style={{ transitionDelay: "1.5s" }}
          role="group"
          aria-label="Perché OmniPark, tocca per fermare"
          tabIndex={0}
          data-fermo={nastroFermo || undefined}
          onClick={() => setNastroFermo((fermo) => !fermo)}
        >
          <div className="benvenuto-nastro-fascia">
            <ul aria-label="Perché OmniPark">
              <VociNastro copia={false} />
              <VociNastro copia />
            </ul>
          </div>
        </div>

        <div className="benvenuto-azioni benvenuto-comparsa" style={{ transitionDelay: "1.7s" }}>
          <button
            type="button"
            className="benvenuto-cta benvenuto-cta-primo"
            onClick={(evento) => apri("accesso", evento)}
          >
            <span className="benvenuto-bagliore" aria-hidden="true" />
            Accedi
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="benvenuto-cta benvenuto-cta-secondo"
            onClick={(evento) => apri("registrazione", evento)}
          >
            Crea un account
          </button>
        </div>
      </main>

      <dialog
        ref={dialogo}
        aria-labelledby="benvenuto-titolo-pannello"
        className={`benvenuto-pannello${aperto ? " aperto" : ""}`}
        onCancel={(evento) => {
          evento.preventDefault();
          chiudi();
        }}
        onClose={suChiusura}
        onClick={(evento) => {
          if (evento.target === evento.currentTarget) {
            chiudi();
          }
        }}
      >
        <div ref={foglio} className="benvenuto-foglio">
          <span
            className="benvenuto-maniglia"
            aria-hidden="true"
            onPointerDown={iniziaTrascinamento}
            onPointerMove={trascina}
            onPointerUp={fineTrascinamento}
            onPointerCancel={fineTrascinamento}
          />
          <div className="benvenuto-testa">
            <h2 id="benvenuto-titolo-pannello">
              {registrazione ? "Crea il tuo account" : "Bentornato"}
            </h2>
            <button type="button" className="benvenuto-chiudi" onClick={chiudi}>
              Chiudi
            </button>
          </div>
          <div
            className="benvenuto-schede"
            data-vista={vista}
            role="tablist"
            aria-label="Accesso o registrazione"
          >
            <span className="benvenuto-cursore" aria-hidden="true" />
            {VISTE.map((voce) => (
              <button
                key={voce}
                type="button"
                role="tab"
                id={`benvenuto-scheda-${voce}`}
                aria-selected={vista === voce}
                aria-controls="benvenuto-modulo"
                tabIndex={vista === voce ? 0 : -1}
                onClick={() => setVista(voce)}
                onKeyDown={suTastoScheda}
              >
                {voce === "accesso" ? "Accedi" : "Registrati"}
              </button>
            ))}
          </div>
          <div
            id="benvenuto-modulo"
            role="tabpanel"
            aria-labelledby={`benvenuto-scheda-${vista}`}
            className="benvenuto-modulo"
          >
            {registrazione ? (
              <p className="text-base text-slate-700">
                Crea il tuo account da Automobilista con email, password e la targa del tuo veicolo.
              </p>
            ) : null}
            <SchermataAccesso
              key={vista}
              vista={vista}
              prefissoId={PREFISSO}
              onCambiaVista={cambiaVistaDalForm}
            />
          </div>
        </div>
      </dialog>
    </div>
  );
}
