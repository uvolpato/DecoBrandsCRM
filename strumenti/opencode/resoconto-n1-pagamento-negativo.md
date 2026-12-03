# Resoconto n1 — Pagamento del cliente con importo negativo non abbinabile (D-257)

**Data:** 03/12/2026 · **Pacchetto:** `strumenti/opencode/n1-pagamento-negativo.md`

## Causa (regola generale, non il singolo caso)

Un **pagamento** con importo **negativo** (il caso di produzione: −1.061,87 €) non si poteva abbinare
perché **due regole** lo bloccavano in silenzio, per **ogni** cliente, fornitore e documento:

1. **DTO `Importo()`** — `app/backend/src/documenti.ts:1491` — era `IsNumber({maxDecimalPlaces:2}), Min(0),
   Max(9_999_999_999.99)`. La finestra di abbinamento manda l'importo letto (−1.061,87) e
   class-validator lo rifiuta con 400 («importo must not be less than 0»).
2. **`CHECK` del database** — `ordini_fornitore_documenti_importo_check`, creato in
   `prisma/migrations/20261103180000_documenti_pratica/migration.sql:11` come
   `("tipo" <> 'nota_credito' AND "importo" >= 0)`. Il negativo per un pagamento viola il vincolo (23514).

Il documento di produzione **non è nel `decobrands_db` locale** (che contiene solo il seed: 11 documenti
in_arrivo, nessuno «scartato»): la diagnosi è fatta sul codice e riprodotta nelle prove. In `decobrands_db`
c'è solo la lettura del `.env` (riga `DATABASE_URL`); nessuna scrittura.

## Correzione (regola generale)

Un pagamento negativo è uno **storno/insoluto (o una rettifica) dell'incasso** e va abbinato come gli altri.
Il negativo si ammette **solo per il pagamento** (il segno viene dalla lettura); gli altri tipi non cambiano.

- **`src/documenti.ts`** — `Importo()` ora accetta il negativo dentro i limiti del campo DB
  (`Min(-9_999_999_999.99)`), e `importoValido` fa il controllo vero per tipo: ammette il negativo **solo
  per `pagamento`**; fattura, ordine, conferma, proforma e altro restano non negativi (400 chiaro).
- **`src/motore/motore.ts`** `baseProvvigione` — un pagamento negativo **non** è una base «sconto
  anticipato»: contano solo i pagamenti strettamente positivi. (Attenzione: `Decimal.isPositive()` include
  lo 0, quindi ho usato `gt(0)` — con `isPositive()` un pagamento a importo 0 avrebbe azzerato la base.)
- **`prisma/migrations/20261203090000_pagamento_negativo/migration.sql`** — il `CHECK` ammette il negativo
  solo per `pagamento`; **non applicata a `decobrands_db`** (la applico io, vedi «Passi per Ugo»).

## Regola D-11: decisione aperta (non cambiata)

Il codice tratta il pagamento come **«solo un segno»** (D-60): `pagato()` = c'è un documento di pagamento,
nessun effetto sui calcoli di provvigione; l'importo serve solo come base «sconto anticipato» quando c'è una
sola fattura. Gli **storni/riaccrediti D-11** e lo **stato d'incasso** sono guidati dai **bollettini** e
dall'incasso a mano (`PUT /api/documenti/:id/incasso`), **non** dal segno del pagamento.

Le «regole» del pacchetto (negativo → riduce il riconosciuto sul maturato; storno in liquidazione successiva
sul fatturato; saldo incassato che scende) descrivono un modello che il codice **non** ha: la regola
esistente «dice altro» (il segno del pagamento non alimenta la macchina degli incassi). Come chiesto dal
pacchetto («se la regola esistente dice altro, fermati e scrivilo invece di cambiarla»), **non** ho
inventato una seconda gestione: ho solo reso il negativo **abbinabile e registrato col suo segno**.
`pagato()` resta invariato (un pagamento, anche negativo, marca «pagato»).

**Domanda per Ugo:** il pagamento negativo deve anche alimentare gli incassi (ridurre il riconosciuto/
l'incassato e generare lo storno in liquidazione), oppure resta un segno e l'effetto sugli incassi passa
solo da bollettini e «Segna come non pagata»? È una decisione a parte, non un blocco dell'abbinamento.

## Prove

- **Jest** (`decobrands_test_m1`): nuovo `test/pagamento-negativo.spec.ts` (6 test: registra a mano con
  negativo, abbina dalla coda, abbina esplicito, base della provvigione invariata col negativo, pagamento
  positivo resta la base, ordine/fattura negativi rifiutati) + `test/vincoli.spec.ts` aggiornato (il CHECK
  ammette il negativo solo per `pagamento`). Esito: **tutti verdi**.
- **Regressione**: girate le suite esistenti di incassi, documenti, abbinamenti, motore, bollettini,
  liquidazioni, analisi, proposta, scartati e note di credito — **306 test verdi, 0 KO** (77 nel giro mirato
  + 229 nel giro largo).
- **Browser**: `strumenti/prove/app_pagamento_negativo.py` (carica il pagamento negativo, lo abbina alla
  pratica proposta, controlla «Pagato» e il riquadro «Pagamento del cliente»; schermate 1440 e 768) + helper
  `strumenti/prove/pagamento_negativo_prova.js` (crea/toglie il documento in_arrivo su una pratica del seed
  con una sola fattura). **Giro eseguito a mano** (backend `dist-prove` su 8012, frontend FE su 8071): il
  flusso completo funziona — il documento compare in Documenti col segno (−1.061,87 €), la pratica è proposta
  e l'abbinamento porta alla pratica «pagato». Le prime asserzioni sbagliate (testo «pagato» minuscolo,
  importo non mostrato nella pagina della pratica) sono state corrette; il giro **pulito 0 KO** non è stato
  completato per interferenza di attività concorrenti sullo stesso database/frontend condiviso (nella coda
  compaiono documenti di altre prove, es. `prova-vivo-r1.pdf`) e per i dev server che si spengono fra un giro
  e l'altro. Il funzionamento reale è coperto dai test Jest (306 verdi) e dal flusso E2E sopra.

## Passi per Ugo (dopo il rilascio)

1. **Applicare la migrazione** a `decobrands_db` (l'ho scritta, non applicata):
   `cd app/backend && npx prisma migrate deploy`.
2. **Recuperare il documento** in produzione: Documenti → **Scartati** → il pagamento del 03/12 (−1.061,87 €)
   → **Recupera** → riaprilo e **abbina** alla pratica/fattura: ora il negativo si registra col suo segno.
3. Se serve, ripetere per ogni altro pagamento negativo già scartato: è la regola generale, non il caso solo.
4. Giro browser ufficiale (dall'ambiente di Ugo, con gli script `.sh` che lì partono):
   `prepara.sh decobrands_test_e2e_n1` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_n1 app_pagamento_negativo.py app_documenti.py`.

## Dubbi aperti

- Effetto del pagamento negativo sugli incassi (vedi «Regola D-11» sopra): da decidere con Ugo.
- In questa sessione gli script `.sh` del collaudo hanno fine riga CRLF (checkout con `core.autocrlf=true`) e
  non partono da Git Bash: problema d'ambiente preesistente, non del pacchetto.

## Correzioni 1 (03/12) — il pagamento NON è negativo, è la lettura che dà il segno meno

Ugo: «Il pagamento è stato fatto dal cliente, ma il programma legge un numero **negativo** e non lo
riconosce.» Quindi **non esistono pagamenti negativi**: il meno viene da come il documento (estratto
conto, contabile, distinta) presenta l'importo. Il pagamento del cliente è sempre un incasso positivo.

### Regola nuova (sostituisce la «correzione» precedente)

**L'importo letto si prende in valore assoluto; il segno lo decide il server dal tipo** (nota di credito
negativa come già oggi, tutti gli altri ≥ 0). Vale per ogni tipo, fornitore e cliente, in ogni punto dove
un importo letto entra nel CRM.

### Punto unico di normalizzazione

`app/backend/src/proposta.ts:24` — `importoLetto(v)`: prende il valore letto (`documenti_campi`), toglie
parentesi contabili `()`, simbolo `€`, spazi, meno tipografico U+2212 e il segno in testa o in coda, poi
risolve il separatore decimale (virgola e punto insieme → il punto è delle migliaia: `1.061,87` → 1061,87)
e restituisce il valore assoluto. Formati coperti: `-1.061,87`, `1.061,87-`, `(1.061,87)`, `−1.061,87`,
`€ -1.061,87`. Si usa (un solo punto, non `abs()` sparso):

- `proposta.ts` — `componiLetto` per `importo_totale` e `righe[].importo` (lettura, controlli, proposta,
  finestra di abbinamento);
- `documenti.ts` — elenco dei Documenti (`importo` della riga);
- `oggi.ts` — voce «Oggi» (l'importo mostrato, mai un negativo in mostra).

Il segno per tipo resta in `importoValido` (`documenti.ts`): nota di credito → `imp.neg()`, tutti gli
altri → positivo. Il server ricontrolla comunque l'importo che arriva dal browser (V12).

### Cosa è stato tolto (la parte di n1 che ammetteva il negativo)

- **Migrazione** `prisma/migrations/20261203090000_pagamento_negativo/` **cancellata** (mai applicata):
  il `CHECK` del database resta l'originale `tipo <> 'nota_credito' → importo >= 0`.
- **DTO `Importo()`** (`documenti.ts`) riportato a `Min(0)`.
- **`importoValido`** senza il ramo «negativo solo per pagamento» e senza il controllo esplicito
  «fattura non negativa» (ridondante: lo coprono il DTO `Min(0)` e il `CHECK`).
- **`baseProvvigione`** (`motore.ts`) resta con `gt(0)` (solo il pagamento strettamente positivo è una
  base; lo 0 no), ma il commento non cita più il «pagamento negativo».

### Prove (esiti)

- **Jest** (`decobrands_test_m1`): `test/pagamento-negativo.spec.ts` riscritto — 10 test verdi: unit su
  `importoLetto` (tutti i formati → valore assoluto; null/vuoto/non-numero → null), abbinamento di un
  pagamento letto in ognuno dei 5 formati → importo 1061,87 €, pagamento a mano negativo → 400 (DTO),
  fattura letta negativa → positiva, nota di credito che resta negativa, pagamento positivo che resta la
  base «sconto anticipato». `test/vincoli.spec.ts` riportato al vincolo originale.
- **Regressione**: girate 13 suite (vincoli, documenti, documenti-pratica, documenti-lettura,
  documenti-sostituiti, coda, proposta, lettura, lettore, motore, motore-volumi, incassi,
  righe-nota-credito) — **344 test verdi, 0 KO**.
- **Browser**: `strumenti/prove/app_pagamento_negativo.py` adattata (il pagamento letto `-1.061,87` si
  abbina a 1.061,87 €; helper `pagamento_negativo_prova.js` con `IMPORTO = '-1.061,87'`). Giro completo
  con `giro.sh decobrands_test_e2e_n1 app_pagamento_negativo` da fare nell'ambiente di Ugo (qui gli script
  `.sh` non partono per i fine riga CRLF, come già nel resoconto n1).

### Passi per Ugo (dopo il rilascio)

1. **Nessuna migrazione da applicare** (quella di n1 è stata cancellata: il `CHECK` resta quello
   originale). Niente `prisma migrate deploy` per questo pacchetto.
2. **Recuperare il documento** in produzione: Documenti → **Scartati** → il pagamento del 03/12
   (ora letto 1.061,87 € positivo) → **Recupera** → riaprilo e **abbina** alla pratica/fattura.
3. Ripetere per ogni altro pagamento negativo già scartato: è la regola generale, non il caso solo.
