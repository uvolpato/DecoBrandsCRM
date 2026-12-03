# p2 — correzioni 1: i soldi dell'import del bollettino in Decimal, non in float

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/resoconto-p2-provvigione-testata.md`.

## Problema
`app/backend/src/bollettino.ts` `importaRigheDalPdf` (commit f303ef5, D-264) calcola provvigioni, rettifiche, somma e
differenza col totale dichiarato con `number` e `round2 = Math.round(n*100)/100`. Con i float l'arrotondamento al
centesimo sbaglia sui casi «,xx5» (es. 1.005 → 1.00). Il resto del motore usa `Prisma.Decimal` e `r2` (`motore.ts`).
Regola generale per tutti i bollettini (DOGMA CLAUDE.md §4 0c): ogni importo in euro dell'import si calcola in
`Prisma.Decimal` con l'arrotondamento del motore (`r2`, mezzo verso l'alto come oggi), dalla lettura fino al
`createMany` e al registro. Togli `round2`. Stesso controllo per i controlli incrociati di D-264 in `proposta.ts`
(`controlliFissi`): confronti al centesimo in Decimal, tolleranza esplicita.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): caso «,xx5» (imponibile che × % dà x,xx5 → centesimo giusto), caso Packara
(6 righe al 16% + rettifica −39 → somma esatta 546,72 con 1 centesimo sulla riga più grande), controlli incrociati al
centesimo. Poi suite completa: 0 KO. Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` puliti.

## Documentazione
Una frase nella riga D-264 di §19 («importi in Decimal»); resoconto p2 sezione «Correzioni 1». `genera-pagine-doc.py`.

## Regole
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente commit/push; niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in
  background alla fine. Niente migrazioni.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`; caricale davvero.
