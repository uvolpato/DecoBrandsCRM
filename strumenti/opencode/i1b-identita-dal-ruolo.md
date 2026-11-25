# Pacchetto `i1b-identita-dal-ruolo` — sincronizzazione e ricerca leggono il codice dal ruolo

Modello: DeepSeek V4 pro (Integra, sincronizzazione). Backend. Segue `i1-codice-integra-mancante`
(commit `d068bc3`): l'API di Clienti/Fornitori ora legge `clienti.codice`/`fornitori.codice` (D-228),
non più `codici_esterni` (che dopo l'import massivo è vuota per clienti/fornitori, spec anagrafica §4.4).

## Due punti rimasti (resoconto di i1, «Resta aperto»)
1. `app/backend/src/integra.ts` `identita()`: la sincronizzazione (D-230) cerca cliente/fornitore in
   `codici_esterni`; dopo l'import non lo trova e **salta** l'aggiornamento dei soggetti già importati.
2. `app/backend/src/anagrafica-integra.ts` `cerca()`: esclude i già importati guardando `codici_esterni`;
   dopo l'import ripropone come candidati clienti già presenti.

## Compito
- graphify: `graphify query "identita sincronizzazione codici_esterni"` prima di grep.
- Correggi i due punti leggendo il codice dal ruolo (`clienti.codice`, `fornitori.codice`, `agenti.codice`),
  `// D-228 §19`. Cerca altri usi di `codici_esterni` con tipo `cliente`/`fornitore`/`agente` e correggili
  allo stesso modo (restano validi solo `sede` e `vecchio_crm`, §4.4); elencali nel resoconto.
- Sola lettura su `decobrands_db` se serve contare (solo `SELECT`, URL con `grep` come `giro.sh`): quanti
  soggetti la sincronizzazione oggi salterebbe.

## Regole
V12, V13. Integra vero mai, ponte vero mai, `decobrands_db` solo `SELECT`. Niente `cd`, `/tmp`, `&`,
`.env` letto direttamente. Niente `next dev`; non toccare 8001/8002. `graphify update .` dopo.

## Prove (0 KO, db `decobrands_test`)
Sincronizzazione su ponte di prova dopo un import: un cliente cambiato in Integra si aggiorna nel CRM;
`cerca()` non ripropone i già importati. Regressione: `importa-integra`, `integra`, `clienti`, `fornitori`.

## Skill (strumento `skill`)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-i1b-identita-dal-ruolo.md`: file, usi corretti, conteggi, prove. Riepilogo ≤ 5 righe.
