# Resoconto pacchetto int3 — tabella `mandanti` (D-243) e copia da Integra (D-244)

Modello `deepseek/deepseek-v4-pro`. **Niente codice**: documenti, proposta, analisi in sola lettura.
Database solo in lettura (`PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=120s"`),
solo `SELECT`, mai scritture. Azienda **001** soltanto.

---

## Parte 1 — D-243 aggiornata con le risposte di Ugo (30/11/2026)

Documenti toccati: `specifica-crm-provvigioni.md` (§19 D-243 riscritta + riga *Perché* §7.4, versione
9.23), `specifica-anagrafica-integra.md` §4.9 (riscritta), `piano-lavoro-crm.md` (pacchetto M1, ore
approvate), `strumenti/opencode/criticita.md` (righe 27 e 28 chiuse).

| Punto | Esito |
|---|---|
| **Tabella `mandanti`** | sì: una riga per mandante, `cliente_id` UNIQUE → `clienti`, con le impostazioni del mandante oggi su `fornitori` (giorno bollettino, tipo provvigione, giorni d'incasso, spese nella base, raggruppamento, scaglioni esatti, primo documento = conferma, note, attivo). **Esserci = abilitato alla Rappresentanza.** Niente flag sparsi su `clienti`. |
| **Gasper e Ing's** | per la Rappresentanza si usa la **scheda cliente** (03266, 03265); la fornitore (00009, 00013) resta per gli acquisti della Distribuzione. |
| **Pagina «Mandanti»** | sostituisce «Fornitori» per la Rappresentanza; i fornitori restano per la Distribuzione. |
| **`codici_fornitore` → `codici_mandante`** | sì (D-227/D-234), testi compresi. |
| **Migrazione diretta** | sì: in `decobrands_db` non ci sono fatti (0 pratiche/bollettini/documenti, `resoconto-int2` §A.2), solo anagrafica → legami spostati **direttamente** su `mandanti`, senza colonne doppie. Unico dato da portare: **Gasper abilitato** → riga su cliente 03266. Db di prova rigenerato dal seed. |
| **Nordgarten** | saltato, non più citato. |
| **Ore M1** | **approvate** (30/11); M1a ricalcolata con la migrazione diretta. |

**Ore M1 (ricalcolate, approvate):** M1a migrazione diretta 4 h (era 6, senza colonne doppie), M1b
backend 7 h, M1c frontend 5 h, M1d prove 4 h → totale **20 h** (era ~22).

---

## Parte 2 — D-244: copia da Integra (decisa da Ugo il 30/11)

### 2.1 Significato delle causali (`movtest.mvt_mdtcod`) — certezza

Il ponte espone `movtest` (testate) e `movrig` (righe, `mvr_mvtid → mvt_id`). La controparte è
**`mvt_clatipo`** (C = cliente, F = fornitore) + **`mvt_clacod`** (= `cliazi.cla_cod`); la natura è
**`mvt_natmov`**. **Non esiste** una tabella delle descrizioni delle causali fra quelle collegate (le
16 foreign table del ponte sono: `clienti`, `cliazi`, `classivoci`, `prodotti`, `movtest`, `movrig`,
`maginv`, `maginvt`, `listini`, `listest`, `tabpag`, `tabpor`, `tabspe`, `vettori`, `destinazioni`,
`entleg`): le descrizioni vanno **dedotte** dalla coppia natmov+clatipo, con certezza alta sulla
classificazione (dati letti), media sulla parola esatta (dedotta, non c'è testo in Integra).

| causale | natura | controparte | testate | lettura |
|---|---|---|---|---|
| `OC0000`, `OC000P` | ORD | C | 826 + 13 | ordine cliente (vendita) |
| `DC0000`, `DC0001` | DDT | C | 306 + 2 | documento di trasporto di vendita |
| `AC0000`, `FC0000`, `FC0001`, `FC0020` | FAT | C | 498 + 325 + 26 + 2 | **fattura di vendita** |
| `NC0000`, `NC0002` | NAC | C | 46 + 29 | **nota di credito di vendita** |
| `ND0000` | NAB | C | 2 | nota di addebito |
| `PC0000`, `RP0000` | OFF | C | 4 + 1 | offerta |
| `OF0000` | ORD | F | 222 | ordine fornitore (acquisto) |
| `EF0000` | DDT | F | 222 | **entrata merce (acquisto)** |
| `DF5000` | DDT | F | 1 | documento di trasporto di acquisto |
| `AF0000`, `FC0004`, `FF0000` | FAT | F | 6 + 153 + 178 | **fattura di acquisto** |
| `XI0001`, `XI0002` | FAT | F | 1 + 91 | fattura di acquisto (autofattura/reverse charge) |
| `MG0000`…`MG0003`, `MG0701` | MOV/DIN | C/F | 96 | movimento di magazzino (non documenti) |

**Per D1 servono solo:** vendita = `FAT` + `NAC` con clatipo **C** (fatture e note di credito ai
clienti); acquisto = `FAT` + `DDT` con clatipo **F** (fatture ed entrate merce dai fornitori). Ordini,
offerte, DDT di vendita e movimenti di magazzino **non si copiano** (non servono al margine né alle
statistiche).

### 2.2 EF e FF: doppio conteggio confermato

Le righe di `FF0000` (fattura fornitore) hanno **tutte** `mvr_mvridorig ≠ 0` (6.905 su 6.905): la riga
di fattura rimanda alla riga di **entrata merce** (`EF0000`) da cui nasce. La stessa merce compare quindi
**due volte** (entrata poi fatturata). Per il costo si usa **solo la fattura** (`FAT` F); l'entrata merce
(`DDT` F) non si conta per il margine (può avere prezzi provvisori). La copia tiene **entrambe** le
collezioni (per lo storico/quantità), ma il costo si calcola **dalla fattura**.

### 2.3 Prezzi e sconti (`movrig`)

Campi utili: `mvr_qta` (quantità), `mvr_prezzo` (listino), `mvr_prznetto` (**prezzo netto**, dopo sconti),
`mvr_przval` (prezzo valorizzato), `mvr_importo`/`mvr_importoval` (importi), `mvr_sconto1..4` +
`mvr_scontoapp1..4` (sconti %, anche 100 = omaggio). Verificato su righe di `FF0000`: `mvr_importo` =
`mvr_qta` × `mvr_prznetto` (67,05 = 24 × 2,7936). Il **prezzo netto** per il costo è `mvr_prznetto`
(compilato nel 96% delle righe di acquisto, 6.826/7.075).

### 2.4 Copertura del costo (verifica, non proposta del metodo)

Il metodo del costo **non si propone**: è decisione di Ugo (30/11) che il margine si calcoli **dopo**, in
un pacchetto a parte, con **costo puntuale** (costo del singolo acquisto, non medie). Qui si verifica solo
che i dati copiati bastino: **sì** — le righe di acquisto tengono articolo (`mvr_proid`), quantità
(`mvr_qta`), prezzo netto (`mvr_prznetto`), data (`mvt_dtmov`), documento (`mvt_anno`+`mvt_num`) e fornitore
(`mvt_clatipo='F'`+`mvt_clacod`).

Conteggi letti (azienda 001): articoli **8.406**; fatture di vendita 23.254 righe / 1.602 articoli; fatture
di acquisto 7.075 righe / 559 articoli. Articoli venduti con almeno un acquisto a prezzo netto: **528 su
1.600** (~33%). **Nota:** il testo del pacchetto citava «788 dei 1003 (79%)» da una lettura precedente di
Claude; la mia riconta (sola lettura, definizione «articolo con una riga di fattura di vendita positiva»)
dà numeri diversi. Da **riverificare in D1** con la definizione esatta di «articolo venduto» (es. solo i
prodotti finiti `pro_gest='F'`, o solo la merce con giacenza): non è un blocco per D1, che copia **tutti**
gli articoli e documenti.

### 2.5 Tabelle, viste e sincronizzazione (proposta per D1)

Dettaglio completo in `specifica-ciclo-decobrands.md` **§6.6** (nuova). In sintesi:

- **Tabelle CRM (nomi nostri):** `articoli` (`codice`, `descrizione`, `um`, `gestione`, `fornitore_abituale`,
  `marca`, `attivo`), `documenti_vendita`/`righe_vendita`, `documenti_acquisto`/`righe_acquisto`; ogni riga
  tiene `id_integra` (`pro_id`/`mvt_id`/`mvr_id`) per l'allineamento. Indici su numero/data e sulle FK.
- **Viste del ponte:** `integra_v_articoli` **estesa** (si aggiunge `gestione` = `pro_gest`; `fornitore_abituale`
  passa da `pro_clacodfa` — vuoto — alla classe GRF slot 03, D-242); **nuove** `integra_v_vendite` e
  `integra_v_acquisti` (da `movtest`+`movrig`, filtrate su natmov+clatipo).
- **Sincronizzazione incrementale:** come D-230 — solo le righe cambiate da `*_dtvar` (+`*_oravar`/`*_minvar`)
  su `prodotti`/`movtest`/`movrig`; riga cancellata = flag `*_obsoleto` + `*_dtobs` («non più in Integra»,
  mai cancellata); un giro = una transazione (V13); Integra giù = giro fallito senza toccare dati +
  segnalazione `integra.connessione`.
- **Giacenze in diretta** (niente copia): data dell'ultima lettura + avviso se Integra non risponde.
- **Margine:** pacchetto a parte, dopo D1, costo puntuale sul server (V12); articolo senza acquisto =
  «margine non stimabile», mai zero.

### 2.6 Cosa cambia rispetto a D-219 e a `integra_v_articoli`

- **D-219** («Integra centro di verità, lettura in diretta»): resta per anagrafiche e giacenze; per
  articoli e documenti di vendita/acquisto si passa dalla **lettura in diretta** alla **copia locale**
  (rimando aggiunto nella riga D-219).
- **`integra_v_articoli`** (oggi): `fornitore_abituale` legge `pro_clacodfa` (vuoto); si passa alla classe
  **GRF** (slot 03, già letta come `famiglia`) e si aggiunge `gestione` (`pro_gest`).

### 2.7 Pacchetto D1 (piano)

Aggiunto in `piano-lavoro-crm.md` §10.4: **D1 — Copia locale di articoli e documenti (D-244)**, **18 h da
approvare**, dipende da PD1 e PD2, modello V4 pro + Flash.

---

## Domande per Ugo / Matteo

1. **`pro_gest`** (D-242): cosa significano C (6.905 articoli), N, O? «Finito» = F è confermato (IFC1806),
   ma «C» contiene merce con giacenza: va escluso dallo stock? *(già aperta da int1)*
2. **«Fornitori» = GRF** (D-242): il classificatore «Fornitori» della scheda Classificazioni è la classe
   **GRF** (slot 03, valori = nomi dei fornitori: IPURO, SER, FRAGRANCE, EUROSAND, LEBEZ)? In tal caso
   `fornitore_abituale` e `famiglia` coincidono. *(già aperta da int1)*
3. **Copertura del costo**: la riconta dà ~33% di articoli venduti con un acquisto a prezzo netto (non il
   79% citato nel pacchetto). Da riverificare in D1 con la definizione esatta di «articolo venduto».
4. **Modalità di pagamento**: 434 clienti (62%) senza `cla_pagcod` (int1 C.1): da impostare a mano o c'è
   un'altra fonte? *(già aperta da int1)*

## Certezza

- Parte 1: alta (decisioni di Ugo riportate nei documenti).
- 2.1 causali (classificazione natmov+clatipo), 2.2 doppio conteggio EF/FF, 2.3 prezzi, 2.5 struttura
  tabelle/viste/sincronizzazione: alta (dati letti direttamente dal ponte).
- 2.4 copertura: alta sui conteggi, ma la definizione di «articolo venduto» va fissata in D1.
- La descrizione **testuale** delle causali è dedotta (nessuna tabella descrizioni nel ponte): media.
