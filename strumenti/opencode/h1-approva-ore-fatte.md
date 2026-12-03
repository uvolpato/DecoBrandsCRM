# Pacchetto h1 — Approvazione delle ore del lavoro già fatto (03/12/2026)

Modello: `deepseek/deepseek-v4-pro` (conti e totali del preventivo). **Esegui tu il lavoro**: non sei l'orchestratore,
non lanciare altre sessioni, non caricare la skill `fase`. Solo documentazione: niente codice.

## Decisione di Ugo (03/12/2026)
«Approva le ore»: **solo il lavoro già fatto**. Le stime del lavoro **non ancora iniziato** restano **da approvare**.

- **Si approvano**: tutte le attività F7-A0…F7-A37 di `piano-lavoro-crm.md` (compresa F7-A37 della selezione multipla,
  appena scritta dal pacchetto s1), **D1**, e i pacchetti di §10.3 (anagrafica come Integra, P0–P8) e §10.4 **solo se
  già eseguiti**. Per decidere «eseguito» guarda `git log --oneline` e i resoconti in `strumenti/opencode/resoconto-*.md`:
  approva solo se c'è un commit o un resoconto che lo consegna; nel dubbio lascia «da approvare» e scrivilo nel resoconto.
- **Restano da approvare**: §10.2 (bozza del ciclo con Integra), Distribuzione PD1–PD6 (D-244, non toccata) e ogni
  stima di lavoro non iniziato.

## Cosa fare
1. `piano-lavoro-crm.md`: per le voci approvate, «**da approvare**» → «**approvate da Ugo il 03/12/2026**» (titolo e riga
   *Ore*); le note di sezione che dicono «non entrano nei totali finché Ugo non le conferma» vanno corrette per quelle
   approvate. Ricalcola i **totali** (§3 e dove compaiono) includendo le ore approvate: controlla le somme due volte e
   riporta nel resoconto il totale prima e dopo, con l'elenco voce → ore.
2. `preventivo-crm-provvigioni.md`: stesso allineamento (voci, totali, eventuali importi = ore × tariffa già scritta nel
   documento; **non** cambiare tariffe). Se il preventivo non ha le voci F7, aggiungi un riepilogo «Attività aggiuntive
   approvate il 03/12/2026» con le ore e il totale.
3. `specifica-crm-provvigioni.md`: dove dice «ore da approvare» per voci ora approvate, aggiorna. Riga nel registro §19
   **D-256** (03/12/2026; ore del lavoro già fatto approvate, quelle del lavoro futuro restano da approvare; perché: il
   lavoro è consegnato e collaudato, le stime future dipendono da decisioni non ancora prese; chi: Ugo). Versione in
   testa alla spec e al piano.
4. `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Regole
- Niente codice, niente db, mai 192.168.239.49, niente commit/push, niente `cd`, `/tmp`, `&`; niente lettura di `.env`.
- Skill (strumento `skill`): `caveman`; caricala davvero.

## File ammessi
`piano-lavoro-crm.md`, `preventivo-crm-provvigioni.md`, `specifica-crm-provvigioni.md`, `prototipo-crm/specifica.html`,
`prototipo-crm/preventivo.html`, `strumenti/opencode/resoconto-h1-approva-ore.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-h1-approva-ore.md`: voci approvate con ore, voci lasciate da approvare e perché, totali
prima/dopo (piano e preventivo).
