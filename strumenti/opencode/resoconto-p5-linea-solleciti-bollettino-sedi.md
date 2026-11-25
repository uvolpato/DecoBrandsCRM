# Resoconto — pacchetto `p5-linea-solleciti-bollettino-sedi` — la linea dove manca ancora (D-226)

Modello: DeepSeek V4 pro. Skill caricate davvero: `owasp-security`, `code-review`, `ponytail-review`,
`nestjs-best-practices`, `caveman`.

Riepilogo (≤10 righe): chiusi i tre punti rimasti aperti da P3 §8 e P4 §6. I solleciti
(`GET /api/solleciti/conferme` e `GET /api/solleciti/bollettini`) accettano `?linea=` (default
rappresentanza, valore sbagliato = 400) e lo passano a `caricaDati`; i POST di copia (che ricalcolano
per il registro) ricevono `linea` nel corpo. `GET /api/bollettini/:id` espone `linea` (dalla riga) e la
pagina la mostra in testata in sola lettura. La lista e il dettaglio soggetti danno `sede_di_id` (l'id
del padrone, letto da `sedi.soggetto_id`, nessuna migrazione) e il link «sede di …» apre la scheda
esatta. Nessuna migrazione, permessi invariati. Prove: 5 nuove + 101 di regressione, 0 KO; `tsc` 0 in
backend e frontend.

---

## 1. File toccati

Backend: `app/backend/src/solleciti.ts`, `app/backend/src/bollettino.ts`, `app/backend/src/soggetti.ts`.
Frontend: `app/frontend/componenti/Solleciti.tsx`, `app/frontend/app/(app)/oggi/VistaOggi.tsx`,
`app/frontend/app/(app)/bollettini/VistaBollettini.tsx`, `app/frontend/app/(app)/bollettini/[id]/VistaBollettino.tsx`,
`app/frontend/app/(app)/soggetti/VistaSoggetti.tsx`.
Prove: `app/backend/test/linee-p5.spec.ts` (nuovo). Nessuna migrazione.

## 2. Rotte cambiate (contratto)

| Rotta | Cambiamento |
|---|---|
| `GET /api/solleciti/conferme` | accetta `?linea=rappresentanza|distribuzione` (facoltativo, default rappresentanza, fuori dai due = 400) |
| `GET /api/solleciti/bollettini` | idem, `?linea=` in più ai parametri `fornitore_id`/`anno`/`mese` già presenti |
| `POST /api/solleciti/conferme` | `linea` facoltativa nel corpo (il ricalcolo per il registro usa la linea mostrata, V12) |
| `POST /api/solleciti/bollettini` | `linea` facoltativa nel corpo (idem) |
| `GET /api/bollettini/:id` | risposta con `linea` (dalla riga del bollettino, sola lettura) |
| `GET /api/soggetti`, `GET /api/soggetti/:id` | risposta con `sede_di_id` (id del padrone) in più; il dettaglio espone anche `sede_di` (nome) che prima non c'era |

`GET /api/pagamenti/solleciti` era già lineato da P3: qui solo il frontend (`SollecitiPagamento`) ora
manda `linea` (prima la ignorava).

## 3. Prove (0 KO)

- `npx tsc --noEmit`: **0** in backend e frontend.
- `linee-p5.spec.ts` (nuovo, db `decobrands_test_p5`): **5 ok** — `?linea=sbagliata` → 400 su conferme e
  bollettini; `?linea` valido (e default) → 200; `GET /bollettini/:id` restituisce la `linea` della riga;
  lista e dettaglio soggetti danno `sede_di_id` (e `sede_di`) per un soggetto-sede.
- Regressione su `decobrands_test_p5`: `bollettino` + `bollettino-quota`(-db) + `soggetti` + `linee-p3`
  (56 ok) e `oggi` + `incassi` + `linee` (40 ok): **101 ok, 0 KO**.

Nota: `decobrands_test` era con lo schema vecchio (mancava D-224) → creato `decobrands_test_p5` con
`CREATE DATABASE … OWNER decobrands` e `npx prisma migrate deploy`.

## 4. Rilievi delle skill e correzioni

- **owasp-security** — nessun rilievo: `linea` arriva da `@IsIn(LINEE)` (allowlist) al confine e finisce
  in `where` Prisma parametrizzati; `sede_di_id` è un id del database. Nessuna nuova superficie senza
  `@Richiede`.
- **code-review** — coerente con P3: `linea` ha il solo punto di verità in `motore/dati.ts`; il POST di
  copia ricalcola con la stessa linea del GET (V12, mai dal browser). `sede_di_id` in sola lettura, nessun
  calcolo.
- **ponytail-review** — lean: `FiltroSolleciti` ricalca `FiltroOggi`; `sede_di_id` ricalca il subquery
  `sede_di` già esistente (due subquery parallele, più chiare di un `json_build_object`). Niente da tagliare.
- **nestjs-best-practices** — `security-validate-all-input` soddisfatto (DTO class-validator su `?linea` e
  sui corpi), guard `Richiede` già presenti.

## 5. Punti critici

1. **Il POST di copia dei solleciti** ora accetta `linea` nel corpo ma non la ricontrolla contro una riga
   (non c'è una riga di riferimento: i solleciti si calcolano al volo). È solo la linea che ha mostrato il
   testo; il valore resta vincolato dall'allowlist. Se in futuro servirà un ricontrollo forte, aggiungerlo.
2. **`SollecitiPagamento`** (rotta `pagamenti/solleciti`, già lineata in P3) riceve ora `linea` dal
   frontend: era un buco di P4, non di questo pacchetto, chiuso qui perché è un pulsante «Prepara i
   solleciti» e la guida dice «seguono la linea scelta».
3. **VistaPratica** (dettaglio pratica) non ha un selettore linea: i suoi `SollecitiConferme`/
   `SollecitiPagamento` restano sul default Rappresentanza, coerente con P3 §4 (le pratiche nascono lì).
4. `decobrands_test` è rimasto con lo schema vecchio; le prove di P5 girano su `decobrands_test_p5`.
