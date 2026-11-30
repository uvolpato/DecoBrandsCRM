# Pacchetto m1c — pagina «Mandanti» e pagine della Rappresentanza (D-243), frontend

Modello: `deepseek/deepseek-v4-pro` (molte pagine). Priorità di Ugo: **far funzionare bene la Rappresentanza**.
La **Distribuzione non si tocca** (D-244, da ricostruire): niente lavoro su di lei.

## Contesto
Il backend è già fatto e committato (`e00d04c`): leggi `strumenti/opencode/resoconto-m1ab-mandanti-backend.md`
§3 (rotte API). In breve: le rotte `/fornitori` **non esistono più**; ci sono `GET /mandanti` (elenco, ricerca,
`solo_abilitati`, `linea`), `GET /mandanti/:id` (scheda + `clienti_seguiti`), `POST /mandanti` (`{ cliente_id }`:
aggiunge un cliente di Integra come mandante), `PUT /mandanti/:id` (impostazioni + `attivo`), `DELETE /mandanti/:id`,
`/mandanti/:id/percentuali…` (scaglioni), `/eccezioni…`. Nelle risposte i campi della Rappresentanza si chiamano
`mandante…` (es. `mandante_id`, `mandante_ragione_sociale`). Controlla le forme vere leggendo
`app/backend/src/mandanti.ts` e gli altri controller toccati, non indovinare.
Spec: `specifica-anagrafica-integra.md` §4.9, `specifica-crm-provvigioni.md` §19 D-243, §7.4.
Prima di cercare nel codice: `graphify query "<domanda>"`.

## Compito (DoD)
1. **Pagina «Mandanti»** al posto di «Fornitori» (`app/frontend/app/(app)/fornitori/` → `mandanti/`, voce di menu
   «Mandanti»; il vecchio indirizzo `/fornitori` rimanda a `/mandanti`):
   - elenco dei mandanti (DataTable standard, filtri standard D-22, segmento Attivi/Non attivi se serve);
   - **«Aggiungi mandante»**: campo di ricerca sui **clienti** (entità cliente, `RicercaEntita`) → `POST /mandanti`;
   - scheda del mandante con le impostazioni (giorno bollettino, tipo provvigione, giorni d'incasso, spese nella
     base, raggruppamento, scaglioni esatti, primo documento = conferma, giorni attesa conferma, note), scaglioni,
     eccezioni, clienti seguiti, codici del mandante; **«Togli mandante»** con conferma;
   - solo gli amministratori modificano (come prima su Fornitori).
2. **`lib/entita.ts`**: entità `mandante` (ricerca su `/mandanti`) al posto di `fornitore` per la Rappresentanza;
   aggiorna tutti gli usi nelle viste: Oggi, Documenti, Documento (messaggio «Cliente non abilitato come mandante:
   aggiungilo in Mandanti» con link), Pratiche, Pratica, Bollettini, Bollettino, Liquidazioni, Analisi, Clienti,
   Subagenti, Scartati, Soggetti, Componenti.
3. **Testi**: «Fornitore» → «Mandante» dove si parla della Rappresentanza (colonne, filtri, riepiloghi,
   esportazioni, `lib/guida.ts`). Non cambiare i testi che riguardano la Distribuzione.
4. `npx tsc --noEmit` pulito sul frontend, `npm run build` del frontend senza errori.
5. **Prove nel browser**: aggiorna `strumenti/prove/app_fornitori.py` → `app_mandanti.py` e i selettori/testi delle
   altre `app_*.py` toccate; solo `python -m py_compile` (le lancia Claude Code).

## Regole
- Le pagine mostrano e inviano solo scelte (V12): nessun calcolo nel browser.
- Stile: `app/frontend/app/stile/stile.css`; prima di creare una classe CSS, `grep` che non esista già. Componenti
  esistenti, filtri standard, sagome al caricamento (D-59), ritorno nello stesso punto.
- Italiano semplice, niente parole inglesi inutili, commenti brevi con rimando (`// D-243 §19`). Codice minimo.
- **Non** toccare `app/backend/**`; se un'API manca o non basta, **fermati e scrivilo nel resoconto**.
- Mai porte 8001/8002, mai `decobrands_db`, mai 192.168.239.49, niente commit/push, niente `.env`.
- Niente `cd`, niente `/tmp`, niente `&` (usa `npm --prefix app/frontend …`).
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`.

## File ammessi
`app/frontend/**` (non `node_modules`, non `.next`), `strumenti/prove/app_*.py`,
`strumenti/opencode/resoconto-m1c-mandanti-frontend.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-m1c-mandanti-frontend.md`: pagine toccate, esito tsc e build, prove nel browser
aggiornate, API mancanti (se ce ne sono), dubbi, sezione «Da documentare» (spec, guida, piano, regole d'interfaccia).
