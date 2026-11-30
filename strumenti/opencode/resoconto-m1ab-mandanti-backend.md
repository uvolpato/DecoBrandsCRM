# Resoconto pacchetto m1ab — tabella `mandanti` (D-243): migrazione e backend

Modello: `deepseek/deepseek-v4-pro`. Stato: **migrazione e backend fatti (compilano); prove Jest non finite** (conversione dei test in corso).

## 1. Migrazione (fatta, applicata su `decobrands_test_m1`)

`app/backend/prisma/migrations/20261130120000_mandanti/migration.sql`:

- **Guardia** `DO $$ … RAISE EXCEPTION`: fallisce se trova fatti con `fornitore_id` valorizzato su
  `ordini_fornitore_testata`, `documenti_in_arrivo`, `bollettini_testata`, `provvigioni_scaglioni`,
  `provvigioni_eccezioni`, `interscambio`, `codici_fornitore` (migrazione diretta, nessuna perdita di dati).
- **Tabella `mandanti`**: `cliente_id` UNIQUE → `clienti` (RESTRICT), e le impostazioni del mandante
  (`giorni_attesa_conferma`, `giorno_bollettino` CHECK 1–28, `tipo_provvigione` CHECK maturato|fatturato,
  `giorni_incasso`, `spese_base_provvigione`, `raggruppamento` CHECK documento|riga, `scaglioni_esatti`,
  `primo_documento_conferma`, `note`, `attivo`, `creato_il`, `modificato_il`). Esserci = abilitato.
- **FK dirette** `fornitore_id` → `mandante_id` (drop FK + rename colonna + nuova FK + rename indici) su
  `ordini_fornitore_testata`, `documenti_in_arrivo`, `bollettini_testata`, `provvigioni_scaglioni`,
  `provvigioni_eccezioni`, `interscambio`. `codici_fornitore` → **`codici_mandante`**.
- **Fotografia** della pratica: `fornitore_*` → `mandante_*` (4 colonne).
- **Da `fornitori`** tolti `abilitato_rappresentanza` e le impostazioni; restano `attivo` (Integra),
  `abilitato_distribuzione`, ruolo e timestamp.
- **Gasper** (P.IVA 121967733) → riga in `mandanti` sul cliente 03266, per P.IVA (`soggetti`); `RAISE NOTICE`
  se 0 o più clienti.
- `alias_letti.tipo` CHECK: `fornitore` → `mandante`.

## 2. File toccati (backend `src/`)

- `motore/dati.ts`, `motore/motore.ts`: il «fornitore» del motore per la Rappresentanza è ora il **mandante**
  (nome dal `cliente.soggetto`); `fornitoreAbilitato` → **`mandanteAbilitato`** (esistenza + `attivo`),
  `colonnaAbilitato` rimosso, `caricaDati`/`caricaDatiPratica`/`caricaDatiBollettino`/`ultimaChiusura`
  leggono `mandante_id`. Campo interno del motore rinominato `fornitore_id` → `mandante_id`.
- `proposta.ts`: `risolviFornitore` → **`risolviMandante`** (per **P.IVA prima**, poi ragione sociale con
  `alias_letti` tipo `mandante` e pg_trgm `mandantiSimili`); esito `fornitore_non_abilitato` ora guarda `mandanti`.
- `documenti.ts`, `lettura.ts`: ri-risoluzione con `risolviMandante`; messaggio
  «Cliente non abilitato come mandante: aggiungilo in Mandanti»; `imparaAlias` tipo `mandante`; fotografia `mandante_*`.
- `fornitori.ts` → **`MandantiController`** (`@Controller('mandanti')`, `db.mandanti`), rotte **`aggiungi`**
  (`POST /mandanti`) e **`togli`** (`DELETE /mandanti/:id`: `attivo=false` se ha fatti, altrimenti cancella),
  scaglioni ed eccezioni su `mandante_id`. `EccezioniController` resta su `/eccezioni`.
- `clienti.ts`, `codici-fornitore.ts`, `bollettini.ts`, `bollettino.ts`, `oggi.ts`, `liquidazioni.ts`,
  `analisi.ts`, `incassi.ts`, `solleciti.ts`, `pratiche.ts`, `scartati.ts`, `anagrafica-integra.ts`,
  `esporta-liquidazione.ts`, `errori.filter.ts`, `sconto-medio-ricalcola.ts`, `valori-congelati-ricalcola.ts`,
  `storico.ts`: `fornitore_id` → `mandante_id`, `db.fornitori` → `db.mandanti` (Rappresentanza), relazione
  `fornitore` → `mandante` (con `cliente.soggetto`).
- `app.module.ts`: registra `MandantiController`.
- `prisma/seed/00-base.ts`, `prisma/seed.ts`, `test/svuota.ts`, `prisma/import-vecchio-crm.ts`,
  `prisma/sistema-dati.ts`: seed crea i mandanti come **clienti + riga `mandanti`**; `ids.mandanti`.

## 3. Rotte API nuove/cambiate (per M1c)

- `GET /mandanti` (elenco, `solo_abilitati`, `linea`), `GET /mandanti/:id` (scheda + `clienti_seguiti`),
  `POST /mandanti` (`{ cliente_id }`), `PUT /mandanti/:id` (impostazioni + `attivo`), `DELETE /mandanti/:id`.
- `GET/POST/PUT /mandanti/:id/percentuali`, `DELETE /mandanti/:id/percentuali/:valido_dal` (scaglioni).
- `GET/POST /eccezioni`, `POST /eccezioni/:id/cambia|termina`, `PUT/DELETE /eccezioni/:id`.
- Le rotte `/fornitori` **non esistono più** (erano la Rappresentanza): la Distribuzione le riavrà con D-244.

## 4. Prove ed esito

- `npx tsc --noEmit`: **pulito su tutto** (src, prisma e test, 0 errori).
- `prisma migrate deploy` su `decobrands_test_m1`: **applicata** (47 migrazioni); poi aggiornato a mano il
  CHECK di `alias_letti` (`fornitore` → `mandante`) sul db di prova (era stato aggiunto alla migrazione dopo il deploy).
- **Tutte le suite verdi, 0 KO** (girate a piccoli gruppi e poi in un giro completo): **74 suite passate,
  1037 test passati, 10 saltati**.
- **Saltati (D-244, Distribuzione da ricostruire, Ugo 30/11)**: `anagrafica-integra.spec.ts` →
  `describe.skip('importa con documento_id (D-133)')` (6 test, collegamento del documento a un fornitore, ruolo
  Distribuzione) + `it.skip('importa con documento_id: serve anche provvigioni.modifica')` (1 test). Nessuna
  logica nuova per la Distribuzione.

## 5b. Review (fatte, caricando le skill)

- **`postgresql-code-review`** (migrazione): CHECK su `mandanti`, FK `RESTRICT`, guardia `DO $$ … RAISE
  EXCEPTION`, Gasper per P.IVA. Le EXCLUDE di `interscambio`/`provvigioni_eccezioni` seguono la rinomina per
  attributo (nessun vincolo rotto). **Nessun rilievo.**
- **`owasp-security`** (rotte `mandanti`): `@Richiede` sui permessi (`dati.condizioni` per `aggiungi`/`togli`/`modifica`),
  transazioni V13 con `SELECT … FOR UPDATE`, query Prisma parametrizzate (nessuna iniezione), `togli` non perde dati
  (`attivo=false` se ha fatti). **Nessun rilievo.**
- **`code-review`** (correttezza): `risolviMandante` cerca per P.IVA (solo `length >= 11`, coerente con il
  riconoscimento cliente; le P.IVA estere passano dal nome) poi ragione sociale; `mandanteAbilitato` = esistenza+`attivo`;
  `caricaDati` carica i mandanti attivi e i loro fatti. **Nessun rilievo.**
- **`ponytail-review`**: riuso di `normalizzaPiva`/`senzaSigle`/`mandantiSimili`, nessuna astrazione nuova. **Nessun rilievo.**

## 5. Dubbi e punti aperti

- **Distribuzione**: le tabelle dei fatti avevano `fornitore_id` anche per la linea `distribuzione`; con la
  rinomina diretta a `mandante_id` la Distribuzione perde la sua FK su quei fatti (coerente con D-244: si
  riaggiunge quando la si costruisce).
- **`storico.ts`**: il confronto con `interscambio_storico.fornitore_id` (legacy) resta sul vecchio id; il legame
  storico→mandante andrà riallineato quando si importa lo storico (oggi va per P.IVA/ragione sociale).

## 6. Da documentare (testo pronto per spec §7.4/§19, guida, piano)

- Spec §19 **D-243** e §7.4: la Rappresentanza usa la tabella `mandanti` (cliente UNIQUE); il motore legge
  `mandante_id`; il riconoscimento cerca per P.IVA poi ragione sociale; «Cliente non abilitato come mandante».
- Guida: pagina «Mandanti» al posto di «Fornitori» per la Rappresentanza; «Aggiungi mandante», «Togli mandante».
- Piano: M1b (backend) in larga parte fatto; M1d (prove) resta (conversione dei test).

## 7. Correzioni 2 — il mandante da Integra si cerca fra i CLIENTI

Rilievo di M1c: quando il mittente/intestatario di un documento non è fra i mandanti, il riconoscimento
cercava ancora nella vista `integra_v_fornitori`. Per D-243 il mandante è un **cliente** di Integra (Gries, Arte,
Packara esistono solo come clienti).

- **`documenti.ts`**: `contestoDocumento` e `esitiImportazione` cercano su Integra con `tipo: 'cliente'`
  (`integra_v_clienti`) invece di `'fornitore'`; `contestoDocumento` cerca **prima per P.IVA** (`piva_fornitore`,
  `length >= 11`) poi per ragione sociale (la SQL di `cerca` già ordina codice → P.IVA → ragione sociale).
- **Rinomine dei campi API** (il frontend M1c va allineato):
  `fornitore_da_integra` → **`mandante_da_integra`**, `fornitore_su_integra` → **`mandante_su_integra`**,
  `fornitore_da_scegliere` → **`mandante_da_scegliere`**, `candidati_fornitore` → **`candidati_mandante`**.
- **Prova nuova** (`documenti.spec.ts`): documento con P.IVA di un cliente di Integra non ancora mandante
  (Packara, P.IVA 850311305B01) → `mandante_da_integra` dal ruolo cliente, documento in attesa (`fornitore` null);
  dopo l'aggiunta in `mandanti` → riconosciuto (per P.IVA).
- **Esito**: `tsc --noEmit` pulito; **74 suite, 1038 test passati, 10 saltati (D-244), 0 KO**.
- **Review** `code-review` e `owasp-security` sul diff: nessun rilievo (query parametrizzate, `tipo` costante,
  la P.IVA/il nome letti passano solo come parametri di ricerca).
