# Pacchetto `doc1-risposte-ugo-26-11` — registrare le risposte di Ugo del 26/11/2026

Modello: DeepSeek Flash. Solo documentazione. Niente codice.

## Risposte di Ugo (26/11/2026)
1. **Ore approvate**: S1 (codice del fornitore per sede, 6 h) e F1 (fornitori abilitati, 6 h; F1b compreso)
   in `piano-lavoro-crm.md` → «approvate 26/11/2026». Anche le ore di **D-208…D-218** nel preventivo sono
   approvate: oggi sono «da definire» → **stimale** (ogni decisione: ore realistiche, guarda le attività
   del piano che le realizzano e le ore già scritte lì; se un'attività del piano ha già le ore, usa
   quelle) e segnale «approvate 26/11/2026». Aggiorna i totali del preventivo (variazioni, totale ore,
   importo con la tariffa già usata) e il piano.
2. **F1, pratiche già aperte (confermato)**: un fornitore disabilitato blocca solo le **pratiche nuove**;
   i documenti su pratiche già aperte si registrano ancora. Scrivilo in §19 D-236 come confermato da Ugo
   e nel *Perché* della sezione Fornitori/Documenti.
3. **Fornitori da abilitare**: li abilita Matteo dalla pagina Fornitori (nessun valore iniziale da
   decidere). Annotalo in D-236.
4. **Domande aperte per Matteo/Integra** (Ugo deve chiedere): aggiungile alla lista dei dubbi aperti della
   spec (§5.14 o la sezione domande della Distribuzione, §9.13 / `piano-distribuzione.md`), una riga ciascuna:
   - giacenze: `wmar_cimpe` è l'impegnato? (disponibile = esistenza − impegnato; alcuni disponibili negativi);
   - giacenze: cosa sono le righe di `wmagart` senza magazzino (441 articoli, più di metà dell'esistenza);
   - giacenze: quale data mostrare (Integra ha la data di elaborazione per articolo);
   - articoli: la «famiglia» è la classe GRF (linea/marca) o GRM (merceologica)?
   - articoli: dove sta il fornitore abituale (`pro_clatipofa` compilato su 4 articoli);
   - articoli: «attivo» = `pro_stato = 'ine'`?
   Fonti: `strumenti/opencode/resoconto-pd1b-viste-articoli-colonne-vere.md` e `resoconto-pd1c-vista-giacenze-vive.md`.
5. **D-226, riga *Perché* del tipo di provvigione**: nella sezione della spec che descrive le linee
   (D-226) aggiungi: «*Perché* il tipo di provvigione (sul fatturato / sul maturato) è del fornitore e vale
   per tutte e due le linee: lo decide il contratto con il fornitore, non la linea; il blocco dopo la prima
   chiusura (D-121) guarda le chiusure di ogni linea.»
6. **Preventivo, nota «esclusa la sostituzione della Gestione Ordini»**: dopo D-231 (la Distribuzione si fa
   adesso, con concetti ripresi dalla Gestione Ordini) la nota è superata: correggila in modo coerente con
   D-231 (cosa è incluso ora, cosa resta fuori).
7. Viste `integra_v_articoli` e `integra_v_giacenze` (da `wmagart`) **applicate su `decobrands_db` il
   26/11/2026** da Claude Code: segnalo dove si tiene lo stato di PD1 nel piano.

Versione in testa alla spec alzata con il riassunto; `python strumenti/genera-pagine-doc.py`.

## Regole
Niente codice. Niente `cd`, `/tmp`, `&`. Nessun dato di clienti nei documenti. `graphify update .` dopo.

## Skill (strumento `skill`)
`caveman`.

## Resoconto
`strumenti/opencode/resoconto-doc1-risposte-ugo-26-11.md`: file toccati, **ore stimate per D-208…D-218**
(tabella), nuovi totali del preventivo. Riepilogo ≤ 6 righe.
