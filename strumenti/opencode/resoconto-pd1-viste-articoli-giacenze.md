# Resoconto — pacchetto `pd1-viste-articoli-giacenze`

Modello: DeepSeek V4 pro (Integra, SQL). Pacchetto preparatorio (PD1): viste di Integra per articoli
e giacenze (Distribuzione, D-219, D-100). **Nessuna tabella nuova nel CRM** (è PD2), nessuna
scrittura su Integra né sul ponte vero. Skill caricate: `postgresql-code-review`, `owasp-security`
(v. sotto), `code-review`, `ponytail-review`, `caveman`.

## File toccati

| File | Cosa |
|---|---|
| `strumenti/crm-viste-integra.sql` | + viste `integra_v_articoli` e `integra_v_giacenze`, grant a `crm_lettura`/`decobrands` |
| `app/backend/prisma/ponte-prova.sql` | + tabelle finte `integra_v_articoli` e `integra_v_giacenze` (stesse colonne delle viste) |
| `app/backend/prisma/ponte-prova.ts` | + seed finto (3 articoli, 3 giacenze, nessun dato vero) e grant |
| `app/backend/src/integra.ts` | + tipi `RigaArticolo` e `RigaGiacenza` (solo lettura, nessuna sincronizzazione) |
| `app/backend/test/pd1-articoli-giacenze.spec.ts` | nuova prova di lettura delle due viste dal ponte |

`integra-fdw.sql` **non cambia**: `prodotti`, `classivoci`, `maginv`, `maginvt`, `listest`, `listini`
sono già fra le 17 foreign table importate (limite `LIMIT TO` esistente).

## Viste: colonne e origine in Integra

### `integra_v_articoli`

| Colonna | Origine in Integra | Stato |
|---|---|---|
| `codice` | `prodotti.pro_cod` | verificato (codice anagrafica, la chiave; dal parser XLSX della Gestione Ordini) |
| `codice2` | `prodotti.pro_cod2` (EAN / codice esterno) | verificato (idem) |
| `descrizione` | `prodotti.prodescr` | **da verificare: `prodescr` o `pro_descr`** (i due parser GO usano entrambi) |
| `um` | `prodotti.pro_umicod` | verificato (idem) |
| `famiglia` | — | **da verificare**: tabella `classivoci` (la GO non ha famiglie) |
| `fornitore_abituale` | — | **da verificare** (non c'è nella GO) |
| `attivo` | — | **da verificare**: probabile `pro_obsoleto = 0` (convenzione delle altre tabelle) |

### `integra_v_giacenze`

**Tutte le colonne sono da verificare**: `maginv`/`maginvt` non sono mai state lette per colonna.
| Colonna | Origine presunta | Stato |
|---|---|---|
| `articolo` | codice articolo in `maginv` | **da verificare** |
| `magazzino` | deposito | **da verificare** |
| `quantita` | disponibile | **da verificare** (la GO legge `wmat_disponibile`/`wmat_esistenza` dall'XLSX) |
| `data` | data aggiornamento | **da verificare** |

Per non inventare nomi di colonna, nel file le colonne non verificate sono `NULL::tipo` con commento
«DA VERIFICARE» (giacenze: vista vuota con `WHERE false`, forma stabile per PD2/PD3). Il ponte di
prova invece le popola a piacere, così PD2 lavora subito.

## Campi «da verificare» (elenco)

1. `prodotti`: nome esatto della descrizione (`prodescr` o `pro_descr`); tipo di `pro_cod` (se
   `char(n)` va trimato).
2. Famiglia/classe: `classivoci` (quali colonne, quale legame con `prodotti`).
3. Fornitore abituale dell'articolo: esiste su `prodotti` o altrove?
4. Attivo/obsoleto: `pro_obsoleto`?
5. Giacenze: colonne vere di `maginv`/`maginvt` (codice, deposito, disponibile, data).
6. Listini (`listest`/`listini`) e costi: **non esposti** (campi non verificati); restano in elenco
   come previsto da `piano-distribuzione.md` §3.2.

## Comandi per il ponte vero (li esegue Claude/Ugo, con copia di sicurezza)

```bash
# 0. Solo lettura: colonne vere di Integra per completare le viste (niente modifiche)
psql -U postgres -d decobrands_db -p 5433 -c \
  "SELECT table_name, column_name, data_type FROM information_schema.columns
   WHERE table_schema='integra' AND table_name IN ('prodotti','classivoci','maginv','maginvt','listest','listini')
   ORDER BY table_name, ordinal_position;"

# 1. Copia di sicurezza delle viste attuali (si rifanno da zero se serve)
pg_dump -U postgres -d decobrands_db -p 5433 --schema-only \
  --table='public.integra_v_*' -f "backup-integra-viste-$(date +%F).sql"

# 2. Dopo aver sostituito le colonne «DA VERIFICARE» con quelle vere: applica (idempotente,
#    ricrea le 6 viste e i grant; le foreign table integra.* esistono già)
psql -U postgres -d decobrands_db -p 5433 -f strumenti/crm-viste-integra.sql
```

Non tocca `integra-fdw.sql` (foreign table già importate) né Integra (solo `SELECT`).

## Prove (0 KO)

- `npm run ponte:prova` → ricrea `decobrands_ponte_prova` da zero con le due viste nuove
  (3 articoli + 3 giacenze finte).
- `npx jest test/pd1-articoli-giacenze.spec.ts` → **3 passati** (lettura `integra_v_articoli`,
  `integra_v_giacenze`, forma colonne).
- Regressione delle prove che usano il ponte: `integra.spec.ts` 26, `importa-integra.spec.ts` +
  `anagrafica-integra.spec.ts` 32, `proposta.spec.ts` 82, `impostazioni.spec.ts` +
  `documenti-lentezza.spec.ts` 24 (1 skip), `documenti.spec.ts` 70, `sistema.spec.ts` 22 → **0 KO**.

## Riepilogo

- Viste `integra_v_articoli` (codice, codice2/EAN, descrizione, UM + famiglia/fornitore/attivo
  «da verificare») e `integra_v_giacenze` (articolo, magazzino, quantità, data, tutte «da
  verificare») aggiunte a `crm-viste-integra.sql`, con grant a `crm_lettura`.
- Foreign table già presenti: `integra-fdw.sql` invariato.
- Ponte di prova esteso (tabelle + seed finto, nessun dato vero); tipi `RigaArticolo`/`RigaGiacenza`
  nel backend; nessuna tabella nuova nel CRM.
- Prova nuova + regressione ponte: 0 KO.
- Listini/costi non esposti (campi non verificati): restano da verificare su Integra.
- Comandi per il ponte vero nel blocco sopra; da eseguire **dopo** la verifica delle colonne.
