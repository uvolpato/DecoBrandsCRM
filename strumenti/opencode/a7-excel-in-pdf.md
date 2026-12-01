# Pacchetto a7 — ordini in Excel: conversione in PDF al caricamento (D-250, modifica D-60)

Modello: `deepseek/deepseek-v4-pro` (caricamento, file su disco, doppioni, lettura). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Decisione di Ugo (02/12)
Alcuni mandanti mandano gli ordini in **Excel**. Oggi il caricamento li rifiuta (`app/backend/src/documenti.ts` ~r. 64–72,
D-60: «I file Excel non si accettano…»). Da ora: **l'Excel (.xlsx, .xls) si accetta e si converte in PDF con
LibreOffice** al caricamento; il PDF diventa il documento (visualizzatore, lettura con LlamaCloud oggi e GLM-OCR domani,
evidenziazione, doppioni), l'**originale Excel si conserva** accanto e si può scaricare dalla pagina del documento.
Vale per caricamento a mano e per gli allegati delle email.

## Compito (DoD)
1. **Conversione** nel backend riusando il modo già usato per l'esportazione (`app/backend/src/esporta-liquidazione.ts`
   ~r. 305–330: `SOFFICE`, Program Files, PATH): una funzione unica (sposta/condividi, non copiare) che converte un file
   in PDF in una cartella temporanea **del progetto/dei dati** (non `/tmp` di sistema), con tempo massimo e pulizia.
   Foglio largo: orientamento orizzontale e «adatta alla larghezza della pagina» se LibreOffice lo permette da riga di
   comando (filtro `calc_pdf_Export` con opzioni) — prova sui file veri e scegli il minimo che rende leggibile.
2. **Caricamento** (`riceviDocumento` e ingresso email): riconosci Excel dai byte (già fatto: ZIP/OLE) + estensione;
   converti; salva il PDF come file del documento e l'originale come file accessorio (colonna o percorso: se serve una
   **migrazione** — es. `documenti_in_arrivo.file_originale` — falla, additiva). Impronta dei doppioni: calcolala
   sull'**originale** (lo stesso Excel caricato due volte = doppione). Se LibreOffice manca o la conversione fallisce:
   rifiuto chiaro («Non riesco a convertire l'Excel in PDF: carica il PDF») e evento nel registro, nessun file orfano.
   Il file su disco **prima**, poi la transazione (V13); la lettura dopo il commit.
3. **Pagina del documento**: link «Scarica l'Excel originale» quando c'è (rotta GET con gli stessi permessi del PDF,
   percorso mai dal browser). Testi del caricamento: togli «Gli Excel non si prendono» (`VistaDocumenti`, area
   «Trascina qui», `lib/guida.ts`) e dì che gli Excel si convertono in PDF.
4. **Documentazione**: spec `specifica-crm-provvigioni.md` riga **D-250** in §19 (02/12/2026; modifica D-60; perché:
   alcuni mandanti mandano gli ordini in Excel, e un PDF serve a visualizzatore, evidenziazione e lettura locale; chi:
   Ugo), *Perché* nella sezione del caricamento, D-60 annotata «modificata da D-250», versione in testa; guida;
   `piano-lavoro-crm.md` attività nuova, ore **da approvare**; LibreOffice obbligatorio sul server (`app/README.md` o
   documento di installazione); `python` (`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe`)
   `strumenti/genera-pagine-doc.py`.

## Prove
- File veri (dati di clienti: **mai** copiarli nel repository né nelle prove committate; usali solo per provare a mano
  la conversione e scrivi nel resoconto come escono): `Documenti Veri - Riorganizzati/2025/*/` (es.
  `2025-06-20-GAS-LILL-INGROSCART/ordine  Gasper GmbH 20.06.2025 - modificato.xlsx`,
  `2025-12-15-GAS-DECO-LINEAVERDE/ORDINE Linea Verde-Gasper 2026.xls`, `2025-12-03-GAS-DECO-FLORICOLTU/Briantea 36785501 order Data.xlsx`).
  Per le prove automatiche crea un piccolo Excel finto con `exceljs` dentro la prova.
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep,
  `decobrands_db` → `decobrands_test_m1`): Excel accettato e convertito (salta la prova con `it.skip` motivato se
  LibreOffice non c'è, ma la prova del «LibreOffice manca → rifiuto chiaro, niente file orfani» deve girare con un
  convertitore finto), doppione dello stesso Excel, scarico dell'originale con permessi. 0 KO, `tsc` pulito.
- Browser: `app_documenti` (o `app_caricamento`) con un Excel finto caricato → compare il documento PDF e il link
  all'originale; db `decobrands_test_e2e_a7`, comandi in `strumenti/opencode/m1d-mandanti-prove-browser.md` §3; 0 KO.

## Regole
- V12, V13, rimandi `// D-250 §19`. Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push,
  niente lettura intera di `.env`. Niente `cd`, niente `/tmp`, niente `&`. Codice minimo.
- Il comando di LibreOffice si lancia con `execFile`/`spawn` e argomenti separati (mai una stringa di shell con il nome
  del file), nome del file temporaneo generato dal server.
- Alla fine non lasciare lavori in background aperti (il comando deve terminare).
- Skill (strumento `skill`): `owasp-security` (caricamento file, comando esterno), `postgresql-code-review` (se c'è la
  migrazione), `code-review`, `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`app/README.md`, `strumenti/prove/**`, `specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`,
`prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`, `strumenti/opencode/resoconto-a7-excel-in-pdf.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a7-excel-in-pdf.md`: come escono i file veri (pagine, leggibilità), migrazione, file,
prove, review, ore, cosa fare in produzione (LibreOffice).

## Prima di tutto (difetti degli strumenti visti in a6)
1. `strumenti/collaudo/e2e/prepara.sh`: passa a `robocopy` il percorso in forma Unix (`/c/Progetti/...`), quindi la copia
   del frontend nella cartella di prova non avviene e le prove girano sul codice vecchio. Correggilo (es. `cygpath -w`)
   e verifica che dopo `prepara.sh` la cartella di prova abbia i file aggiornati.
2. `strumenti/prove/app_subagenti.py` clicca la voce di menu «Fornitori», che dopo M1 si chiama «Mandanti»: allinea.
File ammessi in più: `strumenti/collaudo/e2e/*.sh`.
