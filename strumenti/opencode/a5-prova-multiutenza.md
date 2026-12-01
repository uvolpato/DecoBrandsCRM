# Pacchetto a5 — prova notturna di multiutenza

Modello: `deepseek/deepseek-v4-pro` (accesso, sessioni, concorrenza). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare nel codice:
`graphify query "<domanda>"`.

## Obiettivo (Ugo, 01/12)
Più utenti devono poter accedere **insieme** e tutto deve funzionare. Si prova di notte, senza Ugo.

## Compito
1. **Prova nel browser nuova** `strumenti/prove/app_multiutenza.py` (Playwright, più `browser.new_context()` = più
   persone, ognuna col suo accesso; utenti dal seed o creati da `strumenti/collaudo/e2e/prep.js`): almeno
   3 utenti con ruoli diversi (amministratore, operatore, lettore) collegati insieme. Controlli:
   - ognuno vede il proprio nome e i propri permessi; nessuna sessione si mescola (cookie, CSRF, «Prova come»);
   - accessi e uscite in parallelo; un utente che esce non fa uscire gli altri; limite ai tentativi (D-41) che
     blocca solo chi sbaglia, non gli altri;
   - **coda dei documenti**: due utenti caricano file insieme; entrambi li vedono comparire (aggiornamento dal vivo
     D-248), «Caricato da» giusto, «Solo i miei» giusto per ciascuno;
   - **stesso documento aperto da due utenti**: entrambi provano ad abbinarlo/correggerlo/scartarlo quasi insieme →
     uno riesce, l'altro riceve un messaggio chiaro (niente doppioni, niente errore 500, niente pratica doppia:
     `SELECT … FOR UPDATE`, V13); controlla il database dopo;
   - **stessa pratica**: due note insieme (D-247) → entrambe salvate con l'autore giusto;
   - percentuali del mandante modificate da due amministratori insieme → nessuna versione rotta;
   - liquidazione/chiusura lanciata due volte insieme → una sola chiusura;
   - letture simultanee (D-245/D-246) mentre gli utenti lavorano: nessun documento letto due volte.
1b. **Prova di inserimento congiunto (carico)** `strumenti/prove/app_carico.py` (o script Node in `strumenti/prove/`)
   contro il backend di prova: **5 utenti × 10 file** caricati **tutti insieme** (PDF di prova del repository, anche
   uguali fra utenti per provare i doppioni), mentre altri 2 utenti aprono Documenti/Oggi/Pratiche di continuo e le
   letture simultanee girano (lettore finto o servizio di prova come nelle altre prove, mai il server GPU vero).
   Controlli: nessun 500 né timeout; ogni file salvato una volta sola (doppioni riconosciuti come da regole); nessun
   file perso su disco o nel database; «Caricato da» giusto per ognuno; la coda si svuota e ogni documento è letto
   una sola volta; nessun blocco del database (`pg_stat_activity` senza attese lunghe alla fine); tempi di risposta
   (mediana e massimo) di caricamento ed elenco scritti nel resoconto. Poi ripeti con 10 utenti × 10 file e scrivi
   dove comincia a rallentare.
2. **Prove Jest di concorrenza** dove mancano (`app/backend/test/concorrenza*.spec.ts` o le suite esistenti):
   le stesse operazioni critiche lanciate con `Promise.all` su `decobrands_test_m1` → una riesce, l'altra 409/400
   con messaggio; database coerente.
3. **Correggi** i difetti trovati (backend/frontend, codice minimo, V12, V13, rimandi `// D-nn §19`). Se un difetto
   richiede una scelta di Ugo o una migrazione, **non** farlo: scrivilo nel resoconto.
4. Gira anche le altre prove nel browser principali per vedere che nulla si è rotto: `app_documenti`, `app_pratica`,
   `app_pratiche`, `app_mandanti`, `app_accesso`, `app_utenti`, `app_guscio`.

Comandi delle prove nel browser (in primo piano, uno alla volta, db rifatto ogni volta):
```bash
export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_a5
bash strumenti/collaudo/e2e/avvia-fe.sh
bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_a5 app_multiutenza
```
Jest: `DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, `decobrands_db` →
`decobrands_test_m1`; a pezzi (`npx jest <suite>`).

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Codice minimo. Niente migrazioni (se servono, fermati e scrivilo).
- Skill (strumento `skill`, caricate **davvero** prima di valutare e correggere le criticità): `playwright-best-practices`,
  `webapp-testing`, `performance` (tempi e colli di bottiglia), `supabase-postgres-best-practices` (blocchi, indici,
  connessioni, `FOR UPDATE`, `pg_stat_activity`), `nestjs-best-practices` (concorrenza e limiti del server),
  `auth-implementation-patterns` e `owasp-security` (sessioni separate, CSRF, limite ai tentativi), `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/**`,
`strumenti/collaudo/e2e/prep.js`, `strumenti/opencode/resoconto-a5-prova-multiutenza.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a5-prova-multiutenza.md`: elenco dei controlli con OK/KO prima e dopo, difetti trovati
(file:riga), correzioni, prove Jest, schermate guardate, cosa resta aperto e le domande per Ugo.

## Chiusura
Alla fine non lasciare lavori in background aperti (il comando deve terminare): niente `run_in_background` per i server; se hai acceso qualcosa in background, fermalo prima del messaggio finale.
