# Pacchetto int3 — tabella dei mandanti (D-243 corretta) e copia da Integra di articoli, vendite e acquisti (D-244)

Modello: `deepseek/deepseek-v4-pro`. **Niente codice**: documenti, proposta, analisi in sola lettura. Il codice viene
dopo (pacchetti M1 e D1).

## Parte 1 — risposte di Ugo su D-243 (30/11/2026): aggiorna i documenti
Riferimenti: `strumenti/opencode/resoconto-int2-mandanti-da-clienti.md`, spec §19 D-243,
`specifica-anagrafica-integra.md` §4.9, `piano-lavoro-crm.md` §10.3 M1.
1. **Tabella dei mandanti** (Ugo: «fai una tabella in cui mettiamo tutti i clienti abilitati alla rappresentanza»).
   Niente flag né impostazioni sparse su `clienti`: una tabella nostra **`mandanti`** (una riga per mandante,
   `cliente_id` UNIQUE → `clienti`), con le impostazioni del mandante oggi su `fornitori` (giorno bollettino, tipo
   provvigione, giorni d'incasso, spese nella base, raggruppamento, scaglioni esatti, primo documento = conferma,
   giorni attesa conferma, note, attivo). **Esserci = abilitato alla Rappresentanza.** Pratiche, documenti in arrivo,
   bollettini, scaglioni, eccezioni, agenzie e codici della Rappresentanza puntano a `mandanti`. *Perché:* le
   impostazioni servono solo ai pochi mandanti (5 su 702 clienti), non a tutti i clienti; la tabella è l'elenco dei
   mandanti stesso; la sincronizzazione dei clienti da Integra non la tocca.
2. **Gasper e Ing's**: per la Rappresentanza si usa **la scheda cliente** (03266, 03265) per uniformità; la scheda
   fornitore (00009, 00013) resta solo per gli acquisti della Distribuzione.
3. **Pagina «Mandanti»** (sostituisce «Fornitori» per la Rappresentanza; i fornitori restano per la Distribuzione).
4. **Codice del mandante** anche nel modello: `codici_fornitore` → `codici_mandante` (D-227/D-234), testi compresi.
5. **Migrazione diretta, non a passi**: in `decobrands_db` non ci sono fatti (pratiche, bollettini, documenti: 0,
   resoconto int2 §A.2), solo anagrafica. Si spostano i legami direttamente su `mandanti`, senza colonne doppie; il
   solo dato da portare è Gasper abilitato (→ riga in `mandanti` sul cliente 03266). Il db di prova si rigenera dal seed.
6. **Nordgarten**: saltato, non va più citato fra le domande.
7. **Ore di M1 approvate da Ugo** (30/11): togli «da approvare» da M1 e ricalcola M1a con la migrazione diretta
   (probabilmente meno di 6 h).
Aggiorna D-243 (spec §19 e riga *Perché*), §4.9, piano M1, `criticita.md` (togli le domande chiuse).

## Parte 2 — D-244: copia da Integra (decisa da Ugo il 30/11)
Il CRM deve funzionare **anche senza collegamento a Integra** (VPN o server giù): oggi gli articoli si leggono in
diretta (D-219) e senza Integra non si fa nulla, nemmeno le statistiche.
Decisione: si **copiano** nel CRM, con la stessa sincronizzazione delle anagrafiche (D-230, solo le righe cambiate):
- **articoli** (con «Gestione», fornitore abituale = classe GRF, marca e classificazioni utili);
- **documenti di vendita**: fatture e note di credito ai clienti, testate e righe;
- **documenti di acquisto**: fatture ed entrate merce dai fornitori, testate e righe (per la **stima dei margini**
  della Distribuzione).
Restano **in diretta** solo le **giacenze** (con data dell'ultima lettura e avviso se Integra non risponde).
**Regola di Ugo: non usare i nomi dei campi di Integra** nelle tabelle del CRM: nomi nostri in italiano
(`articoli.codice`, `documenti_vendita.data`, `righe.prezzo_netto`, …). La corrispondenza con le colonne di Integra
sta **solo** nelle viste `integra_v_*` del ponte (un solo punto da cambiare se Integra cambia).

Compiti:
1. **Verifica in sola lettura** (via `decobrands_db`, schema `integra`, sempre `PGOPTIONS="-c
   default_transaction_read_only=on -c statement_timeout=120s"`, URL con grep della riga `DATABASE_URL`):
   il significato delle causali (`movtest.mvt_mdtcod`): Claude ha visto per la 001 — clienti OC0000 (815), AC0000,
   FC0000 (325, righe 9403), DC0000, NC0000/NC0002, FC0001; fornitori EF0000 (222, righe 8567), OF0000, FF0000 (178,
   righe 6905), FC0004 (153), XI0002, MG0000/2/3. Il legame righe↔testata è `movrig.mvr_mvtid = movtest.mvt_id`.
   Trova la tabella/colonna delle descrizioni delle causali, se esiste fra quelle collegate; altrimenti deducile
   dai documenti e segnala la certezza. Quali sono fatture/note di vendita, quali fatture/entrate di acquisto, se
   EF e FF contano due volte la stessa merce (entrata merce poi fatturata), valuta (`mvr_przval`) e sconti.
2. **Copertura del costo**: Claude ha visto che 788 dei 1003 articoli venduti (79%) hanno almeno un acquisto con
   prezzo netto. Conferma, e proponi il metodo del costo (ultimo acquisto, media pesata, media del periodo) con i
   numeri su qualche articolo di esempio; articoli senza costo = «margine non stimabile», mai zero.
3. **Proposta**: tabelle del CRM (nomi nostri, colonne, chiavi, indici, identificativo di Integra per
   l'allineamento), viste del ponte con la corrispondenza, sincronizzazione incrementale (come si riconosce una riga
   cambiata o cancellata in Integra), volumi, giacenze in diretta con ripiego, margine calcolato **sul server**
   (V12), cosa cambia rispetto a D-219 e all'attuale `integra_v_articoli` (oggi `fornitore_abituale` viene da
   `pro_clacodfa`, vuoto: va la classe GRF; aggiungere «Gestione» `pro_gest`). Pacchetto **D1** nel piano, con ore
   **da approvare**.
4. **Documenti**: spec §19 nuova **D-244** (decisa, Ugo 30/11, con perché) e rimando in D-219; sezione nella
   `specifica-anagrafica-integra.md` (o `specifica-ciclo-decobrands.md` se più adatta); piano D1; versione spec
   **9.23**; `criticita.md` (togli dalla riga «Quando torna la VPN» le cose fatte da int1). Poi
   `python strumenti/genera-pagine-doc.py`.

## File ammessi
`specifica-crm-provvigioni.md`, `specifica-anagrafica-integra.md`, `specifica-ciclo-decobrands.md`,
`piano-lavoro-crm.md`, `strumenti/opencode/criticita.md`, pagine generate,
`strumenti/opencode/resoconto-int3-mandanti-e-copia-integra.md` (nuovo).
Vietati: codice di `app/`, prove, `.env` (solo grep della riga), scritture su qualunque database, porte 8001/8002,
collegamenti diretti a 192.168.239.49.

## Regole
Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd`, niente `/tmp`, niente `&`. Prima di cercare nel
codice `graphify query`. Italiano semplice e conciso; il perché accompagna sempre il cosa. Skill (strumento `skill`):
`caveman`, `postgresql-code-review`, `supabase-postgres-best-practices` (per le tabelle proposte).

## Resoconto
`strumenti/opencode/resoconto-int3-mandanti-e-copia-integra.md`: parte 1 (cosa è cambiato), parte 2 (causali con
certezza, copertura del costo, tabelle e viste proposte, sincronizzazione, ore), domande per Ugo/Matteo.
