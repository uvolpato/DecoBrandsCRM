# Resoconto — a7: ordini in Excel, conversione in PDF al caricamento (D-250, modifica D-60)

Fatto con `deepseek/deepseek-v4-pro`. Tutto il lavoro è in `main` non committato (niente commit/push).

## Correzione 1 (dopo la revisione)
**Problema**: il profilo di LibreOffice era unico per processo (`DOCUMENTI_DIR/.lo-<pid>`). Due
conversioni contemporanee (più utenti che caricano Excel insieme, D-248, o un Excel e un'esportazione)
usavano lo stesso profilo: LibreOffice lo bloccava e la seconda falliva.

**Scelta e perché**: profilo **dentro la cartella temporanea di ogni conversione** (che già si cancella),
non una coda. La coda serializza solo dentro un processo e resta fragile (un `soffice.bin` che sopravvive
a `soffice.com` tiene il profilo occupato); un profilo per conversione toglie del tutto lo stato
condiviso: ogni conversione è isolata, il profilo sparisce con la cartella (nessun orfano) e due
conversioni vanno davvero in parallelo. Costo misurato: un profilo nuovo costa ~6–8 s contro ~1,7 s
riusato (domina l'avvio di LibreOffice), accettabile per la correttezza.

**File**: `src/converti-pdf.ts` (tolti `inCoda` e `profilo()`; il profilo ora è
`pathToFileURL(join(dir, 'profilo'))` dentro `soffice`). Prova aggiunta in
`test/documenti-excel.spec.ts`: «due Excel convertiti insieme (Promise.all): entrambi 201 e PDF validi».

**Prove rilanciate**: `documenti-excel`, `analisi`, `liquidazioni` → **45 OK, 0 KO**; `tsc --noEmit`
pulito.

## Decisione
Gli Excel (`.xlsx`, `.xlsm`, `.xls`) si accettano e si convertono in PDF con LibreOffice al
caricamento (a mano e per email). Il PDF diventa il documento; l'originale si conserva in
`documenti_in_arrivo.file_originale` e si scarica dalla pagina del documento. Doppioni sull'originale.
Se LibreOffice manca o la conversione fallisce: rifiuto chiaro ed evento, nessun file orfano.

## Come escono i file veri (prova a mano, dati MAI copiati nel repository)
Ho convertito con `C:\Program Files\LibreOffice\program\soffice.com` i tre file indicati, in una
cartella temporanea, e misurato pagine e orientamento del PDF prodotto.

| File | fogli | senza correzioni | con «orizzontale + adatta alla larghezza» |
|---|---|---|---|
| `Briantea 36785501 order Data.xlsx` | 1 (20 colonne × 115 righe) | **76 pagine** verticali | **13 pagine** orizzontali (MediaBox 842×595) |
| `ordine Gasper GmbH 20.06.2025 - modificato.xlsx` | 1 (18 × 49) | 16 pagine verticali | (niente page setup nel file) |
| `ORDINE Linea Verde-Gasper 2026.xls` | 1 | 2 pagine verticali | com'è (il `.xls` non passa da ExcelJS) |

Il foglio largo (Briantea) senza correzioni si spaccava in 76 pagine verticali: illeggibile. Con
`orientation: landscape` + `fitToWidth: 1` scende a 13 pagine orizzontali, leggibile. Quindi la
conversione degli `.xlsx`/`.xlsm` imposta il page setup prima di convertire; il `.xls` si converte
com'è (ExcelJS non legge il formato binario, LibreOffice sì). Il `.xls` reale esce già in 2 pagine:
accettabile.

## Migrazione
`prisma/migrations/20261201160000_file_originale`: `ALTER TABLE documenti_in_arrivo ADD COLUMN
file_originale VARCHAR(255)` — additiva, NULL per i PDF e le foto, nessun backfill, nessun indice
(non si cerca mai per `file_originale`). `schema.prisma` allineato.

## File toccati
- **`app/backend/src/converti-pdf.ts`** (nuovo): `percorsoSoffice`, `sofficeDisponibile`, `convertiPdf`
  (per l'esportazione) e `excelInPdf` (per il caricamento, con page setup). Un solo punto di verità:
  `soffice` si lancia qui con `execFile` e argomenti separati, in una cartella temporanea **sotto
  `DOCUMENTI_DIR`** (non `/tmp`), con `timeout` 120 s e pulizia. Profilo per processo (`.lo-<pid>`).
- **`app/backend/src/esporta-liquidazione.ts`** e **`analisi.ts`**: usano `convertiPdf` condiviso
  (rimosso il codice soffice duplicato).
- **`app/backend/src/documenti.ts`**: `formato` riconosce l'Excel dai byte ZIP/OLE + estensione;
  `riceviDocumento` converte (dopo il controllo del doppione), salva il PDF in `file_percorso` e
  l'originale in `file_originale`, doppioni sull'originale, rifiuto chiaro + evento
  `documento.upload` `errore` in `convertiExcel`; rotta `GET /api/documenti/:id/originale`
  (stessi permessi del PDF, percorso solo dal database); il dettaglio espone `file_originale`.
- **`app/backend/src/sistema.ts`**: `pulisciScartati` elimina anche `file_originale` (altrimenti
  l'Excel di uno scartato restava orfano).
- **`app/frontend/app/(app)/documenti/VistaDocumenti.tsx`**: testi del caricamento («gli Excel si
  convertono in PDF») e `accetta` con `.xlsx/.xls`.
- **`app/frontend/app/(app)/documenti/[id]/VistaDocumento.tsx`**: link «Scarica l'Excel originale»
  quando `file_originale`.
- **`app/frontend/lib/guida.ts`**: voci aggiornate (Comandi, Documenti, bollettini).
- **test**: `documenti-excel.spec.ts` (nuovo); aggiornati `casella.spec.ts`,
  `documenti-pratica.spec.ts`.
- **`strumenti/collaudo/e2e/prepara.sh`**: `cygpath -w` su `$FE` (difetto a6: robocopy non copiava).
- **`strumenti/prove/app_subagenti.py`**: «Fornitori» → «Mandanti».
- **`strumenti/prove/app_documenti.py`**: prova browser D-250 (Excel caricato → link all'originale).
- **Documentazione**: spec (D-250 in §19, *Perché* nel caricamento §6.5, D-60 annotata «modificata da
  D-250», `file_originale` nella tabella §4.2.12, versione 9.29); `piano-lavoro-crm.md` F7-A34;
  `app/README.md` (LibreOffice obbligatorio); `lib/guida.ts`; pagine doc rigenerate.

## Prove
- **Jest** (su `decobrands_test_m1`, `DATABASE_URL_TEST`): `documenti-excel.spec.ts` 4/4 (conversione
  reale, doppione, LibreOffice mancato con convertitore finto → 415 + evento + niente orfani,
  permessi del download); `casella.spec.ts` + `documenti-pratica.spec.ts` + `documenti.spec.ts` +
  `scartati.spec.ts` + `sistema.spec.ts` allineati: **0 KO**. `tsc --noEmit` pulito.
- **Browser** (Playwright, `decobrands_test_e2e_a7`, `app_documenti`): **191 OK, 0 KO**, comprese le
  due nuove `OK D-250` (Excel caricato e convertito; link «Scarica l'Excel originale» nella pagina).

## Review (skill caricate davvero)
`owasp-security`, `postgresql-code-review`, e controllo di correttezza/complessità.
- Comando esterno: `execFile` con argomenti separati, nomi dei file generati dal server, nessun input
  del browser nel comando → nessuna command injection.
- Percorso del download: `resolve` + `startsWith(radice + sep)`, valore solo dal database → nessuna
  path traversal (come `:id/file`).
- Header di risposta: `encodeURIComponent` + `nosniff`, `attachment` (come il file PDF).
- Migrazione: additiva, coerente con le convenzioni esistenti (VARCHAR(255), NULL), nessun indice
  superfluo.
- Rischio basso segnalato: un `.xlsx` è uno ZIP; il caricamento è limitato a `DOCUMENTI_MAX_MB` e a
  operatori autenticati, ma un archivio malevolo resta un potenziale decompression bomb (mitigato dal
  tetto e dal permesso). Niente XXE (ExcelJS/JSZip, non un parser XML nativo).

## Ore
Attività **F7-A34**, **6 h da approvare** (stima: migrazione e modulo condiviso 2 h, backend documenti
2 h, frontend e guida 1 h, prove e documentazione 1 h). Dentro le stesse ore le due correzioni dei
difetti di a6 (`prepara.sh`, `app_subagenti.py`).

## Cosa fare in produzione
1. **LibreOffice sul server**: `C:\Program Files\LibreOffice\program\soffice.com` (o `SOFFICE` nel
   `.env`). Senza, gli Excel si rifiutano con «Non riesco a convertire l'Excel in PDF» (il resto
   dell'app funziona).
2. Il proxy (Caddy) aspetta già 190 s per il PDF; la conversione degli Excel ha lo stesso tetto di
   120 s di quella delle liquidazioni.
3. **Nota**: all'abbinamento il PDF va in `pratiche/…` (`archivia`), l'originale Excel **resta in
   `in_arrivo/…`** e resta scaricabile dalla pagina. Non è spostato insieme al PDF (semplificazione):
   se in futuro servirà l'originale «accanto» alla pratica, va esteso `archivia` a spostare anche
   `file_originale` (e la pulizia dei file `in_arrivo` orfani, già prevista come F5-A5, dovrà
   tenere conto di questi originali).
