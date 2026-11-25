# Resoconto — pacchetto `pd1b-viste-articoli-colonne-vere`

Modello: DeepSeek V4 pro (Integra, SQL). Completate le viste `integra_v_articoli` e
`integra_v_giacenze` con le colonne vere (dati letti in sola lettura su `decobrands_db` via
foreign table; **nessuna scrittura** su `decobrands_db` né su Integra). Skill caricate:
`postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## File toccati

| File | Cosa |
|---|---|
| `strumenti/crm-viste-integra.sql` | viste `integra_v_articoli` e `integra_v_giacenze` riempite con le colonne vere |
| (nessun altro) | colonne invariate → ponte di prova, `integra.ts`, prove: nessun cambiamento |

## `integra_v_articoli` — colonne e origine

| Colonna | Origine in Integra | Stato |
|---|---|---|
| `codice` | `prodotti.pro_cod` (varchar 30) | verificato |
| `codice2` | `prodotti.pro_cod2` (EAN) | verificato; 523 vuoti → NULL |
| `descrizione` | `prodotti.pro_descr` | **risolto**: è `pro_descr`, NON `prodescr` (come ipotizzava PD1) |
| `um` | `prodotti.pro_umicod` (char 8 → `trim`) | verificato |
| `famiglia` | `classivoci.clv_descr` via `pro_cldcod03`/`pro_clvcod03` (classe **GRF**) | **da verificare** (v. sotto) |
| `fornitore_abituale` | `cliazi.cla_codstr` (cla_tipo='F') via `pro_clatipofa='F'` → `pro_clacodfa` | **da verificare** (v. sotto) |
| `attivo` | `pro_obsoleto = 0 AND pro_stato = 'ine'` | **da verificare** (v. sotto) |

Filtri: `azi_cdazi = '001'` e `pro_cod <> '--'` (riga segnaposto di Integra, codice vuoto).

## `integra_v_giacenze` — colonne e origine

| Colonna | Origine in Integra | Stato |
|---|---|---|
| `articolo` | `prodotti.pro_cod` via `maginv.mai_proid` | verificato |
| `magazzino` | `maginvt.mah_cod` via `maginv.mai_mahid` | verificato (2 magazzini) |
| `quantita` | `maginv.mai_esistenza` | **esistenza, NON il disponibile netto** (v. sotto) |
| `data` | `maginv.mai_dtvar` (fallback `mai_dtins`) | `mai_dtvar` è NULL su 4853 righe → si usa `mai_dtins` |

Filtro: `azi_cdazi = '001'` e `mai_obsoleto = 0`.

## Scelte «da verificare con Ugo»

1. **Famiglia = GRF, non slot01.** Il pacchetto ipotizzava `pro_cldcod01` (slot01), ma i dati
   dicono che lo slot 01 è `GRM` («gruppo merceologico», 5 prodotti) e lo slot 02 è `GRU`
   («gruppo», 1 prodotto); la classificazione reale è lo **slot03 = GRF** («gruppo famiglia»,
   5 famiglie + `--`), usata da 5018 articoli. Ho mappato `famiglia` su GRF. Confermare che
   «famiglia» = GRF (linea/marca) e non GRM (merceologico) — per l'Analisi PD5 conta di più GRF.
2. **Fornitore abituale = `pro_clatipofa`/`pro_clacodfa`, non `pro_clatipo`/`pro_clacod`.** Il
   pacchetto ipotizzava `pro_clatipo='F'`, ma `pro_clatipo` è tutto `-`; il campo reale è
   `pro_clatipofa` (`F` solo su 4 articoli) con `pro_clacodfa` → `cliazi.cla_cod` (tipo F),
   risolto a `cla_codstr`. Ho aggiunto il vincolo `pro_clatipofa='F'` al join.
3. **Attivo = `pro_stato='ine'`.** Solo 2 valori presenti: `ine` (in esercizio) e `''` (segnaposto).
   `pro_esistenza` (0/1) NON è «attivo»: i 4 articoli con `pro_esistenza=0` sono servizi
   (`SPBANCA`, `SPBOLLO`, `SPTRAS`) comunque attivi. `pro_dtblocco`/`pro_dtfinblocco` usati solo
   dalla riga segnaposto (`0001-01-01`): nessun articolo realmente bloccato. Se in futuro compaiono
   altri stati o blocchi veri, va rivista.
4. **Giacenze: `maginv`/`maginvt` sono il magazzino INVENTARIO, non la giacenza viva.** Le 2
   «testate» sono inventari (`mah_descr` = «INV_311225», «INVENTARIO 14/07/26»), con `mai_stato`
   N/C/R e `mai_esistenza=0` per 5071 righe. Il **disponibile netto** che la Gestione Ordini legge
   dall'XLSX «Esportazione valorizzata magazzino» (`wmat_disponibile`/`wmat_esistenza`) sta in
   **un'altra tabella non importata** (probabile `magart`/vista `wmagart`). Per D-233 «giacenze dalla
   vista» va deciso: (a) usare `mai_esistenza` com'è ora, oppure (b) importare la tabella della
   giacenza viva (cambio di `integra-fdw.sql`, fuori da questo pacchetto).
5. **Famiglie mancanti:** 3388 articoli (8406−5018) hanno `pro_cldcod03` vuoto → `famiglia` NULL
   (dato incompleto in Integra, non un errore della vista).

## Conteggi reali (azienda `001`, solo lettura)

| Dato | Valore |
|---|---|
| Articoli totali (`pro_cod <> '--'`) | 8406 |
| Articoli attivi | 8406 |
| Con famiglia GRF valorizzata | 5018 |
| Con fornitore abituale (`pro_clatipofa='F'`) | 4 |
| Righe giacenza (`mai_obsoleto=0`) | 6412 |
| Righe giacenza con quantità ≠ 0 | 1341 |

## Comandi per il ponte vero (li esegue Claude/Ugo, con copia di sicurezza)

```bash
# copia di sicurezza delle viste attuali
pg_dump -U postgres -d decobrands_db -p 5433 --schema-only \
  --table='public.integra_v_*' -f "backup-integra-viste-$(date +%F).sql"

# applica le 6 viste (idempotente: DROP+CREATE+grant)
psql -U postgres -d decobrands_db -p 5433 -f strumenti/crm-viste-integra.sql

# verifica veloce (sola lettura)
psql -U postgres -d decobrands_db -p 5433 -c "SELECT count(*) FROM public.integra_v_articoli;"
psql -U postgres -d decobrands_db -p 5433 -c "SELECT count(*) FROM public.integra_v_giacenze;"
```

Non tocca `integra-fdw.sql` (foreign table già importate) né Integra.

## Prove (0 KO)

- Verifica locale della sintassi e del risultato delle due viste su un database di prova usa-e-getta
  (`decobrands_test_pd1b`, schema `integra` finto con le colonne usate): articoli (descrizione/UM
  trimmate, famiglia da GRF, fornitore solo con `clatipofa='F'`, segnaposto escluso) e giacenze
  (riga obsoleta esclusa, `data` fallback su `dtins`) → corrette. Database cancellato.
- `npx jest test/pd1-articoli-giacenze.spec.ts` → **3 passati**.
- Regressione ponte: `integra.spec.ts` **26**, `importa-integra.spec.ts` + `anagrafica-integra.spec.ts`
  **33** → **0 KO**.

## Da documentare (dopo conferma di Ugo sui punti 1–4)

Aggiornare `schema-db-integra.md` con la semantica di `prodotti` (descrizione, UM, classi GRM/GRU/GRF,
`pro_clatipofa`), di `classivoci` e di `maginv`/`maginvt` (inventario, `mai_stato`). Non fatto qui:
il pacchetto non ammette quel file e le scelte sono ancora aperte.

## Riepilogo

- Viste riempite con colonne vere: articoli da `prodotti` (`pro_descr` confermato, UM trimmata,
  famiglia da GRF, fornitore da `pro_clatipofa`→`cliazi`, attivo `pro_stato='ine'`).
- Giacenze da `maginv`/`maginvt` (esistenza per magazzino), con 4 punti aperti per Ugo
  (famiglia GRF vs GRM, fornitore da `pro_clatipofa`, attivo, e soprattutto: `maginv` è inventario,
  il disponibile vivo sta in una tabella non importata).
- Conteggi: 8406 articoli (tutti attivi), 6412 righe giacenza (1341 con quantità ≠ 0).
- Prove: 3+26+33 = 62 verdi, 0 KO; SQL validato su DB di prova.
- Ponte di prova e tipi `RigaArticolo`/`RigaGiacenza` invariati (colonne uguali).
- Comandi per il ponte vero nel blocco sopra, da eseguire dopo le conferme.
