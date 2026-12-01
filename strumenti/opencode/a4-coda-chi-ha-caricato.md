# Pacchetto a4 — pagine condivise aggiornate dal vivo, chi ha caricato il documento, «Solo i miei» (D-248)

Modello: `deepseek/deepseek-v4-pro` (migrazione, più pagine, più utenti). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare nel codice:
`graphify query "<domanda>"`, poi leggi solo le righe trovate.

## Richiesta di Ugo (01/12)
Più persone lavorano insieme sul CRM. Nelle **pagine condivise** (soprattutto la **coda dei documenti** —
`app/frontend/app/(app)/documenti/`, e Oggi) ognuno deve vedere il lavoro degli altri senza ricaricare a mano;
nella coda si deve vedere **chi ha caricato** ogni file e poterla filtrare con un **flag «Solo i miei»**.

## Compito (DoD)
1. **Chi ha caricato.** Oggi `documenti_in_arrivo.utente_id` è «chi ha caricato **o controllato**» (D-33): viene
   sovrascritto. Verifica nel codice. Se si perde chi ha caricato, aggiungi con una **migrazione** la colonna
   `caricato_da_id` BIGINT NULL → `utenti` (ON DELETE SET NULL), indice; riempila per i caricamenti dal server
   (utente della sessione, mai dal browser); per i documenti esistenti riempila dove si ricava con certezza (es.
   registro eventi del caricamento), altrimenti NULL. Le email: NULL, si mostra «Email».
   Applica la migrazione su `decobrands_test_m1` (`npx prisma migrate deploy`).
2. **API della coda** (`GET /documenti`…): restituisce il nome di chi ha caricato e accetta `solo_miei=1` (filtro
   fatto dal server sull'utente della sessione). I conteggi dei segmenti (D-23) contano anche con questo filtro.
3. **Pagina Documenti**: colonna «Caricato da» (nome; «Email» per quelli arrivati per posta); nella barra dei filtri
   una casella **«Solo i miei»** (componente esistente; se manca un tipo `casella` in FilterBar aggiungilo in modo
   parametrico), ricordata con il resto della schermata (`registra`, ritorno nello stesso punto) e nel riepilogo.
4. **Aggiornamento dal vivo** delle pagine condivise: Documenti (coda e stati «In lettura»), Oggi, Pratiche, Pratica
   e Documento aperti. Ricarica silenziosa ogni ~10 s **solo con la scheda del browser visibile**
   (`document.visibilityState`), senza sagome, senza perdere filtri, ordinamento, pagina, scorrimento, selezione e
   finestre aperte (se una finestra/modifica è aperta, non toccare i suoi campi). Un solo meccanismo riusabile (hook
   in `app/frontend/lib/`), non copiato pagina per pagina. Se un documento aperto viene cambiato da un altro
   utente mentre lo guardi, un avviso discreto «Aggiornato da <nome>» invece di sovrascrivere ciò che stai scrivendo.
   Niente WebSocket: basta la ricarica periodica.
5. **Documentazione**: spec `specifica-crm-provvigioni.md` **D-248** in §19 (01/12/2026; perché: più utenti
   lavorano sulla stessa coda; chi: Ugo), *Perché* nella sezione Documenti e §16.4 (componente/hook), versione in
   testa; `lib/guida.ts`; `piano-lavoro-crm.md` attività con ore **da approvare**; poi
   `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con
  grep, `decobrands_db` → `decobrands_test_m1`): caricato_da dalla sessione (anche se il corpo manda altro), non
  cambia quando un altro utente controlla il documento, `solo_miei` filtra e i conteggi seguono. 0 KO; `tsc` pulito.
- Browser: aggiorna `strumenti/prove/app_documenti.py` (colonna, casella «Solo i miei», ritorno nello stesso punto,
  aggiornamento dal vivo con un secondo contesto del browser che carica un file: compare nella pagina del primo
  senza ricaricare). Comandi in `strumenti/opencode/m1d-mandanti-prove-browser.md` §3, db `decobrands_test_e2e_a4`;
  0 KO; schermate a 1440 e 768 guardate.

## Regole
- V12, V13, rimandi `// D-248 §19`. Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente
  commit/push, niente lettura intera di `.env`. Niente `cd`, niente `/tmp`, niente `&`. Codice minimo.
- Skill (strumento `skill`): `postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`,
  `vercel-react-best-practices`, `playwright-best-practices`, `caveman`; caricale davvero, applica i rilievi veri.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`strumenti/prove/**`, `strumenti/collaudo/e2e/prep.js`, `specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`,
`prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-a4-coda-chi-ha-caricato.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a4-coda-chi-ha-caricato.md`: migrazione, rotte, hook, file, prove, review, ore da
approvare, cosa fare in produzione.

## Chiusura
Alla fine non lasciare lavori in background aperti (il comando deve terminare): niente `run_in_background` per i server; se hai acceso qualcosa in background, fermalo prima del messaggio finale.
