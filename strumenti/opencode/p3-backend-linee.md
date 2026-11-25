# Pacchetto `p3-backend-linee` — la linea nei calcoli e nelle API (D-226)

Modello: DeepSeek V4 pro (provvigioni, bollettini, liquidazioni). Database di prova:
**`decobrands_test_p3`** (creato e migrato da Claude Code). Parte dopo P2 (ultimo commit `315d43b`).
Il frontend (selettore della linea, pagine anagrafiche) è il pacchetto **P4**, dopo questo: qui solo
backend, ma le API devono essere pronte per P4.

## Leggi prima
- `specifica-anagrafica-integra.md` §1.1 (linee), §4 (modello), §7 riga P3.
- `specifica-crm-provvigioni.md` §19 D-222, D-225, D-226.
- Resoconti di P1a, P1b, P1c, P2 in `strumenti/opencode/` (soprattutto i **punti critici**: P1c §6.1
  dice che `caricaDati`, Oggi, Analisi, chiusura liquidazioni e `ultimaChiusura` non filtrano la linea).

## Compito
1. **La linea in ogni calcolo** (un solo punto di verità, V12): `caricaDati` in `motore/dati.ts` e
   chi lo usa (Oggi, Analisi, chiusura e anteprima delle liquidazioni, bollettini, esportazioni) prende
   una `linea` e carica **solo** quella linea; `ultimaChiusura` e ogni SQL su `liquidazioni`,
   `bollettini_testata`, `ordini_fornitore_testata`, `interscambio`, `provvigioni_*` filtra per linea.
   Default `rappresentanza` dove la linea non arriva, così nulla cambia per chi non la passa.
2. **API**: le viste di periodo (Oggi, Pratiche, Bollettini, Bollettino, Liquidazioni, Analisi,
   esportazioni) accettano `?linea=rappresentanza|distribuzione` (validata con class-validator, `IsIn`;
   valore sbagliato = 400). Le operazioni di scrittura (chiusura liquidazione, verifica bollettino,
   percentuali, eccezioni, legami agente × cliente × fornitore) ricevono la linea nel corpo e il server
   la **ricontrolla** sulla riga caricata dal database (la linea di una pratica o di un bollettino si
   legge dal db, mai dal browser).
3. **Creazione**: una pratica nuova ha la linea dal contesto (documento → per ora `rappresentanza`, la
   regola vera della Distribuzione arriva con il ciclo Decobrands): scrivi nel resoconto dove sta il
   punto da cambiare. Percentuali (`provvigioni_scaglioni`, `provvigioni_eccezioni`) e `interscambio`
   si creano/modificano per linea.
4. **Agenti per linea**: in Rappresentanza l'agente è il subagente pagato (eccetto `030`, P1b); in
   Distribuzione l'agente prende le provvigioni delle percentuali `distribuzione` del fornitore
   (D-226). Verifica che il motore lo faccia già solo per effetto del filtro di linea; se serve altro,
   cambio minimo e scrivilo nel resoconto.
5. **API anagrafiche** per P4: elenco/scheda di soggetti, clienti, fornitori, agenti, sedi con P.IVA
   divisa (`piva_paese`, `piva_numero`), sedi del cliente con indirizzo dal soggetto sede, agente padre;
   in sola lettura per i dati che vengono da Integra (D-224/D-225). Riusa i servizi esistenti
   (`soggetti.ts`, `clienti.ts`, `fornitori.ts`, `subagenti.ts`): aggiungi solo ciò che manca.
6. **Prove**: stessa pratica/fornitore/cliente in due linee → calcoli, Oggi, bollettino e liquidazione
   separati e giusti per ciascuna; `?linea` sbagliata → 400; chiusura della liquidazione di una linea
   non tocca l'altra; `ultimaChiusura` per linea.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `strumenti/opencode/resoconto-p3-backend-linee.md`.
**Vietati**: schema e migrazioni (se serve un campo, scrivilo nel resoconto), frontend, spec, piano,
`CLAUDE.md`, prototipo, `package.json`.

## Regole
- V12, V13 (una transazione, registro compreso; chiusure con `SELECT … FOR UPDATE`), D-100.
- Codice minimo (ponytail), commenti `// D-226 §19` nei punti non ovvi.
- **Mai `decobrands_db`**. Ogni comando jest con l'URL di prova costruito nella stessa riga (workdir
  `app/backend`), mai `export` con l'URL in chiaro:
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p3#')" npx jest …`
- ⚠ **MAI `/tmp`**, mai `>` verso file fuori dal progetto, mai percorsi fuori dalla radice del progetto
  (`../../`, `C:\`): permesso negato = sessione chiusa senza resoconto. Leggi jest con
  `… 2>&1 | grep -E "✕|●|Tests:|Suites:" | head -60`. Script TypeScript con `npx ts-node`.
- Niente `cd`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Jest **a gruppi** (~15 suite).

## Prove (0 KO)
`npx tsc --noEmit` in backend **e frontend** (le API cambiate non devono rompere il frontend: se un tipo
del frontend non compila, scrivilo nel resoconto per P4 e non toccarlo); **tutte** le suite jest a gruppi
su `decobrands_test_p3`, elencate con l'esito.

## Skill (strumento `skill`)
`owasp-security`, `code-review`, `ponytail-review`, `nestjs-best-practices`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p3-backend-linee.md`: file toccati, punti del codice con la linea, API
nuove o cambiate (elenco con parametri: serve a P4), suite ed esito, rilievi delle skill, punti critici
per Ugo, «Da documentare». Riepilogo ≤ 10 righe.
