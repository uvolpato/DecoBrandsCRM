# l1 — correzioni 1: a lettura finita le righe entrano solo in un bollettino ancora aperto

Modello: `deepseek/deepseek-flash`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/resoconto-l1-documento-mai-letto.md`.

## Problema
`app/backend/src/lettura.ts` `salva`: a lettura finita chiama `importaRigheDalPdf` sul bollettino abbinato **anche se è
già chiuso** (verificato o contestato). Il pacchetto chiedeva «se il bollettino è ancora aperto». Un bollettino chiuso
non deve cambiare in silenzio (es. comando `documenti:non-letti` lanciato su un bollettino verificato a 0 righe):
le righe entrano solo se `stato = 'da_verificare'`; se è chiuso, il documento resta abbinato e letto, nessuna riga
importata, e il bollettino mostra già «Nessuna riga letta» (b1) con «Cancella il bollettino» (r1) per rifarlo.
Regola generale per ogni bollettino (DOGMA CLAUDE.md §4 0c).

## Cosa fare
Il controllo dello stato va in un punto solo: dentro `importaRigheDalPdf` (`app/backend/src/bollettino.ts`), così vale
per tutte le chiamate (carica bollettino, lettura finita, rotta «Importa le righe»). Se una chiamata esistente ha già il
suo controllo con messaggio (rotta importa → 409), lasciala com'è. Commento `// D-262 §19`.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): lettura finita su documento abbinato a bollettino verificato → 0 righe, stato
del bollettino invariato; su bollettino aperto → righe importate (già coperto). Suite lettura, bollettino, bollettini:
0 KO. Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`.

## Documentazione
Una frase nella riga **D-262** di §19 della spec. `genera-pagine-doc.py`. Resoconto l1, sezione «Correzioni 1».

## Regole
- È in corso **c1** (chiusure, `motore/dati.ts`, `clienti.ts`, `mandanti.ts`, spec §19 D-263): non toccare quei file;
  nella spec rileggi la riga subito prima di modificarla.
- `decobrands_db` mai; mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`; caricale davvero.
