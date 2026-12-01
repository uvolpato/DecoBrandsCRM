# Pacchetto a1 — tre anomalie segnalate da Ugo (01/12): letture, data degli scaglioni, ordini precedenti

Modello: `deepseek/deepseek-v4-pro` (lettura dei documenti, percentuali = soldi). Prima di cercare nel codice:
`graphify query "<domanda>"`, poi leggi solo le righe trovate.

## Segnalazioni (parole di Ugo)
1. «i documenti in coda partono in parallelo, ma poi ne fa uno alla volta». D-245: `app/backend/src/lettura.ts`
   (`giroLettura`, `lettureSimultanee`, `prelevaDocumento` con `FOR UPDATE SKIP LOCKED`), resoconto
   `strumenti/opencode/resoconto-l1-letture-simultanee.md`. Capisci perché dopo il primo giro resta un solo lavoratore
   (es. un lavoratore che trova la coda vuota ferma gli altri; un giro avviato a ogni caricamento con n=1; il ciclo
   del servizio che chiama con 1; i documenti caricati dopo l'avvio non svegliano gli altri lavoratori…).
   Correggi con codice minimo: finché la coda ha documenti, devono girare fino a N letture insieme.
2. «nell'impostazione dell'agenzia non posso modificare la data, prende quella dell'ordine». Finestra
   `app/frontend/componenti/FormPercentuali.tsx` («Modifica lo scaglione di …», «Valide dal»): in modifica la data
   coincide con la versione; da «Apri la pratica» è `validoDalFisso` con la data dell'ordine. Verifica cosa succede
   davvero se in modifica si cambia la data (PUT sulla versione o POST di una versione nuova? il server copia gli
   scaglioni in vigore a quella data: prima della prima versione non c'è nulla). Ugo deve poter **spostare la data
   di inizio di una versione** (soprattutto la prima, creata con la data di un ordine). Proponi e fai la soluzione
   minima (es. data modificabile anche da «Apri la pratica» con la data dell'ordine solo come proposta; oppure
   rotta che sposta `valido_dal` di una versione con i controlli del periodo chiuso). V12, V13, `// D-168 §19`.
3. «con gli ordini antecedenti poi non la legge»: le pratiche con data precedente alla prima versione delle
   percentuali non trovano la provvigione. Verifica in `motore/` (percentuali datate) che sia questa la causa e
   che, dopo aver spostato indietro la data (punto 2), le pratiche precedenti vengano ricalcolate (stato,
   provvigione, «manca la percentuale» in Oggi/Pratica). **Non** introdurre regole nuove sui soldi (es. usare la
   prima versione anche all'indietro): se pensi serva, scrivilo nel resoconto come proposta per Ugo.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con
  grep, `decobrands_db` → `decobrands_test_m1`): prova nuova per il punto 1 (con N=3 e 6 documenti in coda il
  massimo di letture insieme è 3 fino alla fine, con un lettore finto lento) e per il punto 2/3. 0 KO, `tsc` pulito
  backend e frontend.
- Browser, se tocchi la finestra: `app_mandanti` (vedi `strumenti/opencode/m1d-mandanti-prove-browser.md` §3 per i
  comandi, db `decobrands_test_e2e_a1`), 0 KO.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Italiano semplice, codice minimo.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `owasp-security`, `caveman`; caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/**`,
`strumenti/opencode/resoconto-a1-anomalie-letture-scaglioni.md` (nuovo). Vietati: migrazioni, `schema.prisma`,
specifiche (se servono, fermati e scrivilo).

## Resoconto
`strumenti/opencode/resoconto-a1-anomalie-letture-scaglioni.md`: per ognuno dei tre punti causa (file:riga),
correzione, prove; proposte per Ugo; testo «Da documentare» (spec, guida).
