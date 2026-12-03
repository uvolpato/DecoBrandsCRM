# Decobrands CRM — istruzioni per gli agenti (Claude Code, OpenCode)

Questo file si carica all'avvio della CLI nella cartella del progetto. Dà la visione
d'insieme, le regole di lavoro e dove trovare tutto. I dettagli stanno nei documenti citati:
leggili prima di cambiare qualcosa.

## 1. Il progetto in breve

> ⚠ **Il CRM è il primo pezzo del Sistema Informativo Aziendale di Decobrands** (D-43): un
> portale aziendale generale in cui entreranno altri moduli (vendita diretta, Gestione Ordini,
> …). Nomi, accesso, utenti, ruoli e stile si pensano per il portale, non solo per le
> provvigioni. È **software proprietario** sviluppato internamente (patent box): niente
> licenze open source sul codice nostro, copyright Decobrands S.r.l.

Decobrands SRL fa da **agente** per alcuni fornitori (Gries, Gasper, Ing's, Nordgarten, …)
verso i clienti (garden center, vivai) e si appoggia a **subagenti** che seguono i clienti.
Il CRM segue il ciclo delle provvigioni:

1. **Documenti**: ordini, conferme, fatture, note di credito e bollettini dei fornitori
   arrivano da un ingresso unico (casella email + caricamento). Vengono letti in locale
   con **GLM-OCR** (server GPU, vLLM), controllati e abbinati.
2. **Pratiche**: ogni ordine a fornitore è una pratica. Lo stato si ricava dai documenti
   arrivati (attesa conferma → attesa fattura → fatturata), non si scrive a mano.
3. **Bollettini**: ogni mese ogni fornitore comunica le provvigioni che riconosce a
   Decobrands. Il CRM le confronta con il proprio calcolo (riconciliazione "a cerniera").
4. **Liquidazioni**: ogni trimestre si pagano le provvigioni ai subagenti; il prospetto si
   esporta in Excel, PDF o CSV.
5. **Incassi dei clienti**: Decobrands non incassa, incassa il fornitore. Le regole:
   - provvigioni **sul fatturato**: se il cliente non paga, il fornitore storna e poi
     riaccredita. Lo storno va nella **liquidazione successiva**: il mese dopo per
     Decobrands, il trimestre dopo per il subagente, come voce negativa;
   - provvigioni **sul maturato**: la provvigione è riconosciuta nel mese in cui il
     cliente paga.
6. **Analisi**: BI per periodo, fornitore, subagente, cliente, con esportazione.

Anagrafiche: **clienti, fornitori e agenti solo da Integra** (gestionale; viste sul database,
sincronizzazione ogni pochi secondi), in sola lettura. I **subagenti** sono gli **agenti di
Integra** (D-225): non si gestiscono più a mano nel CRM, che li legge dalle viste.

La **vendita diretta** (ordini cliente, articoli, giacenze, alias e kit, esportazione per
Integra) è progettata ma **spenta**: ampliamento futuro (spec §17). Nel prototipo si
accende con `index.html?vendita=1`.

Persone: **Ugo Volpato** (sviluppatore, referente del progetto), **Matteo** (Decobrands,
cliente).

## 2. Dove sta cosa

| Percorso | Cosa contiene |
|---|---|
| `specifica-crm-provvigioni.md` | **Specifica** per chi sviluppa l'app (versione in testa). Fonte di verità di regole, schermate, componenti, API |
| `specifica-crm-provvigioni.md` §19 | **Registro delle decisioni D-01…**: cosa si è deciso e **perché** |
| `piano-lavoro-crm.md` | Fasi e attività (ore, dipendenze, file del prototipo da replicare); le ore fuori preventivo sono segnate **da approvare** |
| `PRD-crm-provvigioni.md` | PRD unico: problema, utenti, misure, storie con criteri, fuori ambito, rischi, domande e incoerenze fra i documenti (sintesi; vince la spec) |
| `specifica-automazione-llm.md` | Specifica tecnica della fase LLM e agenti in locale (A1–A8, `suggerimenti`, ombra → attivazione, V12) |
| `specifica-anagrafica-soggetti.md` | **Proposta** di anagrafica unica a soggetti, **additiva**: master nuovo sopra `clienti`/`fornitori` esistenti, senza rinominare tabelle né toccare le FK. Con DDL, compatibilità, import e decisioni aperte |
| `specifica-anagrafica-integra.md` | **Anagrafica del CRM come Integra** (D-223…D-230): struttura verificata sui dati veri, nuovo modello (master, ruoli, sedi, P.IVA divisa, niente versioni), linee, codice del fornitore sul soggetto ereditato dal cliente (D-227) con ricerca guidata (D-229), allineamento con Integra e storico (D-230), svuotamento e pacchetti con ore **da approvare** |
| `specifica-ciclo-decobrands.md` | **Bozza** del ciclo commerciale di Decobrands con Integra al centro (D-219…D-222): i due cicli a confronto, viste di Integra, modello dati, flussi, analisi, impatto su D-102 |
| `specifica-manutenzione-caddy.md` | Pagina di attesa durante i deploy: cartello `maintenance.flag`, blocco `Caddyfile` (con la regola della radice nel matcher `file`), cosa fa `deploy.cmd`, trappole già viste e comandi a mano (D-213, D-215) |
| `doppioni-anagrafica-integra.md` | Possibili doppioni dell'anagrafica di Integra da correggere (stessa P.IVA su due master, agenti che sono anche fornitori, Decobrands, P.IVA estere), con le query per ritrovarli |
| `PRD-supporto-decisioni-llm.md` | PRD della fase successiva: modelli linguistici e agenti in locale (proposte con probabilità, in ombra prima, V12) |
| `preventivo-crm-provvigioni.md` | Preventivo |
| `ANALISI_CRM_PROVVIGIONI.md` | Analisi iniziale |
| `idee-supporto-decisioni.md` | Idee sul supporto alle decisioni con modelli linguistici (fase successiva, spec §18) |
| `STILE-GUIDA-DECOBRANDS.md` | Stile del primo prototipo e della Gestione Ordini (Bootstrap): **archivio**, per il CRM vale `prototipo-alternativo/assets/stile.css` |
| `prototipo-alternativo/` | **Prototipo ufficiale** (D-24; JavaScript puro, nessun build): sorgente di verità dell'interfaccia |
| `prototipo-crm/` | Primo prototipo (HTML + Bootstrap), **solo archivio**; contiene le pagine generate della documentazione (`specifica.html`, `preventivo.html`) |
| `app/` | Applicazione vera (Next.js + NestJS). È l'**unica cartella che va in produzione** (sparse checkout, vedi `app/README.md`) |
| `strumenti/genera-pagine-doc.py` | Rigenera `prototipo-crm/specifica.html` e `preventivo.html` dai `.md` |
| `strumenti/prove/flusso.py` | Prova completa del prototipo (Playwright): ~180 controlli |

Prototipo pubblicato: https://uvolpato.github.io/DecoBrandsCRM/prototipo-alternativo/index.html
Repository: https://github.com/uvolpato/DecoBrandsCRM

> **Prototipo ufficiale: `prototipo-alternativo/`** (D-24, spec §16.1). È la sorgente di
> verità per struttura, stile (`stile.css`, Public Sans, niente Bootstrap), componenti,
> testi e numeri. `prototipo-crm/` e `STILE-GUIDA-DECOBRANDS.md` restano come archivio: non
> sono un riferimento per l'app. La radice del sito (`index.html`) apre il prototipo
> ufficiale.

## 3. Il prototipo `prototipo-alternativo/`

Si apre `index.html` direttamente nel browser: niente server, niente build. Usa rotte con
`#/percorso` e salva i dati di prova nel `localStorage`. *Ripristina i dati di prova*
riporta tutto all'inizio; *Prova come* cambia utente e ruolo.

| File (`assets/`) | Ruolo |
|---|---|
| `dati.js` | Dati di prova (fornitori, clienti, abbinamenti, pratiche, bollettini, liquidazioni chiuse, impostazioni). "Oggi" simulato: 04/09/2026 |
| `motore.js` | Regole (`M.*`): stato pratica, percentuali datate, riconciliazione bollettini, `righeLiquidazione`, incassi, `analisiTrimestre`, `fattiAnalisi`, permessi |
| `componenti.js` | Libreria `CRM.*`: Pagina, Pannello, Schede, DataTable, FilterBar, RiepilogoFiltri, KpiRow, CampoRicerca/RicercaEntita, PeriodoMesi, Grafico, Modale, … Contiene anche icone, rotte (`CRM.rotta`) e memoria della schermata (`CRM.registra`) |
| `entita.js` | Entità dei campi di ricerca (fornitore, cliente, subagente, articolo, pratica, …) |
| `viste-giorno.js` | Oggi, Documenti, Pratiche, Pratica |
| `viste-periodo.js` | Bollettini, Bollettino, Liquidazioni (con Report subagenti) |
| `viste-analisi.js` | Analisi (BI) |
| `viste-anagrafiche.js` | Fornitori, Subagenti, Clienti |
| `viste-gestione.js` | Utenti, Stato del sistema, Impostazioni, Scartati, Guida |
| `viste-vendita.js`, `motore-vendita.js`, `esporta-integra.js` | Vendita diretta (spenta) |
| `esporta-liquidazione.js` | Modello fogli → blocchi per Excel/PDF/CSV; `CRM.esportaModello` (usato anche dall'Analisi) |
| `guida.js` | Testi della Guida in linea (`CRM.GUIDA`) |
| `viste-componenti.js` | Catalogo dei componenti con esempi (voce *Componenti*) |
| `lib/` | ExcelJS, jsPDF + AutoTable, Chart.js 4.4.4 (MIT), in locale |

Regole del codice del prototipo:
- Le viste sono **solo composizione** di componenti `CRM.*`. Se serve qualcosa di nuovo, si
  crea un componente parametrico riutilizzabile, lo si aggiunge al catalogo e alla spec
  §16.4.
- **Filtri standard** (D-22, spec §16.4.1):
  - le entità si filtrano sempre con un campo di ricerca a selezione multipla
    (`FilterBar { tipo: 'ricerca', entita, multipla: true }`), mai con una tendina;
  - le barre con più filtri hanno il riepilogo (`riepilogo: true`);
  - il fuoco dei campi è un **bordo interno**, non un `outline` esterno: quello finisce sotto il
    menu aperto (tendina nativa o ricerca) — D-64, spec §16.4.1;
  - i numeri dei segmenti contano con gli altri filtri e si aggiornano subito
    (`conta`, D-23).
- Tutte le DataTable sono uguali:
  - riempiono lo spazio, con intestazione fissa;
  - l'ordinamento e i totali valgono su **tutto** l'elenco;
  - hanno la paginazione.
- Si torna sempre alla schermata precedente nello stesso punto: filtri, scheda,
  ordinamento, pagina, scorrimento (`CRM.registra`, spec §7.12).
- **Caricamento standard: sagome** (D-59, spec §16.4). Il titolo della pagina si vede subito;
  il resto, finché i dati non arrivano, si mostra con il componente `Sagoma` (e le sue varianti
  per tabelle, segmenti, riquadri), mai con zeri, «Nessun elemento» o testi vuoti finti. Niente
  sagome sotto i 150 ms; al cambio di filtro la tabella resta, solo più tenue. Ogni pagina nuova
  lo usa.
- Nei punti non ovvi, un commento breve rimanda alla decisione (`// D-11 §19`).
- Nomi delle classi CSS: controlla che non esistano già (`grep` su `stile.css`) prima di
  crearne una nuova. Un doppione ha già rotto un riquadro (`.scelta`).

## 4. Regole di lavoro (obbligatorie)

> ⚠ **Claude il meno possibile** (Ugo, 15/11/2026). Claude Code fa solo **supervisione e
> orchestrazione**: scrive i prompt, lancia OpenCode, controlla i risultati, decide con Ugo, fa i
> commit. Tutto il resto lo fanno i modelli DeepSeek tramite OpenCode, secondo la suddivisione della
> skill `fase` (V4 pro per il lavoro sensibile, Flash per il resto): codice, prove, diagnosi,
> lettura dei log e del database, documentazione. Claude interviene da sé solo su quello che i
> modelli DeepSeek non riescono a fare (dopo un tentativo fallito) o su richiesta esplicita di Ugo.
> Il ruolo completo è nella skill `orchestratore` (`.claude/skills/orchestratore/SKILL.md`), che
> l'hook `SessionStart` di `.claude/settings.json` carica all'inizio di ogni sessione.

0. ⚠ **Tutto sul backend, MAI dai dati del frontend** (spec V12, D-28): ogni calcolo (provvigioni, bollettini, liquidazione, Analisi, totali, esportazioni) e ogni operazione sensibile (stati, verifiche, chiusure, abbinamenti, correzioni, permessi, eventi) si esegue sul server partendo dal database; il frontend mostra e invia solo le scelte (id, valori digitati, motivo); il server ricarica, ricontrolla e ricalcola, e non salva mai un valore calcolato arrivato dal browser. Il prototipo calcola nel browser solo perché è una dimostrazione.
0b. ⚠ **Una operazione, una transazione** (spec V13, D-36): se un'operazione scrive su più tabelle (o più righe legate) si usa **una sola transazione** (`prisma.$transaction(async (tx) => …)`, tutto da `tx`, registro compreso); chiusure, verifiche e abbinamenti bloccano la riga con `SELECT … FOR UPDATE`; email e lettura dei documenti solo dopo il commit, il file su disco prima.
0c. ⚠ **DOGMA — mai correzioni per il singolo caso** (Ugo, 03/12/2026): un caso segnalato (anche di produzione, con un documento, cliente o fornitore precisi) è solo l'**esempio** di un problema generale. Si trova la **causa comune** e si corregge la **regola generale** per tutti i casi uguali (ogni fornitore, cliente, documento, periodo): mai `if` su un id, un nome, un fornitore o una data; mai dati sistemati a mano al posto del codice. Le prove coprono la classe di casi, non solo l'esempio. Se la regola generale non è chiara, si chiede a Ugo.
1. **Lingua**: si scrive in italiano, semplice e conciso, senza parole inglesi inutili:
   - interfaccia: "Esporta", "Riepilogo", "Filtro multiplo", non "export" o "dashboard";
   - risposte a Ugo: brevi, tecniche, senza ripetere quello che si vede;
   - commit in italiano.
2. **Il perché accompagna sempre il cosa** (spec §16.5): ogni decisione nuova o cambiata
   va registrata in tre posti:
   - una riga nel registro **§19** (D-nn: data, decisione, perché, chi, dove);
   - una riga *Perché* nella sezione della spec che la descrive;
   - se cambia le ore, l'attività nel piano §12.

   Chi sviluppa deve sapere cosa non "semplificare".
3. **Ogni modifica si documenta nello stesso lavoro**. Vanno tenuti allineati:
   - `specifica-crm-provvigioni.md`: sezione della pagina, §16.4 componenti, §19; si alza
     la versione in testa con il riassunto della modifica;
   - `prototipo-alternativo/assets/guida.js`: pulsanti, finestre, "da sapere" della pagina;
   - `prototipo-alternativo/LEGGIMI.md`;
   - `piano-lavoro-crm.md`: attività nuove o modificate, ore **da approvare**;
   - il catalogo `assets/viste-componenti.js`, se cambia un componente.

   Poi si lancia `python3 strumenti/genera-pagine-doc.py`.
4. **Prove**: il lavoro si concentra sull'**app vera** (`app/`): prove del backend (`npm test`,
   database `decobrands_test`) e del browser (`strumenti/prove/app_*.py`, Playwright), da
   chiudere con 0 KO. Il **prototipo serve a mostrare l'idea** (aspetto, flussi, testi): si
   aggiorna quando cambia l'idea, ma non deve funzionare in ogni dettaglio e la sua prova
   `flusso.py` non è più obbligatoria (Ugo, 30/10/2026). Nei selettori le schede vanno cercate
   con `.schede-barra [role=tab]`, perché anche i segmenti hanno `role=tab`.
5. **Controllo visivo**: per le modifiche all'interfaccia fai una schermata (Playwright, a
   1440 px e a 768 px, tablet in verticale) e guardala prima di consegnare. **Niente telefono**
   (D-44): sotto i 744 px l'app si ferma a monte, non va adattata.
6. **Git**:
   - si lavora su `main`, con commit piccoli e messaggi in italiano;
   - non committare `image.png`, né le cartelle di uscita degli strumenti;
   - pubblica (`git push`) solo se Ugo lo chiede;
   - **controlli prima del commit di codice**, in proporzione al rischio (per spendere meno token,
     Ugo 01/11/2026):
     - **codice sensibile** (accesso, permessi, sessioni, soldi e calcoli delle provvigioni, SQL e
       migrazioni, dati di Integra): tre controlli caricando davvero le skill (non a memoria):
       1. sicurezza: `owasp-security` (o `vibesec`); per SQL e migrazioni anche `postgresql-code-review`;
       2. correttezza: `/code-review`;
       3. complessità: `/ponytail:ponytail-review`;
      - **con OpenCode** le skill si caricano con lo strumento `skill`, non come comandi a barra: correttezza
        `code-review`, complessità `ponytail-review`, sicurezza `owasp-security` (o `vibesec`), SQL e migrazioni
        `postgresql-code-review`, e **`caveman`** per le risposte concise. Sempre caricate **davvero**, non
        ricordate a memoria. Da 18/11/2026 OpenCode vede **le stesse skill di Claude Code** (`opencode.json` →
        `skills.paths`: `.claude/skills` con `fase` e `orchestratore`, plugin `ponytail`, `engineering`, `design`;
        più `~/.claude/skills` letto da solo): può fare anche l'orchestratore se Claude non c'è (skill
        `orchestratore` + `fase`, sezione «Se giri dentro OpenCode»). Restano solo di Claude Code le skill
        interne senza file (`/simplify`, `/security-review`, artifact): in OpenCode si usano `ponytail-review`
        e `owasp-security`.
     - **altro codice** (pagine, stile, testi, prove): controllo leggero fatto da te, rileggendo il diff;
     - **nel dubbio si fa la review completa.**

     Si correggono i rilievi veri; nel messaggio finale a Ugo si dice quali controlli sono stati
     fatti, cosa hanno trovato e cosa resta aperto.
7. **Domande**: se una richiesta è ambigua o va contro una decisione del §19, chiedi
   prima di procedere. I dubbi aperti con il cliente stanno nella spec, ad esempio §5.14:
   - chi manda il sollecito di pagamento;
   - in che forma arrivano i solleciti dei fornitori;
   - i `giorni_incasso` per cliente;
   - l'email del cliente da Integra.

## 5. Decisioni chiave da non perdere (dettagli in spec §19)

- ⚠ **Integra è il centro di verità** (D-219, sostituisce D-102): anagrafiche, articoli, listini,
  costi, giacenze e fatture si leggono da Integra (database ponte, D-32), sempre in **sola
  lettura** (D-100); verso Integra escono solo i file degli ordini. Il CRM non tiene magazzino
  né costi propri; i subagenti restano gestiti nel CRM (D-07).
- ⚠ **L'anagrafica si ricalca su Integra** (D-224…D-226): master `soggetti`, ruoli `clienti`/`fornitori`
  senza dati descrittivi né versioni, P.IVA divisa; gli agenti (subagenti) vengono da Integra (D-225,
  `030` = Decobrands); due linee *Rappresentanza* e *Distribuzione* con legame agente × cliente ×
  fornitore per linea e bollettini/liquidazioni separati.
- Bollettino atteso entro un giorno fissato per fornitore; il sollecito parte solo dopo
  (D-03).
- Incassi:
  - storno e riaccredito sul fatturato;
  - riconoscimento al pagamento sul maturato;
  - storno alla liquidazione successiva (D-11).
- Pratica e documenti a schede: prima l'informazione aggregata e l'azione proposta, poi
  le righe (D-12, D-15).
- Bollettini: sempre 6 mesi, scelti con un selettore a mesi (D-16).
- Liquidazioni: due colonne, con le schede *Documenti* e *Report subagenti*; la BI
  completa è nella pagina **Analisi** (D-18), con importi per data del documento (D-19).
- Filtri standard e conteggi dal vivo (D-20 → D-23).
- Prototipo ufficiale `prototipo-alternativo/` (D-24).
- ⚠ **Tutto sul backend, mai dai dati del frontend** (V12, D-28).
- CRM **staccato dalla Gestione Ordini**: database e utenti propri; la ingloberà con la
  vendita diretta (D-29).
- Accesso con **nome utente (o email) e password** come nella Gestione Ordini: il superutente crea
  gli amministratori, gli amministratori gli utenti; password provvisoria da cambiare (D-39,
  sostituisce D-30). Limite ai tentativi per persona e per IP (D-41).
- **Registro unico** di eventi e anomalie, `dettaglio` JSON con schema per codice (D-31).
- Viste di Integra lette da un **database PostgreSQL ponte** (D-32).
- Vendita diretta spenta, ampliamento futuro (D-08).
- Evidenziazione dei valori nel PDF/Excel: **da verificare** con una prova di fattibilità
  prima di prometterla (D-06). Il cliente prende per certo ciò che vede nel prototipo:
  le funzioni incerte vanno segnalate come tali.

## 6. L'applicazione (`app/`)

Lo stack ricalca il **Portale B2B Luis** (spec §16.3):

| Livello | Scelta |
|---|---|
| Frontend | Next.js 16 + React 19 + TypeScript |
| Backend | NestJS 11 + Prisma 7, PostgreSQL con database proprio `decobrands_db` (D-29) |
| Stile | `stile.css` del prototipo ufficiale, Public Sans, niente Bootstrap |
| Grafici | Chart.js |
| Excel | `exceljs` |
| PDF | LibreOffice senza interfaccia (converte il medesimo Excel, §11) |
| Processi | Node 24, Caddy, due processi (porte 8001 e 8002) |

- ⚠ **Calcoli e operazioni sensibili solo nel backend NestJS, dal database; mai fidarsi dei dati del frontend** (V12, D-28).
- ⚠ **Più tabelle nello stesso processo = una transazione** (V13, D-36).
- Da Luis si riusa **solo l'infrastruttura** (sessioni, CSRF, Prisma, registro eventi). Non
  si riusano il suo login con password, le sue interfacce né il suo CSS.
- Nessuna tabella della Gestione Ordini (D-29); Integra si legge in sola lettura dalle viste
  del database ponte (D-32).
- Le attività sono nel piano: ogni attività è una slice con file propri, si consegna
  quando la checklist §16.1 è superata e i numeri sul seed §12 coincidono con il
  prototipo.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). It also runs by itself at the end of every turn: Stop hook in `.claude/settings.json`, `session.idle` in `.opencode/plugins/grafo.js`.
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
