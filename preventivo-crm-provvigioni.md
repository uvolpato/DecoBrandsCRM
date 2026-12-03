# Preventivo — CRM Ordini a Fornitore, Bollettini e Provvigioni (Decobrands)

**Redatto da:** Ugo Volpato — AI Consultant
**Data:** 04/09/2026 — **aggiornato il 03/12/2026:** approvate le ore del lavoro già fatto: tutte le attività F7-A0…F7-A37 (collaudo e correzioni), i pacchetti P0–P4 dell'anagrafica come Integra e PD1 (viste di Integra); variazioni §5 a **509 h** (**443 h approvate**, **66 h da approvare**), totale con le variazioni **614 h / € 34.170,00**. — **aggiornato il 26/11/2026:** ore di **P7, P8 e P5** (8+8+8 h, V34/V39/V42) **approvate da Ugo**; approvate anche **S1** (codice del fornitore per sede, 6 h) e **F1** (fornitori abilitati, F1b compreso, 6 h) nella **V50** (12 h); stimate e approvate anche le **D-208…D-218** (**V31** 7 h e **V49** 18 h): variazioni §5 a **398 h** (**67 h approvate**, **331 h da approvare**), totale con le variazioni **503 h / € 28.065,00**. — **aggiornato il 25/11/2026**: versione **0.2.20** consegnata (versioni 0.2.1 → 0.2.20 consegnate e provate sui documenti veri); variazioni §5 salite a **368 h** con V26…V48: onde del 15, 16 e 17/11 (sconto medio, spese e valori congelati, ora del server, filtri e ricerca, documenti e coda, visualizzatore, righe della nota di credito, apertura della pratica dalla ricerca, raggruppamento e scaglioni, quota pagata nel bollettino, sostituzione dei documenti aggiornati, agenzia senza subagente, annulla ed elimina la pratica), una sola sessione per utente e preavviso nel deploy; **anagrafica come Integra** (P0…P8, 73 h) e **Distribuzione** (PD1…PD6, 54 h). **6 h approvate** da Ugo il 25/11/2026 (linee: P5a e P5d), **362 h da approvare**; V18 resta il collaudo delle onde 0–2, fuori dai totali. Il 15/11/2026 la versione **0.2.7** (variazioni 137 h con V19…V25: documenti in coda e lettura, riconoscimento di fornitore e cliente, anagrafica del vecchio CRM e agenzie, percentuali dal flusso, correzione dei dati letti, sconto di riga e importo calcolato, filtro per stato nell'abbinamento). Il 13/11/2026: versione **0.2.0** consegnata e provata per i documenti veri; collaudo con le onde 0, 0 bis, 1, 2 e i pacchetti scelti (3-01, 3-07, 3-09, 5-01, 5-04, 5-05, 6-01); variazioni §5 a 92 h con F7-A0, F7-A3, F7-A5, F7-A6 e F7-A7. Aggiornato il 19/10/2026 (variazioni da approvare §5: 59 h, con accesso Microsoft 365, registro unico e database ponte; grafica del prototipo ufficiale, margine 18 h, calcoli solo sul backend) e il 15/10/2026 (ingresso documenti interno senza n8n, GLM-OCR in locale; modulo ordini cliente rinviato)
**Cliente:** Decobrands S.r.l. (da confermare)
**Modalità di sviluppo:** assistita da AI (analisi, generazione e codifica tramite modelli AI)

---

## 1. Oggetto

Web app full-stack con **lo stesso stack del Portale B2B Luis** (**Next.js 16 + React 19 + TypeScript**, **NestJS 11**, **Prisma 7**, **PostgreSQL con un database proprio del CRM** `decobrands_db` — **nessuna tabella della Gestione Ordini** (D-29) —, pubblicazione con **Caddy** e due processi Node) per:

- tracciare il percorso **ordine → conferma d'ordine → fattura** delle pratiche verso i fornitori, con **upload dei documenti PDF** e scadenze conferma automatiche;
- controllare i **bollettini** mensili dei fornitori, confrontando riga per riga il **riconosciuto** con il **calcolato** (differenze evidenziate, verifica/contestazione);
- **liquidare i subagenti** ogni trimestre con rendiconto calcolato al volo dagli scaglioni e **export a 8 campi**;
- avere **utenti propri** del CRM, con **nome utente (o email) e password** come nella Gestione Ordini (D-39); clienti e fornitori in sola lettura dalle **viste di Integra** del database ponte (D-32);
- far entrare **tutti i documenti** (ordini a fornitore, conferme, fatture, note di credito, bollettini) da un **ingresso documenti interno**: casella email e caricamento, coda nel database, lettura con **GLM-OCR su un server locale con GPU**, affidabilità per campo, controllo dell'operatore con il PDF a fianco — **senza n8n e senza servizi esterni**.

La **Distribuzione** (ordini cliente, esportazione per Integra) **si fa adesso** ed è quotata a parte nelle variazioni **V43…V48** (D-231). Resta **fuori** da questo preventivo la **sostituzione completa della Gestione Ordini** (migrazione dei dati storici e spegnimento di n8n): fase successiva (spec §17).

Riferimento tecnico: `specifica-crm-provvigioni.md` v9.17 (stack §3.4, §16.3; ingresso documenti §6.5; anagrafica e linee §4.2; registro delle decisioni §19) · piano: `piano-lavoro-crm.md` v2.20 · Distribuzione: `piano-distribuzione.md` · sintesi: `PRD-crm-provvigioni.md` · prototipo ufficiale: `prototipo-alternativo/`.

## 2. Tariffe applicate (indicative, mercato Italia)

| Voce | Tariffa oraria |
|---|---|
| Analisi, consulenza e prototipazione | € 80,00 |
| Sviluppo assistito da AI | € 55,00 |
| Sviluppo tradizionale (riferimento) | € 70,00 |

## 3. Attività già svolte (questa sessione)

| # | Attività | Ore | Tariffa | Importo |
|---|---|---|---|---|
| 1 | Analisi del flusso provvigioni (documento `ANALISI_CRM_PROVVIGIONI`, risposte Matteo Caironi) e redazione della **specifica v1.4 validata** con il cliente | 4 | € 80,00 | € 320,00 |
| 2 | Prototipo HTML navigabile: launcher, login, dashboard, anagrafiche (fornitori con scaglioni, agenti/subagenti, interscambio), elenco/dettaglio pratiche, elenco/dettaglio bollettini, liquidazione; riorganizzazione a tab (dashboard, dettaglio pratica, liquidazione), strip riepilogo e regola contenitori dati stabili (v1.4 §2-V9) | 8 | € 80,00 | € 640,00 |
| 3 | Dati dimostrativi coerenti con il seed (§12): Gries 0/1/5/10/100 %, subagenti Bastasin/Nista, nota di credito e conferma ridotta (7/10) | 2 | € 80,00 | € 160,00 |
| 4 | Stile applicato alla app esistente (Bootstrap 5.3, navbar scura, sfondo `#f5f6f8`, logo) + footer/versione — primo prototipo, ora archivio | 1 | € 80,00 | € 80,00 |
| 5 | Debug e rifiniture (footer fisso, launcher, compatibilità anteprima) | 1 | € 80,00 | € 80,00 |
| **Subtotale già svolto** | | **16** | | **€ 1.280,00** |

## 4. Attività da svolgere (implementazione Next.js + NestJS + Prisma)

La colonna "Ore (AI)" è la stima con sviluppo assistito; "Ore (senza AI)" è il tempo che richiederebbe uno sviluppo tradizionale (riferimento).

| # | Attività | Ore (AI) | Ore (senza AI) | Importo (AI) |
|---|---|---|---|---|
| 1 | Setup progetto sul modello Luis B2B (Next.js + NestJS + Prisma), database PostgreSQL **proprio** `decobrands_db` (nessuna tabella della Gestione Ordini, D-29), Caddy + due processi Node (8001/8002), Docker solo in sviluppo | 3 | 8 | € 165,00 |
| 2 | Accesso **ripreso da Luis B2B** su una tabella `utenti` propria: sessioni nel DB, CSRF, Helmet, limite tentativi, guard `requireAuth`/permessi, pagina di accesso con **nome utente (o email) e password** (D-39; la variazione V10 sull'accesso con Microsoft 365 è sostituita) | 3 | 8 | € 165,00 |
| 3 | Schema Prisma delle **nuove tabelle CRM** (fornitori, scaglioni, eccezioni, agenti, subagenti, interscambio, pratiche + righe + documenti, bollettini + righe, eventi, utenti, copia dei clienti da Integra) | 6 | 16 | € 330,00 |
| 4 | Motore provvigioni **solo lato server**: scaglioni, eccezioni, maturato/fatturato, congelamento percentuali alla verifica, note di credito, confronto bollettini riconosciuto vs calcolato (§4.2, §5.3, §5.5, §5.11, §10) | 5 | 14 | € 275,00 |
| 5 | API REST NestJS: CRUD fornitori + scaglioni, interscambio (vincolo unico), pratiche + righe + documenti + cambio stato, **upload documenti** (multer), bollettini + righe con calcolo differenze, liquidazione, controllo pianificato conferme scadute | 12 | 30 | € 660,00 |
| 6 | Frontend Next.js viste CRM come il prototipo ufficiale `prototipo-alternativo/` (`stile.css`, Public Sans, niente Bootstrap, spec D-24): accesso, Oggi a gruppi, anagrafiche, pratica con *Riepilogo · Righe a confronto* e documenti affiancati, bollettini a 6 mesi con riconciliazione, liquidazione con *Documenti*, tabelle standard (spec §16.4) | 12 | 30 | € 660,00 |
| 7 | **Ingresso documenti senza n8n** (spec §6.5): lettura casella email + caricamento, coda su PostgreSQL, servizio di lettura **GLM-OCR/vLLM** con schema per tipo documento, **affidabilità per campo** dai `logprobs`, controlli fissi, schermata Documenti con **finestra di correzione** (PDF a sinistra, campi a destra), installazione sul server GPU e prima taratura | 18 | 45 | € 990,00 |
| 8 | Test (Jest + supertest) ed end-to-end, collaudo con dati seed (§12), rifiniture responsive, pubblicazione | 5 | 13 | € 275,00 |
| 9 | Registro eventi (§15) adattato dai moduli `audit`/`events` di Luis B2B + schermata `/eventi` | 2 | 5 | € 110,00 |
| 10 | Export liquidazione a 8 campi (§11) e gestione trimestri | 1 | 3 | € 55,00 |
| 11 | **Prova GLM-OCR su documenti reali** (conferme, fatture, bollettini di 2–3 fornitori) sul server GPU: esito per campo, affidabilità, tempi; prime soglie e stima dell'adattamento | 4 | 10 | € 220,00 |
| | *Subtotale attività* | *71* | *182* | *€ 3.905,00* |
| 12 | **Margine di rischio (25 %)**: imprevisti su lettura documenti, server GPU, accesso e dati reali. Riserva usata solo se necessaria e rendicontata a ore | 18 | 46 | € 990,00 |
| **Subtotale da svolgere** | | **89** | **228** | **€ 4.895,00** |

**Consegna:** alla data di questo aggiornamento sono state **consegnate e provate sui documenti veri le versioni 0.2.1 → 0.2.20** (ingresso documenti, correzione dei dati letti, pratiche, bollettini, liquidazioni e Analisi, anagrafiche, gestione, collaudo e pubblicazione). Le ore di questa sezione sono la **stima di preventivo** e non cambiano: il lavoro fatto dopo la specifica iniziale, che è la parte più grossa, sta nelle **variazioni §5**, ognuna approvata a parte.

## 5. Variazioni da approvare (fuori preventivo)

Funzioni nate dal confronto con il cliente dopo la specifica iniziale e già presenti nel
prototipo ufficiale, più quelle nate dal collaudo sui documenti veri e dal primo uso reale, e le
decisioni del 24 e 25/11/2026 (anagrafica come Integra, linee, Distribuzione). Si sviluppano
**solo se approvate**; ognuna è indipendente dalle altre.

### 5.1 Fino al 15/11/2026 (V1…V25)

Le voci V19…V25 raggruppano per argomento il lavoro delle versioni 0.2.1 → 0.2.7 (non una riga per
commit).

| # | Attività (piano) | Perché | Ore (AI) | Importo (AI) |
|---|---|---|---|---|
| V1 | Prova di fattibilità dell'**evidenziazione del valore nel documento** (F0-A7) | rendere certa o escludere una funzione vista nel prototipo (D-06) | 6 | € 330,00 |
| V2 | **Sincronizzazione da Integra** di clienti e fornitori dalle viste del database, ogni 60 s (F1-A4) | sostituisce l'import da file (D-01, D-07) | 3 | € 165,00 |
| V3 | **Percentuali con data di validità** ed **eccezioni personali** dei subagenti inserite nel CRM (F1-A5) | i documenti si calcolano con le percentuali in vigore alla loro data (D-25, D-26) | 3 | € 165,00 |
| V4 | **Regole del subagente**: % per cliente, una fattura al mese, correzione sul singolo documento con motivo (F1-A6) | ogni accordo con i subagenti si gestisce senza cambiare il programma (D-27) | 4 | € 220,00 |
| V5 | **Incassi dei clienti**: storno e riaccredito, riconoscimento al pagamento, pagamenti da sollecitare (F3-A3) | regole chiarite il 16 e il 18/10/2026 (D-11) | 4 | € 220,00 |
| V6 | **Esportazione completa** della liquidazione: tre contenuti × Excel, PDF, CSV (F4-A3, era 1 h) | i tre usi reali del prospetto (D-04) | 3 | € 165,00 |
| V7 | **Report subagenti** e pagina **Analisi** con filtri, grafici ed esportazione (F4-A4, F4-A5) | controllo e analisi hanno bisogni diversi (D-18, D-19) | 13 | € 715,00 |
| V8 | **Filtri standard** e numeri aggiornati dal vivo (F4-A6) | un solo modo di filtrare in tutte le pagine (D-22, D-23) | 4 | € 220,00 |
| V9 | **Pagine di gestione**: ruoli e permessi, utenti, stato del sistema, impostazioni, documenti scartati, guida in linea (F5-A3…A8) | amministrazione senza intervento tecnico (D-05) | 13 | € 715,00 |
| V10 | **Accesso con Microsoft 365 o link via email**, solo su invito, senza password (F0-A3) | ⚠ **sostituita da D-39** (nome utente o email e password, come la Gestione Ordini): le 2 h restano nel piano F0-A3, riusate per superutente, password provvisoria e password dimenticata | 2 | € 110,00 |
| V11 | **Registro unico** di eventi e anomalie, con dettaglio controllato per codice e pagina delle anomalie (F5-A2) | un solo posto dove guardare cosa è successo (D-31) | 2 | € 110,00 |
| V12 | **Viste di Integra sul database ponte**: colonne e chiavi fissate sui dati veri (F0-A8) | le viste si provano senza toccare Integra (D-32) | 2 | € 110,00 |
| V13 | **Correzioni di sicurezza** dopo l'audit OWASP (F7-A0) | formula injection nei CSV, limite ai tentativi per persona e ai caricamenti, permessi su solleciti e scarti, registro senza dati sensibili, CSP completa (D-80…D-86) | 3 | € 165,00 |
| V14 | **Profilo, pagina di ingresso e timeout** di inattività di 30 minuti (F7-A3) | ogni utente sceglie dove atterra dopo l'accesso ed entra solo nelle aree che ha (D-88, D-89) | 4 | € 220,00 |
| V15 | **Onda 1 del collaudo — attività già fatte** (F7-A5): blocco dell'ordine senza fornitore, agenzia o scaglione; riconoscimento del cliente per P.IVA e ragione sociale; rettangolo sul valore nel PDF; elenco Documenti con aggiornamento dal vivo | i documenti veri hanno mostrato casi che il prototipo non copriva (D-87, D-91…D-94) | 10 | € 550,00 |
| V16 | **Onda 1 del collaudo — correzioni documentate** (F7-A6): documento in errore recuperabile, 400 sul corpo malformato, segreti d'esempio rifiutati in esercizio, messa in esercizio con HSTS | gli errori di lettura non devono bruciare i tentativi e la pubblicazione deve essere sicura (D-114…D-149) | 4 | € 220,00 |
| V17 | **Righe dei bollettini dal PDF** (F7-A7): lettura, creazione in transazione con abbinamento ai documenti, finestra di correzione, prove — ⚠ **non ancora fatta** (stima) | il bollettino arriva come PDF: le righe si devono ricavare dal documento, non digitare (D-34, D-119) | 12 | € 660,00 |
| V18 | **Collaudo onde 0–2 e correzioni per i documenti veri (13/11/2026)** — ore da definire (Ugo); comprende la diagnosi dello sconto non recuperabile dalla lettura grezza, il limite del selettore dei mesi dei Bollettini (si torna fino al primo documento) e la correzione della `Modale` (`<p>` → `<div>`) | le prove sui documenti veri hanno guidato correzioni e pacchetti scelti (3-01, 3-07, 3-09, 5-01, 5-04, 5-05, 6-01); le correzioni di difetti nostri e le diagnosi senza codice stanno qui, **fuori dai totali** | — | — |
| V19 | **Documenti in coda e lettura** (F7-A8): file caricati visibili subito e tolti dalla coda, coda in ordine di lettura aggiornata da sola, PDF su tutte le pagine col campo alla sua pagina, soglie di affidabilità dal server | un file appena caricato non deve sembrare perso, la coda deve leggere dal più vecchio e il PDF deve portare al valore da correggere; le soglie fisse nel browser potevano discordare dal server (D-151) | 8 | € 440,00 |
| V20 | **Riconoscimento di fornitore e cliente** (F7-A9): candidati da CRM e Integra (D-152), ricerca per parole (sigle e punteggiatura non contano), codice cliente nella ricerca, vocabolario dei nomi letti e somiglianza (D-164), P.IVA letta dal documento (D-165) | sui documenti veri la sola P.IVA o il solo nome non bastano: scegliere il primo a caso sposta la provvigione al subagente sbagliato (D-152, D-164, D-165) | 10 | € 550,00 |
| V21 | **Anagrafica del vecchio CRM e agenzie** (F7-A10): import additivo del vecchio CRM (D-156), agenzie del vecchio CRM valide dal 2000 e da confermare (D-158, D-159), «Aggiungi l'agenzia» dentro *Apri la pratica* | il vecchio CRM non ha date d'inizio e le agenzie vanno confermate; mancava un modo per creare l'agenzia senza uscire dal flusso (D-156, D-158, D-159) | 7 | € 385,00 |
| V22 | **Percentuali e scaglioni dal flusso** (F7-A11): percentuali mancanti con «Configura le percentuali», scaglioni aggiunti o tolti nella correzione (D-162, D-163), campi di ricerca senza numeri né pallino rosso durante il caricamento (D-161) | nel vecchio CRM non ci sono percentuali e senza scaglioni la pratica non si apre (D-161, D-162, D-163) | 5 | € 275,00 |
| V23 | **Correzione dei dati letti** (F7-A12): testata su tre righe con cliente e fornitore letto (pulsante ›), somma delle righe con avviso, cliente scelto che resta nel campo, riepilogo dell'affidabilità | l'operatore deve vedere subito cosa ha letto il modello, dove sta nel documento e se le righe sommano all'importo (versione 0.2.2) | 5 | € 275,00 |
| V24 | **Sconto di riga e importo calcolato o letto** (F7-A13): sconto percentuale nelle righe lette e corrette (D-178); importo di riga calcolato se non letto, con «Usa … €» quando il letto è discorde (D-179) | alcuni fornitori stampano prezzo e sconto separati e l'importo va distinto fra letto (da controllare) e calcolato, che il browser non manda mai (V12, D-178, D-179) | 6 | € 330,00 |
| V25 | **Filtro per stato nella ricerca delle pratiche** per l'abbinamento, secondo il tipo del documento (D-177) (F7-A14) | un ordine si abbina a una pratica con solo l'ordine, una fattura a una confermata, una nota di credito a una fatturata; il filtro lo applica il server (V12, D-177) | 4 | € 220,00 |
| | **Totale V1…V25** | | **137** | **€ 7.535,00** |

Le voci V1–V12 sono **approvate da Ugo il 04/11/2026** (59 h); le voci V13–V17 e V19–V25 (F7-A0…F7-A14) sono **approvate da Ugo il 03/12/2026** (78 h); V18 resta fuori dai totali.

### 5.2 Dal 15/11/2026 (V26…V50)

Le voci V26…V31 raggruppano per argomento il lavoro delle onde del 15, 16 e 17/11 (versioni
0.2.8 → 0.2.13); V32 è l'ora del server; V33…V42 sono i pacchetti dell'**anagrafica come Integra**
(§10.3 del piano); V43…V48 sono i pacchetti della **Distribuzione** (§10.4); **V49** è il lavoro del
20/11 rimasto «da definire» (D-208…D-218); **V50** sono i pacchetti **S1** e **F1** dell'anagrafica
(D-234…D-236). Stato: *approvata* = ore confermate da Ugo; *da approvare*
= ore stimate, non ancora confermate.

| # | Attività (piano) | Perché | Stato | Ore (AI) | Importo (AI) |
|---|---|---|---|---|---|
| V26 | **Sconto medio, spese in fattura e valori congelati** della provvigione (F7-A16) | lo scaglione si sceglie dallo sconto medio letto, le spese non entrano nella base salvo richiesta del fornitore, e i valori si congelano alla chiusura (D-182, D-183, D-194) | **approvata il 03/12/2026** | 14 | € 770,00 |
| V27 | **Documenti e coda, filtri e ricerca delle pratiche, visualizzatore del PDF** (F7-A18, F7-A19, F7-A20) | importo letto pari a zero su riga che vale = «non letto», tutti gli ordini nella testata della pratica, importi calcolati in blocco, riquadro sul valore nel PDF con zoom, voci più chiare in Oggi, riferimenti giusti nelle email, tendina dell'anno nelle Liquidazioni (D-177…D-196) | **approvata il 03/12/2026** | 20 | € 1.100,00 |
| V28 | **Righe della nota di credito, raggruppamento per lo scaglione, scaglioni corretti** (F7-A21, F7-A23, F7-A24, F7-A26) | la nota si registra con le sue righe e lo sconto medio si ricalcola sulla differenza; il fornitore può raggruppare per sconto di riga; scaglioni «solo sconti esatti» e «da soglia in su» come nel vecchio CRM (D-197, D-199, D-200, D-202) | **approvata il 03/12/2026** | 31 | € 1.705,00 |
| V29 | **Apertura della pratica dalla ricerca, in una scheda a parte** (F7-A22) | l'operatore apre la pratica senza perdere il documento che sta correggendo (D-198) | **approvata il 03/12/2026** | 4 | € 220,00 |
| V30 | **Quota pagata e più righe per la stessa fattura nel bollettino, sostituzione dei documenti aggiornati, agenzia senza subagente, annulla ed elimina la pratica** (F7-A25, F7-A27, F7-A28, F7-A29) | il bollettino può pagare in parte e citare più volte la stessa fattura; un documento «agg.» sostituisce quello registrato; senza subagente la provvigione è tutta di Decobrands; una pratica si annulla o, se non contabilizzata, si elimina (D-201, D-204…D-207) | **approvata il 03/12/2026** | 26 | € 1.430,00 |
| V31 | **Una sola sessione per utente, uscita automatica al timeout, preavviso di aggiornamento nel deploy** (F7-A30, F7-A31) | due computer non restano collegati insieme e l'app esce da sola a sessione scaduta; chi sta lavorando sa prima quando il CRM si aggiorna (D-216, D-217) | **approvata il 26/11/2026** | 7 | € 385,00 |
| V32 | **Ora unica del server** nelle date e nelle ore (F7-A17) | le ore scritte e rilette non hanno scarto e «oggi» è uno solo, in ora italiana (D-181) | **approvata il 03/12/2026** | 2 | € 110,00 |
| V33 | **Primo documento di una pratica già conferma**, predefinito per fornitore (P0) | alcuni fornitori mandano prima la conferma: niente segnalazione falsa «manca l'ordine» (D-223) | **approvata il 03/12/2026** | 5 | € 275,00 |
| V34 | **Codice del fornitore sul soggetto**, ereditato dal cliente, e **ricerca guidata del cliente** (P7) | il codice vale per tutte le sedi ma si può cambiare sul singolo cliente; il cliente si trova per codice, P.IVA, indirizzo o nome, con la sede giusta (D-227, D-229) | **approvata il 26/11/2026** | 8 | € 440,00 |
| V35 | **Anagrafica sullo schema di Integra** (P1) | P.IVA divisa in paese e numero, ruoli senza versioni, agenti e subagenti in una tabella, sedi, linea sui dati, fotografia leggera sulla pratica (D-224, D-225, D-226) | **approvata il 03/12/2026** | 8 | € 440,00 |
| V36 | **Import da Integra e svuotamento controllato** (P2) | si riparte dalla verità di Integra, con copia del database prima e controlli dopo (D-228) | **approvata il 03/12/2026** | 8 | € 440,00 |
| V37 | **Backend di anagrafica e linee** (P3) | letture e scritture di soggetti, clienti, fornitori, agenti e sedi; la linea entra nei calcoli; il codice 030 non è un subagente da pagare (D-224, D-225, D-226) | **approvata il 03/12/2026** | 12 | € 660,00 |
| V38 | **Pagine di anagrafica e linee** (P4) | P.IVA divisa, sedi e linea nelle anagrafiche, scelta della linea nelle viste di periodo (D-224, D-226) | **approvata il 03/12/2026** | 10 | € 550,00 |
| V39 | **Collaudo dell'anagrafica come Integra** (P5) | prove complete, stessi numeri del prototipo, tablet (D-223…D-230) | **approvata il 26/11/2026** | 8 | € 440,00 |
| V40 | **Linea dove mancava**: solleciti, bollettino di dettaglio e «sede di …» (P5a) | solleciti e bollettino seguono la linea; la scheda del padrone mostra le sue sedi (D-226) | **approvata il 25/11/2026** | 4 | € 220,00 |
| V41 | **Documentazione delle linee** (P5d) | specifica, guida, piano e pagine allineati alla linea | **approvata il 25/11/2026** | 2 | € 110,00 |
| V42 | **Allineamento con Integra e storico per campo** (P8) | ogni minuto le modifiche, ogni notte il confronto completo; una riga per campo con autore «Integra», righe sparite mai cancellate, scheda *Storico* e *Allinea ora* (D-230) | **approvata il 26/11/2026** | 8 | € 440,00 |
| V43 | **Viste di Integra per articoli e giacenze** (PD1) | gli articoli e le giacenze si leggono dal ponte, senza fogli Excel (D-231, D-233) | **approvata il 03/12/2026** | 6 | € 330,00 |
| V44 | **Anagrafica articoli in sola lettura, alias e kit** (PD2) | l'articolo deve stare in anagrafica per importare un documento di Distribuzione; alias e kit si risolvono alla conferma dell'associazione (D-231, D-232) | da approvare | 10 | € 550,00 |
| V45 | **Giacenze e impegni** (PD3) | disponibile = giacenza meno impegni, sempre allineato alla vista di Integra (D-233) | da approvare | 8 | € 440,00 |
| V46 | **Ordini cliente ed esportazione per Integra** (PD4) | pallino verde/rosso per riga, esportazione a 28 colonne con gli impegni (D-231, D-232) | da approvare | 12 | € 660,00 |
| V47 | **Margine e Analisi della Distribuzione** (PD5) | prezzo meno costo da Integra, indicatori tenuti separati da quelli dell'agenzia (D-222) | da approvare | 10 | € 550,00 |
| V48 | **Collaudo della Distribuzione** (PD6) | prove complete e stessi numeri del prototipo (D-231…D-233) | da approvare | 8 | € 440,00 |
| V49 | **Lavoro del 20/11 rimasto «da definire» (D-208…D-218)**: superutente senza livelli nelle aree (D-208, 2 h), posta in uscita dal `.env` (D-209, 2 h), pagina di attesa e ordine del deploy, Caddy e cartello (D-210, D-212, D-213, D-215, 8 h), email HTML con logo incorporato (D-211, D-214, 4 h), Guida che cambia argomento senza rimontare la pagina (D-218, 2 h); **D-216 e D-217 sono già in V31** | le ore erano «da definire» e restavano fuori dai totali: Ugo le ha stimate e approvate il 26/11/2026 | **approvata il 26/11/2026** | 18 | € 990,00 |
| V50 | **Codice del fornitore per sede e sedi pure** (S1, D-234, D-235) e **solo i fornitori abilitati** (F1 con F1b, D-236) | il codice del fornitore vale per sede (altrimenti si eredita dal cliente padrone) e le sedi pure hanno il segmento «Sedi»; un fornitore non abilitato alla linea non apre pratiche nuove e non sporca bollettini e solleciti | **approvata il 26/11/2026** | 12 | € 660,00 |
| | **Totale V26…V50** | | | **261** | **€ 14.355,00** |
| | di cui **approvate** | | | **213** | **€ 11.715,00** |
| | di cui **da approvare** (Distribuzione V44–V48) | | | **48** | **€ 2.640,00** |

### 5.4 Attività aggiuntive approvate dopo il 26/11/2026

Attività del piano non ancora in preventivo, approvate con il pacchetto di approvazione delle ore già fatte (D-256).

| # | Attività (piano) | Stato | Ore (AI) | Importo (AI) |
|---|---|---|---|---|
| — | **Mandanti** = tabella `mandanti` (M1, D-243) | **approvata il 30/11/2026** | 20 | € 1.100,00 |
| — | **Note su documento e pratica** (F7-A32, D-247) | **approvata il 02/12/2026** | 6 | € 330,00 |
| — | **Chi ha caricato, «Solo i miei», aggiornamento dal vivo** (F7-A33, D-248) | **approvata il 02/12/2026** | 8 | € 440,00 |
| — | **Ordini in Excel convertiti in PDF** (F7-A34, D-250) | **approvata il 03/12/2026** | 6 | € 330,00 |
| — | **Cache dei dati del motore** (F7-A35, D-253) | **approvata il 03/12/2026** | 9 | € 495,00 |
| — | **Registro imprevisti abilitabile** (F7-A36, D-254) | **approvata il 03/12/2026** | 36 | € 1.980,00 |
| — | **Selezione multipla in Documenti e Scartati** (F7-A37, D-255) | **approvata il 03/12/2026** | 8 | € 440,00 |
| — | **Copia locale di articoli e documenti** (D1, D-244) | da approvare | 18 | € 990,00 |
| | **Totale §5.4** | | **111** | **€ 6.105,00** |

### 5.3 Totale delle variazioni

| Voce | Ore | Importo |
|---|---|---|
| V1…V25 (fino al 15/11/2026) | 137 | € 7.535,00 |
| V26…V50 (dal 15/11/2026) | 261 | € 14.355,00 |
| Attività aggiuntive dopo il 26/11/2026 (§5.4) | 111 | € 6.105,00 |
| **Totale variazioni** | **509** | **€ 27.995,00** |
| di cui approvate | 443 | € 24.365,00 |
| di cui da approvare | 66 | € 3.630,00 |

Sulle variazioni vale lo stesso margine di rischio del 25 % (fino a 127 h, € 6.985,00), usato solo
se serve e rendicontato a ore.

**Ore prima «da definire», ora stimate e approvate (Ugo, 26/11/2026):** il lavoro consegnato dopo il
15/11 che il piano non riportava come attività con ore — superutente senza livelli (D-208), posta in
uscita dal `.env` (D-209), pagina di attesa e deploy (D-210…D-215), email HTML con logo incorporato
(D-211, D-214), Guida senza rimontare la pagina (D-218) — è nella **V49** (18 h). Le D-216 e D-217
erano già in **V31** (7 h), ora approvata; **S1** e **F1** sono nella **V50** (12 h). Resta **fuori
dai totali** solo la **V18** (collaudo delle onde 0–2), le cui ore Ugo deve ancora definire.

---

## 6. Riepilogo economico

| Voce | Ore | Importo |
|---|---|---|
| Attività già svolte | 16 | € 1.280,00 |
| Attività da svolgere (incluso margine 18 h) | 89 | € 4.895,00 |
| **Totale del preventivo** | **105** | **€ 6.175,00** |
| Variazioni §5, tutte | 509 | € 27.995,00 |
| — di cui **approvate** | 443 | € 24.365,00 |
| — di cui **da approvare** | 66 | € 3.630,00 |
| **Totale con tutte le variazioni** | **614** | **€ 34.170,00** |
| Margine sulle variazioni (riserva, solo se usato) | fino a 127 | fino a € 6.985,00 |

**Il conto, per controllo.**

| Voce | Conteggio | Importo |
|---|---|---|
| Attività già svolte | 16 h × € 80,00 | € 1.280,00 |
| Attività da svolgere | 71 h × € 55,00 | € 3.905,00 |
| Margine di rischio di quelle attività | 18 h × € 55,00 | € 990,00 |
| **Totale del preventivo** | 16 + 71 + 18 = **105 h** | € 1.280,00 + € 4.895,00 = **€ 6.175,00** |
| Variazioni approvate | 443 h × € 55,00 | € 24.365,00 |
| Variazioni da approvare | 66 h × € 55,00 | € 3.630,00 |
| **Totale variazioni** | 443 + 66 = **509 h** | € 24.365,00 + € 3.630,00 = **€ 27.995,00** |
| **Totale con tutte le variazioni** | 105 + 509 = **614 h** | € 6.175,00 + € 27.995,00 = **€ 34.170,00** |
| Margine sulle variazioni (25 %) | 509 × 0,25 = **127 h** (arrotondate in difetto) | 127 h × € 55,00 = **€ 6.985,00** |

**Riferimento senza AI** — lo sviluppo tradizionale richiederebbe **228 ore** (≈ 2,6× le ore assistite, margine incluso): 228 h × € 70,00 = **€ 15.960,00**, per un totale di **€ 17.240,00** (€ 1.280,00 già svolto + € 15.960,00 sviluppo).

L'approccio assistito da AI consente un **risparmio di € 11.065,00** sul solo sviluppo (€ 15.960,00 → € 4.895,00, **−69%**).

## 7. Note

- ⚠ **Ogni calcolo e operazione sensibile si esegue sul server, dai dati del database, mai da dati presi dal frontend** (spec V12, D-28): è compreso nelle ore delle attività 4 e 5.

- Le ore della sezione "già svolte" sono una **stima** del tempo impiegato (analisi, specifica, prototipo e iterazioni); da confermare.
- **Ingresso documenti senza n8n (attività 7)**: sostituisce l'integrazione del modulo ordini cliente (6 h) prevista nella versione precedente; la lettura dei documenti non passa più dalla pipeline n8n + LlamaIndex della Gestione Ordini ma da un servizio di lettura scelto da un menu, con il **connettore locale GLM-OCR** pronto e acceso quando arriva il server con la scheda grafica: nessun costo per pagina, documenti che non escono dall'azienda, regole nel codice del CRM. Le ore dell'attività non cambiano.
- **Server GPU** per GLM-OCR: hardware, sistema operativo e driver a carico del cliente; l'attività 7 copre installazione del servizio di lettura e taratura iniziale.
- **Stack allineato al Portale B2B Luis** (spec §16.3): il riuso di accesso, sicurezza, registro eventi e configurazione di pubblicazione riduce le attività 1, 2 e 9 di **5 ore**, reinvestite nella **prova di lettura dei documenti fornitore** (attività 11), principale rischio tecnico del progetto.
- **Margine di rischio 25 % (18 h, € 990,00)**: copre gli imprevisti più probabili (formati dei documenti fornitore, casella di posta per le password provvisorie, dati reali diversi dal seed). È una riserva: si consuma solo se serve e viene rendicontata a ore; le ore non usate non vengono fatturate.
- Il motore di calcolo è **solo lato server** (spec §10): eliminata la voce "motore lato client" della versione precedente.
- **CRM separato dalla Gestione Ordini** (spec D-29): database e utenti propri; la Gestione Ordini resta in esercizio e sarà inglobata con la vendita diretta (fase successiva). L'accesso è con **nome utente (o email) e password** (D-39, che sostituisce D-30): nessuna registrazione dell'app in Entra ID, serve solo una **casella SMTP** per la password provvisoria e la password dimenticata.
- **Database ponte per Integra** (spec D-32): lo prepara Ugo, collegato a Integra; il CRM legge solo le sue viste.
- **Grafica**: `stile.css` del prototipo ufficiale `prototipo-alternativo/`, carattere Public Sans, **niente Bootstrap** (spec D-24); stessa palette della Gestione Ordini.
- L'esito dell'attività 11 può richiedere una **stima aggiuntiva** per adattare la lettura ai formati dei singoli fornitori; sarà quotata a parte prima di procedere.
- Il costo ridotto dello sviluppo riflette la **velocizzazione dell'AI**, non una riduzione di qualità o delle garanzie.
- Tariffe indicative e personalizzabili; **IVA esclusa**.
- Fatture su più ordini e ordini fatturati in più tranche sono **inclusi** (spec §5.9, documenti a ponte).
- **Sostituzione della Gestione Ordini** (D-231): la **Distribuzione** (articoli, alias e kit, giacenze, ordini cliente, esportazione per Integra, margine) **non è più solo un ampliamento: si fa adesso** ed è quotata a parte nelle variazioni **V43…V48** (§5.2), dopo i pacchetti dell'anagrafica come Integra. Resta **fuori** solo la **sostituzione completa della Gestione Ordini**: migrazione dei dati storici dalla GO e spegnimento di n8n, fase successiva da quotare a parte dopo la messa in esercizio del CRM (spec §17).
- **Esclusioni** (backlog spec §13): riga bollettino con solo totale cliente (B2), **popolamento dei dati storici dagli Excel manuali** (B6). Il consolidamento sconto (B4) è già definito nella specifica.
- **Percentuali con data di validità (B3) ed eccezioni personali (B1)**: non più escluse, sono la variazione V3 (§5).
- **Analisi e lavoro di prototipazione dopo il 15/10/2026** (prototipo ufficiale, PRD, regole del subagente, documenti della fase LLM): non conteggiati nelle attività già svolte; da concordare.
- **Esclusa la fase successiva con modelli linguistici e agenti in locale** (spec §18, `specifica-automazione-llm.md`): stima indicativa 46 h, da quotare a parte dopo la messa in esercizio.
