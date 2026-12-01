# Resoconto a4 — Chi ha caricato, «Solo i miei», aggiornamento dal vivo (D-248)

Pacchetto `strumenti/opencode/a4-coda-chi-ha-caricato.md`, eseguito da OpenCode (DeepSeek V4 pro).
Tutte e 5 le voci del DoD sono fatte; prove Jest e browser a 0 KO.

## Migrazione
`app/backend/prisma/migrations/20261201150000_caricato_da/migration.sql` + `schema.prisma`:
- colonna `documenti_in_arrivo.caricato_da_id BIGINT NULL → utenti ON DELETE SET NULL`, indice
  `documenti_in_arrivo_caricato_da_id_idx`, relazione `caricatore`/`documenti_caricati`.
- riempimento dei documenti esistenti dall'evento `documento.upload` del registro (l'ultimo per
  documento, `DISTINCT ON ... ORDER BY ts DESC`), solo `origine='caricamento'`; le email restano NULL.
- applicata su `decobrands_test_m1` (prove Jest) e su `decobrands_test_e2e_a4` (prove browser).

## Rotte (backend `app/backend/src/documenti.ts`)
- `riceviDocumento`: salva `caricato_da_id` dalla **sessione** (`ctx.utente_id`), mai dal browser (V12);
  NULL per l'email; non si sovrascrive al controllo (D-33: `utente_id` resta «chi ha caricato o controllato»).
- `GET /api/documenti` (`elenco`): restituisce `origine` e `caricato_da {id, nome}`; accetta
  `solo_miei=1` (`@Transform` → boolean) e filtra su `d.caricato_da_id = req.utente.id` (V12). Il filtro
  entra in `altro`, quindi **conteggi dei segmenti** (D-23) e `totale` lo rispettano. `caricato_da_nome`
  arriva da un `LEFT JOIN utenti`.
- `dettaglioDocumento`: restituisce `aggiornato_da {id, nome}` e `aggiornato_il` (ultima correzione, o
  chi ha caricato/controllato) per l'avviso «Aggiornato da <nome>».

## Hook e frontend
- **`app/frontend/lib/aggiorna.ts`**: hook `useAggiorna(fn)`, ricarica ogni ~10 s **solo con
  `document.visibilityState === 'visible'`**, più subito al ritorno in primo piano. Un solo meccanismo.
- **`componenti/FilterBar.tsx`**: nuovo tipo `casella` (spunta, valore `'1'`/`''`), resa nel corpo e nel
  riepilogo (`RiepilogoFiltri`) quando spuntata; CSS `.casella-filtro` in `stile.css`.
- **`app/(app)/documenti/VistaDocumenti.tsx`**: barra dei filtri (segmenti di stato + casella «Solo i
  miei», ricordata con `useMemoria`), «Caricato da» nella riga dell'elenco, ricarica silenziosa
  (`useAggiorna` + SSE, senza sagome).
- **`app/(app)/documenti/[id]/VistaDocumento.tsx`**: `useAggiorna` sul dettaglio; con una finestra aperta
  non tocca i campi e mostra «Aggiornato da <nome>» quando `aggiornato_il` cambia.
- **`oggi/VistaOggi.tsx`, `pratiche/VistaPratiche.tsx`, `pratiche/[id]/VistaPratica.tsx`**: stesso hook
  sulla ricarica silenziosa già esistente (SSE), non copiato.

## File toccati
`schema.prisma`, `migrations/20261201150000_caricato_da/migration.sql`, `src/documenti.ts`,
`test/documenti.spec.ts`; `componenti/FilterBar.tsx`, `lib/aggiorna.ts` (nuovo), `lib/guida.ts`,
`app/(app)/documenti/*`, `oggi/VistaOggi.tsx`, `pratiche/VistaPratiche.tsx`, `pratiche/[id]/VistaPratica.tsx`,
`app/stile/stile.css`; `strumenti/prove/app_documenti.py`; `specifica-crm-provvigioni.md`,
`piano-lavoro-crm.md`, `prototipo-crm/specifica.html`.

## Prove
- **Jest** (`decobrands_test_m1`): `documenti.spec.ts` **75/75** (nuovo describe D-248: caricato_da dalla
  sessione, email NULL, non cambia al controllo di un altro utente, `solo_miei` filtra e i conteggi
  seguono); `documenti-pratica`, `documenti-sostituiti`, `documenti-lettura`, `documenti-lentezza`,
  `scartati`, `coda`, `correzione`, `carica-limite` **88/89** (1 skipped). `tsc` frontend e backend puliti.
- **Browser** (`decobrands_test_e2e_a4`, `app_documenti.py`): **189 OK, 0 KO** — colonna «Caricato da»,
  casella «Solo i miei» (manda `solo_miei=1` e svuota l'elenco), ritorno nello stesso punto (casella
  ricordata), aggiornamento dal vivo con un secondo contesto (file caricato da `-oper` che compare nella
  pagina di `-ammi` senza ricaricare). Schermate guardate a 1440 e 768 px.

## Review (skill caricate davvero)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`,
`vercel-react-best-practices`, `playwright-best-practices`, `caveman`.
Rilievi applicati durante lo sviluppo:
- `solo_miei` e `caricato_da_id` prendono l'utente dalla **sessione**, mai dal corpo (V12, A01).
- filtro SQL parametrizzato (`Prisma.sql`), nessuna concatenazione (A05).
- migrazione additiva e idempotente; backfill con `DISTINCT ON` corretto.
- nessuna astrazione superflua: un solo hook, un solo tipo di filtro, niente copie pagina per pagina.

## Ore da approvare
`piano-lavoro-crm.md` §11: **F7-A33 — 8 h da approvare** (migrazione e backend 3 h, frontend 3 h, prove e
documentazione 2 h).

## Cosa fare in produzione
1. Deploy standard: `npm run db:migrate` (applica `20261201150000_caricato_da`) su `decobrands_db`; il
   riempimento dei documenti esistenti avviene dentro la migrazione (dal registro), le email restano NULL.
2. Verificare che il backfill abbia riempito i documenti attesi (query sul registro `documento.upload`); i
   documenti senza evento certo restano NULL e si mostrano «—».
3. Nulla da configurare: `useAggiorna` usa valori fissi (10 s); se serve si cambia il costante in
   `lib/aggiorna.ts`.

## Nota sulle prove nel browser
La prova gira su database ricreato da `prepara.sh` (o `ricrea-db` + migrate + seed): il file caricato dal
secondo contesto ha **contenuto unico** (timestamp nell'impronta), altrimenti il 409 del doppione avrebbe
fallito i giri successivi. Il secondo contesto usa un utente **diverso** (`-oper`), perché l'app tiene una
sola sessione per utente (D-216): due contesti con lo stesso utente si disconnettono a vicenda.
