# Specifica — Il ciclo commerciale di Decobrands con Integra al centro

**Versione:** 1.1 – 24/11/2026 (bozza del piano, da verificare con Ugo e Matteo).
**Stato:** bozza. Descrive come il CRM fa vedere e gestire il ciclo commerciale proprio di
Decobrands (vendita diretta: compra e rivende), oltre all'agenzia. Nessun codice, nessuna
migrazione: è la base del piano (§10.2 di `piano-lavoro-crm.md`) e delle decisioni D-219…D-222.

Riferimenti: `specifica-crm-provvigioni.md` (§4.5, §7.18–§7.21, §17, §19),
`piano-lavoro-crm.md` §10, `specifica-anagrafica-soggetti.md`,
`prototipo-alternativo/assets/viste-vendita.js` e `motore-vendita.js`.

---

## 1. Sintesi

Portiamo dentro al CRM anche il **ciclo commerciale proprio** di Decobrands (compra merce da un
fornitore e la rivende a un cliente, con un margine), che oggi vive fuori (Integra, Gestione
Ordini, fogli separati). **Integra diventa il centro di verità** di anagrafiche, articoli,
listini, costi, giacenze e fatture: il CRM li **legge** dal database ponte (D-32), sempre in
**sola lettura** (D-100), e verso Integra escono solo i file degli ordini. Il risultato atteso è
una vista unica, nel CRM, su **fatturato e margine** del ciclo proprio, separata dai numeri
dell'agenzia (D-222).

## 2. Problema

**Chi ha il problema.** La direzione di Decobrands e l'ufficio commerciale, che devono sapere
quanto fattura e quanto guadagna il commercio proprio, per cliente, articolo e famiglia.

**Qual è il problema.** Il CRM segue solo l'agenzia (fatturato del fornitore + provvigione). Il
ciclo proprio non è nel CRM: gli ordini cliente stanno nella Gestione Ordini (un'app separata da
sostituire, D-29) e i numeri veri (fatture, costi, giacenze) stanno in Integra, che il CRM non
legge oltre clienti e fornitori. Non c'è un posto solo dove vedere il **margine**.

**Perché è doloroso.** Il margine non si calcola perché manca il costo per articolo; le
statistiche per articolo o famiglia non esistono; si incrociano a mano fogli e gestionale; il
vecchio CRM scade a gennaio e il suo storico va comunque conservato.

**Evidenza.** Decisione di Ugo del 23–24/11/2026 (D-219…D-222); la Gestione Ordini è già destinata
a essere inglobata dal CRM (D-29, spec §17); le pagine della vendita diretta sono già disegnate
nel prototipo ma spente (spec §7.18–§7.21).

## 3. Utenti

| Utente | Cosa deve fare | Nota |
|---|---|---|
| Direzione (Matteo) | vedere fatturato, margine, margine %, quantità del ciclo proprio, per periodo, cliente, articolo, famiglia | sola lettura dell'Analisi |
| Ufficio commerciale / operatori | far entrare gli ordini cliente, controllare le righe, esportare OC/OF per Integra, verificare il disponibile | permessi da definire (§8.3) |
| Subagenti | **non previsti** per la vendita diretta | domanda aperta §11 |

## 4. Decisioni (ADR)

Le cinque decisioni di Ugo, in forma di ADR. Il registro sintetico sta in spec §19 (D-219…D-222);
qui ci sono contesto, alternative e conseguenze.

### ADR-1 (D-219): Integra è il centro di verità

**Contesto.** Oggi due anagrafiche non allineate (vecchio CRM 3405 contatti, Integra 698 clienti,
593 P.IVA in comune). D-102 aveva scelto il CRM come padrone delle anagrafiche, con import e
deduplica e export verso Integra. Il commercio proprio, però, ha bisogno di articoli, listini,
costi e giacenze che il CRM non possiede e non può tenere senza duplicare il gestionale.

**Decisione.** Integra è la fonte unica di anagrafiche, articoli, listini, costi, giacenze e
fatture. Il CRM li legge dal ponte in sola lettura; verso Integra escono solo i file degli ordini.
Sostituisce D-102.

**Opzioni considerate.**

| Opzione | Valutazione |
|---|---|
| A. CRM centro di verità (D-102) | doppia anagrafica da fondere, export anagrafico da mantenere; non copre articoli/costi/giacenze |
| B. Integra centro di verità (scelta) | una sola fonte; il CRM torna consumatore; più semplice e sicuro |
| C. Scrittura nei due sensi (sincronizzazione bidirezionale) | massimo rischio: conflitti di modifica, violate D-100 |

**Conseguenze.** Più facile: niente deduplica né export anagrafico. Più difficile: i dati che
esistono solo nel CRM (legami cliente-fornitore, subagenti, sconti, contatti) devono restare da
qualche parte; i subagenti restano nel CRM (D-07). Da rivedere: quanto costruito su D-102 (§10).

### ADR-2 (D-220): ordini misti, dato certo in Integra

**Contesto.** Alcuni ordini della vendita diretta nascono nel CRM (email o caricamento, letti con
l'OCR) ed escono con un file OC/OF; altri nascono direttamente in Integra.

**Decisione.** Il CRM li rilegge **tutti** da Integra, che resta il dato certo. Quello del CRM è
una previsione (stesso principio "il bollettino vince" dell'agenzia).

**Conseguenze.** L'esportazione crea impegni che si chiudono solo quando Integra registra
l'ordine; un ordine nato in Integra non tocca il CRM se non in lettura.

### ADR-3 (D-221): nessun abbinamento degli articoli sull'agenzia

**Contesto.** La maggior parte dei codici degli ordini a fornitore dell'agenzia non è
nell'anagrafica di Integra.

**Decisione.** Le righe dell'agenzia restano con il codice libero; niente statistiche per
articolo sull'agenzia.

**Conseguenze.** Meno lavoro e nessun abbinamento forzato; l'Analisi per articolo vale solo per
la vendita diretta.

### ADR-4 (D-222): indicatori separati

**Contesto.** Agenzia e vendita diretta producono soldi diversi: provvigione contro margine.

**Decisione.** Agenzia = fatturato del fornitore + provvigione; vendita diretta = fatturato
proprio + margine. Mai mescolati nello stesso totale.

**Conseguenze.** Due gruppi di indicatori, pagine e totali separati; nessun confronto fuorviante.

## 5. I due cicli a confronto

| Aspetto | Agenzia | Vendita diretta |
|---|---|---|
| Chi vende al cliente | il fornitore | Decobrands |
| Chi fattura al cliente | il fornitore | Decobrands |
| Cosa riceve Decobrands | provvigione dal fornitore | margine (prezzo di vendita − costo) |
| Cosa misura il CRM | fatturato del fornitore, provvigione, liquidazione subagenti | fatturato proprio, margine, quantità, prezzi |
| Fonte dei numeri | documenti letti + bollettini | fatture e ordini riletti da Integra |
| Articoli | codice libero, nessuna anagrafica (D-221) | articoli di Integra, con alias e kit |
| Subagenti | sì, liquidazione trimestrale | non previsti (§11) |

## 6. Architettura (system design)

### 6.1 Componenti e confini

```
                        ┌──────────────────────────── CRM ────────────────────────────┐
documenti (email/caric.)│  ingresso documenti (§6.5) → lettura OCR → classificazione  │
   (vendita diretta) ──►│        agenzia (pratica)   oppure   ordine cliente          │
                        │                                                             │
                        │  backend NestJS (V12: ogni calcolo qui, dal database)       │
                        │    · motore margine (prezzo − costo da Integra)             │
                        │    · impegni giacenza, alias, kit                           │
                        │    · esporta OC/OF (file)                                   │
                        └───────────────▲──────────────────────────────┬──────────────┘
                                        │ lettura (sola lettura)       │ file OC/OF
                                        │                              ▼
                        ┌───────────────┴──────────────┐      (carica chi gestisce Integra)
                        │ database ponte (PostgreSQL)  │
                        │ viste public.integra_v_*     │
                        │ utente crm_lettura, SELECT   │
                        └───────────────▲──────────────┘
                                        │ postgres_fdw (foreign server integra)
                                        │
                                Integra (gestionale di produzione)
```

**Confini.** Il CRM scrive solo sul proprio database e sui file OC/OF. Verso Integra mai una
scrittura (D-100): solo `SELECT` tramite il ponte, e solo file verso chi gestisce Integra. Non c'è
magazzino né costo proprio nel CRM (D-219 punto 2).

### 6.2 Dati letti da Integra

Tutto dal database ponte (schema `public`), utente `crm_lettura`. Le viste già presenti in spec
§4.5 restano; qui si elencano quelle che servono al ciclo proprio. **«Da verificare»** = non
sappiamo se Integra espone il dato.

| Vista | Campi minimi | Chiave | Ogni | Note |
|---|---|---|---|---|
| Clienti | `integra_v_clienti` (già presente) | `id_integra` | 60 s | |
| Fornitori | `integra_v_fornitori` (già presente) | `id_integra` | 60 s | |
| Articoli | `v_articoli` + **famiglia** | codice articolo | 60 s | famiglia **da verificare** |
| Unità di misura e conversioni | elenco UM, fattore | codice UM | 60 s | **da verificare** |
| Listini di vendita | articolo, prezzo, validità | (articolo, listino) | 60 s | **da verificare** |
| Listini di acquisto / costi | articolo, costo (ultimo/medio), validità | (articolo, data) | 60 s | **da verificare** |
| Giacenze | `v_giacenze` (già presente) | codice | 15 s | la più frequente |
| Ordini cliente registrati | numero, codice cliente, data, stato | numero ordine | 60 s | chiude gli impegni; oggi è `v_ordini_registrati`, va distinto cliente/fornitore |
| Ordini fornitore registrati | numero, codice fornitore, data | numero ordine | 60 s | per gli OF di acquisto; **da verificare** |
| Fatture di vendita (con righe) | numero, data, cliente, righe (articolo, quantità, prezzo) | numero fattura | 60 s | fonte del fatturato proprio; **da verificare** |
| Note di credito di vendita (con righe) | numero, data, cliente, righe | numero | 60 s | per il netto; **da verificare** |
| Fatture di acquisto (con righe) | numero, data, fornitore, righe (articolo, costo) | numero | 60 s | solo se il costo non basta; **da verificare** |

Le frequenze sono indicative; si fissano sui dati veri in V0 del piano.

### 6.3 Modello dati del CRM

**Principio: niente copie modificabili delle anagrafiche.** Il CRM salva solo ciò che è suo
(ordini nati qui, impegni, alias e kit, esportazioni); il resto si rilegge da Integra.

| Tabella | Ruolo | FK verso Integra |
|---|---|---|
| `ordini_cliente_*` | ordini della vendita diretta nati nel CRM (testata e righe) | `codice_cliente`, `codice_articolo` |
| `impegni_giacenza` | quantità impegnate dall'esportazione, finché Integra non registra | `codice_articolo` |
| `ordini_cliente_esportazioni` | quando, chi, quali file OC/OF | `numero ordine` |
| `codici_alias` | codice vecchio → nuovo | `codice_articolo` |
| `kit_*` | articolo → componenti | `codice_articolo` |

Le chiavi sono i **codici di Integra** (codice cliente, codice articolo), non id interni: un
ordine letto da Integra e uno nato nel CRM puntano allo stesso cliente e articolo senza una copia
dell'anagrafica. `codici_esterni` (D-101) fa da ponte fra l'id del CRM e il codice Integra dove
serve un legame interno (es. agente).

**Abbinamento ordine CRM ↔ gemello registrato.** L'ordine nato nel CRM esce con il **numero
ordine** scritto nel file come riferimento (spec §7.18). Quando la sincronizzazione vede in
`v_ordini_registrati` un ordine con lo stesso numero, chiude gli impegni e marca l'esportazione
come *registrata*. La chiave è il numero ordine, non un confronto fra righe.

### 6.4 Flussi di dati

**Ordine nato nel CRM.** documento in ingresso → classificazione *ordine cliente* → controllo
righe + alias/kit → *Genera i file* (OC/OF, impegni) → chi gestisce Integra carica i file → la
sincronizzazione vede l'ordine registrato, chiude gli impegni, aggiorna le giacenze → il CRM lo
rilegge come dato certo.

**Ordine nato in Integra.** nessuna azione: compare in lettura con la sincronizzazione.

**Classificazione agenzia / vendita diretta** (spec §17.2, da decidere): chi fattura distingue i
due flussi; caselle separate (ordini@ / documenti@) risolvono la maggior parte dei casi; un ordine
misto si propone di dividerlo in due; ogni scelta manuale si registra.

### 6.5 Contratti API (minimi, da congelare in V1)

| Metodo | Endpoint | Funzione |
|---|---|---|
| GET | `/api/vendita/analisi` | aggregati (fatturato, margine, quantità) calcolati sul server, separati dall'agenzia |
| GET | `/api/vendita/ordini` | ordini cliente riletti da Integra |
| POST | `/api/ordini-cliente` | crea un ordine dal documento letto (dal server, V12) |
| POST | `/api/ordini-cliente/:id/esporta` | genera OC/OF, crea impegni, registra l'esportazione |

I nomi seguono la convenzione di spec §8 (nomi delle tabelle); il contratto esatto si fissa in
V1, come per le fasi F0.

### 6.6 Copia locale di articoli e documenti (D-244)

**Decisione (D-244, Ugo 30/11/2026).** Il CRM funziona **anche senza Integra** (VPN o server giù):
articoli, fatture e note di credito di vendita, fatture ed entrate merce di acquisto si **copiano** nel
CRM, con la stessa sincronizzazione delle anagrafiche (D-230, solo le righe cambiate). In **diretta**
restano solo le **giacenze**. Il **margine** si calcola **dopo**, in un pacchetto a parte, con **costo
puntuale** (costo del singolo acquisto, non medie).

**Nomi nostri, mai i campi di Integra** (regola di Ugo): `articoli.codice`, `documenti_vendita.data`,
`righe.prezzo_netto`, … La corrispondenza con le colonne di Integra sta **solo** nelle viste `integra_v_*`
(un solo punto da cambiare se Integra cambia).

#### Tabelle del CRM (nomi nostri)

| Tabella | Colonne principali | Chiavi e indici | id_integra |
|---|---|---|---|
| `articoli` | `codice`, `descrizione`, `um`, `gestione` (`pro_gest`: F=Finito, C/N/O), `fornitore_abituale` (classe GRF), `marca`, `attivo` | UNIQUE(`codice`); idx `attivo` | `pro_id` |
| `documenti_vendita` (testata) | `numero`, `data`, `cliente_id`, `tipo` (fattura / nota credito / ddt), `totale` | UNIQUE(`numero`,`anno`,`tipo`); idx `cliente_id`, `data` | `mvt_id` |
| `righe_vendita` | `documento_id`, `articolo_id`, `quantita`, `prezzo_netto`, `importo`, `sconto` | idx `documento_id`, `articolo_id` | `mvr_id` |
| `documenti_acquisto` (testata) | `numero`, `data`, `fornitore_id`, `tipo` (fattura / entrata merce), `totale` | UNIQUE(`numero`,`anno`,`tipo`,`fornitore_id`); idx `fornitore_id`, `data` | `mvt_id` |
| `righe_acquisto` | `documento_id`, `articolo_id`, `quantita`, `prezzo_netto`, `importo`, `sconto` | idx `documento_id`, `articolo_id` | `mvr_id` |

*Perché si copia, non si legge:* senza la copia, con Integra non raggiungibile non si fa nulla, nemmeno le
statistiche. Le righe di acquisto tengono articolo, quantità, prezzo netto, data, documento e fornitore:
quanto basta per ricostruire il **costo puntuale** quando si farà il margine.

#### Viste del ponte (corrispondenza con Integra)

| Vista | Da | Campi | Note |
|---|---|---|---|
| `integra_v_articoli` (estesa) | `prodotti` + `classivoci` | `codice` (`pro_cod`), `descrizione` (`pro_descr`), `um` (`pro_umicod`), **`gestione`** (`pro_gest`), `famiglia`/`fornitore_abituale` (classe GRF, slot 03), `attivo` | si **aggiunge** `gestione`; `fornitore_abituale` passa da `pro_clacodfa` (vuoto) alla classe GRF (D-242) |
| `integra_v_vendite` (nuova) | `movtest` + `movrig` | testata (`mvt_id`, numero, data, cliente), righe (`mvr_id`, articolo, quantità, prezzo, sconto) | `mvt_natmov IN ('FAT','NAC') AND mvt_clatipo='C'`: fatture e note di credito di vendita |
| `integra_v_acquisti` (nuova) | `movtest` + `movrig` | come sopra, ma fornitore | `mvt_natmov IN ('FAT','DDT') AND mvt_clatipo='F'`: fatture ed entrate merce di acquisto |

*Perché due viste separate:* il ruolo (`mvt_clatipo` C/F) decide se il documento è di vendita o di acquisto;
la causale (`mvt_mdtcod`) e la natura (`mvt_natmov`) distinguono i tipi (fattura, nota credito, entrata merce).

#### Sincronizzazione incrementale

Come le anagrafiche (D-230): ogni giro rilegge **solo le righe cambiate** dalle date `*_dtvar` (+
`*_oravar`/`*_minvar`) su `prodotti`, `movtest`, `movrig`. Una riga **cancellata** in Integra non sparisce
mai: il flag `*_obsoleto` + `*_dtobs` la segna «non più in Integra» (Integra non cancella, oscura). Un giro
= una transazione (V13). Integra non risponde: giro fallito senza toccare dati + segnalazione
`integra.connessione`.

**Volumi (azienda 001, letti il 30/11):** articoli **8.406**; fatture di vendita 23.254 righe (1.602
articoli), note di credito di vendita 676 righe; fatture di acquisto 7.075 righe (559 articoli); entrate
merce (DDT fornitori) 8.568 righe; ordini cliente 23.911 righe, ordini fornitore 8.986 righe.

#### Giacenze in diretta (con ripiego)

Solo le **giacenze** restano in diretta (`integra_v_giacenze`, D-233): si legge **la data dell'ultima
lettura** e si mostra un **avviso se Integra non risponde**. Nessuna copia: la giacenza cambia di continuo e
una copia sarebbe subito vecchia.

#### Margine (dopo D1)

Il margine della Distribuzione si calcola **sul server** (V12) in un **pacchetto a parte**, con **costo
puntuale** dell'articolo (costo del singolo acquisto, non medie); articoli senza acquisto = «margine non
stimabile», mai zero. I dati copiati da D1 bastano: righe di acquisto con articolo, quantità, prezzo netto,
data, documento, fornitore.

## 7. Misure di successo

- **Primaria:** il **margine** del ciclo proprio (prezzo di vendita − costo da Integra) è visibile
  in Analisi ed è corretto, calcolato sul backend dai costi di Integra.
- **Secondarie:** fatturato proprio, margine %, quantità, numero ordini per periodo/cliente/
  articolo/famiglia; abbinamento ordine CRM ↔ Integra senza errori; disponibile che scende
  all'esportazione e risale alla registrazione.
- **Guardie (guardrail):** i numeri dell'agenzia **non cambiano** (D-222); Integra **mai scritto**
  (D-100); nessun valore calcolato dal frontend (V12).

## 8. Storie con criteri di accettazione

**Storia 1 — Ordine cliente esportato.**
Come operatore, leggo un ordine cliente della vendita diretta e lo esporto in OC/OF per Integra.
- [ ] l'ordine entra dall'ingresso documenti e si classifica *ordine cliente*;
- [ ] alias e kit si applicano con i casi A/B/C (spec §7.18);
- [ ] *Genera i file* scrive OC/OF con il tracciato a 28 colonne e crea gli impegni;
- [ ] il disponibile scende subito; alla registrazione in Integra gli impegni si chiudono.

**Storia 2 — Margine e fatturato visibili.**
Come direzione, vedo fatturato e margine del ciclo proprio in Analisi, separati dall'agenzia.
- [ ] gli indicatori si calcolano sul backend dai costi di Integra (V12);
- [ ] nessun totale mescola agenzia e vendita diretta (D-222);
- [ ] si filtra per periodo, cliente, articolo, famiglia, fornitore;
- [ ] se manca il costo per riga, il margine è segnato come approssimato, non finto.

**Storia 3 — Disponibile e abbinamento.**
Come operatore, vedo giacenza, impegnato e disponibile per articolo, e lo stato dell'ordine
(esportato → registrato in Integra).
- [ ] giacenza da Integra, impegnato dal CRM, disponibile = differenza;
- [ ] l'ordine registrato in Integra si abbina per numero ordine e chiude gli impegni.

## 9. Fuori ambito

- **Niente magazzino né costi propri** nel CRM: tutto da Integra (D-219).
- **Niente statistiche per articolo sull'agenzia** (D-221).
- **Nessuna scrittura su Integra**: solo `SELECT` dal ponte e file OC/OF (D-100).
- **Subagenti per la vendita diretta**: non previsti, domanda aperta (§11).
- **Personalizzazioni avanzate dell'Analisi**: si aggiungono solo dopo che V1 è in esercizio e i
  numeri sono verificati.

## 10. Impatto su D-102 (cosa resta, cosa si spegne, cosa si migra)

D-219 sostituisce D-102. Inventario di quanto costruito su D-102, con proposta (non deciso qui).

| Pezzo | Stato | Proposta |
|---|---|---|
| `soggetti` (master) + `soggetto_id` sui ruoli | in esercizio | resta come vista unificata dei ruoli; smette di essere la fonte |
| `sedi`, `recapiti`, `persone`, `persone_contatti`, `fatturazione` | in esercizio | da valutare: dati che Integra non sempre ha; potrebbero restare solo per i subagenti |
| `sconti` (tabella) | solo schema, nessuna API | da rivedere: lo sconto canonico resta `interscambio.sconto`; gli sconti commerciali stanno nei listini Integra |
| `gruppi`, `settori` | in esercizio | da valutare se restano o si leggono da Integra |
| `soggetti_storico`, `interscambio_storico` | in esercizio | restano come archivio storico |
| import one-shot del vecchio CRM (F1-A9a) | fatto | resta valido per lo storico; non si rifà |
| export anagrafico verso Integra (F1-A10) | da stimare | si riduce: il canale principale restano i file OC/OF |
| `specifica-anagrafica-soggetti.md` | proposta | da riallineare a D-219 |

**Pro e contro (non deciso qui):**

- *Pro D-219:* una sola anagrafica, niente doppioni da fondere, niente export anagrafico; il CRM
  torna consumatore, più semplice e sicuro.
- *Contro D-219:* i dati che esistono solo nel CRM (legami, subagenti, sconti, contatti) devono
  continuare a vivere; i subagenti in Integra non ci sono (D-07); lo storico del vecchio CRM va
  comunque conservato.

## 11. Rischi, dipendenze e domande aperte

**Rischi.**

1. Qualità dei codici di Integra: ordini letti/esportati che non si abbinano al gemello registrato.
2. Conversioni di unità di misura: totali sbagliati senza la tabella delle conversioni.
3. Kit e alias: la rilettura deve riconoscere un kit esportato come componenti.
4. Ritardo della sincronizzazione: impegni che restano aperti e disponibile sotto la realtà.
5. Costi mancanti: senza costo per riga il margine non si calcola.
6. Ordini misti (agenzia + vendita diretta): la divisione in due flussi è delicata (§17.2).

**Dipendenze.** Database ponte e viste di Integra (Ugo); risposte di Matteo sulle anagrafiche;
ingresso documenti (§6.5) in esercizio; ampliamento F8 del piano (§10.1) come base di V2.

**Domande aperte (numerate, per Ugo e Matteo).**

1. Integra espone famiglie, UM con conversioni, listini di vendita/acquisto, costi per articolo?
2. Le fatture di vendita sono esposte **con le righe**? Le fatture di acquisto servono, o basta
   l'ultimo costo per articolo?
3. Con D-219, che fine fanno `sedi`, `recapiti`, `persone`, `fatturazione`, `gruppi`, `settori`?
   Restano solo per i subagenti?
4. Lo storico del vecchio CRM (`soggetti_storico`, `interscambio_storico`) resta com'è?
5. L'export anagrafico verso Integra (F1-A10) si spegne? Chi carica i file OC/OF?
6. I clienti mandano ordini dell'agenzia e della vendita diretta allo stesso indirizzo? Un ordine
   può avere articoli in entrambi i cicli? (spec §17.2, già aperte)
7. Per la vendita diretta ci sono subagenti? Se sì, come si riconoscono e si liquidano?
8. Quale costo usa il margine: ultimo, medio, o quello della fattura di acquisto?
