# Piano Distribuzione — cosa serve al CRM per la vendita diretta, rispetto alla Gestione Ordini

**Versione:** 1.4 – 29/11/2026. **Risposte di Ugo (29/11/2026, D-242):** il **fornitore abituale**
dell'articolo è il classificatore **«Fornitori»** di Integra, non `pro_clatipofa`; gli articoli da
gestire a magazzino hanno **«Gestione» = «Finito»**. Le **colonne del database** non sono note: sono
elencate le candidate e le **query di verifica** da lanciare quando torna l'accesso a Integra (§5,
punti 13, 15 e 16). — **Versione:** 1.3 – 29/11/2026. Risposte di Matteo alle sei domande su articoli e
giacenze (§5, punti 9–14, D-240): `wmar_cimpe` è l'impegnato e un disponibile negativo è una
**segnalazione**; un solo magazzino `001`; famiglia GRF confermata; il fornitore abituale
`pro_clatipofa` **non è affidabile** (classificatore «Fornitori» da verificare). Restano aperte la
**data della giacenza**, le **righe senza magazzino** e «attivo». — **Versione:** 1.2 – 26/11/2026. **Risposte di Ugo (26/11/2026):** le viste `integra_v_articoli` e
`integra_v_giacenze` sono applicate su `decobrands_db`; restano **sei domande per Matteo/Integra**
su articoli e giacenze (§5, punti 9–14). — **Versione:** 1.1 – 25/11/2026. **Decisioni di Ugo (D-231…D-233):** la Distribuzione si fa adesso
(supera D-08 per la Distribuzione), pallino verde/rosso per riga e alias/kit alla conferma
dell'associazione, giacenze dalla vista di Integra. Il resto del §5 resta aperto. **Modello:**
DeepSeek V4 pro. **Solo analisi e documento**: nessun codice, nessuna migrazione.

**Scopo.** Nella linea **Distribuzione** (D-226) Decobrands compra e rivende: per importare un
documento di Distribuzione **ogni articolo deve essere in anagrafica**. Serve quindi l'**anagrafica
articoli** (da Integra, D-219). La Gestione Ordini (app già in uso) ha già questi concetti: qui si
mappano, si confrontano con il CRM di oggi e si prepara il piano per **replicarli** (mai copiarli:
stack diverso, D-29).

Riferimenti: `specifica-crm-provvigioni.md` (§7.18–§7.21, §8.2, §17, §19 D-219…D-230),
`specifica-ciclo-decobrands.md`, `specifica-anagrafica-integra.md`, prototipo
`prototipo-alternativo/assets/{viste-vendita.js,motore-vendita.js,esporta-integra.js}`,
`app/backend/prisma/schema.prisma`, Gestione Ordini in `strumenti/riferimenti/gestione-ordini/`.

---

## 1. Mappa della Gestione Ordini

Applicazione Node/Express + EJS + PostgreSQL, letta in sola lettura. Per ogni funzione: cosa fa,
tabelle, file (`percorso:riga`).

### 1.1 Ingresso: import ordini da email e da file (n8n + LlamaIndex)

Il backend automatico **n8n** legge la casella email, scarica gli allegati, invia ogni PDF a
**llamaindex.ai** con un prompt specifico che restituisce un **JSON** (testata + righe), poi chiama
due funzioni PostgreSQL in autocommit:

- `inserisci_ordine_cliente(jsonb)` — inserisce testata e righe; rifiuta i duplicati
  `cliente_piva`+`numero_ordine` (exception `ORDINE_DUPLICATO`). `sql/migration.sql:51`.
- `inserisci_processing_error(jsonb)` — in caso di errore scrive l'allegato non elaborabile in
  `processing_errors`. `sql/migration.sql:99`.

File: `n8n/📦 Ordini Email → PostgreSQL DECOBRANDS.json`, `n8n/📦 Ordini Da File → PostgreSQL
DECOBRANDS.json`, `n8n/📦 Ordini Email → PostgreSQL LOOP ALLEGATI DECOBRANDS.json`.

Tabelle: `ordini_cliente_testata`, `ordini_cliente_articoli`, `processing_errors`.

### 1.2 Upload manuale di PDF

`POST /api/ordini/upload` salva il PDF in `/pdf_da_elaborare` e accoda in `ordini_upload_queue`
(`routes/ordini.js:122`). Operazioni sulla coda: `forza-order` (rinomina `_order`, `:151`),
`rielabora` (`:186`), `DELETE` elimina file + riga (`:199`). La coda è letta dal processo n8n.

### 1.3 Lettura e controllo degli ordini

- Lista paginata con filtri, ricerca, ordinamento: `routes/ordini.js:95` (`/ordini`), SQL in
  `listaSQL` (`:43`), clausola WHERE in `buildWhere` (`:69`).
- Dettaglio: `/ordini/:id` (`:219`), con marcatura delle righe presenti/non presenti in anagrafica
  (`in_anagrafica`, `:233`).
- Controlli di coerenza: `GET /api/ordini/piva-check` (codice Integra del cliente, `:259`) e
  `GET /api/ordini/articoli-check` (codici articolo in anagrafica/alias, `:269`).
- CRUD testata e righe: `GET/PUT /api/ordini/:id` (`:286`/`:341`), `POST /api/ordini/:id/righe`
  (`:359`), `PUT/DELETE /api/ordini/:id/righe/:rid` (`:378`/`:392`), tutti dentro `withAudit`
  (`db.js:28`).

Tabelle: `ordini_cliente_testata`, `ordini_cliente_articoli`, `clienti`, `articoli`.

### 1.4 Anagrafica articoli

`/articoli` (`routes/articoli.js:53`) con ricerca per codice/descrizione/EAN e filtro UM; import
XLSX da Integra (`Prodotti.xlsx`) in `POST /api/articoli/import` (`:89`), parser
`parseArticoliExcel` (`:10`, colonne `pro_cod`, `prodescr`, `pro_cod2`=EAN, `pro_umicod`=UM).

Tabella `articoli`: `codice` PK, `descrizione`, `ean`, `um` (`init.js:129`). **Non** ci sono
famiglie, né listini, né prezzi, né unità con conversioni.

### 1.5 Codici alias (vecchio → nuovo)

`/codici-alias` (`routes/alias.js:117`): import XLSX (`parseAliasExcel`, `:10`; `POST .../import`,
`:151`), `PUT` su `necessita_conferma` (`:184`), `DELETE` (`:193`).

Tabella `codici_alias`: `codice_vecchio` UNIQUE, `codice_nuovo`, `descrizione`, `ean`,
`necessita_conferma` (`init.js:191`).

### 1.6 Giacenze

`/giacenze` (`routes/alias.js:201`): elenco con filtro pos/zero/neg e `info` (`:303`); import XLSX
da Integra (`Esportazione valorizzata magazzino`, `parseGiacenzeExcel`, `:60`; `POST .../import`,
`:241`) che svuota e ricarica in transazione, scrivendo un movimento `IMPORT` per articolo.

Tabelle `giacenze` (`codice` UNIQUE, `qta_disponibile`, `aggiornato_il`, `init.js:205`) e
`movimenti_giacenza` (`IMPORT`/`SCARICO`/`RICARICO`, `saldo_dopo`, `ordine_id`, `init.js:152`).
Scarico alla prima esportazione (`csv.js:401`), ricarico all'annullo (`csv.js:504`).

### 1.7 Kit

`/kit` (`routes/kit.js:6`): CRUD testata (`:55`/`:71`/`:85`) e componenti (`:102`/`:118`/`:132`),
dettaglio per codice (`:44`).

Tabelle `kit_testata` (`codice` PK, `descrizione`, `attivo`, `init.js:168`) e `kit_dettaglio`
(`codice_kit`, `codice_componente`, `qta`, `ordinamento`, `init.js:178`).

### 1.8 Clienti

`/clienti` (`routes/clienti.js:11`): import XLSX/CSV (`estraiRighe`, `:72`; `upsertClienti`,
`:126`; `POST .../import`, `:154`), template (`:170`), `DELETE` (`:186`). Serve a risalire a
`codice_integra` e `agecode` dalla P.IVA; un trigger popola `codice_integra` sulla testata
(`fn_testata_set_codice_integra`, `init.js:67`).

Tabella `clienti`: `piva` UNIQUE, `ragione_sociale`, `codice_integra`, `agecode` (`init.js:47`).

### 1.9 Listini e prezzi

**Non esistono** nella Gestione Ordini: nessuna tabella di listini o costi. Il prezzo si legge dal
documento (`prezzo_unitario` sulla riga) e nel file per Integra si scrive `mvr_reperisciprezzo=SI`
(«Integra reperisce il prezzo»). Il prezzo vero sta in Integra.

### 1.10 Stati dell'ordine

Nessuna macchina a stati: solo `csv_creato` (boolean) sulla testata — «da esportare» / «esportato».
`csv.js:399` setta `csv_creato=TRUE`, `csv-reset` (`:498`) lo riporta indietro e ricarica le
giacenze.

### 1.11 Esportazione verso Integra (OC/OF)

`GET /api/ordini/:id/csv-integra` (`routes/csv.js:450`) calcola le proposte alias/kit
(`calcolaProposte`, `:230`, casi A/B/C) e chiede conferma se serve; `POST .../conferma` (`:474`)
applica le decisioni (`costruisciRigheFinali`, `:298`) e genera il file (`generaEInvia`, `:351`).
Tracciato a 28 colonne `mvt_*`/`mvr_*` in `buildXlsxIntegra` (`:50`), documento `OC0000`/`OF0000`,
serie `OC`/`OF`, `mvr_reperisciprezzo=SI`. Esiste anche un CSV analitico generico (`buildCsv`,
`:167`; `GET .../csv`, `:187`).

### 1.12 Utenti e permessi

`routes/auth.js`: login (`:113`), cambia-password (`:157`), reset via email (`:186`/`:228`),
`requireAuth` (`:54`), `requireAdmin` (`:255`). `routes/utenti.js`: CRUD utenti (`:16`, `:57`,
`:114`). Ruoli `operator`/`admin`/`n8n` (sistema). Tabelle `users`, `remember_tokens`.

### 1.13 Errori di elaborazione

`routes/errori.js`: lista (`:17`), contatore badge (`:8`), visto/risolto (`:56`/`:65`).
Notifica live tramite trigger `fn_notify_new_error` + `pg_notify` (`init.js:324`).

### 1.14 Audit e storico

Trigger `fn_audit_log` (`init.js:230`) su INSERT/UPDATE/DELETE di testata e righe; aggregazione
degli INSERT n8n in `_audit_pending` → `consolidatePendingAudits` (`db.js:47`). Pagina `/audit`
(`routes/audit.js`). Tabelle `audit_log`, `_audit_pending`. Pulizia dopo N mesi
(`cleanupOldData`, `db.js:104`).

### 1.15 Notifiche in tempo reale (SSE)

`GET /api/ordini/stream` (`routes/ordini.js:81`) + `sse.js`; broadcast `new-order` (`db.js:85`) e
nuovo errore via `pg_notify`.

### 1.16 PDF originali

`routes/pdf.js`: serve il PDF da disco (con ricerca nelle sottocartelle `YYYY_MM_GG`, `trovaPdfSuDisco`,
`db.js:140`) o da `doc_originale` bytea. Archiviazione giornaliera `scripts/archivia-pdf.js`.

### 1.17 Ricerca (autocomplete)

`routes/lookup.js`: `GET /api/lookup/articoli` (`:9`) e `/api/lookup/clienti` (`:43`) per i picker.

---

## 2. Confronto funzione per funzione

Legenda stato: **c'è ed è meglio** · **c'è uguale** · **c'è solo nel prototipo/spec** · **manca**.

| Funzione Gestione Ordini | CRM oggi (app vera, `app/`) | Stato | Note |
|---|---|---|---|
| Import ordini da email/file (n8n + LlamaIndex) | Ingresso documenti `documenti_in_arrivo` + lettura GLM-OCR (`src/lettura.ts`, `src/documenti.ts`, `src/rilettura-mirata.ts`) | **c'è ed è meglio** | Vedi riquadro sotto: il confronto documento ↔ lettura del CRM è più ricco |
| Upload manuale PDF | `documenti_in_arrivo` con `origine=caricamento` | **c'è ed è meglio** | stessa coda, ma con controlli e abbinamento guidato |
| Lettura e controllo ordini (lista/dettaglio/CRUD righe) | — | **manca** | solo nel prototipo (§7.18); nell'app vera non esistono `ordini_cliente_*` |
| Controlli di coerenza (P.IVA, codici articolo) | Riconoscimento guidato del cliente (D-227/D-229) per P.IVA/codice/indirizzo | **c'è ed è meglio** (per i soggetti) · **manca** (per gli articoli) | il CRM non ha ancora l'anagrafica articoli |
| Anagrafica articoli | — | **manca** | nessuna tabella `articoli` nello schema; spec §7.19 (sola lettura da Integra) |
| Codici alias (vecchio → nuovo) | `alias_letti` per fornitore/cliente | **manca** (per gli articoli) | `alias_letti` è sui nomi dei soggetti, non sui codici articolo |
| Giacenze | — | **manca** | spec §7.20 (sola lettura + impegni); nessuna tabella |
| Kit | — | **manca** | spec §7.21; solo prototipo |
| Clienti | `soggetti` + ruoli `clienti`/`fornitori`/`agenti`/`sedi` | **c'è ed è meglio** | P.IVA divisa, sedi, codice del fornitore sul soggetto (D-227), allineamento (D-230) |
| Listini e prezzi | — | **manca** (anche in GO) | da Integra, vista da creare (§3) |
| Stati dell'ordine | Stato pratica dal motore (`stato`, §4.2.7) | **c'è ed è meglio** (per l'agenzia) · **manca** (per gli ordini cliente) | il CRM ha una macchina a stati vera per le pratiche, non per la vendita diretta |
| Esportazione OC/OF verso Integra | — | **manca** | tracciato 28 colonne nel prototipo `esporta-integra.js`; uguale alla GO |
| Utenti e permessi | `utenti` + `utenti_aree` (aree `dati`/`provvigioni`/`vendite`, livelli) | **c'è ed è meglio** | scrypt, sessioni, registro, D-39/D-41; più fine di operator/admin |
| Errori di elaborazione | Scartati (`documenti_in_arrivo.scartato_il`, `motivo_scarto`) + registro anomalie | **c'è uguale** | D-31, registro unico |
| Audit e storico | Registro eventi (D-31) + `modifiche` per campo (D-230) | **c'è ed è meglio** | registro unico con schema per codice |
| Notifiche in tempo reale | Eventi/SSE (`src/oggi.ts`, `src/eventi.ts`) | **c'è uguale** | |
| PDF originali | `documenti_in_arrivo.file_hash`/`file_percorso` su disco, `lettura_grezza` | **c'è uguale** | il CRM tiene il PDF come file (non bytea) e la lettura grezza |
| Ricerca (autocomplete) | `CampoRicerca`, `CercaInIntegra`, entità | **c'è ed è meglio** | ricerca anche su Integra (D-152) |

### 2.1 Il confronto documento ↔ lettura: perché il CRM è migliore

La Gestione Ordini riceve un JSON da LlamaIndex e lo inserisce tale e quale
(`inserisci_ordine_cliente`, `sql/migration.sql:51`); l'operatore corregge poi a mano le righe senza
vedere *dove* e *con quanta sicurezza* ogni campo è stato letto.

Il CRM separa lettura, controllo e decisione, e tiene traccia di ogni campo:

- **`documenti_campi`** (`schema.prisma:466`): per ogni campo letto, `valore_letto`, `valore_finale`,
  `affidabilita`, `posizione`, `precisione` (esatta/approssimata/assente), `verificato`. L'operatore
  confronta lettura e originale campo per campo, non l'intero documento.
- **`lettura_grezza`** (`schema.prisma:437`): la risposta completa del lettore, per ricavare campi
  nuovi senza rileggere.
- **Rilettura mirata** (`src/rilettura-mirata.ts`), ricalcoli server (`src/*-ricalcola.ts`),
  abbinamento guidato (`src/proposta.ts`) e correzione guidata.

Per la Distribuzione questo vantaggio resta: all'import di un ordine cliente si confronterà lettura
e documento con gli stessi strumenti, più il **controllo articoli** (in anagrafica/alias/kit) che la
GO fa solo in modo spartano (`routes/ordini.js:269`).

---

## 3. Anagrafica articoli in dettaglio

### 3.1 Da dove viene

Da **Integra**, letto in **sola lettura** (D-100) attraverso il **database ponte** (D-32, D-219):
viste `public.integra_v_*` servite all'utente `crm_lettura`. Il CRM **non** tiene un magazzino né
costi propri (D-219 punto 2): gli articoli sono una copia in sola lettura, mai modificabili nel CRM.

### 3.2 Cosa esiste già nel ponte e cosa no

Nel ponte oggi ci sono **4 viste** (`strumenti/crm-viste-integra.sql`): `integra_v_clienti`,
`integra_v_fornitori`, `integra_v_agenti`, `integra_v_destinazioni`. **Nessuna vista articoli o
giacenze.**

Le **foreign table** importate da Integra sono già 17 (`specifica-anagrafica-integra.md §2.1`) e
includono quelle che servono: `prodotti` (articoli), `classivoci` (famiglie), `listest`/`listini`
(listini), `maginv`/`maginvt` (giacenze/movimenti), `movtest`/`movrig` (ordini/fatture). Manca solo
l'esposizione come **viste pubbliche** con grant. Il `DDL finto` di prova è in
`app/backend/prisma/ponte-prova.sql` (solo le 4 anagrafiche).

Campi minimi attesi (dall'import XLSX che fa oggi la GO, `routes/articoli.js:10`, e da
`specifica-ciclo-decobrands.md §6.2`):

| Vista | Campi | Stato |
|---|---|---|
| `v_articoli` | `pro_cod` (codice), `prodescr` (descrizione), `pro_cod2` (EAN/codice esterno), `pro_umicod` (UM) + **famiglia** (`classivoci`) | **da creare** (famiglia **da verificare**) |
| `v_giacenze` (`integra_v_giacenze`) | codice, disponibile (`maginv`) | **da creare** (più frequente, 15 s) — **decisione D-233: si legge dalla vista, niente Excel** |
| UM e conversioni | elenco UM + fattore | **da verificare** |
| Listini di vendita | articolo, prezzo, validità (`listest`/`listini`) | **da verificare** |
| Costi di acquisto | articolo, costo (ultimo/medio), validità | **da verificare** |

### 3.3 Codici del fornitore, alias e kit

- **Codice interno** = `prodotti.pro_cod` (la chiave dell'anagrafica Integra). **Codice esterno/EAN**
  = `pro_cod2` (come oggi la GO: `colEan = exact('pro_cod2','procod2')`, `routes/articoli.js:27`).
- **Alias** = tabella del CRM (non esiste in Integra): `codici_alias` (`codice_vecchio` →
  `codice_nuovo`, `descrizione`, `ean`, `necessita_conferma`). Riprende la GO (`init.js:191`) e il
  prototipo (`viste-vendita.js:339`). Regola anticatena: il nuovo non può essere a sua volta un
  codice vecchio.
- **Kit** = tabella del CRM: `kit_testata`/`kit_dettaglio` (articolo → componenti × quantità),
  applicato quando il disponibile è 0 o assente. Come la GO (`init.js:168/178`) e il prototipo.
- **Quando si risolvono (D-232):** alias e kit si risolvono **alla conferma dell'associazione (o alla
  creazione della pratica)**, non all'esportazione: è lì che l'operatore vede i pallini rossi e decide.
  I codici davvero nuovi si creano in **Integra** (D-219) e il CRM li segnala.
- **Codice del fornitore per l'articolo**: per gli articoli vale il codice che il documento porta
  (`codice_fornitore` sulla riga); si risolve in anagrafica con `codice`/`codice_esterno`/alias.
  È diverso dal «codice del fornitore per il cliente» (D-227), che riguarda i soggetti, non gli
  articoli. Non serve una tabella nuova: bastano `codice` + `pro_cod2` + alias.

### 3.4 Unità di misura

`um` dalla vista articoli (come la GO, `um` su `articoli`). Le **conversioni** fra UM servono per
totali corretti in Analisi (`specifica-ciclo-decobrands.md`, rischio 2): **da verificare** se
Integra le espone.

### 3.5 Articoli non trovati all'import

- **Cosa fa la GO:** `articoli-check` (`routes/ordini.js:269`) marca la riga; nella lista conta
  `righe_no_anagrafica` (`listaSQL`, `routes/ordini.js:60`). L'operatore corregge il codice a mano,
  senza una procedura guidata; non c'è legame con gli alias.
- **Cosa si propone per il CRM (deciso, D-232):** all'import ogni riga porta un **pallino
  verde/rosso** (verde = articolo in anagrafica/alias/kit, rosso = non trovato), come la GO
  (`ordine.ejs`, classi `pall-ok`/`pall-ko`) e il prototipo (`viste-vendita.js:18`). Alias e kit si
  risolvono **alla conferma dell'associazione o alla creazione della pratica**. Se non trovato:
  1. si propone l'**alias** più vicino (codice o EAN simile), che l'operatore conferma e salva
     (`codici_alias`);
  2. se è un codice davvero nuovo, si **segnala** per crearlo in **Integra** (mai nel CRM, D-219/D-100):
     una voce in *Stato del sistema* o nel registro, con il codice e la descrizione letta.
  L'articolo nuovo entra in anagrafica solo al giro di sincronizzazione successivo, come il resto.

### 3.6 Legame con le linee (D-226)

Articoli, giacenze, alias e kit valgono **solo per la Distribuzione**: sull'agenzia le righe restano
a **codice libero**, senza anagrafica né statistiche per articolo (D-221). L'articolo in sé **non**
porta la `linea` (è un prodotto di Integra, neutro): la linea sta sull'ordine
(`ordini_cliente_*` → linea `distribuzione`) come già `linea` sulle 6 tabelle dell'agenzia
(`specifica-anagrafica-integra.md §1.1`).

---

## 4. Piano a pacchetti

**Prerequisito** (già pianificato in `specifica-anagrafica-integra.md §7`): i pacchetti P0–P8
dell'anagrafica come Integra (soggetti/clienti/fornitori/agenti/sedi + `linea` + allineamento). La
Distribuzione si appoggia su di essi, non li ripete.

**Catena minima** per «importo un documento di Distribuzione con articoli in anagrafica»:
**PD1 → PD2 → PD4** (PD3 dà il disponibile per alias/kit; PD5 il margine; PD6 il collaudo).

| Pacchetto | Scopo | Dipende da | File/tabelle | Modello | Ore* |
|---|---|---|---|---|---|
| **PD1** — Viste di Integra per articoli e giacenze | creare nel ponte `v_articoli` (+ famiglia se c'è), `integra_v_giacenze` (D-233), UM e (se possibile) listini/costi, con grant a `crm_lettura` | — (serve l'accesso di Ugo a Integra) | `strumenti/crm-viste-integra.sql`, `strumenti/integra-fdw.sql`; foreign table `prodotti`, `classivoci`, `maginv`, `listest`, `listini` | V4 pro | 6 |
| **PD2** — Anagrafica articoli (sola lettura) + alias + kit | tabelle `articoli`, `codici_alias`, `kit_testata`/`kit_dettaglio`; sincronizzazione da Integra; pagine Articoli (§7.19) e Alias/kit (§7.21); alias e kit pronti per la **risoluzione alla conferma dell'associazione (o creazione della pratica)**, D-232 | PD1 | `schema.prisma` + migrazione; `src/articoli.ts`; pagine `app/(app)/articoli/`, `alias-kit/` | V4 pro (migrazione) + Flash (pagine) | 10 |
| **PD3** — Giacenze e impegni | `giacenze` (dalla vista `integra_v_giacenze`, niente Excel, D-233) + `impegni_giacenza`; disponibile = giacenza − impegni; pagina Giacenze (§7.20) | PD1 | `schema.prisma` + migrazione; `src/giacenze.ts`; pagina `app/(app)/giacenze/` | V4 pro | 8 |
| **PD4** — Ordini cliente + esportazione OC/OF | `ordini_cliente_testata`/`_articoli`/`_esportazioni`; classificazione all'ingresso (§17.2); **pallino verde/rosso per riga e risoluzione di alias/kit alla conferma dell'associazione o creazione dell'ordine (D-232)**; esportazione con impegni (tracciato 28 colonne); pagina Ordini cliente (§7.18) | PD2, PD3 | `schema.prisma` + migrazione; `src/ordini-cliente.ts`, `src/esporta-integra.ts`; pagina `app/(app)/ordini-cliente/` | V4 pro (export/soldi) + Flash (pagine) | 12 |
| **PD5** — Margine e Analisi della Distribuzione | margine = prezzo − costo da Integra; indicatori separati dall'agenzia (D-222); filtri per articolo/famiglia | PD1 (costi), PD4 | `src/motore/` (margine); `src/analisi.ts`; pagina `app/(app)/analisi/` (sezione vendita) | V4 pro | 10 |
| **PD6** — Collaudo | prove E2E, confronto numeri sul seed, responsive, migrazione dati dalla GO (a parte) | PD4, PD5 | `strumenti/prove/app_*.py`, test backend | Flash | 8 |

\* Ore **da approvare**, stimate. Totale indicativo **54 h** per la Distribuzione, oltre ai ~67 h
dell'anagrafica come Integra (P0–P8).

**Nota sulla migrazione dati dalla GO:** non è dentro questi pacchetti. La GO resta in esercizio e
separata (D-29); al momento dell'inglobamento (§17) i dati (`ordini_cliente_*`, `articoli`,
`codici_alias`, `kit_*`, `clienti`) si migrano con uno script a parte, da quotare quando si avvia
l'ampliamento. I **concetti** si replicano (mai copiare il codice: stack diverso, D-29).

---

## 5. Decisioni di Ugo: prese e ancora aperte

**Prese il 25/11/2026** (registro §19 della spec): la Distribuzione si fa adesso (D-231), pallino
verde/rosso e alias/kit alla conferma dell'associazione (D-232), giacenze dalla vista di Integra
(D-233). Le altre restano **aperte**.

**Risposte il 29/11/2026** (Matteo, D-240): i punti 9, 12 e 13 sono chiusi, il 10 è ristretto alle
righe senza magazzino; 11 e 14 restano aperti.

**Stesse date, risposte di Ugo** (D-242): il fornitore abituale è il classificatore
«Fornitori» (punto 13), gli articoli a magazzino sono quelli con «Gestione» = «Finito» (punto 15).
Le colonne del database non sono ancora note: le candidate e le query di verifica sono nel punto 16,
da lanciare quando torna l'accesso a Integra.

1. ~~**D-08 vendita diretta spenta**: preparatorio o avviare subito?~~ **Presa (D-231):** la
   Distribuzione si fa adesso; supera D-08 per la vendita diretta/Distribuzione. Restano spenti solo
   i pezzi non ancora sviluppati. Pacchetti PD1…PD6 in `piano-lavoro-crm.md` §10.4.
2. **D-29 CRM staccato dalla GO**: replicare i concetti (sì) ma la **migrazione dati** dalla GO va
   pianificata a parte. *Raccomandazione:* a parte, solo al momento dell'inglobamento.
3. **D-100 Integra sola lettura**: le viste articoli/giacenze/listini/costi **non sono ancora nel
   ponte**; serve che tu confermi cosa Integra espone (famiglie, UM con conversioni, listini, costi).
   *Raccomandazione:* partire da `v_articoli` + `integra_v_giacenze` (campi noti), verificare
   listini/costi con una prova di fattibilità prima di prometterli (D-06).
4. **Costo del margine** (`specifica-ciclo-decobrands.md`, domanda 8): ultimo, medio o quello della
   fattura di acquisto? *Raccomandazione:* ultimo costo per articolo come primo passo; il margine
   senza costo è segnato come approssimato, non finto.
5. **Classificazione agenzia / vendita diretta** (§17.2): caselle separate oppure classificazione sul
   contenuto? *Raccomandazione:* due caselle separate (`ordini@` e `documenti@`), più semplici e sicure.
6. ~~**Articoli non trovati all'import**: solo alias, oppure anche una segnalazione?~~ **Presa
   (D-232):** pallino verde/rosso per riga, alias e kit risolti alla conferma dell'associazione (o
   creazione della pratica); i codici davvero nuovi si creano in Integra e il CRM li segnala.
7. **Chiave dell'articolo sull'ordine**: `pro_cod` + `pro_cod2`/EAN + alias bastano, o serve un
   «codice del fornitore per l'articolo» dedicato (come per il cliente, D-227)?
   *Raccomandazione:* bastano codice + EAN + alias; verificare sui documenti reali prima di aggiungere
   una tabella.
8. ~~**Giacenze**: XLSX o vista?~~ **Presa (D-233):** si leggono dalla vista `integra_v_giacenze` del
   ponte, **niente Excel**; frequenza 15 s come in `specifica-ciclo-decobrands.md §6.2`.

**Domande per Matteo/Integra** (poste il 26/11/2026, risposte di **Matteo il 29/11/2026**; le chiede
Ugo). Fonti: `strumenti/opencode/resoconto-pd1b-viste-articoli-colonne-vere.md` (articoli) e
`resoconto-pd1c-vista-giacenze-vive.md` (giacenze). Decisione di insieme: **D-240** §19; risposte di
Ugo del 29/11/2026 nei punti 13 e 15–16 (**D-242**, colonne da verificare).

9. ~~**Giacenze: `wmar_cimpe` è l'impegnato?**~~ **Presa (D-240):** sì, `wmar_cimpe` è l'impegnato,
   confermato da Matteo. Un **disponibile negativo** vuol dire che l'**esistenza iniziale non era
   corretta**: si mostra come **segnalazione**, non si nasconde.
10. **Giacenze: cosa sono le righe di `wmagart` senza magazzino?** Decobrands ha **un solo magazzino,
    `001` – Principale**. Resta aperto: le righe con `wmar_magcod` NULL (441 articoli, 63.233 di
    esistenza su 117.891) vanno **contate nel `001` o scartate**? Da decidere con Ugo: cambia i
    totali delle giacenze. Si combina con il punto 15: il campo «Gestione» dice **quali articoli**
    contano, la scelta sulle righe senza magazzino dice **quali righe** di quegli articoli.
11. **Giacenze: quale data mostrare?** *Nessuna risposta (29/11/2026): resta aperta.* Integra ha la
    data di elaborazione per articolo (`wmar_dtins`, da febbraio a ottobre 2026), non una fotografia
    uniforme: serve una «data giacenza» unica?
12. ~~**Articoli: la «famiglia» è la classe GRF (linea/marca) o GRM (merceologica)?**~~ **Presa
    (D-240):** resta **GRF**, come fa oggi la vista (5.018 articoli); Matteo segnala che è compilato
    anche il classificatore **«Fornitori»** (utile per il punto 13).
13. ~~**Articoli: dove sta il fornitore abituale?**~~ **Presa (D-240, D-242):** `pro_clatipofa` **non è
    affidabile** — era stato compilato **solo all'avviamento** (4 articoli). Il fornitore abituale è il
    **classificatore «Fornitori»** della scheda *Classificazioni* di Integra (esempio: articolo
    `IFC1806` → «IPURO»). La **colonna** che lo porta non è nota: è fra i candidati del punto 16 e si
    conferma con le query di verifica. Fino ad allora il fornitore abituale non si usa.
14. **Articoli: «attivo» = `pro_stato = 'ine'`?** *Resta aperta:* Matteo dice «sentiamoci», da
    discutere con lui. Gli unici valori sono `ine` (in esercizio) e `''` (segnaposto);
    `pro_esistenza` non è «attivo» (i 4 articoli a 0 sono servizi attivi).
15. **Articoli: quali contano a magazzino?** **Presa (D-242):** un articolo da gestire a magazzino ha
    in Integra, scheda *Gestione amministrativa*, **«Gestione» = «Finito»**; gli altri valori della
    «Gestione» non sono noti. Le giacenze di un articolo che non è «Finito» (servizio, raggruppamento
    prodotti, …) **non si contano**. Si aggiunge come filtro alla vista delle giacenze solo dopo la
    verifica della colonna (punto 16). *Perché:* la vista delle giacenze oggi non guarda la
    «Gestione»: senza questo filtro un articolo che non si tiene a magazzino comparirebbe fra le
    giacenze e i totali mostrati al cliente conterebbero merce che non esiste.
16. **Colonne candidate di «Gestione» e «Fornitori», e query di verifica.** Non sappiamo a quali colonne
    del database corrispondono i due campi. Cercate nei file locali (`schema-db-integra.md`,
    `resoconto-pd1b`, `resoconto-pd1c`, `crm-viste-integra.sql`, ponte di prova): ecco le candidate.

    | Campo di Integra | Colonna candidata | Perché | Certezza |
    |---|---|---|---|
    | «Gestione» = «Finito» | `prodotti.pro_tipo` | è l'unica colonna «tipo articolo» nota di `prodotti` (le altre, `pro_clatipo`/`pro_clacod`, sono tutte `-`); il valore «tipologia entità «RAGP – Raggruppamento prodotti»» visto da Matteo sta nello stesso campo | bassa: può essere la *tipologia entità*, non la «Gestione» |
    | «Gestione» = «Finito» | uno slot di classificazione `prodotti.pro_cldcodNN` + `pro_clvcodNN` → `classivoci`, con classe «Gestione» e voce «Finito» | la scheda *Classificazioni* e la «Gestione amministrativa» possono essere entrambe classi di `classivoci`; gli slot noti sono 01 = GRM, 02 = GRU, 03 = GRF | media, ma il numero dello slot e il codice classe sono ignoti |
    | classificatore «Fornitori» = «IPURO» | uno slot `prodotti.pro_cldcodNN` + `pro_clvcodNN` → `classivoci`, con classe «Fornitori» e voce = codice del fornitore | un classificatore con un solo valore per articolo è uno slot; `classivoci` ha le voci (`clv_cod`, `clv_descr`) e la classe (`cld_cod`) | media: struttura giusta, slot ignoto |
    | classificatore «Fornitori» | `prodotti.pro_clatipofa` + `pro_clacodfa` | è già il legame col fornitore, ma vale solo su 4 articoli | **scartata** (Matteo: compilato solo all'avviamento) |

    **Query di verifica** (solo `SELECT`, da lanciare sul ponte quando torna la VPN). La prima dice
    quali colonne esistono davvero: `prodotti` ha 165 colonne e ne conosciamo una ventina.

    ```sql
    -- 1. le colonne di prodotti che possono portare «Gestione» o una classificazione
    --    (`prodotti` è una foreign table: il catalogo `pg_attribute` vale di sicuro)
    SELECT attname, format_type(atttypid, atttypmod) FROM pg_attribute
    WHERE attrelid = 'integra.prodotti'::regclass AND attnum > 0
      AND (attname LIKE 'pro\_cl%' OR attname LIKE '%gest%' OR attname = 'pro_tipo')
    ORDER BY attnum;

    -- 2. le classi di classivoci (per nome) e i valori «Finito»/«IPURO»
    SELECT cld_cod, count(*) AS voci FROM integra.classivoci GROUP BY 1 ORDER BY 1;
    SELECT cld_cod, clv_cod, clv_descr FROM integra.classivoci
    WHERE upper(clv_descr) LIKE '%FINITO%' OR upper(clv_cod) LIKE '%IPURO%'
       OR upper(clv_descr) LIKE '%IPURO%' OR upper(clv_descr) LIKE '%FORNITOR%'
    ORDER BY 1, 2;

    -- 3. la scheda dell'articolo di prova: deve dare «Finito» e «IPURO»
    SELECT pro_cod, pro_descr, pro_tipo, pro_stato, pro_clatipo, pro_clacod,
           pro_cldcod01, pro_clvcod01, pro_cldcod02, pro_clvcod02,
           pro_cldcod03, pro_clvcod03
    FROM integra.prodotti WHERE azi_cdazi = '001' AND pro_cod = 'IFC1806';

    -- 4. quali valori ha pro_tipo (distribuzione): se c'è «Finito» è quello
    SELECT pro_tipo, count(*) FROM integra.prodotti
    WHERE azi_cdazi = '001' GROUP BY 1 ORDER BY 2 DESC;

    -- 5. il codice del fornitore «IPURO» in cliazi: deve comparire come voce del classificatore
    SELECT c.cli_cdclistr, c.cli_rgsoc, ca.cla_tipo, ca.cla_codstr
    FROM integra.clienti c
    JOIN integra.cliazi ca ON ca.cla_clicdcli = c.cli_cdcli AND ca.azi_cdazi = '001'
    WHERE upper(c.cli_rgsoc) LIKE '%IPURO%';
    ```

    Se la 3 dà «Finito» in `pro_tipo` e «IPURO» in uno slot, la colonna è trovata: si aggiorna
    `integra_v_articoli` (colonne `fornitore_abituale` e una nuova `gestione`), si corregge il
    commento «da verificare» nella vista e si aggiunge il punto al resoconto.
