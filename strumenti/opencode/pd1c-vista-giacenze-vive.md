# Pacchetto `pd1c-vista-giacenze-vive` — la vista delle giacenze legge la giacenza viva di Integra

Modello: DeepSeek V4 pro (Integra, SQL). Segue `pd1b` (commit `28a677f`).

## Richiesta di Ugo (25/11/2026)
«Crea una vista per le giacenze.» Scelta (b) del resoconto PD1b: `integra_v_giacenze` non deve leggere
`maginv`/`maginvt` (sono **inventari**: «INV_311225», «INVENTARIO 14/07/26»), ma la **giacenza viva**:
esistenza e disponibile per articolo e magazzino, quella che la Gestione Ordini legge dall'XLSX
«Esportazione valorizzata magazzino» (`wmat_esistenza`, `wmat_disponibile`; vedi
`strumenti/riferimenti/gestione-ordini/`). D-233: giacenze direttamente dalla vista, niente copia nel CRM.

## Compito
1. **Trova la tabella** (o le tabelle) di Integra con la giacenza viva. Oggi non è fra le foreign table
   importate (`strumenti/integra-fdw.sql`, schema `integra` di `decobrands_db`). Candidati: `magart`,
   `wmagart`, tabelle `mag*`/`*giac*`/`*dispo*`. Per vedere cosa esiste in Integra usa il server
   `postgres_fdw` già definito: crea foreign table **in un database usa-e-getta** (es. `decobrands_prova_pd1c`,
   creato e poi cancellato, come hai fatto in PD1b) con `IMPORT FOREIGN SCHEMA … LIMIT TO (...)` o una
   foreign table su `information_schema.tables/columns` di Integra. Solo lettura verso Integra.
2. **Aggiungi la tabella** a `strumenti/integra-fdw.sql` (stesso stile delle altre, `LIMIT TO`).
3. **Riscrivi `integra_v_giacenze`** in `strumenti/crm-viste-integra.sql` sulla giacenza viva: colonne
   attuali della vista + `disponibile` (esistenza − impegnato, se Integra lo ha già calcolato usalo),
   azienda `001`, `trim` sui `char`. Se la forma cambia, aggiorna `integra.ts` (tipo `RigaGiacenza`),
   ponte di prova (`prisma/ponte-prova.*`) e la prova PD1.
4. Conteggi (solo numeri, niente nomi): righe, articoli con disponibile > 0, magazzini. Confronto a campione
   con `maginv` per dire se l'inventario era molto diverso.
5. Comandi per applicare su `decobrands_db` (foreign table + vista): li esegue Claude Code con la copia.

## Regole
Integra: **solo SELECT**, mai scritture. `decobrands_db`: **nessuna scrittura** (né DDL): le prove DDL solo nel
db usa-e-getta, poi cancellato. URL con `grep` dal `.env` come `giro.sh`. Niente `cd`, `/tmp`, `&`.
Niente `next dev`; non toccare 8001/8002. Nessun dato vero nel resoconto oltre a conteggi e codici.
`graphify update .` dopo.

## Prove
Prova PD1 (`pd1-articoli-giacenze.spec.ts`) e prove che usano il ponte, 0 KO.

## Skill (strumento `skill`)
`postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-pd1c-vista-giacenze-vive.md`: tabella trovata, colonne → origine, scelte da
verificare con Ugo, conteggi, comandi. Riepilogo ≤ 6 righe.
