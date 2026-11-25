# Pacchetto `p4-frontend-linee-anagrafiche` — selettore della linea e pagine anagrafiche (D-224…D-226)

Modello: DeepSeek Flash. Solo **frontend** (`app/frontend`). Parte dopo P3 (commit `0f663e2`). In
parallelo gira un pacchetto backend (`paese-piva`): **non toccare** `app/backend`.

## Leggi prima
- `strumenti/opencode/resoconto-p3-backend-linee.md` (**elenco delle API con `?linea` e dei campi
  nuovi**: è il contratto di questo lavoro).
- `specifica-anagrafica-integra.md` §1.1, §4.1–§4.3, §7 riga P4.
- `CLAUDE.md` §3 (regole delle pagine: componenti esistenti, filtri standard, `CRM.registra`, sagome),
  `strumenti/regole-interfaccia.md`.
- Resoconti di P1a, P1b (pagina Subagenti in sola lettura).

## Compito
1. **Selettore della linea** «Rappresentanza / Distribuzione» nelle viste di periodo: Oggi, Pratiche,
   Bollettini, Bollettino, Liquidazioni, Analisi (e le esportazioni che partono da lì). Un componente
   solo, riusato (cerca prima se esiste un segmento/selettore adatto nei componenti; se serve un
   componente nuovo, parametrico). La scelta si ricorda (come gli altri filtri, `registra`/stato della
   schermata) e passa `?linea=` a ogni chiamata della pagina. Default Rappresentanza.
2. **Pagine anagrafiche**: Soggetti, Clienti, Fornitori, Subagenti
   - P.IVA mostrata `IT 01234567890` (prefisso + numero);
   - cliente: elenco delle **sedi** con indirizzo (dal soggetto sede), tipo, spedizione;
   - soggetto che è solo sede: «Sede di <cliente>» con collegamento;
   - agente: codice Integra, agente padre, «Direzione Decobrands» per `030`; dati da Integra in sola
     lettura con il testo «Dati da Integra».
3. **Percentuali, eccezioni, legami agente × cliente × fornitore** (scheda del fornitore o dove stanno
   oggi): si vedono e si modificano **per linea** (selettore o due sezioni), mandando la linea al server.
4. Niente pagine nuove, niente classi CSS nuove se non servono (`grep` su `app/frontend` e
   `stile.css` prima di crearne una).

## File ammessi
`app/frontend/**` (.ts/.tsx; CSS solo se indispensabile), `prototipo-alternativo/assets/guida.js`
(testi: selettore della linea, sedi, agenti), `strumenti/opencode/resoconto-p4-frontend-linee-anagrafiche.md`.
**Vietati**: `app/backend`, spec, piano, `CLAUDE.md`, `package.json`.

## Regole
- V12: il frontend manda solo la scelta (linea, id, valori); nessun calcolo.
- Codice minimo (ponytail), commenti `// D-226 §19` nei punti non ovvi. Italiano nell'interfaccia.
- ⚠ **MAI `/tmp`**, mai percorsi fuori dalla radice del progetto, mai `>` verso file esterni: permesso
  negato = sessione chiusa senza resoconto. Niente `cd`, `&`, lettura di `.env`, commit, push, porte
  8001/8002, niente avvio dell'app (il controllo visivo lo fa Claude Code).

## Prove (0 KO)
`npx --prefix app/frontend tsc --noEmit -p app/frontend` (o l'equivalente senza `cd`) e la build di
lint se esiste. Scrivi nel resoconto **quali schermate guardare** (rotta + cosa verificare) per il
controllo visivo a 1440 e 768 px.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `vercel-react-best-practices`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p4-frontend-linee-anagrafiche.md`: file toccati, componente del
selettore, pagine cambiate, schermate da guardare, rilievi, punti critici per Ugo, «Da documentare».
Riepilogo ≤ 10 righe.
