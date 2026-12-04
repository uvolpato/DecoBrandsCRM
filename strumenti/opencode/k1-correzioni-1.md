# k1 — correzioni 1: la causa vera è il pagamento parziale usato come base (dati di produzione)

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/k1-calcolo-provvigione-incoerente.md` e `strumenti/opencode/resoconto-k1-calcolo-provvigione.md`.
DOGMA (CLAUDE.md §4 0c).

## La prima versione di k1 è SBAGLIATA: va tolta
In `app/backend/src/pratiche.ts` (`dettaglioPratica`, ~riga 684) k1 ha reso le percentuali «effettive» (importo ÷ base)
sempre: così il riquadro mostrerebbe 8,15% accanto a 61,15 € — **nasconde l'errore**, non lo corregge. Ripristina il
comportamento precedente (effettive solo in modalità riga, D-199) e rivedi la prova di proprietà sul seed e la riga
D-265 di conseguenza.

## Dati di produzione della pratica OF/2022/001 (id 7)
- testata: `importo` 750,51, `importo_merce` 764,37, `variazione` −13,86, stato fatturato, linea rappresentanza;
- documento 17 **ordine** 23083, 26/05/2022, 764,37;
- documento 18 **fattura** 26800714, 19/06/2026, 750,51, **non congelata**; `calcolo` salvato **giusto**: base 750,51,
  pct_agente 16, pct_subagente 8, provvigione_agente 120,08, provvigione_subagente 60,04;
- documento 35 **pagamento** del 18/06/2026 di **382,18** (senza numero), `stato_incasso` da_incassare;
- riga di bollettino 1 (bollettino 2, Packara 10/2026) sulla fattura 18: imponibile 750,51, riconosciuto 0,00, senza
  decisione (import vecchio, prima di D-264).
Riquadro mostrato: base 750,51; «Da PACKARA a Decobrands: 16%» **61,15**; subagente 8% 60,04; margine 1,11.

**Causa quasi certa: 61,15 = 382,18 × 16%.** La quota Decobrands (via `provvigioneDocumento(...).agente`) usa come
base il **pagamento** («sconto anticipato», `baseProvvigione` in `motore/motore.ts`, D-60/D-183: con una sola fattura il
pagamento positivo più recente diventa la base), mentre il subagente (`quotaSub`) e la riga «Base provvigione» usano
750,51. Verifica nel codice esattamente quale strada produce 61,15 (file:riga) e se 382,18 entra davvero da lì.

## Regola generale da applicare (D-265)
1. Un pagamento diventa base «sconto anticipato» **solo se è plausibilmente il saldo scontato** della fattura: importo
   fra fattura × (1 − sconto massimo) e fattura (soglia: usa un'impostazione esistente se c'è, altrimenti costante
   documentata, es. 10%); un **acconto/parziale** (come 382,18 su 750,51) **non** è mai base. Con più pagamenti vale la
   loro somma.
2. **Una sola base** per Decobrands, subagente e riga «Base provvigione»: stesso calcolo, alla fonte (motore), non
   nelle viste. Controlla anche Analisi, liquidazioni, Oggi, bollettino («Noi calcoliamo»), esportazioni, calcolo
   salvato/congelato (D-183).
3. Un pagamento parziale non porta lo `stato_incasso` a pagata (verifica che oggi non lo faccia).

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): pratica come il caso (ordine 764,37, fattura 750,51, acconto 382,18, 16/8,
maturato) → riquadro 750,51 / 120,08 / 60,04 / 60,04 e calcolo salvato uguale; pagamento scontato 735,50 su 750,51 →
base 735,50 per **entrambe** le quote; due pagamenti 382,18 + 368,33 → somma = fattura → base 750,51; pagamento a 0
(D-60) → nessun effetto. Proprietà sul seed: base × % = importo con le percentuali **nominali** (non effettive) fuori
dalla modalità riga. Suite completa: 0 KO. Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` puliti
(sistema anche i 2 errori di tipo in `test/bollettino.spec.ts` righe ~396 e ~442, `null` su campo Json → `Prisma.JsonNull`).

## Documentazione
Riscrivi la riga **D-265** in §19 (pagamento come base solo se saldo scontato entro la soglia; una sola base per le due
quote; perché: acconto di 382,18 usato come base, 61,15 invece di 120,08, caso OF/2022/001; chi: Ugo) e il *Perché* in
§7.3; piano F7-A46 ore reali **da approvare**; resoconto k1 sezione «Correzioni 1». `genera-pagine-doc.py`.

## Regole
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente commit/push; niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in
  background alla fine (la suite completa in primo piano). Niente migrazioni.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
