# Pacchetto m1f — documentazione di M1 (tabella mandanti, D-243)

Modello: `deepseek/deepseek-flash`. Il codice è fatto e committato (`e00d04c`, `a046fae`). Leggi le sezioni
«Da documentare» di `strumenti/opencode/resoconto-m1ab-mandanti-backend.md` (§6, §7),
`resoconto-m1c-mandanti-frontend.md` e `resoconto-m1d-mandanti-prove-browser.md` (§7).

## Compito
1. `specifica-crm-provvigioni.md`: versione in testa +0.01 con riassunto; §19 D-243 (stato: fatto, dove nel codice),
   riga *Perché* in §7.4 e nella sezione della pagina Mandanti (ex Fornitori: elenco, Aggiungi/Togli mandante, scheda);
   D-152 aggiornata (la ricerca a mano del mandante non interroga più Integra; il mandante non riconosciuto ma
   cliente di Integra → «Cliente di Integra non ancora mandante»). La Distribuzione resta sospesa (D-244).
2. `piano-lavoro-crm.md`: M1 → M1a/b/c/d fatte (data 30/11/2026); aperti: PDF di app_analisi (serve LibreOffice
   sulla macchina di collaudo), `storico.ts` ancora su `interscambio_storico.fornitore_id` (da riallineare con
   l'import dello storico).
3. `specifica-anagrafica-integra.md` §4.9: stato «fatto»; in `decobrands_db` (30/11) i mandanti sono Gasper 03266,
   Ing's 03265, Gries 03635, Arte 03177, Packara 03176 (maturato); scaglioni da inserire dalla pagina Mandanti.
4. `strumenti/regole-interfaccia.md`: una riga se c'è una regola nuova (es. pulsante assente, non disabilitato, per
   chi non ha il permesso).
5. Lancia `python3 strumenti/genera-pagine-doc.py` (se `python3` manca usa
   `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe`).

## Regole
Solo documenti, niente codice. Italiano semplice e conciso. Niente commit/push, niente `cd`, `/tmp`, `&`. Skill: `caveman`.

## File ammessi
`specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`, `specifica-anagrafica-integra.md`,
`strumenti/regole-interfaccia.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-m1f-documentazione-mandanti.md` (nuovo).
