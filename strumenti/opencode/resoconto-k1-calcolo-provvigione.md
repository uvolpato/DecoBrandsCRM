# Resoconto k1 — Riepilogo della provvigione della pratica: numeri incoerenti (D-265)

**Data:** 04/12/2026 · **Pacchetto:** k1 · **Decisione:** D-265 · **Attività:** F7-A46

## Correzioni 1 (la prima versione era sbagliata)

La prima versione di k1 correggeva solo la **visualizzazione** (percentuali sempre effettive, importo ÷
base): così il riquadro mostrava «8,15 %» accanto a 61,15 € e **nascondeva l'errore** invece di
correggerlo. La causa vera è un'altra: la quota Decobrands usava il **pagamento** come base mentre il
subagente e la riga «Base provvigione» usavano la fattura.

- **Causa vera:** `baseProvvigione` (`motore.ts`) prendeva come base «sconto anticipato» il pagamento
  positivo più recente **qualsiasi**, anche un acconto: 61,15 = 382,18 × 16 %. Il subagente (`quotaSub`) e
  la base del riquadro usavano 750,51 → numeri incoerenti nello stesso riquadro.
- **Correzione (D-265):** un pagamento è base solo se la **somma** dei pagamenti positivi è il saldo
  scontato della fattura (fra fattura × (1 − soglia) e la fattura; soglia **10 %** costante, nessuna
  impostazione esistente); un acconto/parziale non è mai base, con più pagamenti vale la somma. Una **sola**
  base alla fonte (`baseProviggione`) per Decobrands (`provvigioneDocumento`), subagente (`quotaSub`) e
  riga «Base provvigione»; le percentuali mostrate restano le **nominali** dello scaglione in modalità
  documento (D-199: la modifica «sempre effettive» è stata **tolta**). Anche `righeLiquidazione` usa la
  stessa base per l'imponibile (coerenza con Analisi e liquidazioni); il bollettino la usava già.
- **`stato_incasso`:** un pagamento parziale non porta a «pagata» — già così oggi: lo stato viene dai
  bollettini e dalla segnalazione a mano (`incassi.ts`), non dai documenti di pagamento. Nessun cambio.
- **Prove:** `k1-calcolo-provvigione.spec.ts` riscritto (baseProviggione: acconto, saldo scontato, somma,
  pagamento a 0; riquadro 750,51 / 120,08 / 60,04 / 60,04 e base 735,50 per **entrambe** le quote);
  proprietà sul seed con le percentuali **nominali**; `motore.spec.ts` e `pagamento-negativo.spec.ts`
  aggiornati alla soglia; `tsc` puliti (sistemati anche i 2 errori Json pre-esistenti in
  `bollettino.spec.ts`). **Suite completa: 0 KO.**

## Correzioni 2 (04/12 — niente soglia del 10 %, lo sconto si ricava dall'incassato vero o si mette a mano)

Decisione di Ugo (04/12): base unica per Decobrands e subagente **confermata**; la soglia fissa del 10 %
(`SOGLIA_SCONTO_ANTICIPATO`) **no** — «è più saggio verificare l'importo dell'incassato se c'è; altrimenti
niente sconto, o sconto a mano».

- **Regola nuova (sostituisce la soglia):** la base di una fattura è l'**incassato** solo quando l'incasso
  è **chiuso come pagato** (`statoIncasso` → 'pagata': da bollettino verificato sul maturato D-259, o
  segnato a mano con `PUT /api/documenti/:id/incasso`) **e** ci sono pagamenti: base = somma dei pagamenti
  positivi, mai sopra la fattura (sconto = fattura − incassato). Incasso **non chiuso** → base = fattura,
  nessuno sconto.
- **Sconto a mano:** `PUT /api/documenti-fiscali/:id/sconto-anticipato` (importo o base, **motivo
  obbligatorio**, permesso `provvigioni.modifica`): il server salva, registra (D-31), ricalcola
  (V12/V13, una transazione con `FOR UPDATE`) e **vince sull'automatica**. Nuove colonne
  `sconto_anticipato` / `sconto_anticipato_motivo` su `ordini_fornitore_documenti` (migrazione
  `20261204120000_sconto_anticipato`, **non applicata a `decobrands_db`**). I congelati (D-183) non cambiano.
- **`baseProvvigione`** ora prende `S` (solo per lo stato d'incasso); `SOGLIA_SCONTO_ANTICIPATO` tolta.
- **Riquadro Provvigione:** se la base è scontata, la riga «Sconto per pagamento anticipato −X €
  (incassato verificato | a mano: motivo)»; azione «Sconto a mano» sulla fattura (icona `meno`), solo con il permesso.
- **Prove:** `k1-calcolo-provvigione.spec.ts` riscritto (acconto non chiuso → 750,51; pagato 735,50 con
  incasso pagato → 735,50; pagato senza incasso → 750,51; sconto a mano → 700; congelato invariato),
  `motore.spec.ts` aggiornato (il bollettino verificato chiude l'incasso), nuovo
  `sconto-anticipato.spec.ts` (base ridotta, evento, 403/400/409). `tsc --noEmit` pulito. **Suite
  completa 0 KO** (su `decobrands_test_m1`).

## Causa (regola generale, non il singolo caso)

Caso OF/2022/001 (Packara, maturato, 16 % a Decobrands / 8 % al subagente, ordine 764,37 €, fattura
750,51 €): nel riquadro **Provvigione** la voce «Da PACKARA a Decobrands: 16 %» mostrava **61,15 €**
invece di 120,08 €, mentre «di cui al subagente: 8 %» era giusta (60,04 €) e il margine (1,11 €) era la
differenza dei due numeri sbagliati.

La causa è nel **`dettaglioPratica`** (`app/backend/src/pratiche.ts`), nel blocco `provvigione`
(righe ~684–688):

- gli **importi** (`a_decobrands`, `a_subagente`) vengono dai valori **congelati** del documento
  (`provvigioneDocumento`/`quotaSub` leggono `calcolo.provvigione_agente`/`provvigione_subagente` quando
  `congelato_il` è valorizzato, D-183);
- le **percentuali mostrate** (`agente`, `sub`) venivano invece dallo **scaglione corrente**
  (`bicchiere.agente`/`bicchiere.sub`), non dall'importo.

Con un documento congelato che porta un `provvigione_agente` calcolato con una **regola vecchia**
(61,15 = 764,37 × 8 %: base ordine × % subagente, lo stesso errore della «provvigione prevista» di
D-183/commit 17ebbb1, ormai corretto), l'etichetta «16 %» non corrisponde più al numero 61,15 €. Il
margine (61,15 − 60,04 = 1,11) eredita l'incoerenza. Sul seed e su una fattura aperta il calcolo
corrente è giusto (120,08 €): l'errore compare solo quando il valore congelato diverge dallo scaglione
odierno.

## Correzione (regola generale, backend V12, nessuna scrittura)

`app/backend/src/pratiche.ts`, blocco `provvigione`: la percentuale mostrata è **sempre quella
effettiva** — `agente = r2(a_decobrands ÷ base × 100)` e `sub = r2(a_subagente ÷ base × 100)` — non lo
scaglione nominale. Prima era `eff(...)` solo in modalità riga, `bicchiere.agente`/`bicchiere.sub` in
modalità documento. Così, per ogni pratica (aperta, congelata con valori giusti, congelata con valori
vecchi), vale **base × % = importo** e **margine = Decobrands − subagente**.

`margine` era già la differenza (`r2(aDecobrands − aSubagente)`) e resta; `margine_pct =
r2(agente − sub)` ora è la differenza delle percentuali effettive, coerente col margine.

Nessuna migrazione, nessun calcolo nuovo dal browser (V12): il server ricarica e calcola dal database.

## Altre viste toccate (ripercussioni)

- **Nessuna.** Il cambio sta nel solo punto `dettaglioPratica`, riusato dall'elenco/dettaglio della
  pratica. Analisi, liquidazioni, Oggi (trimestre), bollettino e le esportazioni leggono
  `provvigioneDocumento`/`quotaSub`/`fattiAnalisi`/`righeLiquidazione`, **non** le percentuali del
  riquadro: non cambiano. Il riquadro è il solo che mescolava scaglione corrente e importo congelato.

## Valori congelati sbagliati (da NON toccare, si riconoscono così)

Il fix corregge la **visualizzazione** (l'etichetta segue il numero). I valori **congelati** sbagliati
(come 61,15 €) restano dov'è (D-183: un periodo chiuso non si tocca) e si riconoscono con questa query
**in sola lettura** su `decobrands_db`:

```sql
-- Documenti congelati con un calcolo internamente incoerente: provvigione_agente ≠ base × pct_agente
-- (salvati con una regola vecchia o sbagliata). La differenza_nota (D-197, nota su fattura congelata)
-- è l'eccezione legittima e va esclusa. Tolleranza 0,02 € per gli arrotondamenti di pct in modalità riga.
SELECT d.id, d.testata_id, d.numero, d.tipo, d.data, d.importo,
       d.calcolo->>'base'                       AS base,
       d.calcolo->>'pct_agente'                 AS pct_agente,
       d.calcolo->>'provvigione_agente'         AS provvigione_agente,
       round((d.calcolo->>'base')::numeric * (d.calcolo->>'pct_agente')::numeric / 100, 2) AS atteso,
       d.calcolo->>'pct_subagente'              AS pct_subagente,
       d.calcolo->>'provvigione_subagente'      AS provvigione_subagente
FROM ordini_fornitore_documenti d
WHERE d.congelato_il IS NOT NULL
  AND d.calcolo IS NOT NULL
  AND d.calcolo->>'differenza_nota' IS NULL          -- esclude le note D-197
  AND d.calcolo->>'base' IS NOT NULL
  AND d.calcolo->>'pct_agente' IS NOT NULL
  AND d.calcolo->>'provvigione_agente' IS NOT NULL
  AND abs((d.calcolo->>'provvigione_agente')::numeric
          - round((d.calcolo->>'base')::numeric * (d.calcolo->>'pct_agente')::numeric / 100, 2)) > 0.02
ORDER BY d.id;
```

**Cosa fare** per i documenti trovati: i valori sono già chiusi (in un bollettino verificato o in una
liquidazione). Non si correggono a mano nel database in blocco: il numero giusto (base × pct_agente
odierno) va **confermato con Ugo** caso per caso, perché la regola vecchia poteva essere quella giusta
per quel periodo. La decisione su come risistemarli (ricalcolo con `valori:congelati` o correzione
mirata) è di Ugo, non automatica.

## Prove (esiti)

- **Jest su `decobrands_test_m1`**: nuova suite `test/k1-calcolo-provvigione.spec.ts` (funzioni pure):
  - caso Packara ricostruito (ordine 764,37, fattura 750,51, 16/8, maturato) → **120,08 / 60,04 / 60,04**,
    percentuali 16 / 8 / 8 coerenti;
  - la stessa sul **fatturato** → identica;
  - senza fattura (prevista D-183) → base = ordine 764,37, 122,30 / 61,15 / 61,15, percentuali giuste;
  - fattura **congelata con valori vecchi** (61,15) → l'importo resta 61,15 (non si tocca) ma la
    percentuale scende a quella effettiva: base × % = importo e margine coerente.
  - proprietà su **tutto il seed** in `pratiche.spec.ts`: per ogni pratica base × % = importo (agente e
    subagente), margine = differenza, margine_pct = agente − sub.
  - **Suite completa: 86 suite, 1151 passate, 8 saltate, 0 KO.**
- **`tsc --noEmit`**: i file del pacchetto (`pratiche.ts`, `k1-calcolo-provvigione.spec.ts`,
  `pratiche.spec.ts`) sono puliti. Restano due errori **pre-esistenti** in `test/bollettino.spec.ts`
  (righe 396 e 442, `extract_result`/`null` su `InputJsonValue`) introdotti dal commit a3ece75 (D-264),
  fuori dallo scope di k1: non toccati.

## Controlli fatti (skill caricate davvero)

- `code-review`: cambio nel punto unico `dettaglioPratica`, nessun valore calcolato arriva dal browser
  (V12), nessun effetto sui documenti congelati (si legge solo); `base.isZero()` già protetto in `eff`.
  Nessun rilievo.
- `ponytail-review`: il diff toglie il ternario `inRiga ? eff : nominale` e usa solo `eff` — più corto,
  nessuna astrazione aggiunta. `net: 0` (già minimo).
- `owasp-security`: nessun rilievo — è un calcolo di sola lettura sul server (V12), nessun ingresso
  dall'utente, nessuna autenticazione/autorizzazione toccata.
- `postgresql-code-review`: nessuna migrazione né schema toccato; la query di riconoscimento è una
  `SELECT` in sola lettura su `calcolo` JSONB (operatori `->>` corretti, niente scritture).
- `nestjs-best-practices`: il punto è una funzione pura (`dettaglioPratica`), fuori da controller/servizi;
  nessun cambiamento di DI, eccezioni o transazioni.
- `caveman` per le risposte concise.

## Documentazione

- Spec §7.3 (riepilogo provvigione) + riga **D-265** in §19. Versione in testa **non alzata** (come da
  istruzione «lavoro in parallelo»).
- `piano-lavoro-crm.md` attività **F7-A46**, 3 h **da approvare**.
- Rigenerato `prototipo-crm/specifica.html` con `genera-pagine-doc.py`.

## Resta aperto

1. I valori **congelati** sbagliati in produzione (come il 61,15 €) vanno riconosciuti con la query qui
   sopra e corretti **con Ugo**, non in automatico: il fix rende coerente la visualizzazione ma non
   cambia il numero chiuso.
2. La causa esatta del valore vecchio (base ordine × % subagente) non è riproducibile con `decobrands_db`
   locale vuoto di bollettini Packara: la diagnosi è sul codice, confermata dalle prove che ricostruiscono
   la classe di casi.
