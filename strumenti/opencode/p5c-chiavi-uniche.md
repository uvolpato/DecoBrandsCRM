# Pacchetto `p5c-chiavi-uniche` — chiavi React per id, non per nome

Modello: DeepSeek Flash. Solo frontend (`app/frontend`).

## Errore (console di Ugo, dati veri di `decobrands_db`)
```
Encountered two children with the same key, `MOTEL ONE FRANKFURT`.
  at componenti/Flussi.tsx:33  <MatriceRiga key={r.titolo} r={r} />
  at Matrice (componenti/Flussi.tsx:32)
  at VistaBollettini (app/(app)/bollettini/VistaBollettini.tsx:168)
```
Con l'anagrafica di Integra due soggetti possono avere la **stessa ragione sociale** (D-224, vedi
`doppioni-anagrafica-integra.md`): ogni `key` fatta con nome/titolo/ragione sociale si rompe.

Secondo caso visto da Ugo, stessa riga: `SACCHI GIUSEPPE SPA`.

## Compito
0. **Prima capisci**: nella matrice dei Bollettini questi nomi sono **due fornitori diversi** (id
   diversi, stessa ragione sociale) o **lo stesso fornitore ripetuto** (righe doppie dalla risposta di
   `GET /api/bollettini…`, es. una join su codici/linee/soggetti che moltiplica le righe)? Verifica con
   query **in sola lettura** su `decobrands_db` (solo `SELECT`, URL con `grep` dal `.env` del backend
   come fa `giro.sh`; nessuna scrittura). Se è una riga doppia del backend: **non** coprirla con la
   chiave; descrivi causa e query nel resoconto e fermati (lo correggerà un pacchetto backend).
1. `Matrice` in `componenti/Flussi.tsx`: chiave della riga per id (aggiungi `id` alla riga se manca,
   prendendolo da dove si costruiscono le righe in `VistaBollettini.tsx` e negli altri chiamanti di
   `Matrice`). Se una riga non ha id, usa una chiave composta stabile (es. id del fornitore + titolo).
2. Cerca in tutto `app/frontend` le altre `key={…}` basate su nome, titolo, ragione sociale, etichetta
   di entità dell'anagrafica (fornitori, clienti, soggetti, subagenti, sedi, agenzie) — **in particolare
   la pagina Soggetti** (`app/(app)/soggetti/VistaSoggetti.tsx`), dove Ugo vede errori — e passale
   all'id. Le chiavi su liste fisse (mesi, colonne, voci di menu) restano.
3. Niente cambi al backend: se manca un id nella risposta, scrivilo nel resoconto e fermati su quel punto.

## Regole
Niente `cd`, niente `/tmp`, niente `&`. graphify: `graphify query` prima di grep/letture, `graphify update .` dopo.

## Prove (0 KO)
Solo `npx --prefix app/frontend tsc --noEmit -p app/frontend`. **Niente giro nel browser**: Ugo ha
l'app accesa sulla 8001 dalla stessa cartella e un secondo `next dev` (8071) la bloccherebbe; il giro
lo fa Claude Code dopo. **Non** fermare né toccare la 8001/8002.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `vercel-react-best-practices`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p5c-chiavi-uniche.md`: chiavi cambiate (file:riga, prima → dopo), prove. Riepilogo ≤ 6 righe.
