# Resoconto a1 — Errore in «Nuova agenzia per GARDEN ORCHIDEA SRL»

Data: 03/12/2026 · Modello: `deepseek/deepseek-v4-pro` · Esecuzione diretta (nessun'altra sessione, `fase` non caricata).

## 1. Il caso e la domanda

Da **Documenti**, su un ordine da controllare, Ugo apre **«Nuova agenzia per GARDEN ORCHIDEA SRL»**
(campi: Mandante, Subagente, Codice cliente presso il mandante, Sconto %, «Al subagente per questo
cliente», Provvigione al subagente, «Valido dal» **01/01/2020**, «Valido al»). Premendo **Crea** compare un
messaggio rosso in fondo alla finestra che parla di «… dal 2020-01-01 …». Ugo chiede: **perché?**

## 2. Messaggi d'errore della creazione agenzia che contengono una data

La creazione (`POST /clienti/:id/agenzie`, `app/backend/src/clienti.ts` → `creaAgenzia`, righe 506‑579)
ha **un solo** messaggio che contiene una data:

| Controllo | Dove | Messaggio |
|---|---|---|
| **D-114** periodo chiuso | `clienti.ts:521` → `dopoChiusura` (`mandanti.ts:152`) → `agenziaChiusa` (`clienti.ts:84`) | `Il periodo fino al {chiusura} è chiuso: chiudi l'agenzia e aprine una nuova da una data successiva` |

Gli altri due controlli che possono scattare **non** contengono date:

| Controllo | Dove | Messaggio |
|---|---|---|
| **D-35** periodo sovrapposto (EXCLUDE) | `clienti.ts` → `unico` (`clienti.ts:801‑807`) | `Periodo sovrapposto per questo cliente/fornitore` |
| **D-166** % subagente > % fornitore | `clienti.ts:528` → `controllaQuotaSubagente` (`mandanti.ts:227`) | `La percentuale del subagente (X) supera quella dal fornitore (Y % su questo scaglione)` |

Il vincolo EXCLUDE (`interscambio_cliente_periodo_excl`, migrazione iniziale) impedisce due periodi
sovrapposti per **cliente × fornitore × linea**; `unico` traduce l'errore `23P01` nel generico
«Periodo sovrapposto».

## 3. Dati: GARDEN ORCHIDEA SRL e perché la causa è la data predefinita D-251

Nel database di diagnosi (`decobrands_db`, sola lettura):

- **GARDEN ORCHIDEA SRL**: `clienti.id=3766`, `soggetto_id=3831`, P.IVA `IT03232000137`, **0 agenzie**.
- Mandanti: GASPER (1), PACKARA (2), ARTE WOHNACCESSOIRES (3), INGE'S (4), GRIES (5).
- **0 bollettini chiusi, 0 liquidazioni** → `ultimaChiusura` = null per ogni fornitore.
- Documenti in arrivo (30/11) sono tutti di **Luis S.r.l.** (`60170`), non di GARDEN ORCHIDEA.

Quindi nello snapshot locale **nessuno dei due controlli può scattare** (né chiusura, né agenzia
sovrapposta): il caso di Ugo è avvenuto in **produzione il 03/12**, dopo lo snapshot locale, e la sua
agenzia/documento non è in questo database. Non ci sono righe `interscambio` né eventi di registro di
oggi sulla creazione agenzia (una creazione fallita **non** viene registrata: `logEvent` scatta solo
dopo `interscambio.create` riuscito).

**La causa comune** (regola generale, non il singolo caso) è la **data predefinita di D-251**: una agenzia
nuova parte da `01/01/2020` (`FormAgenzia.tsx:164`, `DATA_INIZIO_PREDEFINITA`). Il 01/01/2020 è sempre nel
passato, quindi:

1. se il mandante ha **un periodo chiuso** (bollettino verificato o trimestre liquidato), il 01/01/2020
   cade sempre dentro la chiusura → **D-114 → 409**;
2. se il cliente ha **già un'agenzia** per quel fornitore, il 01/01/2020 si sovrappone sempre al periodo
   esistente → **EXCLUDE → 409** «Periodo sovrapposto».

Nel caso di Ugo il messaggio è quasi certamente il **D-114** (l'unico che mostra una data): la schermata
tagliava il testo e Ugo ha riportato il valore del campo «Valido dal» (01/01/2020) invece della chiusura.

## 4. Giudizio

**L'errore è giusto** (non si crea un'agenzia che cambierebbe soldi già chiusi, né una sovrapposta), **ma il
messaggio è un difetto** per la creazione:

- il messaggio D-114 dice *«chiudi l'agenzia e aprine una nuova»*: per una agenzia **nuova** non c'è niente da
  chiudere → fuorviante;
- il messaggio di sovrapposizione *«Periodo sovrapposto per questo cliente/fornitore»* non dice **quale**
  agenzia esiste né le sue date.

## 5. Correzione fatta (regola generale, tutti i clienti/fornitori)

`app/backend/src/clienti.ts` (backend, V12; dentro la transazione già esistente, V13):

1. **D-114 in creazione**: messaggio dedicato invece di `agenziaChiusa`
   (`clienti.ts:87` → `agenziaNuovaChiusa`, usato a `clienti.ts:521`):
   > `Il periodo fino al {chiusura} è chiuso: imposta «Valido dal» a una data successiva`

2. **Sovrapposizione in creazione**: prima di `interscambio.create` si cerca l'agenzia esistente della stessa
   coppia e linea che sovrappone il nuovo periodo (`clienti.ts:545‑560`) e si risponde 409 con id e date:
   > `C'è già un'agenzia per questo cliente e fornitore dal {dal} al {al}: aprila (id {id}) per modificarla o chiudila con «Valido al» prima di crearne una nuova`

   (l'EXCLUDE resta l'ultimo baluardo per le corse concorrenti; la query replica la semantica `daterange`
   `[dal, al)` con `valido_al` escluso).

## 6. Prove

- **Jest** su `decobrands_test_m1` (`DATABASE_URL_TEST`): `clienti.spec.ts` **47/47**, `agenzia-senza-subagente.spec.ts` + `vincoli.spec.ts` **44/44**. Nel test «nuova agenzia nel periodo chiuso (D-114)» ho fissato il caso esatto (valido_dal `2020-01-01`, il predefinito D-251) e il nuovo messaggio; nel test «blocco doppioni» ho allineato l'attesa al nuovo messaggio con le date.
- **Browser** (Playwright, `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_a1`): `app_clienti` **60 OK, 0 KO** (controlla anche il nuovo messaggio di sovrapposizione). `app_documenti` **190 OK, 1 KO** su un controllo **«dal vivo»** (SSE, file caricato nell'altra scheda) non toccato da questa correzione e già rotto dal lavoro in corso n1/b1 (`documenti.ts`, `Flussi.tsx`).

## 7. Cosa deve fare Ugo adesso

- Se il mandante ha un periodo chiuso: nella finestra **«Nuova agenzia»** impostare **«Valido dal»** a una data
  **dopo la chiusura** indicata nel messaggio (il 01/01/2020 predefinito di D-251 è troppo presto e il server
  lo rifiuta; era già così per D-114, ora il messaggio lo dice chiaro).
- Se c'è già un'agenzia per quel cliente e fornitore: aprirla (l'id è nel messaggio) e **modificarla**, oppure
  **chiuderla con «Valido al»** e crearne una nuova da una data successiva.

## 8. Controlli (skill caricate davvero)

`code-review`, `ponytail-review`, `owasp-security`, `nestjs-best-practices`: nessun rilievo di sicurezza o
correttezza; il cambio è minimo (un messaggio dedicato + una query di pre-controllo nella stessa transazione).
`postgresql-code-review`: la query di sovrapposizione replica `daterange` (valido_al escluso) e non sostituisce
l'EXCLUDE.

## Da sapere

- Niente scritture su `decobrands_db` (solo SELECT di diagnosi); nessuna porta 8001/8002 né 192.168.239.49;
  nessun commit/push; processi di prova (8071/8012) fermati a fine lavoro.
- I file di n1 (`documenti.ts`, `motore.ts`, `bollettino.ts`) e b1 (`bollettini`) non sono stati toccati.
