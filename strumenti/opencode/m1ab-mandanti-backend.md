# Pacchetto m1ab — tabella `mandanti` (D-243): migrazione e backend

Modello: `deepseek/deepseek-v4-pro` (SQL e migrazioni, soldi, riconoscimento, permessi). Priorità di Ugo: **far
girare la Rappresentanza**. Il frontend (M1c) e il ritocco delle prove nel browser (M1d) sono pacchetti successivi.

## Da leggere prima (solo le parti indicate)
- `specifica-anagrafica-integra.md` §4.9 (tabella `mandanti`, D-243).
- `specifica-crm-provvigioni.md` §19 righe **D-243**, D-236, D-227, D-229, D-234; §7.4.
- `piano-lavoro-crm.md` riga **M1** (§10.3).
- `strumenti/opencode/resoconto-int2-mandanti-da-clienti.md` §A.1: elenco dei punti toccati (file:riga).
- Prima di cercare nel codice: `graphify query "<domanda>"`; leggi poi solo le righe trovate.

## Compito (DoD)
1. **Migrazione Prisma diretta** (nuova cartella in `app/backend/prisma/migrations/`, schema in
   `prisma/schema.prisma`):
   - nuova tabella **`mandanti`**: `id`, `cliente_id` BIGINT UNIQUE NOT NULL → `clienti` (ON DELETE RESTRICT), e le
     impostazioni del mandante che oggi stanno su `fornitori`: `giorni_attesa_conferma`, `giorno_bollettino`
     (CHECK 1–28), `tipo_provvigione` (CHECK maturato|fatturato), `giorni_incasso`, `spese_base_provvigione`,
     `raggruppamento` (CHECK documento|riga), `scaglioni_esatti`, `primo_documento_conferma`, `note`, `attivo`,
     `creato_il`, `modificato_il`. **Esserci in `mandanti` = abilitato alla Rappresentanza.**
   - le FK della **Rappresentanza** passano da `fornitore_id → fornitori` a **`mandante_id → mandanti`** su:
     `ordini_fornitore_testata` (pratiche), `documenti_in_arrivo`, `bollettini_testata`, `provvigioni_scaglioni`,
     `provvigioni_eccezioni`, `interscambio` (agenzie), `codici_fornitore` → rinominata **`codici_mandante`**.
     Migrazione **diretta**, niente colonne doppie: in `decobrands_db` questi fatti sono **0** (solo anagrafica);
     la migrazione deve comunque **fallire** (non perdere dati) se trova righe in quelle tabelle con `fornitore_id`
     valorizzato — un controllo `DO $$ … RAISE EXCEPTION` in testa.
   - da `fornitori` si tolgono `abilitato_rappresentanza` e le impostazioni del mandante spostate; resta
     `abilitato_distribuzione` (D-236 per la Distribuzione). Se una colonna serve ancora alla Distribuzione
     (es. scaglioni della Distribuzione), **fermati e scrivilo nel resoconto** invece di inventare.
   - dato da portare: il fornitore abilitato oggi (Gasper, P.IVA 121967733) → riga in `mandanti` sul **cliente**
     con la stessa P.IVA (codice 03266), con le sue impostazioni. Fatto **dentro la migrazione**, per P.IVA
     (`soggetti`), mai per nome; se la P.IVA dà 0 o più clienti, non inserire e lascia un `RAISE NOTICE`.
2. **Backend** (`app/backend/src/`): tutto ciò che per la Rappresentanza usava `fornitori`/`fornitore_id`/
   `abilitato_rappresentanza` passa a `mandanti`:
   - riconoscimento del documento (`proposta.ts` `risolviFornitore` e simili, `documenti.ts`): il mandante si cerca
     fra i **mandanti** (cliente di Integra) per **P.IVA** prima, poi ragione sociale con vocabolario `alias_letti`
     e pg_trgm come oggi; messaggio «Cliente non abilitato come mandante: aggiungilo in Mandanti» al posto di
     «Fornitore non abilitato» (D-236 ora vale per i mandanti);
   - motore (`motore/dati.ts` `fornitoreAbilitato`, `colonnaAbilitato`, `caricaDati`), bollettini, oggi,
     liquidazioni, analisi, pratiche, scaglioni, eccezioni, agenzie, codici;
   - API: nuovo modulo/rotte **`mandanti`** (elenco con ricerca, scheda, aggiungi un cliente come mandante, modifica
     impostazioni, togli = `attivo=false` se ha fatti, altrimenti cancella) con gli stessi permessi di oggi su
     `fornitori` (solo amministratori modificano). Le rotte `fornitori` restano per la Distribuzione.
   - Nomi nel codice e nelle risposte API: `mandante`, non `fornitore`, per la Rappresentanza.
   - Il seed (`prisma/seed/*`) crea i mandanti di prova come **clienti** + riga in `mandanti` (i numeri del seed
     §12 devono restare uguali).
3. **Prove Jest** (`app/backend/test/`): aggiorna le suite che creano fornitori abilitati (~25 file, 68 usi del
   flag) perché creino mandanti; `fornitori-abilitati.spec.ts` → `mandanti.spec.ts` (abilitazione, riconoscimento
   per P.IVA, documento di un cliente non mandante resta in attesa con il messaggio, permessi).
   **0 KO**, `npx tsc --noEmit` pulito.

## Regole del progetto (obbligatorie)
- **V12**: tutto sul backend, dal database; mai fidarsi dei valori del browser.
- **V13**: un'operazione su più tabelle = una `prisma.$transaction(async (tx) => …)`, tutto da `tx`, registro compreso.
- D-100: Integra sola lettura. Codice minimo (ponytail), italiano semplice, commenti brevi con rimando
  (`// D-243 §19`).
- Prove **solo** su `decobrands_test_m1` (già creato e migrato): `DATABASE_URL_TEST` = l'URL di `DATABASE_URL`
  (grep della sola riga da `app/backend/.env`) con `decobrands_db` → `decobrands_test_m1`. Dopo aver aggiunto la
  migrazione, applicala lì con `npx prisma migrate deploy` (DATABASE_URL puntato a `decobrands_test_m1`).
- **Mai** `decobrands_db`, mai `prisma migrate dev`/`reset` su altro che `decobrands_test_m1`, mai porte 8001/8002,
  mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Jest a pezzi (`npx jest <suite>`), non tutto in un colpo (su Windows va in crash).
- Niente `cd` (usa `npm --prefix app/backend …` o percorsi), niente `/tmp`, niente `&`.
- Skill da caricare davvero (strumento `skill`): `postgresql-code-review`, `owasp-security`, `code-review`,
  `ponytail-review`, `caveman`. Applica i rilievi veri prima di chiudere.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`,
`strumenti/opencode/resoconto-m1ab-mandanti-backend.md` (nuovo).
Vietati: `app/frontend/**`, documenti di specifica e piano (li aggiorna il pacchetto di documentazione), `.env`.

## Resoconto
`strumenti/opencode/resoconto-m1ab-mandanti-backend.md`: migrazione (SQL), file toccati, rotte API nuove/cambiate
(per M1c), prove ed esito (suite per suite), rilievi delle review e cosa è stato corretto, dubbi, sezione
«Da documentare» (testo pronto per spec §7.4/§19, guida, piano).
