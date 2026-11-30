# Anagrafica del CRM come Integra — struttura verificata e nuovo modello

> **Stato:** approvata il 24/11/2026 (decisioni D-223…D-230 in spec §19). **Modello:** DeepSeek V4 pro.
> **Scopo:** verificare sui dati veri come Integra tiene soggetti, clienti, fornitori, sedi e
> agenti, e disegnare il modello del CRM che la ricalca. **Nessuna modifica** ad `app/`, nessuna
> migrazione, nessuna scrittura su database: qui si prepara solo il piano.
>
> Sostituisce la direzione di `specifica-anagrafica-soggetti.md` (D-102, «proposta additiva»):
> da master sopra `clienti`/`fornitori` a **mirror della struttura di Integra** (D-219). La
> vecchia proposta resta come archivio del perché.

---

## 1. Decisioni di Ugo del 24/11/2026

1. **Integra regna** (D-219): il CRM si adatta alla **codifica di Integra** per soggetti, clienti,
   fornitori e agenti. Si ricostruisce l'anagrafica del CRM ricalcando Integra.
2. **Sedi**: in Integra ogni sede (destinazione) può essere un cliente a sé, con un **codice del
   fornitore** diverso (es. il codice cliente che Gries dà a quella sede, K-11036). Va copiata la
   struttura. (Come si eredita il codice: D-227 riscritta, §4.5 — predefinito sul soggetto,
   modificabile sul singolo cliente.)
3. **Partita IVA**: prefisso del paese **separato dal numero** (es. `IT` + `01234567890`).
4. **Subagenti = agenti di Integra** (`agenti`): non si gestiscono più a mano nel CRM (cambia D-07).
5. **Si svuota e si reimporta** solo da Integra: soggetti, clienti, fornitori, pratiche, documenti,
   bollettini, liquidazioni, percentuali di provvigione, subagenti. **Si tengono** utenti e
   impostazioni. (Qui si prepara solo il piano; lo svuotamento avviene in un pacchetto successivo.)
6. **Linee** *Rappresentanza* e *Distribuzione* (D-226 e §5): ogni fornitore avrà il predefinito
   «il primo documento è già la conferma» (D-223), e percentuali di provvigione **per linea**.

### 1.1 Linee: Rappresentanza e Distribuzione (Ugo, 24/11)

- **Rappresentanza** = l'agenzia di oggi (Decobrands è agente dei fornitori verso i clienti).
- **Distribuzione** = la vendita diretta (Decobrands compra e rivende).
- Lo stesso **fornitore** può lavorare su entrambe le linee, con percentuali di provvigione diverse.
- Lo stesso **cliente** può stare in entrambe.
- La stessa **persona** può essere subagente in Rappresentanza e agente in Distribuzione: è la
  **stessa anagrafica agente di Integra**, cambia solo il ruolo per linea.
- **Bollettini e liquidazioni restano separati per linea.**

**Dove sta la linea (minimo di tabelle = nessuna tabella nuova):** la linea è un attributo, non
un'entità. Si aggiunge una colonna `linea` (CHECK `rappresentanza | distribuzione`) a:

| Tabella | Perché |
|---|---|
| `provvigioni_scaglioni` | percentuali di provvigione **per linea** (stesso fornitore, % diverse) |
| `provvigioni_eccezioni` | eccezioni personali **per linea** |
| `interscambio` | legame agente × cliente × fornitore **per linea** (stesso cliente in entrambe; stesso agente con ruolo diverso per linea) |
| `ordini_fornitore_testata` | la pratica appartiene a una linea |
| `bollettini_testata` | bollettini separati per linea |
| `liquidazioni` | liquidazioni separate per linea |

Le unicità devono includere `linea`: `bollettini` `(fornitore_id, linea, mese, anno)`,
`liquidazioni` `(linea, anno, trimestre)`, `provvigioni_scaglioni`
`(fornitore_id, linea, sconto_min, valido_dal)`, e l'`EXCLUDE` dei periodi di `interscambio` vale
per `(cliente, fornitore, linea)`.

**Il ruolo per linea non è un'anagrafica nuova** (decisione 1.1d): `agenti` di Integra resta una
tabella sola. In Rappresentanza quella persona è il **subagente** di Decobrands, in Distribuzione è
l'**agente** che vende al cliente; la differenza sta nel `linea` di `interscambio` e nelle
percentuali, non in due master diversi. Perciò `agenti` e `subagenti` del CRM attuale **si fondono
in un'unica tabella** (vedi §4.2).

---

## 2. Struttura di Integra verificata (solo `SELECT`)

Verifica sui dati veri del 24/11/2026, via FDW (schema `integra`), lettura `SELECT` e conteggi.
`agenti` è l'unica foreign table **senza grant diretto all'utente dell'app**: si legge solo dalla
vista `public.integra_v_agenti` (disegno D-100 corretto).

### 2.1 Foreign table importate (17)

`clienti`, `cliazi`, `agenti`, `destinazioni`, `prodotti`, `classivoci`, `entleg`, `listest`,
`listini`, `movtest`, `movrig`, `maginv`, `maginvt`, `tabpag`, `tabpor`, `tabspe`, `vettori`.

### 2.2 `clienti` — il master (identità del soggetto)

| Dato | Valore |
|---|---|
| Righe (`cli_cdcli > 0`) | **1894** |
| Con P.IVA (`cli_piva` non vuota) | **1056** |
| P.IVA con prefisso dentro il campo (`^[A-Z]{2}`) | **0** |
| P.IVA solo cifre | 1052 |
| P.IVA "altre" (non numeriche, senza prefisso) | 4: `850311305B01` ×2 e `814245997B01` (stato `050`, Olanda), e `,` |
| Con codice fiscale | 936 |
| Paese `cli_stacod` | `086`=982 (Italia), `--`=884, `094`=21 (Germania), `050`=3, `029`=3, `071`=1 |

**P.IVA**: il prefisso **non** è mai dentro il campo (0 casi); il paese sta in `cli_stacod`
(086=IT, 094=DE). Le P.IVA estere sono il numero nudo (es. fornitori tedeschi a 9 cifre). Conferma
la decisione 3: `piva_paese` (dal paese) + `piva_numero` (il campo così com'è).

### 2.3 `cliazi` — il ruolo (C cliente, F fornitore, A articolo)

| Dato | Valore |
|---|---|
| Righe azienda `001` | **C=701, F=116, A=791, `-`=1** |
| Codice agente `cla_agecod` sui clienti (C) | 677 con agente, 24 senza |
| Codice agente sui fornitori (F) | **0** (l'agente non è legato al fornitore) |
| `cla_excod` / `cla_excodstr` (codice "esterno") | vuoto su tutte le 701 righe C |
| `cla_clacodf` | 0 ovunque |

### 2.4 `destinazioni` — la sede

| Dato | Valore |
|---|---|
| Righe azienda `001` | **255** (253 con padrone risolto, 2 senza) |
| Master di destinazione distinti | **255** |
| Di cui anche clienti (riga `cliazi` C) | **2** → 253 sono **pure sede** (master senza ruolo) |
| `dst_dsfcod` (tipo) | `SP`=251, `DL`=2, `SA`=1, `--`=1 |
| Campi indirizzo | **nessuno** (43 colonne, nessuna via/cap/città) |
| Campi liberi `dst_liberoc*` / `dst_liberon*` | vuoti (6 righe su `libc1`, resto a zero) |

> Conteggio rivisto il 24/11/2026: **255** righe, **253 pure sedi** (il conteggio precedente diceva
> 257 e 251). Numeri e dettaglio in §2.7.

**Struttura:** `destinazioni.dst_clacod` = codice del **cliente padrone** (ruolo C);
`dst_clicdcli` = `cli_cdcli` del **master della destinazione**, cioè un'altra anagrafica con
indirizzo e ragione sociale propri (es. padrone 3122 → sedi 3125 e 3172, entrambe «…MICHIELIN…»).
Quindi **la sede è un cliente a sé** (un `clienti` master a parte), collegato al padrone da
`destinazioni`; l'indirizzo sta sul master della sede, non su `destinazioni`.

### 2.5 `agenti` — il ruolo agente (i subagenti)

| Dato | Valore |
|---|---|
| Righe azienda `001` (dalla vista `integra_v_agenti`) | **21** |
| Codici | `001`…`021` + `030`; obsoleti `004`, `016`, `020` |
| `age_agecod` (padre) in azienda `001` | tutti `--` (nessun padre: sopra c'è Decobrands) |
| Codice master degli agenti | `04320`…`04338` (sequenziali) + `04829` (Monzani) + `04903` (DIREZIONALE) |
| Colonne note | `age_clatipo` + `age_clacod` presenti (legame opzionale a un ruolo), `age_provvfissa`/`age_provvincr`/`age_provvfissacz`/`age_provvincrcz` |

### 2.6 Il «codice del fornitore»: dove non sta in Integra

**Non esiste come campo anagrafico stabile.** Verificato: `cliazi.cla_excodstr` vuoto,
`cla_clacodf` = 0, campi liberi di `destinazioni` vuoti. Compare solo a livello documento:
`movtest` ha `mvt_cdicodns` / `mvt_cdicodvs` (codice «nostro/vostro» del cliente sul documento) e
`mvt_coddest` (codice destinazione). Il CRM oggi lo tiene in `interscambio.codice_cliente_fornitore`
(1590 righe, 1566 codici distinti), proveniente dal vecchio CRM e dai documenti, **non** da Integra.

### 2.7 P.IVA condivise e sedi — numeri verificati (24/11/2026)

Dal `resoconto-verifica-clienti-stessa-piva.md` (solo `SELECT`, schema `integra`):

| Dato | Valore |
|---|---|
| Master in `integra.clienti` | **1895** |
| Clienti veri (ruolo `C`, azienda `001`) | **701** |
| Clienti con P.IVA | 677 (24 senza P.IVA) |
| P.IVA condivisa da **2 o più clienti veri** | **1**: 2 clienti (DECOBRANDS SRL `03208` e DECOBRANDS SRL 2 `03656`), **non** legati da `destinazioni` |
| Clienti senza P.IVA ma con codice fiscale | 2 (nessun codice fiscale condiviso) |
| `destinazioni` azienda `001` | **255** (253 con padrone risolto, 2 senza) |
| Master usati come sede | **255**, di cui **solo 2** hanno anche un ruolo `C` → **253 pure sedi** |
| Sedi con P.IVA **uguale** al padrone | **230** su 233 casi con entrambe le P.IVA |
| Gruppi padrone → sedi | **149** padroni, **230** sedi |

**Conseguenza:** il doppione da tenere presente è **padrone + sedi senza ruolo** (149 gruppi): la
P.IVA identifica il **gruppo**, non la singola scheda; fra i clienti veri le P.IVA condivise sono
trascurabili (una sola coppia). Esempio: Consorzio Agrario di Bolzano = 1 cliente con 13 sedi. La
sede senza ruolo resta fuori dalle viste `integra_v_clienti/fornitori/agenti`: va importata come
master `soggetti` dal suo `clienti` (§4.3, §5).

---

## 3. Inventario del CRM di oggi (sintesi)

Da `app/backend/prisma/schema.prisma`. Tabelle anagrafiche e chi le usa (servizi backend,
pagine frontend).

| Area | Tabelle | Servizi backend (`src/`) | Pagine frontend (`app/(app)/`) |
|---|---|---|---|
| Master | `soggetti` | `soggetti.ts`, `anagrafica-integra.ts`, `integra.ts`, `storico.ts` | `soggetti/` |
| Ruoli | `clienti`, `fornitori` (+ `clienti_versioni`, `fornitori_versioni`) | `clienti.ts`, `fornitori.ts`, `integra.ts`, `anagrafica-integra.ts` | `clienti/`, `fornitori/` |
| Agenti | `agenti`, `subagenti` | `subagenti.ts`, `storico.ts`, `anagrafica-integra.ts` | `subagenti/` |
| Sedi/recapiti/persone | `sedi`, `recapiti`, `persone`, `persone_contatti`, `fatturazione`, `gruppi`, `settori` | `soggetti.ts` | `soggetti/` |
| Legami | `interscambio` (+ `sconti`), `provvigioni_scaglioni`, `provvigioni_eccezioni` | `fornitori.ts`, `bollettini.ts`, `bollettino.ts`, `pratiche.ts`, `proposta.ts`, `analisi.ts` | `fornitori/`, `pratiche/`, `bollettini/`, `analisi/` |
| Codici/nomi letti | `codici_esterni`, `alias_letti` | `integra.ts`, `anagrafica-integra.ts`, `documenti.ts`, `proposta.ts` | — |
| Storico vecchio CRM | `interscambio_storico`, `soggetti_storico` | `storico.ts` | — |

Sincronizzazione attuale: `src/integra.ts` (giro ogni N secondi, lettura incrementale delle viste
`integra_v_clienti`/`fornitori`, scrittura solo dei già presenti) + `src/anagrafica-integra.ts`
(import puntuale su richiesta, D-111). **Non** c'è sincronizzazione di `agenti` né di
`destinazioni`. Il servizio di allineamento nuovo (ogni minuto + giro completo notturno, storico per
campo): §4.8.

---

## 4. Nuovo modello del CRM (ricalca Integra)

Principio: **una sola anagrafica** (il master), **i ruoli in tabelle separate**, **le chiavi sono i
codici di Integra**. La P.IVA è divisa (`piva_paese` + `piva_numero`). I dati descrittivi stanno
sul master, non nelle `_versioni`.

### 4.1 `soggetti` — il master (identità + descrizione)

Chiavi = codici di Integra:

| Campo | Tipo | Da Integra | Note |
|---|---|---|---|
| `id` | bigint | — | id interno, resta |
| `id_integra` | int, unique | `clienti.cli_cdcli` | id anagrafica stabile |
| `codice_master` | varchar, unique | `clienti.cli_cdclistr` | **chiave del soggetto** (zero-padded) |
| `ragione_sociale` | varchar | `cli_rgsoc` | |
| `ragione_sociale2` | varchar | `cli_rgsoc2` | |
| `cognome` / `nome` | varchar | `cli_cognome` / `cli_nome` | persona fisica (spesso vuoti) |
| `indirizzo` / `indirizzo2` / `cap` / `citta` / `provincia` | varchar | `cli_*` | |
| `paese` | char(2) | `cli_stacod` → `086`=IT, `094`=DE, `050`=NL, altrimenti `--`/NULL | |
| **`piva_paese`** | char(2) | dal `paese` (mai dentro `cli_piva`) | decisione 3 |
| **`piva_numero`** | varchar | `cli_piva` così com'è (senza prefisso) | decisione 3 |
| `codice_fiscale` / `cf_norm` | varchar | `cli_cfisc` | |
| `email` / `pec` | varchar | `cli_email` / `cli_pecdest` | vuoto → NULL |
| `attivo` | boolean | `cli_obsoleto = 0` | |
| `modificato_il` / `sincronizzato_il` | timestamptz | data+ora+minuti consolidati | |

`piva_paese`+`piva_numero` sostituiscono `piva`+`piva_norm`; `natura` e `sorgente` restano.

**Fotografia leggera sulla pratica (D-224).** Le anagrafiche non versionano più: quando un documento
arriva, sulla pratica si salvano ragione sociale, P.IVA (paese + numero) e indirizzo di cliente e
fornitore come erano **in quel momento**. Se Integra cambia la ragione sociale, la pratica conserva
quella dell'epoca; non servono le `_versioni`.

### 4.2 Ruoli

**`clienti` e `fornitori`** restano due tabelle ma si **svuotano dei dati descrittivi** (stanno
sul master) e delle `_versioni`:

| Campo | Tipo | Note |
|---|---|---|
| `id` | bigint | |
| `soggetto_id` | bigint → `soggetti` | |
| `codice` | varchar | `cliazi.cla_codstr` (**chiave del ruolo**, es. `03208`) |
| `codice_agente` | varchar? | `cla_agecod` (solo clienti; `--`→NULL) |
| `attivo` | boolean | master e ruolo non obsoleti |
| `modificato_il` / `sincronizzato_il` | timestamptz | |

**`agenti` (unico, assorbe `subagenti`)** — decisione 4 e 1.1d:

| Campo | Tipo | Note |
|---|---|---|
| `id` | bigint | |
| `soggetto_id` | bigint → `soggetti` | identità (nome, P.IVA) nel master |
| `codice` | varchar, unique | `agenti.age_cod` (es. `021`) |
| `agente_padre_id` | bigint? → `agenti` | `age_agecod` (`--`→NULL); in azienda `002` c'è la gerarchia |
| `attivo` | boolean | `age_obsoleto = 0` |
| `modificato_il` / `sincronizzato_il` | timestamptz | |

`agenti` e `subagenti` si fondono: non esistono più due anagrafiche separate; «subagente in
Rappresentanza» e «agente in Distribuzione» sono la stessa riga, con ruolo per linea (vedi §1.1).

**`030` DIREZIONALE = Decobrands stessa** (D-225): è la direzione che vende direttamente, **non** un
subagente da pagare. Nei calcoli e nelle liquidazioni vale come «nessun subagente / vendita della
direzione». La gerarchia si copia così com'è (`agente_padre`, da `age_agecod`); se un agente è anche
cliente o fornitore (`age_clatipo`/`age_clacod`) si specchia com'è in Integra.

### 4.3 Sedi

`sedi` resta, ma il contenuto cambia: una sede **non tiene più l'indirizzo in proprio** (è un
master `soggetti` a sé), è un **collegamento** padrone → sede:

| Campo | Tipo | Note |
|---|---|---|
| `id` | bigint | |
| `soggetto_id` | bigint → `soggetti` | il cliente padrone (owner) |
| `sede_soggetto_id` | bigint → `soggetti` | il master della destinazione (la sede) |
| `tipo` | varchar | da `dst_dsfcod` (`SP`, `DL`, `SA`) |
| `abituale` / `spedizione` | boolean | `dst_abituale` / `dst_spedizione` |
| `attivo` | boolean | `dst_obsoleto = 0` |

L'indirizzo della sede si legge dal `soggetti` puntato da `sede_soggetto_id` (in Integra la
destinazione ha la sua riga `clienti` con indirizzo proprio).

**Il codice del fornitore** (decisione 2, es. K-11036) **non sta in Integra** (vedi §2.6): resta nel
CRM, **sul soggetto per fornitore**, ereditato dai clienti e cambiabile sul singolo cliente (§4.5).
La sede è un soggetto a sé (D-224): **può avere il suo codice per fornitore** (fornitore × soggetto,
D-234); senza codice, eredita quello del cliente padrone. Non si scrive sulla riga `interscambio`.

### 4.4 Cosa resta, cosa cambia, cosa si cancella

| Tabelle | Esito |
|---|---|
| `soggetti` | **cambia**: P.IVA divisa, chiavi `id_integra`+`codice_master`, dati descrittivi qui |
| `clienti`, `fornitori` | **cambiano**: solo ruolo + `codice` + `attivo`; senza dati descrittivi |
| `clienti_versioni`, `fornitori_versioni` | **si cancellano**: i dati stanno sul master; la «fotografia» del documento è **leggera e sta sulla pratica** (D-224): ragione sociale, P.IVA (paese + numero) e indirizzo di cliente e fornitore come erano all'arrivo del documento |
| `agenti`, `subagenti` | **si fondono in `agenti`** (con `agente_padre_id`) |
| `sedi` | **cambia**: collegamento a un `soggetti` sede, niente indirizzo in proprio |
| `recapiti`, `persone`, `persone_contatti`, `fatturazione`, `gruppi`, `settori` | **restano** (non esistono in Integra; CRM-only) |
| `interscambio` | **cambia**: + `linea`; il codice del fornitore **esce** da qui e va su fornitore × soggetto / fornitore × cliente (§4.5) |
| `provvigioni_scaglioni`, `provvigioni_eccezioni` | **cambiano**: + `linea` |
| `ordini_fornitore_testata`, `bollettini_testata`, `liquidazioni` | **cambiano**: + `linea` |
| `codici_esterni` | **si riduce**: i codici di ruolo (`cliente`/`fornitore`/`agente`) stanno sulle tabelle; restano per `sede` e per il `vecchio_crm` |
| `alias_letti`, `sconti`, `modifiche`, `interscambio_storico`, `soggetti_storico` | **restano** |

**Impatto sui file** (elenco, da confermare in fase di migrazione):

| File backend | Tocco |
|---|---|
| `src/soggetti.ts`, `src/integra.ts`, `src/anagrafica-integra.ts` | nuove chiavi, P.IVA divisa, import `agenti`+`destinazioni` |
| `src/clienti.ts`, `src/fornitori.ts`, `src/subagenti.ts` | ruolo senza versioni; `subagenti.ts` → `agenti.ts` |
| `src/bollettini.ts`, `src/bollettino.ts`, `src/pratiche.ts`, `src/proposta.ts`, `src/analisi.ts`, `src/liquidazioni.ts`, `src/esporta-liquidazione.ts` | `linea`; FK a `agenti` unificato |
| `prisma/schema.prisma` + migrazione | modello nuovo |
| `src/storico.ts` | FK storico da adattare |
| `test/*.spec.ts` | seed e fixture |

| File frontend | Tocco |
|---|---|
| `app/(app)/soggetti/*`, `clienti/*`, `fornitori/*`, `subagenti/*` | campi nuovi, P.IVA divisa, sedi |
| `app/(app)/pratiche/*`, `bollettini/*`, `liquidazioni/*`, `analisi/*` | selettore linea |

### 4.5 Codice del fornitore: sul soggetto, ereditato dal cliente (D-227)

Il **codice che il fornitore dà al cliente** (es. K-11036) **non sta in Integra** (§2.6): resta nel
CRM, con **storico delle modifiche**. Si imposta **sul soggetto, per fornitore** (fornitore ×
soggetto); i clienti di quel soggetto lo **ereditano** e si può **cambiare sul singolo cliente**
(fornitore × cliente).

- **Codice valido** = quello del **cliente** se c'è, altrimenti quello del **soggetto**. Un livello
  solo di eredità (cliente → soggetto): un cliente non eredita da un altro cliente. Per una **sede**,
  il codice valido è il **suo** (fornitore × sede-soggetto) se c'è, altrimenti quello del **cliente
  padrone** (D-234, cambia la regola «sulla sede non si scrive»).
- **Dove si salva:** una riga per coppia **fornitore × soggetto** e una per coppia **fornitore ×
  cliente** (accanto al vecchio `codice_cliente_fornitore`, che resta come archivio da cui partire). La scelta sul cliente
  **prevale** su quella del soggetto e si annulla tornando a quella del soggetto. La **sede** è un
  soggetto: il suo codice sta nella coppia **fornitore × sede-soggetto** (D-234).
- **Storico:** ogni modifica (chi, quando, prima, dopo) va nell'archivio delle modifiche, come per
  gli altri campi anagrafici.
- **Lettura di un documento (OCR):** si cercano i clienti con quel **codice valido** per quel
  fornitore.
  - **uno solo** → abbinamento **automatico**;
  - **più di uno** (es. sedi di uno stesso soggetto che ereditano lo stesso codice) → si confronta
    l'**indirizzo di spedizione** letto dal documento con gli indirizzi delle sedi;
  - **non sicuro** → si chiede all'operatore (§4.7);
  - l'operatore sceglie un cliente con il codice **solo ereditato** → il CRM **propone di salvargli
    un codice proprio** sul cliente.

> *Perché (D-227):* in Integra un soggetto può avere più clienti/sedi con la stessa P.IVA, e il
> fornitore spesso dà un codice per punto vendita. Il predefinito sul soggetto copre il caso comune
> (un codice per l'intera azienda); la modifica sul cliente copre i punti vendita che il fornitore
> distingue.
>
> *Perché (D-234, D-235):* lo stesso cliente può avere più sedi con codici diversi presso lo stesso
> fornitore: il codice del solo cliente padrone non basta a capire a quale punto di consegna si
> riferisce il documento. La sede è già un soggetto (D-224), quindi il suo codice riusa la coppia
> fornitore × soggetto. Le sedi pure (senza ruolo) non sono né clienti né fornitori: un segmento
> «Sedi» le rende raggiungibili senza confonderle con i soggetti veri, e il codice per sede si gestisce
> dalla scheda Sedi del cliente, dove ha senso.

### 4.6 Primo documento = conferma (D-223)

Ogni fornitore ha il predefinito **«il primo documento è già la conferma»** (es. Arte: quello che
arriva per primo è la conferma, la proforma non fa più da conferma), **modificabile sul singolo
documento**. Vale per **entrambe** le linee.

- **Campo sul fornitore**: `primo_documento_conferma` (booleano). **Campo sul documento**:
  `primo_documento_conferma` (null = come il fornitore), da cambiare sul singolo documento quando
  il predefinito non vale.
- **Effetto sullo stato**: la pratica va subito in **attesa fattura**, senza passare da *attesa
  conferma*; **nessuna segnalazione «manca l'ordine»**. Se poi arriva l'ordine, si aggancia alla
  stessa pratica **senza cambiare stato né segnalare**.
- **Dove si calcola lo stato**: `app/backend/src/motore/motore.ts` — `statoPratica` (riga 86:
  una `fattura` → *fatturata*, altrimenti conferma/proforma → *confermata*, altrimenti *attesa*),
  salvato da `aggiornaPratica` in `app/backend/src/pratiche.ts` (riga 91; lo stato è ricalcolato
  anche in SQL a riga 256, e in `clienti.ts` riga 229 per la scheda del cliente).
- **Dove nasce la segnalazione**: `app/backend/src/oggi.ts` (`confermeInRitardo` e il conteggio
  `statoPratica(...).chiave === 'scaduta'` in `conteggiBarra`/`calcolaOggi`) e la proposta del
  documento in `app/backend/src/proposta.ts` (una conferma senza ordine propone una pratica nuova).
  Con il predefinito «primo documento = conferma» quelle segnalazioni non nascono più per il
  fornitore che lo ha attivo.

### 4.7 Ricerca guidata del cliente (D-229)

Dal documento si leggono **ragione sociale, P.IVA, indirizzo di fatturazione e indirizzo di
spedizione**. Il riconoscimento segue un ordine fisso di segnali:

1. **Codice del fornitore valido** (§4.5) → ~certo;
2. **P.IVA** (numero senza prefisso e spazi, `piva_numero`) → identifica il **cliente principale**;
3. **Indirizzo di spedizione** (CAP + città + via ripulita, come i nomi D-71/D-92) confrontato con
   le sedi di quella P.IVA → la **sede**;
4. **Ragione sociale simile**, senza forme societarie (SRL, SNC, Soc. Agr., …) → candidati;
5. **CAP + città** → candidati.

Con il segnale (1), oppure (2)+(3) concordi, l'abbinamento è **automatico**. Altrimenti si mostrano i
candidati in ordine di punteggio.

**Quando chiede:** **un solo campo di ricerca** su ragione sociale, P.IVA, codice cliente, città, CAP
e **nome della sede**; ogni risultato mostra **cliente → sede** con indirizzo e agente. Ogni scelta si
**ricorda** salvando il codice del fornitore sul cliente (§4.5), così la volta dopo il riconoscimento
è automatico.

**Cosa serve:** l'**indirizzo completo di ogni sede** dal ponte: una **vista da aggiungere** in
`strumenti/crm-viste-integra.sql` (sola lettura). I calcoli e i confronti si fanno **sul backend**
(V12).

### 4.8 Allineamento con Integra e storico (D-230)

Servizio di allineamento, **mai** in scrittura verso Integra (D-100):

- **Ogni minuto:** legge dalle viste del ponte le righe modificate dopo l'ultimo giro (date `*_dtvar`
  + ora + minuti del master, ruolo, agente, con qualche minuto di margine).
- **Ogni notte:** confronto **completo**, per trovare righe sparite o modificate senza data.

Per ogni riga:

| Situazione | Cosa fa |
|---|---|
| **uguale** | niente |
| **diversa** | aggiorna la copia e scrive in `modifiche` **una riga per campo** (entità, chiave, campo, prima, dopo, quando, autore «Integra») |
| **nuova** | la crea (+ segnalazione se cliente/fornitore nuovo) |
| **sparita** | **mai cancellata**: si segna «non più in Integra» con la data + segnalazione |

Un **giro = una transazione** (V13). Cambio di **P.IVA**, **agente del cliente** o **codice del
ruolo** → **segnalazione**; indirizzo e ragione sociale → **solo storico**. Integra non risponde:
giro **fallito senza toccare dati** + segnalazione `integra.connessione`. Lo storico si tiene **per
sempre**.

Nelle schermate: **scheda *Storico*** su ogni anagrafica; in **Stato del sistema** ultimo giro,
esito, conteggi, «Allinea ora» ed elenco dei giri (`servizi_esecuzioni`).

### 4.9 I mandanti della Rappresentanza sono clienti di Integra (D-243)

**Il fatto.** Le aziende per cui Decobrands fa da agente (i **mandanti**: Gasper, Ing's, Gries, Arte,
Packara, …) — quelle che mandano i bollettini e sono intestatarie degli ordini che gestiamo — in
Integra sono censite **fra i clienti** (azienda 001), perché Decobrands emette a loro la **fattura di
vendita delle provvigioni**. `resoconto-int1-verifiche-integra.md` §A.2: **Gries, Arte, Packara sono
solo clienti**; **Gasper e Ing's hanno anche una scheda fornitore** (master diverso, stessa P.IVA)
usata per gli acquisti; **Nordgarten è assente** dall'anagrafica.

**La decisione (D-243, Ugo 30/11/2026).** Il flag «abilitato alla Rappresentanza» (oggi
`fornitori.abilitato_rappresentanza`, D-236) e le **impostazioni del mandante** (giorno bollettino,
tipo provvigione, giorni d'incasso, spese, scaglioni, eccezioni, …) passano **sul ruolo `clienti`**;
pratiche, documenti in arrivo, bollettini, scaglioni, eccezioni, agenzie e codici della Rappresentanza
si legano al **cliente di Integra** (il mandante a cui si fatturano le provvigioni). La
**Distribuzione resta sui fornitori** (`abilitato_distribuzione`).

**Alternativa scartata.** Tenere il ruolo `fornitori` come «scheda del mandante» (impostazioni e FK
invariate) e legare il flag al cliente: lascia i fatti sull'anagrafica sbagliata, con una doppia
scheda per lo stesso soggetto (Gasper fornitore + Gasper cliente) e il riconoscimento che deve
saltare fra due tabelle. Scartata perché **scollegata dal soggetto che si fattura**.

**Come si fa (migrazione additiva, nessuna perdita di dati).** Non si tocca `fornitori` né le sue FK
esistenti: si **aggiungono** le colonne e i legami verso `clienti`, si copiano i dati abbinando per
P.IVA/soggetto, i dati vecchi restano leggibili; l'eventuale pulizia delle colonne/FK vecchie è un
secondo tempo, dopo che il nuovo è collaudato.

1. **Schema (additivo).** Su `clienti`: `abilitato_rappresentanza` (default false) e le colonne del
   mandante oggi su `fornitori` (`giorno_bollettino`, `tipo_provvigione`, `giorni_incasso`,
   `spese_base_provvigione`, `raggruppamento`, `scaglioni_esatti`, `primo_documento_conferma`).
   Nuove FK **facoltative** `mandante_id → clienti` su `ordini_fornitore_testata`,
   `documenti_in_arrivo`, `bollettini_testata`, `provvigioni_scaglioni`, `provvigioni_eccezioni`,
   `interscambio`, `codici_fornitore` (per la Rappresentanza; `fornitore_id` resta per la
   Distribuzione). Niente `NOT NULL` subito: si riempiono nel passo di copia.
2. **Copia dei dati.** Per ogni fornitore abilitato alla Rappresentanza si trova il **cliente** di
   Integra con la stessa P.IVA (`soggetti.piva_numero`), si crea/aggancia il ruolo cliente se manca e
   si copiano flag e impostazioni; poi si riempiono le nuove FK `mandante_id` sui fatti esistenti.
   Il caso **Gasper/Ing's** (master fornitore ≠ master cliente, stessa P.IVA, D-227/D-229) si risolve
   **per P.IVA**: la P.IVA punta al cliente giusto anche quando i master sono due.
3. **Sincronizzazione (D-230).** `clienti` arrivano già da `integra_v_clienti`: la sincronizzazione
   non cambia; il flag `abilitato_rappresentanza` resta **dato nostro** (non viene da Integra, come
   oggi D-236) e si imposta a mano. I mandanti che sono **solo clienti** (Gries, Arte, Packara) non
   hanno più bisogno di una scheda fornitore.
4. **Riconoscimento dei documenti.** `proposta.ts`/`documenti.ts` cercano il mandante **fra i clienti
   abilitati** (per P.IVA e ragione sociale, con lo stesso `alias_letti` e la somiglianza pg_trgm
   oggi usati per il fornitore), non più fra i fornitori.
5. **Motore e pagine.** `fornitoreAbilitato` e `colonnaAbilitato` (`motore/dati.ts`) per la
   Rappresentanza leggono il flag sul cliente; Bollettini, Oggi, Liquidazioni, Analisi e la ricerca
   usano i clienti abilitati. La pagina **Fornitori** per la Rappresentanza diventa **Mandanti**
   (nomi e testi da confermare con Ugo).

---

## 5. Piano di svuotamento e reimportazione (da eseguire dopo)

Eseguito da Claude Code, con copia `pg_dump` di `decobrands_db` **prima** di ogni passo. È la
decisione **D-228**: si svuotano e si reimportano **solo da Integra**; i `subagenti` diventano gli
`agenti` di Integra (cambia D-07). Si tengono utenti e impostazioni.

1. **Copia di sicurezza**: `pg_dump` completo di `decobrands_db` (anche `--data-only`).
2. **Svuotare** (in quest'ordine, rispettando le FK):
   1. `bollettini_attese`, `bollettini_righe`, `bollettini_testata`
   2. `provvigioni_correzioni`, `ordini_fornitore_documenti`, `ordini_fornitore_righe`, `ordini_fornitore_testata`
   3. `documenti_in_arrivo`, `documenti_campi`
   4. `sconti`, `interscambio`, `interscambio_storico`
   5. `provvigioni_eccezioni`, `provvigioni_scaglioni`
   6. `sedi`, `recapiti`, `persone_contatti`, `persone`, `fatturazione`
   7. `clienti`, `fornitori`, `agenti`, `subagenti`, `codici_esterni`, `alias_letti`, `soggetti`
   - **Si tengono**: `utenti`, `utenti_aree`, `accessi_link`, `sessioni`, `impostazioni`,
     `registro`, `servizi_esecuzioni`, `modifiche`, `gruppi`, `settori`.
3. **Import da Integra** (sola lettura, dalle viste + una nuova vista per `destinazioni`):
   1. `soggetti`: da `integra_v_clienti` ∪ `integra_v_fornitori` ∪ `integra_v_agenti` ∪ i master
      delle destinazioni (≈ 817 + 21 + 253 sede ≈ 1090 soggetti al massimo, con le fusioni
      cliente+fornitore).
   2. Ruoli `clienti` (701), `fornitori` (116), `agenti` (21).
   3. `sedi` (255) con `sede_soggetto_id` verso i master destinazione.
   4. `interscambio` e percentuali **si ricostruiscono dopo**, dai bollettini/documenti di Integra
      (il legame agente × cliente × fornitore e lo sconto non sono in anagrafica).
4. **Controlli dopo l'import** (conteggi attesi): soggetti ≈ 1090; clienti 701, fornitori 116,
   agenti 21 (di cui 3 obsoleti); sedi 255; nessun `*_versioni`; P.IVA tutte con `piva_paese`
   valorizzato per chi ha `piva_numero`; i 24 clienti senza agente e le 4 P.IVA "altre" segnalati.

---

## 6. Domande aperte per Ugo

**Nessuna domanda aperta**: le dieci domande del §6 sono state risolte da Ugo il 24/11/2026. Le
risposte sono integrate nel modello (§4, §5) e registrate in spec §19 (D-223…D-230). In sintesi:

1. Struttura di Integra ricalcata com'è, compresi i 253 master «pura sede».
2. Fotografia **leggera** sulla pratica (ragione sociale, P.IVA paese+numero, indirizzo di cliente e
   fornitore all'arrivo del documento); niente `_versioni`.
3. `030` DIREZIONALE = Decobrands stessa, non pagabile (vale «nessun subagente»).
4. Legame `agente × cliente × fornitore` resta, per linea (`interscambio.linea`).
5. «Primo documento = conferma» vale per entrambe le linee.
6. Chiave del soggetto = `codice_master`; agenti da `integra_v_agenti` (viste nuove se servono altri
   dati); agente anche cliente/fornitore si specchia; P.IVA = `piva_paese` + `piva_numero` (mai il
   prefisso nel numero); gerarchia copiata (`agente_padre`).
7. Codice del fornitore sul **soggetto** per fornitore, ereditato dai clienti e cambiabile sul
   singolo cliente; ricerca guidata del cliente (codice valido, P.IVA, indirizzo, ragione sociale,
   CAP + città) con **un solo campo** e risultati cliente → sede; si chiede all'operatore se non è
   sicuro (§4.5, §4.7).
8. Si svuota e si reimporta solo da Integra; subagenti → agenti di Integra (§5).

---

## 7. Pacchetti di lavoro successivi (ore **da approvare**)

Ordine e dipendenze: **P0** e **P7** sono indipendenti e possono partire per primi; poi **P1 → P2 →
P3 → P4 → P5** in fila (P3 e P4 in parallelo dopo P2). **P8** (allineamento) parte dopo **P2**.

| Pacchetto | Contenuto | Dipende da | Modello | Ore* |
|---|---|---|---|---|
| **P0** — Primo documento = conferma (D-223) | campo `primo_documento_conferma` sul fornitore e sul documento; effetto su `statoPratica` e sulle segnalazioni (niente «manca l'ordine»); prove | — | V4 pro | 5 |
| **P7** — Codice valido e ricerca guidata del cliente (D-227, D-229) | codice sul soggetto per fornitore, eredità sul cliente, cambio sul cliente con storico; schema di lettura con indirizzo di fatturazione/sede legale e di spedizione; ordine dei segnali (codice, P.IVA, indirizzo, ragione sociale, CAP+città); campo unico di ricerca con risultati cliente → sede; vista delle sedi con indirizzo; scelta registrata e ricordata; prove | F6 (lettura) | V4 pro | 8 |
| **P1** — Migrazione schema | Prisma + migration: P.IVA divisa, ruoli senza versioni, `agenti` unificato con `agente_padre`, `sedi`, `linea` sulle 6 tabelle, fotografia leggera sulla pratica | P0 (campo sul fornitore/documento) | V4 pro | 8 |
| **P2** — Import e svuotamento (D-228) | viste `destinazioni`+`agenti`, script di svuotamento/import con `pg_dump`, controlli post-import (conteggi §5) | P1 | V4 pro | 8 |
| **P3** — Backend | `soggetti`/`clienti`/`fornitori`/`agenti`/`sedi` API, sincronizzazione estesa, `linea` nei calcoli, `030` = nessun subagente | P2 | V4 pro + Flash | 12 |
| **P4** — Frontend | pagine anagrafiche (P.IVA divisa, sedi, linea), selettore linea nelle viste di periodo | P2 | Flash | 10 |
| **P5** — Collaudo | prove E2E, confronto numeri sul seed, responsive | P3, P4 | Flash | 8 |
| **P8** — Allineamento con Integra e storico (D-230) | servizio ogni minuto dalle date `*_dtvar`, confronto completo notturno, `modifiche` una riga per campo (autore «Integra»), righe sparite segnate «non più in Integra», segnalazioni P.IVA/agente/codice, giro fallito senza toccare dati, scheda *Storico*, *Stato del sistema* con «Allinea ora»; prove | P1, P2 | V4 pro + Flash | 8 |

\* Ore **da approvare**, stimate: non entrano nei totali del preventivo finché Ugo non le conferma.
