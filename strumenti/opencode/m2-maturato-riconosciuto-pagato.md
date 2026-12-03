# Pacchetto m2 — Maturato: provvigione riconosciuta nel bollettino = cliente ha pagato (caso di produzione)

Modello: `deepseek/deepseek-v4-pro` (incassi, solleciti, provvigioni, dati veri). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`. Leggi prima i resoconti `strumenti/opencode/resoconto-n1-pagamento-negativo.md` e
`strumenti/opencode/resoconto-b1-bollettino-packara.md` (pacchetti appena chiusi sugli stessi temi): riusa quello che
hanno fatto.

## Caso di Ugo (03/12, produzione)
In **Oggi → Pagamenti da sollecitare** compaiono 4 fatture **Packara** («Verifica l'incasso della fattura …», scadute
da oltre 180 giorni) di clienti per cui **Packara ha già riconosciuto la provvigione nel bollettino** (Packara è **sul
maturato**: la provvigione si riconosce solo quando il cliente paga).
Regola di Ugo: **sul maturato, una provvigione riconosciuta nel bollettino vuol dire che il cliente ha pagato**. Quella
fattura (o la parte riconosciuta) è incassata e non va sollecitata.

## Precisazione di Ugo (03/12) — è la regola centrale
Un mandante **sul maturato** manda ogni mese un bollettino con **tutti gli ordini/fatture pagati** dai clienti in quel
mese, **anche di mesi diversi** (fatture di mesi prima). Il CRM deve:
1. **abbinare ogni riga del bollettino alla sua pratica/fattura qualunque sia il mese della fattura** (non solo il mese
   del bollettino o quello dopo): cerca per numero fattura (normalizzato), cliente e importo su tutte le pratiche
   aperte del mandante; se ci sono più candidati o nessuno, la riga resta visibile «da abbinare» con il motivo (b1);
2. quell'abbinamento **vale come pagamento del cliente** (data = mese del bollettino) e quindi **spegne gli avvisi di
   pagamento**: «Pagamenti da sollecitare» di Oggi, «Verifica l'incasso della fattura…», anomalie di incasso, giorni
   di ritardo. Gli avvisi si ricalcolano da soli (nessuna scrittura a mano).
Guarda `importaRigheDalPdf` in `app/backend/src/bollettino.ts` (b1 ha appena cambiato `numeroLetto`; c'è un limite
`entro` = fine del mese del bollettino: va bene come limite superiore, **non** deve esserci un limite inferiore sul mese)
e le categorie `attesa_incasso`/`pagata_dopo` del motore (`riconcilia()` in `motore.ts`).

## Cosa fare
1. **Diagnosi in sola lettura** su `decobrands_db` (solo `SELECT`; URL = riga `DATABASE_URL` di `app/backend/.env`
   presa con grep): le 4 fatture Packara in sollecito, le righe dei bollettini Packara che le riconoscono, e come oggi
   si calcolano incassato e «da sollecitare» (motore incassi, Oggi). Causa con file e riga.
2. **Correzione** (tutto sul backend, V12): per i fornitori **sul maturato**, una riga di bollettino verificata che
   riconosce la provvigione su una fattura conta come **incasso dedotto** di quella fattura (data = mese del
   bollettino; importo = imponibile riconosciuto, o la fattura intera se il bollettino dà solo la provvigione: scegli
   la regola più semplice coerente coi dati e scrivila). Effetti: la fattura esce da «Pagamenti da sollecitare» e
   dagli elenchi incassi da verificare; nella pratica/fattura si vede «Pagata (dal bollettino di <mese>)».
   - Calcolato, **non** scritto come pagamento finto: niente righe inventate nella tabella pagamenti, a meno che il
     modello dati lo richieda (in quel caso spiega nel resoconto e chiedi prima: fermati).
   - Riconoscimento parziale → incassata solo quella parte; storno nel bollettino (negativo) → torna da incassare
     (coerente con n1).
   - Sul **fatturato** non cambia nulla.
3. Nessuna scrittura su `decobrands_db`: dopo il rilascio l'effetto deve vedersi da solo (è un calcolo). Se serve
   altro, scrivi i passi nel resoconto.

## Prove
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = la riga `DATABASE_URL` con `decobrands_db` → `decobrands_test_m1`):
  fattura maturato riconosciuta → non in sollecito; riconosciuta in parte; non riconosciuta e scaduta → in sollecito;
  fornitore sul fatturato invariato; storno nel bollettino. Poi le suite esistenti di incassi, Oggi e bollettini: 0 KO.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_m2 <prova>`, una prova per db ricostruito): prova di Oggi
  esistente + controllo che la fattura maturato riconosciuta non sia nel sollecito. 0 KO. Schermate a 1440 e 768 in
  `strumenti/collaudo/e2e/uscita/e2e/app_maturato_pagato/`.

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezione incassi/solleciti (punto 5 del ciclo, maturato) + riga **D-259** in §19
(03/12/2026; sul maturato la provvigione riconosciuta nel bollettino vale come incasso del cliente; perché: Packara
riconosce solo a pagamento avvenuto, sollecitare quelle fatture è sbagliato; chi: Ugo). Versione in testa alla spec
alzata. `app/frontend/lib/guida.ts` (Oggi, sollecito). `piano-lavoro-crm.md`: attività F7-A40 con le ore reali **da
approvare**. Poi `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Resoconto
`strumenti/opencode/resoconto-m2-maturato-pagato.md`: causa (file:riga), regola scelta, prove con esiti, dubbi aperti.

## Lavoro in parallelo
Sono in corso **r1** (cancella/ricarica bollettino: rotta nuova in `bollettino.ts`, `VistaBollettino.tsx`) e **v1**
(visore PDF). In `bollettino.ts` cambia solo le tue funzioni (abbinamento righe/import) e **rileggi il file subito prima
di ogni modifica**; non toccare la rotta di cancellazione né il visore. Spec/piano/guida: rileggi prima, cambia solo le
tue righe; **D-259**, **F7-A40**; non alzare la versione in testa.

## Regole
- ⚠ **DOGMA (CLAUDE.md §4 punto 0c)**: mai correzioni per il singolo caso. Packara è solo l'esempio: la regola vale per
  **ogni** fornitore sul maturato e ogni fattura; niente `if` su id, nomi, fornitori o date; prove sulla classe di casi.
- `decobrands_db` **solo SELECT**; mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera
  di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Niente migrazioni salvo indispensabili (scritte, non applicate a `decobrands_db`). Rimandi `// D-259 §19`. Codice
  minimo.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero e applica i rilievi veri.
