# Pacchetto `p1b-agenti-da-integra` — subagenti = agenti di Integra (D-225)

Modello: DeepSeek V4 pro (schema, migrazione, provvigioni). Database di prova: **`decobrands_test_p1b`**
(creato e migrato da Claude Code). Parte dopo P1a (commit `01de082`) e P0b (`008f720`).
Secondo dei tre pacchetti di schema: **P1a** anagrafica (fatto), **P1b** agenti (questo), **P1c** linee
(**non** toccare `linea` qui).

## Leggi prima
- `specifica-anagrafica-integra.md` §1.1, §2.5, §4.2 (tabella `agenti`), §5.
- `specifica-crm-provvigioni.md` §19 righe D-07, D-225, D-228.
- `strumenti/crm-viste-integra.sql` (vista `integra_v_agenti`) e `schema-db-integra.md` (agenti).
- `strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md` (com'è il modello dopo P1a).

## Compito
1. **Schema + una migrazione nuova**: `agenti` e `subagenti` **si fondono** in `agenti`:
   - `agenti`: `id`, `soggetto_id` (→ `soggetti`, NOT NULL: nome e P.IVA stanno sul master, niente
     `nome`/`cognome`/`email`/`telefono` sul ruolo), `codice` unique (`age_cod`, es. `021`),
     `agente_padre_id` (→ `agenti`, null; `age_agecod` `--` → null), `attivo`, `modificato_il`,
     `sincronizzato_il`;
   - **si cancella** la tabella `subagenti`;
   - le colonne che oggi puntano a `subagenti` (`interscambio.subagente_id`,
     `provvigioni_eccezioni.subagente_id`, liquidazioni e tutte le altre: trovale con `grep`)
     **puntano ad `agenti`**. Codice minimo: **tieni i nomi delle colonne** (`subagente_id`) se
     rinominarli moltiplica il diff; nel dominio Rappresentanza resta la parola «subagente».
   - `ordini_fornitore_testata.agente_id` (se esiste): valuta se serve ancora o se coincide con
     `subagente_id`; scrivi la scelta nel resoconto.
   - Le tabelle sono già vuote (P1a svuota, D-228): niente migrazione dei dati, ma metti in testa un
     `TRUNCATE` di sicurezza delle sole tabelle toccate (`agenti`, `subagenti`, `interscambio`,
     `provvigioni_eccezioni` e figlie) con commento «D-225/D-228: si reimporta da Integra».
2. **Sincronizzazione da Integra** (in `integra.ts` / `anagrafica-integra.ts`, accanto a clienti e
   fornitori; **solo lettura** dal ponte, D-100): legge `integra_v_agenti` e scrive
   `soggetti` (master dell'agente, per `codice_master`/`id_integra`) + `agenti` (codice, padre, attivo).
   Se alla vista manca un campo, aggiungilo in `strumenti/crm-viste-integra.sql` (solo viste) e in
   `prisma/ponte-prova.sql`.
3. **`030` DIREZIONALE = Decobrands** (D-225): non è un subagente da pagare. Nei calcoli delle
   provvigioni e nelle liquidazioni vale come «nessun subagente» (come `subagente_id` null oggi: la
   provvigione è tutta di Decobrands). **Un solo punto di verità**: una funzione/costante nel motore
   (es. `CODICE_DIREZIONE = '030'`), usata da backend e SQL con lo stesso criterio. Non compare fra i
   subagenti pagabili nelle liquidazioni né nei report subagenti.
4. **Backend**: `subagenti.ts` (pagina Subagenti) legge gli agenti; **niente più creazione/modifica a
   mano** di nome, codice, email (vengono da Integra, D-225): restano modificabili solo i campi propri
   del CRM se esistono (es. percentuali, eccezioni). Adatta `storico.ts`, `liquidazioni.ts`,
   `esporta-liquidazione.ts`, `analisi.ts`, `oggi.ts`, `pratiche.ts`, `documenti.ts`, `clienti.ts`,
   `fornitori.ts`, `soggetti.ts`, `motore/*`, `accesso.ts`, `registro-api.ts`, `errori.filter.ts`
   (`grep subagenti`). Nome del subagente = dal soggetto.
5. **Frontend**: pagina Subagenti e campi di ricerca: nome dal soggetto, codice Integra, padre; tolti i
   comandi di creazione/modifica dei dati che vengono da Integra (con un testo «Dati da Integra»).
   Componenti esistenti, niente pagine nuove.
6. **Prove**: adatta fixture e seed; prove nuove: sincronizzazione agenti (padre `--` → null, obsoleto →
   non attivo); `030` non riceve provvigioni né compare nella liquidazione; un cliente con agente `030`
   dà tutta la provvigione a Decobrands.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (.ts/.tsx),
`strumenti/crm-viste-integra.sql` (solo viste), `prototipo-alternativo/assets/guida.js` (testo della
pagina Subagenti), `strumenti/opencode/resoconto-p1b-agenti-da-integra.md`.
**Vietati**: spec, piano, `CLAUDE.md`, `package.json`.

## Regole
- V12, V13 (più tabelle = una transazione, registro compreso), D-100 (Integra mai, solo il ponte di prova).
- Codice minimo (ponytail), commenti `// D-225 §19` nei punti non ovvi.
- **Mai `decobrands_db`**. Ogni comando prisma/jest con l'URL di prova nella stessa riga (workdir
  `app/backend`):
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1b#')" npx jest …`
  e per prisma `DATABASE_URL="$(…stesso…)" npx prisma migrate dev --create-only --name agenti_da_integra`
  poi `… npx prisma migrate deploy`.
- Niente `cd`, **niente `/tmp`** né cartelle fuori dal progetto (anche per i log: leggi l'uscita diretta,
  `| tail`), niente `&`, lettura di `.env`, commit, push, porte 8001/8002.
- Il giro jest completo in un colpo va in crash su Windows: **suite a gruppi** (circa 15 per volta).

## Prove (0 KO)
`npx tsc --noEmit` in backend e frontend; **tutte** le suite jest a gruppi su `decobrands_test_p1b`;
elenca ogni gruppo e l'esito.

## Skill da caricare davvero (strumento `skill`)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p1b-agenti-da-integra.md`: file toccati, migrazione, scelte (nomi colonne,
`agente_id` della pratica), suite ed esito, rilievi delle skill e correzioni, **punti critici per Ugo**,
«Da documentare» (spec §4, §19, guida, piano). Riepilogo massimo 10 righe.
