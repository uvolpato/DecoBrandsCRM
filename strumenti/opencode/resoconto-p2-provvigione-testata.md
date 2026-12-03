# Resoconto p2 — Provvigione del bollettino anche solo in testata (percentuale e totale, con rettifiche)

**Data:** 03/12/2026 · **Pacchetto:** p2 · **Decisione:** D-264 · **Attività:** F7-A45 · **Modello:** deepseek/deepseek-v4-pro

## Causa (regola generale, non il singolo caso)

Il bollettino Packara 10/2026 letto da LlamaCloud aveva **Provvigione 0,00 € su ogni riga, anno vuoto,
date vuote** e quindi totale 0,00 €. Il PDF però riporta la provvigione **solo in testata**: Total Amount
3.455,97 (= somma delle 6 righe), rettifica «Colourcards, Costs, Porto / Correction» −39, base 3.416,97,
16 % → Total Commission **546,72 €**. Le righe del fornitore hanno solo l'imponibile (più «Paid», codice e
nome cliente). Vale per **ogni fornitore** che dà la provvigione in testata, non solo per Packara.

## Correzione (regola generale, backend V12, nessuna migrazione)

1. **Lettura** (`app/backend/src/lettura.ts`, schema + prompt): il tipo bollettino chiede anche la testata —
   `percentuale_provvigione`, `totale_imponibile`, `rettifiche` (descrizione, importo con segno, % propria) e
   `totale_provvigione` — più il **codice e il nome del cliente su ogni riga** (aiutano l'abbinamento m2/rv1).
   Nel prompt è scritta in chiaro la **regola anti-invenzione**: ogni campo solo se scritto nel documento,
   vietato calcolare, dedurre, completare o copiare da un'altra riga.
2. **Import** (`app/backend/src/bollettino.ts` `importaRigheDalPdf`): una riga **senza provvigione** ma con
   la percentuale in testata prende `imponibile × percentuale` (arrotondato al centesimo, sul server); ogni
   **rettifica diventa una riga a sé** con il suo riconosciuto (`−39 × 16 % = −6,24`). La somma si riporta
   **esattamente** al totale dichiarato: l'eventuale differenza di centesimi va sulla **riga più grande** ed è
   scritta nel registro (`calcolo.arrotonda`).
3. **Controlli incrociati** (`app/backend/src/proposta.ts` `controlliFissi`): somma imponibili righe = totale
   imponibile; somma provvigioni per riga = totale; (imponibile + rettifiche) × % = totale. Se uno non torna
   il documento resta **«da controllare»** con i due numeri (dichiarato vs calcolato).
4. **Provenienza** (`campoFidato`, proposta.ts): un campo letto **senza citazione** (posizione) o con
   confidenza sotto la soglia bassa è **inventato** → non entra nei calcoli e diventa un punto da controllare.
   Le letture vecchie (senza la voce in `documenti_campi`) restano fidate come prima.
5. **Anno/mese**: se l'anno non è letto (o è inventato) si usa quello del bollettino abbinato (già nella
   testata) e si segnala.
6. **Testata del documento** (`VistaDocumento.tsx` + `documenti.ts`): mostra percentuale, totale imponibile,
   rettifiche (sola lettura) e totale provvigione, modificabili come gli altri campi di testata.

**Scelta sul tipo della rettifica** (da sapere): la rettifica entra con `tipo_riga: 'provvigione'` e importo
negativo, quindi nella cerniera compare come riga **«sconosciuta»** da **accettare** (il fornitore la dichiara,
noi non abbiamo un documento da confrontare). Non ho aggiunto un `tipo_riga` nuovo («rettifica») perché c'è il
CHECK `tipo_riga IN ('provvigione','storno','riaccredito')` e il pacchetto vieta migrazioni salvo indispensabili:
`storno` avrebbe la semantica sbagliata (incasso), quindi ho scelto `provvigione` e lo segnalo qui.

## Prove (esiti)

Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = `DATABASE_URL` di `app/backend/.env` con `decobrands_db` →
`decobrands_test_m1`):

- `test/bollettino.spec.ts` — **36/36** (3 nuovi nella describe «provvigione solo in testata (D-264)»:
  Packara-like 6 righe senza provvigione + 16 % + rettifica −39 + totale 546,72 → 7 righe e somma 546,72 con la
  riga più grande a 137,43; formato per riga invariato; provvigione per riga senza citazione non usata → vale la
  testata).
- `test/proposta.spec.ts` — **86/86** (4 nuovi nella describe «controlli incrociati del bollettino (D-264)»:
  testata coerente senza controlli, totale diverso → da controllare, anno mancante → segnalato, campo senza
  citazione → inventato).
- Suite completa — **85 suite, 1144 test passati, 8 skipped, 0 KO**. `tsc --noEmit` pulito su backend
  (`tsconfig.build.json`) e frontend. Browser e2e **non eseguito** (richiede `prepara.sh`/`avvia-fe.sh`/
  `giro.sh`, vietati dal pacchetto).

## Controlli fatti (skill caricate davvero)

- `owasp-security`: nessuna nuova rotta né superficie di attacco; i valori letti dal lettore (LLM, non fidati)
  passano da `importoLetto` (difensivo) e la regola anti-invenzione li tiene fuori dai calcoli senza citazione
  o con confidenza bassa (LLM05: output del modello trattato come non fidato). Nessun SQL nuovo (solo Prisma
  parametrizzato). Nessun rilievo.
- `code-review`: arrotondamento su numeri (`round2`) separato dal `r2` (Decimal); nessun problema di edge case
  (totale dichiarato lontano dalla somma → nessun aggiustamento, resta il punto da controllare). Nessun rilievo.
- `ponytail-review`: riuso di `importoLetto`/`campoFidato`/`soglieLettura`, nessuna dipendenza nuova, nessuna
  migrazione; la scelta `provvigione` per la rettifica evita un nuovo `tipo_riga`. Nessun rilievo.
- `postgresql-code-review`, `nestjs-best-practices`, `vercel-react-best-practices`: non applicabili in modo
  specifico (nessuna migrazione né SQL grezzo; il codice segue i pattern esistenti).

## Documentazione

- `specifica-crm-provvigioni.md`: nota *Perché (D-264)* in §7.7 + riga **D-264** in §19. **Versione in testa
  non alzata** (come da istruzione).
- `app/frontend/lib/guida.ts`: voce «da sapere» del bollettino (provvigione solo in testata).
- `piano-lavoro-crm.md`: attività **F7-A45**, 8 h **da approvare**.
- Rigenerato `prototipo-crm/specifica.html` e `preventivo.html` con `genera-pagine-doc.py`.

## Correzioni 1 (p2-correzioni-1)

I soldi dell'import del bollettino erano calcolati in `number` con `round2 = Math.round(n*100)/100`, che sui
casi «,xx5» arrotonda male (1.005 → 1.00) a causa dei float. Ora, per tutti i bollettini (regola generale, DOGMA
§4 0c), ogni importo in euro dell'import si calcola in `Prisma.Decimal` con il `r2` del motore (mezzo verso l'alto,
come prima), dalla lettura fino al `createMany` e al registro; `round2` è rimosso da `app/backend/src/bollettino.ts`.
I controlli incrociati di D-264 in `app/backend/src/proposta.ts` (`controlliFissi`) confrontano al centesimo in
`Decimal` con tolleranza esplicita (0,01 / 0,02). Nessuna migrazione, nessun cambio di comportamento sui casi non
di confine.

Prove su `decobrands_test_m1`: `test/bollettino.spec.ts` + `test/proposta.spec.ts` — **124/124** (2 nuovi: «,xx5»
26,75 × 10 % → 2,68; confronto al centesimo con tolleranza). Suite completa: **85 suite, 1146 test passati, 8
skipped, 0 KO**. `tsc --noEmit` pulito su `tsconfig.build.json`.

## Cosa deve fare Ugo (dopo il rilascio)

1. **Nessuna migrazione** da applicare.
2. **Rileggere il documento Packara** 10/2026 (da Documenti, «Rileggi»): ora la lettura chiede la testata
   (16 %, rettifiche, totale 546,72) e le righe senza provvigione prendono `imponibile × 16 %`. Poi «Importa le
   righe»: 6 righe + 1 rettifica, somma 546,72.
3. La **rettifica** compare come riga «sconosciuta» (−6,24 €): va **accettata** prima di verificare (scelta
   documentata sopra, non c'è un tipo di riga dedicato senza migrazione).
4. Se il totale dichiarato non torna coi calcoli, il documento resta «da controllare» con il punto
   dichiarato-vs-calcolato: non si importa in silenzio.
