# Pacchetto int1 — verifiche su Integra (VPN tornata, 30/11/2026)

Modello: `deepseek/deepseek-v4-pro` (dati veri di Integra). **Solo lettura**: nessun file di codice, nessuna scrittura
su alcun database.

## Come si legge Integra
Solo attraverso il collegamento già presente in `decobrands_db`: schema `integra` (18 tabelle esterne verso Integra:
clienti, cliazi, destinazioni, prodotti, classivoci, entleg, listest, listini, movtest, movrig, maginv, maginvt, tabpag,
tabpor, tabspe, vettori, …) e viste `public.integra_v_*`.
- psql: `"/c/Program Files/PostgreSQL/16/bin/psql.exe"`.
- L'URL del db si ricava con grep da `app/backend/.env` (riga `DATABASE_URL`, togli `?schema=public`); non leggere il
  file intero e non scrivere mai la password in file, resoconti o output.
- **Ogni** comando psql con `PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60s"`.
- Solo `SELECT`. Vietati `CREATE`, `IMPORT FOREIGN SCHEMA`, `ALTER`, `INSERT`, `UPDATE`, `DELETE` ovunque.
- Mai collegarsi direttamente a 192.168.239.49; mai `decobrands_test` modificato; porte 8001/8002 mai.
- Se una tabella che serve non è fra quelle esterne, non importarla: scrivi nel resoconto quale servirebbe e perché.

> **Correzione di Ugo (30/11):** l'azienda 002 è stata configurata per l'agenzia ma **non è mai stata usata**: si
> ignora. Il compito A si fa **solo sull'azienda 001**: elenco completo dei fornitori (codice, master, ragione sociale,
> P.IVA, paese, attivo, n. documenti in `movtest` e data dell'ultimo), con evidenza dei fornitori rappresentati (Arte,
> Packara, Gasper, Gries, Ing's, Nordgarten, …): sono fornitori nella 001? se no, dove compaiono (solo cliente)?
> Più le schede master doppie della 001. I punti 1 e 4 qui sotto sulla 002 non si fanno.

## Compito A — Arte, Packara, Gasper: fornitori o clienti? (azienda 002)
Fatto già visto da Claude: in `integra.cliazi` Gasper GmbH è fornitore (`cla_tipo='F'`) solo nell'azienda 001
(codice 00009, master 03189); Arte Wohnaccessoires GmbH, Packara B.V. e Gasper sono **clienti** nell'azienda 002
(00007, 00005, 00003) e clienti anche nella 001. Le viste del CRM leggono solo l'azienda 001.
1. Che cos'è l'azienda `002` rispetto alla `001`: quanti clienti/fornitori ha, chi sono (prime 30 ragioni sociali),
   se ci sono documenti (`movtest`) per azienda e di che tipo/causale, date più recenti. Ipotesi da verificare: la 002 è
   la linea in cui Decobrands fattura le provvigioni ai fornitori rappresentati.
2. Gli altri fornitori rappresentati citati in `CLAUDE.md` §1 e nei documenti (Gries, Ing's, Nordgarten, …): dove
   stanno (001 fornitore? 002 cliente?). Tabella: azienda × ruolo × codice × master × P.IVA.
3. Le schede master doppie (Gasper ne ha tre: 03185, 03189, 03346; Packara due: 03195, 03196): elenco con P.IVA.
4. Proposta (non decisione): da dove dovrebbe leggere `integra_v_fornitori` i fornitori rappresentati, con pro e contro.

## Compito B — colonne di «Gestione» e «Fornitori» (D-242)
Lancia le query di verifica di `piano-distribuzione.md` §5 punto 16 (adattale se una colonna non esiste) e trova:
- la colonna (o lo slot di classificazione in `classivoci`) che dà **«Gestione» = «Finito»**;
- lo slot del classificatore **«Fornitori»**.
Prova: l'articolo `IFC1806` deve risultare «Finito» e «IPURO». Riporta anche la distribuzione dei valori e quanti
articoli/giacenze cambierebbero filtrando per «Finito».

## Compito C — modalità di pagamento (D-239) ed email del cliente (D-241)
1. `integra.tabpag`: colonne, quante modalità, ed esempi (codice, descrizione, scadenze/giorni se ci sono) per le 20
   più usate dai clienti dell'azienda 001 (dove si lega il cliente alla modalità: trova la colonna). Scrivi gli esempi
   anche in `strumenti/integra/modalita-pagamento-per-laura.csv` (separatore `;`, intestazioni in italiano), da girare
   a Laura.
2. Email del cliente: quali colonne di `integra.clienti`/`cliazi`/`destinazioni` possono portarla, quanto sono
   compilate (percentuale su clienti attivi 001), e se `integra_v_clienti.email` usa quella giusta.

## File ammessi
Solo nuovi: `strumenti/opencode/resoconto-int1-verifiche-integra.md`,
`strumenti/integra/modalita-pagamento-per-laura.csv`. Nessun altro file si modifica (documentazione e viste le fa un
pacchetto successivo, dopo la lettura del resoconto).

## Regole
Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd`, niente `/tmp`, niente `&`, niente lettura intera di
`.env`. Italiano semplice e conciso. Prima di esplorare il codice usa `graphify query`. Skill (strumento `skill`):
`caveman`, `postgresql-code-review`.

## Resoconto
`strumenti/opencode/resoconto-int1-verifiche-integra.md`: per ogni compito le query usate, i risultati (tabelle
brevi), la certezza, le proposte e le domande per Matteo/Laura.
