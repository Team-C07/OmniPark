// TS-16 · Riavvio del sistema senza perdita di dati (NRF_AFF_3, NRF_PKG_1), docs/test/test_di_sistema.md §4.
// Uso: con l'app avviata da `docker compose up --build`, dalla cartella del repository:
//   node docs/test/ts16_riavvio.mjs .
// Confronta sessione, sosta, saldo e movimenti prima e dopo `docker compose down` + `docker compose up -d`.
import { execSync } from "node:child_process";

const REPO = process.argv[2] ?? ".";
const URL = "http://localhost:3000";
const TOKEN_SIM = "token-locale-di-prova"; // valore di prova di compose.yaml, solo locale
import { randomBytes, randomInt } from "node:crypto";
// Automobilista nuovo a ogni esecuzione: nessuna sosta precedente può interferire.
const ID = Date.now().toString(36);
const EMAIL = `ts16.${ID}@test.example`;
const PASSWORD = randomBytes(12).toString("hex") + "Aa1!";
const L = () => "ABCDEFGHJKLMNPRSTVWXY"[randomInt(21)];
const TARGA = `Z${L()}${String(randomInt(1000)).padStart(3, "0")}${L()}${L()}`;
// Stalli di Via Roma (Gragnano, a pagamento), non usati dagli altri casi di test.
const CANDIDATI = [10, 11, 12, 13];
const esiti = [];
let cookie = "";

const ora = () => new Date().toLocaleTimeString("it-IT", { timeZone: "Europe/Rome" });
function passo(n, descrizione, ok, dettaglio) {
  esiti.push({ n, descrizione, ok });
  console.log(`${ok ? "OK  " : "NO  "} ${n}. ${descrizione}${dettaglio ? " — " + dettaglio : ""}`);
}
async function api(metodo, percorso, corpo, intestazioni = {}) {
  const r = await fetch(URL + percorso, {
    method: metodo,
    headers: {
      ...(corpo ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...intestazioni,
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const testo = await r.text();
  let json = null;
  try {
    json = JSON.parse(testo);
  } catch {
    // risposta non JSON
  }
  return { status: r.status, json, headers: r.headers };
}
const rileva = (stallo) =>
  api(
    "POST",
    "/api/sensori/rilevazioni",
    { stallo, presenza: true, dataOra: new Date().toISOString() },
    { "x-simulatore-token": TOKEN_SIM },
  );
async function fotografia() {
  const io = await api("GET", "/api/auth/io");
  const wallet = await api("GET", "/api/wallet");
  const movimenti = await api("GET", "/api/wallet/movimenti");
  const soste = await api("GET", "/api/soste");
  return { io, wallet, movimenti, soste };
}
async function attendiApp() {
  for (let i = 0; i < 90; i++) {
    try {
      const r = await fetch(URL + "/api/health/db");
      if (r.ok) return true;
    } catch {
      // app non ancora pronta
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

console.log(`Inizio ${ora()}`);
// 1. Registrazione di un Automobilista nuovo (sessione aperta)
const accesso = await api("POST", "/api/auth/registrazione", {
  email: EMAIL,
  password: PASSWORD,
  targa: TARGA,
});
cookie = (accesso.headers.get("set-cookie") ?? "").split(";")[0];
passo(
  1,
  "Registrazione di un Automobilista nuovo",
  accesso.status === 201 && cookie !== "",
  `HTTP ${accesso.status}, ${EMAIL}, targa ${TARGA}`,
);

// 2. Ricarica di 5 €
const saldoIniziale = (await api("GET", "/api/wallet")).json?.saldo;
const ricarica = await api("POST", "/api/wallet/ricarica", { importo: 500 });
passo(
  2,
  "Ricarica di 5,00 €",
  ricarica.status === 200 && ricarica.json?.saldo === saldoIniziale + 500,
  `saldo da ${saldoIniziale} a ${ricarica.json?.saldo} centesimi, ore ${ora()}`,
);

// 3. Avvio di una sosta di 60 minuti su uno stallo reso Occupato
let sosta = null,
  stalloUsato = null;
for (const s of CANDIDATI) {
  const r = await rileva(s);
  if (r.json?.stato !== "OCCUPATO") {
    console.log(`     stallo ${s}: rilevazione → ${r.status} ${JSON.stringify(r.json)}`);
    continue;
  }
  const avvio = await api("POST", "/api/soste", { stallo: s, targa: TARGA, durata: 60 });
  if (avvio.status === 201) {
    sosta = { id: avvio.json.sosta };
    stalloUsato = s;
    break;
  }
  console.log(`     stallo ${s}: avvio → ${avvio.status} ${JSON.stringify(avvio.json)}`);
}
const prima = await fotografia();
const sostaPrima = prima.soste.json?.soste?.find((x) => x.id === sosta?.id);
passo(
  3,
  "Avvio e pagamento di una sosta di 60 minuti",
  !!sostaPrima && sostaPrima.stato === "ATTIVA",
  sostaPrima
    ? `stallo ${stalloUsato}, targa ${sostaPrima.targa}, scadenza ${sostaPrima.orarioDiScadenza}, pagamento ${sostaPrima.pagamento}, saldo ${prima.wallet.json?.saldo} centesimi, ore ${ora()}`
    : "nessuno stallo candidato disponibile",
);

// 4. Riavvio completo
console.log(`Riavvio ${ora()}: docker compose down, poi up -d`);
execSync("docker compose down", { cwd: REPO, stdio: "inherit" });
execSync("docker compose up -d", { cwd: REPO, stdio: "inherit" });
const pronta = await attendiApp();
passo(4, "docker compose down (senza -v) e up -d; GET /api/health/db ok", pronta, `ore ${ora()}`);

// 5-8. Verifiche dopo il riavvio, con la stessa sessione
const dopo = await fotografia();
passo(
  5,
  "Sessione ancora valida dopo il riavvio",
  dopo.io.status === 200,
  `GET /api/auth/io → HTTP ${dopo.io.status}`,
);
const sostaDopo = dopo.soste.json?.soste?.find((x) => x.id === sosta?.id);
passo(
  6,
  "Sosta ancora Attiva con la stessa scadenza",
  !!sostaDopo &&
    sostaDopo.stato === "ATTIVA" &&
    sostaDopo.orarioDiScadenza === sostaPrima?.orarioDiScadenza,
  sostaDopo
    ? `stato ${sostaDopo.stato}, scadenza ${sostaDopo.orarioDiScadenza}`
    : "sosta non trovata",
);
passo(
  7,
  "Saldo e movimenti invariati",
  dopo.wallet.json?.saldo === prima.wallet.json?.saldo &&
    JSON.stringify(dopo.movimenti.json?.movimenti) ===
      JSON.stringify(prima.movimenti.json?.movimenti),
  `saldo ${dopo.wallet.json?.saldo} centesimi, ${dopo.movimenti.json?.movimenti?.length} movimenti`,
);
const r16 = await rileva(16);
const stallo16 = await api("GET", "/api/stalli/16");
passo(
  8,
  "Rilevazione sullo stallo 16 registrata e letta dalla mappa",
  r16.status === 200 &&
    r16.json?.stato === "OCCUPATO" &&
    JSON.stringify(stallo16.json ?? {}).includes("OCCUPATO"),
  `POST → ${r16.json?.stato}, GET /api/stalli/16 → HTTP ${stallo16.status}`,
);

const ok = esiti.every((e) => e.ok);
console.log(
  `\nESITO TS-16: ${ok ? "superato" : "NON superato"} (${esiti.filter((e) => e.ok).length}/${esiti.length} passi), fine ${ora()}`,
);
process.exit(ok ? 0 : 1);
