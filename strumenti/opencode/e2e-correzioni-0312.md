# e2e — correzioni del giro browser del 03/12 (3 KO su 453)

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Uscite del giro:
`strumenti/collaudo/e2e/uscita/e2e/app_bollettino.txt`, `app_oggi.txt`.

## I tre KO
1. `strumenti/prove/app_bollettino.py:285` «la conferma spiega che il mese diventa chiuso»: con **D-263** il bollettino
   non chiude più il mese del mandante. Aggiorna la prova al testo nuovo della conferma (cosa dice davvero ora:
   documenti congelati, provvigioni acquisite). Se il testo della conferma parla ancora di mese chiuso, correggi il
   testo (frontend), non la prova.
2. `app_bollettino.py:292` «verificato: pagina in sola lettura, senza pulsanti di chiusura»: con **D-261** il
   bollettino verificato ha «Cancella il bollettino». La prova deve controllare che non ci siano pulsanti di
   **chiusura/verifica** e che «Cancella il bollettino» ci sia solo per amministratore/superutente.
3. `strumenti/prove/app_oggi.py:115` «una scheda per cliente: 3»: nella finestra Solleciti di pagamento il numero di
   schede non è quello di `per_cliente` dell'API. **Capisci la causa**: difetto vero (m2/D-259 ha tolto fatture dai
   solleciti ma la finestra o il riquadro di Oggi usano un conteggio diverso? schede di clienti senza fatture?) o
   prova che legge male il dato. Se è un difetto, correggilo in modo generale (backend V12, un solo calcolo per
   riquadro e finestra); se è la prova, correggi la prova e scrivi perché.

## Prove
Il giro browser lo lancio io (orchestratore). Tu: Jest delle parti toccate su `decobrands_test_m1`
(`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con `decobrands_db` →
`decobrands_test_m1`), uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`; `tsc` puliti; `py_compile` delle prove.

## Resoconto
`strumenti/opencode/resoconto-e2e-correzioni-0312.md`: per ogni KO causa e scelta (prova o codice), file:riga.

## Regole
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente commit/push; niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in
  background alla fine. DOGMA CLAUDE.md §4 0c.
- Skill (strumento `skill`): `playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero.
- In parallelo gira **p2** (lettura bollettini: `lettore.ts`, `bollettino.ts`, `lettura.ts`, pagina documento): non toccare quei file; nel testo della conferma di `VistaBollettino.tsx` cambia solo quella frase.
