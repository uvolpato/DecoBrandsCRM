# Pacchetto `d2-decisioni-distribuzione` — registrare le decisioni di Ugo sulla Distribuzione

Modello: DeepSeek Flash. **Solo documentazione.** In parallelo gira `pd1-viste-articoli-giacenze`
(SQL e ponte): **non toccare** `strumenti/*.sql`, `strumenti/prove/**`, `app/**`.

## Decisioni di Ugo (25/11/2026), da `piano-distribuzione.md` §5
1. **La Distribuzione si fa adesso** (non solo preparazione): supera D-08 per la vendita diretta /
   Distribuzione. Restano spenti nel prototipo solo i pezzi non ancora sviluppati.
2. **Articoli non trovati all'import**: come nella Gestione Ordini, ogni riga del documento ha un
   **pallino verde/rosso** (verde = articolo in anagrafica, rosso = non trovato; GO:
   `strumenti/riferimenti/gestione-ordini/webapp/views/ordine.ejs` righe ~93 e ~123, classi
   `pall-ok`/`pall-ko`). La gestione del **cambio codice (alias) e dei kit** si fa come nella Gestione
   Ordini, **al momento della conferma dell'associazione (o della creazione della pratica)**: lì si
   risolvono i rossi (alias verso un codice esistente, kit esploso nei componenti). I codici davvero
   nuovi si creano in Integra (D-219), il CRM li segnala.
3. **Giacenze direttamente dalla vista di Integra** (`integra_v_giacenze` nel ponte), niente Excel.
Le altre decisioni del §5 (listini/costi, costo del margine, classificazione, chiave dell'articolo)
restano **aperte**.

## Compito
1. `specifica-crm-provvigioni.md` §19: tre righe nuove **D-231, D-232, D-233** (data, decisione, perché,
   chi = Ugo, dove). D-231 cita che supera D-08 per la Distribuzione. Riga *Perché* in §17 (vendita
   diretta) e dove si parla di import/abbinamento dei documenti. Alza la versione in testa.
2. `piano-distribuzione.md`: §5 con le tre decisioni segnate come prese (D-231…D-233), il resto aperto;
   §1–§4 coerenti (pallino, alias/kit alla conferma dell'associazione, giacenze da vista); PD2/PD4
   aggiornati se cambia dove si risolvono alias e kit.
3. `piano-lavoro-crm.md`: sezione per la Distribuzione con i pacchetti PD1…PD6 e ore **da approvare**
   (dal piano della Distribuzione). Alza la versione.
4. `strumenti/regole-interfaccia.md`: regola del pallino verde/rosso sulle righe dei documenti con
   articoli (stato in anagrafica), se non c'è.
5. `python3 strumenti/genera-pagine-doc.py` (o `python`).

## Regole
Italiano semplice. Niente `cd`, niente `/tmp`, niente `&`. graphify: `graphify query` prima delle letture.

## Skill (strumento `skill`)
`caveman`.

## Resoconto
`strumenti/opencode/resoconto-d2-decisioni-distribuzione.md`: sezioni toccate, versioni nuove. Riepilogo ≤ 5 righe.
