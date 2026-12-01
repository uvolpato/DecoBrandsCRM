# Resoconto a6 — «Torna a …» = la pagina precedente vera (D-249) + ore approvate

Data: 02/12/2026. Modello: `deepseek/deepseek-flash`. Pacchetto: `strumenti/opencode/a6-torna-indietro.md`.

## Causa

`componenti/Pagina.tsx` teneva **una sola variabile** `ultima` (l'ultimo percorso aperto) e il pulsante
faceva `router.back()`. Due conseguenze:

- il pulsante nominava l'**ultimo indirizzo aperto**, non la pagina a cui il tasto Indietro porta davvero:
  Documenti → documento → «Torna ai Documenti» → di nuovo sull'elenco, il pulsante puntava al documento
  appena lasciato (e restava lì: due «passi» diversi per lo stesso gesto);
- senza una pagina precedente dentro l'app il pulsante poteva comunque comparire (accesso diretto, link,
  ricarica), perché `ultima` sopravviveva alla navigazione.

## Correzione (§7.12, D-249)

`app/frontend/componenti/Pagina.tsx`:

- al posto di `ultima` una **pila** di percorsi `pila` + indice `inPila` (livello di modulo, quindi per
  scheda del browser; una ricarica la svuota);
- andando avanti si **aggiunge** un passo; con i tasti del browser (`popstate`, ascoltato all'avvio del
  modulo, prima di Next) ci si **sposta** nella pila indietro o avanti; cambiare solo la query non è una
  pagina nuova (`usePathname` non la contiene);
- il pulsante mostra `pila[inPila - 1]` con l'articolo di `ARTICOLO` e fa `router.back()`; **pila vuota =
  niente pulsante**;
- un indirizzo che si **corregge da solo** non è una pagina nuova: `indirizzoCorretto(percorso)` va chiamato
  prima del `router.replace` in `liquidazioni/page.tsx` (rotta corta → trimestre) e nelle viste a due
  colonne `clienti`, `mandanti`, `subagenti` (prima riga scelta da soli). Se l'indirizzo è quello di prima che
  diventa più preciso (`/clienti` → `/clienti/5`) il passo si sostituisce; se la pagina è nuova
  (`/liquidazioni` → `/liquidazioni/2026/4`) si aggiunge. Così non ricompare il difetto A6-19 («Torna ai
  Clienti» mentre si è sui Clienti).

Nessuna libreria, nessun `history.state`, nessuna modifica all'archivio della memoria della schermata
(`useMemoria`/`useScorrimento` restano come sono).

## Prove (browser, database `decobrands_test_e2e_a6`, frontend di prova 8071)

Controlli nuovi in `strumenti/prove/app_guscio.py` (D-249):

| Controllo | Esito |
|---|---|
| accesso diretto a `/documenti`: niente «Torna a …» | OK |
| Documenti → documento: «Torna ai Documenti» | OK |
| pulsante → elenco nello stesso stato (filtro «Da controllare» ancora scelto) **senza** pulsante | OK |
| ricarica della pagina: pila vuota, niente pulsante | OK |
| Oggi → Pratiche: «Torna a Oggi» | OK |
| → Pratica: «Torna alle Pratiche» | OK |
| pulsante → Pratiche: «Torna a Oggi» (la pagina prima della pratica) | OK |
| tasto Indietro del browser da Pratiche → Oggi: il pulsante sparisce | OK |
| tasto Avanti: torna «Torna a Oggi» | OK |

La prova crea il documento di prova con `documenti_prova.js crea` e lo **toglie** alla fine
(`togli`), altrimenti le prove successive lo trovano nella coda (visto: faceva fallire
«Solo i miei» in `app_documenti`).

Giro completo su database rifatto (`prepara.sh` → 0 errori), un backend fresco per prova:

| Prova | Prima | Dopo |
|---|---|---|
| `app_guscio` | 28 OK / 1 KO (run del 29/11) | **39 OK / 0 KO** |
| `app_f7_collaudo` | 183 OK / 0 KO | **183 OK / 0 KO** (con D-249: tutte le voci «Torna a …» del menu, Liquidazioni compresa) |
| `app_documenti` | 189 OK / 0 KO | **189 OK / 0 KO** |
| `app_pratica` | 121 OK / 0 KO | **121 OK / 0 KO** |
| `app_mandanti` | 39 OK (m1d) | **39 OK / 0 KO** |
| `app_clienti` | 59 OK | **59 OK / 0 KO** |

`npx tsc --noEmit` del frontend: pulito. Nessun errore JavaScript nelle pagine (lo controlla `app_guscio`).

Controllo visivo: `app-documento-1440.png` e `app-documento-768.png` (in
`strumenti/collaudo/e2e/uscita/e2e/app_documenti/`) — «‹ Torna ai Documenti» accanto a Guida, una riga a
1440 px e a 768 px, niente scorrimento orizzontale.

### Cose viste che non sono di questo pacchetto

- `app_subagenti` esce con errore: la prova clicca la voce di menu **«Fornitori»**, che dopo M1 non esiste
  più (ora «Mandanti»). Prova da riallineare (fuori dagli obiettivi di a6).
- `app_clienti` e `app_pratica` falliscono se rilanciati **sullo stesso database** già usato da un giro
  precedente (agenzia e nota di prova già presenti: «il titolo della scheda conta la nota (1)»,
  «Aggiungi agenzia»). Con il database rifatto da `prepara.sh` sono a 0 KO.
- `strumenti/collaudo/e2e/prepara.sh` passa a `robocopy` il percorso di destinazione in forma **Unix**
  (`/c/Progetti/...`): su questa macchina la copia del frontend non avviene (la cartella `fe` resta quella di
  prima) e le prove girano sul codice vecchio. Ho copiato a mano con i percorsi Windows prima di ogni giro;
  conviene correggere `prepara.sh` (fuori dai file ammessi di questo pacchetto).

## Documentazione

- `app/frontend/lib/guida.ts`: voce «‹ Torna a …» riscritta — torna alla **pagina di prima, quella vera**;
  compare **solo se c'è una pagina precedente dentro l'app** (niente su un indirizzo aperto da un
  collegamento o dopo una ricarica).
- `specifica-crm-provvigioni.md`: §7.12 riga *Perché (D-249)*, riga **D-249** in §19 (02/12/2026, chi: Ugo),
  versione **9.28** in testa.
- `piano-lavoro-crm.md`: **F7-A32 (6 h)** e **F7-A33 (8 h)** passate a «approvate da Ugo il 02/12/2026»
  (titolo e riga *Ore*), con la nota che questa correzione (D-249) sta dentro F7-A33 **senza ore nuove**;
  versione **2.27** in testa.
- `python strumenti/genera-pagine-doc.py` lanciato: `prototipo-crm/specifica.html` e `preventivo.html`
  rigenerati.

## Cosa resta aperto

- Le tre prove da riallineare/da rendere ripetibili elencate sopra (`app_subagenti`, stato condiviso di
  `app_clienti`/`app_pratica`, copia di `prepara.sh`).
- Resta un caso limite della pila: un `popstate` che cambia **solo la query** (nessuna pagina dell'app oggi lo
  usa come pagina) non aggiorna la pila; il pulsante resta quello giusto perché la pila non si muove.
