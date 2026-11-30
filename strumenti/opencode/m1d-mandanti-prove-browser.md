# Pacchetto m1d — prove nel browser della Rappresentanza con i mandanti (D-243)

Modello: `deepseek/deepseek-v4-pro`. Backend (m1ab, correzioni 1–2) e frontend (m1c) sono fatti: leggi
`strumenti/opencode/resoconto-m1ab-mandanti-backend.md` e `strumenti/opencode/resoconto-m1c-mandanti-frontend.md`.
La Distribuzione **non si tocca** (D-244).

## Situazione (giro di Claude Code, 30/11)
Giro su `decobrands_test_e2e_m1`: `app_mandanti`, `app_documenti`, `app_bollettino`, `app_pratica`,
`app_pratiche`, `app_clienti`, `app_analisi` escono con errore senza OK/KO; `app_guscio` 28 OK, 1 KO
(«area Dati: le sue voci, niente Carica documenti»). Cause viste:
- `strumenti/prove/documenti_prova.js` usa ancora `fornitore_id` («la colonna i.fornitore_id non esiste»); anche
  `integra_prova.js`, `pdf_veri.js`, `scartati_prova.js` citano i fornitori;
- `app_mandanti`: timeout su `.dt tbody tr.cliccabile` (elenco vuoto? seed? selettore?).
Uscite: `strumenti/collaudo/e2e/uscita/e2e/<prova>.txt` e le schermate nella cartella omonima.

## Compito
0. **Allinea il frontend alle rinomine API della correzione 2** (backend già fatto, non committato):
   `fornitore_da_integra`→`mandante_da_integra`, `fornitore_su_integra`→`mandante_su_integra`,
   `fornitore_da_scegliere`→`mandante_da_scegliere`, `candidati_fornitore`→`candidati_mandante` (cerca in
   `app/frontend/**`). Ora il mandante da Integra si cerca fra i **clienti**: i testi del Documento devono dirlo
   («cliente di Integra non ancora mandante: aggiungilo in Mandanti»). `npx tsc --noEmit` del frontend pulito.
1. Allinea gli strumenti di prova a D-243: `strumenti/prove/*.js`, `strumenti/collaudo/e2e/prep.js`,
   `strumenti/prove/app_*.py` (mandanti al posto dei fornitori della Rappresentanza, `mandante_id`, `codici_mandante`,
   entità/testi «Mandante»).
2. Capisci e correggi ogni KO/errore delle prove elencate sopra. Se la causa è nel **frontend** o nel **backend**,
   correggi lì (codice minimo, stesse regole dei pacchetti m1ab/m1c: V12, V13, rimandi `// D-243 §19`) e
   rilancia le prove Jest delle suite toccate (`DATABASE_URL_TEST` su `decobrands_test_m1`, 0 KO).
   Se la prova controlla un comportamento vecchio ormai sbagliato per D-243, aggiorna la prova e scrivilo.
3. Come lanciare una prova (una alla volta, ogni volta col database rifatto):
   ```bash
   export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
   bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_m1d
   bash strumenti/collaudo/e2e/avvia-fe.sh
   bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_m1d app_documenti
   ```
   (il frontend 8071 è già acceso e ricarica i file copiati da `prepara.sh`; dopo ogni modifica al frontend o al
   backend rilancia `prepara.sh`). Lancia i comandi in primo piano, non in background.
   Obiettivo: le 8 prove sopra con **0 KO** e uscita 0.
4. Guarda almeno le schermate della pagina Mandanti e del Documento (1440 e 768 px se la prova le fa) e scrivi nel
   resoconto se qualcosa è visibilmente rotto.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd` nei comandi tuoi (gli script lo fanno da soli in un sottoprocesso), niente `/tmp`, niente `&`.
- Italiano semplice; codice minimo. Skill (strumento `skill`): `playwright-best-practices`, `code-review`, `caveman`.

## File ammessi
`strumenti/prove/**`, `strumenti/collaudo/e2e/prep.js`, `app/frontend/**` (non `node_modules`/`.next`),
`app/backend/src/**`, `app/backend/test/**`, `strumenti/opencode/resoconto-m1d-mandanti-prove-browser.md` (nuovo).
Vietati: migrazioni e `schema.prisma` (se servono, fermati e scrivilo), documenti di specifica.

## Resoconto
`strumenti/opencode/resoconto-m1d-mandanti-prove-browser.md`: per ogni prova OK/KO prima e dopo, cause, file
toccati, prove Jest rilanciate, cosa resta aperto.
