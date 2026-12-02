# Pacchetto r2 — diagnosi: «Base provvigione 0,00 €» sulla pratica OF/2026/041 (seed)

Modello: `deepseek/deepseek-v4-pro` (soldi). **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre
sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Distribuzione non si tocca (D-244).

## Difetto visto (schermata `strumenti/collaudo/e2e/uscita/e2e/app_f7_collaudo/collaudo-pratica-1440.png`, db di prova r1)
Pratica **OF/2026/041** (Vivaio Verde Azzurro · Gries · Stefano Bastasin), solo l'ordine da 8.945,20 €. Scheda Riepilogo,
pannello Provvigione (prevista):
- «Base provvigione 0,00 € — netto 8.945,20 € − spese 8.945,20 € (escluse per accordo col mandante)»;
- «Sconto medio → scaglione 1% → 1%», poi Gries 18%, subagente 3%, margine 15%: tutto 0,00 €.

Le spese escluse pari all'intero netto sono quasi certamente sbagliate (le righe dell'ordine sono merce, non trasporto).
Anche «1% → 1%» va capito.

## Compito
1. Trova la causa (backend: calcolo della base, riconoscimento delle righe di spesa/trasporto, sconto medio; o seed).
   Db di prova: `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_r2` e leggi in sola lettura; Jest su
   `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep,
   `decobrands_db` → `decobrands_test_m1`).
2. Se è un difetto dell'app: correggi (codice minimo, V12, V13, rimando `// D-nn §19`), prova Jest che lo blocca.
   Se è il seed: correggi il seed e verifica che i numeri del seed §12 restino quelli del prototipo.
   Se è comportamento voluto (regola documentata): scrivilo con il riferimento, non toccare nulla.
3. Controlla se lo stesso difetto tocca altre pratiche del seed (elenco pratiche con base 0 e netto > 0).
4. Rigira le suite Jest toccate (a gruppi) e `app_pratica`, `app_f7_collaudo`, `app_liquidazioni` con `giro.sh`
   (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
   `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_r2 <prova>`). 0 KO.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Niente migrazioni (se servono, fermati e scrivilo).
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/backend/prisma/seed*`, `strumenti/collaudo/e2e/**` (non le uscite),
`strumenti/prove/**`, `strumenti/opencode/resoconto-r2-base-provvigione-zero.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-r2-base-provvigione-zero.md`: causa (file:riga), correzione o motivo per non correggere,
pratiche toccate, prove prima/dopo.
