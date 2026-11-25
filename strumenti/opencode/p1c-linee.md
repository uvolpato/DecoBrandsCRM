# Pacchetto `p1c-linee` — colonna `linea` (Rappresentanza / Distribuzione, D-226)

Modello: DeepSeek V4 pro (schema, migrazione, unicità di bollettini e liquidazioni). Database di prova:
**`decobrands_test_p1c`** (creato e migrato da Claude Code). Parte dopo P1a (`01de082`), P0b
(`008f720`), P1b (`bb67de1`). Ultimo dei tre pacchetti di schema.

## Leggi prima
- `specifica-anagrafica-integra.md` §1.1 (dove sta la linea, unicità) e §4 (righe su `linea`).
- `specifica-crm-provvigioni.md` §19 riga D-226.
- Resoconti di P1a e P1b in `strumenti/opencode/`.

## Compito (solo schema + il minimo perché tutto funzioni come oggi)
1. **Schema + una migrazione nuova**: colonna `linea` `VARCHAR(20) NOT NULL DEFAULT 'rappresentanza'`
   con `CHECK (linea IN ('rappresentanza','distribuzione'))` su **esattamente** queste 6 tabelle:
   `provvigioni_scaglioni`, `provvigioni_eccezioni`, `interscambio`, `ordini_fornitore_testata`,
   `bollettini_testata`, `liquidazioni`. Nessuna tabella nuova.
2. **Unicità con la linea** (sostituiscono le attuali; trova i nomi veri nello schema e nelle migrazioni):
   - bollettini `(fornitore_id, linea, mese, anno)` (o i nomi di colonna veri del periodo);
   - liquidazioni `(linea, anno, trimestre)`;
   - provvigioni_scaglioni `(fornitore_id, linea, sconto_min, valido_dal)`;
   - l'`EXCLUDE` dei periodi di `interscambio` per `(cliente, fornitore, linea)`; idem per qualsiasi
     altro `EXCLUDE`/unique di `provvigioni_eccezioni` che oggi definisce «uno solo per periodo».
3. **Codice**: il minimo perché backend e frontend restino com'è oggi = tutto in **Rappresentanza**.
   - Ogni `upsert`/`findUnique`/`ON CONFLICT` che usa una delle unicità cambiate va adattato (passa
     `linea: 'rappresentanza'` o la linea del contesto, es. quella della pratica).
   - Dove il codice cerca percentuali, eccezioni o legami agente × cliente × fornitore per una pratica,
     filtra per la **linea della pratica** (un solo punto: il caricamento dei dati del motore in
     `motore/dati.ts` e l'SQL equivalente se c'è). Così una riga `distribuzione` non entra mai in un
     calcolo di Rappresentanza.
   - Un tipo `Linea = 'rappresentanza' | 'distribuzione'` in un posto solo (motore), riusato.
   - **Niente** selettore della linea nelle pagine, niente API nuove (arrivano in P3/P4): il default
     basta.
4. **Prove**: adatta fixture se serve; prove nuove:
   - due bollettini dello stesso fornitore e mese, uno per linea → entrambi ammessi; due nella stessa
     linea → errore di unicità;
   - due liquidazioni dello stesso trimestre, una per linea → ammesse;
   - scaglioni `distribuzione` dello stesso fornitore **non** cambiano il calcolo di una pratica di
     Rappresentanza;
   - `interscambio`: stesso cliente e fornitore, periodi sovrapposti, linee diverse → ammesso.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (.ts/.tsx, solo
se un tipo lo richiede), `strumenti/opencode/resoconto-p1c-linee.md`.
**Vietati**: spec, piano, `CLAUDE.md`, prototipo, `package.json`.

## Regole
- V12, V13, D-100. Codice minimo (ponytail), commenti `// D-226 §19` nei punti non ovvi.
- **Mai `decobrands_db`**. Ogni comando prisma/jest con l'URL di prova costruito nella stessa riga
  (workdir `app/backend`), mai `export` con l'URL in chiaro:
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1c#')" npx jest …`
  e per prisma `DATABASE_URL="$(…stesso con test_p1c…)" npx prisma migrate dev --create-only --name linee`
  poi `… npx prisma migrate deploy`.
- ⚠ **MAI `/tmp`**, mai `>` verso file fuori dal progetto: due sessioni si sono chiuse così, senza
  resoconto. Leggi jest direttamente: `… npx jest <suite> 2>&1 | grep -E "✕|●|Tests:|Suites:" | head -60`.
- Niente `cd`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Jest **a gruppi** (~15 suite).

## Prove (0 KO)
`npx tsc --noEmit` in backend e frontend; **tutte** le suite jest a gruppi su `decobrands_test_p1c`;
elenca ogni gruppo e l'esito.

## Skill da caricare davvero (strumento `skill`)
`postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p1c-linee.md`: file toccati, migrazione (vincoli vecchi → nuovi), punti
del codice adattati, gruppi jest ed esito, rilievi delle skill, **punti critici per Ugo**, «Da
documentare». Riepilogo massimo 10 righe.
