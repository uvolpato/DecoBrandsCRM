# Resoconto d3 — backend fermo 3–4 s, schermata scura con rotella, poi riparte

**Esecutore: DeepSeek V4 Pro** · 02/12/2026 · richiesta di Ugo. Pacchetto `strumenti/opencode/d3-backend-fermo-secondi.md`.
Nessuna sessione lanciata, nessuna skill `fase` (non sono l'orchestratore). Skill caricate davvero: `performance`,
`nestjs-best-practices`, `supabase-postgres-best-practices`, `code-review`, `ponytail-review`, `caveman`.

## 1. Chi disegna la schermata scura con la rotella

Ci sono **tre** schermate scure con un indicatore che gira, e dicono tre cose diverse:

| Schermata | Chi la disegna | Quando | Come riconoscerla |
|---|---|---|---|
| **Pagina di attesa di Caddy** | `app/deploy/manutenzione/index.html` (logo + «Aggiornamento in corso» + rotella `.giro` + piede «© Decobrands») | esiste `maintenance.flag` (lo scrive `deploy.cmd` in `:attesa`, D-213/D-215) | **logo Decobrands + titolo «Aggiornamento in corso»** |
| Attesa del guscio Next | `app/frontend/app/(app)/layout.tsx:111-117` (`.avvio-gira`, nessun testo) | `io` (utente) non ancora caricato, al primo montaggio del guscio | **solo rotella, niente logo né testo** |
| «Il server non risponde» | `app/frontend/app/(app)/layout.tsx:95-109` (messaggio + pulsante Riprova) | `/api/accesso/io` risponde 5xx (server giù) al montaggio | **testo «Il server non risponde» + Riprova** |

**Niente `handle_errors` 502/503 nel `Caddyfile`** (`app/deploy/Caddyfile`): se il backend è giù **senza** cartello,
Caddy risponde con la sua pagina 502 predefinita, non con la schermata scura. La schermata scura col logo
(«Aggiornamento in corso») compare **solo** se qualcuno ha scritto `maintenance.flag`, cioè **solo durante un deploy**
(o una manutenzione a mano).

**Conseguenza**: se Ugo ha visto il logo e «Aggiornamento in corso», il backend era **fermo/riavviato** (deploy in corso),
non «lento». Se ha visto una schermata scura **vuota** (solo rotella), era il guscio Next che ricaricava la pagina
con il backend lento o morto. La risposta a questo dubbio decide tutto (vedi §5, domanda 1).

## 2. Cosa può fermare o riavviare il backend (ordine di probabilità)

### 2.1 Deploy in corso (spiega sia la schermata scura sia il «riparte da sola»)
`deploy.cmd` fa, in ordine: `:attesa` scrive `maintenance.flag` + `stato.json` → `ferma-servizi.cmd` (ferma
backend 8002 e frontend 8001) → backup + `npm ci` + build + migrazioni → `avvia-servizi.cmd` (riavvia) → prova di
salute → cancella il cartello. Finché il cartello c'è, Caddy serve la pagina di attesa, che **si ricarica da sola**
(`index.html` interroga sé stessa e ricarica quando non trova più l'impronta `decobrands-attesa`).
Un deploy completo dura **minuti** (build), non secondi. I 3–4 s di «non risponde» sono il passaggio prima che i
servizi si fermino del tutto.

### 2.2 Saturazione del ciclo degli eventi dal polling (spiega il «non risponde 3–4 s», NON la schermata scura)
`app/frontend/lib/aggiorna.ts` (D-248) ricarica la pagina ogni **10 s** con la scheda visibile; in più il guscio
chiede `/api/accesso/io` ogni **5 s** (`layout.tsx:68-72`). La pagina Oggi, le Pratiche e i Documenti fanno
`ricaricaSilenziosa` che richiama **l'intera rotta** (`/api/oggi`, `/api/pratiche?…`). Sul backend `/api/oggi`
esegue `caricaDati` (carica **tutto**: mandanti, clienti, agenti, scaglioni, eccezioni, interscambio, tutte le
pratiche con righe e documenti, tutti i bollettini, tutte le liquidazioni) e poi i calcoli del motore
(`componi`, `costruisciIndici`, `righeLiquidazione`) che sono **loop sincroni** sulla CPU. Misurato sul database di
prova con **10.044 pratiche** (§3): una sola `/api/oggi` costa **~3,7 s** di cui ~2,5 s solo `caricaDati`, e durante
una raffica di 6 richieste il **ciclo degli eventi resta bloccato fino a 1,1 s**. Con più utenti e più schede, le
richieste si accodano dietro un unico processo Node → l'app «non risponde» per secondi. Dopo il primo import di
Integra (migliaia di agenzie) il volume è già quello giusto per vederlo.

### 2.3 Crash del processo senza riavvio automatico (spiega un fermo, ma NON la schermata scura)
In produzione il backend è `node dist\src\main.js` avviato da `servizio-backend.bat`, registrato come servizio nssm
`DecobrandsBackend` (o attività pianificata). **Non c'è riavvio automatico** su crash: `schtasks /run` esegue una volta
sola; nssm riavvia solo se configurato con `AppExit`. Un `unhandledRejection` non gestito fa cadere il processo e,
senza `maintenance.flag`, Caddy restituisce **502** (non la schermata scura). Da verificare se il servizio è nssm o
schtasks (§5, domanda 3).

### 2.4 Scartati / meno probabili
- **scrypt** password: asincrono (`node:crypto`, callback), non blocca.
- **LibreOffice / Excel→PDF**: `converti-pdf.ts` usa `execFile` asincrono, non blocca il ciclo.
- **Integra**: sincronizzazione ogni 60 s (`OGNI_MS`), non «pochi secondi»; usa un pool separato, transazione per soggetto.
- **Lettura in coda** (`lettura.ts`), **casella email** (`casella.ts`, ogni 60 s): asincrone, con timeout.

## 3. Misure (ambiente di prova, ~10.000 pratiche)

Metodo: `app/backend/test/carico-d3.ts` (nuovo, sul modello di `carico-analisi.ts`), su `decobrands_test_m1`,
pratiche del seed copiate ×185 ≈ 10.044, `ANALYZE`, min di 3 esecuzioni dopo riscaldamento.

| Misura | Tempo |
|---|---|
| `caricaDati` (una richiesta) | **2.492 ms** |
| `liquidazione` con ricarica completa (com'era prima) | 2.162 ms |
| `liquidazione` con i dati già caricati | **170 ms** |
| `calcolaOggi` (senza il `caricaDati` del controller) | 1.175 ms |
| ritardo max del ciclo degli eventi (raffica di 6 `calcolaOggi`) | **1.107 ms** |

Lettura: prima del fix `/api/oggi` faceva **due** `caricaDati` (uno in `pagina()`, uno dentro `liquidazione`).
Il fix toglie il secondo: **~2 s risparmiati per ogni richiesta** a `/api/oggi`, senza cambiare un numero.
Il ritardo del ciclo di 1,1 s conferma che i calcoli del motore **bloccano** il processo: è questa la causa
plausibile del «non risponde 3–4 s» quando più schede fanno polling insieme.

## 4. Correzioni fatte

| File:riga | Cosa |
|---|---|
| `app/backend/src/liquidazioni.ts:115-116` | `liquidazione` accetta un `dati?: Dati` opzionale: se chi chiama ha già `caricaDati`, non lo rifà. `dati ?? caricaDati(db, oggi, linea)`. |
| `app/backend/src/oggi.ts:130-131` | `calcolaOggi` passa la stessa `S` già caricata (il trimestre di Oggi non ricarica più tutto il database). |
| `app/backend/test/carico-d3.ts` | (nuovo) script di misura dei tempi e del ritardo del ciclo degli eventi. |

Nessuna migrazione. Nessun cambiamento di regole né di numeri (parametro opzionale, comportamento identico per gli
altri chiamanti: `liquidazioni.ts:170`, `:222`, `esporta-liquidazione.ts:323`).

**Prove**: `npx tsc --noEmit` pulito. Jest su `oggi.spec.ts` + `liquidazioni.spec.ts` su `decobrands_test_m1`:
**45/45 ok, 0 KO**. Il browser (`giro.sh`) non serve: la correzione è solo backend e non cambia i numeri (i 45 test
di `calcolaOggi`/`liquidazione` contro il database lo verificano). Review: `code-review` nessun rilievo (parametro
opzionale retrocompatibile, nessuna mutazione di `S`); `ponytail-review` `Lean already` (la modifica toglie lavoro).

## 5. Cosa guardare sul server di produzione (comandi esatti, Windows)

**1. Era un deploy?** Il registro dei deploy è timestampato:
```cmd
type C:\Decobrands\backup\deploy.log
```
Cerca una riga `[AAAAMMGG-ORAMIN] deploy <versione> da <utente>` nell'orario del blocco. Se c'è, era un deploy
(schermata scura = pagina di attesa, tutto normale). Se non c'è, vai al punto 2.

**2. Il cartello è rimasto acceso?** (deploy morto a metà → pagina di attesa perenne)
```cmd
dir C:\Decobrands\app\deploy\manutenzione
```
Se `maintenance.flag` (o `stato.json` con `{"fase":"manutenzione"}`) è ancora lì a deploy finito, va tolto a mano:
```cmd
del C:\Decobrands\app\deploy\manutenzione\maintenance.flag
del C:\Decobrands\app\deploy\manutenzione\stato.json
```

**3. Il backend è riavviato da solo (crash)?** L'ora di avvio del processo:
```cmd
netstat -ano | findstr :8002
wmic process where "name='node.exe'" get processid,creationdate,commandline | findstr /i "main.js"
```
Oppure lo stato del servizio/attività (ultima esecuzione, risultato):
```cmd
schtasks /query /tn DecobrandsBackend /v /fo LIST
nssm status DecobrandsBackend
```
Se l'ora di `creationdate` coincide con il blocco, il backend è **caduto e ripartito** (e non c'è niente che lo
riavvii da solo: controlla se è nssm con `AppExit` o una `schtasks`).

**4. Log del backend** (nssm li manda qui, `setup.cmd:126-132`): cerca errori, riavvii e «listening on»:
```cmd
powershell -NoProfile -Command "Get-Content 'C:\Decobrands\log\backend-err.log' -Tail 80"
powershell -NoProfile -Command "Select-String -Path 'C:\Decobrands\log\backend.log','C:\Decobrands\log\backend-err.log' -Pattern 'listening|error|Error|unhandled|rejection|ECONN|EADDRINUSE' | Select-Object -Last 40"
```

**5. 502 di Caddy?** (backend giù senza cartello = 502, non schermata scura): i log di Caddy stanno nella finestra
dell'attività `DecobrandsCaddy` (o nel servizio nssm). Se `netstat -ano | findstr :8002` non risponde ma `:8001`
sì, è caduto il solo backend.

**6. Tempi del backend sotto carico** (per confermare il punto 2.2): misura una `/api/oggi` in produzione:
```cmd
powershell -NoProfile -Command "Measure-Command { Invoke-WebRequest -Uri 'http://127.0.0.1:8002/api/oggi' -UseBasicParsing } | Select-Object -ExpandProperty TotalMilliseconds"
```
Se supera ~1 s con l'anagrafica già importata, il polling a 10 s sta saturando il processo.

## 6. Proposte per Ugo (non fatte: cambierebbero numeri o comportamento, o sono più grandi di un difetto chiaro)

1. **Il polling dal vivo a 10 s ripete il lavoro intero.** `caricaDati` ricarica tutto il database a ogni richiesta
   (il codice lo dice già: `ponytail: caricaDati carica tutto` in `motore/dati.ts:6`, `liquidazioni.ts:16`). Con i
   volumi reali dell'import, ogni scheda aperta spara 6 `/api/oggi` al minuto, ognuna ~2,5 s di `caricaDati` + calcoli.
   **Proposta**: una cache del motore per utente (o per linea) invalidata dagli eventi del registro, oppure un
   caricamento parziale (solo il periodo/fornitore che serve), oppure abbassare la frequenza del polling. È la vera
   causa del «non risponde», ma cambia comportamento/architettura: da decidere insieme.
2. **Nessun riavvio automatico del backend su crash.** Se il servizio è `schtasks`, un `unhandledRejection` spegne il
   portale fino a intervento. **Proposta**: registrare `DecobrandsBackend` con nssm e `AppExit Default Restart`
   (o un supervisore equivalente), così un crash riparte da solo (e si vede 502 per pochi secondi, non fermo).
3. **Verificare il preavviso (D-217).** Se il deploy del 02/12 era stato lanciato con preavviso > 0, Ugo avrebbe
   visto prima una card di countdown sopra il profilo; se non l'ha vista, il deploy è partito «a freddo» (preavviso 0)
   e la schermata scura è arrivata senza preavviso. Conferma utile per capire cosa ha visto.

## Cosa resta aperto
- La domanda discriminante (§1): il logo + «Aggiornamento in corso» (deploy) oppure schermata scura vuota (Next)?
- Se **non** era un deploy, la misura del punto 6 di §5 e i log del punto 4 diranno se è saturazione (2.2) o crash (2.3).
