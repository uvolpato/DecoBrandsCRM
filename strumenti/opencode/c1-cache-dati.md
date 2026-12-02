# Pacchetto c1 — cache dei dati del motore, ricalcolata solo quando qualcosa cambia (D-253) + documentazione D-252

Modello: `deepseek/deepseek-v4-pro` (calcoli delle provvigioni, coerenza dei dati). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.
Leggi prima `strumenti/opencode/resoconto-d3-backend-fermo-secondi.md` e `resoconto-d4-rotella-e-stima-cache.md` §4.

## Scelta (Ugo ha lasciato la scelta a Claude, 02/12)
Cache **per revisione**, non a scadenza: una cache a 3–5 s mostrerebbe dati vecchi subito dopo il proprio salvataggio
(«ho salvato ma Oggi non cambia»), che confonde più della lentezza. Ma va tenuta **minima** (la stima di d4, 11–16 h,
è larga): un solo involucro attorno a `caricaDati`.

## Compito
1. `app/backend/src/cache-dati.ts` (nuovo): `datiInCache(db, oggi, linea)` → `Dati`. Chiave `linea|oggi`. Revisione =
   un'unica query leggera che cambia a **ogni** scrittura che `caricaDati` legge. Prima verifica (elenca nel
   resoconto) se **tutte** quelle scritture passano dal registro (`logEvent`/`registro`): servizi, lettura in coda
   (`lettura.ts`), casella email, import e sincronizzazione Integra/ponte, comandi di servizio, seed. Se sì, revisione =
   `max(id)` del registro; se no, una revisione composta (es. `max(id)` del registro + `max(aggiornato_il)`/conteggi
   delle tabelle che sfuggono) — la più semplice che sia **corretta**. In più una **scadenza di sicurezza** di 60 s.
   Richieste concorrenti con la stessa chiave mentre si ricarica: **una sola** `caricaDati` (si condivide la Promise).
   Al massimo poche chiavi in memoria (es. le ultime 4).
2. **Mai** dati condivisi mutati: verifica che nessun chiamante modifichi l'oggetto `Dati` restituito (se qualcuno lo
   fa, la cache non si usa lì o si copia solo quella parte). Le operazioni che **scrivono** (chiusure, verifiche,
   abbinamenti: V13, `FOR UPDATE`) **non** usano la cache: leggono dentro la loro transazione come oggi.
3. Usa la cache solo nelle letture pesanti delle pagine: Oggi, Liquidazioni (pagina), Bollettini (elenco), Analisi,
   Pratiche (elenco), se oggi chiamano `caricaDati` intero. I numeri **non** devono cambiare.
4. Misura prima/dopo con `app/backend/test/carico-d3.ts` (10.000 pratiche): `/api/oggi` ripetuta, ritardo del ciclo.
5. **Documentazione** (anche di d4): spec `specifica-crm-provvigioni.md` §19
   - **D-252** (02/12/2026): niente ricarica completa a metà lavoro (link «Scaglioni in vigore» e «Riprova» con
     navigazione del client, errore temporaneo di `/accesso/io` non svuota il guscio, aggiornamento dal vivo salta il
     giro se il precedente è in corso); perché: con il backend lento Ugo vedeva la rotella del guscio per 3–4 s; chi: Ugo;
   - **D-253** (02/12/2026): cache dei dati del motore per revisione (+ scadenza 60 s); perché: con i volumi dell'import
     ogni pagina condivisa ricaricava tutto il database ogni 10 s per scheda (~2–3 s a richiesta) e bloccava il
     processo; a scadenza fissa si sarebbero visti dati vecchi dopo il proprio salvataggio; chi: Ugo/Claude;
   - riga *Perché* nelle sezioni toccate (§16.4 hook `useAggiorna`, sezione architettura/prestazioni), versione in testa;
   - `piano-lavoro-crm.md`: attività nuova con le ore reali **da approvare** (D-252 dentro F7-A33 se piccola);
   - `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep,
  `decobrands_db` → `decobrands_test_m1`): nuova `cache-dati.spec.ts` (stesso risultato di `caricaDati`; dopo una
  scrittura vera — es. nota, verifica, abbinamento, lettura di un documento — la richiesta successiva vede il dato
  nuovo; due richieste insieme = una sola lettura; chiave per linea; scadenza). Poi **tutte** le suite che toccano
  Oggi, liquidazioni, bollettini, analisi, pratiche: 0 KO.
- Browser con `giro.sh` (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_c1 <prova>`): `app_oggi`, `app_liquidazioni`,
  `app_bollettini`, `app_analisi`, `app_pratiche`, `app_flusso`, `app_multiutenza`. 0 KO.

## Regole
- V12, V13, rimandi `// D-253 §19`. Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push,
  niente lettura intera di `.env`. Niente `cd`, niente `/tmp`, niente `&`. Niente migrazioni. Codice minimo, niente
  librerie nuove. Alla fine nessun lavoro in background aperto.
- Skill (strumento `skill`): `nestjs-best-practices`, `performance`, `code-review`, `ponytail-review`, `caveman`;
  caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `strumenti/prove/**`, `specifica-crm-provvigioni.md`,
`piano-lavoro-crm.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-c1-cache-dati.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-c1-cache-dati.md`: scritture verificate e revisione scelta, file:riga, misure
prima/dopo, prove, ore, documentazione.
