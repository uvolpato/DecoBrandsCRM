# Resoconto pacchetto int1 — verifiche su Integra (30/11/2026)

Modello `deepseek/deepseek-v4-pro`. **Solo lettura**: solo `SELECT`, `PGOPTIONS="-c
default_transaction_read_only=on -c statement_timeout=60s"`. Nessun file di codice, nessuna
scrittura su database. Tutto letto tramite il ponte `decobrands_db`, schema `integra` e viste
`public.integra_v_*`. **Azienda 001** soltanto: la 002 è configurata ma mai usata, ignorata
(correzione di Ugo).

Schema delle tabelle usate: `clienti` (master anagrafico, `cli_cdcli`/`cli_cdclistr`),
`cliazi` (ruolo per azienda: `cla_tipo` = F fornitore / C cliente / A agente, `cla_cod` intero,
`cla_codstr` stringa, `cla_clicdcli` → `clienti.cli_cdcli`), `movtest` (documenti: `mvt_clatipo` +
`mvt_clacod` → `cliazi.cla_tipo`+`cla_cod`, `mvt_mdtcod` causale, `mvt_dtmov` data), `prodotti`,
`classivoci`, `tabpag`, `destinazioni`.

---

## Compito A — i fornitori rappresentati nell'azienda 001

### A.1 Elenco completo dei fornitori 001 (116), con documenti e ultima data

`cla_tipo='F'` in azienda 001: **116 fornitori**. Documenti = `movtest` con
`mvt_clatipo='F'` e `mvt_clacod = cliazi.cla_cod` (verificato: Gasper `cla_cod=9` → 25 documenti,
Ing's `cla_cod=13` → 9). 52 fornitori hanno almeno 1 documento, 64 nessuno.

Elenco completo (codice = `cla_codstr`, master = `cli_cdclistr`):

| codice | master | ragione sociale | P.IVA | doc | ultima |
|---|---|---|---|---|---|
| 00027 | 03219 | SER SPA | 05583420012 | 540 | 2026-11-26 |
| 00002 | 00002 | DECOBRANDS SRL | 03601260130 | 88 | 2026-10-12 |
| 00031 | 03314 | IPURO GMBH | 367780065 | 72 | 2026-11-30 |
| 00062 | 04225 | EUROSAND 2.0 GMBH | 454745334 | 58 | 2026-11-18 |
| 00003 | 00006 | FRAGRANCE AND STYLE GMBH | 305997723 | 27 | 2026-10-28 |
| 00009 | 03189 | GASPER GMBH | 121967733 | 25 | 2026-10-29 |
| 00030 | 03292 | AMAZON BUSINESS | 13397910962 | 21 | 2026-01-15 |
| 00081 | 04368 | LEBEZ SPA | 01138540354 | 19 | 2026-10-26 |
| 00005 | 03184 | DI.EFFE.CI SNC | 03293900167 | 16 | 2026-01-14 |
| 00017 | 03203 | BAR BONO'S SNC | 03806000166 | 12 | 2026-01-15 |
| 00013 | 03193 | INGE'S CHRISTMAS DECOR GMBH | 221547562 | 9 | 2026-10-29 |
| 00012 | 03192 | UNIPOL TECH SPA | 03740811207 | 7 | 2026-01-08 |
| 00004 | 03174 | BRT S.P.A. | 04507990150 | 4 | 2025-12-31 |
| 00008 | 03188 | STUDIO BRIANTEO CASTELLI SRL | 03882290137 | 4 | 2025-12-31 |
| 00011 | 03191 | VAERINI RENATO | 02468320136 | 4 | 2025-11-19 |
| 00026 | 03227 | TIM SPA | 00488410010 | 4 | 2025-12-31 |
| 00032 | 03355 | DEANGELIS  ALESSANDRO SAS | 07922311001 | 4 | 2025-11-19 |
| 00016 | 03202 | ALBA LEASING SPA | 06707270960 | 3 | 2025-12-05 |
| 00021 | 03222 | CABOCHON SRL | 04597650169 | 3 | 2025-12-11 |
| 00028 | 03268 | CO.FI.BE SRL | 01997360514 | 3 | 2025-12-31 |
| 00029 | 03269 | WIND TRE SPA | 13378520152 | 3 | 2025-12-31 |
| 00020 | 03206 | MISTER SOFT SRL | 04482390160 | 2 | 2025-12-31 |
| 00022 | 03223 | ROBELON SAS | 03668920261 | 2 | 2025-12-05 |
| 00023 | 03224 | FRANZONI ALBA | 03559920172 | 2 | 2025-11-27 |
| 00039 | 03383 | CAPARELLI | 04597250168 | 2 | 2025-11-27 |
| 00046 | 03774 | WOODOO SRL | 03596350136 | 2 | 2026-11-06 |
| 00006 | 03186 | MCL SRL | 11480760963 | 1 | 2025-09-16 |
| 00007 | 03187 | LUIS SRL | 04253020160 | 1 | 2025-09-16 |
| 00010 | 03190 | MARCO CANCELLIERI | 02418260416 | 1 | 2025-09-16 |
| 00014 | 03200 | CASCINA FOSSANDERE DI FACCHI MAURO | 02470930989 | 1 | 2025-09-23 |
| 00018 | 03204 | MORELLO EMANUELE | 02850700044 | 1 | 2025-09-30 |
| 00019 | 03205 | POGGIO DEL FALCO | 04140660269 | 1 | 2025-10-19 |
| 00024 | 03225 | VIRIDEA SRL | 03994960965 | 1 | 2025-09-30 |
| 00025 | 03226 | ALPHA SRL | 01663710059 | 1 | 2025-09-30 |
| 00033 | 03356 | SERVICE 4GARDEN SRLS | 04243890235 | 1 | 2025-11-19 |
| 00034 | 03357 | GRANATA RICCARDO | 01796840468 | 1 | 2025-11-19 |
| 00035 | 03361 | IL GHIOTTONE SNC | 01172750356 | 1 | 2025-11-19 |
| 00036 | 03362 | CHEF EXPRESS SPA | 00876120213 | 1 | 2025-11-19 |
| 00037 | 03363 | HOTEL SAN MARCO SAS | 01546780261 | 1 | 2025-11-19 |
| 00038 | 03364 | RISTORANTE PONTILE DI CURTI | 01554450138 | 1 | 2025-11-19 |
| 00040 | 03384 | BASTASIN MAURIZIO | 03148490265 | 1 | 2025-11-27 |
| 00041 | 03385 | MAZZUCHIN LUCA | 02564920300 | 1 | 2025-11-27 |
| 00042 | 03751 | PAIF SRLS | 01840600629 | 1 | 2026-01-08 |
| 00043 | 03759 | CASCINA CHICCO SOCIETA' AGRICOLA SEMPLICE | 03307150049 | 1 | 2025-12-31 |
| 00044 | 03765 | SACCHI GIUSEPPE SPA | 00689730133 | 1 | 2026-01-14 |
| 00047 | 03775 | Banco Bpm spa | 10537050964 | 1 | 2026-01-17 |
| 00072 | 04273 | B & B HOTEL DARMSTADT | 298095507 | 1 | 2026-03-31 |
| 00078 | 04318 | MOTEL ONE FRANKFURT | 254615074 | 1 | 2026-03-31 |
| 00080 | 04358 | RF DISTRIBUZIONE SRLS | 06168120654 | 1 | 2026-03-28 |
| 00102 | 04983 | CBS | 61532965126 | 1 | 2026-07-29 |
| 00105 | 04986 | COR MULDER GMBH | 811195022 | 1 | 2026-07-30 |
| 00045 | 03771 | GARDINA ANTONELLA | 11232420015 | 0 | — |
| 00048 | 03802 | CASSINA SAMUELE | 04506730169 | 0 | — |
| 00049 | 04129 | PIZZERIA TRATTORIA LA ROSTA | 05415510261 | 0 | — |
| 00050 | 04130 | UFFICIO MODERNO SAS | 01425750138 | 0 | — |
| 00051 | 04131 | TRATTORIA PONTE DI FERRO SNC | 00879060242 | 0 | — |
| 00052 | 04132 | HOTEL CORONE SRL | 03193390261 | 0 | — |
| 00053 | 04163 | B.M. DI BRISCHETTO MARIO | 02526950163 | 0 | — |
| 00054 | 04167 | OPENAPI SPA | 12485671007 | 0 | — |
| 00055 | 04185 | KARTENIA SRL | 01611950161 | 0 | — |
| 00056 | 04187 | FRATELLI BONALUMI | 00227710134 | 0 | — |
| 00057 | 04188 | CIVICO27 NOVARA SRL | 02458910037 | 0 | — |
| 00058 | 04189 | AREA FOOD UNO SRL | 04190750234 | 0 | — |
| 00059 | 04191 | ARUBA SPA | 01573850516 | 0 | — |
| 00060 | 04204 | AUTOCOGLIATI SPA | 02479500130 | 0 | — |
| 00061 | 04223 | ANGELO SANTORO | 02381520739 | 0 | — |
| 00063 | 04232 | G.S.S DI FABIO VALSECCHI SAS | 03495600136 | 0 | — |
| 00064 | 04248 | OVI HOTELS SRL | 10859590969 | 0 | — |
| 00065 | 04249 | KASHIMA SACILE SRLS | 01960240933 | 0 | — |
| 00066 | 04250 | ZAMPIERI DAVIDE | 05483960281 | 0 | — |
| 00067 | 04252 | FIERA SK SRL | 05155070260 | 0 | — |
| 00068 | 04268 | RABARBARO -TWINS SRL | 04889940286 | 0 | — |
| 00069 | 04269 | FREEWAY ROUTE SRL | 05762390960 | 0 | — |
| 00070 | 04270 | ITALO NUOVO TRASPORTO VIAGGIATORI SPA | 09247981005 | 0 | — |
| 00071 | 04271 | KOLPINGHAUS MERAN | 02490040215 | 0 | — |
| 00073 | 04274 | MOTEL ONE FRANKFURT | 254615074 | 0 | — |
| 00074 | 04314 | GREEN HUB FACTORY SRL | 15486701004 | 0 | — |
| 00075 | 04315 | OBERPERTINGER MICHAEL | 02984500211 | 0 | — |
| 00076 | 04316 | VOLKSWANGEN GROUP ITALIA SPA | 01779120235 | 0 | — |
| 00077 | 04317 | PISACANE ANDREA SRL | 02764420309 | 0 | — |
| 00079 | 04343 | FLEUR AMI GMBH | 203570005 | 0 | — |
| 00082 | 04376 | DF SNC DI NASO | 04208950230 | 0 | — |
| 00083 | 04377 | ANGIOLETTI AUTO CENTER SRL | 04413170160 | 0 | — |
| 00084 | 04378 | AGOMIR SPA | 06256000156 | 0 | — |
| 00085 | 04380 | PELLEGRINI SPA | 05066690156 | 0 | — |
| 00086 | 04388 | DECOBRANDS SRL 2 | 03601260130 | 0 | — |
| 00087 | 04418 | FUSI RICCARDO | 01809980038 | 0 | — |
| 00088 | 04448 | RATTI GIULIO SNC | 01794370138 | 0 | — |
| 00089 | 04449 | BATIK SRL | 04202110161 | 0 | — |
| 00090 | 04826 | RISTORANTE PIZZERIA IL PIOPPETO | 02686710209 | 0 | — |
| 00091 | 04827 | PERPETUAL SRL | 13516730960 | 0 | — |
| 00092 | 04828 | S.A.T. SRL | 00450930342 | 0 | — |
| 00093 | 04834 | SACCHI GIUSEPPE SPA | 00689730133 | 0 | — |
| 00094 | 04835 | ROMA S.R.L. | 13238551009 | 0 | — |
| 00095 | 04836 | VIAREGGIO TOURING SRL | 01833920505 | 0 | — |
| 00096 | 04837 | AOI DI ZHU XUYING | 02760800462 | 0 | — |
| 00097 | 04838 | VERDE CAPRICCIO | 01908510165 | 0 | — |
| 00098 | 04840 | GIBIN GIOVANNI | 04627430236 | 0 | — |
| 00099 | 04961 | BISTROT MARIO SNC | 11284330013 | 0 | — |
| 00100 | 04962 | HOTEL CASTELLI DI ALIMA SRL | 05800630013 | 0 | — |
| 00101 | 04963 | TOSCANA CARTE PREGIATE SRL | 01780080477 | 0 | — |
| 00103 | 04984 | AUTOGRILL italia spa | 02538160033 | 0 | — |
| 00104 | 04985 | MARA S.R.L.S. | 05164120239 | 0 | — |
| 00106 | 04987 | ALESSANDRO DONNINI | 04193030279 | 0 | — |
| 00107 | 04988 | BRICOCENTER ITALIA SRL | 05602640962 | 0 | — |
| 00108 | 04993 | NISTA ALFREDO | 03716720614 | 0 | — |
| 00109 | 04994 | CASTELLI SRL | 14397920969 | 0 | — |
| 00110 | 05000 | OASI  SRL | 14830610961 | 0 | — |
| 00111 | 05009 | BRICOMAN ITALIA SRL | 05602670969 | 0 | — |
| 00112 | 05010 | STAZIONE ESSO DI ILHAMI HAMZA | 04301380160 | 0 | — |
| 00113 | 05014 | CASCINA VENGORE SRL SOCIETà AGRICOLA | 03432250045 | 0 | — |
| 00114 | 05023 | COPYGRAF SRL | 02202250136 | 0 | — |
| 00115 | 05034 | MEDIAMARKET SPA CON SOCIO UNICO | 02630120166 | 0 | — |
| 00116 | 05035 | ADIFER BS SERVIZI SRL | 04067620981 | 0 | — |
| 00117 | 05043 | MANENTI IVAN SNC | 03163430162 | 0 | — |
| 00118 | 05050 | ORIGANO SRL | 04762870238 | 0 | — |

### A.2 I fornitori rappresentati: fornitore o solo cliente in 001?

| Nome | P.IVA | master 001 | ruolo in 001 | note |
|---|---|---|---|---|
| Gasper GmbH | 121967733 | 03189 (cod. 00009) | **F** fornitore + C cliente (03346, cod. 03266) | 25 doc, ultima 2026-10-29 |
| Ing's Christmas Decor GmbH | 221547562 | 03193 (cod. 00013) | **F** fornitore + C cliente (03344, cod. 03265) | 9 doc, ultima 2026-10-29 |
| Gries Deco Company | 132085427 | 04352 (cod. 03635) | **solo C cliente** | non è fornitore in 001 |
| Arte Wohnaccessoires GmbH | 813450712 | 03197 (cod. 03177) | **solo C cliente** | non è fornitore in 001 |
| Packara B.V. | 850311305B01 | 03196 (cod. 03176) | **solo C cliente** | non è fornitore in 001 |
| Nordgarten | — | — | **assente** | nessun record in `clienti`/`cliazi` 001 |

Certezza alta (dati letti direttamente). Risultato: dei sei "fornitori rappresentati" citati
in `CLAUDE.md` §1, **solo Gasper e Ing's sono segnati fornitore (F) in 001**; Gries, Arte e
Packara sono **solo clienti**, Nordgarten **non esiste** in anagrafica.

### A.3 Schede master doppie nella 001

Stesso `cli_piva` su più `cli_cdcli` (master), all'interno della sola azienda 001 — **11 casi**:

| P.IVA | master | ragioni sociali | ruoli |
|---|---|---|---|
| 121967733 | 03189, 03346 | GASPER GMBH | F (00009) + C (03266) |
| 221547562 | 03193, 03344 | INGE'S CHRISTMAS DECOR GMBH | F (00013) + C (03265) |
| 367780065 | 03314, 03348 | IPURO GMBH | F (00031) + C (03269) |
| 03601260130 | 00002, 04388 | DECOBRANDS SRL / DECOBRANDS SRL 2 | F (00002) + F (00086); anche C |
| 00689730133 | 03765, 04834 | SACCHI GIUSEPPE SPA | F (00044) + F (00093); anche C |
| 254615074 | 04274, 04318 | MOTEL ONE FRANKFURT | F (00073) + F (00078) |
| 01138540354 | 03365, 04368 | LEBEZ SPA | C (03278) + F (00081) |
| 05583420012 | 03199, 03219 | SINTESI E RICERCA SPA / SER SPA | C (03179) + F (00027) |
| 05602640962 | 03936, 04988 | BRICOCENTER ITALIA SRL | C (03444) + F (00107) |
| 203570005 | 04220, 04343 | FLEUR AMI GMBH | C (03571) + F (00079) |
| 03559920172 | 03224, 04289 | FRANZONI ALBA / L'ECOLE DES FLEURS | F (00023) + C (03610) |

Sui nomi chiesti dal pacchetto: **Gasper** in 001 ha **due** master (03189 fornitore + 03346
cliente; il terzo 03185 è nella 002, ignorata). **Packara** in 001 ha **un solo** master (03196;
l'altro 03195 è nella 002). La coppia più rilevante per il CRM è Gasper F+C, perché la stessa
azienda è sia fornitore sia cliente con due codici diversi.

---

## Compito B — colonne di «Gestione» e «Fornitori» (D-242)

### B.1 «Gestione» = `prodotti.pro_gest` (colonna dedicata, non classivoci)

`pro_gest` (`character varying(3)`) è la colonna. L'articolo di prova **IFC1806** ha
`pro_gest = 'F'`. Distribuzione (8.407 articoli, azienda 001):

| pro_gest | articoli | % |
|---|---|---|
| C | 6.905 | 82,1% |
| **F** | **1.489** | **17,7%** |
| -- | 5 | — |
| N | 5 | — |
| O | 2 | — |
| (vuoto) | 1 | — |

**«Finito» = `pro_gest = 'F'`.** Certezza alta per la colonna (IFC1806 è un prodotto finito e ha
`F`); il significato di C/N/O resta da confermare. `pro_tipo` non è la «Gestione» (valori
`01`/`02`/`14`/…, nessun «Finito»); «RAGP – Raggruppamento prodotti» sta in `pro_ettcod`, non in
`pro_tipo`.

### B.2 «Fornitori» → «IPURO» = classe GRF (slot 03)

Nessuna classe «Fornitori» in `classivoci`. Le classi sono: GRM (slot 01), GRU (slot 02),
**GRF (slot 03)**, MAR, CAT, ZON, PESO, TART, B2BESC e le classi per-marca `IPU*`/`PCA*`/`EUR*`
(FOR=formato, FRA=fragranza, LIN=linea, COL=colore — non fornitori). Gli slot 04–20 sono **tutti
vuoti**.

IFC1806 ha solo slot 01=GRM, 02=GRU, **03=GRF=003**. In `classivoci`, GRF `003` = **«IPURO»**.
Quindi l'«IPURO» del classificatore **viene dalla classe GRF (slot 03)** — la stessa che la vista
`integra_v_articoli` legge come `famiglia`. I valori di GRF sono tutti nomi di fornitori 001:
003=IPURO, 004=SER, 005=FRAGRANCE, 007=EUROSAND, 008=LEBEZ.

Certezza alta sui dati (slot 03 = GRF = IPURO per IFC1806); resta da confermare con Matteo se il
«Fornitori» della scheda Classificazioni sia **proprio GRF** (in tal caso «famiglia» e «fornitore
abituale» coincidono: ogni marca = un fornitore). `pro_clatipofa`/`pro_clacodfa` restano scartati
(vuoti su IFC1806, come da D-240).

### B.3 Quanti articoli/giacenze cambierebbero filtrando «Finito»

Giacenze (vista `integra_v_giacenze` join `prodotti` su `pro_cod`):

| pro_gest | articoli | righe | esistenza | disponibile |
|---|---|---|---|---|
| **F (Finito)** | **599** | 978 | **90.563** | **63.763** |
| C | 448 | 472 | 27.572 | 22.622 |
| -- | 3 | 4 | −1 | −5 |
| N | 1 | 1 | 0 | 0 |
| O | 2 | 3 | −243 | −276 |

Filtrando «Finito» si escludono **454 articoli** (43% dei 1.053 con giacenza) e **27.328 di
esistenza** (23% dei 117.891 totali). Esistenza totale 117.891 = coerenza con il punto 10 del
piano. **Attenzione**: 448 articoli «C» hanno 27.572 di esistenza e sono merce di vendita (es.
«READY AQUALINOS», candele): se il filtro «Finito» li esclude, si perde il 23% dello stock a
video. Da decidere con Matteo prima di applicarlo.

---

## Compito C — modalità di pagamento (D-239) ed email cliente (D-241)

### C.1 Modalità di pagamento (`integra.tabpag`)

- Colonna di legame: **`cliazi.cla_pagcod`** → `tabpag.pag_cod` (verificato sui clienti 001).
- `tabpag`: **113 modalità** (azienda 001, non obsolete). Colonne utili: `pag_cod` (codice),
  `pag_descr`, `pag_tiposcad` (1=anticipato/immediato, 2=differito DF FM, 3=altro),
  `pag_pamodpag` (MP01 contanti, MP02 assegno, MP05 bonifico, MP12 ricevuta bancaria),
  `pag_papagamento` (TP01/TP02), `pag_ggfinemese` (giorno fine mese, es. RB105=15, RB70=10),
  `pag_ggesclusi` (giorni esclusi), `pag_scontocassa` (%).
- I **giorni** (30/60/90) non sono in una colonna numerica: stanno nel testo di `pag_descr`
  («RICEVUTA BANCARIA 60 GG DF FM»).
- **434 clienti attivi su 701 (62%) hanno `cla_pagcod = '--'`** (nessuna modalità impostata).
- Le 20 modalità più usate dai clienti attivi 001 sono in
  `strumenti/integra/modalita-pagamento-per-laura.csv` (separatore `;`, intestazioni italiane).
  Le prime: RB60 (109), RB30 (30), ANT3 (27), RB90 (19), ANT5 (17), ANT (14), BB (12), RB302 (9),
  RB303 (7).

### C.2 Email del cliente (D-241)

Colonne che possono portarla: **solo** `clienti.cli_email` (email) e `clienti.cli_pecdest` (PEC).
`cliazi` non ha colonne email (il match `cla_specod` è «spedizione», non PEC) e `destinazioni`
non ha email.

Compilazione sui 701 clienti attivi 001:

| colonna | compilati | % |
|---|---|---|
| `cli_email` | 679 | 96,9% |
| `cli_pecdest` | 564 | 80,5% |

Tutte le 679 `cli_email` non vuote contengono `@` (nessuna sporca). La vista
`integra_v_clienti.email` legge **`clienti.cli_email`**, che è la colonna giusta (la più
compilata). Certezza alta.

---

## Domande per Matteo/Laura

1. **Gestione (D-242)**: cosa significano `pro_gest` = C (6.905 articoli, la maggioranza), N, O?
   «C» contiene merce di vendita con giacenza (27.572 di esistenza): davvero va esclusa dallo
   stock, o «Finito» vale solo per i prodotti a listino e «C» è altra merce da contare?
2. **Fornitori (D-242)**: il classificatore «Fornitori» della scheda Classificazioni è la classe
   **GRF** (slot 03), i cui valori sono i nomi dei fornitori (IPURO, SER, FRAGRANCE, EUROSAND,
   LEBEZ)? In tal caso `integra_v_articoli.fornitore_abituale` va letta da GRF, non da
   `pro_clacodfa`.
3. **Nordgarten** non esiste in anagrafica 001: è ancora un fornitore rappresentato? Con quale
   ragione sociale/codice sta in Integra?
4. **Gries, Arte, Packara** in 001 sono solo clienti, non fornitori: è corretto, o vanno marcati
   F?
5. **Modalità di pagamento**: 434 clienti (62%) senza `cla_pagcod`. Da impostare a mano o c'è
   un'altra fonte?

## Certezza

- A.1/A.2/A.3, B.1, B.3, C.1, C.2: alta (dati letti direttamente dal ponte).
- B.2 (GRF = «Fornitori»): alta sui dati (slot 03 = IPURO per IFC1806), da confermare la
  semantica con Matteo.
- Nessun dubbio su colonne non esistenti: tutto trovato nelle tabelle già collegate. Nessuna
  tabella nuova da importare.
