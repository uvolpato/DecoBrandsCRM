# Pacchetto `f1-fornitori-abilitati` — solo i fornitori abilitati entrano nella gestione delle agenzie

Modello: DeepSeek V4 pro (anagrafica, documenti, bollettini, migrazione, molte pagine). Backend + frontend +
documentazione. Parte dopo `i1b-identita-dal-ruolo`.

## Decisione di Ugo (25/11/2026) — D-236
«Non tutti i fornitori rientrano nella gestione delle agenzie: metti un flag sulla nostra anagrafica per
abilitarli. Se non sono abilitati non possono avere documenti caricati (se arriva un documento con un
fornitore non abilitato dice di andare ad abilitarlo prima di creare la pratica). Nei bollettini e in tutta
l'app vedo solo fornitori abilitati alla rappresentanza.»
Perché: i fornitori arrivano tutti da Integra (116), ma solo una parte è rappresentata da Decobrands; gli
altri sporcano elenchi, filtri, bollettini attesi e solleciti.

## Scelte (di Claude, da confermare con Ugo; scrivile nel resoconto)
- Il flag è **per linea** (D-226): `abilitato` sul legame fornitore × linea, o due campi sul ruolo
  `fornitori` (`abilitato_rappresentanza`, `abilitato_distribuzione`): scegli la forma più semplice coerente
  con come oggi le altre impostazioni per linea sono salvate (guarda `provvigioni_scaglioni.linea`,
  bollettini per linea). È un dato **nostro** (non di Integra): la sincronizzazione D-230 non lo tocca.
- Valore iniziale nella migrazione: abilitati alla Rappresentanza i fornitori che hanno già pratiche,
  documenti, bollettini, scaglioni o agenzie; gli altri no. Distribuzione: nessuno abilitato. Conta nel
  resoconto quanti risultano abilitati su `decobrands_db` (solo `SELECT`).

## Compito
1. **Dati**: migrazione additiva con default sicuro; storico della modifica nel registro unico (D-31) con
   chi e quando.
2. **Backend (V12)**: un solo punto che dice «fornitore abilitato alla linea X». Lo usano:
   - documenti: un documento il cui fornitore riconosciuto non è abilitato **non crea la pratica** e resta
     in attesa con il messaggio «Fornitore non abilitato alla <linea>: abilitalo in Fornitori prima di
     creare la pratica» (con link al fornitore); quando lo si abilita, il documento si può riprendere
     (stesso flusso di un documento in attesa, niente rilettura);
   - caricamento a mano: se il fornitore scelto non è abilitato, rifiuto con lo stesso messaggio;
   - bollettini attesi, solleciti, liquidazioni, Analisi, Oggi, elenchi e campi di ricerca del fornitore
     (`entita` fornitore): solo abilitati alla linea scelta. I dati storici di un fornitore disabilitato
     dopo restano leggibili (pratiche e liquidazioni chiuse non spariscono): scrivi come l'hai gestito.
   - API per abilitare/disabilitare (permesso come la modifica del fornitore, `@Richiede` invariato; V13).
3. **Frontend**: Fornitori → interruttore «Abilitato alla Rappresentanza / Distribuzione» nel dettaglio;
   nell'elenco Fornitori segmento «Abilitati / Non abilitati» con conteggi dal vivo (D-23), default
   «Abilitati». Documenti: il caso «fornitore non abilitato» si vede con il messaggio e il link.
4. **Documentazione**: §19 D-236 (decisione, perché, chi, dove), *Perché* nella sezione Fornitori e
   Documenti della spec, guida (`app/frontend/lib/guida.ts`, `prototipo-alternativo/assets/guida.js`),
   `piano-lavoro-crm.md` (attività nuova, ore **da approvare**), versione in testa;
   `python strumenti/genera-pagine-doc.py`.

## Regole
V12, V13. Integra vero mai, ponte vero mai, `decobrands_db` solo `SELECT` (URL con `grep` come `giro.sh`).
Migrazione: la scrivi e la provi su `decobrands_test`; su `decobrands_db` la applica Claude Code.
Niente `cd`, `/tmp`, `&`, `.env` letto direttamente. Niente `next dev` né giro nel browser; non toccare
8001/8002. Chiavi React per id (regola 33). `graphify update .` dopo.

## Prove (0 KO)
`npm test` (db `decobrands_test`): documento di fornitore non abilitato → niente pratica, messaggio;
abilitazione → il documento crea la pratica; caricamento a mano rifiutato; bollettini attesi/solleciti
senza i non abilitati; elenco fornitori e ricerca filtrati; storico di un fornitore disabilitato ancora
leggibile. `tsc` del frontend.

## Skill (strumento `skill`)
`owasp-security`, `code-review`, `ponytail-review`, `postgresql-code-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-f1-fornitori-abilitati.md`: forma del flag, migrazione e conteggi, punti
filtrati, prove, scelte da confermare. Riepilogo ≤ 8 righe.
