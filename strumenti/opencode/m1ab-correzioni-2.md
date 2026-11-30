# m1ab — correzioni 2: il mandante da Integra si cerca fra i CLIENTI

Stesse regole e file ammessi di `strumenti/opencode/m1ab-mandanti-backend.md` (solo `app/backend/**`, prove su
`decobrands_test_m1`, nessun commit, mai `decobrands_db`, mai 192.168.239.49, niente `cd`/`/tmp`/`&`).

Rilievo (dal pacchetto m1c): quando il mittente/intestatario di un documento della Rappresentanza non è fra i
mandanti, il riconoscimento propone candidati cercando ancora nella vista **`fornitori`** di Integra
(`integra_v_fornitori`, es. `documenti.ts` ricerca su Integra per nome letto, `fornitore_da_integra`, ripiego D-165
per P.IVA, `importa(..., 'fornitore', ...)`). Per D-243 il mandante è un **cliente** di Integra: Gries, Arte e
Packara esistono **solo** come clienti.

Da fare:
1. Trova tutti i punti del backend che, per la Rappresentanza, cercano/importano da Integra fra i **fornitori**
   (`graphify query`, poi grep su `integra_v_fornitori`, `fornitore_da_integra`, `'fornitore'`), e falli cercare fra
   i **clienti** di Integra (`integra_v_clienti`), prima per **P.IVA** poi per ragione sociale. Il candidato trovato
   diventa mandante solo se un amministratore lo aggiunge (resta il messaggio «Cliente non abilitato come mandante»).
   Rinomina i campi API toccati (`fornitore_da_integra` → `mandante_da_integra`) e scrivi nel resoconto i nomi
   cambiati (il frontend andrà allineato).
2. Prova Jest: documento con P.IVA di un cliente di Integra non ancora mandante (es. Packara) → candidato dal ruolo
   cliente, documento in attesa; dopo l'aggiunta in `mandanti` → riconosciuto.
3. Giro delle suite toccate + `tsc --noEmit`: 0 KO. Review `code-review` e `owasp-security` sul diff.
4. Aggiungi in fondo a `strumenti/opencode/resoconto-m1ab-mandanti-backend.md` la sezione «Correzioni 2».
La Distribuzione non si tocca.
