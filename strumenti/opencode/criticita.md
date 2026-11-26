# Criticità aperte (lavoro autonomo dal 26/11/2026)

Tenuto da Claude Code mentre Ugo è assente. Una riga per problema: data, cosa, impatto, stato.

| Data | Criticità | Impatto | Stato |
|---|---|---|---|
| 26/11 | Backend 8002 in modalità `start:dev` (watch) si ferma quando un pacchetto modifica il codice (taskkill fallito su Windows) | app 8001 senza dati finché il pacchetto non finisce | da P7 in poi: avvio da `dist` senza watch dopo ogni consegna |
| 26/11 | `decobrands_db`: 0 fornitori abilitati alla Rappresentanza (D-236) | bollettini ed elenchi vuoti finché Matteo non abilita | in attesa di Matteo |
| 26/11 | Giacenze/articoli: 6 domande per Matteo (impegnato `wmar_cimpe`, righe senza magazzino, data, famiglia GRF/GRM, fornitore abituale, attivo) | PD2–PD6 fermi | in attesa di Matteo (`piano-distribuzione.md` §5 punti 9–14) |
| 26/11 | Le prove in parallelo su `decobrands_test` (due pacchetti insieme) danno falsi KO | esiti delle prove poco affidabili | pacchetti con prove sempre in coda, mai in parallelo |
| 26/11 | `interscambio.codice_cliente_fornitore` resta dopo P7 (copia sul soggetto) | colonna doppia | da decidere dopo P7 |
| 26/11 | P7: la finestra Agenzia scriveva ancora il codice in `interscambio`, ma il codice valido si legge da `codici_fornitore` → codice cambiato dall'Agenzia ignorato; manca la modifica a mano dal frontend; skill di controllo non caricate; prova completa non finita | bug di riconoscimento | `p7-correzioni-1` lanciato |
