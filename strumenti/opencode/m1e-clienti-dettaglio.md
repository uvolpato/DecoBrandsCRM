# Pacchetto m1e — prova app_clienti: dettaglio cliente «sporco» dopo la navigazione

Modello: `deepseek/deepseek-flash`. Leggi `strumenti/opencode/resoconto-m1d-mandanti-prove-browser.md` §4.

## Problema
`strumenti/prove/app_clienti.py` si ferma a riga ~248: dopo `click + go_back` (riga ~103) la pagina mostra
`/clienti/1` ma «Aggiungi agenzia» fa il POST su `/api/clienti/8/agenzie`. Causa probabile: in
`app/frontend/app/(app)/clienti/VistaClienti.tsx` `caricaDettaglio` una risposta vecchia sovrascrive quella nuova
(nessuna guardia). Prima di cercare: `graphify query "VistaClienti caricaDettaglio"`.

## Compito
1. Trova la causa vera (non indovinare) e correggila con codice minimo nel frontend (es. ignora la risposta se l'id
   selezionato è cambiato). Se la prova è sbagliata, correggi la prova e scrivilo.
2. `npx --prefix app/frontend tsc --noEmit` pulito.
3. Prova, in primo piano, col db rifatto ogni volta:
   ```bash
   export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
   bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_m1d
   bash strumenti/collaudo/e2e/avvia-fe.sh
   bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_m1d app_clienti
   ```
   Obiettivo: app_clienti **0 KO**, uscita 0. Poi rilancia `app_mandanti` per controllo (0 KO).

## Regole
Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente `.env`, niente `cd`,
niente `/tmp`, niente `&`. Italiano semplice. Skill (strumento `skill`): `code-review`, `caveman`.

## File ammessi
`app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/app_clienti.py`,
`strumenti/opencode/resoconto-m1e-clienti-dettaglio.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-m1e-clienti-dettaglio.md`: causa, correzione, esito delle prove.
