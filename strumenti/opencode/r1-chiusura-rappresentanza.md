# Pacchetto r1 — chiusura della Rappresentanza: giro completo delle prove + storico sui mandanti

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. La **Distribuzione non si tocca** (D-244).

## Compito
1. **Storico sui mandanti.** `app/backend/src/storico.ts` confronta ancora `interscambio_storico.fornitore_id` (id del
   vecchio fornitore, prima di D-243): il legame storico → mandante va riallineato (resoconto m1ab §5). Capisci come lo
   storico è usato oggi (pagine, Analisi, agenzie), scegli il minimo corretto (es. legame per P.IVA/ragione sociale al
   mandante, o colonna `mandante_id` con migrazione additiva e riempimento per P.IVA) e fallo. Prova Jest.
2. **Giro completo delle prove Jest** su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di
   `app/backend/.env` presa con grep, `decobrands_db` → `decobrands_test_m1`; prima `npx prisma migrate deploy` lì),
   **a gruppi** (`npx jest <suite…>`, mai tutto in un colpo: su Windows va in crash). Obiettivo 0 KO.
3. **Giro completo delle prove nel browser**: **tutte** le `strumenti/prove/app_*.py` che girano con `giro.sh` (elencale;
   quelle con firma diversa come `app_accesso.py` scrivile a parte), ognuna su database rifatto:
   ```bash
   export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
   bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_r1
   bash strumenti/collaudo/e2e/avvia-fe.sh
   bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_r1 <prova>
   ```
   Verifica prima che `prepara.sh` copi davvero il frontend aggiornato (corretto in a7 con `cygpath -w`). LibreOffice
   ora c'è: `app_analisi` deve passare anche il PDF. Comprese `app_multiutenza` e `app_carico` (a5). Obiettivo: 0 KO.
4. **Correggi** ogni KO: se la causa è nell'app, correggi lì (codice minimo, V12, V13, rimandi `// D-nn §19`); se la
   prova controlla un comportamento vecchio, aggiorna la prova e scrivilo. Le prove che falliscono se rilanciate sullo
   stesso database (dati di prova rimasti) vanno rese ripetibili (pulizia alla fine).
5. Guarda le schermate principali (Oggi, Documenti, Documento, Pratica, Bollettino, Liquidazioni, Analisi, Mandanti) a
   1440 e 768: se non puoi leggere immagini, scrivilo e controlla con asserzioni (niente scorrimento orizzontale).

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano. Alla fine nessun lavoro in background aperto.
- Migrazione solo se serve per lo storico (additiva). Documenti veri dei clienti: mai copiarli nel repository.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `postgresql-code-review` (se migrazione),
  `playwright-best-practices`, `webapp-testing`, `caveman`; caricale davvero.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`strumenti/prove/**`, `strumenti/collaudo/e2e/**` (non le cartelle di uscita da committare),
`specifica-crm-provvigioni.md` (solo se cambia una regola: riga §19), `strumenti/opencode/resoconto-r1-chiusura-rappresentanza.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-r1-chiusura-rappresentanza.md`: storico (scelta, file, prova); tabella di **tutte** le
suite Jest e prove browser con OK/KO prima e dopo; difetti trovati e correzioni (file:riga); cosa resta aperto.
