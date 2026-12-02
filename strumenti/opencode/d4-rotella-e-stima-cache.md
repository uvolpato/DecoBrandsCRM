# Pacchetto d4 — perché il guscio torna alla rotella (ricarica) + stima della cache del motore

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi prima
`strumenti/opencode/resoconto-d3-backend-fermo-secondi.md`.

## Cosa ha visto Ugo (02/12, produzione, nessun deploy)
App ferma 3–4 s, poi **schermata scura con solo la rotella** (niente logo, niente testo), poi riparte. Secondo d3 è
l'attesa del guscio `app/frontend/app/(app)/layout.tsx:111-117` (`io` non ancora caricato). Ugo chiede: **perché
l'app si ricarica?** Una pagina lenta non dovrebbe mai riportare al guscio vuoto.

## Compito 1 — causa della ricarica (priorità)
1. Trova **tutti** i percorsi che riportano `io` a vuoto o rimontano il guscio: ricarica completa della pagina
   (`window.location`, `router.refresh`, `location.reload`, errore di caricamento di un pezzo JS/«ChunkLoadError» di
   Next che ricarica da solo, `error.tsx`/`global-error.tsx`), cambio di `key`, controllo della sessione ogni 5 s
   (`layout.tsx:68-72`): che cosa fa quando `/api/accesso/io` **tarda** o va in **timeout**/errore di rete/5xx/401?
   Azzera `io`? Rimanda all'accesso? Il proxy di Next (`rewrites`/`fetch` verso 8002) ha un timeout che con il backend
   bloccato restituisce 500/504? `useAggiorna` (D-248) o la pila del «Torna a» (D-249) possono rimontare il guscio?
2. **Riproduci** sull'ambiente di prova: backend reso lento apposta (ritardo artificiale solo nella prova, es. un
   proxy lento o il blocco del ciclo con i dati gonfiati di `test/carico-d3.ts`), una pagina condivisa aperta con
   l'aggiornamento dal vivo: si vede la rotella del guscio? Con quale sequenza di chiamate (registra rete e console
   con Playwright)?
3. **Correggi** (codice minimo, rimando `// D-nn §19`): una risposta lenta o un errore temporaneo di
   `/accesso/io` o dell'aggiornamento dal vivo **non deve mai** svuotare il guscio né ricaricare la pagina; solo un
   401 vero (sessione scaduta) porta all'accesso. Se l'aggiornamento dal vivo trova la richiesta precedente ancora in
   corso, **salta** il giro (niente richieste accodate). Prova Playwright che lo blocca (backend lento → niente
   rotella del guscio, la pagina resta, al ritorno del backend si aggiorna).

## Compito 2 — stima (NON implementare)
Progetta in breve la soluzione «ricalcolare solo quando qualcosa cambia» per `caricaDati` + motore (cache in memoria
per linea/oggi nel processo del backend, invalidata da ogni scrittura: dove si intercettano le scritture — servizi,
`registro`, Prisma `$extends`, transazioni —; cosa succede con import di Integra e sincronizzazione del ponte;
rischio di dati vecchi; V12/V13 restano). Dai: file toccati, rischi, prove necessarie, **ore** (fasce realistiche
per sviluppo + prove + documentazione) e un'alternativa più piccola se esiste (es. cache con scadenza di pochi
secondi condivisa fra utenti, o `caricaDati` parziale per Oggi). Misura il guadagno atteso con `test/carico-d3.ts`.

## Prove
`tsc` pulito; Jest toccate a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di
`app/backend/.env` presa con grep, `decobrands_db` → `decobrands_test_m1`); browser con `giro.sh`
(`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`, `prepara.sh` →
`avvia-fe.sh` → `giro.sh decobrands_test_e2e_d4 <prova>`): la prova nuova, `app_guscio`, `app_documenti`, `app_oggi`.
0 KO.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Niente migrazioni. Il ritardo artificiale solo nelle prove, mai nel codice dell'app.
- Skill (strumento `skill`): `nextjs-app-router-patterns`, `vercel-react-best-practices`, `playwright-best-practices`,
  `performance`, `code-review`, `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/frontend/**` (non `node_modules`/`.next`), `app/backend/src/**`, `app/backend/test/**`, `strumenti/prove/**`,
`strumenti/collaudo/e2e/**` (non le uscite), `strumenti/opencode/resoconto-d4-rotella-e-stima-cache.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-d4-rotella-e-stima-cache.md`: causa della ricarica (file:riga, sequenza vista),
correzione e prove; stima della cache (progetto breve, ore, rischi, alternativa piccola con ore).
