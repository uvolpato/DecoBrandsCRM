# n1 — correzioni 1: il pagamento NON è negativo, è la lettura che dà il segno meno

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/n1-pagamento-negativo.md` e `strumenti/opencode/resoconto-n1-pagamento-negativo.md`.

## Chiarimento di Ugo (03/12)
«Il pagamento è stato fatto dal cliente, ma il programma legge un numero **negativo** (come ieri, sotto lo zero) e non
lo riconosce.» Quindi **non esistono pagamenti negativi**: il segno meno viene da come il documento (estratto conto,
contabile, distinta) presenta l'importo. Il pagamento del cliente è sempre un incasso positivo.

## Regola generale (DOGMA CLAUDE.md §4 punto 0c: niente correzioni per il singolo caso)
**L'importo letto si prende in valore assoluto; il segno lo decide il server dal tipo di documento** (nota di credito
negativa come già oggi, tutti gli altri ≥ 0). Vale per ogni tipo, ogni fornitore, ogni cliente, in ogni punto dove un
importo letto entra nel CRM: lettura/controlli del documento (`controlli`, `documenti_campi`), proposta e finestra di
abbinamento, registrazione nella pratica. Formati da coprire: `-1.061,87`, `1.061,87-`, `(1.061,87)`, `−1.061,87`
(meno tipografico), `€ -1.061,87`. Riusa il punto unico di normalizzazione degli importi letti se c'è (cercalo), non
spargere `abs()` qua e là.

## Cosa fare
1. **Togli** la parte di n1 che ammette il negativo: migrazione `prisma/migrations/20261203090000_pagamento_negativo/`
   (cancellala, non è mai stata applicata), `Min(-…)` del DTO `Importo()` in `src/documenti.ts` (torna `Min(0)`), il
   ramo «negativo solo per pagamento» in `importoValido`. Tieni il controllo esplicito «fattura non negativa» solo se
   serve davvero. Il cambio a `baseProvvigione` in `motore.ts` (`gt(0)` al posto di `isZero`) tienilo solo se ha senso
   senza negativi; altrimenti ripristina.
2. **Normalizza** il segno dell'importo letto come sopra, sul backend (V12). Se il valore arriva dal browser nella
   finestra di abbinamento precompilata dalla lettura, il server lo ricontrolla comunque.
3. Un importo letto negativo su un tipo che non è nota di credito **non blocca più nulla in silenzio**.
4. Riscrivi **D-257** in §19 della spec (stessa riga, contenuto nuovo: importo letto in valore assoluto, segno per tipo
   dal server; perché: Ugo, il cliente ha pagato, la lettura mostra il meno) e la sua riga *Perché*; aggiorna piano
   F7-A38 e guida se toccati; `genera-pagine-doc.py`. Non alzare la versione in testa.

## Prove
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
  `decobrands_db` → `decobrands_test_m1`): `test/pagamento-negativo.spec.ts` riscritto sulla regola nuova (tutti i
  formati sopra → importo positivo abbinato; nota di credito resta negativa; fattura letta negativa → positiva), più
  `vincoli.spec.ts` riportato al vincolo originale, più le suite di documenti, abbinamenti, motore: 0 KO.
- Browser: `strumenti/prove/app_pagamento_negativo.py` adattata (pagamento letto `-1.061,87` → abbinato a 1.061,87 €)
  con `giro.sh decobrands_test_e2e_n1 app_pagamento_negativo`, 0 KO, schermate 1440 e 768. Uscita di jest letta con
  `2>&1 | grep -E "✕|●|Tests:" | head`, mai in file fuori dal progetto.

## Resoconto
Aggiorna `strumenti/opencode/resoconto-n1-pagamento-negativo.md` con una sezione «Correzioni 1»: punto unico di
normalizzazione (file:riga), cosa è stato tolto, prove con esiti.

## Regole
- `decobrands_db` mai (né lettura né scrittura); mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente
  lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine.
- È in corso il lavoro su bollettini (b1, finito) e agenzie (a1, finito): non toccare `bollettino.ts`, `clienti.ts`.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
