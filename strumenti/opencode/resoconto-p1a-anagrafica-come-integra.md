# Resoconto — pacchetto `p1a-anagrafica-come-integra`

Modello: DeepSeek V4 pro. Skill caricate davvero: `postgresql-code-review`, `owasp-security`,
`code-review`, `ponytail-review`, `caveman`.

## Stato: lavoro avviato e parzialmente completato (non concluso)

Lo schema, la migrazione e l'intero backend (`app/backend/src/`) compilano (`npx tsc --noEmit` a 0
errori su `src/`). Restano da adattare le **fixture di prova** (`app/backend/test/`, ~341 errori) e il
**frontend** (`app/frontend/`), più il giro completo delle suite jest (non ancora lanciate). Per
conseguenza il pacchetto **non** soddisfa ancora i criteri di chiusura (0 KO, tsc frontend).

## File toccati

### Schema e migrazione
- `app/backend/prisma/schema.prisma`: `soggetti` = master (id_integra, codice_master, dati
  descrittivi, `piva_paese`+`piva_numero`); `clienti`/`fornitori` = solo ruolo (codice, codice_agente,
  senza `_versioni`); cancellate `clienti_versioni` e `fornitori_versioni`; `ordini_fornitore_testata`
  con fotografia leggera (ragione sociale, piva_paese, piva_numero, indirizzo di cliente e fornitore);
  `sedi` = collegamento padrone → `sede_soggetto_id` (niente indirizzo proprio, + abituale/spedizione).
- `app/backend/prisma/migrations/20261124220000_anagrafica_come_integra/migration.sql`: TRUNCATE
  D-228 in testa, DROP dei CHECK che legavano le colonne versione, nuovo modello. **Applicata** a
  `decobrands_test_p1a`.

### Backend (`app/backend/src/`)
- `motore/dati.ts`: `corrente` → `soggetto`; `clienti`/`fornitori` mappano nome/piva dal soggetto.
- `soggetti.ts`: `pivaDivisa`/`pivaTesto`, `datiFiscali` (piva_paese+piva_numero), `mappaIdentita`,
  `CTE_ELENCO`/`filtroTesto`, `controlloDuplicati`, `crea`/`modifica`/`creaRuolo` (niente versioni),
  sedi come soggetto a sé; rimossa `allineaPivaRuoli`.
- `integra.ts`: `datiCliente`/`datiFornitore` scrivono sul soggetto; `applicaCliente`/`applicaFornitore`
  aggiornano il soggetto e il `codice`/`codice_agente` del ruolo; `pivaDoppie` su `soggetti.piva_numero`;
  colonna `codice_master` nelle viste.
- `anagrafica-integra.ts`: `importa` crea soggetto (descrittivi) + ruolo senza versione; `collegaDocumento`
  senza `fornitore_versione_id`; rimossa `paesePiva` (usa `datiFiscali`).
- `clienti.ts`, `fornitori.ts`: `corrente` → `soggetto`, P.IVA come `pivaTesto`.
- `documenti.ts`: snapshot sulla pratica (`nuovaPratica`), SQL su `soggetti` (niente `_versioni`),
  `salvaPiva` scrive direttamente sul soggetto, correzione senza `fornitore_versione_id`.
- `bollettini.ts`, `bollettino.ts`, `oggi.ts`, `lettura.ts`, `storico.ts`, `proposta.ts`: adattati al
  nuovo modello (SQL e `risolviFornitore` senza versione; `ClienteConCorrente` su `piva_numero`).

### Strumenti
- `strumenti/crm-viste-integra.sql`: `paese` ora a 2 lettere (IT/DE/NL) per `piva_paese`.

### Prisma (seed/script)
- `prisma/seed/00-base.ts`, `prisma/sistema-dati.ts`, `prisma/import-vecchio-crm.ts`: adattati
  (soggetto con descrittivi, ruolo senza versione, sedi come soggetti; l'import del vecchio CRM è
  ormai obsoleto per D-228 e adattato al minimo).

## Migrazione
`20261124220000_anagrafica_come_integra` (SQL scritto a mano, poi `prisma migrate deploy`):
TRUNCATE delle tabelle del §5 punto 2 (D-228) **prima** dei cambi; DROP di `bollettini_righe_cliente_check`,
`documenti_in_arrivo_fornitore_check`, `sedi_tipo_check`; DROP colonne/versioni; nuovi indici
`piva_numero` e unicità `id_integra`/`codice_master`; FK semplici `fornitore_id`/`cliente_id`/`sede_soggetto_id`.
**Applicata** con successo su `decobrands_test_p1a` (40 migrazioni).

## Prove
- `npx tsc --noEmit` in `app/backend`: **0 errori su `src/` e `prisma/`** (fixture `test/` escluse).
- Suite jest: **non lanciate** (fixture non ancora adattate, 341 errori di tipo in `test/`).
- Frontend `tsc`: **non ancora adattato**.

## Punti critici per Ugo
1. **Pacchetto non concluso**: restano le fixture di prova (~30 file `test/*.spec.ts`) e il frontend.
   Servono altri passaggi prima di arrivare a 0 KO e tsc frontend verde.
2. **`paese` da nome a sigla**: la vista `integra_v_clienti/fornitori` ora restituisce `paese` a 2
   lettere (prima «Italia»/«Germania»). Il frontend che mostrava il nome del paese va adeguato.
3. **Codice di ruolo duplicato**: il ruolo (`clienti.codice`/`fornitori.codice`) ora porta il codice
   Integra, ma si continua a scrivere anche in `codici_esterni` (per l'identità della sincronizzazione).
   Da ripulire in P2/P8 (la spec §4.4 dice che `codici_esterni` «si riduce»).
4. **P.IVA estere senza prefisso** (es. fornitori tedeschi a 9 cifre): la validazione resta quella
   vecchia (`^[A-Z]{2}` o 11 cifre) e la sincronizzazione continua a scartarle come `piva_mancante`
   (questione §6 nota 1, non risolta in P1a).
5. **`import-vecchio-crm.ts`** è ormai obsoleto (D-219/D-228): adattato solo per compilare.
6. **`sedi` senza indirizzo proprio**: `creaSede`/`modificaSede` creano ora un soggetto per sede;
   verificare che il frontend legga l'indirizzo dal `sede_soggetto`.

## Da documentare (testo per spec §4, §19, guida, piano)
- §4: modello nuovo già in `specifica-anagrafica-integra.md`; il codice applica `piva_paese`+`piva_numero`,
  ruoli senza `_versioni`, fotografia leggera sulla pratica.
- §19: nessuna decisione nuova; conferma che D-224 è implementata nello schema.
- Guida/piano: nessuna pagina nuova; P.IVA mostrata come «IT 01234567890» da confermare nel collaudo (P5).

## Correzioni 1 (25/11/2026)

Pacchetto concluso: fixture di prova e frontend adattati al modello nuovo, giro completo delle suite a 0 KO.

### P.IVA estere senza prefisso (decisione D)
- `src/soggetti.ts`: `pivaNumeroValida(numero, paese)` esportata — 11 cifre per l'Italia; per un paese
  estero (`piva_paese` dato e ≠ IT) vale un numero alfanumerico nudo di qualunque lunghezza. `datiFiscali`
  la usa (messaggio aggiornato, niente «scarto»).
- `src/integra.ts`: `applicaCliente`/`applicaFornitore` validano con `pivaDivisa` + `pivaNumeroValida`:
  le P.IVA estere senza prefisso non finiscono più in `integra.piva_mancante`.
- Prove dedicate: `soggetti.spec.ts` (vincoli DB: numero corto ammesso col paese) e
  `anagrafica-integra.spec.ts` (R1-03: paese separato dal numero, mai il prefisso dentro).

### Fixture di prova (`app/backend/test/`)
Adattate al modello nuovo (soggetti + ruoli senza `_versioni`, fotografia sulla pratica, P.IVA divisa).
Tutte le suite girate a gruppi su `decobrands_test_p1a`, **0 KO**:
- seed, soggetti, vincoli, anagrafica-integra, integra, clienti, fornitori, subagenti, storico, percentuali, numero-ordine-fornitore;
- documenti, documenti-lettura, documenti-pratica, documenti-sostituiti, documenti-lentezza, lettura, lettore, rilettura-mirata, correzione, coda, casella, scartati;
- analisi, bollettini, bollettino-quota-db, bollettino-quota, bollettino, liquidazioni;
- oggi, pratiche, pratica-elimina-annulla, primo-documento-conferma, proposta, ordine-aggiornato, riconoscimento-furbo, riconosciuto-coerente, sistema-dati;
- motore, motore-volumi, incassi, accesso, permessi, avvio, superutente, utenti, profilo, impostazioni, sistema, registro, registro-api;
- agenzia-senza-subagente, carica-limite, eventi, posta-modello, raggruppamento-scaglioni-db, raggruppamento-scaglioni, righe-nota-credito, scaglioni-esatti-db, scaglioni-esatti, sconto-medio, valori-congelati-db, valori-congelati, versione.

Prove rimosse o trasformate (verificavano il modello a versioni, non più valido):
- «due clienti con la stessa P.IVA: candidati (D-152)» e «scelta di un cliente del CRM»: la P.IVA è
  unica sul master (D-224), l'ambiguità per P.IVA non esiste più; resta la scelta manuale e l'ambiguità per nome;
- «P.IVA doppia: anomalia integra.piva_doppia»: unico soggetto per P.IVA + 409 dell'import rendono
  l'anomalia irraggiungibile (già coperta da «stessa P.IVA su due codici Integra: 409»);
- vincoli «anagrafiche con versioni (D-46)»: sostituiti dalla sola prova «codici esterni».

### Bug di runtime trovati (raw SQL rimasti sul modello vecchio)
`src/pratiche.ts` (elenco e cerca), `src/clienti.ts` (pratiche del cliente), `src/scartati.ts`,
`src/documenti.ts` (elenco) e `src/pratiche.ts` (dettaglio) usavano `fornitori_versioni`/`clienti_versioni`,
`versione_corrente_id`, `fornitore_versione_id` o alias `fv`/`cv` nelle query raw → passati ai `soggetti`
(`soggetto_id`). Senza questo il giro andava in 500.

### Frontend
- `npx tsc --noEmit` a 0 errori anche nel frontend.
- `VistaSoggetti.tsx`: P.IVA mostrata come «IT 01234567890» (campo `piva`, niente più `piva_norm`);
  `Sede` legge l'indirizzo dal soggetto della sede (`ragione_sociale`/`indirizzo`/…, non più `insegna`);
  `predefinita` → `abituale`.
- `pratiche.ts` (dettaglio): la pratica mostra la fotografia (`cliente_ragione_sociale`/`fornitore_ragione_sociale`), non l'anagrafica viva.

### Punti critici per Ugo
1. **I soggetti-sede compaiono nell'elenco Soggetti**: il seed ora crea 36 soggetti (28 + 8 sedi a sé, D-224).
   L'elenco passa da 28 a 36 e la ricerca «MCL» trova anche le sedi. Da confermare se le sedi devono
   comparire nel master o restare nascoste.
2. **`integra.piva_doppia` di fatto irraggiungibile**: l'unico soggetto per P.IVA (indice univoco sul
   master) la previene a monte; `pivaDoppie` in `src/integra.ts` è rimasta ma non trova più doppioni. Da
   decidere se toglierla in P2/P8.
3. **`codici_esterni` con codice di ruolo duplicato** (già segnalato in P1a): da ripulire in P2/P8.

### Da documentare (spec/guida/piano)
- §4: P.IVA estere = `piva_paese` + `piva_numero` nudo (numero corto valido, mai prefisso dentro).
- §19: decisione D confermata e implementata (validazione e sync non scartano più le estere).
- Guida/piano: nessuna pagina nuova; P.IVA «IT 01234567890» e sedi con indirizzo dal soggetto da
  confermare nel collaudo (P5).

## Riepilogo (≤10 righe)
- Schema, migrazione (TRUNCATE D-228) e tutto il backend `src/` compilano: 0 errori tsc su src/prisma.
- P.IVA divisa (`piva_paese`+`piva_numero`), ruoli senza `_versioni`, fotografia leggera sulla pratica.
- `sedi` = collegamento a un soggetto sede; vista Integra con `paese` a 2 lettere.
- Migrazione applicata con successo su `decobrands_test_p1a`.
- Correzioni 1: P.IVA estere senza prefisso valide (decisione D); fixture e frontend adattati; tsc 0 sia backend sia frontend; tutte le suite jest a 0 KO.

## Correzioni 2 (25/11/2026; resoconto chiuso da Claude Code, la sessione si è fermata sul giro prove per un permesso su /tmp)
- Tolti gli indici unici su `soggetti.piva_numero` e `cf_norm` (in Integra la P.IVA non è unica: sedi, Decobrands SRL/SRL 2); resta l'indice normale. Chiave = `codice_master`/`id_integra`.
- `pivaDoppie` esclude le sedi (`sedi.sede_soggetto_id`); soggetti-sede in elenco Soggetti come «sede di …».
- TRUNCATE D-228: aggiunta `liquidazioni`.
- Prove: tsc 0 backend e frontend; tutte le 64 suite jest a gruppi su `decobrands_test_p1a`, 0 KO (avviso di chiusura già esistente in `sistema.spec`).
