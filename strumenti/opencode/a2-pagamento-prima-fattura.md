# Pacchetto a2 — pagamento caricato dopo la proforma e prima della fattura: «Il campo Importo deve essere un numero positivo»

Modello: `deepseek/deepseek-v4-pro` (incassi = soldi). **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare
altre sessioni, non caricare la skill `fase`. Prima di cercare nel codice: `graphify query "<domanda>"`.

## Segnalazione (Ugo, 01/12)
Pratica con ordine e **proforma**, senza fattura. Ugo carica un **pagamento** (documento di pagamento/incasso del
cliente): compare l'avviso rosso «Il campo Importo deve essere un numero positivo».

## Compito
1. Riproduci il caso con una prova Jest (e, se il messaggio nasce nella pagina, guarda il frontend): trova dove nasce
   il messaggio (grep del testo in `app/backend/src` e `app/frontend`) e perché l'importo arriva 0, vuoto o negativo
   (es. importo proposto = residuo della fattura, che senza fattura è 0; importo letto non passato; proforma non
   considerata).
2. Correggi con codice minimo, secondo le regole degli incassi (spec `specifica-crm-provvigioni.md` §5 incassi,
   D-11; proforma come la trattano oggi `documenti.ts`/`motore/`): il pagamento si deve poter registrare anche prima
   della fattura, legato alla pratica, con l'importo letto dal documento. Come incide sulla provvigione
   (fatturato/maturato) **non cambiarlo**: se la regola non è chiara, fermati su quel punto e scrivilo nel resoconto
   come domanda per Ugo.
3. V12 (calcoli dal database), V13 (una transazione), rimandi `// D-nn §19`.

## Prove
Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con
grep, `decobrands_db` → `decobrands_test_m1`): prova nuova del caso + suite toccate, 0 KO; `tsc` pulito backend e
frontend.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Italiano semplice, codice minimo.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `owasp-security`, `caveman`; caricale davvero.

## File ammessi
`app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`strumenti/opencode/resoconto-a2-pagamento-prima-fattura.md` (nuovo). Vietati: migrazioni, `schema.prisma`,
specifiche (se servono, fermati e scrivilo).

## Resoconto
`strumenti/opencode/resoconto-a2-pagamento-prima-fattura.md`: causa (file:riga), correzione, prove, domande per Ugo,
«Da documentare».
