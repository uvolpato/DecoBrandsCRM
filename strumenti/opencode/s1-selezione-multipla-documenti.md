# Pacchetto s1 — Selezione multipla in Documenti e Scartati (D-255)

Modello: `deepseek/deepseek-v4-pro` (operazioni sui documenti, permessi, transazioni). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Richiesta di Ugo (03/12)
«Un flag accanto a ogni documento inserito, così se devo cancellare più documenti non lo faccio uno per uno ma ne
seleziono più insieme. Stessa cosa nei documenti scartati.»

## Cosa fare
1. **Documenti** (`app/frontend/app/(app)/documenti/VistaDocumenti.tsx`, elenco «Da controllare» con
   `ElencoSelezionabile` di `componenti/Flussi.tsx`): una casella accanto a ogni documento + «Seleziona tutti» (quelli
   visibili con i filtri) + barra con «N selezionati» e **«Scarta selezionati»**. «Cancellare» qui è lo **scarto**
   (come il singolo «Scarta il documento» di `VistaDocumento.tsx` ~riga 527): stessa finestra (motivo obbligatorio,
   nota, casella «Ho capito…»), il motivo vale per tutti. Il clic sulla riga continua ad aprire il documento a destra;
   la casella non lo apre. Stesso permesso del singolo scarto.
2. **Scartati** (`app/(app)/scartati/VistaScartati.tsx`, DataTable): casella per riga + seleziona tutti (pagina o
   tutto l'elenco filtrato: scegli il comportamento più chiaro e scrivilo) + **«Recupera selezionati»** e **«Elimina
   selezionati»** (solo amministratore/superutente, come oggi riga 48), con `ConfermaGrave` che dice quanti.
3. **Componenti parametrici**, niente codice pagina per pagina: selezione multipla opzionale in `DataTable`
   (prop tipo `selezione={{ scelti, onCambia }}`) ed `ElencoSelezionabile`; una barra delle azioni sui selezionati
   riusabile. Aggiungili al catalogo `app/(app)/componenti/page.tsx` e alla spec §16.4. Le tabelle senza la prop non
   cambiano. Controlla con grep su `stile.css` che le classi nuove non esistano già (un doppione `.voce` ha già rotto
   una pagina). Selezione azzerata al cambio filtro/pagina dati; dopo l'azione l'elenco si ricarica.
4. **Backend** (V12, V13): rotte nuove a elenco, es. `POST /api/documenti/scarta` `{ ids, motivo, nota }`,
   `POST /api/scartati/recupera` `{ ids }`, `POST /api/scartati/elimina` `{ ids }` — riusa la logica delle rotte
   singole (estrai una funzione, non copiarla). Dal browser solo gli id e motivo/nota; il server ricontrolla permessi,
   stato di **ogni** documento (`SELECT … FOR UPDATE`), un evento di registro per documento come oggi. **Una
   transazione**: tutto o niente; se un documento non è più nello stato giusto (già scartato, già recuperato, altri
   l'hanno toccato) l'operazione si ferma con 409 e un messaggio che dice quale. File su disco tolti solo **dopo il
   commit** (come l'eliminazione singola). Limite di id per richiesta (es. 200, 400 oltre), id unici e interi.
5. **Registro imprevisti (D-254)**: dopo lo scarto multiplo **niente pannello** (il motivo dello scarto c'è già);
   scrivilo nella riga D-255.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con
  grep, `decobrands_db` → `decobrands_test_m1`): scarto multiplo, recupera multiplo, elimina multiplo (file tolti),
  permessi (utente non amministratore → 403 su elimina), tutto-o-niente con un id in stato sbagliato (nessuno
  cambiato), id doppi/oltre il limite → 400, eventi di registro uno per documento. Poi le suite esistenti di
  documenti e scartati: 0 KO.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_s1 <prova>`, **una prova per db ricostruito**): nuova
  `app_selezione_multipla.py` (seleziona 2–3 documenti → Scarta selezionati → compaiono in Scartati → recupera 1,
  elimina gli altri), più `app_documenti` e `app_scartati` (se c'è) invariate. 0 KO. Schermate a 1440 e 768 di
  entrambe le pagine con la selezione attiva, salvate in `strumenti/collaudo/e2e/uscita/e2e/app_selezione_multipla/`.

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezioni Documenti e Scartati + §16.4 + riga **D-255** in §19 (03/12/2026;
selezione multipla in Documenti e Scartati; perché: con l'import Ugo deve togliere molti documenti e farlo uno per uno
è lento; tutto-o-niente per non lasciare metà elenco fatto in silenzio; chi: Ugo) + versione 9.33 in testa.
`app/frontend/lib/guida.ts` (pulsanti nuovi). `piano-lavoro-crm.md`: attività F7-A37 con le ore reali **da
approvare**. Poi `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Niente migrazioni (non servono). Rimandi `// D-255 §19` nei punti non ovvi. Codice minimo.
- Skill (strumento `skill`): `owasp-security`, `nestjs-best-practices`, `vercel-react-best-practices`,
  `playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero e applica i rilievi veri.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/**`,
`specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-s1-selezione-multipla.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-s1-selezione-multipla.md`: rotte e componenti (file:riga), comportamento di «Seleziona
tutti», prove con numeri, schermate, review, ore.
