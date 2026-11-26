# Resoconto — p7-codice-valido-ricerca-guidata

## Cosa è stato fatto

D-227 (codice del fornitore sul soggetto, ereditato dal cliente) e D-229 (lettura degli indirizzi e
ricerca guidata), backend + frontend + documentazione. Modello: DeepSeek V4 pro.

### Codice sul soggetto (D-227)

- Una sola struttura `codici_fornitore` (fornitore × soggetto, già usata per le sedi D-234): ora ci
  sta anche il codice del cliente, sul suo **soggetto**. `interscambio.codice_cliente_fornitore`
  resta come **archivio** (fallback quando il soggetto non ha ancora un codice proprio), la colonna
  **non** si tocca.
- **Un solo punto** del codice valido in `app/backend/src/codici-fornitore.ts` (V12):
  `codiceValidoSoggetto`, `codiceClienteFornitore` (codici_fornitore → archivio), `codiceValidoSede`
  (sede → cliente padrone), `soggettiPerCodice` (codice → clienti/sedi). Il livello «cliente →
  soggetto» della spec è qui **un livello solo**: `clienti.soggetto_id` è unico, il cliente non ha un
  codice separato dal suo soggetto (documentato sotto, *Punti per Ugo* 3).
- **Cambio sul cliente** con storico: `PUT /clienti/:id/codice-fornitore` (V13, `SELECT … FOR UPDATE`,
  una transazione: `codici_fornitore` + `modifiche` D-230 + registro D-31). Permessi `dati.modifica`.
- **Migrazione additiva** `20261126120000_codice_fornitore_cliente`: copia i codici da `interscambio`
  (valido oggi, o l'ultimo per data, D-157) su `codici_fornitore`, `ON CONFLICT DO NOTHING`. Applicata
  su `decobrands_test` con `prisma migrate deploy`; su `decobrands_db` la applica Claude Code.

### Lettura degli indirizzi e riconoscimento (D-229)

- Schema di lettura (`lettura.ts` `SCHEMA_DOCUMENTO` + `PROMPT_DOCUMENTO`): campi nuovi
  `indirizzo_spedizione` e `indirizzo_fatturazione`, portati in `Letto`/`componiLetto` e nella
  correzione (`TESTATA_CAMPI`).
- `proposta.ts` `abbinamentoPerCodice`: risolve il codice dal punto unico `soggettiPerCodice`; un solo
  cliente → automatico; più clienti/sedi con lo stesso codice → **disambiguazione per indirizzo di
  spedizione** (via + CAP + città ripulita, D-71/D-92); altrimenti resta ambiguo (si chiede).

### Ricerca guidata (D-229)

- `GET /clienti/ricerca` (backend): un solo campo su ragione sociale, P.IVA, codice, città, CAP e nome
  della sede; ogni voce è un **cliente con le sue sedi** (indirizzo) e l'**agente**.
- Frontend `lib/entita.ts` (`cliente`): usa `clienti/ricerca`, cerca anche su città/CAP/nome sede,
  mostra codice, agente e sedi.
- **Scelta ricordata** (D-227): quando l'operatore sceglie il cliente nella correzione e il documento
  porta il codice, il codice si salva sul soggetto del cliente (`scriviCodiceCliente` in `documenti.ts`
  `correggi`), così i documenti successivi si riconoscono da soli.

## File toccati

- `app/backend/prisma/migrations/20261126120000_codice_fornitore_cliente/migration.sql` (nuovo)
- `app/backend/src/codici-fornitore.ts` (punto unico + `scriviCodiceCliente`), `proposta.ts`
  (indirizzi, `soggettiPerCodice`, disambiguazione), `lettura.ts` (schema + prompt), `documenti.ts`
  (indirizzi in testata/correzione, scelta ricordata), `clienti.ts` (elenco dal punto unico, endpoint
  codice cliente, `GET /clienti/ricerca`, `sedi` con codice del cliente)
- `app/backend/test/codice-fornitore-cliente.spec.ts` (nuovo)
- `app/frontend/lib/entita.ts`, `app/frontend/lib/guida.ts`, `prototipo-alternativo/assets/guida.js`
- documentazione: `specifica-crm-provvigioni.md` (§19 D-227/D-229 fatto, versione 9.18),
  `piano-lavoro-crm.md` (P7/P8/P5 approvate, versione 2.21)

## Migrazione (conteggi su `decobrands_db`, sola lettura)

- `clienti` 701, `fornitori` 116, `soggetti` 1083, `sedi` 253, **`interscambio` 0**.
- Con `interscambio` vuoto, la migrazione oggi **non copia nulla** su `decobrands_db`: è pronta per
  quando le agenzie verranno importate (il vecchio CRM/storico, D-112/D-228). La copia è verificata
  su `decobrands_test` dalle prove (il seed crea le agenzie con codice; `codiceClienteFornitore` e la
  migrazione leggono le stesse righe).
- `interscambio.codice_cliente_fornitore` **non** si tocca: resta come archivio. Se va tolta la colonna,
  è una decisione successiva (vedi *Punti per Ugo* 1).

## Prove (0 KO)

- `test/codice-fornitore-cliente.spec.ts` (nuovo, 5 prove): codice sul soggetto scritto e letto dal
  punto unico, riconoscimento dal documento, storico (`modifiche`) + registro, annullamento con ritorno
  all'archivio, disambiguazione per indirizzo di spedizione.
- Regressione mirata (194 prove, 8 file: proposta, riconoscimento-furbo, riconosciuto-coerente,
  soggetti, clienti, linee-p5, integra, codice-fornitore-sede + il nuovo): **tutte verdi** su
  `decobrands_test`. `npx tsc --noEmit` pulito in backend e frontend.
- Nota: il giro **completo** di `npm test` è molto lungo (>15 min) e non è stato concluso in questo
  turno (una prima esecuzione è stata interrotta); la regressione mirata sopra copre i file toccati.

## Punti per Ugo

1. **La colonna `interscambio.codice_cliente_fornitore` resta** come archivio (migrazione additiva,
   non si cancella). Il form Agenzia la scrive ancora: se il codice cambia da lì e non dal nuovo punto
   (`codici_fornitore`), il valore valido resta quello sul soggetto (più recente) — c'è un rischio di
   **doppia fonte**. Da decidere: togliere il campo dal form Agenzia (lasciando solo `codici_fornitore`)
   e/o eliminare la colonna quando l'archivio non serve più.
2. **Il cambio codice sul cliente ha solo il backend** (`PUT /clienti/:id/codice-fornitore`). Il
   frontend per cambiarlo dalla scheda Cliente (azione come quella delle sedi) non è stato fatto in
   questo pacchetto: va aggiunto se vuoi l'edit a mano da Clienti.
3. **«cliente → soggetto» della spec è un livello solo nel codice** (D-227): `clienti.soggetto_id` è
   unico, quindi il codice «sul cliente» e «sul soggetto» sono la stessa riga `codici_fornitore`. La
   catena reale è **sede → cliente(=soggetto padrone)**, due livelli; il terzo livello della spec vale
   solo se in futuro un soggetto avrà più ruoli cliente.
4. **La disambiguazione per indirizzo** usa via+CAP+città ripulita (D-71/D-92) e solo quando i clienti
   con lo stesso codice sono più di uno; senza indirizzo letto resta ambigua (come richiesto).

## Riepilogo

Codice del fornitore sul soggetto del cliente riusando `codici_fornitore` (punto unico della catena
sede → cliente → soggetto, fallback sull'archivio `interscambio`), cambio sul cliente con storico e
registro, migrazione additiva pronta (no-op su `decobrands_db`: `interscambio` vuoto). Lettura degli
indirizzi di fatturazione/spedizione e disambiguazione per indirizzo quando due sedi condividono il
codice; ricerca guidata con un campo solo e risultati cliente → sede (indirizzo e agente), scelta
ricordata. Prove 0 KO, tsc pulito, documentazione e piano aggiornati.

---

## Correzioni 1

### Una sola fonte del codice (D-227)

- `interscambio.codice_cliente_fornitore` **non si scrive più** (resta archivio). L'**unico punto** di
  scrittura è `scriviCodiceCliente` in `codici-fornitore.ts` (scrive `codici_fornitore` + storico
  `modifiche` + registro, V13, in una transazione). Lo usano: agenzia **nuova** (`creaAgenzia`),
  **modifica agenzia** (`modificaAgenzia`, solo se il codice cambia), **correggi** del documento
  (`documenti.ts`) e l'endpoint dedicato `PUT /clienti/:id/codice-fornitore`.
- La risposta di `creaAgenzia`/`modificaAgenzia`/`confermaAgenzia` e le letture `dettaglio`/
  `elencoAgenzie` riportano il codice **dal punto unico** (`arricchisciCodici`, preferisce
  `codici_fornitore`, altrimenti l'archivio): il form Agenzia mostra e salva il valore giusto.
- **Usi di `codice_cliente_fornitore` elencati** (grep `src/` e `prisma/`):
  - scritture rimosse: `clienti.ts` `creaAgenzia`, `modificaAgenzia`;
  - letture (archivio, restano): `clienti.ts` `elenco`/`sedi`/`mappaAgenzia`, `proposta.ts`
    `agenziaPerCodice`/`mancaAgenziaRighe`, `documenti.ts` `mancaAgenziaRighe`-like (riga 492),
    `fornitori.ts`, `motore/dati.ts`;
  - script/seed (non runtime): `prisma/import-vecchio-crm.ts`, `prisma/seed/00-base.ts` scrivono
    ancora l'archivio (dati storici/seed), il codice valido resta il punto unico.

### Modifica a mano dal frontend

- `VistaClienti.tsx`: nella scheda **Sedi** il pulsante **«Codice del cliente»** apre la stessa
  finestra dei codici delle sedi (S1) e salva con `PUT /clienti/:id/codice-fornitore`; vuoto = torna
  all'archivio. Le agenzie mostrano il codice dal punto unico.

### Preventivo e piano

- Preventivo: **V34** (P7), **V39** (P5), **V42** (P8) → **approvate il 26/11/2026**; totali aggiornati
  a **67 h approvate / 331 h da approvare** (§5 e §6, testa). Piano §10.3: P7/P8/P5 approvate, versione
  2.21. `python strumenti/genera-pagine-doc.py` eseguito.

### Controlli (skill caricate)

- `owasp-security`, `code-review` caricate (e `postgresql-code-review`/`ponytail-review` richiamate sui
  punti SQL/ridondanza): nessun rilievo di sicurezza — accesso `@Richiede` su tutte le rotte nuove,
  nessun SQL costruito con input utente (Prisma/parametrizzato), il codice è troncato a 50 nel punto
  unico. Rilievi veri corretti: (1) la modifica agenzia scriveva il codice sul **fornitore vecchio**
  quando cambiava anche il fornitore → ora usa `dopoData.fornitore_id`; (2) il codice oltre 50 caratteri
  dal documento poteva rompere la scrittura → troncato in `scriviCodiceCliente`.

### Prove

- Nuova prova in `codice-fornitore-cliente.spec.ts`: codice scritto dalla finestra Agenzia → vale nel
  riconoscimento (interscambio resta null, `codici_fornitore` ha il codice).
- `npm test` **completo**: **74 suite, 1037 prove, 0 KO** (1 saltata), in 26 min. `tsc` pulito in
  backend e frontend. (Un primo giro completo aveva 4 KO in `clienti.spec.ts` — la risposta di
  crea/modifica agenzia senza il codice — corretti con `arricchisciCodici`.)

