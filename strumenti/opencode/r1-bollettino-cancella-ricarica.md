# Pacchetto r1 — Bollettino: cancella e ricarica (D-261)

Modello: `deepseek/deepseek-v4-pro` (bollettini, chiusure, permessi, transazioni). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`. Leggi `strumenti/opencode/resoconto-b1-bollettino-packara.md` (appena chiuso).

## Richiesta di Ugo (03/12)
«Il bollettino deve poter essere cancellato e ricaricato.» Caso d'esempio: Packara 10/2026 chiuso per errore a 0,00 €
senza righe; oggi l'unico rimedio è un `UPDATE` a mano in produzione. **DOGMA (CLAUDE.md §4 0c)**: la funzione vale per
ogni bollettino di ogni mandante e linea, niente casi particolari.

## Cosa fare
1. **Backend** (V12, V13): rotta `DELETE /api/bollettini/:id` con `{ motivo }` obbligatorio.
   - Permesso: amministratore e superutente (come le altre operazioni gravi; controlla il modello permessi esistente).
   - Ammesso in **ogni stato** (da verificare, verificato, contestato) **purché nessuna riga sia in una liquidazione
     chiusa** (`bollettini_righe.liquidazione_id` → liquidazione chiusa): altrimenti 409 che dice quale liquidazione
     (trimestre, linea) e che va prima riaperta/gestita. Verifica anche gli altri legami che rendono il bollettino
     «già usato» (eccezioni, decisioni che hanno generato movimenti, correzioni del mese dopo D-119, anomalie D-207):
     elencali nel resoconto e decidi: si cancellano con lui se sono solo suoi, bloccano se toccano altro.
   - Una transazione, testata `SELECT … FOR UPDATE`: cancella righe, attese (`bollettini_attese`) e la testata; i
     documenti arrivati (`documenti_in_arrivo.abbinato_bollettino_id`) **non si cancellano**: tornano «da controllare»
     (staccati dal bollettino), così il PDF si può riabbinare o sostituire. Registro: un evento con motivo, mandante,
     mese, anno, linea, stato precedente, numero righe e totale riconosciuto (D-31, schema del `dettaglio`).
   - Effetto sul **periodo chiuso** (`ultimaChiusura`, `motore/dati.ts:364`): sparito il bollettino chiuso, la chiusura
     del mandante torna indietro da sola (è calcolata). Le cache del motore (D-253) vanno invalidate come per le altre
     scritture.
2. **Ricarica**: dopo la cancellazione si ricarica il PDF (stesso o nuovo) dal flusso normale (Documenti / Carica
   documenti → abbinamento al bollettino del mese, che si ricrea come oggi) e si importano le righe. Se il flusso
   attuale non ricrea il bollettino da un documento già esistente/riportato «da controllare», sistemalo in modo
   generale. Il controllo dei doppioni per `file_hash` non deve impedire di ricaricare lo stesso PDF dopo la
   cancellazione.
3. **Frontend** (`app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx`): pulsante **«Cancella il bollettino»**
   (solo con il permesso) con `ConfermaGrave`: motivo obbligatorio, testo che dice cosa succede (righe e decisioni
   perse, PDF torna in Documenti, periodo del mandante riaperto). Dopo: torna all'elenco Bollettini. Se 409, messaggio
   chiaro. Componenti esistenti, niente classi CSS doppie (grep su `stile.css`).

## Attenzione: lavoro in parallelo
È in corso **n1-correzioni-1** su `src/documenti.ts` e `src/motore/motore.ts`: **non modificarli**. Se ti serve
cambiare lì, fermati e scrivilo nel resoconto. Spec/piano/guida: rileggi la sezione subito prima di modificarla e
cambia solo le tue righe. Usa **D-261** e **F7-A42**; non alzare la versione in testa.

## Prove
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
  `decobrands_db` → `decobrands_test_m1`): cancella da verificare / verificato / contestato; blocco con riga in
  liquidazione chiusa (409, niente cambiato); utente senza permesso 403; motivo mancante 400; documento tornato «da
  controllare»; `ultimaChiusura` torna indietro; evento di registro; ricarica dello stesso PDF → nuovo bollettino con
  righe importate. Poi le suite esistenti dei bollettini: 0 KO. Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_r1 <prova>`, una prova per db ricostruito): nuova
  `app_bollettino_cancella.py` (verifica → cancella con motivo → sparisce dall'elenco → PDF in Documenti → riabbina →
  importa righe) + la prova esistente dei bollettini. 0 KO. Schermate 1440 e 768 in
  `strumenti/collaudo/e2e/uscita/e2e/app_bollettino_cancella/`.

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezione Bollettino (§7.7) + riga **D-261** in §19 (03/12/2026; cancella e ricarica
del bollettino in ogni stato salvo righe in liquidazione chiusa; perché: un bollettino letto male o chiuso per errore
bloccava il periodo del mandante e si sistemava solo con SQL a mano; chi: Ugo). `app/frontend/lib/guida.ts` (pulsante,
finestra, «da sapere»). `piano-lavoro-crm.md`: F7-A42 con ore reali **da approvare**. Poi
`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Resoconto
`strumenti/opencode/resoconto-r1-bollettino-cancella.md`: legami trovati e scelta per ognuno, rotte, prove con esiti,
come Ugo sistema Packara 10/2026 in produzione con la funzione nuova (al posto dell'`UPDATE`).

## Regole
- `decobrands_db` mai; mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni salvo indispensabili (scritte,
  non applicate). Rimandi `// D-261 §19`. Codice minimo.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale
  davvero e applica i rilievi veri.
