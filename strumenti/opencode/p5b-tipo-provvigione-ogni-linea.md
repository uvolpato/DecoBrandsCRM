# Pacchetto `p5b-tipo-provvigione-ogni-linea` — il tipo di provvigione si blocca con una chiusura di qualsiasi linea (D-226)

Modello: DeepSeek V4 pro (soldi e chiusure). Solo backend. Parte dal commit `08a873e`.

## Il problema (da `resoconto-p3-backend-linee.md` §7)
`fornitori.modifica`, quando cambia `tipo_provvigione` (fatturato/maturato), chiama
`ultimaChiusura(tx, id)` senza linea: il default è Rappresentanza. `tipo_provvigione` è **del
fornitore**, non della linea: una liquidazione già chiusa solo in Distribuzione oggi **non** blocca il
cambio, e il cambio riscriverebbe a ritroso il calcolo di un periodo chiuso.

## Compito
1. Il controllo guarda la chiusura più recente **di tutte le linee** del fornitore (o di tutte le
   chiusure, secondo come è fatta `ultimaChiusura`: leggila prima). Cambio minimo: un parametro o una
   query senza filtro di linea, senza toccare gli altri chiamanti di `ultimaChiusura` (trova tutti i
   chiamanti con graphify/grep e scrivi nel resoconto perché restano per linea).
2. Messaggio d'errore invariato, o che dica la linea della chiusura che blocca.
3. Commento breve `// D-226 §19: tipo_provvigione è del fornitore, vale ogni linea`.

## Regole
- V13: la lettura del blocco resta nella stessa transazione della scrittura (com'è oggi), con il
  blocco della riga se già c'è.
- Niente migrazioni. Permessi invariati.
- Niente `cd`, niente `/tmp`, niente `&`, niente `.env` (URL con `grep`); mai `decobrands_db`, mai
  8001/8002, Integra vero mai. graphify: `graphify query` prima di grep/letture, `graphify update .` dopo.

## Prove (0 KO)
`npm test` nel backend (db `decobrands_test`, già migrato): prova nuova — chiusura solo in
Distribuzione → il cambio di `tipo_provvigione` è rifiutato; nessuna chiusura → passa; chiusura in
Rappresentanza → rifiutato come prima. Più la regressione delle prove su fornitori e linee.

## Skill (strumento `skill`)
`owasp-security`, `code-review`, `ponytail-review`, `postgresql-code-review` (se tocchi SQL), `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p5b-tipo-provvigione-ogni-linea.md`: file toccati, chiamanti di
`ultimaChiusura` e perché restano così, prove con esiti, rilievi delle skill. Riepilogo ≤ 6 righe.
