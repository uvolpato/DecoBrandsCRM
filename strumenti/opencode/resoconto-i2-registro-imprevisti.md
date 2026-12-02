# Resoconto i2 — Registro imprevisti: implementazione (D-254)

Pacchetto `i2-registro-imprevisti.md`, eseguito in proprio (DeepSeek V4 pro). Implementazione
completa secondo le scelte di Ugo del 02/12 (che prevalgono sul piano i1 dove differiscono).

## 1. Migrazione

- `20261202120000_imprevisti`: tabella `imprevisti` (append-only) con FK `registro_id → registro`
  ON DELETE SET NULL (`@unique`, nullable per la rete), `utente_id → utenti` ON DELETE RESTRICT, e
  gli indici del piano (`utente_id, entita, entita_id, ts`; `categoria, ts`; `ts`).
- `20261202121000_imprevisti_chiave`: la chiave `imprevisti` entra nel CHECK `impostazioni_chiave_check`
  (aggiunto in `20261101120000_schema_completo`). Applicata su `decobrands_test_m1`.

## 2. Rotte agganciate (id evento nella risposta o nell'intestazione `X-Registro-Id`)

Il pannello si apre dopo la risposta riuscita, con l'id dell'evento. Le rotte 200 lo mettono nel
corpo (`registro_id`), le rotte 204 nell'intestazione `X-Registro-Id` (per non cambiare lo status,
che le prove esistenti verificano).

| Azione | Rotta | Codice evento | Dove torna l'id |
|---|---|---|---|
| Abbinamento a mano | `POST /api/documenti/:id/abbina` | `documento.match` | corpo |
| Spostamento | `POST /api/pratiche/:id/documenti/:did/sposta` | `documento.move` | corpo |
| Rilettura | `POST /api/documenti/:id/rileggi` | `documento.update` | `X-Registro-Id` (204) |
| Scarto | `POST /api/documenti/:id/scarta` | `documento.update` | `X-Registro-Id` (204) |
| Correggi i dati letti | `PUT /api/documenti/:id` | `documento.update` | corpo |
| Verifica bollettino | `PUT /api/bollettini/:id/stato` | `calcolo.verify` | corpo |
| Decisione riga/documento | `PUT /api/bollettini/:id/righe/:rid/decisione`, `…/documenti/:did/decisione` | `crud.update` | corpo |
| Abbinamento riga | `PUT /api/bollettini/:id/righe/:rid/documento` | `crud.update` | corpo |
| Percentuali (nuove/correzione) | `POST/PUT /api/mandanti/:id/percentuali…` | `crud.create/update` | corpo |
| Percentuali (elimina) | `DELETE /api/mandanti/:id/percentuali/:valido_dal` | `crud.delete` | `X-Registro-Id` (204) |
| Eccezioni (crea/cambia/termina/modifica) | `POST/PUT /api/eccezioni…` | `crud.*` | corpo |
| Eccezioni (elimina) | `DELETE /api/eccezioni/:id` | `crud.delete` | `X-Registro-Id` (204) |
| Agenzie (crea/modifica) | `POST/PUT /api/clienti/:id/agenzie…` | `crud.create/update` | corpo |

**Non** agganciate (hanno già il `motivo` obbligatorio): correzione quota
(`/api/documenti-fiscali/:id/correzione`), annulla/elimina pratica, deroga del raggruppamento.

## 3. API

- `src/imprevisti.ts`:
  - `POST /api/imprevisti` (`collegato`): dal browser solo `registro_id`, `categoria`, `nota`,
    `saltato`; autore, oggetto e timestamp dal server (V12). Verifica che l'evento sia dell'utente
    della sessione e coperto dalla funzione (whitelist dei codici di correzione). Raggruppamento
    lato server: il capo aperto (stessa persona, stesso oggetto, `ultimo_ts` entro 10 minuti) lega il
    nuovo intervento (`sequenza_id`) e aggiorna `ultimo_ts`. Evento `imprevisto.registrato`/`saltato`
    nella stessa transazione.
  - `POST /api/imprevisti/segnala` (`collegato`): evento `imprevisto.segnalato` + riga, una transazione.
  - `GET /api/imprevisti` e `GET /api/imprevisti/export` (`sistema.registro`): elenco con filtri
    (periodo, categoria multipla, utente multiplo), conteggi per categoria e per settimana, CSV come
    il registro (colonne fisse, `;`, UTF-8 BOM).
  - `pulisciImprevisti(db, mesi)` + `imprevistiMesi(db)`; la pulizia notturna (`PuliziaRegistro`) li
    chiama **prima** di `pulisciRegistro`.
- **404/403**: `statoImprevisti(db, ruolo)` in `src/impostazioni.ts` legge `FEATURE_REGISTRO_IMPREVISTI`
  (`off` vince; `on` forza; non impostata → `impostazioni.imprevisti.attivo`) e i ruoli abilitati
  (`utente`, `amministratore`; il superutente sempre). `off` → 404, `ruolo` non abilitato → 403.

## 4. Interruttore

- Sezione `imprevisti` nelle Impostazioni (solo amministratori, evento `crud.update` come ogni
  modifica): campo `attivo` (nuovo tipo `interruttore`) e `ruoli` (nuovo tipo `ruoli`, caselle
  Utenti/Amministratori). Predefinito spento, `ruoli = ['utente', 'amministratore']`.
- `registro_imprevisti` in `GET /api/accesso/io`: il frontend sa se la raccolta è attiva per l'utente
  senza una chiamata in più; spenta = nessun pannello, nessun pulsante, nessuna query.

## 5. Componenti e pagine

- `componenti/PannelloImprevisto.tsx`: il pannello «Perché questa modifica?» / «Segnala un
  imprevisto» — otto categorie a un clic, nota libera di una riga, «Non ora», la nota sulla privacy.
- `componenti/Imprevisti.tsx`: `ImprevistiProvider` sopra il guscio (`(app)/layout.tsx`), così il
  pannello compare anche quando la correzione porta su un'altra pagina; `useImprevisti().chiedi` /
  `.segnala`. «Chiedi una volta sola» ogni 10 minuti per oggetto (`lib/imprevisti.ts`), il
  raggruppamento vero lo fa il server.
- Pulsante «Segnala imprevisto» in Documento, Pratica, Bollettino, Oggi (computer e tablet; sotto i
  744 px l'app si ferma, D-44).
- Scheda «Imprevisti» dentro la pagina Registro (`VistaImprevisti.tsx`), stesso permesso
  `sistema.registro`: filtri standard (periodo, categoria multipla, utente multiplo), riepilogo,
  conteggi per categoria e per settimana, Esporta CSV. Tabella che riempie lo spazio con intestazione
  fissa (come la scheda Eventi e anomalie): colonne **Data e ora · Utente · Categoria (o «Saltato») ·
  Oggetto (link alla pagina vera) · Nota · Durata della sequenza**; i conteggi sono compatti su due
  righe basse, con **il numero accanto a ogni voce** («Dato letto male 1»), e la settimana scritta
  «dal gg/mm/aaaa» (non ISO). L'**Oggetto** dei documenti è il **numero** (o il nome del file), non il
  fallback «documento N»: il server lo ricava da `documenti_in_arrivo`/`documenti_campi`. Difetti di
  prima stesura corretti: tabella ad altezza zero, conteggi come testo attaccato (classe CSS diversa da
  quella del componente), numeri non visibili, colonna Durata fuori schermo, «documento N» al posto
  del numero, e **etichette dei conteggi invisibili** — la classe `.voce` esisteva già in `stile.css`
  (voce del menu laterale, testo bianco `rgba(255,255,255,.78)`): doppione di classe, come da CLAUDE.md.
  Rinominata in **`conteggio-voce`** (componente e CSS), con un'asserzione Playwright che il colore
  calcolato non sia bianco (`rgb(33, 37, 41)`).
- `lib/api.ts`: `Risposta.registro_id` letto dall'intestazione `X-Registro-Id` (rotte 204).
- **Agenzia, percentuali ed eccezioni** (D-254, scelte di Ugo) richiamano il pannello nel frontend:
  `FormAgenzia.tsx` (crea/modifica agenzia), `FormPercentuali.tsx` (percentuali) e
  `VistaSubagenti.tsx` (eccezioni: salva, cambia %, termina, elimina). Difetto trovato in collaudo e
  corretto: il backend restituiva `registro_id` ma il frontend non apriva il pannello per queste rotte.

## 6. Prove

- **Jest** `test/imprevisti.spec.ts` (13 test, verdi): motivo, salto, raggruppamento 10 min,
  segnalazione manuale, ruoli (403 + superutente), `off` (404 ovunque), non impostata → impostazione,
  CSV e conteggi, evento di un altro utente (403), evento non-correzione (400), intervento salvato
  anche se il motivo fallisce (scarto 204 + `X-Registro-Id`, poi motivo con id errato → 404 ma il
  documento resta scartato).
- `test/ambiente.ts`: `FEATURE_REGISTRO_IMPREVISTI ??= 'off'` — nei test è spenta per default.
- `test/impostazioni.spec.ts`: aggiornato a **sette** sezioni.
- `test/permessi.spec.ts`: `imprevisti` e `imprevisti/segnala` nell'elenco chiuso delle rotte che
  scrivono con `collegato` (BFLA).
- `test/sistema.spec.ts`: `svuotaRegistro` tronca anche `imprevisti` (FK verso `registro`).
- **Jest rigirata a gruppi** (mai tutta insieme, `decobrands_test_m1`): 4 gruppi, **0 fallite**
  (g1 25 suite/370 test, g2 21/271, g3 17/288, g4 20/219; in tutto 80 suite coperte, 0 KO). Le suite
  esistenti restano verdi senza modifiche, funzione spenta.
- **Browser** (`prepara.sh` prima di ogni prova → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_i2`):
  `app_imprevisti` **28 OK / 0 KO** con le TRE correzioni vere dal browser — *Correggi i dati letti*
  di un documento (pannello «Perché questa modifica?», categoria, schermate 1440 e 768), *scarto* di
  un documento (rotta 204, `X-Registro-Id`, «Non ora»), *modifica di un'agenzia* (pannello, categoria);
  la riga compare nella scheda Imprevisti con categoria/saltato giusti; l'Oggetto dei documenti mostra
  il numero (PROVA-R1, PROVA2-R1), non «documento N»; una seconda correzione sullo stesso documento
  entro 10 minuti NON ripropone il pannello; con la raccolta spenta la stessa correzione non mostra il
  pannello. Nella scheda Imprevisti si controlla anche: sei intestazioni, righe visibili (altezza > 0),
  tabella che riempie lo spazio, tutte le colonne in vista (Durata compresa, niente scorrimento
  orizzontale), conteggi con il numero accanto a ogni voce, **testo dei conteggi non bianco**
  (`rgb(33, 37, 41)`) e settimana «dal gg/mm/aaaa». Poi `app_documenti` 191 OK, `app_clienti` 60 OK e
  `app_registro` 28 OK — tutte **0 KO**.
- `strumenti/prove/documenti_prova.js`: aggiunto il comando `crea2` (secondo documento, «Prova2_…»),
  così la prova ha due documenti vivi per Correggi e scarto senza ricrearli (evita il fallback
  «documento N»). `crea` e `crea-senza` restano identici per `app_documenti.py`.

## 7. Review

Caricate davvero le skill (owasp-security, postgresql-code-review, supabase-postgres-best-practices,
nestjs-best-practices, code-review, ponytail-review, caveman) e applicati i rilievi veri: V12 (mai
dati dal browser), V13 (una transazione), nessuna query in più quando è spenta, 404/403, la pulizia
degli imprevisti prima del registro.

## 8. Ore

36 h **da approvare** (studio e piano 4 h, migrazione e modello 4 h, API e aggancio rotte 10 h,
interruttore 4 h, frontend 10 h, prove 8 h, documentazione 4 h). La stima del piano i1 era 40 h.

## 9. Cosa fare in produzione

1. `npx prisma migrate deploy` (le due migrazioni sono additive).
2. La raccolta parte **spenta** (predefinito): si accende da *Impostazioni → Registro imprevisti*
   quando Ugo decide di cominciare a raccogliere i motivi.
3. Volendo forzare: `FEATURE_REGISTRO_IMPREVISTI=on` (o `off` per spegnerla su tutto) nel `.env` del
   backend. Spento = nessuna scrittura né query.
