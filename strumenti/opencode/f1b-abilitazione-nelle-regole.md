# Pacchetto `f1b-abilitazione-nelle-regole` — l'abilitazione si modifica come gli altri parametri

Modello: DeepSeek V4 pro (fornitori, registro). Backend + frontend. Segue `f1-fornitori-abilitati` (commit `bb87efc`).

## Segnalazione di Ugo (25/11/2026, Fornitori → dettaglio)
Il flag «Abilitato alla Rappresentanza» è una **casella a sé** sotto la griglia dei parametri: «perché il
flag è messo lì e non lo si modifica come per tutti gli altri parametri?»

## Compito
1. Nel dettaglio del fornitore l'abilitazione diventa **un parametro della griglia** come gli altri
   (etichetta «Abilitato alla Rappresentanza», valore «Sì»/«No»; se la Distribuzione è accesa anche
   «Abilitato alla Distribuzione»). Niente casella sotto la griglia.
2. Si modifica dalla finestra **«Modifica le regole»** insieme agli altri parametri (stesso componente e
   stesso stile dei campi sì/no che ci sono già, es. «Spese nella base»). Togli la casella e l'eventuale
   chiamata separata se non serve più.
3. Backend: la modifica passa dall'API di modifica del fornitore già esistente (`fornitori.ts`, stessa
   transazione V13, storico nel registro D-31 con prima/dopo come gli altri campi, `@Richiede` invariato).
   Se l'endpoint separato di f1 resta usato da altre parti tienilo, altrimenti eliminalo con la sua prova.
4. Regola in `strumenti/regole-interfaccia.md`: «Ogni parametro di una scheda si mostra nella griglia e si
   modifica dalla stessa finestra degli altri; niente caselle o interruttori sparsi» (Ugo, 25/11/2026).
5. Guida (`app/frontend/lib/guida.ts`) e spec §Fornitori allineate.

## Regole
V12, V13. Integra mai, `decobrands_db` mai (prove su `decobrands_test`). Niente `cd`, `/tmp`, `&`, `.env`.
Niente `next dev` né giro nel browser; non toccare 8001/8002. `graphify update .` dopo.

## Prove (0 KO)
`npm test` delle prove di fornitori e f1; `tsc` del frontend.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-f1b-abilitazione-nelle-regole.md`. Riepilogo ≤ 4 righe.
