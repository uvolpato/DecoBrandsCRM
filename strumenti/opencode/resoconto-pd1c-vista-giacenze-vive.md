# Resoconto — pacchetto `pd1c-vista-giacenze-vive`

Modello: DeepSeek V4 pro (Integra, SQL). Segue `pd1b` (commit `28a677f`). La vista `integra_v_giacenze`
ora legge la **giacenza viva** di Integra (`wmagart`), non più l'inventario (`maginv`/`maginvt`).
Skill caricate: `postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Tabella trovata: `wmagart`

`wmagart` (base table, 40 colonne) è la tabella «valorizzata» da cui la Gestione Ordini esporta
l'XLSX «Esportazione valorizzata magazzino» (`wmat_esistenza`/`wmat_disponibile`). Verificato sui dati:
`magart` (base) non ha quantità (solo il legame articolo↔magazzino), `maginvt`/`maginv` sono l'inventario.

## Colonna vista → origine in Integra

| Colonna | Origine | Stato |
|---|---|---|
| `articolo` | `prodotti.pro_cod` via `wmagart.wmar_proid` | verificato |
| `magazzino` | `wmagart.wmar_magcod` (`trim`) | verificato (codice; `NULL` = giacenza senza magazzino, v. sotto) |
| `quantita` | `sum(wmagart.wmar_esistenza)` (esistenza viva) | verificato |
| `disponibile` | `sum(wmar_esistenza) − sum(wmar_cimpe)` (impegnato) | **Integra non lo precalcola** → calcolato |
| `data` | `max(wmar_dtins + ora + minuti)` (elaborazione situazione) | **da verificare** (v. sotto) |

Filtro giacenza viva: `wmar_tipodata = 'S'` (situazione) e `wmar_data = '9999-12-31'` (sentinella
«senza data fine» = situazione corrente). Aggregazione per articolo+magazzino (somma su
variante/lotto/conto/ubicazione; senza aggregazione ci sarebbero 2370 righe con duplicati).

## Scelte da verificare con Ugo

1. **`wmar_cimpe` = impegnato.** Disponibile = esistenza − impegnato. La prova dati: articolo con
   esistenza 0 e `wmar_cimpe` 128 → disponibile −128 (più venduto che disponibile), coerente.
   «impegnato» è la lettura più ragionevole di `cimpe`; non c'è un campo `disponibile` precalcolato.
2. **`wmar_data = '9999-12-31'` = situazione corrente.** `wmagart` tiene una serie storica per
   articolo (snapshot giornalieri, proiezioni a fine mese/anno e la sentinella 9999-12-31 «corrente»).
   Su `wmagart` il totale esistenze alla sentinella è 117891 contro 89281 dell'inventario `maginv`.
3. **`wmar_magcod` NULL (441 articoli, esistenza 63233).** C'è un solo magazzino fisico (`001`
   «Principale», 1017 articoli, esistenza 54658); le righe con `wmar_magcod` NULL (clatipo/clacod
   nulli) sono giacenza «senza magazzino» e valgono più della metà del totale. Da capire se sono
   conto deposito/altro e come mostrarle (oggi compaiono con `magazzino = NULL`).
4. **`data` = data di elaborazione, non di fotografia.** `wmar_dtins` varia per articolo (da feb a
   ott 2026): la vista espone il massimo per articolo+magazzino. Se serve una «data giacenza»
   uniforme, va definita con Ugo.
5. **`wmar_tipodata='S'` esclude 'R'** (rotazione/riordino, righe a quantità zero): solo 'S' è
   giacenza. Confermato sui dati.

## Conteggi (azienda `001`, sola lettura)

| Dato | Valore |
|---|---|
| Righe giacenza viva (aggregate, articolo×magazzino) | 1458 |
| Articoli con giacenza | 1053 |
| Articoli con disponibile > 0 | 503 |
| Articoli con esistenza > 0 | 525 |
| Magazzini | 2 (`001` + NULL) |
| Totale esistenza / disponibile | 117891 / 86104 |

Confronto con l'inventario `maginv` (vista precedente): 6412 righe, 5227 articoli, esistenza 89281
(1341 righe ≠ 0, 970 articoli). **Molto diverso**: l'inventario è uno snapshot di conteggio con
esistenza per lo più 0, la giacenza viva è l'effettivo (1053 articoli, ~5× meno righe, valori reali).

## File toccati

| File | Cosa |
|---|---|
| `strumenti/integra-fdw.sql` | + `wmagart` nell'`IMPORT FOREIGN SCHEMA … LIMIT TO` |
| `strumenti/crm-viste-integra.sql` | vista `integra_v_giacenze` riscritta sulla giacenza viva |
| `app/backend/src/integra.ts` | `RigaGiacenza` + `disponibile` |
| `app/backend/prisma/ponte-prova.sql` / `ponte-prova.ts` | + colonna `disponibile` e seed |
| `app/backend/test/pd1-articoli-giacenze.spec.ts` | prova aggiornata con `disponibile` |

## Comandi per applicare su `decobrands_db` (li esegue Claude/Ugo, con copia di sicurezza)

```bash
# copia di sicurezza delle viste attuali
pg_dump -U postgres -d decobrands_db -p 5433 --schema-only \
  --table='public.integra_v_*' -f "backup-integra-viste-$(date +%F).sql"

# 1. foreign table nuova (wmagart): rilancio idempotente (ricrea server+schema+foreign table)
#    NB: DROP SCHEMA integra CASCADE fa cadere anche le viste → rifare subito il punto 2
psql -U postgres -d decobrands_db -p 5433 -f strumenti/integra-fdw.sql

# 2. ricrea le 6 viste (idempotente: DROP+CREATE+grant)
psql -U postgres -d decobrands_db -p 5433 -f strumenti/crm-viste-integra.sql

# 3. verifica veloce (sola lettura)
psql -U postgres -d decobrands_db -p 5433 -c "SELECT count(*), count(DISTINCT articolo) FROM public.integra_v_giacenze;"
```

In sviluppo il ponte è su `localhost:5432` (la FDW punta già a Integra remoto); in esercizio la porta è `5433`.

## Prove (0 KO)

- Vista validata su un database usa-e-getta `decobrands_prova_pd1c` (FDW verso Integra reale, foreign
  table `wmagart`+`prodotti`, vista creata e interrogata, poi database **cancellato**): 1458 righe,
  1053 articoli, `disponibile`/`data` corretti. Nessuna scrittura su `decobrands_db` né su Integra.
- `npx jest test/pd1-articoli-giacenze.spec.ts` → **3 passati, 0 KO**.
- Regressione ponte (`integra.spec.ts`, `importa-integra.spec.ts`, `anagrafica-integra.spec.ts`):
  **non rilanciata** — un altro processo tiene il blocco su `decobrands_test` (parallelo). Le prove
  non toccano `integra_v_giacenze` (grep: solo `pd1-articoli-giacenze.spec.ts` e `integrate.ts`),
  quindi la modifica è isolata.

## Riepilogo

- Giaccenza viva = `wmagart` (`wmar_esistenza` esistenza, `wmar_cimpe` impegnato, `wmar_data='9999-12-31'`
  = corrente, `wmar_tipodata='S'`); vista riscritta con `disponibile` = esistenza − impegnato, aggregata
  per articolo+magazzino.
- Conteggi: 1458 righe, 1053 articoli, 503 con disponibile > 0, 2 magazzini (`001` + NULL).
- 5 scelte da confermare con Ugo (impegnato, sentinella 9999-12-31, magazzino NULL, `data`, tipodata).
- `wmagart` aggiunto a `integra-fdw.sql`; tipo, ponte di prova e prova PD1 aggiornati; prova PD1 0 KO.
- Comandi per il ponte vero nel blocco sopra.
