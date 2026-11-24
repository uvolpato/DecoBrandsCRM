# Pacchetto `anagrafica-come-integra` — verifica della struttura di Integra e progetto del nuovo modello

**Solo lettura e documentazione. Nessuna modifica a `app/`, nessuna migrazione, nessuna scrittura su
alcun database.** Modello: DeepSeek V4 pro (Integra, modello dati, soldi).

## Decisioni di Ugo del 24/11/2026 (da registrare nella proposta)

1. **Integra regna**: il CRM si adatta alla **codifica di Integra** per soggetti, clienti, fornitori
   e agenti. Si ricostruisce la struttura anagrafica del CRM ricalcando quella di Integra (D-219).
2. **Sedi**: in Integra ogni sede (destinazione) può essere un cliente a sé, con un **codice del
   fornitore** diverso (es. il codice cliente che Gries dà a quella sede, K-11036). Va verificato come
   Integra le tiene e si copia la struttura.
3. **Partita IVA**: come in Integra, **prefisso del paese separato dal numero** (es. `IT` +
   `01234567890`).
4. **Subagenti = agenti di Integra** (`agenti`): non si gestiscono più a mano nel CRM (cambia D-07).
5. **Si svuota** e si reimporta solo da Integra: soggetti, clienti, fornitori, pratiche, documenti,
   bollettini, liquidazioni, percentuali di provvigione, subagenti. **Si tengono** utenti e
   impostazioni. (Lo svuotamento **non** si fa in questo pacchetto: qui si prepara solo il piano.)
6. In arrivo (non progettare ora, ma lasciare spazio): ogni fornitore avrà il predefinito «il primo
   documento è già la conferma» (D-223 da registrare); e due **linee**, *Rappresentanza* e
   *Distribuzione*, con percentuali di provvigione per linea (dettagli ancora da Ugo).

## Compito

### A. Verifica sui dati veri (solo `SELECT`)
Leggi prima `schema-db-integra.md` (tutto) e `strumenti/crm-viste-integra.sql`. Poi verifica sulle
foreign table `integra.*` (in `decobrands_db`, schema `integra`, via FDW) e sulle viste
`public.integra_v_*`, **solo con `SELECT`**, con poche righe (`LIMIT`) e conteggi:
- `clienti` (master): chiavi, partita IVA (`cli_piva`) e paese (`cli_stacod`): come sono scritti
  prefisso e numero? Ci sono P.IVA con il prefisso dentro il campo? Codice fiscale?
- `cliazi` (ruoli C/F, attenzione: `A` = articoli): codici, legame al master, campi dell'agente.
- `destinazioni`: com'è legata al cliente, ha un codice proprio? È un «cliente a sé» o una sede del
  cliente? Quante per cliente? Dove sta (se c'è) un **codice del fornitore** per sede o per cliente
  (cerca anche in altre foreign table importate; elenca le 17 con le colonne)?
- `agenti`: codici, gerarchia (`age_agecod`), legame con `clienti`, azienda `001`/`002`.
- Quali dati di oggi del CRM (`interscambio.codice_cliente_fornitore` o simile, sedi, recapiti,
  persone) **non** esistono in Integra.

Come collegarti (mai leggere `.env`, mai stampare l'indirizzo): workdir `app/backend`,
`psql "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" -c "SELECT ..."`. Ogni comando deve essere un solo
`SELECT` (o `\d`). **Vietati** `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `ALTER`, `CREATE`, `DROP`,
qualunque funzione che scriva, e ogni collegamento diretto a 192.168.239.49. Se psql non c'è, usa
`node -e` con `pg` dalla cartella `app/backend`, con le stesse regole.

### B. Inventario del CRM di oggi
Da `app/backend/prisma/schema.prisma` e `graphify query`: tabelle anagrafiche (`soggetti`, `sedi`,
`recapiti`, `persone`, `fatturazione`, `clienti`, `fornitori`, `subagenti`, `agenti`, `interscambio`,
`*_versioni`, `*_storico`, `codici_esterni`, `alias_letti`, `provvigioni_*`) e chi le usa (servizi
backend, pagine frontend: solo elenco dei file, con `graphify`/`grep`).

### C. Proposta del nuovo modello: nuovo documento `specifica-anagrafica-integra.md`
1. Struttura di Integra verificata (con i numeri trovati), in tabelle chiare.
2. Nuovo modello del CRM che la ricalca: tabelle, campi (P.IVA divisa: `piva_paese`, `piva_numero`),
   chiavi = codici di Integra, ruoli cliente/fornitore/agente, sedi/destinazioni, codice del fornitore
   per sede (dove si tiene, visto che in Integra c'è o non c'è).
3. Cosa resta, cosa cambia, cosa si cancella dello schema di oggi; impatto (file backend e frontend da
   toccare), in tabella.
4. **Piano di svuotamento e reimportazione** (da eseguire dopo, da Claude Code con copia `pg_dump`
   prima): ordine delle tabelle da svuotare (punto 5 delle decisioni), cosa si tiene, import da
   Integra, controlli dopo l'import (conteggi attesi).
5. Pacchetti di lavoro successivi proposti (migrazione, backend, frontend, import), con modello e ore
   **da approvare**.
6. Domande aperte per Ugo, numerate (tutto ciò che la verifica non chiarisce).

## File ammessi
`specifica-anagrafica-integra.md` (nuovo), `strumenti/opencode/resoconto-anagrafica-come-integra.md`
(nuovo). **Nient'altro**: niente spec, piano, `CLAUDE.md`, `app/`, prototipo (le decisioni nel §19 le
registra un pacchetto successivo dopo l'approvazione di Ugo).

## Regole
- Italiano semplice e conciso. V12 (calcoli sul backend), V13 (una transazione), D-100 (Integra sola
  lettura) valgono anche nel disegno.
- Niente `cd`, niente `/tmp` o cartelle fuori dal progetto, niente `&`, niente lettura di `.env`,
  niente commit né push, niente porte 8001/8002.
- Skill da caricare davvero con lo strumento `skill`: `postgresql-code-review` (modello dati),
  `system-design`, `ponytail-review` (sulla proposta: niente tabelle inutili), `caveman`.

## Resoconto
`strumenti/opencode/resoconto-anagrafica-come-integra.md`: query lanciate (solo testo SQL), cosa hai
trovato, file scritti, domande aperte. Rispondi con un riepilogo di massimo 10 righe.
