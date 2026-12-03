# r1 — correzioni 1: cancellando il bollettino si scongelano i documenti che aveva congelato

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/resoconto-r1-bollettino-cancella.md` e, se c'è, `resoconto-m2-maturato-pagato.md`.

## Problema
Il resoconto r1 dice: «i documenti congelati alla verifica restano congelati dopo la cancellazione». Per il DOGMA
(CLAUDE.md §4 0c) la cancellazione deve valere per **ogni** bollettino, non solo per quello Packara a 0 righe: se un
bollettino verificato con righe viene cancellato e ricaricato, i documenti che **lui** ha congelato (D-183,
`congelato_il`) devono tornare liberi, altrimenti la nuova verifica non può aggiornarli e i valori restano quelli del
bollettino sbagliato.

## Cosa fare
Nella stessa transazione della cancellazione (`DELETE /api/bollettini/:id`, `bollettino.ts`): scongela i documenti
congelati **da questo bollettino** (trovali dal legame esistente: righe → `documento_id`, o il campo che registra chi ha
congelato; se il legame non è univoco, scrivi nel resoconto come lo hai reso certo) **solo se** non sono in una
liquidazione chiusa né congelati anche da un altro bollettino/chiusura ancora valido. Il resto resta com'è. Il
registro dell'evento di cancellazione riporta quanti documenti sono stati scongelati. Lo stesso per eventuali altri
effetti della verifica (anomalie, incassi dedotti di m2): dopo la cancellazione tutto torna come prima della verifica,
calcolato.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): bollettino con righe verificato → documenti congelati → cancella → scongelati;
documento in liquidazione chiusa → resta congelato; ricarica e riverifica → valori nuovi. Suite dei bollettini e del
motore: 0 KO. Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`.

## Documentazione
Aggiorna la riga **D-261** in §19 e il *Perché* di §7.7 (scongelamento); guida «Cancella il bollettino» (cosa
succede); resoconto r1 con sezione «Correzioni 1». `genera-pagine-doc.py`.

## Regole
- `decobrands_db` mai; mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni salvo indispensabili (scritte,
  non applicate).
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
