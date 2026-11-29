# Resoconto j1 — la prova jest completa non arriva in fondo (TRUNCATE di `svuota.ts`)

## Causa trovata

`svuota()` lanciava `ALTER TABLE registro DISABLE TRIGGER`, `TRUNCATE … RESTART IDENTITY CASCADE`,
`ENABLE TRIGGER` e `ALTER SEQUENCE` come **comandi separati in autocommit sul pool di Prisma**: ognuno
poteva andare su una **connessione diversa**. `ALTER TABLE` e `TRUNCATE` prendono lock ACCESS
EXCLUSIVE su `registro` e sulle 33 tabelle; con un'altra connessione della stessa prova (un
`$transaction` non ancora chiuso, una sessione da salvare, l'app Nest della prova precedente non
ancora spenta) i comandi si accodano su connessioni diverse e si incrociano → deadlock 40P01 o attesa
oltre 30 s, con i `beforeEach` che si accodano e «require after the Jest environment has been torn
down» (stack in `svuota.ts`).

Verifica sul database di prova `decobrands_test_j1`: durante il giro si vedono in `pg_stat_activity`
una connessione in `idle in transaction` (transazione aperta che tiene i lock) e TRUNCATE in attesa;
`pg_locks` mostra lock ACCESS EXCLUSIVE su `registro`. Il TRUNCATE sano dura ~200 ms (wait_event
`DataFileImmediateSync`, il fsync dei file su Windows), non 30 s: i 30 s sono l'attesa del lock.

## Correzione

`app/backend/test/svuota.ts`: DISABLE + TRUNCATE + ENABLE + sequenza in **una sola transazione**
(`db.$transaction`, una sola connessione) con `SET LOCAL lock_timeout = '5s'` in testa: un lock aperto
fa fallire subito lo svuotamento con un messaggio chiaro, invece di appendere. Il resto (controllo del
nome del database, pulizia degli utenti di prova) resta identico.

Nessuna modifica a `src/**`: i servizi a timer (casella, lettura, integra, sistema) si spengono già
sotto jest (`NODE_ENV === 'test'`), e le prove che aprono l'app la chiudono tutte in `afterAll`
(anche `afterAll(() => app.close())` restituisce la promise, che jest attende).

## File toccati

- `app/backend/test/svuota.ts`

## Prove

- `npx --prefix app/backend tsc --noEmit -p app/backend/tsconfig.json`: **0 errori**.
- `proposta.spec.ts` da solo: **82/82**.
- giro completo `npx jest --forceExit`, due volte di fila, stesso esito:
  - giro 1: **74 suite passate, 1042 prove passate, 3 saltate, 0 KO**;
  - giro 2: **74 suite passate, 1042 prove passate, 3 saltate, 0 KO**.

## Dubbi / aperto

- `src/documenti.ts:1765` usa `Promise.all` dentro un `$transaction` su `tx`: Prisma 7 con
  `@prisma/adapter-pg` serializza le query sulla singola connessione della transazione (avviso
  `DeprecationWarning: Calling client.query() when the client is already executing a query`). È solo
  un rallentamento, non il deadlock; non toccato perché fuori dai file ammessi (cambierebbe il
  comportamento in produzione).

## Da documentare

Testo per `app/README.md`: «Le prove girano su un database di prova; `svuota()` svuota le tabelle in
una sola transazione con `lock_timeout` di 5 s, quindi un lock rimasto aperto da una prova precedente
fa fallire subito il giro con un messaggio chiaro invece di appendere.»
