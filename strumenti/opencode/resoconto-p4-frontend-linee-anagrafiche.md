# Resoconto — pacchetto `p4-frontend-linee-anagrafiche` (D-224…D-226)

Modello: DeepSeek Flash. Skill caricate: `code-review`, `ponytail-review`, `vercel-react-best-practices`, `caveman`.

Riepilogo (≤10 righe): un solo componente `SelettoreLinea` (classi `.segmenti` esistenti) in testata di
Oggi, Pratiche, Bollettini, Liquidazioni, Analisi, Fornitori, Clienti, Subagenti; la scelta (`?linea=`,
default `rappresentanza`) si ricorda con `useMemoria` e attraversa tutte le chiamate, esportazioni e
scritture. Aggiunte le sedi del cliente (da `GET /soggetti/:id`) e «Sede di …» con collegamento nei
Soggetti; «Direzione Decobrands» per `030`; percentuali, eccezioni e agenzie per linea (lettura e
scrittura). Bollettino di dettaglio senza selettore: la linea è quella del bollettino e la rotta non la
espone. `npx --prefix app/frontend tsc --noEmit -p app/frontend` → **0 errori**; nessuno script lint.

## 1. File toccati

Nuovo: `app/frontend/componenti/Linea.tsx`.

Modificati: `app/frontend/app/(app)/{oggi/VistaOggi,pratiche/VistaPratiche,bollettini/VistaBollettini,
liquidazioni/VistaLiquidazioni,analisi/VistaAnalisi,fornitori/VistaFornitori,clienti/VistaClienti,
subagenti/VistaSubagenti,soggetti/VistaSoggetti}.tsx`, `app/frontend/componenti/{FormAgenzia,
FormPercentuali}.tsx`, `app/frontend/lib/guida.ts`, `prototipo-alternativo/assets/guida.js`.

Non toccati: `app/backend/**` (in lavoro c'erano modifiche di `paese-piva`, lasciate stare).

## 2. Il selettore della linea

`componenti/Linea.tsx`: `LINEE` (`rappresentanza` | `distribuzione`), `useLinea()` (memoria per pagina,
chiave `linea`, default Rappresentanza) e `SelettoreLinea` (riuso delle classi `.segmenti`/`role=tab`,
come `FilterBar`). Nessun CSS nuovo. Cambiare linea ricarica i dati; dove i numeri sarebbero rimasti
vecchi per un istante (Oggi, Liquidazioni) si evita di mostrarli (stato `lineaDati`/`lineaReport`).

## 3. Pagine cambiate

| Pagina | Cambiamento |
|---|---|
| Oggi | `GET /api/oggi?linea=` (anche aggiornamento SSE); selettore in testata |
| Pratiche | `?linea=` nell'elenco e nei conteggi; selettore in testata |
| Bollettini | `?linea=` nella matrice; il caricamento PDF manda `linea` a `POST /api/bollettini` |
| Bollettino | **nessun selettore**: `GET /api/bollettini/:id` non ha `linea`; le scritture non la richiedono (il server usa quella della riga) |
| Liquidazioni | `?linea=` su liquidazioni, anni, report, export; `linea` su chiudi; link Analisi con `&linea=` |
| Analisi | `?linea=` su analisi ed export; legge `linea` dal link della Liquidazione |
| Fornitori | `?linea=` su elenco, dettaglio, percentuali, sconti-in-vigore, DELETE versione; `linea` su POST/PUT scaglioni; `FormPercentuali` con `linea` |
| Clienti | agenzie filtrate per linea; `FormAgenzia` con `linea` (in modifica quella della riga); nuova scheda **Sedi** (tipo, indirizzo dal soggetto sede, spedizione, abituale) |
| Subagenti | eccezioni per linea (`?linea=` e `linea` nelle scritture); `030` → «Direzione Decobrands» (nome e padre) |
| Soggetti | P.IVA già `IT 01234567890`; un soggetto-sede mostra «sede di <cliente>» con link a `/soggetti?q=<cliente>` (l'API non dà l'id del padrone); la pagina legge `?q=` una volta |

## 4. Schermate da guardare (controllo visivo 1440 e 768 px)

1. `/` — selettore in testata; cambiando linea si ricaricano riquadri, gruppi e trimestre.
2. `/pratiche`, `/bollettini`, `/liquidazioni`, `/analisi` — selettore in testata, numeri e tabelle della linea scelta; in Liquidazioni il link «Analisi completa» apre la stessa linea.
3. `/bollettini/<id>` — solo che si apra normalmente (niente selettore).
4. `/fornitori` — selettore; scheda Percentuali e «Clienti seguiti» cambiano con la linea; aggiunta/modifica scaglione resta sulla linea.
5. `/clienti` — selettore; scheda Agenzie filtrata; nuova scheda **Sedi**; nota «Dati da Integra».
6. `/subagenti` — selettore; eccezioni per linea; riga `030` = «Direzione Decobrands».
7. `/soggetti` — una sede mostra «sede di …» come link (e riga «Sede di» nella scheda).

## 5. Rilievi

- `code-review`: corretto l'uso della linea solo come scelta (V12); nessun calcolo nel browser; le scritture mandano `linea` e il server ricontrolla. Corretto un picco di dati vecchi al cambio linea in Liquidazioni/Oggi.
- `ponytail-review`: codice minimo; un solo componente; riuso di `.segmenti`; niente classi CSS nuove. `Sede` è ridichiarata in Clienti (accettato per non accoppiare le pagine).
- `vercel-react-best-practices`: in Clienti pratiche e sedi si chiedono in `Promise.all` (niente cascata); dipendenze degli effetti con primitivi (`linea`).
- `caveman`: risposte brevi.

## 6. Punti critici per Ugo

1. **`GET /api/solleciti/*` restano su Rappresentanza** (già segnalato in P3): i pulsanti «Prepara i solleciti» di Oggi non seguono la linea scelta. Le viste lineate mostrano il sollecito giusto, ma le rotte no.
2. **Bollettino di dettaglio senza selettore**: `GET /api/bollettini/:id` non espone `linea`; se serve mostrarla in testa, va aggiunta al backend.
3. **«Sede di …» senza id del padrone**: il link filtra i Soggetti per nome (`?q=`). Con un id si aprirebbe la scheda esatta; richiede un campo in più nella lista soggetti.
4. **`FormPercentuali` da Documenti** non manda `linea`: vale il default Rappresentanza, coerente con P3 §4 (le pratiche nascono lì).
5. **Sede del cliente**: le sedi si leggono con una seconda chiamata `GET /api/soggetti/:id` (l'API Clienti non le include).

## 7. Da documentare (spec §4/§19, guida, piano)

- Spec §4.2/§19 D-226: selettore linea nelle viste di periodo e anagrafiche; percentuali, eccezioni e agenzie per linea; sedi del cliente; `030` = Direzione Decobrands.
- Guida (`app/frontend/lib/guida.ts` e `prototipo-alternativo/assets/guida.js`): voce «Rappresentanza · Distribuzione» nelle pagine interessate, «Scheda Sedi» in Clienti.
- Piano: pacchetto P4 da chiudere (ore **da approvare**); restano aperti i punti §6.

## Correzioni 1 (giro delle prove nel browser)

**Causa del ponte**: `decobrands_ponte_prova` era rimasto con lo schema vecchio (`crm_viste.v_clienti`/
`v_fornitori`, primo ponte F1-A4); i commit D-224/D-225/D-228 hanno rinominato le viste in
`public.integra_v_clienti/fornitori/agenti/destinazioni` e il ponte non era stato rifatto. Rifatto con
`npm run ponte:prova` (4 tabelle in `public`); `integro_prova.js` aveva già i nomi giusti, era rotto solo
il `pulisci` (dava su `clienti_versioni`/`fornitori_versioni`, cancellate da D-224).

**File toccati** (solo prove, nessun errore del frontend):
- `strumenti/prove/integra_prova.js` — `pulisci` senza le versioni (D-224).
- `strumenti/prove/app_bollettini.py` — segmento «Tutti» disambiguato (due gruppi `.segmenti` con la linea).
- `strumenti/prove/app_liquidazioni.py` — link «Analisi completa»: 1 startswith con `&linea=`, 2 dentro le Informazioni (aperte prima).
- `strumenti/prove/app_clienti.py` — 3 schede (nuova «Sedi»).
- `strumenti/prove/app_subagenti.py` — riscritta: agenti in sola lettura da Integra (D-225), niente CRUD, eccezioni per linea.
- `strumenti/prove/app_soggetti.py` — P.IVA «IT …», «MCL» con 3 sedi (4 righe), clic sul master via P.IVA, sede «abituale», niente doppione P.IVA (non più unica, D-224).
- `strumenti/prove/app_pratiche.py` — attesa del conteggio del filtro Gries (era flaky sotto carico).

**KO: tutti prova vecchia**, aggiornati al comportamento di P4; nessun errore del frontend.
Esito finale (db `decobrands_test_p4c`): 9/9 a 0 KO — oggi 43, pratiche 24, bollettini 23, liquidazioni 77,
analisi 38, fornitori 42, clienti 59, subagenti 20, soggetti 65.
