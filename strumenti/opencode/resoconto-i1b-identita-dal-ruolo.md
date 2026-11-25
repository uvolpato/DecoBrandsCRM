# Resoconto — pacchetto `i1b-identita-dal-ruolo`

Modello: DeepSeek V4 pro. Skill caricate: `code-review`, `ponytail-review` (le sole rilevanti:
nessun SQL a mano, nessuna rotta/auth/input toccati). Segue `i1` (commit `d068bc3`).

**Controlli:** `code-review` → nessun rilievo critico (query Prisma parametrizzate, nessun N+1
nuovo, `codice` letto con `findFirst` perché non unico); `ponytail-review` → `Lean already. Ship.`

## I due punti corretti (D-228 §19)

1. `app/backend/src/integra.ts` — `identita()`: cercava in `codici_esterni`; ora legge il codice
   dal ruolo (`clienti.codice` / `fornitori.codice`). La sincronizzazione non salta più i soggetti
   già importati.
2. `app/backend/src/anagrafica-integra.ts` — `cerca()`: escludeva i già importati guardando
   `codici_esterni`; ora guarda `clienti.codice` / `fornitori.codice`. Non ripropone più come
   candidati clienti/fornitori già presenti.

## Altri usi di `codici_esterni` con tipo cliente/fornitore (trovati e corretti)

In `src/` non c'erano usi con tipo `agente`/`subagente` (gli agenti hanno sempre letto/scritto
`agenti.codice`, D-225). Restavano in `app/backend/src/anagrafica-integra.ts`:

- `importa()` — `registraCodice()`: scriveva `codici_esterni` + `clienti.codice`; ora scrive solo
  il ruolo. Il controllo C5 (doppione) legge `clienti.codice` / `fornitori.codice` invece di
  `codici_esterni`.
- `importa()` — `esistente`: cercava il codice in `codici_esterni`; ora cerca nel ruolo
  (`findFirst` su `codice`, che non è unico).
- `importa()` — le due `codici_esterni.create` dopo la creazione del cliente/fornitore: rimosse
  (il codice è già sul ruolo).

`prisma/seed/00-base.ts` scriveva 5 righe `codici_esterni` tipo cliente/fornitore: rimosse; il
guard in `prisma/seed.ts` ora controlla `fornitori.codice = 'F00031'` (non più `codici_esterni`).

Restano validi, come da §4.4, solo `sede` e `vecchio_crm` (non toccati).

## Conteggi su `decobrands_db` (solo `SELECT`, `node -e` + `pg`, workdir `app/backend`)

Connessione costruita dentro il comando senza stampare `.env`. Oggi, dopo l'import massivo:

- `clienti` 701, `fornitori` 116 (tutti con `codice`);
- `codici_esterni` tipo cliente 0, tipo fornitore 0;
- la sincronizzazione oggi salterebbe **701 clienti + 116 fornitori = 817 soggetti**;
- `cerca()` riproporrebbe gli stessi 817 come candidati.

## Prove (jest, db `decobrands_test`, 0 KO)

- `integra` (59) — inclusa la riga riletta per l'anomalia `integra.riga` (adattata: l'identità
  rotta via `codici_esterni` non esiste più per costruzione, si verifica il meccanismo di rilettura
  con un'anomalia aperta e un `modificato_il` fuori finestra);
- `anagrafica-integra` (idempotenza, R1-04 ruolo senza codice, cerca che non ripropone i già
  importati);
- `importa-integra` (l'import massivo resta a `codici_esterni` = 0);
- `clienti`, `fornitori` (codice dal ruolo), `seed`, `soggetti`, `vincoli`.

Totale: 185 prove, 0 KO. `tsc --noEmit` pulito. `graphify update .` eseguito.

## Riepilogo

1. `identita()` e `cerca()` leggono il codice dal ruolo (`clienti.codice`/`fornitori.codice`), non da `codici_esterni`.
2. `importa()` non scrive più `codici_esterni` per cliente/fornitore; il seed idem.
3. `codici_esterni` resta solo per `sede` e `vecchio_crm` (§4.4).
4. Oggi si sarebbero saltati 817 soggetti (701 clienti + 116 fornitori) e riproposti altrettanti candidati.
5. Prove 185/185 OK; `tsc` pulito.
