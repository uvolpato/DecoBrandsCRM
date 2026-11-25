# Resoconto `p1c-linee` — colonna `linea` (Rappresentanza / Distribuzione, D-226)

Riepilogo (≤10 righe): colonna `linea VARCHAR(20) NOT NULL DEFAULT 'rappresentanza'` con CHECK sulle 6
tabelle (`provvigioni_scaglioni`, `provvigioni_eccezioni`, `interscambio`, `ordini_fornitore_testata`,
`bollettini_testata`, `liquidazioni`), nessuna tabella nuova. Unicità e EXCLUDE dei periodi ora includono
`linea`. Codice adattato al minimo: `bollettini` e `liquidazioni` passano `linea` sulle unicità cambiate;
`motore/dati.ts` filtra scaglioni/eccezioni/interscambio per la linea della pratica o del bollettino (un
solo punto), con tipo `Linea` in un posto solo. Nessun selettore né API nuove. Prove: 4 casi nuovi (unicità
per linea su bollettini/liquidazioni, EXCLUDE interscambio per linea, scaglioni distribuzione esclusi dal
calcolo di Rappresentanza). **66 suite 0 KO, `tsc --noEmit` 0 backend e frontend.**

---

## 1. File toccati

- `app/backend/prisma/schema.prisma`: `linea` su 6 modelli; unicità `@@unique([fornitore_id, linea,
  sconto_min, valido_dal])` su `provvigioni_scaglioni`, `@@unique([fornitore_id, linea, mese, anno])` su
  `bollettini_testata`, `@@unique([linea, anno, trimestre])` su `liquidazioni`.
- `app/backend/prisma/migrations/20261125061740_linee/migration.sql` (nuova): colonne + CHECK + indici +
  rifacimento EXCLUDE (vedi §2).
- `app/backend/src/motore/dati.ts`: tipo `Linea` + `LINEA_RAPPRESENTANZA`; filtro `linea` in
  `caricaDatiPratica` e `caricaDatiBollettino`.
- `app/backend/src/bollettini.ts`, `app/backend/src/liquidazioni.ts`: unicità rinominate + `linea` su
  `findUnique`/`create`.
- `app/backend/test/vincoli.spec.ts`: 4 casi nuovi + nome indice scaglioni aggiornato.
- `app/backend/test/linee.spec.ts` (nuova): filtro linea nel calcolo.
- `app/backend/test/liquidazioni.spec.ts`, `app/backend/test/motore.spec.ts`: `anno_trimestre` →
  `linea_anno_trimestre`.

## 2. Migrazione (vincoli vecchi → nuovi)

- Colonne `linea VARCHAR(20) NOT NULL DEFAULT 'rappresentanza'` sulle 6 tabelle + 6 `CHECK (linea IN
  ('rappresentanza','distribuzione'))` (`<tabella>_linea_check`).
- Indici univoci: `bollettini_testata_fornitore_id_mese_anno_key` → `…_fornitore_id_linea_mese_anno_key`;
  `liquidazioni_anno_trimestre_key` → `liquidazioni_linea_anno_trimestre_key`;
  `provvigioni_scaglioni_fornitore_id_sconto_min_valido_dal_key` →
  `…_fornitore_id_linea_sconto_min_valido__key` (nome troncato da Prisma a 63 caratteri).
- EXCLUDE dei periodi rifatti con `linea`: `interscambio_cliente_periodo_excl` (cliente, fornitore, linea),
  `interscambio_codice_periodo_excl` (fornitore, codice, linea), `provvigioni_eccezioni_periodo_excl`
  (fornitore, subagente, sconto, linea).
- Applicata a `decobrands_test_p1c` (42 migrazioni), `migrate status` «up to date».

## 3. Punti del codice adattati

- `bollettini.ts carica`: `fornitore_id_linea_mese_anno` + `linea: LINEA_RAPPRESENTANZA` su controllo e
  creazione.
- `liquidazioni.ts chiudi`: `linea_anno_trimestre` + `linea: LINEA_RAPPRESENTANZA`.
- `motore/dati.ts`: filtro `linea` su agenti/scaglioni/eccezioni/interscambio/testate/bollettini in
  `caricaDatiPratica` e `caricaDatiBollettino` (la linea letta dalla pratica/bollettino). Le altre scritture
  (scaglioni, eccezioni, interscambio, testata) non toccano un'unicità via `findUnique`/`ON CONFLICT`: il
  `DEFAULT 'rappresentanza'` basta, nessuna modifica.

## 4. Prove

- `npx tsc --noEmit`: 0 in backend e frontend.
- Giro jest a gruppi su `decobrands_test_p1c`, 66 suite 0 KO:

| Gruppo | Suite | Esito |
|---|---|---|
| accesso, agenzia-senza-subagente, anagrafica-integra, analisi, avvio | 5 | 85 ok |
| bollettini, bollettino-quota-db, bollettino-quota, bollettino, carica-limite, casella | 6 | 58 ok |
| clienti, coda, correzione, direzione-030, documenti-lentezza | 5 | 61 ok (1 skip) |
| documenti-lettura, -pratica, -sostituiti, documenti, eventi, fornitori | 7 | 153 ok (1 skip) |
| impostazioni, incassi, integra, lettore, lettura, linee | 9 | 142 ok |
| liquidazioni, motore-volumi, motore, numero-ordine-fornitore, oggi, ordine-aggiornato | 6 | 97 ok |
| percentuali, permessi, posta-modello, pratica-elimina-annulla, pratiche, primo-documento-conferma, profilo | 7 | 114 ok |
| righe-nota-credito, rilettura-mirata, scaglioni-esatti-db, scaglioni-esatti, scartati, sconto-medio | 6 | 46 ok |
| raggruppamento-scaglioni-db, riconoscimento-furbo | 2 | 25 ok |
| registro, registro-api | 2 | 21 ok |
| proposta | 1 | 82 ok |
| riconoscimento-furbo, riconosciuto-coerente, raggruppamento-scaglioni | 4 | 48 ok |
| soggetti, storico, subagenti, superutente, utenti, valori-congelati-db, valori-congelati, versione | 8 | 75 ok |
| seed, sistema, sistema-dati | 3 | 38 ok |
| vincoli, linee | 2 | 36 ok |

Prove nuove (vincoli.spec.ts + linee.spec.ts): due bollettini stesso fornitore/mese su linee diverse ammessi
(uguale linea → errore); due liquidazioni stesso trimestre su linee diverse ammesse; scaglioni
`distribuzione` dello stesso fornitore non entrano nel calcolo di una pratica di Rappresentanza
(`caricaDatiPratica` restituisce solo la % rappresentanza); interscambio stesso cliente/fornitore con
periodi sovrapposti su linee diverse ammesso (stessa linea → `interscambio_cliente_periodo_excl`); linea
fuori dai valori → CHECK.

## 5. Rilievi delle skill

- **postgresql-code-review** — nessun rilievo vero: CHECK e EXCLUDE coerenti con lo stile esistente;
  btree_gist già usato per `varchar` (`codice_cliente_fornitore`); il nome indice troncato
  (`…_valido__key`) è il troncamento standard di Prisma a 63 caratteri, coerente tra schema e migration.
- **code-review** — nessun problema critico: filtro applicato in un solo punto e coerente su tutte le
  query collegate; linea a insieme chiuso (CHECK + unione TS), nessuna injection (Prisma parametrizzato).
- **ponytail-review** — Lean: il diff è quasi tutto colonna+filtri; `Linea`/`LINEA_RAPPRESENTANZA` è il
  punto unico richiesto, nessuna astrazione in più. `net: 0 linee` da tagliare.

## 6. Punti critici per Ugo

1. **`caricaDati` (caricamento pieno) non filtra per linea**: `oggi`, `analisi` e la chiusura delle
   liquidazioni (`liquidazioni.ts chiudi`, che usa `caricaDati`) leggono **tutte** le righe senza filtro
   `linea`; idem `ultimaChiusura` (SQL su `liquidazioni` senza `linea`). Oggi è innocuo (esiste solo
   Rappresentanza), ma appena P3/P4 introducono il selettore linea queste vanno rese linea-aware. È la
   semplificazione esplicita del pacchetto («il minimo perché tutto funzioni come oggi»).
2. **Nome indice troncato**: `provvigioni_scaglioni_fornitore_id_linea_sconto_min_valido__key` (63 char):
   chi scrive SQL a mano o test su questo vincolo deve usare il nome troncato (già così in `vincoli.spec.ts`).
3. **`riconoscimento-furbo` sensibile all'ordine** (pre-esistente, non introdotta qui): se `proposta`
   gira prima nella stessa sessione jest, `riconoscimento-furbo` fallisce (17 test) — `proposta` lascia un
   handle aperto (`Force exiting Jest`) e impiega ~240 s. Nei gruppi standard (con `riconosciuto-coerente`
   o dopo `registro`/`raggruppamento-scaglioni`) passa sempre. Verificato con `--forceExit`: non dipende
   da questo pacchetto.

## 7. Da documentare

- Spec §4.2/§19: colonna `linea` sulle 6 tabelle, unicità ed EXCLUDE con linea (D-226 già prevista; il
  codice è quello descritto in `specifica-anagrafica-integra.md` §1.1).
- Piano: pacchetto P1c da chiudere (schema + migrazione + minimo codice); le ore restano da approvare.
- Nessuna pagina/guida nuova: il selettore linea arriva in P4.
