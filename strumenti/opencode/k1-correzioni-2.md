# k1 — correzioni 2: niente soglia del 10%, lo sconto si ricava dall'incassato vero o si mette a mano

Modello: `deepseek/deepseek-v4-pro` (base della provvigione, soldi). **Esegui tu il lavoro**: non sei l'orchestratore,
non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/resoconto-k1-calcolo-provvigione.md` (anche «Correzioni 1», commit e2f22ac). DOGMA CLAUDE.md §4 0c.

## Decisione di Ugo (04/12)
1. Base unica per Decobrands e subagente: **confermata**.
2. La soglia fissa del 10% (`SOGLIA_SCONTO_ANTICIPATO`) **no**: «è più saggio verificare l'importo dell'incassato se
   c'è; altrimenti niente sconto, o sconto a mano».

## Regola nuova (sostituisce la soglia in D-265)
- **Incassato verificato** → base = quanto il cliente ha pagato: vale solo quando l'incasso della fattura è **chiuso
  come pagato** (`stato_incasso` pagata: da bollettino verificato sul maturato D-259, o segnato a mano «pagata» con la
  rotta esistente `PUT /api/documenti/:id/incasso`) **e** ci sono pagamenti registrati: base = somma dei pagamenti
  positivi (se minore della fattura; mai sopra la fattura). Lo sconto = fattura − incassato.
- **Incasso non chiuso** (acconti, nessun pagamento, da incassare) → base = fattura, **nessuno sconto**.
- **Sconto a mano**: l'utente con il permesso di modifica può indicare sulla fattura lo «sconto per pagamento
  anticipato» (importo o base, con **motivo** obbligatorio); il server lo salva, lo registra (D-31), ricalcola (V12,
  V13 una transazione, `FOR UPDATE` sul documento) e vale sopra la regola automatica. Riusa quello che c'è già
  (cerca `provvigioni_correzioni` / correzioni a mano della provvigione / D-254 registro imprevisti) prima di aggiungere
  qualcosa; se serve una colonna nuova, scrivi la migrazione ma **non** applicarla a `decobrands_db`.
- Documenti congelati (D-183): non cambiano.
- Togli `SOGLIA_SCONTO_ANTICIPATO` e i test che la codificano.

## Interfaccia
Nel riquadro Provvigione della pratica: se la base è scontata, una riga «Sconto per pagamento anticipato −X €
(incassato verificato | a mano: motivo)». Azione «Sconto a mano» sulla fattura con i componenti esistenti (finestra con
importo e motivo), solo con il permesso. Guida aggiornata.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): caso OF/2022/001 (acconto 382,18, incasso non chiuso) → base 750,51,
120,08/60,04/60,04; pagamento 735,50 e incasso chiuso pagato → base 735,50 per entrambe le quote; pagamento 735,50 ma
incasso non chiuso → base 750,51; sconto a mano con motivo → base ridotta, evento di registro, permesso (403 senza),
motivo mancante (400); documento congelato invariato. Suite completa 0 KO. Uscita letta con
`2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` puliti.

## Documentazione
Riscrivi **D-265** in §19 e il *Perché* in §7.3 con la regola nuova (e il perché di Ugo); guida; piano F7-A46 ore
aggiornate **da approvare**; resoconto k1 sezione «Correzioni 2». `genera-pagine-doc.py`.

## Regole
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente commit/push; niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; suite in primo piano,
  nessun lavoro in background alla fine.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero.
