# Pacchetto `ui2-link-al-soggetto` — dal dettaglio del cliente al suo soggetto

Modello: DeepSeek Flash. Solo frontend. Parte dopo `ui1-pulsante-info-in-testata` (stessa pagina).

## Richiesta di Ugo (25/11/2026, Clienti → dettaglio del cliente)
Il campo **«Codice soggetto»** (es. `C002014`) diventa un **collegamento** che apre la **scheda esatta**
di quel soggetto nella pagina Soggetti (per id, non per nome: regola 33).

## Compito
1. graphify: `graphify query "dettaglio cliente codice soggetto"` e `graphify query "apertura scheda soggetto per id"`.
2. In Clienti il link porta a Soggetti con la scheda del soggetto aperta. Riusa il meccanismo già fatto in
   P5 per «sede di …» (apertura del soggetto per id in `VistaSoggetti.tsx`); se l'id del soggetto non è
   nella risposta del cliente, guarda se c'è già (`soggetto_id`) e, se manca, **fermati e scrivilo** nel
   resoconto (niente backend in questo pacchetto).
3. Stesso trattamento, se è lo stesso componente, nel dettaglio di Fornitori (codice soggetto → Soggetti).
4. Tornando indietro si torna al cliente nello stesso punto (`registra`, spec §7.12).
5. Stile del link come gli altri collegamenti delle schede (cerca una classe esistente, niente CSS nuovo
   se non serve).

## Regole
Niente `cd`, niente `/tmp`, niente `&`. Niente `next dev` né giro nel browser (Ugo usa la 8001); non
toccare 8001/8002. `graphify update .` dopo.

## Prove
`npx --prefix app/frontend tsc --noEmit -p app/frontend` a 0 errori.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-ui2-link-al-soggetto.md`. Riepilogo ≤ 4 righe.
