# Resoconto — pacchetto `p2-import-da-integra` (vista sedi + import completo, D-228)

Modello: DeepSeek V4 pro. Skill caricate davvero: `postgresql-code-review`, `owasp-security`,
`code-review`, `ponytail-review`, `caveman`.

Riepilogo (≤10 righe): vista `public.integra_v_destinazioni` (una riga per destinazione dell'azienda
`001`, sede = master a sé, padrone risolto per codice con LEFT JOIN). Sincronizzazione delle sedi in
`integra.ts` dopo clienti/fornitori (soggetto sede per `codice_master`, riga `sedi`, `spedizione` per
`SP`, senza padrone → anomalia `integra.sede_senza_padrone`). Comando `importa-integra.ts` (npx
ts-node, `--prova` rollback, rifiuta DB non vuoto salvo `--forza`, stampa i controlli §5 punto 4).
Ponte di prova esteso con `integra_v_destinazioni`. **67 suite 0 KO, `tsc --noEmit` 0.**

---

## 1. File toccati

- `strumenti/crm-viste-integra.sql`: nuova vista `integra_v_destinazioni` + GRANT SELECT.
- `app/backend/prisma/ponte-prova.sql`: tabella `integra_v_destinazioni` (DDL, come le altre).
- `app/backend/prisma/ponte-prova.ts`: GRANT sulla nuova tabella; `codice_master` sui clienti del
  seed (prima null: ora il padrone si risolve per codice); 3 righe di destinazioni (pura, anche
  cliente, senza padrone).
- `app/backend/src/integra.ts`: `RigaSede`, `VISTE.sedi`, `datiSede`/`datiDescrittivi`, `applicaSede`,
  `Conteggi.sedi`, giro che legge anche `sedi` (dopo clienti/fornitori), testo `sedeSenzaPadrone`.
- `app/backend/prisma/importa-integra.ts` (**nuovo**): import completo, `importaIntegra` esportata.
- `app/backend/test/integra.spec.ts`: 2 prove nuove sulle sedi; `pulisciPonte` tronca anche
  `integra_v_destinazioni`.
- `app/backend/test/importa-integra.spec.ts` (**nuovo**): 3 prove dell'import.

## 2. Vista `integra_v_destinazioni` (colonne e sorgente)

| Colonna | Da | Note |
|---|---|---|
| `id_integra` | `clienti.cli_cdcli` (master della destinazione) | join `d.dst_clicdcli` |
| `codice_master` | `clienti.cli_cdclistr` (master destinazione) | chiave del soggetto sede |
| `padrone_codice_master` | `clienti.cli_cdclistr` (master padrone) | LEFT JOIN: `cliazi.cla_tipo='C' AND cla_cod=dst_clacod` → `cla_clicdcli` |
| `tipo` | `destinazioni.dst_dsfcod` | SP/DL/SA/`--` |
| `ragione_sociale`/`piva`/`codice_fiscale`/`indirizzo`/`cap`/`citta`/`provincia`/`email` | master destinazione (`cli_*`) | l'indirizzo sta sul master, non su `destinazioni` (non c'è) |
| `paese` | `cli_stacod` → 086/094/050 = IT/DE/NL | come le altre viste |
| `attivo` | `cli_obsoleto=0 AND dst_obsoleto=0` | |
| `modificato_il` | GREATEST di `dst_dtvar/oravar/minvar`, `cli_dtvar/…`, `dst_dtins/orains/minins` | stesso stile delle altre |

⚠ **Colonne `destinazioni` da verificare sul vero:** `schema-db-integra.md` **non** documenta la
tabella `destinazioni`. I nomi `dst_clacod`/`dst_clicdcli`/`dst_dsfcod`/`dst_obsoleto` vengono dalla
specifica §2.4/§4.3 e dal `resoconto-verifica-clienti-stessa-piva.md` (che ha eseguito la query
`a.cla_cod = d.dst_clacod` con successo); le colonne data `dst_dtins/orains/minins` sono **per
analogia** con `clienti` (solo `dst_dtvar/oravar/minvar` è confermata da §2.4). Claude Code deve
verificare i nomi veri sulla tabella reale prima di applicare la vista al ponte vero.

## 3. Comando di import — istruzioni esatte per Claude Code

Lo script è `app/backend/prisma/importa-integra.ts`, si lancia con `npx ts-node prisma/importa-integra.ts`
(nessuna voce in `package.json`, `tsx` non c'è). Scrive su `DATABASE_URL`; il ponte si legge **sempre**
con `creaPonte` (sola lettura, D-100) dalla configurazione già usata dal giro: sezione Integra delle
Impostazioni (letta da `integfraConfig`) oppure `PONTE_URL`.

1. **Prima**: applicare la vista al ponte vero (eseguire `strumenti/crm-viste-integra.sql`), **dopo**
   aver verificato i nomi delle colonne `dst_*` (§2).
2. **Prova** (su un database di destinazione di prova, non tocca `decobrands_db`):
   `DATABASE_URL=<destinazione di prova> PONTE_URL=<ponte> npx ts-node prisma/importa-integra.ts --prova`
   → esegue tutto in una transazione e fa ROLLBACK, stampa conteggi e controlli §5 punto 4.
3. **Giro vero** (solo con il via di Ugo): `pg_dump` di `decobrands_db`, poi applicare le migrazioni
   P1a+P1b+P1c (già contengono lo svuotamento D-228) **insieme al codice nuovo**, poi
   `npx ts-node prisma/importa-integra.ts` con `DATABASE_URL` su `decobrands_db` e il ponte configurato.
   Senza `--prova` fa il commit. Rifiuta da solo se l'anagrafica non è vuota; `--forza` salta il controllo.

## 4. Prove

- `npx tsc --noEmit` in `app/backend`: **0 errori**.
- Giro completo `npx jest` su `decobrands_test_p2`: **67 suite, 998 passate, 1 skip, 0 KO**.
- Suite nuove: `importa-integra` (3), prove sedi in `integra` (2). Gruppi rilevanti tutti verdi:
  `integra`, `anagrafica-integra`, `soggetti`, `clienti`, `fornitori`, `subagenti`, `direzione-030`,
  `linee`, `vincoli`, `seed`, `sistema`(+`sistema-dati`), `impostazioni`, `casella`, `lettura`.

Prove nuove (comportamento richiesto dal pacchetto):
- sede pura → soggetto senza ruolo + riga `sedi` con `spedizione`; sede che è anche cliente → stesso
  soggetto del cliente; senza padrone → soggetto creato ma niente riga, anomalia aperta.
- `--prova` non lascia righe; l'import rifiuta un database non vuoto.

## 5. Rilievi delle skill

- **postgresql-code-review** — nessun rilievo vero: vista in sola lettura coerente con le altre
  (`GREATEST`/`to_timestamp`, LEFT JOIN per il padrone). Unico punto: i nomi `dst_*` non sono
  documentati in `schema-db-integra.md` (§2): da verificare sul vero prima dell'import reale.
- **owasp-security** — nessun rilievo: query parametrizzate (`$1`), `schema` da `integraConfig`
  validato come identificativo (regex) o `public`, colonne da costante `VISTE`; ponte in sola lettura
  (`default_transaction_read_only=on`); errori ripuliti con `pulisci` (mai URL/password nei log). Lo
  script non ha superficie HTTP.
- **code-review** — corretto: una transazione per l'import (V13), `--prova` con `ProvaRollback`
  (stesso schema di `import-storico.ts`), controlli calcolati dentro la transazione (riflettono lo
  stato importato anche in prova). Deduplica dei soggetti per `codice_master` in memoria (evita
  doppioni sui soggetti cliente=fornitore=sede).
- **ponytail-review** — tolta la duplicazione `datiCliente`/`datiSede` (estratto `datiDescrittivi`);
  nessuna astrazione in più. `net: -0 righe` (il diff è quasi tutto codice nuovo necessario).

## 6. Punti critici per Ugo

1. **`codici_esterni` e la sincronizzazione dopo l'import (già segnalato in P1a, da P8).** L'import
   non scrive `codici_esterni`: il codice di ruolo sta su `clienti`/`fornitori`/`agenti`. Ma il giro
   (`applicaCliente`/`applicaFornitore`) trova il cliente per `codici_esterni` (`identita`): dopo
   l'import troverà vuoto e **ignorerà** clienti e fornitori (D-111). Le **sedi** invece si trovano
   per `codice_master`, quindi si aggiornano da subito. La ripulitura (`codici_esterni` → codice sul
   ruolo) è lavoro di P8; finché non c'è, la sincronizzazione dei clienti/fornitori è inerte.
2. **Colonne `dst_*` non documentate**: da verificare sulla tabella reale `destinazioni` prima del
   giro vero (§2). Se `dst_dtins`/`dst_orains`/`dst_minins` non esistono, togliere quelle righe dal
   `GREATEST` (resta `dst_dtvar` + `cli_dtvar`).
3. **`spedizione = true per SP`**: è la regola del pacchetto (da `tipo`, non da un campo
   `dst_spedizione`, che pure esiste in Integra). Se in futuro la spedizione va letta dal campo vero,
   basta aggiungere la colonna alla vista.
4. **`--forza` è best-effort**: su un DB non vuoto può fallire sui ruoli duplicati (non è un merge).
   È solo la leva per saltare il controllo di vuotezza quando l'operatore sa quello che fa.

## 7. Da documentare (spec §4/§19, guida, piano)

- Spec §4.3/§4.7: la vista `integra_v_destinazioni` per l'import delle sedi (campi e sorgenti, §2).
- Spec §19: nessuna decisione nuova; D-228 implementata (import solo dopo lo svuotamento, sedi per
  `codice_master`, `spedizione` per `SP`).
- Piano: pacchetto P2 da chiudere (vista + sync sedi + comando di import); resta aperto il punto
  critico 1 (ripulitura `codici_esterni`) per P8.
- Guida: nessuna pagina nuova; la scheda *Stato del sistema* mostrerà il conteggio `sedi` del giro
  (nuovo campo `misure.sedi`) senza altre modifiche.
