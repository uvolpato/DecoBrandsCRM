# Resoconto — pacchetto `p3-backend-linee` — la linea nei calcoli e nelle API (D-226)

Modello: DeepSeek V4 pro. Skill caricate davvero: `owasp-security`, `code-review`, `ponytail-review`,
`nestjs-best-practices`, `caveman`.

Riepilogo (≤10 righe): la linea attraversa tutto il backend. `caricaDati(db, oggi, linea)` e
`ultimaChiusura(db, fid, linea)` filtrano per linea (default `rappresentanza`), e ogni SQL delle viste
di periodo (Oggi, Pratiche, Bollettini, Bollettino, Liquidazioni, Analisi, esportazioni, solleciti del
calcolo) filtra per linea. Tutte le viste di periodo accettano `?linea=rappresentanza|distribuzione`
(IsIn, valore sbagliato = 400); le scritture ricevono la linea e la ricontrollano sulla riga del db
(mai dal browser). Percentuali, eccezioni e agenzie (interscambio) si creano/modificano per linea. Le
API anagrafiche sono già complete per P4 (fornitori espongono ora `piva_paese`/`piva_numero`). Il
motore separa già le linee solo per il filtro di caricamento: nessuna regola nuova. **68 suite, 1002
ok + 1 skip, 0 KO; `tsc --noEmit` 0 in backend e frontend.**

---

## 1. File toccati

`app/backend/src/`: `motore/dati.ts`, `oggi.ts`, `analisi.ts`, `pratiche.ts`, `bollettini.ts`,
`bollettino.ts`, `liquidazioni.ts`, `esporta-liquidazione.ts`, `incassi.ts`, `fornitori.ts`,
`clienti.ts`, `sconto-medio-ricalcola.ts`, `valori-congelati-ricalcola.ts`.
`app/backend/test/`: `motore.spec.ts` (un `linea` sul bollettino costruito a mano), `linee-p3.spec.ts`
(nuovo). Schema e migrazioni **non toccati** (la colonna `linea` esiste già da P1c).

## 2. Punti del codice con la linea (un solo punto di verità)

- `motore/dati.ts`: `LINEE`, `Linea`, `LINEA_RAPPRESENTANZA` (un posto solo). `caricaDati` filtra
  `agenti` (per `agenzie.some.linea`), `scaglioni`, `eccezioni`, `interscambio`, `testate`,
  `bollettini`, `liquidazioni`. `ultimaChiusura` filtra `bollettini_testata.linea` e
  `liquidazioni.linea`. `bollettinoDaDb` espone `linea` (per il ricontrollo della verifica).
- `oggi.ts`: `mesiBollettini` filtra `b.linea` e `t.linea`; `conteggiBarra`/`calcolaOggi` passano la
  linea a `mesiBollettini` e a `liquidazione`.
- `pratiche.ts` elenco: `filtri` parte da `t.linea = ${linea}` e il join su `interscambio` aggiunge
  `a.linea = t.linea`.
- `bollettini.ts` matrice: `b.linea`/`t.linea` nella query e nella prima cella.
- `liquidazioni.ts`: `liquidazione`/`chiuseDellAnno`/`anniDisponibili`/`reportSubagenti` per linea;
  la chiusura crea la liquidazione con la linea del corpo.
- `fornitori.ts`: `percentualiFornitore`, `versioniVicine`, `controllaSoglie`, `controllaOrfane`,
  `controllaSconto`, `pctAgenteAllaData`, `controllaQuotaSubagente`, `dopoChiusura`, `righeScaglioni`,
  `mappaEccezioni`/`mappaEccezione` filtrano/scrivono per linea.
- `clienti.ts`: `creaAgenzia` scrive `linea`; `modificaAgenzia`/`eliminaAgenzia` usano `prima.linea`
  e ricontrollano il corpo.

## 3. API nuove o cambiate (per P4)

Viste di periodo, `?linea=rappresentanza|distribuzione` (facoltativa, predefinito rappresentanza;
valore fuori dai due = 400):

| Rotte |
|---|
| `GET /api/oggi`, `GET /api/oggi/conteggi` |
| `GET /api/analisi`, `GET /api/analisi/esporta` |
| `GET /api/pratiche` |
| `GET /api/bollettini` |
| `GET /api/liquidazioni`, `GET /api/liquidazioni/anni` |
| `GET /api/liquidazione/report`, `GET /api/liquidazione/export` |
| `GET /api/pagamenti/solleciti` |
| `GET /api/fornitori`, `GET /api/fornitori/:id`, `GET /api/fornitori/:id/percentuali`, `GET /api/fornitori/sconti-in-vigore` |
| `GET /api/eccezioni` |

Scritture, `linea` nel corpo (facoltativa, ricontrollata sulla riga del db dove esiste):

| Rotta | Campo linea | Ricontrollo |
|---|---|---|
| `POST /api/liquidazioni/:anno/:trimestre/chiudi` | `linea` | la liquidazione nasce con quella linea |
| `PUT /api/bollettini/:id/stato` | `linea` | `!= bollettino.linea` → 400 |
| `POST /api/bollettini` | `linea` | crea con quella linea |
| `POST /api/fornitori/:id/percentuali` · `PUT /api/fornitori/:id/percentuali/:valido_dal` · `DELETE …/percentuali/:valido_dal?linea=` | `linea` | identifica la versione per linea |
| `POST /api/eccezioni` · `POST /api/eccezioni/:id/cambia` · `POST /api/eccezioni/:id/termina` · `PUT /api/eccezioni/:id` | `linea` | `!= eccezione.linea` → 400 |
| `POST /api/clienti/:id/agenzie` · `PUT /api/clienti/:id/agenzie/:aid` | `linea` | `!= agenzia.linea` → 400 (modifica) |

Risposte con campo `linea` in più: `mappaScaglione`, `mappaAgenzia` (per P4). `mappaFornitore` ora
espone `piva_paese`/`piva_numero`.

## 4. Creazione della pratica (punto da cambiare)

`nuovaPratica` in `app/backend/src/documenti.ts` (~riga 1998) crea `ordini_fornitore_testata` **senza**
`linea` → vale il `DEFAULT 'rappresentanza'`. Quando arriva la regola vera della Distribuzione (ciclo
Decobrands), la linea va derivata lì dal contesto del documento (aggiungere il campo `linea` al `data`
della `create`). È l'unico punto di nascita di una pratica.

## 5. Agenti per linea (punto 4 del compito)

Il motore separa già le linee per solo effetto del filtro di caricamento: in Rappresentanza il
subagente pagato è quello dell'`interscambio` della linea (con `030` = «nessun subagente»,
`CODICE_DIREZIONE`); in Distribuzione le percentuali lette sono quelle `distribuzione` dello stesso
fornitore. `scaglioni`/`eccezioni`/`interscambio`/`pratiche`/`bollettini` filtrati per linea bastano:
**nessuna regola nuova nel motore**, come previsto.

## 6. Prove (0 KO)

- `npx tsc --noEmit`: **0** in backend e frontend.
- Giro jest a gruppi su `decobrands_test_p3`:

| Gruppo | Suite | Esito |
|---|---|---|
| linee, linee-p3, liquidazioni, bollettini, bollettino, bollettino-quota(-db), vincoli | 8 | 108 ok |
| analisi, oggi, pratiche, fornitori, clienti, soggetti, subagenti, percentuali, incassi, motore(-volumi), sconto-medio, valori-congelati(-db), scaglioni-esatti(-db) | 16 | 254 ok |
| accesso, agenzia-senza-subagente, anagrafica-integra, avvio, direzione-030, integra, importa-integra, storico, numero-ordine-fornitore, ordine-aggiornato, primo-documento-conferma, pratica-elimina-annulla, permessi, posta-modello, profilo | 15 | 187 ok |
| carica-limite, casella, coda, correzione, documenti(-lentezza/-lettura/-pratica/-sostituiti), eventi, impostazioni, lettore, lettura, rilettura-mirata, scartati | 15 | 232 ok (1 skip) |
| righe-nota-credito, raggruppamento-scaglioni(-db), registro(-api), riconoscimento-furbo, riconosciuto-coerente, sistema(-dati), superutente, utenti, versione, seed | 13 | 139 ok |
| proposta | 1 | 82 ok |

**Totale: 68 suite, 1002 ok, 1 skip, 0 KO.** `linee-p3.spec.ts` (nuovo): stesso fornitore/cliente in
due linee → `caricaDati` restituisce pratiche e scaglioni separati e giusti; `ultimaChiusura` per
linea (bollettino chiuso in Rappresentanza non chiude la Distribuzione); una liquidazione chiusa in una
linea non compare nell'altra; `?linea=sbagliata` → 400 su tutte le viste di periodo.

## 7. Rilievi delle skill

- **owasp-security** — nessun rilievo vero: `linea` arriva da `@IsIn(LINEE)` (allowlist) al confine e
  finisce in SQL solo via template `Prisma.sql` (parametrizzato) o in `where` Prisma; il CHECK del db è
  un secondo strato. Il ricontrollo della linea sulla riga caricata dal database è il controllo chiave
  (mai fidarsi del browser, V12). Nessuna nuova superficie HTTP non protetta da `Richiede`.
- **code-review** — coerente: la linea ha un solo punto di verità (`motore/dati.ts`), il default è
  sempre `rappresentanza` dove la linea non arriva, i ricontrolli delle scritture leggono la linea dal
  db. Unico punto (non bloccante): `fornitori.modifica` per `tipo_provvigione` chiama
  `ultimaChiusura(tx, id)` senza linea (default rappresentanza): `tipo_provvigione` è per fornitore,
  non per linea, ma una chiusura solo in Distribuzione non bloccherebbe il cambio — da decidere in P4.
- **ponytail-review** — lean: il diff è quasi tutto *threading* di un valore in codice esistente,
  nessuna astrazione nuova (`LINEE`/`Linea`/`LINEA_RAPPRESENTANZA` è il punto unico richiesto).
  `net: -0 righe` da tagliare.
- **nestjs-best-practices** — `security-validate-all-input` soddisfatto (DTO class-validator sui
  `?linea` e sui corpi), guard già presenti (`Richiede`); nessun nuovo anti-pattern.

## 8. Punti critici per Ugo

1. **`GET /api/solleciti/*` restano su Rappresentanza**: i solleciti (conferme, bollettini) usano
   `caricaDati` senza linea (default rappresentanza). Il selettore linea di P4 li dovrà coprire: la
   Oggi/Bollettini lineate mostrano il sollecito giusto, ma le rotte `solleciti` non hanno ancora
   `?linea`. Segnalato, non toccato (fuori dalle viste elencate dal pacchetto).
2. **`tipo_provvigione` e la chiusura dell'altra linea** (vedi §7 code-review): il controllo «non si
   cambia dopo la prima chiusura» guarda solo Rappresentanza.
3. **Il nome dell'indice troncato** (già segnalato in P1c) resta valido per chi scrive SQL/test sui
   vincoli: `provvigioni_scaglioni_fornitore_id_linea_sconto_min_valido__key`.

## 9. Da documentare (spec §4/§19, guida, piano)

- Spec §4.2/§19 D-226: la linea attraversa i calcoli (`caricaDati`, `ultimaChiusura`, SQL delle viste
  di periodo) e le API (`?linea` sulle viste, linea nel corpo con ricontrollo sulle scritture).
- Spec §19: nessuna decisione nuova; D-226 implementata come descritta in
  `specifica-anagrafica-integra.md` §1.1.
- Piano: pacchetto P3 da chiudere (le ore restano **da approvare**); restano aperti i punti critici
  §8 (solleciti per linea, `tipo_provvigione`).
- Guida/pagine: nessuna nuova; il selettore linea e le pagine anagrafiche arrivano in P4.
