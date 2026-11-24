# Pacchetto `verifica-clienti-stessa-piva` — solo lettura

Domanda di Ugo: in Integra ogni sede di un cliente è codificata come un **soggetto con un suo
cliente**, con la **stessa P.IVA** degli altri? Va contato sui dati veri.

Leggi `schema-db-integra.md` §2–§4 e `specifica-anagrafica-integra.md` §2.4. Poi, **solo `SELECT`**,
sulle foreign table `integra.clienti`, `integra.cliazi` (ruolo `C`, azienda `001`; attenzione `A` =
articoli), `integra.destinazioni`:
1. quante P.IVA (non vuote) sono condivise da **2 o più clienti** (ruolo C) distinti; quanti clienti
   coinvolti; distribuzione (2, 3, 4+ clienti per P.IVA);
2. 10 esempi: P.IVA, codice cliente, ragione sociale, città;
3. di questi clienti, quanti sono anche legati fra loro da `destinazioni` (padrone ↔ sede);
4. lo stesso conto sul codice fiscale, se la P.IVA è vuota.

Collegamento (mai leggere `.env`, mai stampare l'indirizzo): workdir `app/backend`,
`psql "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" -c "SELECT ..."`. Solo `SELECT`; vietato ogni
`INSERT/UPDATE/DELETE/TRUNCATE/ALTER/CREATE/DROP` e ogni collegamento diretto a 192.168.239.49.

File ammesso: solo `strumenti/opencode/resoconto-verifica-clienti-stessa-piva.md` (query in testo,
numeri, esempi, conclusione in 3 righe). Niente `cd`, `/tmp`, `&`, commit. Skill: `caveman`.
Riepilogo massimo 6 righe.
