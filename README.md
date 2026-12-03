# OmniPark

Prototipo di un servizio per la gestione della sosta urbana: mappa degli stalli in tempo reale, avvio e pagamento della sosta con wallet simulato, segnalazioni per gli Ausiliari del Traffico e gestione degli enti. Sensori IoT, telecamere ANPR e pagamenti sono simulati.

**Stack:** Next.js 16 · TypeScript · Tailwind CSS · PostgreSQL 17 · Leaflet con OpenStreetMap · Vitest · Playwright · Node.js 26.13.0

**Stato:** versione Beta dell'MVP. I requisiti a priorità Alta sono implementati e verificati; le funzionalità rinviate sono elencate in «Funzionalità non incluse».

## Avvio rapido

### Prerequisiti

| Strumento | Versione                                           |
| :-------- | :------------------------------------------------- |
| Git       | qualsiasi versione recente                         |
| Node.js   | 26.13.0, indicata in `.nvmrc` (con nvm: `nvm use`) |
| npm       | 11.x, incluso con Node.js 26                       |

### Installazione e avvio

```bash
git clone https://github.com/Team-C07/OmniPark.git
cd OmniPark
nvm use
npm ci
cp .env.example .env
# in .env: imposta DATABASE_URL, lascia OMNIPARK_AMBIENTE al valore segnaposto
npm run db:migrate
npm run dev
```

Su Windows (PowerShell) al posto di `cp` si usa `Copy-Item .env.example .env`. L'applicazione è su http://localhost:3000, dove si apre la pagina di benvenuto, e si arresta con `Ctrl + C`.

**Connessione al database.** Il database è PostgreSQL 17 su Neon. Lo sviluppo usa un unico database condiviso da tutto il team: il database `omnipark` del branch Neon `dev-teamc07`. La produzione è sul branch Neon `production`. L'applicazione e i comandi del database leggono la connessione solo da `DATABASE_URL`, nel file `.env`:

- usa la stringa **pooled** del branch `dev-teamc07` (host con `-pooler`);
- la stringa copiata da Neon termina con `?sslmode=require&channel_binding=require`: sostituiscila con `?sslmode=verify-full`;
- lascia `OMNIPARK_AMBIENTE` al valore segnaposto di `.env.example`, così `db:reset` resta bloccato.

I valori reali non sono nel repository e sono condivisi solo all'interno del team; le credenziali del database di produzione sono riservate. Il file `.env` è ignorato da Git e non va mai condiviso: nel repository c'è solo `.env.example`, con i nomi delle variabili e valori segnaposto. Lint, test e build non si collegano al database e non richiedono `DATABASE_URL`.

Questa configurazione vale per lo sviluppo in locale. Anteprime e produzione su Vercel usano database diversi: vedi «Ambienti e pubblicazione».

**Migrazioni.** `npm run db:migrate` applica in ordine i file di `src/persistence/migrations/` non ancora applicati e li registra nella tabella `registro_migrazioni`. Se il database è aggiornato non fa nulla e lo dice. Poiché il database di sviluppo è condiviso, `db:migrate` su di esso si esegue solo dal branch `main` aggiornato, quindi solo con migrazioni già integrate. Una migrazione nuova si prova prima sul database di test (vedi «Database di test»). Se il database condiviso si blocca, si esegue `db:reset` da `main`. Regole per i file:

- nome `NNNN_descrizione.sql`: 4 cifre da `0001`, descrizione in minuscolo con parole separate da `_`, versioni senza duplicati e successive all'ultima applicata;
- le migrazioni sono immutabili: una migrazione integrata nel `main` non si modifica, ogni cambiamento va in una nuova migrazione (il comando si blocca se il checksum di una migrazione applicata non corrisponde più al file);
- ogni file viene eseguito in una transazione insieme alla sua registrazione: non scrivere `BEGIN` o `COMMIT` nel file;
- le connessioni passano dal pooler di Neon in modalità transaction: niente stato di sessione, quindi niente `SET` fuori transazione (usa `SET LOCAL`), `LISTEN`/`NOTIFY` o `CREATE INDEX CONCURRENTLY`.

**Reset.** `npm run db:reset` elimina e ricrea lo schema `public` (con proprietario e privilegi predefiniti) e riapplica tutte le migrazioni: **tutti i dati del database vengono cancellati**, per tutto il team. Per questo `db:reset` si esegue solo dopo aver avvisato il team. Prima di agire il comando mostra host e nome del database. Parte solo se `OMNIPARK_AMBIENTE` vale `sviluppo` o `test`, e rifiuta comunque se è impostata `VERCEL_ENV` o se `NODE_ENV` vale `production`.

**Dati di esempio.** Il dataset dimostrativo è la migrazione `0002_dati_esempio.sql`: arriva con `db:migrate` ed è ricreato identico da `db:reset`, in tutti gli ambienti. Contiene tre enti (Gragnano, Fisciano, Baronissi) con aree, tariffe e 30 stalli su vie reali, un amministratore, cinque ausiliari (uno disattivato), cinque automobilisti con targhe e credito, e uno storico di soste, movimenti, verifiche e segnalazioni a date fisse. Non contiene soste in corso né stalli `Non disponibile`: li creano i simulatori e i test. Uno stallo senza rilevazioni da più di 60 secondi (RF_IOT_2) passa a `Sconosciuto` alla prima lettura successiva della mappa o delle soste, perché l'allineamento avviene a ogni lettura e non con un timer: gli stalli del dataset risultano quindi `Sconosciuti` finché il simulatore dei sensori non è attivo. Il comando `npm run sim:sensori -- --url <indirizzo> --casuale --quante 0` invia una rilevazione al secondo a tutti gli stalli a giro, quindi ognuno ne riceve una ogni 30 secondi circa. Uno stallo `Non disponibile` con una sosta in corso resta tale fino alla scadenza.

**Database di test.** I test sul database (`npm run test:db`) usano un database personale sul branch Neon `dev-teamc07`, con nome `omnipark_<nome>_test`, indicato nella variabile `DATABASE_URL_TEST` del file `.env` (stringa pooled con `sslmode=verify-full`, come `DATABASE_URL`). All'inizio di ogni file di test il database viene ricreato con schema e dati di esempio, e ogni test gira in una transazione annullata alla fine: i dati di sviluppo non vengono mai toccati. Il comando rifiuta di partire se `DATABASE_URL_TEST` manca, se il nome del database non finisce con `_test` o se indica lo stesso database di `DATABASE_URL`. `npm test` e la CI non usano il database.

**Credenziali dimostrative.** Valgono solo per i dati di esempio. La password dell'amministratore (`marco.esposito@omnipark.example`) non è pubblicata: è stata reimpostata dalla migrazione `0003_password_amministratore.sql`, che contiene solo l'hash, e non è scritta in nessun file del repository.

| Ruolo                    | Email                             | Ente      | Password                  |
| :----------------------- | :-------------------------------- | :-------- | :------------------------ |
| Ausiliario del Traffico  | `paolo.ferri@omnipark.example`    | Gragnano  | `Demo-Ausiliario-2026`    |
| Ausiliario del Traffico  | `sara.galli@omnipark.example`     | Gragnano  | `Demo-Ausiliario-2026`    |
| Ausiliario (disattivato) | `luca.russo@omnipark.example`     | Gragnano  | `Demo-Ausiliario-2026`    |
| Ausiliario del Traffico  | `anna.moretti@omnipark.example`   | Fisciano  | `Demo-Ausiliario-2026`    |
| Ausiliario del Traffico  | `giorgio.marino@omnipark.example` | Baronissi | `Demo-Ausiliario-2026`    |
| Automobilista            | `elena.bianchi@omnipark.example`  | —         | `Demo-Automobilista-2026` |
| Automobilista            | `marco.rossi@omnipark.example`    | —         | `Demo-Automobilista-2026` |
| Automobilista            | `luigi.verde@omnipark.example`    | —         | `Demo-Automobilista-2026` |
| Automobilista            | `giulia.romano@omnipark.example`  | —         | `Demo-Automobilista-2026` |
| Automobilista            | `davide.conte@omnipark.example`   | —         | `Demo-Automobilista-2026` |

### Avvio locale con Docker

Per provare OmniPark sul proprio computer senza account esterni né file `.env`: servono solo Git e Docker con Docker Compose (e Node.js 26 per i simulatori). Il rilascio su Vercel non cambia.

```bash
git clone https://github.com/Team-C07/OmniPark.git
cd OmniPark
docker compose up --build
```

`compose.yaml` avvia due servizi: `db` (PostgreSQL 17, dati in un volume persistente) e `app`, che attende il database, applica le migrazioni (schema, dati di esempio, password dell'amministratore) e avvia l'applicazione su http://localhost:3000. Si accede con le credenziali dimostrative della tabella qui sopra. Le credenziali del database e `SIMULATORE_TOKEN` in `compose.yaml` sono valori di prova solo per l'uso locale, diversi da quelli di Vercel.

| Operazione                      | Comando                        |
| :------------------------------ | :----------------------------- |
| avvio in background             | `docker compose up --build -d` |
| arresto (i dati restano)        | `docker compose down`          |
| azzeramento dei dati            | `docker compose down -v`       |
| riavvio della sola applicazione | `docker compose restart app`   |
| log dell'applicazione           | `docker compose logs app`      |

**Simulatori.** Si lanciano dal terminale come in sviluppo, con il token di prova e senza `.env` (in PowerShell: `$env:SIMULATORE_TOKEN="token-locale-di-prova"` e poi il comando `node`). Per esempio, il simulatore dei sensori che rende disponibili gli stalli del dataset:

```bash
SIMULATORE_TOKEN=token-locale-di-prova node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
  src/simulators/sensori.ts --url http://localhost:3000 --casuale --quante 0
```

Il simulatore ANPR si lancia allo stesso modo con `src/simulators/anpr.ts` e le sue opzioni (`--scenario <file>` o `--dataset <file>`). L'applicazione va aperta su `localhost`: il cookie di sessione è `Secure` e i browser lo accettano su HTTP solo per `localhost`, non dall'indirizzo di rete del computer.

## Comandi

| Comando                 | Cosa fa                                            |
| :---------------------- | :------------------------------------------------- |
| `npm run dev`           | avvia l'app in sviluppo                            |
| `npm run lint`          | analisi statica con ESLint                         |
| `npm run format`        | formatta i file con Prettier                       |
| `npm run format:check`  | controlla la formattazione                         |
| `npm test`              | esegue tutti i test una volta                      |
| `npm run test:watch`    | riesegue i test durante lo sviluppo                |
| `npm run test:coverage` | test con report di copertura in `coverage/`        |
| `npm run test:db`       | test sul database di test (`DATABASE_URL_TEST`)    |
| `npm run test:e2e`      | test end-to-end con Playwright                     |
| `npm run build`         | build di produzione                                |
| `npm start`             | avvia la build di produzione                       |
| `npm run db:migrate`    | applica le migrazioni non ancora applicate         |
| `npm run db:reset`      | ricrea lo schema e riapplica le migrazioni         |
| `npm run sim:sensori`   | simulatore dei sensori degli stalli                |
| `npm run sim:anpr`      | simulatore delle letture ANPR                      |
| `npm run misura:anpr`   | misura l'accuratezza dell'associazione targa-sosta |

**Test end-to-end.** Si eseguono sulla build di produzione: in un terminale `npm run build` e poi `npm start`, in un altro `npm run test:e2e`. Con `npm run dev` i ricaricamenti automatici fanno fallire i test. Le variabili richieste (token dei simulatori e password di prova) sono elencate in `docs/test/test_di_sistema.md` §2.

## Ambienti e pubblicazione

| Ambiente   | Dove gira                            | Database (Neon)                                                         | Quando si aggiorna                                         |
| :--------- | :----------------------------------- | :---------------------------------------------------------------------- | :--------------------------------------------------------- |
| Locale     | `npm run dev`                        | branch `dev-teamc07`, database `omnipark` (condiviso dal team)          | a mano, con `db:migrate` da `main`                         |
| Anteprima  | Vercel, un indirizzo per ogni branch | branch `preview`, database `omnipark` (condiviso da tutte le anteprime) | a ogni push su un branch diverso da `main`, con o senza PR |
| Produzione | Vercel, dominio del progetto         | branch `production`, database `omnipark`                                | a ogni merge nel `main`                                    |

La pubblicazione è automatica con l'integrazione Git di Vercel. A ogni push Vercel esegue `npm run db:migrate && npm run build` (`vercel.json`): prima applica le migrazioni al database dell'ambiente, poi compila. Se una migrazione fallisce, la build fallisce e il deploy non va online: resta quello precedente. Le funzioni girano nella regione `fra1` (Francoforte), vicina a Neon (`eu-central-1`). L'app GitHub di Vercel pubblica nella PR il link all'anteprima e lo stato della build. `db:reset` non gira mai su Vercel: la guardia lo rifiuta quando è impostata `VERCEL_ENV`.

Le anteprime sono aperte, senza login di Vercel, perché devono essere consultabili anche fuori dal team; i loro dati sono di prova e possono essere cancellati in qualsiasi momento.

Le stringhe di connessione di anteprima e produzione (pooled, con `sslmode=verify-full`) sono configurate nelle impostazioni del progetto su Vercel. Nel repository e nei segreti di GitHub non ci sono credenziali.

**Database delle anteprime condiviso.** Tutte le anteprime migrano lo stesso branch `preview`: anche un push senza PR crea un'anteprima e applica al branch `preview` le migrazioni del branch. Se le migrazioni di un branch non ancora integrato bloccano le build degli altri, nel log di build compare «Migrazione non riuscita» con uno di questi messaggi: «risulta applicata al database ma il file non esiste», «ha una versione inferiore all'ultima applicata» oppure «è stata modificata dopo essere stata applicata», seguito da un avviso sul database delle anteprime. In quel caso si ripristina il branch `preview` dal suo padre `production` dalla console di Neon e si rilancia la build (Redeploy). Il ripristino cancella i dati di prova delle anteprime.

## Come si lavora

1. Un branch per task, con la chiave Jira nel nome: `OMP-<numero>-<descrizione>`. Mai lavorare su `main`.
2. Commit con la chiave Jira: `OMP-<numero>: descrizione`.
3. Ogni modifica entra con una Pull Request verso `main`, compilata secondo il modello in `.github/pull_request_template.md`.
4. La CI (`.github/workflows/ci.yml`) esegue installazione, lint, formattazione, test e build su ogni Pull Request: si integra solo con la CI verde.
5. Il merge richiede l'approvazione di un revisore diverso dall'autore.
6. Credenziali e stringhe di connessione non vanno mai nel repository.

### Sviluppo con agenti di programmazione

- Le regole per gli agenti sono in `AGENTS.md`; Claude Code le legge tramite `CLAUDE.md`.
- L'agente propone un piano e attende l'approvazione prima di modificare file.
- I test si scrivono con l'agente `.claude/agents/tester.md` a partire dalle specifiche `docs/test/cp_<servizio>.md`, senza leggere l'implementazione.
- Prima di aprire una Pull Request, l'agente `.claude/agents/revisore.md` confronta le modifiche con i modelli ed elenca le differenze.
- `.claude/settings.json` blocca le operazioni su issue e Pull Request e chiede conferma prima di commit, push e installazione di pacchetti.

## Funzionalità non incluse

Queste funzionalità sono state analizzate ma rinviate a dopo l'MVP, per dedicare il tempo ai requisiti a priorità Alta e ai test.

| Funzionalità                              | Requisito                | Motivo                                                                      |
| :---------------------------------------- | :----------------------- | :-------------------------------------------------------------------------- |
| Stalli e aree preferiti                   | RF_STALLI_3, RF_STALLI_5 | Rinviati con CR_03: priorità Media, non necessari per gli obiettivi         |
| Fasce orarie nel calcolo della sosta      | NRF_LEG_1 (in parte)     | Rinviate con CR_03: l'importo segue tariffe ed esenzioni per tipo di stallo |
| Filtro degli stalli sulla mappa           | RF_STALLI_4              | Comodità non necessaria per dimostrare l'MVP                                |
| Notifica prima della scadenza             | RF_SOSTA_3               | Evoluzione; lo stato Scaduta è gestito (RF_SOSTA_7)                         |
| Stallo alternativo durante la navigazione | RF_NAV_2                 | Evoluzione della navigazione                                                |
| Modifica dei dati del profilo             | RF_AUTH_2                | Per l'MVP bastano registrazione, accesso e targhe                           |
| Segnalazioni per gli stalli di ricarica   | RF_ANPR_2                | Gli stalli di ricarica non rientrano nel perimetro del RAD                  |
| Nuove aree senza modificare il codice     | NRF_SUP_2                | Evoluzione del servizio verso altri Comuni                                  |

Gli altri requisiti rinviati (NRF_PER_1, NRF_PER_2, NRF_INT_1, NRF_AFF_1, NRF_SUP_1) riguardano aspetti non necessari per l'MVP o già coperti da altri requisiti.

## Documentazione

- Requisiti, casi d'uso e modelli di analisi: `docs/rad/` (indice dei requisiti in `docs/rad/requisiti.md`, tracciabilità in `docs/rad/tracciabilita.md`)
- Specifiche dei casi di test (category partition) e test di sistema: `docs/test/`
- Regole per gli agenti: `AGENTS.md`

## Struttura

```text
.claude/            agenti con contesto separato e permessi
.github/            CI e modello delle Pull Request
docs/rad/           specifica di analisi
docs/test/          specifiche dei casi di test e test di sistema
e2e/                test end-to-end con Playwright
public/             logo e icone
scripts/            misura dell'accuratezza ANPR (NRF_AFF_2)
src/app/            pagine e route API
src/presentation/   componenti dell'interfaccia
src/application/    logica dei casi d'uso, una cartella per sottosistema
src/persistence/    accesso ai dati (unico punto con SQL)
src/simulators/     simulatori di sensori, ANPR e pagamenti
src/lib/            funzioni di supporto condivise (tariffe)
src/proxy.ts        controllo degli accessi alle pagine per ruolo
Dockerfile          immagine dell'applicazione
compose.yaml        avvio locale con Docker (applicazione e database)
```
