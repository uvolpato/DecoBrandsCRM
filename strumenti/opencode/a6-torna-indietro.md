# Pacchetto a6 — «Torna a …» = la pagina precedente vera (§7.12) + ore approvate

Modello: `deepseek/deepseek-flash`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Richiesta di Ugo (02/12)
Il pulsante «Torna a …» in alto a destra (`app/frontend/componenti/Pagina.tsx` ~r. 32 e 70–80) è l'**indietro**:
deve riportare alla **pagina precedente** nello stato in cui era stata lasciata (filtri, scheda, ordinamento, pagina,
scorrimento: la memoria `registra`/`useMemoria`/`useScorrimento` c'è già). **Se si entra senza una pagina precedente
dentro l'app (accesso diretto, link, ricarica), il pulsante non si vede.**

## Difetto visto
Oggi c'è una sola variabile `ultima` (l'ultimo percorso aperto). Esempio: Documenti → apri un documento → «Torna ai
Documenti» → di nuovo sull'elenco compare «Torna ai Documenti» (punta al documento appena lasciato, ma `router.back()`
va più indietro): sulla pagina dell'elenco il pulsante non deve esserci se prima non c'era nulla, e quando c'è
deve nominare e riaprire la pagina **precedente vera**.

## Compito
1. Sostituisci `ultima` con una **pila** di percorsi (a livello di modulo, nella stessa scheda del browser): andando
   avanti si aggiunge; tornando (pulsante, Alt+←, tasto Indietro del browser — `popstate`) si toglie. Il pulsante
   mostra la cima della pila (titolo con `ARTICOLO`) e fa `router.back()`; pila vuota = niente pulsante. Una
   ricarica della pagina svuota la pila (pulsante nascosto) — va bene così. Cambi solo della query (filtri nella URL,
   se ci sono) non sono pagine nuove. Codice minimo, niente librerie.
2. Prova nel browser: aggiungi i controlli in `strumenti/prove/app_guscio.py` (o in una prova esistente adatta):
   accesso diretto a `/documenti` → niente pulsante; Documenti → documento → «Torna ai Documenti» → elenco nello
   stesso stato (filtro/selezione) **senza** pulsante; Oggi → Pratiche → Pratica → indietro mostra «Torna a Oggi» su
   Pratiche; tasto Indietro del browser allinea il pulsante. Comandi in `strumenti/opencode/m1d-mandanti-prove-browser.md`
   §3, db `decobrands_test_e2e_a6`; 0 KO, anche `app_documenti` e `app_pratica`.
3. Documentazione: `lib/guida.ts` (voce «‹ Torna a …»: compare solo se c'è una pagina precedente nell'app); spec
   `specifica-crm-provvigioni.md` §7.12 riga *Perché* + riga **D-249** in §19 (02/12/2026, «Torna a …» è l'indietro
   vero: pila delle pagine, nascosto senza pagina precedente; perché: dopo il ritorno il pulsante puntava alla pagina
   appena lasciata; chi: Ugo), versione in testa.
4. **Ore approvate** (Ugo, 02/12/2026): in `piano-lavoro-crm.md` le attività **F7-A32** (6 h) e **F7-A33** (8 h) da
   «da approvare» a **approvate da Ugo il 02/12/2026**; voce di versione in testa. Questa correzione (D-249) dentro
   F7-A33 senza ore nuove.
5. `python` (`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe`) `strumenti/genera-pagine-doc.py`.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. `tsc --noEmit` del frontend pulito.
- Alla fine non lasciare lavori in background aperti (il comando deve terminare).
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `playwright-best-practices`, `caveman`.

## File ammessi
`app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/**`, `specifica-crm-provvigioni.md`,
`piano-lavoro-crm.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-a6-torna-indietro.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a6-torna-indietro.md`: causa, correzione, prove, documentazione.
