# Pacchetto `pd1-viste-articoli-giacenze` — viste di Integra per articoli e giacenze (Distribuzione)

Modello: DeepSeek V4 pro (Integra, SQL). Primo pacchetto della catena PD1 → PD2 → PD4 di
`piano-distribuzione.md` §4. In parallelo gira `d2-decisioni-distribuzione` (solo documentazione):
**non toccare** `specifica-*.md`, `piano-*.md`, `PRD-*.md`, `prototipo-*/**`, `app/frontend/**`.

## Decisioni di Ugo (25/11/2026) che valgono qui
- La Distribuzione **si fa** (supera D-08 per questa parte).
- **Giacenze direttamente dalla vista di Integra** (niente import da Excel come nella Gestione Ordini).
- Articoli: sola lettura da Integra (D-219, D-100).

## Leggi prima
- `piano-distribuzione.md` §1 (anagrafica articoli e giacenze della Gestione Ordini), §3, §4 riga PD1.
- `strumenti/integra-fdw.sql`, `strumenti/crm-viste-integra.sql` (come sono fatte oggi le viste
  `integra_v_clienti/fornitori/agenti/destinazioni` e le foreign table), `specifica-anagrafica-integra.md`
  (struttura verificata delle tabelle di Integra), `specifica-ciclo-decobrands.md` §6 (viste previste).
- Gestione Ordini (sola lettura): `strumenti/riferimenti/gestione-ordini/` — come legge articoli,
  codici, EAN, UM, famiglie, giacenze (`sql/`, `webapp/routes/`, `webapp/scripts/`).
- graphify: `graphify query "<domanda>"` prima di grep/letture; dopo le modifiche `graphify update .`.

## Compito
1. Nel ponte: foreign table di Integra che servono (`prodotti`, `classivoci`, `maginv`, … — usa le
   tabelle e i campi **già verificati** nei file sopra; se un campo non è verificato, scrivilo come
   «da verificare su Integra» e non inventarlo) e le viste `integra_v_articoli` (codice, codice2/EAN,
   descrizione, UM, famiglia/classe, fornitore abituale se c'è, attivo) e `integra_v_giacenze`
   (articolo, magazzino, quantità, data), con lo stesso stile, nomi e `GRANT SELECT` a `crm_lettura`
   delle viste esistenti. Listini e costi **solo se** i campi sono già verificati; altrimenti elenco
   «da verificare».
2. Ponte di prova (`decobrands_ponte_prova`, script `npm run ponte:prova` e `strumenti/prove/integra_prova.js`):
   stesse viste con dati finti (articoli generici, nessun dato vero), così PD2 può lavorare.
3. Backend: solo il **tipo** delle righe lette (es. `motore/integra.ts` o dove si leggono le altre viste)
   se serve per una prova di lettura; nessuna tabella nuova nel CRM (è PD2).
4. Comandi per Claude/Ugo per applicare le viste al **ponte vero** (in un blocco nel resoconto): Claude
   li esegue dopo, con copia di sicurezza. **Tu non tocchi il ponte vero né Integra.**

## Regole
- Integra vero (192.168.239.49) **mai**; ponte vero mai; `decobrands_db` mai. Solo `decobrands_ponte_prova` e `decobrands_test*`.
- Niente `cd`, niente `/tmp`, niente `&`, niente `.env` (URL con `grep` come `giro.sh`).
- Niente dati veri nei dati finti.

## Prove (0 KO)
Ponte di prova rifatto da zero con le viste nuove; una prova (jest o script) che legge
`integra_v_articoli` e `integra_v_giacenze` dal ponte di prova; regressione `npm test` delle prove che
usano il ponte (import, sincronizzazione).

## Skill (strumento `skill`)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-pd1-viste-articoli-giacenze.md`: file toccati, viste (colonne e origine
di ogni colonna in Integra), campi «da verificare», comandi per il ponte vero, prove. Riepilogo ≤ 8 righe.
