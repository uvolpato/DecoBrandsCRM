# Pacchetto `p1a-anagrafica-come-integra` — schema e codice: soggetti, clienti, fornitori, sedi (D-224)

Modello: DeepSeek V4 pro. Database di prova: **`decobrands_test_p1a`** (creato e migrato da Claude
Code). È il primo di tre pacchetti di schema: **P1a** anagrafica (questo), **P1b** agenti (fusione
`subagenti` → `agenti`, `030`), **P1c** linee. **Non toccare** agenti/subagenti né `linea` qui.

## Leggi prima
- `specifica-anagrafica-integra.md` per intero (soprattutto §2, §4.1, §4.2 clienti/fornitori, §4.3,
  §4.4, §5) — è la specifica di questo lavoro.
- `specifica-crm-provvigioni.md` §19 righe D-219, D-224, D-227, D-228.
- `schema-db-integra.md` §2–§4 e `strumenti/crm-viste-integra.sql` (viste del ponte).

## Compito
Ricalcare l'anagrafica di Integra **lasciando il programma funzionante** (backend e frontend
compilano e le prove passano):
1. **Schema** (`app/backend/prisma/schema.prisma`) + **una migrazione nuova**:
   - `soggetti` = master di Integra: `id_integra` (unique), `codice_master` (unique, chiave), dati
     descrittivi sul master (ragione sociale, ragione sociale 2, cognome/nome, indirizzo, cap, città,
     provincia, paese), **`piva_paese` + `piva_numero`** (mai il prefisso dentro il numero),
     codice fiscale, `attivo`, `modificato_il`, `sincronizzato_il`;
   - `clienti`, `fornitori` = **solo ruolo**: `soggetto_id`, `codice` di Integra, `codice_agente`
     (solo clienti, testo, il legame vero agli agenti arriva in P1b), `attivo`, date + i campi
     **propri del CRM** che già esistono sul fornitore (regole di provvigione, giorni, D-223
     `primo_documento_conferma`, ecc.: **restano**);
   - **si cancellano** `clienti_versioni` e `fornitori_versioni`; dove il codice leggeva la versione
     corrente si legge il soggetto;
   - **fotografia leggera sulla pratica** (`ordini_fornitore_testata`): ragione sociale, `piva_paese`,
     `piva_numero`, indirizzo di cliente e fornitore come erano alla creazione della pratica; si
     scrive alla creazione e **non** si aggiorna con le modifiche dell'anagrafica; pagine e
     esportazioni della pratica mostrano la fotografia;
   - `sedi`: collegamento al soggetto della sede (`sede_soggetto_id`) e al cliente principale,
     niente indirizzo proprio (sta sul soggetto della sede);
   - `recapiti`, `persone`, `persone_contatti`, `fatturazione`, `gruppi`, `settori`: **restano**
     (adatta solo le FK se servono);
   - **svuotamento (D-228)**: la migrazione, **prima** di cambiare le tabelle, svuota con `TRUNCATE
     … CASCADE` esattamente le tabelle del §5 punto 2 di `specifica-anagrafica-integra.md` e **non**
     tocca `utenti`, `utenti_aree`, `accessi_link`, `sessioni`, `impostazioni`, `registro`,
     `servizi_esecuzioni`, `modifiche`, `gruppi`, `settori`. Così non serve migrare i dati vecchi.
     Scrivi in testa alla migrazione un commento chiaro «svuota l'anagrafica e le pratiche: D-228».
2. **Backend**: adatta tutti i servizi che leggono o scrivono queste tabelle (anagrafiche,
   sincronizzazione da Integra in `integra.ts`/`soggetti.ts`, pratiche, documenti, proposta,
   bollettini, liquidazioni, Analisi, esportazioni, ricerca delle entità). Trovali con
   `graphify query` e `grep` su `clienti_versioni`, `fornitori_versioni`, `corrente`, `piva`.
   - La sincronizzazione da Integra scrive `soggetti`/`clienti`/`fornitori` con la nuova forma
     (P.IVA divisa dal campo paese: `cli_stacod` `086`=IT, `094`=DE, `050`=NL, altrimenti come
     da `schema-db-integra.md`). L'import vero e l'allineamento ogni minuto arrivano dopo (P2, P8):
     qui basta che la sincronizzazione esistente funzioni con lo schema nuovo.
   - Le ricerche per P.IVA confrontano `piva_numero` (e il paese se dato).
3. **Frontend** (`app/frontend`): adatta le pagine e i componenti che mostrano P.IVA, ragione sociale
   o versioni: P.IVA mostrata come `IT 01234567890`; la pratica mostra la fotografia. Niente pagine
   nuove. Componenti esistenti, niente classi CSS nuove se non servono (`grep` su `stile.css`).
4. **Prove**: adatta seed e fixture di prova (`app/backend/test/`, `prisma/seed*`) alla forma nuova;
   aggiungi prove: P.IVA divisa dalla sincronizzazione; la fotografia della pratica non cambia se
   cambia il soggetto; la migrazione non tocca utenti e impostazioni.

## File ammessi
`app/backend/prisma/**` (schema, migrazione nuova, seed), `app/backend/src/**`,
`app/backend/test/**`, `app/frontend/**` (solo `.ts`/`.tsx`, niente dipendenze nuove),
`strumenti/crm-viste-integra.sql` (solo se serve un campo in più, **solo viste**, solo lettura),
`strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md`.
**Vietati**: spec, piano, `CLAUDE.md`, prototipo, `package.json`.

## Regole
- V12: calcoli e controlli solo sul backend, dal database. V13: più tabelle = una transazione
  (`prisma.$transaction(async (tx) => …)`, registro compreso). D-100: Integra solo lettura.
- Codice minimo (ponytail): niente astrazioni nuove; commenti brevi `// D-224 §19` nei punti non ovvi.
- **Mai `decobrands_db`**. Ogni comando prisma/jest con l'URL di prova nella stessa riga
  (workdir `app/backend`):
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1a#')"`
  e per prisma `DATABASE_URL="$DATABASE_URL_TEST" npx prisma migrate dev --create-only …` poi
  `DATABASE_URL="$DATABASE_URL_TEST" npx prisma migrate deploy`.
- Niente `cd`, `/tmp`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Integra mai.
- Il giro completo jest in un colpo va in crash su Windows: lancia le suite **a gruppi**.

## Prove (0 KO)
`npx tsc --noEmit` in `app/backend` e `app/frontend`; **tutte** le suite jest a gruppi con
`DATABASE_URL_TEST`; elenca nel resoconto ogni suite e l'esito.

## Skill da caricare davvero (strumento `skill`)
`postgresql-code-review` (migrazione), `owasp-security` (dati di Integra), `code-review`,
`ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md`: file toccati (elenco), migrazione,
suite ed esito, rilievi delle skill e correzioni, dubbi, **punti critici per Ugo**, sezione «Da
documentare» (testo per spec §4, §19, guida, piano). Riepilogo massimo 10 righe.
