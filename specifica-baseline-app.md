# Baseline riusabile — mattoni dell'app da replicare in altre applicazioni

> **Scopo.** Questo documento è il catalogo di ciò che in Decobrands CRM è **riusabile
> per generare altre app**: stack, componenti, funzioni, processi, convenzioni. È la sorgente
> di verità da cui si costruisce una skill Claude Code / OpenCode che, dati questi mattoni,
> imposta una nuova applicazione aziendale con la stessa ossatura. Comprende anche le **skill
> usate nel progetto** e il **modo di lavorare degli agenti** (orchestrazione Claude Code +
> esecuzione DeepSeek), che sono parte del "come si lavora" da replicare.
>
> **Cosa NON c'è qui.** Tutta la logica di business (provvigioni, bollettini, liquidazioni,
> incassi, pratiche, fornitori/subagenti, Integra, vendita diretta) è **esclusa**. I processi
> che ne derivano (ingestione documenti, riconciliazione, esportazione, BI) sono citati solo
> come **pattern astratti**, senza la logica specifica.
>
> **Dove sta il codice.** La sorgente di verità è la cartella `app/` (Next.js + NestJS), unica
> che va in produzione. Il prototipo `prototipo-alternativo/` è solo il riferimento d'aspetto e
> non va replicato: i mattoni veri sono in `app/`. I percorsi citati sono relativi alla radice.

---

## 1. Visione d'insieme

L'app è un portale aziendale a **due processi** dietro un proxy:

```
Browser ── Caddy (8082) ──┬─ frontend  Next.js 16 + React 19 + TS   (127.0.0.1:8001)
                          └─ backend   NestJS 11 + Prisma 7 + PG    (127.0.0.1:8002, prefisso /api)
```

- Il frontend fa **solo rendering e scelte dell'utente**; ogni calcolo e controllo sta sul backend.
- Il backend è **l'unica fonte di verità**: il browser non invia mai valori calcolati.
- Un **registro eventi unico** nel database è il punto di passaggio di ogni operazione e di ogni anomalia.
- Lo stile (`stile.css`, Public Sans, niente framework CSS) è una **copia del prototipo** e vive in
  `app/frontend/app/stile/`; si cambia nel prototipo e si ricopia.

---

## 2. Strato A — Stack & runtime

### 2.1 Versioni esatte (da `package.json`)

| Pezzo | Versione | Nota |
|---|---|---|
| Node.js | `>=24.15 <25` | unico runtime, due processi |
| Next.js | `16.2.9` | App Router |
| React / React DOM | `19.2.4` | usa `use()` di React 19 al posto di `useContext` |
| NestJS (core/common/express) | `11.1.26` | + `@nestjs/config`, `schedule`, `throttler` |
| Prisma + adapter-pg | `7.8.0` | PostgreSQL |
| TypeScript | `5.9.3` | |
| chart.js | `4.4.4` | grafici |
| exceljs | `4.4.0` | export Excel |
| pdfjs-dist | `6.5.438` | anteprima PDF nel browser |
| express-session + connect-pg-simple | `1.19.0` / `10.0.0` | sessioni su PostgreSQL |
| helmet | `8.2.0` | intestazioni di sicurezza |
| nodemailer | `^7.0.10` | posta in uscita |
| imapflow + mailparser | `^2.10.2` / `^3.14.2` | lettura casella IMAP |
| pg | `8.21.0` | driver |
| class-validator / class-transformer | `0.15.1` / `0.5.1` | validazione DTO |
| jest + supertest + ts-jest | `30.4.2` / `7.2.2` / `29.4.11` | prove backend |

### 2.2 Processi e porte

- Frontend e backend ascoltano **solo su 127.0.0.1** (8001 e 8002); dall'esterno si passa da Caddy.
- Backend: prefisso globale `api` (`app.setGlobalPrefix('api')`); il frontend chiama `/api/…` e
  Caddy (o Next) inoltra alla 8002.
- Backend parte **solo con `NODE_ENV` esplicito** (`development` | `test` | `production`), vedi
  `controllaAmbiente()` in `app/backend/src/main.ts`.

### 2.3 Deploy (Caddy, due processi, checkout sparso)

- `app/deploy/Caddyfile`: `Strict-Transport-Security`, niente `trusted_proxies` (Caddy riscrive
  `X-Forwarded-For` con l'IP vero), timeout 190 s per il PDF (LibreOffice).
- `app/avvia.bat` (sviluppo) e `app/avvia-esercizio.bat` (esercizio, Caddy compreso).
- Pubblicazione con **sparse checkout**: sul server arriva solo `app/` (`--filter=blob:none`,
  `--no-cone`, `sparse-checkout set "app/"`).
- `app/deploy/deploy.cmd` (aggiornamento con backup e ritorno indietro) o `pubblica.bat` (git pull +
  `npm ci` + migrazioni + build).
- **Manutenzione con preavviso** (D-217): `deploy.cmd` scrive `manutenzione/stato.json`
  (`{"fase":"preavviso","tra_minuti":N}` poi `{"fase":"manutenzione"}`), servito da Caddy; il
  frontend lo legge con `lib/manutenzione.ts` e mostra un countdown in barra.

### 2.4 Configurazione (`backend/.env`)

Segreti e parametri stanno in `.env` (`backend/.env.example` come modello). Chiavi principali:
`DATABASE_URL`, `SESSION_SECRET`, `SEGRETI_CHIAVE` (cifratura segreti), `DOCUMENTI_DIR`, `SOFFICE`
(LibreOffice), `SMTP_*` (posta), `PONTE_URL` (viste Integra), `TENTATIVI*` (limiti). In
`production` i segreti devono essere **nuovi e ≥ 32 caratteri** o il backend non parte.

---

## 3. Strato B — Backend riusabile (NestJS)

### 3.1 Bootstrap e sicurezza — `app/backend/src/main.ts`

Funzione `configura(app)` esportata e riusata anche nelle prove (supertest). Contiene, in un solo
posto:

- `helmet()`.
- **Sessioni sul server** (`express-session` + `connect-pg-simple`, tabella `sessioni`): nel cookie
  solo l'id firmato; `httpOnly`, `sameSite:'lax'`, `secure` calcolato da `APP_URL`/`NODE_ENV`,
  `rolling:true`, durata 30 giorni; `saveUninitialized:false`.
- **CSRF**: chi ha una sessione manda `x-csrf-token` (ricevuto da `/api/accesso/io`) su ogni
  richiesta che modifica; senza sessione si accetta solo JSON (login CSRF bloccato dal preflight).
- **ValidationPipe globale** con `whitelist:true` e `forbidNonWhitelisted:true`: il server accetta
  solo i campi dichiarati nei DTO.
- `controllaAmbiente()`: blocca l'avvio senza `NODE_ENV` e, in produzione, con segreti d'esempio.

### 3.2 Modulo e guard globali — `app/backend/src/app.module.ts`

- `APP_GUARD` → `AccessoGuard`: su **tutte** le rotte, permesso dichiarato o negata.
- `APP_FILTER` → `ErroriFilter` (con Prisma iniettato, scrive nel registro).
- `ThrottlerModule` con limiti per persona, per IP e per caricamenti (`limiti()`); `ScheduleModule`
  per i lavori notturni.
- `SaluteController` (`GET /api/salute`) pubblico: risponde `SELECT 1`, serve a Caddy e all'avvio.
- Ogni area è un controller con file proprio; `IntegraService`, `CasellaService`, `LetturaService`,
  `EventiService`, `SistemaService`, `PuliziaRegistro` sono **provider** (servizi).

### 3.3 Accesso e permessi — `app/backend/src/accesso.ts` (il cuore riusabile)

Modello **ruolo di Sistema + livelli per area**, dichiarativo:

- `RUOLI = ['superutente','amministratore','utente']`, `AREE`, `LIVELLI = ['lettura','operatore','responsabile']`
  (ogni livello comprende i precedenti).
- `PERMESSI`: mappa `'area.permesso' → { area, testo, ruoli?/minimo? }`. Ogni permesso ha una
  descrizione leggibile (serve per l'interfaccia).
- `permessiDi(ruolo, livelli)` calcola i permessi effettivi; il superutente ha tutto.
- `Richiede(permesso)` e `Pubblica()` sono **decorator** (`SetMetadata`) che dichiarano cosa serve
  a ogni rotta; `AncheProvvisoria()` apre una rotta anche a chi ha ancora la password provvisoria.
- `AccessoGuard`: rilegge l'utente dal database **a ogni richiesta** (solo l'id in sessione),
  applica timeout di inattività e durata massima, gestisce la "sessione sostituita" e il cambio
  password obbligatorio, registra gli accessi negati.
- `AccessoController`: `GET /io` (chi sono e cosa posso fare: barra e pagine si costruiscono da
  qui), `POST /entra`, `POST /esci`, `POST /password`, `POST /dimenticata`, `POST /reimposta`,
  `PUT /profilo` (pagina d'ingresso per area, validata dal server).
- **Dettagli riusabili**: una sola sessione per utente (le altre marcate `sostituita`); link di
  reset monouso con impronta SHA-256 e scadenza 1 ora; `TentativiGuard` (per persona, non solo per
  IP); password provvisoria da cambiare al primo accesso; risposta "sempre uguale" alla
  dimenticata per non rivelare le email registrate.

### 3.4 Registro eventi e anomalie — `app/backend/src/registro.ts`

- Un solo helper `logEvent(db, evento, contesto)`; `logEventSicuro` per gli eventi senza
  transazione (il log non fa mai fallire l'operazione).
- Ogni evento è `tipo.azione` (es. `auth.login`, `crud.update`); il **dettaglio è JSON con schema
  per codice** dichiarato in `SCHEMI` (le chiavi obbligatorie). Un codice non dichiarato è un errore.
- `Contesto` (utente, sessione, IP) viene **dalla richiesta, mai dal corpo**.
- `apriAnomalia` / `chiudiAnomalia`: una riga aperta per `servizio/codice/chiave`, con
  `INSERT … ON CONFLICT` per non duplicare; si chiude quando il problema sparisce.
- `pulisciRegistro`: conservazione a tempo (eventi `info` 12 mesi, resto 36), in transazione.

### 3.5 Filtro errori — `app/backend/src/errori.filter.ts`

- I **4xx** tornano con il loro messaggio; i **5xx** con un codice `operazione_id` che è l'id
  dell'evento `errore.error` nel registro (nessun dettaglio interno al browser).
- I messaggi di validazione del ValidationPipe (in inglese) sono **tradotti in italiano** con il
  nome del campo; mai i valori inviati nel log.
- Il 429 del throttler torna in italiano.

### 3.6 Prisma — `app/backend/src/prisma.service.ts`

- `PrismaService` estende `PrismaClient` con `@prisma/adapter-pg` e **sessione UTC**
  (`options: '-c TimeZone=UTC'`); le date di lavoro si calcolano sempre con `Europe/Rome`.
- `PrismaModule` è `@Global()`: il servizio si inietta ovunque senza importare il modulo.
- Vincoli che Prisma non esprime (CHECK, indici parziali, trigger) stanno nelle **migrazioni SQL**
  (`app/backend/prisma/migrations/`).

### 3.7 Segreti e password

- `segreto.ts`: cifratura **AES-256-GCM** dei segreti salvati nelle Impostazioni; chiave = SHA-256
  di `SEGRETI_CHIAVE`. Le API restituiscono solo `impostata`, mai il valore.
- `password.ts`: `cifra` (hash) / `verifica` / `provvisoria` (generazione), con `MINIMO`/`MASSIMO`.

### 3.8 Posta in uscita — `app/backend/src/posta.ts`

- `invia` con nodemailer; **mai lancia** (un invio fallito apre l'anomalia, non ferma l'operazione);
  si chiama sempre **dopo il commit**.
- `modelloMail`: email HTML con stile dell'app, **stili in linea**, logo allegato (`cid:`), testo
  semplice sempre presente; `esc()` per non fidarsi dei dati.
- In sviluppo senza SMTP il messaggio va nel log del processo.

### 3.9 Export — `app/backend/src/csv.ts` + `esporta-liquidazione.ts`

- `csv.cella`: cella CSV con separatore `;` e **protezione da formula injection** (apice davanti a
  `= + @ TAB CR`).
- `esporta-liquidazione.ts` (il **pattern** da replicare): **un solo modello di fogli** alimenta
  Excel (exceljs) e CSV; il **PDF è la conversione del medesimo .xlsx con LibreOffice** (senza
  interfaccia). Il browser manda solo anno/trimestre/contenuto/formato; i numeri si ricalcolano sul
  server. Somme con `Prisma.Decimal` (mai virgola mobile).

### 3.10 Aggiornamenti dal vivo — `app/backend/src/eventi.ts`

- **Server-Sent Events** (`/api/eventi/flusso`) che annunciano quali *aree* sono cambiate, derivate
  dal **registro** (un solo ciclo ~4 s, non interrogazioni sparse nei servizi). Il ciclo non tocca
  il database per client e gira solo con qualcuno collegato. Finestra di id per non perdere eventi
  committati fuori ordine.

### 3.11 Servizi che lavorano da soli — pattern "servizio + sonda + anomalie"

`casella.ts` (IMAP), `lettore.ts`/`lettura.ts` (OCR via connettore esterno), `integra.ts` (viste
del database ponte), `sistema.ts` (controllo di salute):

- Ogni servizio ha una **sonda iniettabile** (`Sonda`) che nelle prove non tocca la rete.
- Gli esiti scrivono nel registro come **anomalie** con testi fissi e "cosa fare", mai messaggi
  tecnici grezzi (questi vanno nel `dettaglio`/`misure`).
- `sistema.ts` usa `@Cron` (`@nestjs/schedule`) per il controllo periodico e la pulizia.
- Il **lettore** (`lettore.ts`) è un'interfaccia a connettori: oggi LlamaCloud, domani GLM-OCR
  locale, senza toccare il resto del CRM.

### 3.12 Script CLI — `app/backend/src/superutente.ts`, `password-provvisoria.ts`, ecc.

Pattern degli script di manutenzione: file con `if (require.main === module)` e funzioni
esportate, lanciati con `node dist/src/…` via `package.json` (`superutente`, `password:provvisoria`,
`posta:anteprima`, `lettura:prova`, `import:…`). Es. `superutente.ts` crea il primo utente in modo
**idempotente** e stampa la password provvisoria anche a video.

### 3.13 Versione — `app/backend/src/versione.ts`

Numero da `package.json` (unico posto da alzare) + commit Git (`git describe`), calcolato una volta
all'avvio, esposto a chi è collegato per la barra e lo stato del sistema.

---

## 4. Strato C — Frontend riusabile (Next.js)

### 4.1 Il guscio — `app/frontend/app/(app)/layout.tsx`

- Chiede `/api/accesso/io` a ogni cambio pagina; senza sessione porta all'accesso e poi torna
  (`dopo`); con password provvisoria forza il cambio.
- **Sola lettura**: con l'utente a livello `lettura` in un'area, spenge i pulsanti che modificano
  anche da tastiera (cattura del clic + `aria-disabled`), oltre al CSS `pointer-events:none`.
- **Vista sola** (`?vista=sola`): toglie barra e navigazione per aprire una pagina in una scheda a
  parte (stessa sessione, stessi permessi).
- Pagina d'errore "server non risponde" con **Riprova** (mai schermo bianco).
- Uscita automatica con polling `x-automatico` (non conta come attività).
- `Riservata` (in `Pagina.tsx`) mostra "pagina riservata" senza dati quando manca il permesso.

### 4.2 Libreria componenti — `app/frontend/componenti/`

Ogni componente replica il markup e lo stile del prototipo (`stile.css`). Elenco con la
funzione/API essenziale:

| Componente | File | A cosa serve |
|---|---|---|
| `Pagina`, `Pannello`, `Pulsante`, `Nota`, `Riservata` | `Pagina.tsx` | Testata con titolo/sottotitolo/azioni/briciole, link Guida automatico, "Torna a…" con memoria schermata |
| `Schede` (`Scheda`) | `Schede.tsx` | Schede con contatori colorati, tastiera ←→ Home/End, memoria della scheda attiva |
| `DataTable` (`Colonna`) | `DataTable.tsx` | Tabella: intestazione fissa, ordinamento, totali fissi, paginazione, memoria ordinamento/pagina, sagome |
| `FilterBar` (`CampoFiltro`) | `FilterBar.tsx` | Barra filtri: cerca, segmenti, select, data, ricerca; riepilogo; segmenti→tendina quando non stanno |
| `RiepilogoFiltri` | `RiepilogoFiltri.tsx` | Imbuto con numero filtri attivi e "togli tutti" |
| `CampoRicerca`, `RicercaEntita` | `CampoRicerca.tsx` | Ricerca su entità: menu a discesa, maschera con filtri e tabella; multipla (filtri) e singola (moduli) |
| `Campo`, `CampoEuro` | `Campo.tsx` | Campo modulo: testo/password/casella/select/livello/ricerca/data; importo con virgola |
| `KpiRow`, `Cifre` | `Kpi.tsx` | Riquadri numerici colorati (clic = filtro) e coppie etichetta→importo |
| `Grafico` (`SerieGrafico`) | `Grafico.tsx` | Involucro Chart.js (bar/line/doughnut), stile CRM, clic = filtro, `immagine()` per export |
| `Modale`, `Conferma` | `Modale.tsx` | Finestre sopra la pagina: Esc/velo, focus gestito |
| `ConfermaGrave` | `ConfermaGrave.tsx` | Conferma per operazioni senza ritorno (casella da spuntare) |
| `FormModal` | `FormModal.tsx` | Finestra con modulo: `onConferma` restituisce errore o chiude |
| `Accesso` | `Accesso.tsx` | Finestra fuori app (Accedi, password dimenticata, …) |
| `Sagoma` (+ `useSagome`, `SagomaTabella`, `SagomaSegmenti`, `SagomaRiquadri`, `SagomaMatrice`, `SagomaElenco`) | `Sagoma.tsx` | Scheletri di caricamento al posto di zeri/"nessun elemento" (sotto i 150 ms non compaiono) |
| `Stato`, `Dettagli`, `avviso`, `quando`, `Informazioni`, `RegioneAvvisi` | `Piccoli.tsx` | Etichetta colorata, coppie etichetta/valore, messaggio temporaneo (live region), data/ora, pulsante info |
| `Icona` | `Icona.tsx` | Icone SVG a tratto 24×24 in un solo file |
| `Barra` (+ `voceDi`, `primaPagina`, `titoloDi`, `areeAperte`, `atterraggio`) | `Barra.tsx` | Menu laterale per area con contatori dal server, menu utente, preavviso manutenzione |
| `Utente` (`UtenteCtx`, `useUtente`, `usePuo`, `RUOLI/LIVELLI/AREE`) | `Utente.tsx` | Contesto utente (React 19 `use()`); le regole stanno sul server |
| `AzioniRiga` | `AzioniRiga.tsx` | Azioni di riga (bottoni compatti) |
| `Aggiornamenti` | `Aggiornamenti.tsx` | Banner "Ci sono aggiornamenti" |
| `Copiabile` | `Copiabile.tsx` | Icona "copia negli appunti" con spunta |
| `ClasseBody` | `ClasseBody.tsx` | Mette/toglie una classe su `<body>` (per regole CSS legate al contesto) |
| `InCostruzione` | `InCostruzione.tsx` | Pagina "in costruzione" per sezioni non ancora attive |

### 4.3 Collante (`lib/`)

| File | A cosa serve |
|---|---|
| `api.ts` | Client unico: `api(percorso, corpo?, metodo?, opzioni?)` → `{ok, stato, dati, messaggio}`; gestisce CSRF, 401→accesso, messaggi in italiano; `caricaPdf` (multipart); `esci`; `dopo` (ritorno sicuro) |
| `memoria.ts` | `useMemoria` (come `useState` ma il valore si ricorda per pagina/chiave) e `useScorrimento` (posizione di scorrimento) |
| `formati.ts` | `euro`, `pct`, `num`, `data`, `giornoRoma`, `oggi`, `domani`, `classeSegno`, `euroSegno` (formato italiano a mano) |
| `entita.ts` | `Entita` (interfaccia di un'entità ricercabile: voci, chiave, testo, colonne) + `caricaVoci` (cache 5 s) + `vociMenu`; entità predefinite (fornitore, cliente, subagente, utente, agente) |
| `eventi.tsx` | `EventiProvider` / `useEventi`: un solo `EventSource`, riconnessione, mappa area→versione |
| `manutenzione.ts` | `statoDeploy()`: legge `manutenzione/stato.json` per il preavviso |
| `stati.ts`, `guida.ts` | Mappe stato→etichetta e testi della Guida (replicabili come pattern "testi in un solo posto") |

---

## 5. Strato D — Pattern trasversali (le regole)

1. **Tutto sul server, mai dai dati del frontend** (V12, D-28). Il browser invia solo scelte (id,
   valori digitati, motivo); il server ricarica, ricontrolla e ricalcola, e non salva mai un valore
   calcolato arrivato dal browser.
2. **Una operazione, una transazione** (V13, D-36). Più tabelle o più righe legate = un solo
   `prisma.$transaction(async (tx) => …)`, tutto da `tx`, registro compreso; email e lettura file
   solo dopo il commit; blocco riga con `SELECT … FOR UPDATE` per chiusure/verifiche/abbinamenti.
3. **Filtri standard** (D-22/D-23/D-64): entità sempre filtrate con campo di ricerca a selezione
   multipla (mai tendina); barre con più filtri hanno il riepilogo; fuoco dei campi a bordo
   interno; i numeri dei segmenti contano con gli altri filtri e si aggiornano subito.
4. **DataTable uniforme**: riempie lo spazio, intestazione fissa, ordinamento e totali su tutto
   l'elenco, paginazione sempre attiva.
5. **Memoria della schermata** (§7.12): filtri, scheda, ordinamento, pagina e scorrimento si
   ritrovano tornando alla pagina (`useMemoria`, `useScorrimento`, `Schede`, `DataTable`).
6. **Caricamento con sagome** (D-59): il titolo si vede subito; il resto con `Sagoma` (mai zeri,
   «Nessun elemento» o testi vuoti finti); niente sagome sotto i 150 ms; al cambio filtro la
   tabella resta solo più tenue.
7. **Accessibilità** (WCAG): ruoli ARIA corretti (`tablist/tab/tabpanel`, `dialog`, `menu`),
   navigazione da tastiera, `aria-sort`, `aria-busy`, `aria-disabled`, focus gestito, live region
   per i messaggi.
8. **Messaggi in italiano**: testi dell'interfaccia e degli errori sempre in italiano, anche la
   traduzione dei messaggi di validazione.

### 5.1 Processi generici nati dal business (pattern astratti, senza logica)

- **Ingestione documenti** (casella email IMAP + OCR + coda): un unico ingresso dei file
  (`riceviDocumento`) che controlla i formati dai primi byte e scarta i doppioni; lettura
  automatica con un connettore esterno che restituisce campi con confidenza e posizione nel PDF.
- **Riconciliazione "a cerniera"**: confronto a due fonti (atteso vs riconosciuto) in una matrice
  periodo × entità, con scarto → abbinamento → verifica.
- **Esportazione modelli**: un modello di fogli → Excel, CSV e PDF (LibreOffice), con totali dal
  server.
- **Analisi BI**: filtri per periodo/entità, grafici (Chart.js) e KPI, valori per data del
  documento, esportazione.

---

## 6. Strato E — Convenzioni e regole di lavoro

- **Lingua**: italiano semplice, senza parole inglesi inutili; commit in italiano.
- **Decisioni registrate**: ogni decisione va nel registro §19 con il *perché*; chi sviluppa deve
  sapere cosa non "semplificare".
- **Prove**: backend con `npm test` (jest + supertest, database `decobrands_test`); browser con
  Playwright (fuori da `app/`, in `strumenti/prove/`); chiudere con 0 KO.
- **Controllo visivo**: per le modifiche all'interfaccia, schermata a 1440 px e 768 px prima di
  consegnare; niente telefono (sotto i 744 px l'app si ferma a monte).
- **Controlli prima del commit** di codice sensibile (accesso, permessi, sessioni, soldi, SQL,
  dati): sicurezza (`owasp-security`/`vibesec`), correttezza (`code-review`), complessità
  (`ponytail-review`); per SQL anche `postgresql-code-review`. Altro codice: controllo leggero
  rileggendo il diff.
- **Stile**: `stile.css` copiato dal prototipo; niente Bootstrap; classi CSS nuove solo se non
  esistono già.

---

## 7. Mappa "cosa copiare per una nuova app" (checklist di bootstrap)

In ordine, i pezzi da riusare per impostare una nuova applicazione aziendale con la stessa ossatura:

1. **Stack**: Next.js 16 + React 19 + TS / NestJS 11 + Prisma 7 + PostgreSQL / Chart.js / ExcelJS /
   LibreOffice / Node 24 / Caddy, due processi (8001/8002) dietro proxy.
2. **Backend base**: `main.ts` (sessioni Postgres + CSRF + ValidationPipe + controllo ambiente),
   `app.module.ts` (guard e filtro globali + throttler + schedule), `prisma.service.ts`,
   `errori.filter.ts`, `registro.ts`, `segreto.ts`, `password.ts`, `posta.ts`, `csv.ts`,
   `versione.ts`, `superutente.ts`.
3. **Accesso**: `accesso.ts` (ruoli/livelli/permessi dichiarativi, guard, sessioni, login/reset,
   timeout, una sessione per utente).
4. **Frontend base**: `lib/` (api, memoria, formati, entita, eventi), guscio `(app)/layout.tsx`,
   `Accesso.tsx` + `ScenaAccesso.tsx`.
5. **Componenti**: copiare la libreria `componenti/` e `stile.css` dal prototipo.
6. **Pattern**: transazione singola, filtri standard, DataTable uniforme, memoria schermata,
   sagome, tutto sul server.
7. **Processi opzionali**: ingestione documenti (casella+OCR), SSE, export (Excel/CSV/PDF),
   servizi schedulati con sonde e anomalie.
8. **Lasciare fuori**: tutta la logica business (modelli, regole di calcolo, anagrafiche
   specifiche) — da scrivere per la nuova app.

---

## 8. Cosa NON è riusabile (esclusioni esplicite)

- Le regole di calcolo delle provvigioni e dei bollettini (`motore/`, `motore-vendita/`).
- I modelli di dati specifici (fornitori, clienti, subagenti, pratiche, bollettini, liquidazioni,
  incassi) — restano utili come *esempi* di struttura, non da copiare.
- Le viste e i controller business (`pratiche.ts`, `bollettini.ts`, `liquidazioni.ts`, `analisi.ts`,
  `incassi.ts`, `soggetti.ts`, `documenti.ts`, …).
- Le anagrafiche da Integra e il database ponte (`integra.ts`, `anagrafica-integra.ts`,
  `strumenti/integra/viste-crm.sql`).
- Il prototipo `prototipo-alternativo/` come codice: si riusa solo lo stile (`stile.css`) e i testi
  come riferimento, non il suo motore in-browser.

---

## 9. Skill usate nel progetto

Le skill stanno in `.claude/skills/` (progetto) e nei plugin; OpenCode le vede tramite
`opencode.json` → `skills.paths`. Alcune sono **solo di Claude Code** (interne, senza file:
`/simplify`, `/security-review`, artifact): in OpenCode si sostituiscono con `ponytail-review` e
`owasp-security`.

### 9.1 Skill del progetto (`.claude/skills/`)

| Skill | A cosa serve |
|---|---|
| `orchestratore` | Ruolo di Claude Code: solo orchestrazione e controllo, il lavoro lo fanno i modelli DeepSeek via OpenCode. Caricata all'avvio dall'hook `SessionStart`. Vale per ogni richiesta: codice, correzioni, diagnosi, letture di log/db, prove, documentazione |
| `fase` | Esegue una fase/pacchetto facendolo scrivere a OpenCode con il modello giusto (V4 pro per il lavoro da Opus, Flash per il resto); Claude Code scrive il prompt, supervisiona e controlla |
| `graphify` | Knowledge graph del codice (`graphify-out/`): `query`/`path`/`explain` per orientarsi prima di grep/letture, `graphify update .` dopo le modifiche |

### 9.2 Skill di revisione e qualità (caricate **davvero**, non a memoria — CLAUDE.md §4.6)

| Quando | Skill |
|---|---|
| sicurezza | `owasp-security` (o `vibesec`) |
| SQL e migrazioni | `postgresql-code-review` (in aggiunta a quella di sicurezza) |
| correttezza | `code-review` |
| complessità / sovra-ingegneria | `ponytail-review` (plugin ponytail; con `ponytail`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`) |
| risposte concise | `caveman` |
| mappa del codice / piano di un'app nuova | `floorplan` (plugin `floorplan@floorplan`, utente, tutti i progetti): mappa interattiva in parole semplici, controllo di salute, blueprint da spec o PRD |

Altre skill disponibili via plugin, da caricare caso per caso secondo il lavoro: `accessibility`
(a11y), `documentation`, `docs`, `design-system`, `design-handoff`, `ui-ux-pro-max`, `prisma-cli`
/ `prisma-client-api`, `supabase-postgres-best-practices`, `xlsx` / `docx` / `pptx` / `pdf`, e le
altre della libreria installata.

### 9.3 Configurazione

- `opencode.json` → `skills.paths`: `.claude/skills`, plugin **ponytail**, plugin **engineering**
  (review/security), plugin **design**; più `~/.claude/skills` letto da solo (skill installate
  globalmente).
- Le skill si caricano con lo **strumento `skill`** (in OpenCode), non come comandi a barra.

---

## 10. Modo di lavorare per gli agenti

### 10.1 Due ruoli

- **Claude Code = orchestratore/supervisore.** Capisce la richiesta, scrive il prompt, lancia
  OpenCode, controlla i risultati, decide con Ugo, fa i commit. **Esegue da sé solo dopo un
  tentativo fallito di DeepSeek o su richiesta esplicita di Ugo** (prima chiede conferma in una
  riga). Eccezioni minime senza chiedere: controlli di stato, operazioni di consegna, aggiornare
  memoria/CLAUDE.md/prompt/regole.
- **DeepSeek (via OpenCode) = esecutore.** Scrive codice, prove, diagnosi, lettura di log e
  database, documentazione.

### 10.2 Modelli (skill `fase` / `orchestratore`)

| Lavoro | Modello OpenCode |
|---|---|
| da Opus: soldi e provvigioni, stati, abbinamenti, riconoscimento, accesso e permessi, Integra, SQL e migrazioni delicate, architettura, diagnosi su dati veri, interventi su molte pagine | `deepseek/deepseek-v4-pro` |
| da Sonnet/Haiku: pagine e interfaccia circoscritta, testi, prove, documentazione, piccole correzioni, rinomine, spostamenti | `deepseek/deepseek-flash` |

Una fase che mescola i due tipi si divide in due pacchetti (prima il server, poi le pagine).

### 10.3 Flusso di lavoro (skill `fase`)

1. **Fase** da `avanzamento-app.md` (o `piano-lavoro-crm.md`, o la prima onda non chiusa in
   `strumenti/collaudo/piano-correzioni.md`).
2. **Contesto minimo**: riga del piano, sezioni della spec, file toccati (`graphify query`, poi
   grep/glob, non letture intere).
3. **Prompt autosufficiente** in `strumenti/opencode/<pacchetto>.md`: compito + DoD, file ammessi
   e vietati, sezioni da leggere, regole del progetto, skill da caricare, prove, resoconto.
4. **Prima del lancio**: verificare che Ugo non abbia lo stesso pacchetto in corso; creare il
   database di prova `decobrands_test_<pacchetto>` con le migrazioni.
5. **Lancio** con `opencode run --attach http://127.0.0.1:4097 -m <modello>` in background, un
   processo per pacchetto, e **link della sessione sempre a Ugo**.
6. **Controllo**: `git diff` dei soli file ammessi; prove rilanciate (`tsc --noEmit`, jest, browser
   a 1440 e 768 px); review completa sul codice sensibile.
7. **Chiusura**: commit in italiano (con `Co-Authored-By`), aggiornamento avanzamento, cancella il
   database di prova, resoconto breve a Ugo.

### 10.4 Regole e vincoli da scrivere nei prompt

- **V12** tutto sul backend, **V13** una transazione; codice minimo (**ponytail**).
- Italiano semplice; commenti con rimando alla decisione (`// D-11 §19`).
- Prove **solo su database di prova**, mai su `decobrands_db`; niente `.env`, porte 8001/8002,
  Integra (192.168.239.49); **niente commit né push**.
- Limiti di `opencode run`: niente `cd`, niente `/tmp` o cartelle fuori progetto, niente `&`
  (un permesso negato chiude la sessione senza resoconto).
- Pacchetti **in parallelo solo con file ammessi separati**; i file comuni (spec, guida, piano,
  `avanzamento-app.md`, `app.module`) li tocca solo il pacchetto di documentazione dell'onda.
- Se un'esecuzione sbaglia, si scrive `<pacchetto>-correzioni-N.md` e si rilancia, non si corregge
  a mano.

### 10.5 Hook e automazioni

- `.claude/settings.json`: `SessionStart` carica `orchestratore`; `Stop` → `graphify update .`;
  `PreToolUse` → `graphify hook-guard` su `Bash|Grep` (search) e `Read|Glob` (read).
- `.opencode/plugins/grafo.js`: aggiorna graphify su `session.idle`.
- `.opencode/plugins/graphify.js`: integrazione graphify in OpenCode.

### 10.6 Agenti OpenCode (`.opencode/agents/*.md`)

Agenti specializzati per slice, usati dallo strumento `task` quando si lavora **dentro OpenCode**
(invece di `opencode run` da Claude Code), con gli stessi modelli della tabella 10.2:

| Agente | Ruolo |
|---|---|
| `crm-base` | F0 — fondamenta: scaffold, schema Prisma, auth, shell e componenti, motore server. Blocca le altre |
| `crm-anagrafiche` | F1 — anagrafiche (fornitori/agenti/clienti da Integra in sola lettura + subagenti) |
| `crm-pratiche` | F2 — pratiche e documenti fiscali |
| `crm-periodo` | F3 — bollettini e incassi |
| `crm-liquidazione` | F4 — liquidazioni e Analisi BI |
| `crm-gestione` | F5 — Oggi, eventi/SSE, utenti, stato sistema, impostazioni, guida |
| `crm-documenti` | F6 — ingresso documenti (coda email, OCR, abbinamento) |
| `crm-collaudo` | F7 — prove E2E, replica del prototipo, confronto numeri (segnala, non corregge) |
| `crm-sicurezza` | Audit in sola lettura di auth/sessioni/CSRF/permessi/segreti (segnala, non corregge) |

Ogni agente dichiara nel frontmatter: `description`, `mode: subagent`, i **permessi**
(`permission.edit`, `permission.bash` con regole `allow/deny`, `webfetch: deny`, `skill: deny`
per l'audit) e nel corpo: fonti da leggere, consegna, regole, output atteso.
