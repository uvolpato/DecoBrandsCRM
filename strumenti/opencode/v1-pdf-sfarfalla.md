# Pacchetto v1 — Il visore PDF sfarfalla (barre di scorrimento che appaiono e spariscono di continuo)

Modello: `deepseek/deepseek-flash`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Caso (03/12, produzione, schermo di Matteo)
Pagina del bollettino (`/bollettini/:id`), riquadro «Bollettino del mandante» con il PDF (barra zoom «− 100% + Adatta»).
Il PDF **sfarfalla**: le barre di scorrimento appaiono e spariscono velocemente, come se il PDF si ricaricasse o si
ridimensionasse di continuo. Il PDF del caso è una scansione **ruotata** (pagina orizzontale in un riquadro
verticale). **DOGMA (CLAUDE.md §4 0c)**: la correzione è nel componente del visore, per ogni pagina che lo usa
(Documenti, Pratica, Bollettino…), non per quel PDF.

## Cosa fare
1. Trova il componente del visore PDF del frontend (`app/frontend/componenti/…`) e le pagine che lo usano.
2. Cause probabili da verificare (scrivi quale era):
   - **ciclo di ridimensionamento**: «Adatta» calcola la scala sulla larghezza del contenitore → appare la barra
     verticale → la larghezza cala → nuova scala → la barra sparisce → … (`ResizeObserver` che si rialimenta);
   - **ricarica a ogni render**: URL/blob del PDF o oggetto opzioni ricreati a ogni render (nuovo `URL.createObjectURL`,
     `?t=`), oppure l'aggiornamento dal vivo ogni 10 s (D-248) o le sagome (D-59) che rimontano il visore;
   - dimensioni che oscillano con pagine ruotate (larghezza/altezza scambiate).
3. Correggi in modo generale, con codice minimo: es. `scrollbar-gutter: stable` sul contenitore che scorre, scala
   ricalcolata solo se la larghezza cambia oltre una soglia (o arrotondata), niente ricalcolo da un resize causato dalla
   propria barra; documento caricato una volta per URL stabile (memo), il visore non si rimonta con l'aggiornamento dal
   vivo se il file non è cambiato.
4. Controlla con grep su `stile.css` che le classi nuove non esistano già.

## Non toccare
`app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx` (è in corso il pacchetto r1): se la causa è lì, fermati e
scrivilo nel resoconto. Niente backend.

## Prove
Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
`prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_v1 <prova>`): prova nuova `app_visore_stabile.py`: apre
una pagina con il PDF (anche ruotato/orizzontale, a 1440 e a 768), conta per 5 s i cambi di dimensione/scala del
visore e le richieste del PDF (`page.on('request')`): devono essere 1 caricamento e nessuna oscillazione dopo
l'assestamento; poi «Adatta», zoom +/−, e di nuovo stabile. Più la prova esistente dei documenti. 0 KO. Schermate 1440 e
768 in `strumenti/collaudo/e2e/uscita/e2e/app_visore_stabile/`. Se gli script `.sh` non partono (fine riga CRLF),
scrivilo nel resoconto con il comando esatto da lanciare.

## Documentazione
Riga in `strumenti/regole-interfaccia.md` (visore PDF stabile: niente ciclo di ridimensionamento, `scrollbar-gutter`).
Spec §16.4 (componente visore) solo una riga *Perché*. Niente D nuova. Poi
`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Resoconto
`strumenti/opencode/resoconto-v1-pdf-sfarfalla.md`: causa (file:riga), correzione, prove con esiti.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Codice minimo.
- Skill (strumento `skill`): `vercel-react-best-practices`, `playwright-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
