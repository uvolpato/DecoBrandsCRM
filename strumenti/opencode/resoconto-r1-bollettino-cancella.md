# Resoconto r1 — Bollettino: cancella e ricarica (D-261)

**Data:** 03/12/2026 · **Pacchetto:** r1 · **Decisione:** D-261 · **Attività:** F7-A42 · **Modello:** deepseek/deepseek-v4-pro

## Cosa è stato fatto

Una rotta `DELETE /api/bollettini/:id` che cancella un bollettino in **ogni stato** e lo rende
ricaricabile dal flusso normale, più il pulsante «Cancella il bollettino» nella pagina del dettaglio.

### Backend (`app/backend/src/bollettino.ts`)

- `DELETE /api/bollettini/:id` con DTO `{ motivo }` (stringa, massimo 2000, obbligatorio e non vuoto).
- **Permesso**: `@Richiede('provvigioni.modifica')` più il controllo del ruolo
  (`amministratore` o `superutente`), lo stesso modello delle altre operazioni gravi (`scartati.ts`
  `elimina`, `pratiche.ts` `elimina`): niente permesso nuovo.
- In **una** transazione (V13, `timeout: 30_000`), con i blocchi nello stesso ordine di `blocca()`
  (D-51: prima il mandante, poi la testata, `SELECT … FOR UPDATE`):
  1. ricontrolla lo stato e carica il bollettino (`caricaDatiBollettino`);
  2. **blocca** con 409 se una riga ha `liquidazione_id` (già pagata al subagente), dicendo trimestre,
     anno e linea;
  3. stacca i documenti arrivati (`documenti_in_arrivo.abbinato_bollettino_id = NULL`,
     `stato = 'da_controllare'`) — **non** li cancella;
  4. chiude l'anomalia «pratica annullata» (D-207) del bollettino, se aperta;
  5. scrive l'evento `crud.delete` con motivo, mandante, mese, anno, linea, stato precedente, numero
     righe e totale riconosciuto;
  6. cancella la testata (righe e attese vanno via in cascata).
- `ultimaChiusura` (D-51) torna indietro **da sola**: è calcolata dai bollettini rimasti (provato).
- La cache del motore (D-253) si invalida **da sola** con l'evento (`max(id)` del registro cresce).

### Legami del bollettino: trovati e scelta

| Legame | Scelta | Motivo |
|---|---|---|
| `bollettini_righe` (righe del fornitore) | **si cancellano con lui** (cascata) | sono solo sue |
| `bollettini_attese` (decisioni D-56) | **si cancellano con lui** (cascata) | sono solo sue |
| `documenti_in_arrivo.abbinato_bollettino_id` (PDF) | **si staccano, tornano `da_controllare`** | il PDF è del canale comune: si riabbina o si sostituisce; non si cancella così `file_hash` non blocca il ricaricamento |
| `bollettini_righe.liquidazione_id` (storno/riaccredito) | **bloccano (409)** | il subagente l'ha già incassata: tocca altro |
| `bollettini_righe.documento_id` (documenti congelati alla verifica) | **non si toccano** (nota sotto) | il `congelato_il` è un valore salvato, non calcolato |
| anomalia «pratica annullata» (D-207) | **si chiude con lui** | `chiudiAnomalia` con la chiave del bollettino |
| D-119 (correzioni del mese dopo) | **nessun legame nel database** | è una regola del motore, non una tabella; il bollettino cancellato non ha un «rettificato» che lo referenzia |

**Nota (conseguenza nota, non bloccante):** i documenti congelati alla verifica restano congelati
(`congelato_il` non nullo) anche dopo la cancellazione: `congelaDocumenti` li salta al riverificare, e
la pagina Documenti continua a rifiutarne la modifica (D-183). Per il caso Packara non conta (0 righe =
0 documenti congelati). Se servirà scongelare i documenti di un bollettino cancellato, è una decisione
da prendere a parte (rischio: un documento può essere congelato anche da una liquidazione).

### Ricarica

Il flusso attuale **già ricrea** il bollettino da un documento tornato «da controllare»: `POST
/api/bollettini` accetta `arrivo_id` (il PDF già nel canale), e il controllo del doppione su `file_hash`
non scatta perché il documento non è stato cancellato. Non è servito toccare `documenti.ts`.

### Frontend (`app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx`)

- Pulsante «Cancella il bollettino» in testata, visibile solo con
  `puoModifica && (ruolo === 'amministratore' || ruolo === 'superutente')`.
- Conferma con `FormModal` `pericolo` + casella grave (lo stesso pattern D-172 di `ConfermaGrave`) più
  il campo **motivo obbligatorio**; il testo dice che righe e decisioni si perdono, il PDF torna in
  Documenti e il periodo si riapre. In errore (409) la finestra resta aperta col messaggio del server.
- Dopo la cancellazione: `router.push('/bollettini')`.
- Niente classi CSS nuove (riusa `btn sec`, `FormModal`, la casella grave esistente).

### Documentazione

- `specifica-crm-provvigioni.md` §7.7 (paragrafo *Cancellazione del bollettino*) + riga **D-261** in §19.
- `app/frontend/lib/guida.ts`: pulsante, finestra «Cancella il bollettino» e voce «da sapere».
- `piano-lavoro-crm.md`: **F7-A42** — 6 h da approvare.
- `prototipo-crm/specifica.html`/`preventivo.html` rigenerati con `genera-pagine-doc.py`.

## Prove (esiti)

- **Jest** su `decobrands_test_m1` (`DATABASE_URL_TEST`):
  - `test/bollettino.spec.ts` — **29/29 OK** (6 nuovi: permessi 403 per operatore/lettore/dati,
    motivo mancante o vuoto 400 e 404; da verificare con righe+attese+PDF che tornano «da controllare»
    ed evento `crud.delete`; verificato con `ultimaChiusura` che torna a `2026-08-31`; contestato;
    blocco 409 con riga in liquidazione chiusa e niente cambiato; ricarica dello stesso PDF → nuovo
    bollettino con la riga importata).
  - `test/bollettini.spec.ts` + `test/bollettino-quota.spec.ts` + `test/bollettino-quota-db.spec.ts` —
    **23/23 OK** (nessuna regressione).
- **TypeScript**: `tsc --noEmit` pulito su backend e frontend.
- **Browser** (`strumenti/prove/app_bollettino_cancella.py`): scritto e `py_compile` pulito; copre
  pulsante solo per amministratore, conferma con spunta e motivo, ritorno all'elenco, cella vuota,
  schermate 1440 e 768. **Giro e2e non eseguito** (come b1): richiede `prepara.sh`/`avvia-fe.sh`/
  `giro.sh decobrands_test_e2e_r1` e il pacchetto **n1-correzioni-1 è in corso** sullo stesso albero
  (`src/documenti.ts`, `src/motore/motore.ts`, che **non** ho toccato). Da girare a n1 concluso.

## Come Ugo sistema Packara 10/2026 in produzione (al posto dell'`UPDATE`)

1. Da Bollettini, aprire il bollettino Packara 10/2026 (verificato a 0,00 €) e premere **«Cancella il
   bollettino»**, con un motivo (es. «chiuso per errore a 0,00 € senza righe»).
2. Il PDF del bollettino torna fra i documenti **da controllare**; il periodo del mandante si riapre
   da solo (niente `UPDATE bollettini_testata SET stato=…`).
3. Rileggere/correggere il PDF se la lettura GLM-OCR aveva perso righe, poi riabbinarlo al bollettino
   del mese (il bollettino si ricrea) e **importare le righe** (D-258 ora impedisce di riverificare a
   0 righe).
4. Riverificare: il bollettino si chiude solo se le righe quadrano davvero.

Se una riga di Packara fosse già finita in una liquidazione, il 409 dice quale gestire prima.

## Correzioni 1 (r1-correzioni-1): scongelamento dei documenti congelati

Il dubbio 1 qui sotto è risolto: **cancellando il bollettino si scongelano i documenti che lui aveva
congelato alla verifica** (per il DOGMA, vale per **ogni** bollettino, non solo Packara a 0 righe).

- **Backend (`bollettino.ts` `cancella`):** nella stessa transazione della cancellazione, l'insieme
  dei documenti congelati è lo stesso della verifica — le righe del fornitore abbinate a un documento
  (`r.righe.filter(x => x.id && x.loro && x.documento_id)`). Si scongelano (`congelato_il = NULL`) solo
  quelli **non** in una liquidazione chiusa (`liquidazione_id = NULL`) e **non** congelati anche da un
  altro bollettino chiuso (verificato o contestato) che li riferisce ancora: il legame è univoco perché
  un documento sta su una sola riga dello stesso tipo fra bollettini diversi (controllo in `abbina`), e
  una liquidazione lo marca con `liquidazione_id`. L'evento `crud.delete` porta `documenti_scongelati`
  (quanti). Il `calcolo` si ricalcola da solo alla prossima verifica (congelato = ricalcolato).
- **Effetti della verifica già a posto, calcolati:** gli incassi del maturato (D-259) e lo stato
  d'incasso si ricalcolano dal database (niente scritture da annullare); l'anomalia «pratica annullata»
  (D-207) si chiude già con lui.
- **Prove (Jest su `decobrands_test_m1`):** 3 test nuovi in `test/bollettino.spec.ts` — verificato con
  riga abbinata → documento congelato → cancella → scongelato (evento `documenti_scongelati: 1`);
  documento in una liquidazione chiusa → resta congelato (`documenti_scongelati: 0`); dopo la
  cancellazione la riverifica ricalcola il documento. `bollettino.spec.ts` 32/32, più
  `bollettini` + `bollettino-quota` + `bollettino-quota-db` + `motore` + `maturato-pagato`: 61/61, 0 KO.
- **Documentazione:** §7.7 (scongelamento), §19 riga D-261, guida «Cancella il bollettino» (cosa
  succede), `genera-pagine-doc.py`.

## Dubbi / cosa resta aperto

1. **Giro browser** e2e da eseguire a n1 concluso (già scritta la prova `app_bollettino_cancella.py`).
2. Ore F7-A42 (6 h) **da approvare**.
