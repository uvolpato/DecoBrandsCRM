# Pacchetto k1 — Riepilogo provvigione della pratica: numeri incoerenti (caso di produzione)

Modello: `deepseek/deepseek-v4-pro` (calcolo delle provvigioni, soldi). **Esegui tu il lavoro**: non sei l'orchestratore,
non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.
DOGMA (CLAUDE.md §4 0c): il caso è un esempio, si corregge la regola generale.

## Caso (04/12, produzione, codice a3ece75)
Pratica **OF/2022/001**, stato **Fatturata**, ordine mandante 23083 del 26/05/2022 **764,37 €**, cliente L'ARCOBALENO DI
DEL NISTA CECILIA, mandante **PACKARA B.V.** (sul maturato, 16% a Decobrands, 8% al subagente), subagente GRANATA
RICCARDO, conferma «Non arrivata», scheda «Righe a confronto» con 1 variazione. Riquadro **Provvigione** («sul netto
fatturato»):

| Voce | Mostrato | Atteso |
|---|---|---|
| Base provvigione | 750,51 € | 750,51 € (fattura; è anche la riga del bollettino Packara 10/2026) |
| Sconto medio → scaglione | 0% → 0%, in vigore dal 01/01/2020 | ok |
| Da PACKARA a Decobrands: 16% | **61,15 €** | **120,08 €** (750,51 × 16%) |
| di cui al subagente GRANATA RICCARDO: 8% | 60,04 € | 60,04 € (750,51 × 8%) |
| Margine Decobrands: 8% | **1,11 €** | **60,04 €** |

Indizio: **61,15 = 764,37 × 8%** — la quota Decobrands sembra calcolata sull'**importo dell'ordine** (non sulla base) e
con la **percentuale del subagente** (8%, non 16%), mentre l'etichetta dice 16% e la base dice 750,51. Il margine è
la differenza dei due numeri sbagliati.

## Cosa fare
1. **Trova la causa** (file:riga): da dove viene la cifra «Da mandante a Decobrands» del riquadro (backend: motore
   `motore.ts` — `baseProvvigione`, `basePratica`, quota Decobrands, D-183 «provvigione prevista senza fatture = importo
   ordine», «quota Decobrands prevista come quella del subagente» (commit 17ebbb1), D-259 maturato, D-264 bollettino
   in testata; rotta della pratica; frontend del riquadro). Verifica le ipotesi: base dell'ordine usata al posto della
   fattura quando c'è una fattura; percentuale del subagente usata per Decobrands; valore congelato (D-183) da un
   calcolo vecchio; riconosciuto dal bollettino mescolato col previsto.
2. **Regola** (deve valere sempre, per ogni pratica): nello stesso riquadro **base, percentuale e importo sono
   coerenti** (importo = base × % arrotondato, Decimal), per Decobrands e per il subagente; margine = Decobrands −
   subagente. Se il dato vero è un altro (es. riconosciuto dal bollettino, congelato), il riquadro mostra **quella**
   base e **quella** percentuale, non un'etichetta diversa dal numero. Fatturata → base = fattura netta (D-183),
   mai l'ordine.
3. **Ripercussioni**: controlla che lo stesso errore non tocchi Analisi, liquidazioni, Oggi (trimestre), bollettino
   («Noi calcoliamo»), esportazioni. Correggi alla fonte (un solo calcolo), non nelle viste.
4. Se trovi valori **già congelati sbagliati** in pratiche chiuse, non toccarli: scrivi nel resoconto come
   riconoscerli (query `SELECT` da dare a Ugo) e cosa fare.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): pratica ricostruita come il caso (ordine 764,37, fattura 750,51, 16/8,
maturato, senza conferma, con e senza bollettino verificato) → 120,08 / 60,04 / 60,04; la stessa con il fatturato;
senza fattura (prevista D-183) → base = ordine e percentuali giuste; coerenza base×% = importo per tutte le pratiche del
seed (prova di proprietà su tutto il seed). Suite completa: 0 KO. Uscita letta con
`2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` puliti.

## Documentazione
Spec (§ della pratica, riepilogo provvigione) + riga **D-265** in §19 se cambia una regola (altrimenti solo *Perché* sul
punto corretto). Piano F7-A46 ore **da approvare**. `genera-pagine-doc.py`. Non alzare la versione in testa.

## Resoconto
`strumenti/opencode/resoconto-k1-calcolo-provvigione.md`: causa, correzione, altre viste toccate, query per i valori
congelati, prove.

## Regole
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente commit/push; niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in
  background alla fine. Niente migrazioni salvo indispensabili (scritte, non applicate).
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
