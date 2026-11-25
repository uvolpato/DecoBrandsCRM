# Pacchetto `paese-piva` — paese della P.IVA quando Integra non lo dà

Modello: DeepSeek Flash. Database di prova: **`decobrands_test_p2`**. Parte dopo P3.

## Problema (import vero del 25/11/2026)
80 soggetti hanno `piva_numero` ma `piva_paese` vuoto: 75 fornitori e 5 clienti senza `cli_stacod` in
Integra, e i 9 agenti perché `integra_v_agenti` non ha la colonna `paese`. Quasi tutti hanno 11 cifre.

## Compito
1. `strumenti/crm-viste-integra.sql`: aggiungi `paese` alla vista `integra_v_agenti` con lo stesso
   calcolo delle altre viste (solo viste, solo lettura, D-100). Stesso campo nel ponte di prova
   (`app/backend/prisma/ponte-prova.sql`).
2. Un solo punto (dove la sincronizzazione divide la P.IVA, `integra.ts` / `soggetti.ts`): se il paese
   manca e il numero è di **11 cifre**, `piva_paese = 'IT'` (commento `// D-224 §19: P.IVA italiana
   senza stato in Integra`). Altrimenti resta vuoto (lo stampa il controllo dell'import).
3. Prove: agente con paese dalla vista; fornitore senza paese con 11 cifre → IT; 9 cifre senza paese →
   vuoto.

## File ammessi
`strumenti/crm-viste-integra.sql`, `app/backend/prisma/ponte-prova.sql`, `app/backend/src/integra.ts`,
`app/backend/src/soggetti.ts`, `app/backend/test/**`, `strumenti/opencode/resoconto-paese-piva.md`.

## Regole
D-100. Mai `decobrands_db`. Comandi jest con
`DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p2#')" npx jest …`
(workdir `app/backend`). ⚠ MAI `/tmp`, mai percorsi fuori dal progetto, mai `>` verso file esterni
(chiude la sessione); jest letto con `2>&1 | grep -E "✕|●|Tests:|Suites:" | head -60`. Niente `cd`,
`&`, lettura di `.env`, commit, push. Prove: `integra`, `anagrafica-integra`, `soggetti`,
`importa-integra`, `tsc --noEmit`. Skill: `code-review`, `caveman`. Resoconto ≤ 6 righe.
