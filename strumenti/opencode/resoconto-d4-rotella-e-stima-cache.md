# Resoconto d4 — perché il guscio torna alla rotella (ricarica) + stima della cache del motore

**Esecutore: DeepSeek V4 Pro** · 02/12/2026 · pacchetto `strumenti/opencode/d4-rotella-e-stima-cache.md`.
Nessuna sessione lanciata, nessuna skill `fase` (non sono l'orchestratore). Skill caricate davvero:
`nextjs-app-router-patterns`, `vercel-react-best-practices`, `playwright-best-practices`, `performance`,
`code-review`, `ponytail-review`, `caveman`.

## 1. Perché il guscio torna alla rotella (causa della «ricarica»)

**La rotella del guscio (`.avvio-gira`, niente logo né testo) si vede solo quando `io === null`**
(`app/frontend/app/(app)/layout.tsx:111-117`). `io` si azzera **solo** al montaggio del guscio: dopo che è
stato caricato non viene **mai** riportato a vuoto (`setIo` è passato via `AggiornaUtenteCtx` e accetta solo un
`Io`, `componenti/Utente.tsx:9-10`). Quindi la rotella = **montaggio fresco** = **caricamento completo della
pagina**, non una pagina lenta.

Ho cercato tutti i percorsi che ricaricano o rimontano il guscio:

| Percorso | Cosa fa | Quando | Rotella? |
|---|---|---|---|
| `api.ts:42` `allAccesso()` → `window.location.assign('/accesso')` | navigazione dura all'accesso | solo **401** (sessione scaduta/disattivata/sostituita, `accesso.ts:188-216`) | no: la scena d'accesso ha logo — **lasciato com'è** |
| `Barra.tsx:161` `window.location.reload()` | ricarica la pagina | solo `statoDeploy() === 'manutenzione'` (D-217, deploy) | no: Caddy serve la pagina di attesa **con logo** — **lasciato com'è** |
| `FormAgenzia.tsx:148` `window.location.assign('/mandanti/…')` | link «Scaglioni in vigore» (inserimento agenzia) | al clic, con backend lento | **sì** → **corretto** (`router.push`) |
| `VistaOggi.tsx:118` `location.reload()` | pulsante Riprova (Oggi non caricato) | manuale | sì → **corretto** (rifà la richiesta) |

**Nessun percorso ricarica o svuota il guscio per una risposta lenta o un errore temporaneo.** Il proxy di Next
ha `proxyTimeout: 180_000` (`next.config.ts:9`) e il browser non mette timeout ai `fetch`: un backend lento
allunga la risposta, non la interrompe. Un 502/500/errore di rete su `/api/accesso/io` non è un 401, quindi
**non** porta all'accesso. I 401 del guard (`accesso.ts`) sono tutti «veri» (sessione distrutta, niente
«rimbalzo» indietro: sul `/accesso` la sessione non c'è più e resta il modulo di accesso).

**Conclusione per Ugo.** La sequenza «ferma 3–4 s → schermata scura con rotella → riparte» vista il 02/12 veniva
dalla finestra **agenzia**: Ugo stava inserendo agenzie e il link «Scaglioni in vigore»
(`FormAgenzia.tsx:148`) faceva `window.location.assign` = **ricarica completa**, che con il backend saturo
(il blocco del ciclo di d3) lascia la rotella per 3–4 s prima del primo `/api/accesso/io`. Corretto a navigazione
del client (`router.push`); il pulsante Riprova di Oggi faceva altrettanto (`location.reload`). La causa dei 3–4 s
di lentezza resta la saturazione di d3, che la cache di §4 cura alla radice.

## 2. Quattro difetti veri trovati e corretti

Anche se la lentezza non ricarica da sola, ho trovato quattro difetti che peggiorano il comportamento con un
backend lento (o ricaricano davvero), e li ho corretti (rimando `// D-252 §19`, da registrare in specifica e piano
a pacchetto approvato):

### 2.1 Un errore temporaneo di `/accesso/io` al cambio pagina svuotava il guscio
`layout.tsx:45-62` richiama `api('accesso/io')` a **ogni** cambio di pagina (`percorso`). Prima del fix, un errore
non-401 (5xx/rete) faceva `setErrore(...)` **anche quando `io` era già caricato**: il guscio intero veniva
sostituito da «Il server non risponde» (riga 95-109) anche se l'utente era già dentro. Corretto: l'errore mostra
la pagina scura solo **al primo caricamento** (`io` ancora vuoto); a sessione aperta un errore temporaneo si
ignora e la pagina resta.

```ts
// layout.tsx — if (r.stato !== 401 && !io) setErrore(r.messaggio);
```

### 2.2 L'aggiornamento dal vivo accodava richieste su un backend già saturo
`useAggiorna` (`lib/aggiorna.ts`, D-248) richiamava il callback a ogni scatto (intervallo 10 s + ritorno in primo
piano) senza sapere se la richiesta precedente era ancora in corso: su un backend lento le richieste si
accodavano, peggiorando la saturazione. Corretto: se il giro precedente è ancora in corso si **salta** (niente
richieste accodate). Il callback può restituire una `Promise` per segnalare la fine; i cinque chiamanti
(Oggi, Pratiche, Documenti, Documento, Pratica) ora restituiscono la loro `api(...)`.

```ts
// aggiorna.ts — const inCorso = useRef(false); if (inCorso.current) return; ... r.finally(() => inCorso.current = false);
```

### 2.3 Il link «Scaglioni in vigore» dell'agenzia ricaricava tutta la pagina
`FormAgenzia.tsx:148` navigava con `window.location.assign('/mandanti/…?scheda=percentuali')` = ricarica completa
= guscio con la rotella mentre il backend è lento. Corretto a navigazione del client (`useRouter().push` di
`next/navigation`), mantenendo la conferma `linkConferma` (D-170) sui dati non salvati. È la ricarica che Ugo ha
visto inserendo le agenzie.

```ts
// FormAgenzia.tsx — onClick={async (e) => { e.preventDefault(); if (await linkConferma()) router.push('/mandanti/' + fornitoreScelto + '?scheda=percentuali'); }}
```

### 2.4 Il pulsante Riprova di Oggi ricaricava tutta la pagina
`VistaOggi.tsx:118` faceva `location.reload()`. Corretto: Riprova ora **rifà la richiesta** (`setErrore('')` +
`setTentativo(t => t + 1)`, con `tentativo` fra le dipendenze dell'effetto), niente ricarica.

```ts
// VistaOggi.tsx — const [tentativo, setTentativo] = useState(0); … }, [linea, tentativo]); … onClick={() => { setErrore(''); setTentativo((t) => t + 1); }}
```

**Lasciati com'è, su richiesta:** `api.ts` (il 401 → accesso) e `Barra.tsx` (la ricarica di manutenzione D-217).

## 3. Prove (0 KO)

- `tsc` frontend: `npx tsc --noEmit` **pulito** (exit 0).
- **Jest backend**: nessuna modifica al backend, nessuna spec toccata (i quattro difetti sono solo frontend).
- **Browser** (`giro.sh decobrands_test_e2e_d4 …`, frontend 8071, backend fresco 8012 per prova):

| Prova | Esito |
|---|---|
| `app_guscio_lento` (nuova, `strumenti/prove/app_guscio_lento.py`) | **7 OK, 0 KO** |
| `app_clienti` | 60 OK, 0 KO |
| `app_oggi` | 44 OK, 0 KO |

La prova nuova simula il backend **solo** con route Playwright (ritardo o 500, mai nel codice dell'app):
1. `/accesso/io` a 500 al cambio pagina → la pagina Pratiche resta, niente «Il server non risponde», niente rotella;
2. `/accesso/io` lento (2 s) al cambio pagina → la pagina arriva subito, il guscio non si svuota, al ritorno resta pieno;
3. aggiornamento dal vivo con `/api/oggi` lento → 5 scatti rapidi = **1 sola richiesta** (le altre saltate);
4. clic sul link «Scaglioni in vigore» dalla finestra agenzia → navigazione nel client, nessuna ricarica completa
   (`window.__marcatore` resta definito).

## 4. Compito 2 — stima: «ricalcolare solo quando qualcosa cambia» (NON implementato)

### Misura del guadagno (`test/carico-d3.ts`, 10.044 pratiche, `decobrands_test_m1`)

| Misura | Tempo |
|---|---|
| `caricaDati` (lettura DB + `componi` + indici) | **1821 ms** |
| `GET /api/oggi` (`calcolaOggi` senza il `caricaDati` del controller) | 1168 ms |
| `liquidazione` con i dati già caricati | 167 ms |
| ritardo max del ciclo (raffica di 6 `calcolaOggi`) | 753 ms |

La cache toglie il **`caricaDati`**: ogni `/api/oggi` passerebbe da ~3 s (1,8 + 1,2) a ~1,2 s, cioè **~1,8 s
risparmiati per richiesta**. Con 6 richieste/minuto per scheda (polling 10 s) sono ~11 s di CPU/DB risparmiati al
minuto per scheda: è la parte che satura il ciclo (d3 §2.2). Il calcolo del motore (1,2 s) resta, ma è CPU pura e
non rilegge il database.

### Progetto (breve)

- **Cache in memoria, per `linea` × `oggi`, nel processo del backend** (un solo processo). Nuovo
  `app/backend/src/cache-dati.ts`: una `Map` chiave `linea|oggi` → `{ dati, revisione }`. Su richiesta si legge
  `SELECT max(id) FROM registro` (indice primario, ~1 ms): se la `revisione` coincide si restituisce la cache,
  altrimenti si ricalcola `caricaDati` e si salva con la nuova revisione.
- **Invalidazione dal registro, non da ogni servizio.** Ogni scrittura passa da `logEvent` (`registro.ts`, dentro
  la stessa transazione, V13): il `max(id)` cresce a ogni commit. Intercettare le scritture **nel registro** evita
  di toccare servizi, `$extends` o transazioni. Integra e la sincronizzazione del ponte scrivono anch'esse eventi
  (`integra.…`, `crud.*`, D-230), quindi invalidano.
- **File toccati**: `src/cache-dati.ts` (nuovo); i quattro lettori pieni `oggi.ts`, `liquidazioni.ts`,
  `bollettini.ts`, `analisi.ts` (usano la cache al posto di `caricaDati` nudo); `caricaDati` resta com'è (i
  dettagli pratica/bollettino e i test lo usano già).
- **Rischi**: dato vecchio di una richiesta se una scrittura committa fra il `max(id)` e il riuso della cache
  (finestra identica all'SSE, 4 s, accettabile); `oggi` cambia a mezzanotte (la chiave cambia → ricalcolo);
  memoria (i `Dati` pieni stanno in RAM: con 10 k pratiche sono MB, non GB); **V12/V13 restano** (il server
  ricalcola, il browser non manda valori). Con più processi il canale va condiviso (LISTEN/NOTIFY), come già
  annotato in `eventi.ts:153`.
- **Prove**: Jest sulla cache (invalida su evento, chiave per linea, confine di mezzanotte, due richieste
  concorrenti non ricalcolano due volte); `carico-d3.ts` per il prima/dopo; browser `app_oggi`/`app_documenti` che
  l'aggiornamento dal vivo vede i dati nuovi dopo una scrittura.

### Ore (sviluppo + prove + documentazione)

| Voce | Ore |
|---|---|
| Cache + revisione dal registro + cambio dei quattro lettori | 5–8 |
| Prove (Jest + `carico-d3` + browser) | 4–6 |
| Documentazione (spec §19, §16.4, guida, piano) | 2 |
| **Totale** | **11–16** |

### Alternativa più piccola

- **Cache con scadenza (TTL) di 3–5 s, condivisa fra utenti**: `caricaDati` salvato per N secondi, nessuna
  invalidazione. 2–4 ore, nessun rischio di dato vecchio oltre il TTL, ma Oggi non è più «dal vivo» all'istante
  (i contatori D-23 arrivano con 3–5 s di ritardo). È il primo passo da fare se le 11–16 ore sono troppe.
- **`caricaDati` parziale per Oggi**: caricare solo ciò che Oggi legge (pratiche/bollettini del periodo in corso,
  non tutti i bollettini e le liquidazioni). 4–8 ore, tocca il motore (più superfici), guadagno minore del solo
  Oggi.

## Cosa resta aperto

- Registrare **D-252** in specifica §19 e nel piano §12 (con le ore della cache da approvare): questo pacchetto
  non poteva toccarli (non sono nei file ammessi).
- La causa della ricarica è confermata (il link «Scaglioni in vigore» della finestra agenzia, corretto in §2.3).
  Resta la causa dei 3–4 s di lentezza: la saturazione del ciclo (d3), che la cache di §4 cura alla radice.
