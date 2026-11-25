# Pacchetto `p1a-anagrafica-come-integra-correzioni-2`

Modello: DeepSeek V4 pro (migrazione, dati di Integra). Database di prova: **`decobrands_test_p1a`**.
Continua `p1a-anagrafica-come-integra` (leggi il suo resoconto). La migrazione
`prisma/migrations/20261124220000_anagrafica_come_integra/migration.sql` **non è ancora committata né
applicata altrove**: si corregge **in place** (non serve una migrazione nuova).

## Rilievi del controllo (Claude Code)
1. **Unicità sbagliata su `soggetti.piva_numero`** (righe `soggetti_piva_numero_key` e
   `soggetti_cf_norm_key`). In Integra la P.IVA **non** è unica sul master: 230 sedi sono soggetti a sé
   con la stessa P.IVA del cliente principale, e Decobrands SRL / Decobrands SRL 2 hanno la stessa P.IVA
   (vedi `specifica-anagrafica-integra.md` §2). La chiave del soggetto è `codice_master` / `id_integra`
   (D-224: «tieni l'esatta struttura che trovi in Integra»). Con questi indici l'import di P2 fallisce.
   → **togli i due indici unici**, tieni solo l'indice normale `soggetti_piva_numero_idx`
   (eventualmente su `(piva_paese, piva_numero)`).
   → **cerca nel codice** (`graphify query`, `grep` su `piva_numero`, `findUnique`, `findFirst`,
   `upsert`, `ON CONFLICT`) ogni punto che presuppone una sola riga per P.IVA (sincronizzazione,
   `salvaPiva`, ricerca del soggetto da documento, `pivaDoppie`, creazione soggetto a mano):
   - la sincronizzazione e l'import abbinano **solo** per `id_integra`/`codice_master`, mai per P.IVA;
   - le ricerche per P.IVA restituiscono **tutti** i soggetti trovati (la scelta fra più candidati è
     di P7, D-227/D-229: qui basta non scegliere a caso in silenzio — se ci sono più candidati, il
     comportamento esistente per «più risultati» o «da scegliere»);
   - `pivaDoppie` / segnalazioni di doppioni: non devono segnalare come anomalia la sede con la stessa
     P.IVA del principale.
   → adatta le prove in `test/soggetti.spec.ts` (righe 47 e 54 aspettano l'errore di unicità): diventano
   «due soggetti con la stessa P.IVA e codice_master diverso si inseriscono»; aggiungi una prova
   «sede con la stessa P.IVA del cliente principale» nella sincronizzazione.
2. **`liquidazioni` non svuotata**: il `TRUNCATE` (D-228) non la elenca e non ha FK verso le tabelle
   svuotate, quindi resta piena. D-228 la vuole vuota: aggiungila (e le tabelle figlie delle liquidazioni,
   se esistono) all'elenco. Ricontrolla l'elenco contro §5 punto 2 di `specifica-anagrafica-integra.md`
   e scrivi nel resoconto la lista finale. Utenti, impostazioni, registro, modifiche, gruppi, settori,
   sessioni, accessi_link, utenti_aree, servizi_esecuzioni restano intatti (c'è già una prova: verifica
   che copra anche `liquidazioni` vuota dopo la migrazione).
3. **Soggetti-sede nell'elenco Soggetti** (dal tuo resoconto, 28→36): nell'elenco dei soggetti e nelle
   ricerche di cliente/fornitore, il soggetto che è solo sede (nessun ruolo cliente/fornitore, presente
   in `sedi.sede_soggetto_id`) **non** deve comparire come cliente; può comparire nell'elenco Soggetti
   con l'indicazione «sede di <cliente principale>». Cambio minimo, backend (V12) + testo in pagina.

## Applicare la migrazione corretta al db di prova
Il db di prova ha già la versione vecchia: rifallo da capo (comandi nella stessa riga, workdir
`app/backend`):
`DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1a#')" npx prisma migrate reset --force --skip-seed`
(se `--skip-seed` non esiste in Prisma 7, usa l'opzione equivalente o lascia il seed).

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (.ts/.tsx),
`strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md`. Vietati: spec, piano, `CLAUDE.md`,
prototipo, `package.json`.

## Regole
V12, V13, D-100 (Integra mai). Codice minimo, commenti `// D-224 §19`. **Mai `decobrands_db`**: ogni
comando prisma/jest con l'URL di prova nella stessa riga:
`DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1a#')" npx jest …`.
Niente `cd`, `/tmp`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Suite jest **a gruppi**.

## Prove (0 KO)
`npx tsc --noEmit` in backend e frontend; tutte le suite jest a gruppi su `decobrands_test_p1a`;
elenca suite ed esito.

## Skill (strumento `skill`)
`postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
Aggiungi a `strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md` una sezione «Correzioni 2»:
cosa hai cambiato, punti del codice che presupponevano P.IVA unica, lista finale del TRUNCATE, suite
ed esito, punti critici per Ugo. Riepilogo massimo 8 righe.
