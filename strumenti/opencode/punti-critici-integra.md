# Punti critici — lavoro «Integra al centro» (24/11/2026, per Ugo)

Da vedere uno per uno alla fine.

1. **Niente ancora in produzione.** P0 e i pacchetti seguenti sono solo su `main` in locale: nessun
   `git push`, nessun riavvio della 8002, nessuna migrazione su `decobrands_db`. La migrazione di P1a
   **svuota** anagrafiche, pratiche, documenti, bollettini, liquidazioni e percentuali (D-228): andrà
   applicata una volta sola, con `pg_dump` prima, quando tutto (P1a→P2) è pronto.
2. **Ordine cambiato**: P7 (codice del fornitore e ricerca guidata) spostato dopo P1/P2, perché si
   appoggia su soggetti, clienti e sedi che P1 ricostruisce. P1 diviso in P1a (anagrafica), P1b
   (agenti), P1c (linee), per tenere il programma funzionante a ogni passo.
3. ~~P0 — proforma, ogni ordine, comando sulla pratica~~ → **deciso da Ugo (24/11)**, pacchetto P0b
   dopo P1a: la proforma non conferma nulla se il primo documento è già la conferma; vale come
   conferma solo il documento che apre la pratica (il sostituto eredita, i parziali no); comando sulla
   pratica per cambiarlo.
5. **P0 — schermate**: le modifiche d'interfaccia di P0 (casella sul fornitore, scelta sul documento)
   non sono ancora state guardate nel browser; le controllo nel collaudo (P5).
6. **P1a — fatto e corretto da me in controllo**:
   - la prima versione metteva la P.IVA **unica** sul soggetto: in Integra non lo è (230 sedi con la
     P.IVA del principale, Decobrands SRL / SRL 2) → tolta, la chiave è `codice_master` (correzioni-2);
   - `liquidazioni` mancava nello svuotamento D-228 → aggiunta (correzioni-2);
   - il **paese** ora è la sigla di 2 lettere (IT, DE), non più il nome;
   - il codice Integra del ruolo sta in due posti (ruolo e `codici_esterni`): da ripulire in P8;
   - le P.IVA estere senza prefisso (es. DE a 9 cifre) ora si accettano (prima scartate come mancanti);
   - tolte le prove del vecchio modello a versioni (D-46, D-152 «stessa P.IVA», `piva_doppia`);
   - i soggetti che sono solo sede compaiono nell'elenco Soggetti come «sede di …», non come clienti.
6b. **P1b — agenti**: la migrazione svuota `agenti`/`subagenti`/`interscambio` con `CASCADE`, che
   arriva anche alle pratiche (FK `agente_id` ancora presente): innocuo solo perché P1a svuota prima;
   P1a e P1b vanno applicate **insieme**. `ordini_fornitore_testata.agente_id` tolto (il subagente si
   ricava da `interscambio`). Pagina Subagenti in sola lettura (dati da Integra). `030` = «nessun
   subagente» in un punto solo (`CODICE_DIREZIONE`). Nome del subagente calcolato in due posti (motore e
   SQL di `pratiche.ts`): da tenere allineati.
6c. **P1c — linee**: colonna `linea` e unicità per linea fatte; Oggi, Analisi e la chiusura delle
   liquidazioni leggono ancora **tutte** le linee insieme (innocuo finché esiste solo Rappresentanza):
   va sistemato in P3 insieme al selettore.
6d. **P2 — quando svuotare `decobrands_db`**: migrazioni P1a+P1b+P1c e import vanno applicati **insieme
   al rilascio del codice nuovo** (la 8002 di oggi non funziona con lo schema nuovo). Dopo l'import il
   CRM in produzione è **vuoto** di pratiche, documenti, bollettini, liquidazioni e percentuali (D-228):
   le percentuali vanno reinserite a mano. Io preparo tutto e provo l'import vero (lettura da Integra)
   su un database di prova; **il giro su `decobrands_db` aspetta il tuo via**.
6e. **P2 — fatto sul codice, non sui dati**: vista `integra_v_destinazioni` provata in sola lettura sui
   dati veri: 253 sedi (tutte col cliente principale, 251 `SP`, 1 senza paese). Le 2 destinazioni senza
   master di Integra spariscono dalla vista **senza segnalazione** (da decidere se serve). Creare la
   vista su `decobrands_db` (copia fatta: `../backup-decobrands/decobrands_db-20261125-0936-prima-vista-destinazioni.dump`)
   è stato **bloccato dai permessi**: serve il tuo via per (a) creare la vista, (b) la prova
   dell'import vero su un db di prova, (c) il giro vero con il rilascio. `--forza` dell'import non è
   una fusione: su un db non vuoto può fallire.
6f. **`decobrands_db` locale svuotato e reimportato (25/11, via di Ugo)**: copia
   `../backup-decobrands/decobrands_db-20261125-1043-prima-svuotamento-D228.dump`; viste ricreate come
   `postgres`; 4 migrazioni applicate (18 pratiche → 0; utenti 2 e impostazioni 6 intatti); import:
   1083 soggetti, 701 clienti, 116 fornitori, 21 agenti (3 obsoleti), 253 sedi. **Aperti**: 80 P.IVA
   senza paese (75 fornitori e 5 clienti senza `cli_stacod`, 9 agenti: la vista non ha il paese) →
   pacchetto `paese-piva` dopo P3; 3 clienti e 2 sedi con P.IVA IT di 12 cifre, 1 cliente con P.IVA di
   1 carattere (dati di Integra da correggere). Le 2 destinazioni senza soggetto (riga vuota codice 0;
   `SA` 3165 → soggetto 3169 inesistente) si ignorano. **Produzione** (altro server): ancora da fare
   con push + `deploy.cmd` + viste come `postgres` + `importa-integra.ts`.
7. **Documentazione**: §19 D-224 dice «251 sedi» (sono 255 righe, 253 soggetti); le sezioni «Da
   documentare» dei resoconti vanno riportate in spec, guida e piano in un pacchetto finale.
