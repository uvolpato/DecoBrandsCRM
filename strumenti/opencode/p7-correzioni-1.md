# `p7-correzioni-1` — completare P7

Modello: DeepSeek V4 pro. Segue `p7-codice-valido-ricerca-guidata` (stesse regole, stesso resoconto: aggiungi
una sezione «Correzioni 1»).

1. **Una sola fonte del codice (D-227).** Oggi la finestra Agenzia (Clienti → Agenzie, `DatiAgenzia` in
   `clienti.ts`) scrive ancora `interscambio.codice_cliente_fornitore`, mentre il codice valido si legge da
   `codici_fornitore`: un codice cambiato dalla finestra Agenzia **non vale**. Correggi: ogni scrittura del
   codice (agenzia nuova, modifica agenzia, `correggi` del documento, import dallo storico) passa da **un
   solo punto** in `codici-fornitore.ts` che scrive `codici_fornitore` (storico `modifiche` + registro, V13).
   `interscambio.codice_cliente_fornitore` non si scrive più (resta come archivio, segnalo in §19 D-227).
   Cerca tutti gli usi (`grep codice_cliente_fornitore` in `src/` e `prisma/`) e elencali nel resoconto.
2. **Modifica a mano dal frontend**: nel dettaglio del cliente il codice per fornitore si vede e si cambia
   (`PUT /clienti/:id/codice-fornitore`), con la stessa finestra/stile dei codici delle sedi (S1).
3. **Preventivo**: ore di **P7, P8, P5 (8+8+8 h) approvate da Ugo il 26/11/2026** — riga V nuova o
   aggiornata, totali approvate/da approvare e testa; `python strumenti/genera-pagine-doc.py`.
4. **Controlli obbligatori** (strumento `skill`, caricate davvero): `owasp-security`, `postgresql-code-review`,
   `code-review`, `ponytail-review` sul diff di P7 + correzioni. Correggi i rilievi veri; elencali nel resoconto.
5. **Prove**: la nuova prova su punto 1 (codice cambiato dalla finestra Agenzia → vale nel riconoscimento) e
   `npm test` **completo** fino in fondo (lancialo con `npx jest --silent > strumenti/opencode/uscita-p7-jest.log 2>&1`
   e leggi il riepilogo; può durare 20 min), 0 KO; `tsc` del frontend.

Regole: V12, V13; `decobrands_db` solo `SELECT`; niente `cd`, `/tmp`, `&`, `.env`; niente `next dev`; non
toccare 8001/8002. `graphify update .` dopo. Riepilogo ≤ 6 righe.
