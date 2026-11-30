# Resoconto pacchetto int2 — Rappresentanza: i mandanti sono clienti di Integra (30/11/2026)

Modello `deepseek/deepseek-v4-pro`. **Niente codice**: analisi d'impatto (sola lettura) + proposta +
documenti. Database solo in lettura (`PGOPTIONS="-c default_transaction_read_only=on -c
statement_timeout=60s"`), mai scritture. Decisione finale di Ugo del 30/11: **alternativa 2** (il
flag e le impostazioni del mandante passano sul ruolo `clienti`), quindi **D-243 è decisa**, non più
«proposta, da approvare»; l'alternativa 1 è documentata solo come scartata.

---

## Compito A — analisi d'impatto (sola lettura)

### A.1 Punti che usano il ruolo `fornitori` per la Rappresentanza

Schema Prisma (`app/backend/prisma/schema.prisma`):

- `fornitori` (L17–50): il ruolo «mandante» di oggi, con `abilitato_rappresentanza` (L36) e
  `abilitato_distribuzione` (L37) e le impostazioni del mandante (giorno bollettino, tipo
  provvigione, giorni d'incasso, spese, raggruppamento, scaglioni esatti, primo documento = conferma).
- FK verso `fornitori` per la Rappresentanza: `codici_fornitore.fornitore_id` (L103),
  `provvigioni_scaglioni.fornitore_id` (L119), `provvigioni_eccezioni.fornitore_id` (L136),
  `interscambio.fornitore_id` (L177), `ordini_fornitore_testata.fornitore_id` (L203),
  `bollettini_testata.fornitore_id` (L347), `documenti_in_arrivo.fornitore_id` (L456).
- `clienti` (L52–66) ha già `soggetto_id` unico, `codice`, `codice_agente`, `attivo` e le relazioni
  `agenzie`/`pratiche`/`righe` — ma **nessuna** delle impostazioni del mandante.

Sincronizzazione da Integra (`app/backend/src/integra.ts`):

- `VISTE` (L110–131): `clienti` legge `integra_v_clienti` (L112), `fornitori` legge
  `integra_v_fornitori` (L117). `identita()` (L283–290) trova il soggetto per `id_integra` e il ruolo
  per `soggetto_id`: **un soggetto = un solo ruolo**. `applicaFornitore` (L356–406) e `applicaCliente`
  (L295–354) scrivono solo codice/attivo sul ruolo, mai i flag (che sono «nostri», D-236).

Riconoscimento del documento:

- `app/backend/src/proposta.ts`: `risolviFornitore` (L311–336) cerca il mandante **per ragione
  sociale** fra i `fornitori` (vocabolario `alias_letti` + normalizzazione + pg_trgm
  `fornitoriSimili` L390–401); `piva_fornitore` è letto ma usato solo per il ripiego D-165, non per
  il riconoscimento primario. Il blocco «fornitore non abilitato» è in `propostaDocumento`
  (L965–968, esito `fornitore_non_abilitato` L222–223).
- `app/backend/src/documenti.ts`: ri-risoluzione del fornitore a ogni apertura (L509–527, L543–547),
  ricerca su Integra per nome letto (L407–417), `imparaAlias` (L683) per il vocabolario.

Motore (`app/backend/src/motore/dati.ts`):

- `colonnaAbilitato` (L24), `fornitoreAbilitato` (L28–32), `caricaDati` (L150–166) filtra fornitori e
  fatti per `abilitato_rappresentanza`/`abilitato_distribuzione` (L153).

Backend e frontend:

- `app/backend/src/fornitori.ts`: `ModificaFornitore` (L40–41), `CAMPI_REGOLE` (L233), `mappaFornitore`
  (L254–255), `modifica` (L285). La ricerca `solo_abilitati` (L274, L288).
- `app/frontend/lib/entita.ts`: entità `fornitore` (L55–73) che per la Rappresentanza chiede
  `fornitori?solo_abilitati=1&linea=…` (L60).
- `app/frontend/app/(app)/fornitori/VistaFornitori.tsx`: flag (L159–160, L174–175), colonna
  `abilitatoF` (L132), segmento Abilitati/Non abilitati; pagina intitolata **«Fornitori»** (L282).
- `app/frontend/app/(app)/documenti/[id]/VistaDocumento.tsx`: messaggio «Fornitore non abilitato»
  con link alla scheda (L724).
- Viste di periodo che filtrano per fornitore abilitato: Bollettini (`VistaBollettini.tsx`), Oggi,
  Liquidazioni, Analisi (`VistaAnalisi.tsx`), Pratiche (`VistaPratiche.tsx`), Clienti (`VistaClienti.tsx`).

Prove:

- Jest: `test/fornitori-abilitati.spec.ts` e ~25 altre suite creano fornitori con
  `abilitato_rappresentanza: true` (grep: 68 usi del flag).
- Seed: `prisma/seed/00-base.ts` L92 e L131 (`abilitato_rappresentanza: true` sui fornitori del seed).
- Migrazione: `prisma/migrations/20261125230000_fornitori_abilitati/migration.sql`.
- Browser: `strumenti/prove/app_*.py` (le viste che mostrano/abilitano i fornitori).

### A.2 Dati contati (sola lettura)

| Fonte | Risultato |
|---|---|
| `decobrands_db` `fornitori` totali | **116** (tutti da Integra) |
| `decobrands_db` abilitati alla Rappresentanza | **1** — **GASPER GMBH** (id 60, codice `00009`, P.IVA `DE 121967733`) |
| `decobrands_db` abilitati alla Distribuzione | **0** |
| `decobrands_test` | **vuoto** (0 fornitori: non migrato né seminato) |
| Fatti (pratiche/scaglioni/agenzie/bollettini/documenti) su `decobrands_db` | **0**: il db è reimportato (D-228), solo anagrafica |

Il fornitore abilitato (Gasper) ha la P.IVA che esiste **anche come cliente** in `integra_v_clienti`
(codice `03266`): è il caso tipico del doppio master.

Mandanti in Integra (P.IVA verificata sul ponte):

| Mandante | P.IVA | fornitore (F) | cliente (C) |
|---|---|---|---|
| Gasper GmbH | 121967733 | 00009 | 03266 |
| Ing's Christmas Decor GmbH | 221547562 | 00013 | 03265 |
| Gries Deco Company | 132085427 | — | 03635 (solo cliente) |
| Arte Wohnaccessoires GmbH | 813450712 | — | 03177 (solo cliente) |
| Packara B.V. | 850311305B01 | — | 03176 (solo cliente) |
| Nordgarten | — | — | **assente** |

---

## Compito B — proposta (decisione di Ugo: alternativa 2)

### Alternativa 1 — scartata

Il ruolo `fornitori` resta come «scheda del mandante» (impostazioni e FK invariate), ma il flag si
mette sul **cliente** e il riconoscimento cerca fra i clienti abilitati, creando/agganciando la scheda
fornitore sullo stesso soggetto.

**Scartata da Ugo (30/11)** perché lascia tutto **scollegato**: i fatti (pratica, bollettino,
scaglioni, agenzie, codici) restano agganciati al `fornitore` mentre l'anagrafica giusta — quella a
cui si fatturano le provvigioni — è il `cliente`; si finisce con due schede per lo stesso soggetto
(Gasper fornitore + Gasper cliente) e il riconoscimento che deve saltare fra due tabelle.

### Alternativa 2 — DECISA (Ugo, 30/11/2026)

Flag «abilitato alla Rappresentanza» e impostazioni del mandante passano sul ruolo **`clienti`**;
pratiche, documenti in arrivo, bollettini, scaglioni, eccezioni, agenzie e codici della
Rappresentanza si legano al **cliente di Integra** (il mandante a cui Decobrands fattura le
provvigioni). La Distribuzione resta sui fornitori (`abilitato_distribuzione`).

**Migrazione additiva a passi** (nessuna perdita di dati, `specifica-anagrafica-integra.md` §4.9):

1. **Schema (additivo).** Su `clienti`: `abilitato_rappresentanza` (default false) + le colonne del
   mandante oggi su `fornitori`. Nuove FK **facoltative** `mandante_id → clienti` su
   `ordini_fornitore_testata`, `documenti_in_arrivo`, `bollettini_testata`, `provvigioni_scaglioni`,
   `provvigioni_eccezioni`, `interscambio`, `codici_fornitore`. `fornitore_id` resta per la
   Distribuzione. Niente `NOT NULL` subito: si riempiono nel passo di copia.
2. **Copia dei dati.** Per ogni fornitore abilitato alla Rappresentanza si trova il cliente con la
   stessa P.IVA (`soggetti.piva_numero`), si crea/aggancia il ruolo se manca, si copiano flag e
   impostazioni, poi si riempiono le nuove FK sui fatti. **Gasper/Ing's** (master fornitore ≠ master
   cliente, stessa P.IVA) si risolve **per P.IVA** (D-227/D-229): la P.IVA punta al cliente giusto
   anche con due master.
3. **Sincronizzazione.** Nessun cambio: i clienti arrivano già da `integra_v_clienti`; il flag resta
   **dato nostro** (non viene da Integra). Gries/Arte/Packara (solo clienti) non hanno più bisogno di
   una scheda fornitore.
4. **Riconoscimento.** `proposta.ts`/`documenti.ts` cercano il mandante fra i **clienti abilitati**
   (P.IVA + ragione sociale, con `alias_letti` e pg_trgm già esistenti).
5. **Motore e pagine.** `fornitoreAbilitato`/`colonnaAbilitato` per la Rappresentanza leggono il flag
   sul cliente; la pagina **Fornitori** (Rappresentanza) diventa **Mandanti** (nome da confermare).

**Ordine dei pacchetti di codice** (tutti da approvare, dettaglio in `piano-lavoro-crm.md` §10.3 M1):

| Passo | Contenuto | Ore* | Modello |
|---|---|---|---|
| M1a | migrazione additiva schema + copia dati (P.IVA/soggetto) + controlli post-copia | 6 | V4 pro |
| M1b | backend: riconoscimento fra clienti abilitati, motore `fornitoreAbilitato`→cliente, API bollettini/oggi/liquidazioni/analisi | 7 | V4 pro |
| M1c | frontend: pagina «Mandanti», `entita.ts`, viste di periodo | 5 | Flash |
| M1d | prove: jest (seed e fixture) + `strumenti/prove/app_*.py` | 4 | Flash |

\* Totale **~22 h da approvare**.

**Prove da cambiare.** Tutte le suite che creano `fornitori` con `abilitato_rappresentanza: true`
(~25 file, 68 usi) passano a creare `clienti` abilitati (o a mantenere il fornitore solo per la
Distribuzione); il seed `00-base.ts` (L92, L131); `fornitori-abilitati.spec.ts`; le prove nel browser
delle pagine Bollettini/Fornitori/Oggi/Liquidazioni/Analisi; `sconti-in-vigore` e `clienti_seguiti`
che si riferiscono al fornitore.

**Rischi.** (1) La copia per P.IVA deve gestire le P.IVA condivise (sedi/catene, D-124): se una P.IVA
ha più clienti si abbina per ragione sociale, mai a caso. (2) `codici_fornitore` (D-227/D-234) è
«del fornitore»: con il mandante cliente il nome/logica va rivisto («codice del mandante»), è una
decisione aperta (sotto). (3) La pagina «Fornitori» serve ancora alla Distribuzione: non si elimina,
si separa il suo ruolo per linea. (4) D-236 resta valida per la Distribuzione, non va cancellata.

---

## Compito C — documenti

- `specifica-crm-provvigioni.md`: versione **9.22**; nuova decisione **D-243** (decisa) in §19;
  riga *Perché* di D-236 con rimando; nota *D-243* in §7.4.
- `specifica-anagrafica-integra.md`: nuova **§4.9** «I mandanti della Rappresentanza sono clienti di
  Integra (D-243)» (fatto, decisione, alternativa scartata, migrazione a passi, casi Gasper/Ing's,
  riconoscimento, pagine).
- `piano-lavoro-crm.md`: versione **2.22**; pacchetto **M1** in §10.3, ~22 h **da approvare**.
- `strumenti/opencode/criticita.md`: riga con le domande aperte di D-243.
- Lanciato `python strumenti/genera-pagine-doc.py` (pagine rigenerate).

---

## Domande per Ugo / Matteo

1. **Nome della pagina**: per la Rappresentanza la pagina «Fornitori» diventa **«Mandanti»** (o un
   altro nome)? La voce resta condivisa con la Distribuzione (che continua a mostrare i fornitori)?
2. **Codice del fornitore (D-227/D-234)**: con il mandante cliente, il «codice del fornitore» che il
   mandante dà ai suoi clienti diventa di fatto «codice del mandante». Va rinominato solo nei testi
   o anche nel modello (`codici_fornitore` → `codici_mandante`)?
3. **Nordgarten** è assente dall'anagrafica 001 (`resoconto-int1-verifiche-integra.md` §A.2): è ancora
   un mandante? Con quale ragione sociale/codice sta in Integra?
4. **Gasper/Ing's**: per la Rappresentanza si usa solo il cliente (03266/03265) e si lascia il
   fornitore (00009/00013) ai soli acquisti della Distribuzione — corretto?
5. **Gries, Arte, Packara** (solo clienti) sono già il modello giusto: si abilitano direttamente come
   clienti, senza creare la scheda fornitore — confermato?

## Certezza

- A.1 (punti toccati) e A.2 (conteggi su `decobrands_db`, ponte `integra_v_clienti`/`integra_v_fornitori`):
  alta, letti direttamente.
- Ore M1 (~22 h): stima dell'orchestratore, **da approvare**.
- I nomi/le FK del passo M1a sono da confermare in fase di migrazione (come da `specifica-anagrafica-integra.md` §4.4).
