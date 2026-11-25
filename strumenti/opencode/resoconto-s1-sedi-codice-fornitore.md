# Resoconto — s1-sedi-codice-fornitore

## Cosa è stato fatto

D-234 (codice del fornitore per sede) e D-235 (sedi pure fuori dall'elenco dei Soggetti), backend +
frontend + documentazione. Modello: DeepSeek V4 pro.

### Dati (D-234)

- Nuova tabella `codici_fornitore` (**fornitore × soggetto**, unica per `(fornitore_id, soggetto_id)`),
  migrazione **additiva** `20261125220000_codice_fornitore_sede`. La sede è un soggetto (D-224), quindi
  il suo codice proprio sta qui; **nessuna** tabella «fornitore × sede» separata.
- Storico: una riga in `modifiche` (entità `sede`, campo `codice_fornitore`) a ogni scrittura/annullamento,
  come per gli altri codici (D-230); evento `crud` nel registro.

### Codice valido e riconoscimento (D-234, V12)

- `app/backend/src/codici-fornitore.ts` (un solo punto): `codiceClienteFornitore` (interscambio valida
  oggi, o l'ultima), `codiceValidoSede` (sede → proprio, altrimenti quello del cliente padrone),
  `sediPerCodice` (codice → sedi, risolte al cliente padrone).
- `proposta.ts` `abbinamentoPerCodice`: dopo l'interscambio, prova anche il codice **proprio di una
  sede** → cliente padrone; più sedi di padroni diversi → resta ambiguo (il confronto indirizzo è D-229).

### API (D-234)

- `GET /clienti/:id/sedi` — sedi del cliente con `codici` per fornitore (proprio o «ereditato dal cliente»).
- `PUT /clienti/:id/sedi/:sid/codice-fornitore` — scrive o annulla (codice vuoto/null) il codice, V13
  (una transazione: `codici_fornitore` + `modifiche` + registro). Permessi `dati.modifica`, come il
  codice del cliente.

### Pagine (D-235)

- Soggetti: nuovo segmento **«Sedi»**; le sedi pure (master di destinazione senza ruolo) escono da
  Tutti/Clienti/Fornitori/Subagenti/Non attivi, conteggi dal vivo (D-23).
- Clienti → scheda Sedi: colonna **«Codice fornitore»** (proprio in grassetto, «ereditato» tenue) e
  azione per impostare/annullare il codice di una sede.

## File toccati

- `app/backend/prisma/schema.prisma`, `migrations/20261125220000_codice_fornitore_sede/migration.sql`
- `app/backend/src/codici-fornitore.ts` (nuovo), `clienti.ts`, `proposta.ts`, `soggetti.ts`
- `app/backend/test/svuota.ts` (+ `codici_fornitore` nel TRUNCATE), `codice-fornitore-sede.spec.ts` (nuovo),
  `soggetti.spec.ts`, `linee-p5.spec.ts` (conteggi/segmento aggiornati)
- `app/frontend/app/(app)/clienti/VistaClienti.tsx`, `soggetti/VistaSoggetti.tsx`
- documentazione: `specifica-crm-provvigioni.md` (§19 D-234/D-235, D-227 «cambiata da D-234», versione 9.14,
  §7.6), `specifica-anagrafica-integra.md` (§4.3, §4.5, *Perché*), `app/frontend/lib/guida.ts`,
  `prototipo-alternativo/assets/guida.js`, `piano-lavoro-crm.md` (pacchetto S1, 6 h da approvare)

## Migrazione

Sì, **additiva**: `codici_fornitore`. Applicata su `decobrands_test` con `prisma migrate deploy`.
Su `decobrands_db` la applica Claude Code (come da pacchetto).

## Prove (0 KO)

- `test/codice-fornitore-sede.spec.ts` (6 prove): codice proprio, eredità dal padrone, riconoscimento
  dal documento, due sedi con lo stesso codice → ambiguo, annullamento, segmento Sedi.
- `test/soggetti.spec.ts`, `test/clienti.spec.ts`, `test/linee-p5.spec.ts`, `test/linee.spec.ts`,
  `test/linee-p3.spec.ts`, `test/integra.spec.ts`, `test/importa-integra.spec.ts`,
  `test/proposta.spec.ts`, `test/riconoscimento-furbo.spec.ts`, `test/riconosciuto-coerente.spec.ts`:
  tutte verdi (su `decobrands_test`).
- `npx tsc --noEmit` pulito in backend e frontend.

## Punti per Ugo

1. **D-227 non è ancora in codice**: il «codice del fornitore» vive ancora in `interscambio.codice_cliente_fornitore`
   (P7 non fatto). Per D-234 ho creato la struttura `codici_fornitore` (fornitore × soggetto) solo per la
   **sede**, tenendo il codice del cliente padrone in `interscambio`. La catena «sede → cliente → soggetto»
   del padrone ha oggi **due** livelli reali (sede, poi interscambio del cliente); il livello «soggetto»
   del padrone arriverà con P7.
2. **«Due sedi con lo stesso codice → confronto indirizzo»**: non c'è ancora un campo «indirizzo di
   spedizione» letto dai documenti (D-229/F6). Quando più sedi di padroni diversi condividono il codice,
   il riconoscimento **non abbina** e resta ambiguo (candidati), comportamento registrato nella prova.
   Il confronto indirizzo arriva con D-229.
3. **Ore**: pacchetto S1 stimato 6 h **da approvare** in `piano-lavoro-crm.md` §10.3.

## Riepilogo

Codice del fornitore per sede (tabella `codici_fornitore` fornitore × soggetto, eredità dal padrone,
riconoscimento aggiornato), sedi pure fuori dall'elenco Soggetti (segmento «Sedi»), scheda Sedi del
cliente con codice per sede. Migrazione additiva, prove 0 KO, documentazione e piano aggiornati.
