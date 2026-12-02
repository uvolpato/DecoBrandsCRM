# Resoconto r2 — «Base provvigione 0,00 €» sulla pratica OF/2026/041 (seed)

## Causa

Difetto dell'app (backend), non del seed. `app/backend/src/pratiche.ts`, `dettaglioPratica`:

- **base** (`imponibile`) = `basePratica(p)` = somma di `baseDoc` sui **soli documenti fiscali**
  (`fattura`/`nota_credito`). Una pratica con solo l'ordine non ha documenti fiscali → `basePratica = 0`.
- **netto** = `importoPratica(p)`, che invece senza documenti fiscali ricade sulla **stima** dell'ordine
  (8.945,20 € per OF/2026/041).
- **spese** mostrate = `netto − base` = 8.945,20 − 0 = **8.945,20 €**: non sono vere spese (le righe
  dell'ordine sono merce, nessuna segnata `spesa`), è l'artefatto della differenza fra i due calcoli.
- **provvigioni** tutte 0: `a_decobrands` è la somma di `provvigioneDocumento(...).agente` sui soli
  documenti fiscali (vuota → 0), `a_subagente` ricade su `base × sub%` (base 0 → 0), margine 0.

Le righe dell'ordine **non** sono segnate `spesa` (il seed le crea come merce: `00-base.ts` riga 194–195).
«1% → 1%» è corretto: lo sconto di riga del seed = sconto dell'agenzia (1%), quindi lo sconto medio cade
esattamente nella prima soglia di Gries (sconto 1%, D-182/D-202). Le percentuali 18% / 3% / 15% vengono
dallo scaglione 1% di Gries (`pct_agente` 18) e dall'eccezione personale di Bastasin (`pct_sub` 3, D-51).

## Correzione

`app/backend/src/pratiche.ts`, due punti (codice minimo, V12):

1. `const base = fiscali.length ? basePratica(p) : netto;` — senza documenti fiscali la previsione è
   il netto (stima dell'ordine), come da spec §4.2.6: «Finché la pratica non ha documenti, la base resta
   `importo_merce`». Di conseguenza `spese = netto − base = 0`. Usa **`fiscali.length`** (non
   `p.documenti.length`) per coerenza con `aDecobrands`: `p.documenti` (dati.ts:113) contiene **solo**
   fatture e note di credito, i pagamenti/altri stanno in `p.pagamenti` (dati.ts:105), ma la condizione
   esplicita sui fiscali protegge da una pratica con solo ordine + pagamento che tornerebbe a base 0.
2. `aDecobrands` con ricaduta: senza documenti fiscali `= base × dal_fornitore / 100` (prima 0),
   allineandolo alla ricaduta già presente per `aSubagente` (`base × sub / 100`). Margine = differenza.

Nessuna migrazione, nessun calcolo nuovo dal browser: resta tutto sul server dai dati del database.

## Pratiche toccate (stesso difetto)

Tutte le 17 pratiche del seed senza documenti fiscali (solo ordine/conferma), base prevista 0 e netto > 0:

`OF/2026/041` (8.945,20), `OF/2026/042` (12.310,40), `OF/2026/045` (11.222,00), `OF/2026/051` (8.500,00),
`OF/2026/047` (2.283,50), `OF/2026/048` (4.287,20), `OF/2026/049` (4.756,40), `OF/2026/050` (4.388,40),
`OF/2026/326` (6.912,00), `OF/2026/327` (11.520,00), `OF/2026/328` (373,20), `OF/2026/329` (1.200,00),
`OF/2026/330` (2.208,00), `OF/2026/331` (3.066,00), `OF/2026/332` (432,00), `OF/2026/333` (888,00),
`OF/2026/S12-1` (4.415,14).

La correzione è unica nel punto condiviso: le copre tutte.

## Prove

**Jest** (database `decobrands_test_m1`): nuove prove in `app/backend/test/pratiche.spec.ts`:
- `prevista senza documenti fiscali: base = stima dell'ordine, spese 0, provvigioni non nulle (D-183)`
  su OF/2026/041. Prima della correzione: `imponibile` 0 e `spese` 8.945,20 (KO). Dopo: `imponibile`
  8.945,20, `spese` 0, `a_decobrands` 1.610,14 (18%), `a_subagente` 268,36 (3%), margine 1.341,78 (15%).
- `prevista con solo ordine + pagamento: la base resta la stima dell'ordine, non 0 (D-183)`: aggiunge
  un pagamento a OF/2026/041 e verifica che `imponibile` resti la stima (non 0) e `spese` 0 (poi pulisce).

Suite intera backend: **78 suite, 1068 passate, 8 saltate, 0 KO** (unico avviso finale non bloccante
«Cannot log after tests are done» da `connect-pg-simple`, preesistente). Dopo la correzione di
coerenza: `pratiche.spec.ts` + `liquidazioni.spec.ts` **53 passate, 0 KO**.

**Browser** (Playwright, `giro.sh decobrands_test_e2e_r2`): 0 KO.
- `app_pratica`: 121 OK, 0 KO
- `app_f7_collaudo`: 183 OK, 0 KO
- `app_liquidazioni`: 77 OK, 0 KO

## Controlli fatti (skill caricate davvero)

- `code-review`: il cambio è nel punto unico (`dettaglioPratica`) riusato da elenco/dettaglio; nessun
  valore calcolato arriva dal browser (V12); nessun effetto sui documenti congelati (`basePratica`
  invocato solo con `documenti` presenti). Nessun rilievo di sicurezza.
- `ponytail-review`: cambio minimo, due rami, nessuna astrazione aggiunta. `net: 0` (già minimo).
- `caveman`: risposte concise.

## Resta aperto

- Frontend di prova su **8071 già acceso** prima di questo lavoro (non avviato qui): lasciato com'era.
- Caso limite fuori dal seed e non toccato: pratica **senza documenti fiscali in modalità `riga`** con
  sconto medio senza scaglione (nessun fornitore del seed usa `riga`): lì `a_decobrands` resta 0 perché
  `bicchiere` è null. Da valutare solo se un fornitore passerà a `raggruppamento = riga`.
