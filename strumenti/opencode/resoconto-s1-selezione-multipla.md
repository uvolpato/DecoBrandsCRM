# Resoconto — s1 Selezione multipla in Documenti e Scartati (D-255)

Modello: `deepseek/deepseek-v4-pro`. Lavoro eseguito direttamente (niente altre sessioni, niente skill `fase`).

## Rotte (backend)

| Rotta | File:riga | Note |
|---|---|---|
| `POST /api/documenti/scarta` `{ ids, motivo, nota }` | `documenti.ts:1427` | scarto multiplo, 204, `provvigioni.modifica` |
| `POST /api/scartati/recupera` `{ ids }` | `scartati.ts:194` | recupero multiplo, 204, `provvigioni.scartati` |
| `POST /api/scartati/elimina` `{ ids }` | `scartati.ts:217` | eliminazione multipla, 204, `provvigioni.elimina` + ruolo amministratore/superutente |

Funzioni estratte e riusate dalle rotte singole (non copiate):

- `scartaArrivo(tx, did, motivo, nota, ctx)` — `documenti.ts:388`: `SELECT … FOR UPDATE`, controlla lo stato
  (`da_controllare`/`errore`/`in_coda`, non bollettino), scrive lo scarto, un evento per documento,
  chiude `lettura.fallita`.
- `recuperaScartato(tx, did, ctx)` — `scartati.ts:53`; `eliminaScartato(tx, did, ctx)` — `scartati.ts:75`;
  `togliFile(percorso)` — `scartati.ts:95` (file tolti solo dopo il commit, come l'eliminazione singola).
- DTO: `ScartaMultipli` (`documenti.ts:379`) e `IdMultipli` (`scartati.ts:45`): `@IsArray` `@ArrayMinSize(1)`
  `@ArrayMaxSize(200)` `@ArrayUnique` `@IsInt({ each: true })` `@Type(() => Number)` → id unici e interi,
  400 oltre 200 o con doppioni.

Tutto-o-niente (V13): una sola `prisma.$transaction`, ogni documento in `FOR UPDATE`; se uno non è più
nello stato giusto l'operazione si ferma con **409 che dice quale documento** (il `file_nome`) e non
cambia nessuno. Il motivo/nota dello scarto vale per tutti.

## Componenti (frontend)

- `DataTable.tsx:17` `Selezione` + prop `selezione={{ scelti, onCambia }}` (`DataTable.tsx:63`): casella per
  riga + «Seleziona tutti» in testa (sulla pagina mostrata). Senza la prop la tabella resta identica.
- `Flussi.tsx` `ElencoSelezionabile`: prop opzionale `selezione` (casella per voce, il clic non apre il
  documento) + etichetta «Seleziona tutti» sui visibili.
- `BarraSelezionati.tsx:13`: barra riusabile «N selezionati» + azioni + «Togli» (compare solo con una scelta).
- `VistaDocumenti.tsx:141` `scartaSelezionati`: stessa finestra del singolo scarto (motivo obbligatorio per
  tutti, nota, casella «Ho capito…»), permesso `provvigioni.modifica`; niente pannello imprevisti (D-255).
- `VistaScartati.tsx:91/100`: `recuperaSelezionati` e `eliminaSelezionati` (solo amministratore,
  `ConfermaGrave` che dice quanti).
- CSS `stile.css`: `.dt-sel`, `.seleziona-tutti`, `.sel-casella`, `.con-casella`, `.barra-selezionati`
  (verificato con grep: nessuna classe preesistente doppia).
- Catalogo `componenti/page.tsx`: voce «BarraSelezionati», firme di DataTable/ElencoSelezionabile aggiornate.

## Comportamento di «Seleziona tutti»

Seleziona **tutte le righe della pagina mostrata** (per i Documenti: tutte le voci visibili con i filtri;
per gli Scartati: le righe della pagina corrente, non tutto l'elenco filtrato su più pagine). La selezione
si azzera al cambio filtro (Documenti) e al cambio filtro/ordinamento/pagina (Scartati), e dopo l'azione
l'elenco si ricarica. Scelta per chiarezza: ciò che è selezionato è esattamente ciò che si vede.

## Prove

**Jest** (`app/backend/test/selezione-multipla.spec.ts`, `DATABASE_URL_TEST`=…`decobrands_test_m1`): 7 test,
0 KO. Coprono scarto multiplo (motivo/nota per tutti, un evento ciascuno), recupero multiplo, eliminazione
multipla (righe+campi+file tolti, un evento ciascuno), 403 di un responsabile non amministratore su elimina,
tutto-o-niente (id in stato sbagliato → 409 e nessuno cambiato), id doppi/vuoti/oltre 200 → 400.

Suite esistenti: `scartati.spec.ts`, `documenti.spec.ts`, `documenti-lettura.spec.ts`,
`concorrenza.spec.ts`, `imprevisti.spec.ts`, `bollettini.spec.ts` → 6 suite, 143 test, 0 KO.

**Browser** (Playwright, db `decobrands_test_e2e_s1`, FE 8071 / BE 8012):
- `app_selezione_multipla.py` (nuova): 23 controlli, **0 KO** — seleziona 2 documenti → «Scarta selezionati»
  → compaiono negli Scartati → recupera 1, elimina l'altro; casella che non apre il documento; sola lettura
  senza caselle; 768 px senza scorrimento orizzontale.
- `app_documenti.py` (invariata): 191 controlli, **0 KO**.
- `app_scartati.py`: aggiornata la sola asserzione del conteggio colonne (5 → 6, la nuova colonna di
  selezione): 31 controlli, **0 KO**.

Schermate (selezione attiva) in `strumenti/collaudo/e2e/uscita/e2e/app_selezione_multipla/`:
`app-selezione-documenti-1440.png`, `-768.png`, `app-selezione-scartati-1440.png`, `-768.png`.

## Review

Caricate le skill `owasp-security`, `nestjs-best-practices`, `vercel-react-best-practices`,
`playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`. Rilievi veri e esiti:

- Sicurezza: rotte con `@Richiede` uguali alle singole; id validati (interi, unici, ≤200, mai nel testo
  delle query); nessuna iniezione; `elimina` chiede anche il ruolo amministratore/superutente.
- Correttezza: una transazione con `FOR UPDATE` per documento, tutto-o-niente, file dopo il commit,
  409 con il documento che non è più nello stato giusto.
- Complessità (`ponytail-review`): logica estratta in funzioni riusate, non copiata; `BarraSelezionati`
  minimo. Nulla da tagliare.

Nota: il controllo visivo delle schermate è coperto dalle asserzioni DOM di Playwright (struttura, testi,
niente overflow orizzontale); il modello non supporta l'input immagine, quindi le PNG non sono state
guardate a occhio in questa sessione.

## Ore

Attività **F7-A37** registrata nel piano: **8 h da approvare** (backend 3 h, frontend e componenti 3 h,
prove 1 h, documentazione 1 h).

## Correzioni 1 (dalle schermate guardate da Claude)

1. **«Seleziona tutti» sovrapposto all'elenco**: la riga era trasparente e l'elenco le scorreva sotto.
   «Seleziona tutti» resta sopra l'elenco ma con **sfondo pieno** (`var(--superficie)`, stesso colore del
   pannello) e `flex: none` (non sticky, non sovrapposto). Verifica nel test: `label.bottom ≤ list.top`.
2. **Barra stretta (Documenti 1440)**: «Togli» andava a capo. La barra ora è compatta su una riga: l'azione
   è **«Scarta»** (con `title`/aria «Scarta i documenti selezionati»), «Togli» resta pulsante testo. Verifica
   nel test: altezza della barra < 48 px (una riga).
3. **Scartati 768, tabella schiacciata**: la barra era dentro il `div.riempi` (flex column che la DataTable
   riempie) e rompeva il calcolo dell'altezza. La barra è spostata **fuori**, come figlio di `.pila` (il `gap`
   dà lo spazio), e il `div.riempi` torna a contenere la sola DataTable. Verifica nel test: altezza tabella >
   200 px a 768 con la selezione attiva (misurata 256 px).
4. **Ordine dei blocchi (backend)**: nelle tre rotte multiple gli id si ordinano crescenti prima del ciclo
   `FOR UPDATE` (commento `// D-255 §19`), così due operazioni multiple contemporanee non si bloccano
   (deadlock).

File toccati: `Flussi.tsx` (ElencoSelezionabile), `BarraSelezionati.tsx`, `VistaDocumenti.tsx`,
`VistaScartati.tsx`, `stile.css`, `documenti.ts`, `scartati.ts`, `componenti/page.tsx`,
`strumenti/prove/app_selezione_multipla.py` (nuove asserzioni di geometria).

Prove rilanciate (db `decobrands_test_e2e_s1` ricostruito):
- Jest `selezione-multipla.spec.ts`: **0 KO**.
- `app_selezione_multipla.py`: **26 controlli, 0 KO** (con i controlli di geometria nuovi).
- `app_scartati.py`: **31 controlli, 0 KO**.
- `app_documenti.py`: **191 controlli, 0 KO** (il primo giro dava un timeout per deriva del db — non legato
  alle correzioni — sparito ricostruendo il db).

Nuove schermate (stessa cartella `strumenti/collaudo/e2e/uscita/e2e/app_selezione_multipla/`):
`app-selezione-documenti-1440.png`, `-768.png`, `app-selezione-scartati-1440.png`, `-768.png`.
