# Resoconto doc4 — risposte di Ugo del 29/11/2026 e colonne di Integra

Modello: `deepseek/deepseek-flash`. Pacchetto: `strumenti/opencode/doc4-risposte-ugo.md`. Nessun
accesso a Integra (VPN assente), nessuna scrittura su database, nessun tocco a `app/`, Integra,
porte 8001/8002. Skill caricata: `caveman`.

## Compito A — colonne candidate (solo file locali)

Cercato in: `schema-db-integra.md`, `resoconto-pd1b-viste-articoli-colonne-vere.md`,
`resoconto-pd1c-vista-giacenze-vive.md`, `resoconto-pd1-viste-articoli-giacenze.md`,
`strumenti/integra/viste-crm.sql` (superato), `strumenti/crm-viste-integra.sql`,
`strumenti/integra-fdw.sql`, `piano-distribuzione.md`, pacchetti `pd1b` e `doc3`.

**Cosa si sa di sicuro** (dai resoconti, non da ipotesi): `prodotti` ha 165 colonne; quelle lette
finora sono `pro_cod`, `pro_cod2`, `pro_descr`, `pro_umicod`, `pro_stato`, `pro_tipo`,
`pro_esistenza`, `pro_clatipo`, `pro_clacod`, `pro_clatipofa`, `pro_clacodfa`,
`pro_cldcod01`…`pro_clvcod03`. `classivoci` ha `cld_cod` (classe), `clv_cod`, `clv_descr`,
`clv_obsoleto`. Gli slot di classificazione noti: 01 = `GRM`, 02 = `GRU`, 03 = `GRF`.
`pro_clatipo` è tutto `-`; `pro_clatipofa='F'` solo su 4 articoli.

| Campo di Integra | Colonna candidata | Perché | Certezza |
|---|---|---|---|
| «Gestione» = «Finito» | `prodotti.pro_tipo` | unica colonna «tipo articolo» nota; `pro_clatipo`/`pro_clacod` sono vuoti. I valori non sono mai stati letti | **bassa**: può essere la *tipologia entità* («RAGP – Raggruppamento prodotti»), non la «Gestione» |
| «Gestione» = «Finito» | slot `prodotti.pro_cldcodNN` + `pro_clvcodNN` → `classivoci`, classe «Gestione», voce «Finito» | la scheda *Classificazioni* e la «Gestione amministrativa» possono essere classi di `classivoci`; slot e codice classe ignoti | **media** (struttura giusta, riferimenti ignoti) |
| classificatore «Fornitori» = «IPURO» | slot `prodotti.pro_cldcodNN` + `pro_clvcodNN` → `classivoci`, classe «Fornitori», voce = codice fornitore | un classificatore con un solo valore per articolo è uno slot; `classivoci` tiene classe e voci | **media**: slot e classe ignoti |
| — | `pro_clatipofa` + `pro_clacodfa` | legame fornitore già usato dalla vista | **scartata**: compilato solo all'avviamento (Matteo) |

**Non ho trovato una prova locale** che dica quale slot o quale colonna: i file locali non hanno il
DDL completo di `prodotti` né la tabella delle classi. Le query di verifica sono nel §5 punto 16 di
`piano-distribuzione.md`; la più utile è la prima (`pg_attribute` su `integra.prodotti`, che vale
anche per le foreign table), poi l'articolo `IFC1806` deve dare «Finito» e «IPURO».

## Decisioni aggiunte

| Decisione | Argomento | Dove |
|---|---|---|
| **D-237** (aggiornata) | destinatario del sollecito: **il cliente**, **subagente in copia**; «al fornitore» era un refuso | spec §19, §5.14 |
| **D-241** | l'**email del cliente** si configura in Integra e il CRM usa quella (sola lettura); non tiene un'email sua; campo da verificare sul ponte | spec §19, §5.14, §4.2 |
| **D-242** | **fornitore abituale = classificatore «Fornitori»**; **articoli a magazzino = «Gestione» = «Finito»**; colonne da trovare (query nel piano) | spec §19, `piano-distribuzione.md` §5 |

## Domande ancora aperte

- **Modalità di pagamento**: da dove si legge e cosa diventa `giorni_incasso`; servono esempi da
  Integra per **Laura** (contabilità), quando torna la VPN.
- **Colonne** di «Gestione» e del classificatore «Fornitori»: da confermare con le query del §5
  punto 16.
- Restano dal doc3: righe `wmagart` senza magazzino (contarle nel `001` o scartarle), data della
  giacenza, «attivo» = `pro_stato = 'ine'`, fornitori della Rappresentanza da censire.

## File toccati

- `specifica-crm-provvigioni.md` — versione **9.21**; §5.14 (destinatario, email da Integra D-241,
  modalità di pagamento aperta), §4.2 rimando a D-241, §13 B8, §19 (D-237 aggiornata, D-241, D-242)
- `piano-distribuzione.md` — versione **1.4**; §5 punti 10, 13, 15 e 16 (candidate e query)
- `PRD-crm-provvigioni.md` — §10.1 domande aperte
- `strumenti/opencode/criticita.md` — riga «Quando torna la VPN»
- `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html` — rigenerate con
  `python strumenti/genera-pagine-doc.py`
- questo resoconto

## Note

- Shell PowerShell: `grep` non esiste, usati gli strumenti grep/glob e `Select-String`.
- `graphify` non interrogato: la ricerca è su documentazione, non su codice; nessun `graphify update`.
