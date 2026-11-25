# Pacchetto `s1-sedi-codice-fornitore` — codice del fornitore per sede, sedi fuori dall'elenco dei Soggetti

Modello: DeepSeek V4 pro (riconoscimento dei documenti, dati di Integra). Backend + frontend + documentazione.
Parte dopo `i1-codice-integra-mancante`.

## Decisioni di Ugo (25/11/2026)
- **D-234 — Codice del fornitore per sede.** «Il codice del fornitore può essere perché a quel cliente
  spedisco in più sedi: ogni sede ha il suo codice.» La sede (in Integra un master a sé, legato al cliente
  padrone da `destinazioni`, spec anagrafica §2.4) può avere **il suo codice per fornitore**.
  **Codice valido** di una sede = suo codice se c'è, altrimenti quello del **cliente padrone** (con le
  regole attuali di D-227: cliente, poi soggetto). Questo cambia D-227 («sulla sede non si scrive»).
  Lettura di un documento: il codice porta **alla sede** (e da lì al cliente padrone); se più candidati,
  il confronto dell'indirizzo come oggi (D-227/D-229).
- **D-235 — Sedi pure fuori dall'elenco dei Soggetti.** Le sedi che in Integra non hanno ruolo (253 su
  255) **non compaiono nell'elenco dei Soggetti** di default; si vedono con un segmento/filtro **«Sedi»**
  (con conteggio, D-23). Le 2 sedi che sono anche clienti restano. Nella scheda del soggetto-sede resta
  «sede di …» (link per id). In Clienti la scheda **Sedi** resta e diventa il posto dove si imposta il
  codice per fornitore di ogni sede.

## Leggi prima
`specifica-anagrafica-integra.md` §2.4, §4.3, §4.5 (D-227), §7 P7; `specifica-crm-provvigioni.md` §19
D-227, D-229; il codice del riconoscimento del cliente dai documenti e del codice per fornitore
(graphify: `graphify query "codice del fornitore cliente soggetto eredita"`, `graphify query "riconoscimento cliente documento codice"`).

## Compito
1. **Dati**: dove salvare il codice della sede. Preferisci la struttura già esistente fornitore × soggetto
   (la sede è un soggetto) se basta; migrazione **solo se serve**, additiva, con `--prova`. Storico delle
   modifiche come per gli altri codici (D-230).
2. **Calcolo del codice valido** (un solo punto nel backend, V12): sede → cliente padrone → soggetto del
   padrone. Riconoscimento dei documenti aggiornato.
3. **API**: scrivere/annullare il codice di una sede per fornitore (permessi come il codice del cliente,
   `@Richiede` invariato), V13 se più tabelle.
4. **Pagine**: Clienti → scheda Sedi: per ogni sede il codice per fornitore (proprio o «ereditato dal
   cliente», distinto a vista), modifica con i componenti esistenti (FormAgenzia/finestra già usata per il
   codice del cliente). Soggetti: segmento «Sedi» e sedi pure escluse dagli altri segmenti, conteggi dal vivo.
5. **Documentazione**: §19 D-234 e D-235 (D-234 cambia D-227), *Perché* in `specifica-anagrafica-integra.md`
   §4.5 e nella sezione Soggetti/Clienti della spec, guida (`app/frontend/lib/guida.ts` e
   `prototipo-alternativo/assets/guida.js`), `piano-lavoro-crm.md` (attività nuova, ore **da approvare**),
   versione in testa; `python strumenti/genera-pagine-doc.py`.

## Regole
V12, V13. Integra vero mai, ponte vero mai, `decobrands_db` solo `SELECT` (URL con `grep` come `giro.sh`).
Niente `cd`, `/tmp`, `&`. Niente `next dev` né giro nel browser (Ugo usa la 8001); non toccare 8001/8002.
Se serve una migrazione: la scrivi e la provi su `decobrands_test`; su `decobrands_db` la applica Claude Code.
`graphify update .` dopo.

## Prove (0 KO)
`npm test` (db `decobrands_test`): codice proprio della sede; sede senza codice → quello del padrone;
documento con il codice di una sede → riconosce la sede; due sedi con lo stesso codice → confronto
indirizzo; elenco Soggetti senza sedi pure, segmento «Sedi» con il conteggio giusto. `tsc` del frontend.

## Skill (strumento `skill`)
`owasp-security`, `code-review`, `ponytail-review`, `postgresql-code-review` (se SQL/migrazione), `caveman`.

## Resoconto
`strumenti/opencode/resoconto-s1-sedi-codice-fornitore.md`: file, migrazione (sì/no), API, prove, punti
per Ugo. Riepilogo ≤ 8 righe.
