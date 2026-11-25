# Resoconto — `f1-fornitori-abilitati` (D-236)

Solo i fornitori abilitati alla linea entrano nella gestione delle agenzie.
Esecutore: DeepSeek V4 pro (OpenCode). Nessun commit né push.

## Forma del flag (scelta da confermare)

Due colonne booleane sul ruolo `fornitori`: **`abilitato_rappresentanza`** e
**`abilitato_distribuzione`**, entrambe `DEFAULT false`.

Motivazione: le altre impostazioni del fornitore già presenti (giorni, tipo di provvigione,
raggruppamento, scaglioni esatti) stanno direttamente sul ruolo `fornitori`; le tabelle per linea
(`provvigioni_scaglioni.linea`, `bollettini_testata.linea`, …) sono per **fatti** a più righe, non
per un on/off. Con due sole linee fisse (D-226) una tabella di legame fornitore×linea sarebbe un
join in più senza bisogno. È un dato **nostro** (non di Integra): la sincronizzazione D-230 non lo
tocca.

## Migrazione e conteggi

Migrazione `20261125230000_fornitori_abilitati` (additiva):
- due colonne booleane `NOT NULL DEFAULT false`;
- backfill: `abilitato_rappresentanza = true` per i fornitori presenti in pratiche, documenti in
  arrivo, bollettini, scaglioni, eccezioni o agenzie; `abilitato_distribuzione` nessuno;
- una riga nel registro (D-31, `crud.update`, entità fornitore, utente null = Sistema) con il
  numero di abilitati.

Provata su `decobrands_test` (migrate deploy + seed + suite). Su `decobrands_db` **solo SELECT**
(`node -e` + `pg`, workdir `app/backend`, connessione costruita senza stampare il `.env`):

- `fornitori` totali **116** (tutti `attivo`);
- fornitori con dati (pratiche/documenti/bollettini/scaglioni/eccezioni/agenzie): **0** → la
  migrazione abiliterebbe **0** fornitori alla Rappresentanza (default sicuro: nessuno ha ancora
  dati, l'operatore abilita a mano in Fornitori).

## Punti filtrati (un solo punto: `fornitoreAbilitato()` in `motore/dati.ts`)

- **Documenti**: in `propostaDocumento` l'ordine di un fornitore non abilitato dà l'esito
  `fornitore_non_abilitato` (con id, nome e linea) e non apre la pratica; il **doppione** di un
  ordine già registrato resta visibile (non crea niente). In `nuovaPratica` (documenti.ts) il
  controllo è **duro** (V12, fornitore bloccato `FOR UPDATE`): `ConflictException` «Fornitore non
  abilitato alla Rappresentanza: abilitalo in Fornitori prima di creare la pratica». Abilitando il
  fornitore il documento si riprende come un normale documento in attesa (la proposta si ricalcola,
  niente rilettura).
- **Caricamento a mano** (`POST /api/documenti/:id/abbina` con tipo ordine): stesso rifiuto 409.
- **Bollettini attesi** (matrice, raw SQL) e **mesiBollettini** di Oggi: `AND f.abilitato_<linea>`.
- **Solleciti, Liquidazioni, Analisi, Oggi**: `caricaDati()` carica solo i fornitori abilitati **e i
  loro fatti** (pratiche, bollettini, scaglioni, eccezioni, agenzie, agenti).
- **Elenchi e ricerca fornitore**: `GET /api/fornitori` restituisce i due flag; nuovo parametro
  `?solo_abilitati=1` per la ricerca (entità `fornitore` filtra per la linea del contesto).

## Storico dei fornitori disabilitati dopo

Il filtro sta solo in `caricaDati` (viste di periodo) e nelle due query SQL degli elenchi. Il
dettaglio usa `caricaDatiPratica`/`caricaDatiBollettino`, che **non** filtrano: pratica, bollettino
e liquidazione chiusa di un fornitore disabilitato restano leggibili (provato). Le fotografie delle
liquidazioni chiuse risolvono i nomi dal `Dati` caricato: per un fornitore disabilitato il nome può
restare vuoto nella sola vista della liquidazione (caso raro, i numeri restano). Registrare un
documento su una pratica già aperta di un fornitore disabilitato resta possibile: si blocca solo la
creazione di pratiche nuove.

## Prove (jest, db `decobrands_test`)

Tutte le suite verdi, **0 KO**. Gruppi eseguiti (maxWorkers 1, a gruppi come da regola Windows):

- `fornitori-abilitati` (nuova): 6 prove — fornitore non abilitato non apre la pratica (esito
  `fornitore_non_abilitato`), abilitazione → esito cambia; `caricaDati` solo abilitati; storico
  leggibile; elenco `solo_abilitati`; `abbina` 409 → abilitazione → 201.
- documenti/documenti-lettura/documenti-pratica/documenti-sostituiti/lettura/riconoscimento-*/numero-ordine-fornitore/ordine-aggiornato/primo-documento-conferma/clienti/storico/correzione/sistema-dati: 16 suite, 295 prove.
- fornitori/proposta/direzione-030/linee*/oggi/bollettino*/liquidazioni/analisi: 200 prove.
- incassi/pratiche/motore*/percentuali/seed/soggetti/vincoli/subagenti/permessi/utenti/superutente/registro*/eventi/sistema/avvio/versione: 19 suite, 266 prove.
- scaglioni*/raggruppamento*/sconto-medio/valori-congelati*/righe-nota-credito/pratica-elimina-annulla/agenzia-senza-subagente/codice-fornitore-sede/bollettino-quota/casella/coda/impostazioni/integra/anagrafica-integra/importa-integra/lettore/documenti-lentezza/posta-modello/profilo/prototipo/rilettura-mirata/scartati/accesso: 26 suite, 271 prove.
- bollettini/carica-limite/pd1-articoli-giacenze: 19 prove.

Adattati i fixture dei test (fornitori creati nei test ora `abilitato_rappresentanza: true`, le due
suite `linee-p3`/`linee-p5` anche `abilitato_distribuzione: true` perché provano entrambe le linee).
`tsc --noEmit` pulito su backend e frontend. `graphify update .` eseguito.

## Skill caricate e rilievi

- `postgresql-code-review` (prima della migrazione): nessun anti-pattern. ADD COLUMN con DEFAULT
  (niente riscrittura), backfill con `WHERE id IN (SELECT … UNION …)`, registro con
  `jsonb_build_object`. Colonne booleane senza CHECK (corretto); niente indice parziale ora (tabella
  piccola, YAGNI).
- `owasp-security` (permessi/API/input): nessun rilievo. `solo_abilitati` validato
  (`@Type(() => Boolean)`), nome colonna nel SQL da allowlist fissa (`colonnaAbilitato`), controllo
  server-side in transazione (V12), messaggio senza input utente, stesso `@Richiede('dati.condizioni')`
  della modifica fornitore.
- `code-review` (correttezza): un solo rilievo minore — `propostaDocumento` fa una `findUnique` in
  più per il flag e una per il nome (accettabile, la proposta già fa molte query). Nessun N+1 né
  errore di logica.
- `ponytail-review`: `fornitoreAbilitato`/`colonnaAbilitato`/`nomeLinea` sono l'unico punto; niente
  da tagliare. Lean, ship.

## Scelte da confermare con Ugo

1. **Forma del flag**: due colonne booleane sul ruolo `fornitori` (non una tabella fornitore×linea).
2. **Backfill**: anche `provvigioni_eccezioni` (oltre a scaglioni) conta come «ha dati»; su
   `decobrands_db` il risultato è comunque 0 (nessun fornitore ha ancora dati).
3. **Semantica**: si blocca solo la **creazione** di pratiche nuove; registrare documenti su pratiche
   già aperte di un fornitore disabilitato resta possibile (per chiudere il lavoro in corso).
4. **Ricerca fornitore**: filtra per la linea del contesto (predefinito Rappresentanza); quando la
   Distribuzione sarà attiva, i campi di ricerca dei documenti andranno legati alla linea.
5. Ore: pacchetto `f1-fornitori-abilitati` in `piano-lavoro-crm.md` §10.3, **6 h da approvare**.
