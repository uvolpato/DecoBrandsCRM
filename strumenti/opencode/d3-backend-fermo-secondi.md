# Pacchetto d3 — diagnosi: il backend non risponde per 3–4 s, poi schermata scura con rotella, poi riparte

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Cosa ha visto Ugo (02/12, in produzione, mentre inseriva le agenzie dopo il primo import)
Per 3–4 secondi l'app non ha risposto; poi è comparsa una **schermata scura con una rotella**; poi è ripartita da sola.
Non sa se coincideva con un caricamento di file, un aggiornamento (deploy) o altro. La produzione è su un altro server:
**i suoi log non sono leggibili da qui**. Si lavora sul codice e con misure sull'ambiente di prova.

## Compito
1. **Che cos'è la schermata scura con la rotella?** Trova chi la disegna: pagina di attesa di Caddy durante il deploy
   (`maintenance.flag`, `specifica-manutenzione-caddy.md`, D-213/D-215), `handle_errors` di Caddy su 502/503 col
   backend giù, `loading.tsx`/`error.tsx`/sagome di Next, blocco del guscio, ecc. Questo dice già se il backend era
   **fermo/riavviato** (Caddy) o solo **lento** (Next).
2. **Cosa può fermare o riavviare il backend** per qualche secondo:
   - blocco del ciclo degli eventi di Node: chiamate sincrone (`*Sync`, `execSync`, `bcrypt`/`scrypt` sincroni,
     `JSON.parse` di cose grandi, lettura PDF, calcoli pesanti come `caricaDati`/`fattiAnalisi` su tutto il db);
   - **aggiornamento dal vivo ogni 10 s** (D-248, `app/frontend/lib/aggiorna.ts`): con più utenti e più schede, quante
     chiamate al minuto e quanto costa ognuna (ricarica tutto il db?) — misura sul db di prova con i dati di un import
     reale per volume (crea dati finti in quantità realistica, es. qualche migliaio di clienti/agenzie, se serve);
   - conversione Excel → PDF (D-250, LibreOffice), lettura in coda (D-245/D-246), import di Integra, sincronizzazione
     delle viste del ponte ogni pochi secondi: qualcosa di sincrono o che satura le connessioni Prisma (pool);
   - errori non gestiti che fanno cadere il processo (promesse rifiutate, `unhandledRejection`) e il riavvio
     automatico (chi lo riavvia in produzione? `avvia-esercizio.bat`, servizio, ecc.);
   - `deploy.cmd` (ricompila e riavvia: è quello che Ugo può aver visto se era in corso).
3. **Misura** sull'ambiente di prova (`bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_d3`, backend di prova,
   mai 8001/8002): tempi delle rotte più chiamate dall'aggiornamento dal vivo e durante l'inserimento di un'agenzia
   (con dati in quantità realistica), ritardo del ciclo degli eventi (es. `perf_hooks.monitorEventLoopDelay`) mentre
   girano caricamento, conversione Excel e lettura.
4. **Correggi** quello che è chiaramente un difetto (codice minimo, V12, V13, rimandi `// D-nn §19`): es. una chiamata
   sincrona pesante, un errore non gestito che fa cadere il processo, un calcolo rifatto a ogni richiesta che si può
   evitare senza cambiare i numeri. **Niente migrazioni**; se la correzione cambia una regola o un comportamento
   visibile, non farla: scrivila come proposta per Ugo.
5. Scrivi per Ugo **cosa guardare sul server di produzione** per confermare (file di log del backend e di Caddy, nomi
   dei file e cosa cercare: riavvio, 502, errore, «listening on», orario), con i comandi esatti di Windows.

## Prove
Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep,
`decobrands_db` → `decobrands_test_m1`) per ciò che tocchi; browser con `giro.sh` sulle prove toccate
(`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`, `prepara.sh` →
`avvia-fe.sh` → `giro.sh decobrands_test_e2e_d3 <prova>`). 0 KO; `tsc` pulito.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto
  (backend e frontend di prova fermati).
- Skill (strumento `skill`): `performance`, `nestjs-best-practices`, `supabase-postgres-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/**`,
`strumenti/collaudo/e2e/**` (non le uscite), `strumenti/opencode/resoconto-d3-backend-fermo-secondi.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-d3-backend-fermo-secondi.md`: chi disegna la schermata scura e cosa significa; cause
possibili in ordine di probabilità con prove/misure (tempi, ritardo del ciclo degli eventi); correzioni fatte
(file:riga) e prove; proposte per Ugo; **cosa controllare sul server di produzione** (comandi esatti).
