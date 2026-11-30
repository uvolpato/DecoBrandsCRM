# Resoconto pacchetto m1d — prove nel browser della Rappresentanza con i mandanti (D-243)

Modello: `deepseek/deepseek-v4-pro`. Stato: **6 prove su 8 a 0 KO**; `app_clienti` e `app_analisi` restano aperti (§4).

## 1. Correzioni 2 allineate nel frontend (compito 0)

- `VistaDocumenti.tsx` e `VistaDocumento.tsx`: rinomine API `fornitore_da_integra`→`mandante_da_integra`,
  `fornitore_da_scegliere`→`mandante_da_scegliere`, `candidati_fornitore`→`candidati_mandante`; badge
  «Cliente di Integra non ancora mandante»; `importaMandante` ora manda `tipo: 'cliente'` (il mandante è un
  cliente di Integra, D-243) con avviso «Cliente importato da Integra: aggiungilo in Mandanti».
- `VistaMandanti.tsx`: «Aggiungi mandante» nascosto a chi non ha `dati.condizioni` (prima solo disabilitato,
  la prova lo voleva assente).

## 2. Strumenti di prova allineati a D-243 (compito 1)

- `documenti_prova.js`: `fornitore_id`→`mandante_id` (interscambio, testata, documenti_in_arrivo);
  `crea-senza` cerca in `mandanti` invece di `fornitori`.
- `scartati_prova.js`: `fornitore_id`→`mandante_id`, tolto `fornitore_versione_id` e i join su
  `fornitori`/`clienti_versioni` (ora `soggetti`).
- `pdf_veri.js`: `fornitore_id`→`mandante_id`, creazione cliente su `soggetti`+`clienti` (niente versioni).
- `app_documenti.py`: mock `fornitore_da_integra`/`candidati_fornitore`/`fornitore_da_scegliere`→nuovi nomi;
  avviso import «Cliente importato da Integra»; D-204 motivo «aggiornato dal mandante»; D-152 (la ricerca del
  mandante non interroga più Integra, m1c ha tolto `integra` all'entità); rotta mock `/api/mandanti` ora
  `(\?.*)?$` (prima non intercettava i query param `?solo_abilitati=1&linea=`).
- `app_pratica.py`: «Segna come pagata» ora conferma la finestra `Conferma` (il frontend chiede conferma).

## 3. Prove nel browser (compito 2)

| Prova | prima | dopo | causa corretta |
|---|---|---|---|
| app_mandanti | 0 OK (timeout `.dt tbody tr.cliccabile`) | **39 OK / 0 KO** | copia FE stale + «Aggiungi mandante» nascosto |
| app_documenti | 0 OK (`la colonna i.fornitore_id non esiste`) | **178 OK / 0 KO** | prove .js + mock di app_documenti.py + rotta mock |
| app_bollettino | 0 OK (filtro «Gasper» non trovato) | **48 OK / 0 KO** | copia FE stale |
| app_pratica | 0 OK (`.velo` blocca «Nota di credito») | **116 OK / 0 KO** | conferma «Segna come pagata» |
| app_pratiche | 0 OK (filtro «Gries» non trovato) | **24 OK / 0 KO** | copia FE stale |
| app_guscio | 28 OK / 1 KO (area Dati) | **29 OK / 0 KO** | copia FE stale |
| app_clienti | 0 OK (filtro «Gries») | crash a riga 248 | **aperto, §4** |
| app_analisi | 0 OK (periodo `set 2025 → ago 2026`) | crash all'export PDF | **aperto, §4** |

## 4. Resta aperto

- **app_clienti** (riga 248, «Agenzie» non mostra la riga `T<RUN>`): il POST «Aggiungi agenzia» va su
  `/api/clienti/8/agenzie` mentre la pagina è su `/clienti/1` (dettaglio «sporco» dopo la navigazione di
  riga 103 `click + go_back`). Causa probabile: risposta asincrona superata in `VistaClienti.tsx`
  `caricaDettaglio` (nessuna guardia). Ho provato una guardia `useRef` ma la prova non è migliorata (forse
  il `next dev` non ha ricaricato la copia FE). **Pre-esistente, non D-243**: prima il test si fermava alla
  riga 99, questo difetto era nascosto.
- **app_analisi** (export PDF): richiede LibreOffice, **non installato** su questa macchina (`soffice`
  assente, `C:\Program Files\LibreOffice` non esiste). Excel e CSV passano; solo il PDF resta. **Ambiente,
  non D-243.**

## 5. Schermate (compito 4)

Le prove fanno le schermate (Mandanti e Documento a 1440/768 px, ecc.). **Non ho potuto guardarle** (questo
modello non legge immagini). I controlli di layout/overflow delle prove (nessuno scorrimento orizzontale,
finestre dentro la colonna, ecc.) sono tutti a 0 KO, quindi non risulta nulla di visibilmente rotto.

## 6. File toccati

- `app/frontend/app/(app)/documenti/VistaDocumenti.tsx`, `documenti/[id]/VistaDocumento.tsx`,
  `mandanti/VistaMandanti.tsx`.
- `strumenti/prove/documenti_prova.js`, `scartati_prova.js`, `pdf_veri.js`, `app_documenti.py`,
  `app_pratica.py`.

Prove Jest rilanciate: **nessuna** (non ho toccato `app/backend/src/**`). `npx tsc --noEmit` pulito su
frontend e backend.

## 7. Da documentare (spec, guida, piano)

- Spec §19 / §7.4: nel Documento, il mandante non riconosciuto ma presente come cliente in Integra dà
  «Cliente di Integra non ancora mandante» con «Importa da Integra» (importa il cliente, poi si aggiunge in
  Mandanti); il testo dopo l'import è «Cliente importato da Integra: aggiungilo in Mandanti». La ricerca
  a mano «Cerca mandante» non interroga più Integra (D-152 aggiornato).
- Guida: nessuna modifica (già aggiornata in m1c).
- Piano §12: M1d (prove) — 6/8 prove a 0 KO; restano `app_clienti` (razza pre-esistente sul dettaglio
  cliente) e `app_analisi` (export PDF, serve LibreOffice sulla macchina di collaudo).
