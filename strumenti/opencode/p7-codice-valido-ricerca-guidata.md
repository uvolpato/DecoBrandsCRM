# Pacchetto `p7-codice-valido-ricerca-guidata` — codice del fornitore sul soggetto e ricerca guidata del cliente

Modello: DeepSeek V4 pro (riconoscimento, anagrafica, migrazione). Backend + frontend + documentazione.
**Ore approvate da Ugo il 26/11/2026** (P7 8 h, e anche P8 8 h e P5 8 h): segnalo nel piano §10.3 e nel
preventivo (riga V, totali approvate/da approvare, testa), `python strumenti/genera-pagine-doc.py`.

## Leggi prima
`specifica-anagrafica-integra.md` §4.5 (D-227), §4.7 (D-229), §7 riga P7; `specifica-crm-provvigioni.md`
§19 D-227, D-229, **D-234** (codice per sede, fatto con S1: `app/backend/src/codici-fornitore.ts`, tabella
`codici_fornitore` fornitore × soggetto) e D-235. Resoconto `strumenti/opencode/resoconto-s1-sedi-codice-fornitore.md`
(«Punti per Ugo» 1 e 2: sono il lavoro di questo pacchetto).
graphify: `graphify query "codice del fornitore cliente soggetto eredita"`, `graphify query "riconoscimento cliente documento indirizzo"`.

## Compito
1. **Codice sul soggetto (D-227)**: oggi il codice del cliente presso il fornitore sta in
   `interscambio.codice_cliente_fornitore`. Portalo sul **soggetto** per fornitore riusando `codici_fornitore`
   (fornitore × soggetto, già usata per le sedi): una sola struttura. Catena del codice valido, **un solo
   punto** in `codici-fornitore.ts` (V12): sede → cliente → soggetto del padrone. Cambio del codice sul
   cliente con storico (`modifiche`, D-230) e registro (D-31). Migrazione **additiva** con copia dei codici
   esistenti da `interscambio` (non cancellare la colonna: segnala nel resoconto se va tolta dopo), con `--prova`
   o conteggi; provala su `decobrands_test`. Su `decobrands_db` la applica Claude Code.
2. **Lettura degli indirizzi (D-229)**: lo schema di lettura dei documenti prende indirizzo di
   fatturazione/sede legale e di **spedizione** (guarda F6, schema campi della lettura). Il riconoscimento usa
   l'ordine dei segnali: codice → P.IVA → indirizzo → ragione sociale → CAP+città. Due sedi con lo stesso
   codice → decide l'indirizzo di spedizione (oggi restano ambigue, S1 punto 2).
3. **Ricerca guidata**: campo unico di ricerca con risultati cliente → sede (con indirizzo); scelta
   registrata e ricordata per i documenti successivi dello stesso fornitore/codice. Componenti esistenti
   (`CampoRicerca`/`RicercaEntita`), niente CSS nuovo se non serve; chiavi per id (regola 33).
4. **Documentazione**: §19 D-227/D-229 aggiornate (stato: fatto), *Perché* invariati o rifiniti, guida
   (`app/frontend/lib/guida.ts`, `prototipo-alternativo/assets/guida.js`), versione in testa.

## Regole
V12, V13 (`SELECT … FOR UPDATE` sulle scelte). Integra vero mai, ponte vero mai, `decobrands_db` solo
`SELECT` (URL con `grep` come `giro.sh`). Niente `cd`, `/tmp`, `&`, `.env` letto. Niente `next dev` né
giro nel browser; non toccare 8001/8002. `graphify update .` dopo.

## Prove (0 KO, db `decobrands_test`)
Codice sul soggetto ereditato dal cliente e dalla sede; cambio con storico; migrazione dei codici esistenti
(conteggio uguale); documento con codice ambiguo risolto dall'indirizzo di spedizione; scelta ricordata.
Regressione: `npm test` completo; `tsc` del frontend.

## Skill (strumento `skill`)
`owasp-security`, `postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p7-codice-valido-ricerca-guidata.md`: migrazione (conteggi su `decobrands_db`
in sola lettura), file, API, prove, punti per Ugo. Riepilogo ≤ 8 righe.
