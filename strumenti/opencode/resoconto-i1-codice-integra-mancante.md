# Resoconto — i1-codice-integra-mancante

## Causa

«Codice Integra» è vuoto («—») nel dettaglio Cliente/Fornitore **non** perché manca il dato, ma
perché la pagina lo legge dal campo sbagliato. Con la decisione D-224/D-228 il codice di ruolo di
Integra (`cla_codstr`) sta **sulla tabella del ruolo** (`clienti.codice` / `fornitori.codice` /
`agenti.codice`), mentre `codici_esterni` «si riduce» (spec §4.4: resta solo per `sede` e
`vecchio_crm`). L'import `prisma/importa-integra.ts` scrive giusto sul ruolo; l'API
(`src/clienti.ts`, `src/fornitori.ts`) leggeva ancora da `codici_esterni`, che dopo l'import è
vuota → «—».

Verifica in sola lettura su `decobrands_db` (SELECT):

| Cosa | Conteggio |
|---|---|
| `clienti` totali | 701 |
| `clienti` con `codice` vuoto | **0** |
| `fornitori` totali | 116 |
| `fornitori` con `codice` vuoto | **0** |
| `agenti` totali | 21 |
| `codici_esterni` tipo `cliente` | 0 |
| `codici_esterni` tipo `fornitore` | 0 |
| clienti con `codice` ma senza riga `codici_esterni` | 701 |

Esempio reale: `C001911` AZIENDA AGRICOLA GARDEN SHOP DI PASINI VALENTINO ha
`clienti.codice = '01037'` (popolato), ma la pagina mostrava «—» perché l'API lo cercava in
`codici_esterni` (vuota).

## File toccati

- `app/backend/src/clienti.ts`: `elenco()` e `dettaglio()` leggono `codice_integra` da `clienti.codice` (`// D-228 §19`).
- `app/backend/src/fornitori.ts`: `elenco()`, `dettaglio()` e `modifica()` leggono da `fornitori.codice` (`// D-228 §19`).
- Prove: `test/clienti.spec.ts`, `test/fornitori.spec.ts` (codice letto dal ruolo anche senza `codici_esterni`), `test/importa-integra.spec.ts` (ogni cliente/fornitore/agente importato ha il codice e `codici_esterni` resta vuota).

## Riparazione dei dati veri

**Non necessaria**: il codice è già sul ruolo per tutti i soggetti importati (0 vuoti su 701
clienti, 116 fornitori, 21 agenti). Il difetto era solo nel lettore dell'API, ora corretto. Non va
lanciato nessun comando su `decobrands_db`. Query di verifica (sola lettura):

```sql
SELECT count(*) FILTER (WHERE codice IS NULL OR codice = '') AS vuoti, count(*) AS totali FROM clienti;
SELECT count(*) FILTER (WHERE codice IS NULL OR codice = '') AS vuoti, count(*) AS totali FROM fornitori;
SELECT count(*) FILTER (WHERE codice IS NULL OR codice = '') AS vuoti, count(*) AS totali FROM agenti;
```

Atteso: `vuoti = 0` su tutte e tre.

## Prove (0 KO)

- `npx jest test/importa-integra.spec.ts test/integra.spec.ts test/clienti.spec.ts test/fornitori.spec.ts` → 88/88.
- `npm test` (suite completa): **71 suite, 1019 passati, 0 falliti, 1 saltato** (skip preesistente). L'uscita `1` è solo per il warning di teardown preesistente di `connect-pg-simple` («Failed to prune sessions»), non da prove fallite.
- `npx tsc --noEmit` pulito (frontend non toccato).

## Resta aperto (fuori da questo pacchetto)

Stesso tipo di lettura su `codici_esterni` resta in due punti, con sintomo diverso (non il «—»):

1. `src/integra.ts` `identita()`: la sincronizzazione (D-230) cerca il cliente/fornitore in
   `codici_esterni`; dopo l'import massivo non lo trova e **salta** l'aggiornamento dei soggetti
   già importati.
2. `src/anagrafica-integra.ts` `cerca()`: esclude i già importati da `codici_esterni`; dopo l'import
   ripropone come candidati i clienti già presenti.

Da correggere leggendo il codice dal ruolo (come fatto per l'API), con una prova ad hoc.

## Riepilogo

- Causa: l'API leggeva `codice_integra` da `codici_esterni` (vuota dopo D-228), non da `clienti.codice`/`fornitori.codice`.
- Il dato non è mai mancato: 0 vuoti su 701 clienti, 116 fornitori, 21 agenti.
- Fix: `clienti.ts` + `fornitori.ts` leggono dal ruolo; niente riparazione dati.
- Prove: 0 KO (1019/1019 + nuove).
- Resta: `identita()` e `cerca()` leggono ancora `codici_esterni` (sintomo diverso, da pacchetto dedicato).
