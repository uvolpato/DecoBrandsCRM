# Criticità aperte (lavoro autonomo dal 26/11/2026)

Tenuto da Claude Code mentre Ugo è assente. Una riga per problema: data, cosa, impatto, stato.

| Data | Criticità | Impatto | Stato |
|---|---|---|---|
| 26/11 | Backend 8002 in modalità `start:dev` (watch) si ferma quando un pacchetto modifica il codice (taskkill fallito su Windows) | app 8001 senza dati finché il pacchetto non finisce | da P7 in poi: avvio da `dist` senza watch dopo ogni consegna |
| 26/11 | `decobrands_db`: 0 fornitori abilitati alla Rappresentanza (D-236); i fornitori della Rappresentanza non sono ancora censiti in Integra (Ugo 26/11) | bollettini ed elenchi vuoti | Matteo: prima li censisce in Integra, poi li abilita nel CRM |
| 26/11 | Giacenze/articoli: 6 domande per Matteo (impegnato `wmar_cimpe`, righe senza magazzino, data, famiglia GRF/GRM, fornitore abituale, attivo) | PD2–PD6 fermi | in attesa di Matteo (`piano-distribuzione.md` §5 punti 9–14) |
| 26/11 | Le prove in parallelo su `decobrands_test` (due pacchetti insieme) danno falsi KO | esiti delle prove poco affidabili | pacchetti con prove sempre in coda, mai in parallelo |
| 26/11 | `interscambio.codice_cliente_fornitore` resta dopo P7 (copia sul soggetto) | colonna doppia | da decidere dopo P7 |
| 26/11 | P7: la finestra Agenzia scriveva ancora il codice in `interscambio`, ma il codice valido si legge da `codici_fornitore` → codice cambiato dall'Agenzia ignorato; manca la modifica a mano dal frontend; skill di controllo non caricate; prova completa non finita | bug di riconoscimento | corretto (`b917701`), 1037 prove 0 KO; migrazione su `decobrands_db` 26/11 04:01 (0 codici da copiare: nessuna agenzia ancora) |
| 26/11 | P7: delle skill di controllo caricate solo `owasp-security` e `code-review`; `postgresql-code-review` e `ponytail-review` non dichiarate | controllo meno completo su SQL | affidato a P5 (punto 3) |
| 26/11 | P8 (`20b23f0`): «non più in Integra» solo sul master, non sul ruolo; giro notturno caduto non si recupera | basso | aperto, da valutare dopo l'uso |
| 26/11 05:50 | Frontend 8001 fermato da Claude per il giro nel browser di P5 | app non raggiungibile durante il collaudo | da riaccendere a fine P5 |
| 26/11 | P5: la sessione OpenCode si è fermata per un errore del server («UnknownError») mentre un gruppo di prove jest restava bloccato (percentuali…rilettura-mirata, oltre 10 min) | collaudo a metà: giri nel browser fatti (fornitori 43/0, documenti 180/0, sistema 28/0), `app_f7_numeri` fallito all'avvio | chiuso (`c7d4689`): giri 0 KO, numeri del seed = prototipo, P7 senza rilievi |
| 26/11 | `jest` completo non si chiude in un giro unico (blocchi intermittenti, errori pg «Socket»); a file singoli o a gruppi 0 KO | esito della prova completa da confermare | da ripetere con calma a macchina scarica |
| 26/11 | Codice storico in `interscambio`: il ripiego senza filtro per data può abbinare un codice scaduto (D-157) | nessuno | chiuso: il codice non scade (D-157, D-227), il ripiego senza data è giusto (Ugo 26/11) |
| 26/11 | Segmento «Sedi»: le sedi pure si chiamano «sede di MCL SRL» ×3 invece del nome della sede (Brescello, Piacenza, Fornace) | leggibilità | Ugo 26/11: lo corregge Matteo in Integra (descrizione delle sedi); segnalato in `doppioni-anagrafica-integra.md` (pacchetto `doc2`) |
| 26/11 | Fornitori, griglia dei parametri: etichette «Abilitato alla …» sovrapposte a 1440 px | estetico | pacchetto `p5d` (Flash) |
