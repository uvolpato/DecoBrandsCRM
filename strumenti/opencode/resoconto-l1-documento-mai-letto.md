# Resoconto l1 — Documento abbinato senza essere mai stato letto (D-262)

**Data:** 03/12/2026 · **Pacchetto:** l1 · **Decisione:** D-262 · **Attività:** F7-A43 · **Modello:** deepseek/deepseek-v4-pro

## Caso e causa (DOGMA: la regola generale, non il caso 58)

Il PDF del bollettino Packara 10/2026 (`documenti_in_arrivo` id 58, `20261106145926_001.pdf`) era
`stato = 'abbinato'`, `tipo = NULL`, `modello = NULL`, `errore = NULL`, `tentativi = 0`, `letto_il = NULL`,
`lettura_grezza = NULL`: **mai mandato alla lettura**, eppure abbinato al bollettino, che è stato verificato a
0,00 € e «Dati letti» mostrava «Nessuna riga letta». Non è il solo documento: è la **classe** dei documenti
abbinati senza essere mai letti.

## Strade per cui un `documenti_in_arrivo` arriva `abbinato` con `letto_il IS NULL` e `tentativi = 0`

| # | Strada | file:riga (prima della correzione) | Produce lo stato? |
|---|---|---|---|
| 1 | **Caricamento dalla pagina Bollettini** («Carica un bollettino» → `POST /api/bollettini` con `arrivo_id`) | `app/backend/src/bollettini.ts:176` — `stato: 'abbinato'` incondizionato | **SÌ — è il caso Packara 58** |
| 2 | **Abbinamento a mano a una pratica** (`registra` da `POST /api/documenti/:id/abbina` o `POST /api/pratiche/:id/documenti` con `arrivo_id`) | `app/backend/src/documenti.ts:2016` — `stato: 'abbinato'` incondizionato per un file `in_coda` | **SÌ** |
| 3 | Sostituzione di un ordine/conferma/proforma (`POST /api/documenti/:id/sostituisci`) | `documenti.ts:2268` — ma richiede `da_controllare` (letto) o `errore` (tentativi 3) | No (letto o lettura tentata) |
| 4 | Lettura non configurata / coda ferma / lettura spenta al caricamento | `lettura.ts:198` (`leggiDallaCoda` torna `vuota`) | No da sole: il file resta `in_coda`; diventano `abbinato` solo se poi passano dalle strade 1/2 |
| 5 | Ricarica/recupera da Scartati | `documenti.ts:180-183` (`riceviDocumento` riusa la riga scartata → `in_coda`) | No da sola: poi passa dalle strade 1/2 |
| 6 | r1 — PDF che torna «da controllare» (cancellazione bollettino) | `bollettino.ts:516` — imposta `da_controllare`, non `abbinato` | No (è già letto) |

La **causa comune** è una sola: `stato = 'abbinato'` veniva scritto **senza controllare che il documento
fosse stato letto**, in due punti (strade 1 e 2). Il caso 58 è arrivato dalla strada 1: Matteo ha caricato il
PDF con «Carica un bollettino»; il frontend lo carica nel canale comune (`in_coda`) e subito crea il bollettino
con `arrivo_id`, e la rotta lo marcava `abbinato` prima che il lettore lo prendesse.

## Correzione (regola generale, backend V12, nessuna migrazione)

- **`bollettini.ts`** (`carica`): un PDF **già letto** (`da_controllare`/`errore`) si abbina subito e le righe si
  importano (`importaRigheDalPdf`); un PDF **non letto** (`in_coda`/`in_lettura`) **resta com'è**: si scrive solo
  `abbinato_bollettino_id`, la lettura finisce dopo.
- **`documenti.ts`** (`registra`): idem per l'abbinamento a mano — un file `in_coda` resta `in_coda` (si scrive
  solo `abbinato_pratica_id` e `tipo`); aggiunto il controllo **«file già abbinato a un'altra pratica»** (prima il
  solo stato `abbinato` bastava a impedire il doppio abbinamento, ora non più). Estratto `copiaRigheFotografia`
  (riusato da `registra` e da `salva`).
- **`lettura.ts`** (`salva`): a lettura finita un documento abbinato prima della lettura torna **`abbinato`** (non
  `da_controllare`); per il bollettino le righe si importano da sole con `importaRigheDalPdf` (se il bollettino è
  ancora aperto), per la pratica si completa la fotografia con `copiaRigheFotografia`.
- **Lettura vuota** (letto ma nessun campo): avviso «Lettura vuota» + azione **Rileggi** (rotta esistente).
- **«Dati letti»** (bollettino): distingue **«Non ancora letto»** da **«Letto, nessuna riga trovata»**.
- **Comando di servizio `documenti:non-letti`**: vedi sotto.

Nota di lock: in `salva` la testata del bollettino si blocca **dopo** il documento; con `cancella`
(mandante → testata → documenti) c'è un ordine di lock diverso, ma è un caso rarissimo (leggere il PDF di un
bollettino mentre lo si cancella) che PostgreSQL risolve con il rollback di una transazione, poi il lettore
riprova. Non serve una migrazione né un nuovo stato.

## Rotazione (punto 3 — scansioni ruotate)

LlamaCloud UE (estrazione v2, `tier: 'agentic'`, già il predefinito in Impostazioni) usa modelli visione
(VLM) che leggono il testo in qualunque orientamento: **non c'è un'opzione API esplicita per l'orientamento
automatico** nel `configuration` che inviamo (`data_schema`, `tier`, `version`, `extraction_target`,
`cite_sources`, `confidence_scores`, `system_prompt`). **Scelta: niente codice** — ci si affida al modo
`agentic` già configurato, senza raddrizzare prima (aggiungere pdf-lib/LibreOffice solo per questo sarebbe una
dipendenza nuova senza necessità dimostrata). **Prova da fare in produzione** (chiave LlamaCloud solo lì, mai
letta qui): caricare il PDF ruotato 20261106145926_001.pdf dopo il rilascio e verificare che la lettura ne
estragga le righe; se `agentic` non bastasse, valutare `agentic_plus` (un cambio di Impostazioni, non di codice).

## Comando di servizio `documenti:non-letti` (punto 4)

`npm run documenti:non-letti -- [--prova]` (`app/backend/src/documenti-non-letti.ts`). Elenca i documenti
`abbinato` con `letto_il IS NULL` e `tentativi = 0` (abbinati a un bollettino o a una pratica ma mai letti) e,
senza `--prova`, li rimette in coda (`stato = 'in_coda'`, `tentativi = 0`, `errore = NULL`): il lettore li
riprende, `salva` chiude l'abbinamento e importa le righe/completa la fotografia. **Non lanciarlo su
`decobrands_db`** senza `--prova`.

## Prove (esiti)

Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = `DATABASE_URL` di `app/backend/.env` con `decobrands_db` →
`decobrands_test_m1`):

- `test/lettura.spec.ts` — **3 test nuovi**: PDF di bollettino abbinato prima della lettura → a lettura finita
  le righe entrano e il documento torna `abbinato`; file abbinato a una pratica prima della lettura → torna
  `abbinato` e completa la fotografia. 26/26.
- `test/documenti-non-letti.spec.ts` — **nuovo, 2 test**: `analizza` trova solo gli abbinati mai letti (non i
  letti né gli errori, pura lettura = non scrive); `rimettiInCoda` rimette in coda.
- `test/bollettini.spec.ts` — aggiornati i 2 test del caricamento: PDF non letto resta `in_coda` (non
  `abbinato`), conta in Oggi; il PDF già letto (ora con `stato: 'da_controllare'`) importa le righe.
- `test/documenti.spec.ts`, `test/documenti-pratica.spec.ts` — aggiornate le asserzioni sullo stato (`in_coda`
  invece di `abbinato` per i file non letti abbinati a mano).
- **Totale:** 19 suite, **314 test verdi, 0 KO** (1 skipped già presente). `tsc --noEmit` pulito su backend
  (`-p tsconfig.build.json`) e frontend. Browser e2e **non eseguito** (richiede `prepara.sh`/`avvia-fe.sh`/
  `giro.sh`, e la rotazione si verifica solo in produzione).

## Documentazione

- `specifica-crm-provvigioni.md`: riga **D-262** in §19 + note *Perché (D-262)* in §6.5, §7.7, §7.9. **Versione
  in testa non alzata** (come da istruzione).
- `app/frontend/lib/guida.ts`: voce «Dati letti» (distinzione Non ancora letto / Nessuna riga trovata), «da
  sapere» del bollettino, «Rileggi il documento» (anche per «Lettura vuota»).
- `piano-lavoro-crm.md`: attività **F7-A43**, 8 h **da approvare**.
- Rigenerato `prototipo-crm/specifica.html` e `preventivo.html` con `genera-pagine-doc.py`.

## Passi per Ugo in produzione (dopo il rilascio)

1. **Nessuna migrazione** da applicare.
2. Per il caso Packara 58 e gli altri documenti abbinati mai letti: `npm run documenti:non-letti --` (prima con
   `--prova` per vederli). Li rimette in coda; il lettore li legge e, per i bollettini ancora aperti, le righe
   entrano da sole.
3. Il bollettino Packara 10/2026 (verificato a 0,00 €) si sistema come da resoconto r1: **«Cancella il
   bollettino»** (il PDF torna in Documenti), poi il PDF (se non letto) si legge e si ricarica, si importano le
   righe e si riverifica (D-258 impedisce di richiudere a 0 righe).
4. **Prova di rotazione** (punto 3): rileggere il PDF ruotato e verificare che `agentic` ne estragga le righe; se
   no, passare a `agentic_plus` in Impostazioni.

## Controlli fatti e cosa resta aperto

- Self-review del diff: correttezza della regola (nessun `if` su id/nomi, vale per ogni documento e tipo),
  complessità contenuta (riuso di `importaRigheDalPdf`/`rileggiDocumento`, nessuna dipendenza nuova, nessuna
  migrazione). Nessun rilievo vero: nessuna nuova superficie di attacco (il controllo «già abbinato a un'altra
  pratica» chiude l'unica regressione introdotta dal cambio di stato), nessun SQL nuovo se non il
  `SELECT … FOR UPDATE` già usato altrove.
- **Resta aperto:** la prova browser e2e (da girare a pacchetti n1/r1/v1 conclusi, stessa albero) e la prova di
  rotazione in produzione (chiave LlamaCloud non leggibile qui).

## Correzioni 1 — righe solo in un bollettino aperto

- **Regola:** il controllo dello stato sta in un punto solo, dentro `importaRigheDalPdf` (`app/backend/src/bollettino.ts`):
  se il bollettino non è `da_verificare` (verificato o contestato) torna 0 e non scrive righe. Vale per tutte le
  chiamate: caricamento bollettino, lettura finita (`salva`), rotta «Importa le righe». La rotta ha già il suo 409
  da `blocca()`: restata com'è. Commento `// D-262 §19`. Nessuna migrazione.
- **Effetto:** un documento abbinato a un bollettino chiuso resta abbinato e letto; il bollettino conserva le sue
  righe (o «Nessuna riga letta») e si rifà con «Cancella il bollettino» (r1).
- **Prova:** `test/lettura.spec.ts`, nuovo test «PDF abbinato a un bollettino verificato: a lettura finita nessuna
  riga importata» (bollettino `verificato` con `chiuso_il`/`chiuso_da`, lettura con una riga → 0 righe, stato
  `verificato` invariato, documento `abbinato` e `letto_il` valorizzato).
- **Esiti:** `lettura.spec.ts` + `bollettini.spec.ts` **40 test verdi, 0 KO** su `decobrands_test_m1`;
  `tsc --noEmit -p tsconfig.build.json` pulito. **`bollettino.spec.ts` ha 4 KO già presenti** dalla modifica *c1* in
  corso su `motore/dati.ts` (`ultimaChiusura` ora legge solo le liquidazioni, D-263): sono le asserzioni su
  `ultimaChiusura` dei bollettini, non toccate da questa correzione e da aggiornare in c1.
- **Documentazione:** frase aggiunta alla riga **D-262** di §19; rigenerate `prototipo-crm/specifica.html` e
  `preventivo.html`.
