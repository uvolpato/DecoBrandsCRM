# Resoconto c1 — cache dei dati del motore per revisione (D-253) + documentazione D-252

**Esecutore: DeepSeek V4 Pro** · 02/12/2026 · pacchetto `strumenti/opencode/c1-cache-dati.md`.
Nessuna sessione lanciata, nessuna skill `fase` (non sono l'orchestratore). Skill caricate davvero:
`nestjs-best-practices`, `performance`, `code-review`, `ponytail-review`, `caveman`.

## 1. Scritture verificate e revisione scelta

Ho elencato **ogni** scrittura che cambia una tabella letta da `caricaDati`
(`mandanti`, `clienti`, `agenti`, `soggetti`, `interscambio`, `provvigioni_scaglioni`,
`provvigioni_eccezioni`, `ordini_fornitore_testata`/`righe`/`documenti`/`correzioni`,
`bollettini_testata`/`righe`/`attese`, `liquidazioni`).

**Passano tutte dal registro** (`logEvent` dentro la stessa transazione, V13): i servizi
`mandanti.ts`, `clienti.ts` (interscambio), `bollettini.ts`, `bollettino.ts`, `liquidazioni.ts`,
`pratiche.ts`, `documenti.ts` (compreso il salvataggio P.IVA su `soggetti`), `incassi.ts`,
`codici-fornitore.ts`, `anagrafica-integra.ts`. La lettura in coda (`lettura.ts`) e la casella
(`casella.ts`) scrivono solo `documenti_in_arrivo`/`documenti_campi`, che `caricaDati` **non**
legge. Il seed parte da `svuota` che ora azzera anche la cache.

**Sfuggono al registro** due soli scrittori, entrambi sull'anagrafica:
- `soggetti.ts` (anagrafica a mano): scrive `soggetti` (create/update) e crea il ruolo `clienti`,
  **senza** `logEvent`;
- `integra.ts` (sincronizzazione dal ponte, D-230): scrive `soggetti`, `clienti`, `agenti` **senza**
  `logEvent` (le `integra.*` sono anomalie, non eventi per riga).

In più, le **prove** scrivono direttamente sulle tabelle dei fatti (es.
`liquidazioni.spec.ts` fa `bollettini_testata.updateMany` e `bollettini_righe.update` senza passare
dal servizio) e il cambio deve essere visto dalla richiesta successiva.

**Revisione scelta** (la più semplice che sia corretta): `max(id)` del **registro** (indice primario,
copre tutte le scritture dei servizi, anche le cancellazioni che non producono una riga nuova di un
fatto) **+ `max(xmin)`** di **ogni** tabella letta da `caricaDati`. `xmin` è l'id di transazione della
riga: cresce a ogni INSERT/UPDATE anche senza registro, quindi copre `soggetti.ts`, `integra.ts` e le
scritture dirette delle prove. `clienti` non serve in più: i suoi campi letti da `caricaDati` stanno
sul soggetto, e le creazioni che sfuggono toccano sempre anche `soggetti`.

*Limite noto (scritto nel codice come `shortcut:`):* `xmin` non cambia per una DELETE di una riga
che non è la più recente e avvolge dopo ~4 mld di transazioni. Le cancellazioni vere passano dal
registro; il resto è coperto dalla scadenza di sicurezza. Se il carico crescerà, si indicizza
`modificato_il` (le tabelle con `@updatedAt` non servono più di `xmin`).

## 2. File:riga

| File | Cosa |
|---|---|
| `app/backend/src/cache-dati.ts` | (nuovo) `datiInCache(db, oggi, linea)` → `Dati`: cache in memoria per `linea\|oggi` (max 4 chiavi), revisione (una query con `max(id)` registro + `max(xmin)` delle tabelle), scadenza di sicurezza 60 s, una sola `caricaDati` condivisa fra richieste insieme (`inCorso`, chiave `linea\|oggi\|revisione`: una scrittura in mezzo non fa riusare la Promise in volo), `svuotaCache()` per le prove |
| `app/backend/src/oggi.ts:8,339,348` | `conteggi` e `pagina` passano a `datiInCache` (rimando `// D-253 §19`) |
| `app/backend/src/liquidazioni.ts:7,116,240` | `liquidazione` (quando non ha già `dati`) e `reportSubagenti` passano a `datiInCache`; `chiudi` (scrittura) resta su `caricaDati` dentro la transazione |
| `app/backend/src/analisi.ts:8,408` | `pagina` passa a `datiInCache`; `esporta` resta su `caricaDati` (non è una pagina) |
| `app/backend/test/svuota.ts:5,30` | `svuota` azzera anche la cache (ogni reset del database riparte pulito) |
| `app/backend/test/carico-d3.ts` | aggiunte le misure della cache (caldo e pagina con cache) |
| `app/backend/test/cache-dati.spec.ts` | (nuovo) 8 test sulla cache (fra cui la **gara**: una scrittura fra due caricamenti in volo non riusa la Promise vecchia) |

Le operazioni che **scrivono** (chiusura della liquidazione, verifica del bollettino, abbinamenti:
V13, `FOR UPDATE`) non usano la cache: leggono con `caricaDati` dentro la loro transazione, com'era.

**Nessun chiamante muta l'oggetto `Dati` condiviso**: le funzioni del motore sono pure; l'unico punto
che può mutare è `indici()` (`motore/motore.ts:21`), che riscrive gli indici **solo** se un chiamante
sostituisce `pratiche`/`bollettini` (lo fanno le prove con lo spread, non i lettori delle pagine).

**Gara corretta dopo la revisione di Ugo (02/12/2026).** La condivisione della Promise in volo aveva
una finestra: A avvia `caricaDati` con revisione `rev1`, una scrittura porta a `rev2`, B calcola `rev2`,
trova la Promise di A (dati pre-scrittura) e salva quei dati con `rev2` → dato vecchio fino a 60 s.
Corretto: la chiave di `inCorso` comprende anche la revisione (`linea|oggi|revisione`), così B non
riusa la Promise di A e carica i dati nuovi; la voce in cache si salva con la revisione con cui il
caricamento è partito. Coperto dal test `una scrittura fra due caricamenti in volo non riusa la Promise
vecchia (gara)` in `cache-dati.spec.ts` (verificato che **fallisce** con la chiave senza revisione).

## 3. Misure prima/dopo (`test/carico-d3.ts`, 10.044 pratiche, `decobrands_test_m1`)

| Misura | Prima | Dopo |
|---|---|---|
| `caricaDati` (una richiesta) | 1947 ms | — |
| `datiInCache` (caldo, solo revisione) | — | **63 ms** |
| `GET /api/oggi` (pagina completa) | ~3,0 s (1947 + 1079) | **~1,1 s** (63 + 1079) |
| ritardo max del ciclo (raffica di 6 `calcolaOggi`) | 595 ms | 595 ms (il calcolo del motore resta) |

La cache toglie il `caricaDati` (1947 ms) dalle richieste ripetute: ogni `/api/oggi` passa da ~3 s a
~1,1 s, cioè ~1,9 s risparmiati per richiesta. Il ritardo del ciclo non cambia: è il calcolo del
motore (CPU pura), che la cache non tocca. La revisione (63 ms) è più del `max(id)` previsto in d4
perché legge anche `max(xmin)` delle tabelle dei fatti: resta 30× più veloce del `caricaDati`.

## 4. Prove

**Jest** su `decobrands_test_m1` (0 KO):

| Suite | Esito |
|---|---|
| `cache-dati.spec.ts` (nuova) | 8 OK, 0 KO |
| `oggi.spec.ts` | 0 KO |
| `liquidazioni.spec.ts` | 0 KO |
| `bollettini.spec.ts` | 0 KO |
| `analisi.spec.ts` | 0 KO |
| `pratiche.spec.ts` | 0 KO |
| `correzione.spec.ts`, `linee.spec.ts`, `linee-p3.spec.ts`, `linee-p5.spec.ts`, `linee-p5b.spec.ts`, `profilo.spec.ts` | 0 KO |
| **Totale** | **12 suite, 146 test, 0 KO** |

`tsc --noEmit` pulito.

**Browser** (`prepara.sh decobrands_test_e2e_c1` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_c1 …`,
**una prova per giro su database rifatto**, come in r1 «ognuna su database rifatto»):

| Prova | Esito |
|---|---|
| `app_oggi` | 44 OK, 0 KO |
| `app_liquidazioni` | 77 OK, 0 KO |
| `app_bollettini` | 23 OK, 0 KO |
| `app_analisi` | 38 OK, 0 KO |
| `app_pratiche` | 24 OK, 0 KO |
| `app_multiutenza` | 25 OK, 0 KO |
| `app_flusso` | **192 OK, 0 KO** (su db rifatto) |

**Nota su `app_flusso` (verifica chiesta da Ugo).** Al primo giro avevo lanciato le 7 prove **in una
sola invocazione di `giro.sh` sullo stesso database**: `app_liquidazioni` (2ª) **chiude il 3° trimestre
2026** e lascia il database sporco, così `app_flusso` (6ª) trovava Q3 già «chiusa» e il controllo
`due pratiche in più nel seed (§12) valgono 99,65 €` falliva con `extra` 605,45 (le fatture maturato di
Gries `F-2026-0891`+`F-2026-0912` entrano nella fotografia del trimestre chiuso). **Non è la cache né
r2/d3**: è l'ordine delle prove su un db condiviso. Ho verificato a ritroso:
- cache **disattivata** (`datiInCache` → sempre `caricaDati`) + db rifatto → `app_flusso` **192 OK, 0 KO**;
- cache **attiva** + db rifatto → `app_flusso` **192 OK, 0 KO**;
- `app_liquidazioni` poi `app_flusso` sullo stesso db → `app_flusso` 186 OK, **1 KO** (Q3 chiusa).

In più ho controllato il sospetto dell'oggetto condiviso: `calcolaOggi` (che passa `S` a `liquidazione`,
cambio d3) **non muta** `Dati` (pratiche/bollettini/indici restano identici), e la cache restituisce gli
stessi documenti liquidabili di `caricaDati`. La cache è corretta; il guasto era solo l'esecuzione su db
condiviso. Il numero giusto è quello del db rifatto (99,65): nessun cambio nell'app, nessuna correzione
alla prova.

## 5. Ore

**9 h da approvare** (verifica delle scritture 2 h, cache e revisione 3 h, cambio dei lettori 1 h,
prove e misure 2 h, documentazione 1 h). Attività **F7-A35** in `piano-lavoro-crm.md` §10.3;
**D-252** (le correzioni frontend) sta dentro **F7-A33** senza ore nuove.

## 6. Documentazione

- `specifica-crm-provvigioni.md`: versione in testa **9.31**; **D-252** e **D-253** in §19; riga
  *Perché (D-252, D-253)* in §16.4 (hook `useAggiorna`); *Perché (D-253)* e cache in §3.4 (Esercizio).
- `piano-lavoro-crm.md`: versione 2.29; attività **F7-A35** (cache, 9 h da approvare) e **D-252**
  dentro F7-A33.
- `python strumenti/genera-pagine-doc.py` rigenerato (`specifica.html` 19 sezioni, `preventivo.html`).

## Cosa resta aperto

- La revisione usa `max(xmin)` (nessun indice): 63 ms su 10.000 pratiche. Se i volumi dell'import
  la faranno salire oltre ~200 ms, indicizzare `modificato_il` sulle tabelle con `@updatedAt` e
  ridurre le tabelle coperte da `xmin`.
- Le prove browser vanno eseguite **una per giro su database rifatto** (`prepara.sh` prima di ogni
  `giro.sh`), non in sequenza sullo stesso db: `app_liquidazioni` chiude il trimestre e sporca lo
  stato del seed per le prove successive (r1 lo faceva già così).
- Niente commit/push (come da pacchetto).
