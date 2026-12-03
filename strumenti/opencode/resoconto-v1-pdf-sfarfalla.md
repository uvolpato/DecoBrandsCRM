# Resoconto `v1-pdf-sfarfalla` — il visore PDF sfarfalla

Modello: `deepseek/deepseek-flash`. Data: 03/12/2026.

## Causa

Non era l'aggiornamento dal vivo (D-248) né le sagome: è un **ciclo di ridimensionamento** fra il
riquadro che scorre e la scala del disegno.

- `app/frontend/componenti/PdfEvidenziato.tsx:66` (prima della correzione): `const misura = () => setLarghezza(box.clientWidth)`
  — la scala del PDF è la **larghezza del riquadro**, misurata con `ResizeObserver` (righe 62–71) e
  usata per ridisegnare **tutte** le pagine (righe 121–159).
- Se la pagina è alta quasi quanto il riquadro (il caso: una scansione ruotata, orizzontale, in un
  riquadro verticale), la barra verticale entra → `clientWidth` cala di 15 px → il PDF si ridisegna
  più stretto → la pagina ora ci sta → la barra esce → `clientWidth` torna su → il PDF si ridisegna
  più largo → la barra rientra → **e ricomincia**, senza fermarsi: le barre di scorrimento appaiono e
  spariscono di continuo e il PDF si ridisegna a ogni giro.

Riprodotto in laboratorio (1440×900, pagina di prova alta 5 px più del riquadro, barre di
scorrimento vere): **32 cambi in 5 s**, `clientWidth` che oscilla 295 ↔ 280. Con la correzione: 0.

Non c'entravano: URL/blob ricreati (lo `src` è stabile, una sola chiamata `getDocument`), il
ridimensionamento dal vivo (la pagina del bollettino non ha `useAggiorna`) né le sagome.

## Correzione (codice minimo, nel componente: vale per Documenti, Pratica, Bollettino)

- `app/frontend/componenti/PdfEvidenziato.tsx`: il riquadro che scorre riceve la classe
  `visore-scorri`; la larghezza si misura con `Math.floor` e una **riduzione** si prende subito
  (il disegno non supera mai il riquadro), mentre un **aumento** sotto i 2 px è un arrotondamento
  del browser e non vale un ridisegno del PDF.
- `app/frontend/app/stile/stile.css`: `.visore-scorri { scrollbar-gutter: stable; }` — la barra
  verticale riserva **sempre** il suo spazio, quindi la larghezza non cambia più quando entra o esce.
  Nessuna classe nuova preesistente con quel nome (verificato con `grep` su `stile.css`).

## Prove (0 KO)

Nuova prova `strumenti/prove/app_visore_stabile.py` (Playwright):

- carica un bollettino con un PDF di prova, misura il riquadro e poi carica una pagina **alta quanto
  il riquadro** (la condizione del caso), a 1440 e a 768 px;
- per 5 s conta i cambi di dimensione e di disegno del visore e le richieste del PDF dopo
  l'assestamento: **0 cambi, 0 richieste** (prima della correzione: 4 KO, 32 cambi);
- «Adatta» (100%, nessuna barra orizzontale), zoom + (125%), zoom − (100%): ognuno con 0 cambi dopo
  l'assestamento;
- 768 px: la pagina non scorre di lato.

Esiti: `20 controlli, 0 KO` (`strumenti/collaudo/e2e/uscita/e2e/app_visore_stabile.txt`), schermate
`visore-1440.png` e `visore-768.png` nella stessa cartella. La prova rieseguita **senza** la regola
CSS dà `15 OK, 4 KO` (l'oscillazione torna): la prova coglie davvero il difetto.

Prova esistente dei documenti: `app_documenti` → `exit=0 OK=191 KO=0` (dopo `prepara.sh`, database
`decobrands_test_e2e_v1`).

La prova di Playwright di suo nasconde le barre di scorrimento (`--hide-scrollbars`): per vedere il
difetto il browser si lancia con `ignore_default_args=['--hide-scrollbars']`, come sul computer di chi
usa l'app.

All'apertura il PDF si chiede **due volte** in sviluppo: React StrictMode monta il componente due
volte. Non è una ricarica: dopo l'assestamento le richieste sono zero (è quello che la prova misura).

## Come eseguire le prove su Windows (Git Bash)

`prepara.sh`, `avvia-fe.sh` e `giro.sh` funzionano, ma `giro.sh` cerca `curl`, `netstat` e
`taskkill`, che Git Bash non ha, e `timeout`, che Git Bash ha (ma quello di Windows lo
scavalcherebbe). Comando esatto (dalla radice del progetto, Git Bash):

```bash
export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH:/c/Windows/System32:/c/Windows/System32/WindowsPowerShell/v1.0"
bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_v1
bash strumenti/collaudo/e2e/avvia-fe.sh
bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_v1 app_visore_stabile app_documenti
```

`System32` va **in coda**: davanti, il `timeout` di Windows prende il posto di quello di Git Bash e
`giro.sh` si ferma («opzione predefinita non consentita...»). `giro.sh` stampa
`utenti di prova NON creati` perché `utenti_prova.js` esce con codice 1 quando gli utenti ci sono già
(violazione della chiave `utenti_email_key`): la prova passa lo stesso.

## Documentazione

- `strumenti/regole-interfaccia.md`: regola 31b (visore PDF stabile).
- `specifica-crm-provvigioni.md` §16.4: una riga *Perché* + versione 9.36 in testa.
- Rigenerate le pagine della documentazione con `genera-pagine-doc.py`.

Guida in linea, `LEGGIMI.md`, catalogo dei componenti e piano del lavoro restano invariati: per chi
usa l'app nulla cambia (stessi pulsanti, stessi testi), sparisce solo lo sfarfallio.

## Non toccato

`app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx` (pacchetto r1 in corso): la causa non
era lì, la pagina usa il componente senza modifiche. Niente backend.
