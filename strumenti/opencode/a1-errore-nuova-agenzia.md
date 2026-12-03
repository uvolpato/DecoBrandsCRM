# Pacchetto a1 — Errore in «Nuova agenzia per GARDEN ORCHIDEA SRL» (caso di produzione, diagnosi)

Modello: `deepseek/deepseek-v4-pro` (agenzie, percentuali, dati veri). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`.

## Caso di Ugo (03/12, produzione)
Da **Documenti**, su un ordine da controllare, Ugo apre la finestra **«Nuova agenzia per GARDEN ORCHIDEA SRL»**
(campi: Mandante, Subagente, Codice cliente presso il mandante, Quota %, «Al subagente per questo cliente», Provvigione
al subagente, «Valido dal» **01/01/2020**, «Valido al»). Premendo **Crea** compare un **messaggio rosso** in fondo alla
finestra che parla di «… dal 2020-01-01 …» (nella schermata non si legge tutto; probabilmente agenzia/percentuale già
esistente o sovrapposta per quel cliente e mandante). Ugo chiede: **perché?**

## Cosa fare
1. **Diagnosi in sola lettura** su `decobrands_db` (solo `SELECT`; URL = riga `DATABASE_URL` di `app/backend/.env`
   presa con grep): trova nel codice tutti i messaggi d'errore della creazione agenzia che contengono la data
   (backend + finestra frontend), e nei dati il cliente GARDEN ORCHIDEA SRL: agenzie/legami esistenti per i suoi
   mandanti, periodi di validità, codici cliente presso il mandante, eventi di registro di oggi sulla creazione
   agenzia (errore registrato?). Ricostruisci quale controllo è scattato e su quali righe.
2. **Giudizio**: l'errore è **giusto** (c'è davvero un'agenzia sovrapposta: allora cosa deve fare Ugo, es. aprire
   quella esistente o chiuderla con «Valido al») o è un **difetto** (controllo sbagliato, data predefinita 01/01/2020
   di D-251 che crea sovrapposizioni inevitabili, messaggio poco chiaro, confronto su mandante/linea sbagliato)?
3. Se è un **difetto**: correggilo (V12 sul backend, V13 una transazione). Se l'errore è giusto ma il messaggio non
   dice cosa fare: rendilo chiaro (quale agenzia esiste, dal–al, e un link/azione per aprirla). Niente scritture su
   `decobrands_db`.

## Prove (solo se cambi codice)
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = la riga `DATABASE_URL` con `decobrands_db` → `decobrands_test_m1`):
  il caso ricostruito + le suite esistenti delle agenzie: 0 KO.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_a1 <prova>`): prova esistente delle agenzie/documento.
  0 KO. Schermate a 1440 e 768 della finestra in `strumenti/collaudo/e2e/uscita/e2e/app_nuova_agenzia/`.

## Attenzione: lavoro in parallelo
Sono in corso **n1** (pagamenti negativi) e **b1** (bollettini). Non toccare quei file. Se cambi spec/piano/guida,
rileggi la sezione subito prima di modificarla e cambia solo le tue righe; usa **D-260** e **F7-A41**; **non** alzare la
versione in testa alla spec.

## Resoconto
`strumenti/opencode/resoconto-a1-errore-nuova-agenzia.md`: testo esatto del messaggio, controllo che è scattato
(file:riga), righe del db coinvolte (id, date), giudizio (giusto/difetto), cosa deve fare Ugo adesso, correzione fatta.

## Regole
- `decobrands_db` **solo SELECT**; mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera
  di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero e applica i rilievi veri.
