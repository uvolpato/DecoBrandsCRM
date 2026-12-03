# Resoconto rv1 — Review dei fix di produzione del 03/12 (sola lettura)

Diff esaminato: `git diff 596aef7..cf27dbd -- app/` (b68d050, b7ee005, b8d51fb, cf27dbd).
Controlli caricati davvero: `owasp-security`, `postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.
Nessuna modifica al codice, nessuna prova Jest lanciata (i rilievi sono statici; nessun rilievo richiede conferma su DB).

## Rilievi veri (in ordine di gravità)

### 1. Alta — Inversione dell'ordine dei blocchi: stallo fra `cancella` e `lettura.ts salva` (V13)

`app/backend/src/lettura.ts:138` blocca `documenti_in_arrivo` e poi `app/backend/src/lettura.ts:191` blocca
`bollettini_testata`; `app/backend/src/bollettino.ts:484-485` (e `blocca()` `:112-113`) bloccano prima `mandanti`,
poi `bollettini_testata`, e solo dopo `app/backend/src/bollettino.ts:521` fa l'`updateMany` su `documenti_in_arrivo`.

Scenario concreto (ora possibile grazie a D-262): l'amministratore crea il bollettino X con il PDF D non ancora
letto (D resta `abbinato_bollettino_id = X`, in coda). Il lettore prende D (`in_lettura`) e `salva` blocca D, poi
cerca di bloccare la testata X. Nello stesso momento l'amministratore clicca «Cancella il bollettino» su X:
`cancella` blocca la testata X, poi il suo `updateMany` su `documenti_in_arrivo` (riga D) resta in attesa di D.
I due ordini {testata X → documento D} e {documento D → testata X} si incrociano: deadlock. PostgreSQL aborta una
delle due transazioni (40P01): la cancellazione fallisce (l'amministratore riprova) oppure la lettura va in errore
(letturaFallita). Nessun dato perso, ma operazione interrotta.

Correzione (una riga di principio): ordine globale unico `mandante → bollettini_testata → documenti_in_arrivo`;
in `salva` leggere prima `abbinato_bollettino_id`, bloccare la testata se presente e solo dopo bloccare
`documenti_in_arrivo` (il controllo `stato === 'in_lettura'` dopo il blocco resta la guardia).

### 2. Media — D-259: abbinamento per numero normalizzato senza il cliente, falsi abbinamenti possibili

`app/backend/src/bollettino.ts:159-166`. La disambigua usa data, poi importo, poi «il più recente entro il mese»,
ma non il `cliente_id`. Con un fornitore che riusa lo stesso numero su clienti diversi (o numeri che normalizzano
uguale, es. `12-345` e `123/45` → `12345`), la riga può atterrare sul documento del cliente sbagliato.

Scenario concreto: fattura «00123» cliente A (05/2026, 500 €) e cliente B (05/2026, 500 €); riga del bollettino
«00123» senza data letta → `find(importo)` o `find(data ≤ entro)` sceglie il primo per `data desc`, cioè un cliente
arbitrario, e scrive `cliente_id` sbagliato. L'esatto ha la precedenza, quindi il rischio è solo quando l'esatto non
c'è (numero letto sporco) e ci sono più candidati.

Correzione: se dopo data+importo restano candidati con `cliente_id` diversi, lasciare `documento_id` null (riga
«sconosciuta», da decidere) invece di scegliere in silenzio; oppure disambiguare per cliente quando disponibile.

### 3. Bassa — D-263: testo della cancellazione che contraddice la nuova regola

`app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx:310` «Il mese di … del mandante torna aperto» e
`:314` «il periodo si riapre». Con D-263 il bollettino verificato NON chiude più il mese del mandante (la chiusura
per data è solo la liquidazione): il mese non si era mai chiuso, quindi non «torna aperto». Il backend è corretto
(`bollettino.ts:470`), il testo del frontend no. Fuorvia l'utente.

Correzione: cambiare il testo in «i documenti congelati da questo bollettino tornano liberi» (come già dice la
guida, che è coerente).

### 4. Bassa — D-257: il punto senza virgola resta ambiguo, e i due parser non sono allineati

`app/backend/src/proposta.ts:36-38` e `app/backend/src/bollettino.ts:140`. Con il solo punto (niente virgola),
entrambi lo trattano da separatore decimale: `1.234` → 1,234 invece di 1234 (migliaia italiane). Era così anche
prima (Number() diretto), ma D-257 doveva coprire i formati e questo caso resta ambiguo. Inoltre `numeroLetto`
(bollettino) è meno robusto di `importoLetto`: non toglie `€`, parentesi, meno tipografico U+2212, spazi non
separabili né segno in coda, quindi `−1.061,87` su un bollettino → `null` mentre altrove è gestito.

Correzione: usare `importoLetto` anche in `importaRigheDalPdf` (una sola funzione, più robusta) e, se si vuole
sciogliere l'ambiguità `1.234`, trattare il punto come migliaia quando non è seguito da 1–2 cifre.

## Rilievi scartati (con motivo)

- **409 della cancellazione su `liquidazione_id` qualsiasi, non solo «chiusa»** (`bollettino.ts:489-496`): più
  restrittivo del requisito D-261, ma conservativo e corretto (una riga già in una liquidazione, anche aperta,
  non va staccata). Non è un difetto.
- **`numeroLetto` conserva il segno, `importoLetto` lo toglie**: contesti diversi e giusti — nel bollettino uno
  storno è negativo e va letto col segno; sull'importo del documento il segno lo decide il `tipo` (D-257).
- **Bollettino a zero righe non verificabile (D-258)**: decisione registrata (§19), non un bug; un mese senza
  provvigioni resta un caso da chiudere a mano con l'amministratore, non una correzione per il singolo caso.
- **Ambiguità `1.234` pre-esistente**: non è una regressione dei quattro commit, quindi segnalata come
  limitazione (rilievo 4), non come difetto introdotto.

## Correzioni 1

Tutti i rilievi veri corretti (regole generali, non per il singolo caso). Suite completa: **85 suite, 1137 test
passati, 0 KO**; `tsc` backend e frontend puliti (su `decobrands_test_m1`).

1. **Stallo `cancella` ↔ `salva`** (rilievo 1): ordine unico dei blocchi `mandante → bollettini_testata →
   `documenti_in_arrivo` anche in `salva` (`lettura.ts`): l'abbinamento si legge senza lock, la testata si blocca
   prima del documento, e dopo il blocco si ricontrolla `stato === 'in_lettura'` **e** che `abbinato_bollettino_id`
   non sia cambiato (se cambia, si rifà da capo, fino a 3 volte). Prova di concorrenza `cancella` + `salva` insieme
   (`lettura.spec.ts`): 204 e documento coerente, nessun 40P01.
2. **D-259 falsi abbinamenti** (rilievo 2): in `importaRigheDalPdf` si disambigua per data, poi importo, poi
   «il più recente entro il mese»; se i candidati che restano sono di **clienti diversi** la riga resta senza
   `documento_id` («sconosciuta», da decidere) invece di scegliere in silenzio. Prova: numero normalizzato uguale
   su due clienti → riga sconosciuta.
3. **Testo della cancellazione** (rilievo 3): `VistaBollettino.tsx` e la guida dicono che i documenti congelati da
   questo bollettino tornano liberi (e il PDF torna in Documenti), non che «il mese torna aperto / il periodo si
   riapre».
4. **Parser degli importi** (rilievo 4): una sola funzione `importoLetto` (in `proposta.ts`) con l'opzione
   `conSegno` (il bollettino la usa per gli storni negativi: `€`, parentesi, meno tipografico U+2212, spazi non
   separabili, segno in coda); `importaRigheDalPdf` non ha più il suo `numeroLetto`. Ambiguità `1.234` risolta: punto
   senza virgola = migliaia solo se a gruppi di 3 (`1.234` → 1234), altrimenti decimale (`1.23`/`1.2`). Prove su
   entrambi i casi (`pagamento-negativo.spec.ts`).
5. **Date nei messaggi** (segnalato da Ugo): tutti i messaggi di chiusura (agenzie in `clienti.ts`; percentuali ed
   eccezioni in `mandanti.ts`) usano `gg/mm/aaaa` con la `ggmmaaaa` già presente (ora esportata). Prove aggiornate
   in `percentuali.spec.ts` e `clienti.spec.ts`.
