# m1ab — correzioni 1: finire le prove e le review

Continua il pacchetto `strumenti/opencode/m1ab-mandanti-backend.md` (stesse regole, stessi file ammessi, stesso db
`decobrands_test_m1`). Resoconto attuale: `strumenti/opencode/resoconto-m1ab-mandanti-backend.md`.

1. **Prove Jest**: finisci la conversione di `app/backend/test/` (~98 errori tsc): `creaFornitore` → `creaMandante`,
   relazione `fornitore` → `mandante`, campi di `interscambio_storico` lasciati come erano (tabella storica, non si
   rinomina). `fornitori-abilitati.spec.ts` → `mandanti.spec.ts` (abilitazione, riconoscimento per P.IVA, documento
   di un cliente non mandante in attesa con il messaggio, permessi: solo amministratori aggiungono/tolgono).
   `npx tsc --noEmit` pulito anche su `test/`; poi tutte le suite **una alla volta o a piccoli gruppi**, **0 KO**.
   Se una prova fallisce per un errore del codice, correggi il codice, non la prova.
2. **Distribuzione**: per ora la Distribuzione **non** ha fatti propri (pratiche/bollettini/scaglioni) — si
   ricostruisce con D-244. Le prove che creavano fatti della linea `distribuzione` legati a un fornitore: se la
   linea `distribuzione` sui fatti resta come colonna, falle girare sui mandanti; se non ha più senso, segna la prova
   con `it.skip` e un commento `// D-244: Distribuzione da ricostruire` ed elencala nel resoconto. Non cancellare prove.
3. **`/documenti/:id/scegli` da Integra**: il documento deve restare collegato come prima (`documento_id`): il
   cliente importato da Integra diventa mandante **solo** se un amministratore lo aggiunge; il documento resta in
   attesa col messaggio «Cliente non abilitato come mandante». Aggiungi la prova.
4. **Review** caricando davvero le skill: `postgresql-code-review` (migrazione), `owasp-security` (rotte
   `mandanti`, permessi), `code-review` (correttezza), `ponytail-review`. Correggi i rilievi veri.
5. Aggiorna il resoconto: esito per suite, prove saltate e perché, rilievi delle review e correzioni.
