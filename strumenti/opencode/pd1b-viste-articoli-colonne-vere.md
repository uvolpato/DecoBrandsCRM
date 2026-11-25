# Pacchetto `pd1b-viste-articoli-colonne-vere` — completare le viste di articoli e giacenze con le colonne vere

Modello: DeepSeek V4 pro (Integra, SQL). Segue `pd1-viste-articoli-giacenze` (commit `99acf40`), che ha
lasciato `integra_v_articoli` e `integra_v_giacenze` con `WHERE false` perché i campi non erano verificati.

## Le colonne ci sono già
Le foreign table di Integra sono nello schema `integra` di `decobrands_db` (vedi `strumenti/integra-fdw.sql`).
Claude Code ha letto `information_schema.columns` (solo metadati):
- `integra.prodotti` (165 colonne): `azi_cdazi, pro_id, pro_cod, pro_descr, pro_clatipo, pro_clacod,
  pro_umicod, pro_tipo, pro_esistenza, pro_cod1, pro_cod2, pro_stato, pro_dtblocco, pro_dtfinblocco,
  pro_cldcod01…, pro_clvcod01…, …`
- `integra.classivoci`: `azi_cdazi, cld_cod, clv_cod, clv_descr, clv_obsoleto, …`
- `integra.maginv`: `azi_cdazi, mai_id, mai_mahid, mai_proid, mai_varid, mai_lotid, mai_ubica,
  mai_esistenza, mai_stato, mai_obsoleto, mai_dtvar, …`
- `integra.maginvt`: `azi_cdazi, mah_id, mah_cod, mah_descr, mah_magcod, mah_data, mah_obsoleto, …`
Rileggi tu l'elenco completo con la stessa query (solo `information_schema`).

## Compito
1. Riempi le due viste in `strumenti/crm-viste-integra.sql` con le colonne vere (azienda `001` come le
   altre viste; `trim` sui `char`; famiglia dalla classe `pro_cldcod01/pro_clvcod01` ↔ `classivoci` se è
   quella giusta; fornitore abituale da `pro_clatipo/pro_clacod` se `clatipo = 'F'`; attivo da
   `pro_stato`/blocco/obsoleto). Ogni scelta incerta: commento `-- da verificare con Ugo` e una riga nel resoconto.
2. Puoi leggere **pochi dati veri** per capire i campi (es. `SELECT … FROM integra.prodotti LIMIT 20`,
   `SELECT DISTINCT pro_stato …`, conteggi): **solo `SELECT`** su `decobrands_db` (URL con `grep` come
   `giro.sh`). Se le foreign table non rispondono (Integra non raggiungibile), fermati sulle scelte che
   richiedono dati e scrivilo. **Nessun dato vero nel resoconto** oltre a conteggi e valori di codice
   (stati, tipi), niente nomi di clienti/articoli.
3. Ponte di prova: le tabelle finte con le stesse colonne delle viste (se cambiano).
4. Comandi per applicare le viste al ponte vero (Claude, con copia di sicurezza).

## Regole
Nessuna scrittura su `decobrands_db` né su Integra. Niente `cd`, `/tmp`, `&`. Niente `next dev`; non
toccare 8001/8002. `graphify update .` dopo.

## Prove
`npm test` della prova PD1 e delle prove che usano il ponte, 0 KO.

## Skill (strumento `skill`)
`postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-pd1b-viste-articoli-colonne-vere.md`: colonne → origine, scelte da
verificare, conteggi (articoli, attivi, giacenze), comandi. Riepilogo ≤ 6 righe.
