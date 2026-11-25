# Pacchetto `p2-import-da-integra` — vista delle sedi e import completo (D-228)

Modello: DeepSeek V4 pro (Integra, SQL). Database di prova: **`decobrands_test_p2`** (creato e migrato
da Claude Code). Parte dopo P1a/P0b/P1b/P1c (ultimo commit `f00094b`).

**Tu prepari e provi sul ponte di prova; il giro vero sui dati di Integra lo fa Claude Code.**

## Leggi prima
- `specifica-anagrafica-integra.md` §2.4 (destinazioni, numeri verificati), §4.1–§4.3 (sedi), §5
  (piano di svuotamento e import, conteggi attesi del punto 4).
- `schema-db-integra.md` (tabella `destinazioni`, colonne `dst_*`).
- `strumenti/crm-viste-integra.sql` (viste esistenti: stile, filtro azienda `001`, `paese` 2 lettere).
- `app/backend/src/integra.ts` (giro di sincronizzazione: clienti, fornitori, agenti) e
  `app/backend/prisma/ponte-prova.sql` / `ponte-prova.ts` (ponte finto per le prove).
- Resoconti di P1a, P1b, P1c in `strumenti/opencode/`.

## Compito
1. **Vista `public.integra_v_destinazioni`** in `strumenti/crm-viste-integra.sql` (solo `CREATE VIEW`,
   stesso stile delle altre, `GRANT SELECT` a `crm_lettura` come le altre): una riga per destinazione
   dell'azienda `001` con: codice master della destinazione (il soggetto sede), codice master del
   padrone (il cliente principale), tipo (`dst_dsfcod`), indirizzo/cap/città/provincia/paese 2 lettere
   del master della destinazione, ragione sociale, P.IVA (prefisso e numero divisi come nelle altre),
   attivo, data di modifica (`*_dtvar`). Verifica i nomi veri delle colonne su `schema-db-integra.md`;
   se un dato non c'è, scrivilo nel resoconto invece di inventarlo. Aggiungi la stessa vista al ponte
   di prova (`ponte-prova.sql`) con qualche riga: sede pura, sede che è anche cliente, sede senza
   padrone.
2. **Sincronizzazione delle sedi** nel giro di `integra.ts`, **dopo** clienti e fornitori: per ogni riga
   crea/aggiorna il **soggetto sede** (per `codice_master`, mai per P.IVA) e la riga `sedi`
   (`soggetto_id` = soggetto del padrone, `sede_soggetto_id` = soggetto della sede, tipo dal codice;
   `spedizione` = true per `SP`). Sede senza padrone → **non** si crea la riga `sedi`, si segnala
   (anomalia nel registro, come `piva_mancante`). Una transazione per riga (V13). Conteggi nuovi /
   aggiornati / segnalati nel risultato del giro.
3. **Comando di import** `app/backend/prisma/importa-integra.ts` (script npm **senza** toccare
   `package.json`: si lancia con `npx ts-node prisma/importa-integra.ts`, come gli altri script di `prisma/`; `tsx` non c'è):
   - usa `DATABASE_URL` come database di destinazione e la configurazione del ponte già usata dal
     giro (impostazioni o variabile, come fa oggi `integra.ts`); legge il ponte **sempre** con
     `creaPonte` (sola lettura);
   - `--prova`: esegue tutto in una transazione e alla fine fa `ROLLBACK`, stampando i conteggi; senza
     `--prova` fa il commit. Se il giro di `integra.ts` non si presta a una transazione unica, il
     `--prova` può lavorare su un database di destinazione di prova: scrivi nel resoconto come si usa;
   - rifiuta di partire se le tabelle dell'anagrafica **non sono vuote** (D-228: l'import si fa solo
     dopo lo svuotamento), salvo `--forza`;
   - alla fine stampa i **controlli del §5 punto 4**: soggetti, clienti, fornitori, agenti (e quanti
     obsoleti), sedi, soggetti con `piva_numero` ma senza `piva_paese` (atteso 0), clienti senza
     agente, P.IVA con paese diverso da IT/DE/NL, sedi senza padrone, e quali conteggi differiscono
     dagli attesi (soggetti ≈ 1090, clienti 701, fornitori 116, agenti 21, sedi 255).
   Niente svuotamento nello script: lo fa già la migrazione di P1a (D-228).
4. **Prove** (`app/backend/test/`): sedi dal ponte di prova (sede pura → soggetto senza ruolo + riga
   `sedi`; sede che è anche cliente → stesso soggetto del cliente; senza padrone → segnalata, niente
   riga); lo script rifiuta un database non vuoto; `--prova` non lascia righe.

## File ammessi
`strumenti/crm-viste-integra.sql` (solo viste, solo lettura), `app/backend/prisma/ponte-prova.sql`,
`app/backend/prisma/ponte-prova.ts`, `app/backend/prisma/importa-integra.ts` (nuovo),
`app/backend/src/integra.ts` e i servizi che servono, `app/backend/test/**`,
`strumenti/opencode/resoconto-p2-import-da-integra.md`.
**Vietati**: spec, piano, `CLAUDE.md`, prototipo, `package.json`, schema e migrazioni (P1 è chiuso:
se serve un campo, scrivilo nel resoconto).

## Regole
- **D-100: Integra mai.** Niente connessioni a 192.168.239.49 né al ponte vero, niente comandi su
  `decobrands_db`: usi solo il ponte di prova e `decobrands_test_p2`.
- V12, V13. Codice minimo (ponytail), commenti `// D-228 §19` nei punti non ovvi.
- Ogni comando con l'URL di prova costruito nella stessa riga (workdir `app/backend`), mai `export`
  con l'URL in chiaro:
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p2#')" npx jest …`
- ⚠ **MAI `/tmp`**, mai `>` verso file fuori dal progetto (chiude la sessione senza resoconto). Leggi
  jest con `… 2>&1 | grep -E "✕|●|Tests:|Suites:" | head -60`.
- Niente `cd`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Jest **a gruppi** (~15 suite).
- ⚠ Mai percorsi fuori dalla radice del progetto (`../../` dalla radice, `C:\`, `find /`): permesso
  negato = sessione chiusa. Una sessione precedente si è chiusa così: riparti da capo.

## Prove (0 KO)
`npx tsc --noEmit` in backend; suite nuove + `integra`, `anagrafica-integra`, `soggetti`, `clienti`,
`fornitori`, `subagenti`, `sistema*`; poi **tutte** a gruppi su `decobrands_test_p2`.

## Skill (strumento `skill`)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p2-import-da-integra.md`: file toccati, vista (colonne e da dove
vengono), comando di import (**istruzioni esatte per Claude Code**: comandi per `--prova` e per il
giro vero), suite ed esito, rilievi, punti critici per Ugo, «Da documentare». Riepilogo ≤ 10 righe.
