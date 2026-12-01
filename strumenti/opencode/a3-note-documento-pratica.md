# Pacchetto a3 — note sul documento e sulla pratica (D-247)

Modello: `deepseek/deepseek-v4-pro` (migrazione, permessi, molte parti). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare nel codice:
`graphify query "<domanda>"`, poi leggi solo le righe trovate.

## Richiesta di Ugo (01/12)
- **Documento**: un campo «Note» nella finestra **Correggi** del documento (testo libero, si salva con la correzione,
  si vede nella pagina del documento).
- **Pratica**: una scheda **«Note»** accanto a «Righe a confronto» (`app/frontend/app/(app)/pratiche/[id]/VistaPratica.tsx`
  ~r. 757): elenco di note, ognuna con **data e ora**, **chi l'ha inserita** e il testo; pulsante «Aggiungi nota»
  (finestra con area di testo). Le note più recenti in alto. Nella scheda il numero delle note.

## Compito (DoD)
1. **Migrazione Prisma** nuova (`app/backend/prisma/migrations/<data>_note/`, `schema.prisma`):
   - `documenti_in_arrivo.note` TEXT NULL (se una colonna note esiste già, riusala e scrivilo);
   - tabella `note_pratica`: `id` BIGSERIAL, `pratica_id` → `ordini_fornitore_testata` (ON DELETE CASCADE),
     `testo` TEXT NOT NULL CHECK (lunghezza 1–4000 dopo trim), `utente_id` → utenti (RESTRICT), `creato_il`
     timestamptz default now(); indice su (`pratica_id`, `creato_il` DESC).
   - Applicala su `decobrands_test_m1` con `npx prisma migrate deploy` (DATABASE_URL puntato lì).
2. **Backend**:
   - correzione del documento: accetta `note` (stringa, max 4000, vuota = NULL) nello stesso salvataggio/transazione
     della correzione, evento nel registro come le altre correzioni; il dettaglio del documento la restituisce.
   - `GET /pratiche/:id/note`, `POST /pratiche/:id/note` (`{ testo }`): autore = utente della sessione (mai dal
     browser), data dal server; permesso: chi vede la pratica legge, chi può modificare le pratiche/documenti
     scrive (usa i permessi già esistenti, niente permessi nuovi); evento nel registro (D-31) nella stessa
     transazione (V13). Niente modifica né cancellazione delle note (registro storico) — se pensi servano, scrivilo
     come proposta.
3. **Frontend**: campo nella finestra Correggi; scheda «Note» della pratica con componenti esistenti (DataTable o
   elenco già in uso, `Modale`/finestra standard, sagome D-59, ritorno nello stesso punto con la scheda ricordata).
   Classi CSS: `grep` in `stile.css` prima di crearne. Testi italiani semplici.
4. **Documentazione** (regola 3 di `CLAUDE.md`): spec `specifica-crm-provvigioni.md` riga **D-247** in §19
   (data 01/12/2026, decisione, perché: Ugo deve annotare telefonate, accordi, anomalie su pratiche e documenti,
   chi: Ugo), riga *Perché* nelle sezioni della pratica e del documento, versione in testa; `lib/guida.ts` (pratica
   e documento); `piano-lavoro-crm.md` attività nuova con ore **da approvare**; poi
   `python strumenti/genera-pagine-doc.py` (Python: `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe`).

5. **Scrivi anche la D-246** (fatta dal pacchetto a1, non documentata): testo pronto in `strumenti/opencode/resoconto-a1-anomalie-letture-scaglioni.md` § «Da documentare» (spec §19, §6.5, §7.4, guida).

6. **Documenta anche a2** (fatto, non documentato): l'importo dei documenti della pratica è non-negativo (0 ammesso, solo segno, D-60): riga *Perché* in §4.2.7.1 e aggiornamento di D-60 in §19; testo in `strumenti/opencode/resoconto-a2-pagamento-prima-fattura.md`.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep,
  `decobrands_db` → `decobrands_test_m1`): nota della pratica (autore dalla sessione anche se il corpo ne manda un
  altro, testo vuoto rifiutato, permessi: lettore non scrive), nota nella correzione del documento. 0 KO; `tsc` pulito
  backend e frontend.
- Browser: aggiorna `strumenti/prove/app_pratica.py` (scheda Note: aggiungi e vedi autore/data) e `app_documenti.py`
  o la prova del Documento (nota nella correzione). Comandi in `strumenti/opencode/m1d-mandanti-prove-browser.md` §3,
  db `decobrands_test_e2e_a3`; 0 KO; guarda le schermate a 1440 e 768.

## Regole
- V12, V13, rimandi `// D-247 §19`. Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente
  commit/push, niente lettura intera di `.env`. Niente `cd`, niente `/tmp`, niente `&`. Codice minimo.
- Skill (strumento `skill`): `postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`,
  `playwright-best-practices`, `caveman`; caricale davvero e applica i rilievi veri.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`strumenti/prove/**`, `specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`, `prototipo-crm/specifica.html`,
`prototipo-crm/preventivo.html`, `strumenti/opencode/resoconto-a3-note-documento-pratica.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a3-note-documento-pratica.md`: migrazione (SQL), rotte, file toccati, prove, rilievi
delle review, ore da approvare, cosa fare in produzione (migrazione con `deploy.cmd`).
