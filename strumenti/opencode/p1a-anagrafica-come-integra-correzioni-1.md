# Correzioni 1 a `p1a-anagrafica-come-integra` — finire il pacchetto

Leggi `strumenti/opencode/p1a-anagrafica-come-integra.md` (prompt originale, valgono tutte le sue
regole, file ammessi e database `decobrands_test_p1a`) e
`strumenti/opencode/resoconto-p1a-anagrafica-come-integra.md` (cosa è già fatto). Schema, migrazione
e `src/` sono fatti: **non rifarli**, correggili solo se serve.

Da finire:
1. **Prove** (`app/backend/test/`): adatta fixture e spec al modello nuovo (~341 errori di tipo);
   niente prove cancellate per farle passare: se una prova verificava le `_versioni`, trasformala nella
   verifica equivalente (fotografia sulla pratica, dati sul soggetto) o spiega nel resoconto perché
   non ha più senso.
2. **Frontend** (`app/frontend/`): `npx tsc --noEmit` a 0 errori; P.IVA mostrata come
   `IT 01234567890`; `paese` ora è la sigla a 2 lettere; le sedi leggono l'indirizzo dal soggetto della
   sede; la pratica mostra la fotografia.
3. **P.IVA estere senza prefisso** (decisione D di Ugo): `piva_paese` + `piva_numero` nudo è valido
   anche se il numero non ha 11 cifre (es. DE a 9 cifre): la validazione e la sincronizzazione **non**
   devono scartarle come `piva_mancante`. Mai il prefisso dentro il numero. Prova dedicata.
4. **Giro delle prove**: tutte le suite jest **a gruppi** (non in un colpo: crash su Windows) con
   `DATABASE_URL_TEST` del db `decobrands_test_p1a`, fino a 0 KO; `npx tsc --noEmit` in backend
   (compresi i test) e frontend.

Aggiorna il resoconto (sezione «Correzioni 1»: suite ed esito una per una, punti critici aggiornati).
Skill: `code-review`, `ponytail-review`, `caveman`. Riepilogo massimo 10 righe.
