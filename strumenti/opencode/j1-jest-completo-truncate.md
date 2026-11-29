# Pacchetto j1 — la prova jest completa non arriva in fondo (TRUNCATE di `svuota.ts`)

Modello: `deepseek/deepseek-v4-pro` (diagnosi sul database di prova, SQL). Database di prova: **`decobrands_test_j1`** (già creato e migrato).

## Problema
`npx jest` completo nel backend non si chiude. Dal 26/11 si ferma già al primo file
(`test/proposta.spec.ts`, anche da solo): il `TRUNCATE … RESTART IDENTITY CASCADE` di `app/backend/test/svuota.ts`
resta in attesa oltre 30 s, i `beforeEach` si accodano, Postgres segnala deadlock 40P01, poi
«You are trying to `require` a file after the Jest environment has been torn down» (stack in `svuota.ts:20`).
A file singoli o a gruppi, in altri momenti, 0 KO. Errori pg intermittenti «Socket».

Ipotesi da verificare (non darle per buone):
1. `svuota()` lancia `ALTER TABLE registro DISABLE TRIGGER`, `TRUNCATE`, `ENABLE TRIGGER` come comandi separati
   sul pool di Prisma: possono andare su **connessioni diverse**. Se un'altra connessione della stessa prova (o di
   un `PrismaService`/app Nest non chiuso dalla prova precedente) ha una transazione aperta o un lock sulle stesse
   tabelle, `ALTER TABLE`/`TRUNCATE` (ACCESS EXCLUSIVE) aspettano e si incrociano → deadlock.
2. Prove che non chiudono l'app Nest / il client Prisma (`afterAll` mancante o senza `await`), o servizi a timer
   (allineamento con Integra ogni minuto, P8; coda documenti; giro notturno) che partono dentro le prove e tengono
   connessioni con transazioni aperte mentre `svuota()` gira.
3. `TRUNCATE` di ~33 tabelle con CASCADE a ogni `beforeEach` è lento sul disco: valuta se basta svuotare in una
   sola transazione (`$transaction`, tutto da `tx`, `SET LOCAL lock_timeout`), o un `DELETE` dove serve.

## Compito
1. Riproduci con jest (mai script fuori da jest): `proposta.spec.ts` da solo, poi a gruppi, poi il giro completo.
   Durante l'attesa guarda i lock su **`decobrands_test_j1`** con una prova jest di sola lettura o con `psql`/node
   via `DATABASE_URL_TEST` (`pg_stat_activity`, `pg_locks`, `pg_blocking_pids`): chi tiene il lock, con che query.
2. Trova la causa vera e correggila con il codice minimo (ponytail). Correzioni probabili:
   - `svuota()` in una sola transazione/connessione (DISABLE TRIGGER + TRUNCATE + ENABLE + sequenza), con un
     `lock_timeout` che fa fallire subito con un messaggio chiaro invece di appendersi;
   - prove che non chiudono app/Prisma o timer: chiuderli; servizi a timer spenti sotto jest se non lo sono già
     (senza cambiare il comportamento in produzione).
3. Obiettivo: `npx jest` completo **in un giro unico** che finisce, 0 KO, ripetuto **due volte** di fila.
   Se il giro completo non è ottenibile per un limite di Windows, dimostralo e lascia uno script
   `npm run test:gruppi` (in `package.json`) che lancia le suite a gruppi in sequenza e somma l'esito.

## File ammessi
- `app/backend/test/**` (svuota.ts, blocco.ts, ambiente.ts, gli spec che non chiudono le risorse)
- `app/backend/package.json` (solo configurazione jest / script di prova)
- `app/backend/src/**` **solo** per spegnere sotto jest un timer o un servizio che parte da solo, con una riga
  e un commento; niente cambi di regole, calcoli, SQL di produzione.
- `strumenti/opencode/resoconto-j1-jest-completo-truncate.md` (nuovo)

Vietati: tutto il resto; migrazioni e `schema.prisma`; `.env`; `decobrands_db`; porte 8001/8002; Integra (192.168.239.49).

## Regole del progetto
- Leggi prima `strumenti/opencode/regole-onda-parallela.md` e seguilo (niente `cd`, niente `/tmp`, niente `&`,
  niente lettura di `.env`, niente commit).
- Database: solo `decobrands_test_j1`. In **ogni** comando jest/prisma, nella stessa riga:
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' app/backend/.env | cut -d= -f2- | sed 's#/decobrands_db#/decobrands_test_j1#')" npx --prefix app/backend jest …`
  (o con workdir `app/backend` e `.env` relativo). Mai stampare l'URL.
- Se `node`/`npx` non si trovano: `export PATH="/c/Program Files/nodejs:$PATH"` nello stesso comando.
- Uscita di jest: leggila con `2>&1 | grep -E "✕|●|Tests:|Test Suites:|40P01|timeout" | head -60`, mai su file
  in `/tmp`. I log lunghi solo in `strumenti/collaudo/e2e/uscita/`.
- Jest su Windows può restare appeso: lancia sempre con `--forceExit` e un timeout del comando lungo (40 min per il
  giro completo); se resta appeso, fermalo e guardalo a gruppi.
- Italiano semplice nei commenti, codice minimo.

## Skill da caricare davvero (strumento `skill`)
`caveman`, `postgresql-code-review` (per svuota.ts), `javascript-typescript-jest`, `ponytail-review` sul tuo diff.

## Prove (0 KO)
- `npx --prefix app/backend tsc --noEmit -p app/backend/tsconfig.json`
- `jest` completo due volte di fila (o `npm run test:gruppi`), con l'esito numerico (suite e prove).

## Resoconto
`strumenti/opencode/resoconto-j1-jest-completo-truncate.md`: causa trovata (con le prove: lock, pid, query),
correzione, file toccati, esiti dei due giri (numeri), dubbi, sezione «Da documentare» (testo per `app/README.md`
sulle prove, se cambia il modo di lanciarle). Alla fine riepilogo di massimo 10 righe.
