# Resoconto pacchetto m1c — pagina «Mandanti» e pagine della Rappresentanza (D-243), frontend

Modello: `deepseek/deepseek-v4-pro`. Stato: **frontend fatto (compila e builda); prove nel browser aggiornate e `py_compile` pulito** (le lancia Claude Code).

## 1. Cosa è stato fatto

- **Pagina «Mandanti»** al posto di «Fornitori»: cartella `app/frontend/app/(app)/fornitori/` → `mandanti/`
  (`VistaMandanti.tsx`, `layout.tsx`, `page.tsx`, `[id]/page.tsx`). Voce di menu «Mandanti» in `Barra.tsx`,
  rotta guida in `Pagina.tsx` (`GUIDA_ROTTE` e `ARTICOLO`). Il vecchio indirizzo `/fornitori` rimanda a
  `/mandanti` con `redirects()` in `next.config.ts` (anche `/fornitori/:id` → `/mandanti/:id`).
- **Elenco e scheda**: DataTable standard, filtro con segmento **Attivi/Non attivi** (sul flag `attivo`,
  non più `abilitato_rappresentanza`/`abilitato_distribuzione`). Scheda con impostazioni, Percentuali,
  Clienti seguiti, Storico. **«Aggiungi mandante»** (FormModal con ricerca sul `cliente` → `POST /mandanti`)
  e **«Togli mandante»** (ConfermaGrave → `DELETE /mandanti/:id`), entrambi solo per `dati.condizioni`.
- **`lib/entita.ts`**: entità `fornitore` → `mandante` (ricerca su `/mandanti?solo_abilitati=1&linea=`),
  tolto `integra: 'fornitore'` (il mandante è un cliente, non si importa come fornitore). Nel `cliente` e in
  `documentoFornitore` il contesto/parametro `fornitore_id` → `mandante_id` (il backend usa `mandante_id`).
- **Rinomina campi API**: `fornitore_id` → `mandante_id` in tutte le viste (il backend risponde `mandante_id`);
  endpoint `/fornitori` → `/mandanti`, `/fornitori/sconti-in-vigore` → `/mandanti/sconti-in-vigore`,
  link `/fornitori/` → `/mandanti/`. Restano (backend invariato): `fornitore` (nome), `codice_cliente_fornitore`,
  `numero_ordine_fornitore`, `piva_fornitore`, `fornitore_da_integra`, `candidati_fornitore`,
  `manca_rappresentanza`, `fornitore_non_abilitato` (con `mandante_id` dentro), `raggruppamento_da: 'fornitore'`,
  `da_fornitore`, `fornitori_ids`, `fornitori` (chiave filtro/risposta backend).
- **`documenti/:id/scegli`** e **`documenti/:id/piva`**: `ruolo: 'fornitore'` → `'mandante'` (il backend
  `ScegliSoggetto`/`SalvaPiva` validano `['mandante', 'cliente']`).
- **Testi**: «Fornitore» → «Mandante», «Fornitori» → «Mandanti» nelle viste (Oggi, Documenti, Documento,
  Pratiche, Pratica, Bollettini, Bollettino, Liquidazioni, Analisi, Clienti, Subagenti, Scartati, Componenti)
  e in `lib/guida.ts` (inclusa la voce «Mandanti» con Aggiungi/Togli e il flag Attivo).

## 2. Esito tsc e build

- `tsc --noEmit` sul frontend: **pulito** (0 errori; i primi errori erano i tipi generati `.next` obsoleti,
  rigenerati dal build).
- `next build`: **riuscito** (23 pagine, rotte `/mandanti` e `/mandanti/[id]`).

## 3. Prove nel browser

- `app_fornitori.py` → **`app_mandanti.py`**: URL, titolo, segmento Attivi/Non attivi, «Aggiungi mandante»
  e «Togli mandante» al posto di «Cerca in Integra» (apertura e chiusura, senza il giro del ponte).
- Aggiornati selettori/testi delle altre `app_*.py` toccate: `app_bollettino`, `app_pratica`, `app_clienti`,
  `app_subagenti`, `app_flusso`, `app_caricamento`, `app_guscio`, `app_pratiche`, `app_analisi`,
  `app_f7_collaudo`, `app_componenti`, `app_guida`, `app_documenti` (URL `/mandanti`, menu «Mandanti»,
  endpoint `/api/mandanti`, campo `mandante_id`, testi «Mandante»/«Mandante letto»/«Mandante da scegliere»,
  CSV «Mandante»).
- `python -m py_compile` su tutti i file toccati: **pulito**.

## 4. API mancanti o non allineate (backend, NON toccato)

- **`interscambio/storico`** usa ancora il parametro `fornitore_id` (storico legacy, `storico.ts`): il
  frontend `FormAgenzia` continua a mandare `fornitore_id` lì (non rinominato, è il contratto del backend).
- **`integra/cerca`/`importa` col tipo `fornitore`**: il riconoscimento del mandante dal documento cerca
  ancora la vista `fornitori` di Integra (`documenti.ts` `contestoDocumento`). Per i mandanti «solo clienti»
  (Gries, Arte, Packara) la proposta `fornitore_da_integra` non scatta. Il frontend manda ancora
  `tipo: 'fornitore'` a `integra/importa` (il backend con `documento_id` collega comunque al mandante via
  `collegaDocumento`). **Da decidere se il backend deve cercare la vista `clienti`** (fuori scope m1c).

## 5. Dubbi e punti aperti

- **Soggetti**: la pagina «Soggetti» ha ancora il ruolo `fornitore` (Integra) e il segmento «Fornitori»,
  che ora è la Distribuzione (D-244, fuori scope). Il link del ruolo `fornitore` punta a `/fornitori/:id`
  che con il redirect va a `/mandanti/:id` (id fornitore ≠ id mandante): **è un limite della Distribuzione
  non ancora ricostruita**, da sistemare con D-244. Non ho toccato i testi della Distribuzione.
- **«codici del mandante»** (DoD): il backend `mandanti/:id` non espone una lista separata di codici; il
  codice del mandante per cliente è già nella scheda Clienti seguiti (`codice_cliente_fornitore`) e nel
  dettaglio («Codice soggetto»/«Codice Integra»). Non ho aggiunto una scheda/tab nuova.
- **Seed/prove**: `app_mandanti.py` evita dipendenze dal seed per «Aggiungi/Togli mandante» (apre/chiude
  soltanto); la prova va verificata da Claude Code quando la lancia.

## 6. Da documentare (spec, guida, piano, regole d'interfaccia)

- **Spec §7.4 / §19 D-243**: pagina «Mandanti» al posto di «Fornitori» (voce di menu, redirect
  `/fornitori` → `/mandanti`); segmento Attivi/Non attivi sul flag `attivo`; «Aggiungi mandante» (ricerca
  cliente → `POST /mandanti`) e «Togli mandante» (disattiva o cancella); il riconoscimento del mandante dal
  documento usa `mandante_id`/`mandante` e «Cliente non abilitato come mandante: aggiungilo in Mandanti».
- **Guida** (`lib/guida.ts`): voce «Mandanti» aggiornata (Aggiungi/Togli, Attivo) e testi «Mandante» dove
  era «Fornitore» per la Rappresentanza.
- **Piano §12**: M1c (frontend) fatto; resta la verifica delle prove nel browser da parte di Claude Code.
- **Regole d'interfaccia**: filtri standard con entità `mandante` (ricerca su `/mandanti`), niente più
  «Cerca in Integra» sulla pagina Mandanti (sostituito da «Aggiungi mandante» su ricerca cliente).
