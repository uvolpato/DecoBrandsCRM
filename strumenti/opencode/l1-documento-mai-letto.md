# Pacchetto l1 — Documento abbinato senza essere mai stato letto (caso di produzione)

Modello: `deepseek/deepseek-v4-pro` (coda di lettura, abbinamenti, bollettini). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`. Leggi i resoconti `resoconto-b1-bollettino-packara.md`,
`resoconto-r1-bollettino-cancella.md`, `resoconto-m2-maturato-pagato.md` in `strumenti/opencode/`.

## Caso (03/12, produzione)
Il PDF del bollettino Packara 10/2026 (`documenti_in_arrivo` id 58, `20261106145926_001.pdf`) in produzione ha:
`stato = 'abbinato'`, `tipo = NULL`, `modello = NULL`, `errore = NULL`, `tentativi = 0`, `letto_il = NULL`,
`lettura_grezza = NULL`. **Non è mai stato mandato alla lettura (LlamaCloud UE)**, eppure è abbinato al bollettino, il
bollettino è stato verificato a 0,00 € e «Dati letti» mostra «Nessuna riga letta». Il PDF è una scansione ruotata di
90°. **DOGMA (CLAUDE.md §4 0c)**: correggi la regola generale per ogni documento e ogni tipo, non il caso.

## Strada usata (confermata da Ugo)
Matteo ha caricato il PDF con il pulsante **«Carica un bollettino»** della pagina **Bollettini** (in alto a destra,
accanto a Rappresentanza/Distribuzione). Parti da lì: segui frontend → rotta → cosa crea (`documenti_in_arrivo`
abbinato subito al bollettino?) e perché non entra nella coda di lettura. Poi controlla comunque le altre strade.

## Cosa fare
1. **Diagnosi sul codice** (il db locale non ha il caso): elenca **tutte** le strade per cui un `documenti_in_arrivo`
   arriva a `abbinato` (o a un bollettino/pratica) con `letto_il IS NULL` e `tentativi = 0`: caricamento dalla pagina
   del bollettino, abbinamento a mano da Documenti prima che la coda lo legga, lettura non configurata
   (`lettura_configurata`, `documenti.ts` ~989), coda ferma, documento caricato mentre la lettura era spenta,
   ricarica/recupera da Scartati, r1 (PDF che torna «da controllare»). Scrivi quale strada produce esattamente quello
   stato (file:riga).
2. **Regola generale**:
   - un documento **non letto** non si può abbinare in silenzio: o la lettura parte prima (coda), o l'abbinamento a
     mano è ammesso ma la lettura viene **messa in coda comunque** e, a lettura finita, le righe del bollettino si
     importano da sole se il bollettino è ancora aperto (riusa `importaRigheDalPdf`);
   - un documento con **lettura vuota** (nessun campo, nessuna riga) non è «letto bene»: stato/avviso chiaro
     («lettura vuota»), azione «Rileggi» (riusa `rilettura:mirata` / la rotta esistente);
   - «Dati letti» distingue **«Non ancora letto»** da **«Letto, nessuna riga trovata»** (oggi mostra «Il PDF non ha righe
     di fatture» anche se non è mai stato letto).
3. **Scansioni ruotate**: verifica se LlamaCloud (estrazione, modo `agentic`) gestisce le pagine ruotate. Se c'è
   un'opzione dell'API per l'orientamento automatico, usala; altrimenti raddrizza le pagine prima dell'invio con quello
   che c'è già nel progetto (LibreOffice/pdf-lib/…; niente dipendenze nuove senza motivo, scrivi la scelta). Se non
   puoi provarlo davvero (chiave LlamaCloud solo in produzione, mai leggerla), scrivi nel resoconto la prova da fare.
4. **Rimettere a posto i casi già successi** (sono generali, non solo il 58): un comando di servizio
   `npm run documenti:non-letti -- --prova` che elenca i documenti abbinati mai letti e, senza `--prova`, li mette in
   coda di lettura. Non lanciarlo su `decobrands_db`.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`; lettore finto come nelle prove esistenti): ogni strada del punto 1 → il
documento finisce letto (o in coda) e le righe del bollettino importate; lettura vuota → stato «lettura vuota» e
Rileggi; comando di servizio `--prova` non scrive. Suite esistenti di coda, lettura, documenti, bollettini: 0 KO.
Uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`.

## Documentazione
Spec (sezioni lettura/Documenti/Bollettino) + riga **D-262** in §19 (03/12/2026; nessun documento abbinato senza
lettura, lettura vuota segnalata, comando per i non letti; perché: bollettino Packara verificato a 0 con PDF mai letto;
chi: Ugo). Guida («Dati letti», Rileggi). Piano F7-A43 ore **da approvare**. `genera-pagine-doc.py`. Non alzare la
versione in testa.

## Resoconto
`strumenti/opencode/resoconto-l1-documento-mai-letto.md`: strade trovate (file:riga), quale ha prodotto il caso,
correzione, rotazione (cosa fa LlamaCloud, scelta), comando di servizio, prove, passi per Ugo in produzione.

## Regole
- `decobrands_db` mai; mai porte 8001/8002, mai 192.168.239.49; niente chiamate a LlamaCloud; niente commit/push;
  niente lettura intera di `.env`; niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni
  salvo indispensabili (scritte, non applicate).
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero.
