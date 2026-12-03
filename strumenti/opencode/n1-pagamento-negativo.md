# Pacchetto n1 — Pagamento del cliente con importo negativo non abbinabile (caso di produzione)

Modello: `deepseek/deepseek-v4-pro` (incassi, abbinamenti, provvigioni, dati veri). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Caso di Ugo (03/12, produzione)
In **Documenti** c'è un **Pagamento del 03.12.2026 di −1.061,87 €** (pagamento del cliente con importo **negativo**).
Il CRM **non lo fa abbinare** alla pratica/fattura, e Ugo ha dovuto scartarlo con nota «DOCUMENTO NEGATIVO E NON LO FA
ASSOCIARE». Il documento ora è fra gli **Scartati** in `decobrands_db`.

## Cosa fare
1. **Diagnosi in sola lettura** su `decobrands_db` (solo `SELECT`; URL = riga `DATABASE_URL` di `app/backend/.env`
   presa con grep): trova il documento (tipo pagamento, importo −1061.87, data 2026-12-03, ora scartato) e leggi cosa
   dice la lettura (cliente, fattura/e citate, fornitore). Poi trova **dove** il segno blocca l'abbinamento: frontend
   (validazione, ricerca delle fatture candidate, finestra di abbinamento), backend (controlli, `CHECK` del database,
   motore incassi, D-60 «importo 0 ammesso, solo segno»). Scrivi nel resoconto la causa esatta, con file e riga.
2. **Correzione**: un pagamento negativo è un **pagamento stornato/insoluto o una rettifica** dell'incasso e va
   abbinato come gli altri. Regole (D-11):
   - provvigione **sul maturato**: il negativo riduce il riconosciuto nel mese del pagamento negativo;
   - provvigione **sul fatturato**: lo storno va nella liquidazione successiva come voce negativa;
   - il saldo incassato della fattura scende di conseguenza (mai sotto 0 in silenzio: se il negativo supera
     l'incassato, avviso chiaro, non blocco muto).
   Se nel codice c'è già una gestione degli storni di incasso, **riusala**: non inventarne una seconda. Se la regola
   esistente dice altro rispetto a quanto sopra, fermati e scrivilo nel resoconto invece di cambiarla.
   Tutto sul backend (V12), una transazione con `SELECT … FOR UPDATE` sulla riga abbinata (V13).
3. **Messaggio**: se un caso resta non abbinabile per un motivo vero, l'interfaccia deve dire **perché**, mai un
   blocco senza spiegazione.
4. **Non toccare il documento in produzione**: niente scritture su `decobrands_db`. Nel resoconto scrivi i passi che
   Ugo farà dopo il rilascio (Scartati → Recupera → abbina) e se serve un comando di servizio.

## Prove
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = la riga `DATABASE_URL` con `decobrands_db` → `decobrands_test_m1`):
  pagamento negativo abbinato a fattura (maturato e fatturato), effetto su incassato/provvigione/liquidazione,
  negativo maggiore dell'incassato → avviso, pagamento positivo e importo 0 invariati. Poi le suite esistenti di
  incassi, documenti e abbinamenti: 0 KO.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_n1 <prova>`, una prova per db ricostruito): prova nuova
  `app_pagamento_negativo.py` (carica/crea pagamento negativo → abbina → stato e importi giusti), più la prova
  esistente dei documenti. 0 KO. Schermate a 1440 e 768 in `strumenti/collaudo/e2e/uscita/e2e/app_pagamento_negativo/`.

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezione incassi/abbinamento pagamenti + riga **D-257** in §19 (03/12/2026; pagamento
del cliente negativo abbinabile come storno dell'incasso; perché: caso vero in produzione bloccato senza spiegazione;
chi: Ugo) + versione in testa alzata. `app/frontend/lib/guida.ts` se cambia un testo. `piano-lavoro-crm.md`: attività
F7-A38 con le ore reali **da approvare**. Poi
`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Resoconto
`strumenti/opencode/resoconto-n1-pagamento-negativo.md`: causa (file:riga), correzione, prove con esiti, passi per Ugo,
dubbi aperti.

## Regole
- `decobrands_db` **solo SELECT** per la diagnosi; mai porte 8001/8002, mai 192.168.239.49, niente commit/push,
  niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Migrazione solo se un `CHECK` del database blocca il negativo: in quel caso scrivila ma **non** applicarla a
  `decobrands_db` (la applico io). Rimandi `// D-257 §19` nei punti non ovvi. Codice minimo.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale
  davvero e applica i rilievi veri.
