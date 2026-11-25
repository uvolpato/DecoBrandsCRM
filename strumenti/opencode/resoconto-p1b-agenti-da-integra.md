# Resoconto `p1b-agenti-da-integra` — subagenti = agenti di Integra (D-225)

Riepilogo (≤10 righe): `agenti` e `subagenti` si fondono in `agenti` (nome/P.IVA sul soggetto, niente
campi descrittivi sul ruolo); si cancella `subagenti`; le colonne `subagente_id` restano (rinominarle
moltiplicava il diff). `ordini_fornitore_testata.agente_id` è stato **tolto** (coincideva col subagente
risolto da `interscambio`). `030` DIREZIONALE vale «nessun subagente» in un solo punto
(`CODICE_DIREZIONE` in `motore/dati.ts`). Sincronizzazione agenti in `integra.ts` (sola lettura dal
ponte). Backend e frontend in sola lettura (tolto il CRUD). Correzioni: doppio conteggio `c.nuovi` in
`applicaAgente`; corsa al teardown in `sistema.spec.ts`. **65 suite 0 KO, `tsc --noEmit` 0 in backend e
frontend.**

---

## 1. File toccati (`git status`)

Modificati: `app/backend/prisma/{schema.prisma,import-vecchio-crm.ts,ponte-prova.sql,ponte-prova.ts,seed/00-base.ts}`,
`app/backend/src/{app.module.ts,clienti.ts,documenti.ts,fornitori.ts,integra.ts,motore/dati.ts,pratiche.ts,soggetti.ts,storico.ts,subagenti.ts}`,
`app/backend/test/{analisi.spec.ts,bollettino-quota-db.spec.ts,carico-analisi.ts,carico-pratiche.ts,clienti.spec.ts,documenti-lettura.spec.ts,documenti-pratica.spec.ts,documenti-sostituiti.spec.ts,documenti.spec.ts,integra.spec.ts,numero-ordine-fornitore.spec.ts,ordine-aggiornato.spec.ts,primo-documento-conferma.spec.ts,proposta.spec.ts,registro-api.spec.ts,riconoscimento-furbo.spec.ts,riconosciuto-coerente.spec.ts,seed.spec.ts,storico.spec.ts,subagenti.spec.ts,svuota.ts,vincoli.spec.ts,sistema.spec.ts}`,
`app/frontend/{app/(app)/subagenti/VistaSubagenti.tsx,lib/entita.ts,lib/guida.ts}`,
`prototipo-alternativo/assets/guida.js`, `strumenti/crm-viste-integra.sql`.

Nuovi: `app/backend/prisma/migrations/20261125015335_agenti_da_integra/`, `app/backend/test/{direzione-030.spec.ts,subagente-prova.ts}`,
`strumenti/opencode/{p1b-agenti-da-integra.md,p1b-agenti-da-integra-correzioni-1.md}` (questo resoconto).

Non toccati (`grep subagenti` non ha richiesto modifiche: lavorano sulla mappa in memoria `S.subagenti`
del motore, non sulla tabella): `oggi.ts`, `analisi.ts`, `liquidazioni.ts`, `esporta-liquidazione.ts`,
`registro-api.ts`, `errori.filter.ts`.

## 2. Migrazione `20261125015335_agenti_da_integra`

- `agenti`: `id`, `soggetto_id` (NOT NULL, `@unique`), `codice` (`@unique`, `age_cod`), `agente_padre_id`
  (`age_agecod '--' → null`, auto-relazione `ON DELETE SET NULL`), `attivo`, `modificato_il`, `sincronizzato_il`.
  Tolti `nome`, `cognome`, `email`, `telefono`, `creato_il`.
- `subagenti` cancellata; `interscambio.subagente_id` e `provvigioni_eccezioni.subagente_id` ora puntano ad `agenti`.
- `ordini_fornitore_testata.agente_id` **eliminata**.
- In testa `TRUNCATE ... CASCADE` di sicurezza delle sole tabelle toccate (commento «D-225/D-228: si reimporta da Integra»).

## 3. Scelte

- **Nomi delle colonne**: `subagente_id` resta su `interscambio` e `provvigioni_eccezioni` (rinominarle
  moltiplicava il diff); nel dominio Rappresentanza la parola «subagente» rimane. La relation Prisma in
  `provvigioni_eccezioni` si chiama `agente`, in `interscambio` `subagente`.
- **`agente_id` della pratica**: **tolto**. Era ridondante: il subagente della pratica è già risolto
  dall'`interscambio` valido alla data dell'ordine (`nomeSubagente` in `documenti.ts`, join in `pratiche.ts`).
  Nessun uso reale dopo D-225.
- **Nome del subagente**: dal soggetto, un solo punto (`nomeAgente` in `motore/dati.ts`): persona =
  `nome cognome`, altrimenti `ragione_sociale`. Usato da backend e, nel dettaglio delle Pratiche, replicato
  in SQL con la stessa regola (`CASE WHEN cognome/nome … ELSE ragione_sociale`).

## 4. Come è trattato `030`

Un solo punto di verità `CODICE_DIREZIONE = '030'` (`motore/dati.ts`). In `componi`: `030` esce dalla mappa
`subagenti` pagabili e l'`interscambio` con `subagente_id = 030` viene mappato a `null` («nessun subagente»:
tutta la provvigione a Decobrands). Non compare nelle liquidazioni né nei report. Provato da
`direzione-030.spec.ts` (provvigione nulla al subagente, `prese`/`margine` tutte a Decobrands, assente dalla
liquidazione).

## 5. Gruppi jest ed esito (su `decobrands_test_p1b`)

| Gruppo | Suite | Esito |
|---|---|---|
| documenti, documenti-lettura, -pratica, -sostituiti, -lentezza | 5 | 136 ok (1 skip) |
| correzione | 1 | 6 ok |
| proposta | 1 | 82 ok |
| riconoscimento-furbo, riconosciuto-coerente | 2 | 25 ok |
| accesso, agenzia-senza-subagente, anagrafica-integra, analisi, avvio | 5 | 85 ok |
| bollettini, bollettino-quota-db, -quota, bollettino, carica-limite, casella | 6 | 58 ok |
| clienti, coda, direzione-030, eventi, fornitori, impostazioni | 6 | 94 ok |
| incassi, integra, lettore, lettura, liquidazioni | 8 | 143 ok (dopo fix, vedi §6) |
| motore, motore-volumi, numero-ordine-fornitore, oggi, ordine-aggiornato, percentuali, permessi | 7 | 111 ok |
| posta-modello, pratica-elimina-annulla, pratiche, primo-documento-conferma, profilo, raggruppamento-scaglioni(-db) | 7 | 98 ok |
| registro, registro-api, righe-nota-credito, rilettura-mirata, scaglioni-esatti(-db), scartati, sconto-medio | 8 | 67 ok |
| soggetti, storico, subagenti, superutente, utenti | 5 | 65 ok |
| valori-congelati(-db), versione, vincoli | 4 | 41 ok |
| seed | 1 | 9 ok |
| sistema (+sistema-dati) | 2 | 29 ok |

**Totale: 65 suite, 0 KO.** `tsc --noEmit`: 0 in backend e frontend.

## 6. Rilievi delle skill e correzioni

- **code-review / correttezza** — `applicaAgente` incrementava `c.nuovi` due volte (una per il soggetto,
  una per l'agente): per 3 agenti nuovi dava 6. **Corretto**: `c.nuovi` conta solo i nuovi agenti
  (`integra.ts`). La prova `integra.spec.ts` ora passa.
- **code-review** — `sistema.spec.ts` usciva con `ReferenceError … torn down`: la prova «prova lenta»
  lasciava in fuga `casella.esegui()` (giro vero, rete verso `imap.x`) oltre il teardown. **Corretto**:
  casella spenta in quella prova (la lentezza si prova con le sonde finte). Ora `sistema`/`seed` escono 0.
- **postgresql-code-review** — vedi §7 punto 1 (blast radius del `TRUNCATE CASCADE`): segnalato, non
  modificato (vedi sotto).
- **owasp-security** — nessun rilievo vero: il ponte è in sola lettura (D-100), le query sono
  parametrizzate (`leggi` con `$1`; Prisma per la scrittura), le rotte di sola lettura hanno
  `Richiede('dati.consulta')`, nessun segreto nel codice.
- **ponytail-review** — il diff è in massima parte **cancellazione** (CRUD subagenti, `AgentiController`,
  entità `agente` del frontend, `codiciPerRuolo`). Nessuna astrazione in più; `nomeAgente` è l'unico
  helper nuovo e ha un solo punto di verità. Niente da tagliare.

## 7. Punti critici per Ugo

1. **`TRUNCATE … CASCADE` della migrazione** tocca più del previsto: con l'FK vecchia
   `ordini_fornitore_testata.agente_id` ancora presente al momento del TRUNCATE, il `CASCADE` arriva a
   `ordini_fornitore_testata` (e figlie). Su un database **popolato** svuoterebbe le pratiche. Oggi è
   innocuo (D-228 svuota prima), ma se la migrazione girasse su un DB con pratiche reali sarebbe una
   perdita dati. Se vuoi, la rendo più chirurgica (niente `CASCADE`, elenco esplicito).
2. **`agenti.soggetto_id` è `@unique`**: ogni agente ha il suo soggetto, coerente con la fusione. Da
   ricordare se in futuro un soggetto dovrà avere più ruoli-agente.
3. Il **nome** del subagente nel dettaglio Pratiche è replicato in SQL (`pratiche.ts`) con la stessa
   regola di `nomeAgente`: due punti da tenere allineati (commento `// D-225` presente in entrambi).

## 8. Da documentare (spec §4, §19, guida, piano)

- Spec §4.2: tabella `agenti` fusa, `subagente_id → agenti`, `agente_id` della pratica tolto, `030` direzione.
- Spec §19: riga D-225 (già prevista) con le scelte fatte (nomi colonne, `agente_id` tolto, `CODICE_DIREZIONE`).
- Guida (pagina Subagenti): già aggiornata nel prototipo (`guida.js`) e nel frontend (`guida.ts`).
- Piano: attività P1b da chiudere (ore effettive, eventuale fix del punto critico §7.1 se richiesto).
