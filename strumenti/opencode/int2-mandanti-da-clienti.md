# Pacchetto int2 — Rappresentanza: i mandanti sono clienti di Integra (analisi e proposta, 30/11/2026)

Modello: `deepseek/deepseek-v4-pro`. **Niente codice in questo pacchetto**: analisi d'impatto + proposta + documenti.
Il codice lo fa un pacchetto successivo, dopo l'approvazione di Ugo.

## Il fatto (Ugo, 30/11/2026)
Le aziende per cui Decobrands fa da agente (i **mandanti**: Gasper, Ing's, Gries, Arte, Packara, …) — quelle che
mandano i bollettini e sono intestatarie degli ordini che gestiamo — in Integra sono censite **fra i clienti**
(azienda 001), perché Decobrands emette a loro la **fattura di vendita delle provvigioni**. Vedi
`strumenti/opencode/resoconto-int1-verifiche-integra.md` §A.2: Gries, Arte, Packara sono solo clienti; Gasper e
Ing's hanno anche una scheda fornitore (master diverso, stessa P.IVA) usata per gli acquisti.

Indicazione di Ugo:
- **Rappresentanza**: il flag «abilitato alla Rappresentanza» (oggi `fornitori.abilitato_rappresentanza`, D-236) va
  **spostato o replicato sui clienti** di Integra; i clienti abilitati compaiono nella schermata dei **Bollettini**;
  quando arriva un documento, il mandante si cerca **fra i clienti abilitati**, non fra i fornitori.
- **Distribuzione**: gli ordini arrivano **dai clienti** e gli articoli sono in anagrafica (Integra): resta il modello
  attuale (fornitori di Integra per gli acquisti, `abilitato_distribuzione`).

## Compito A — analisi d'impatto (sola lettura)
Prima `graphify query "fornitori abilitato_rappresentanza mandante"` e simili; poi leggi solo le righe indicate.
Elenca tutti i punti che usano il ruolo `fornitori` per la Rappresentanza: schema Prisma (FK da pratiche,
bollettini, documenti, scaglioni, eccezioni, interscambio/agenzie, codici_fornitore), sincronizzazione da Integra
(D-230, viste `integra_v_fornitori`/`integra_v_clienti`), riconoscimento del documento (`proposta.ts`, `documenti.ts`,
lettura OCR: P.IVA/ragione sociale dell'intestatario), `fornitoreAbilitato` in `motore/dati.ts`, bollettini, oggi,
liquidazioni, Analisi, pagine `fornitori`, `entita.ts`, prove (jest e `strumenti/prove/app_*.py`).
Conta anche sul db di prova `decobrands_test` (sola lettura, `PGOPTIONS="-c default_transaction_read_only=on"`,
URL con grep da `app/backend/.env` sostituendo il nome del db) quanti fornitori abilitati ci sono e come sono legati.
Sul db vero `decobrands_db` solo `SELECT` con la stessa opzione: quanti `fornitori` abilitati alla Rappresentanza e se
il loro soggetto (P.IVA) esiste anche come **cliente** Integra (via `integra_v_clienti`); elenco con esito.

## Compito B — proposta (2 alternative, una consigliata)
Valuta almeno:
1. **Il ruolo `fornitori` del CRM resta come «scheda del mandante»** (impostazioni: giorno bollettino, tipo
   provvigione, scaglioni, …; tutte le FK invariate), ma per la Rappresentanza nasce/si lega **dal cliente** di
   Integra: il flag si mette sul cliente (o si sceglie il cliente in Bollettini/Fornitori) e crea/aggancia la scheda
   sullo stesso soggetto. Il riconoscimento dei documenti cerca fra i clienti abilitati.
2. **Il flag e le impostazioni si spostano su `clienti`** (FK delle pratiche/bollettini verso `clienti`): più pulito
   ma migrazione pesante.
Per ognuna: modifiche allo schema (migrazione **additiva**, nessuna perdita di dati), cosa succede ai casi
Gasper/Ing's (master fornitore ≠ master cliente, stessa P.IVA → D-227/D-229), sincronizzazione, riconoscimento,
interfaccia (Bollettini, Fornitori → nome della pagina? «Mandanti»?), prove da cambiare, rischi, **ore**.
Rispetta V12 (tutto nel backend), V13 (una transazione), D-100 (Integra sola lettura), D-226 (due linee).

## Compito C — documenti
- `specifica-crm-provvigioni.md` §19: nuova decisione **D-243** in stato **«proposta, da approvare»** (fatto di
  Ugo, perché, alternativa consigliata); aggiorna la riga *Perché* di D-236 con il rimando. Versione **9.22**.
- `specifica-anagrafica-integra.md`: sezione su mandanti = clienti di Integra.
- `piano-lavoro-crm.md`: attività con ore **da approvare**.
- `strumenti/opencode/criticita.md`: riga con le domande ancora aperte.
- Lancia `python strumenti/genera-pagine-doc.py`.

## File ammessi
`specifica-crm-provvigioni.md`, `specifica-anagrafica-integra.md`, `piano-lavoro-crm.md`,
`strumenti/opencode/criticita.md`, pagine generate, `strumenti/opencode/resoconto-int2-mandanti-da-clienti.md` (nuovo).
Vietati: codice di `app/`, prove, `.env` (solo grep della riga), scritture su qualunque database, porte 8001/8002,
collegamenti diretti a 192.168.239.49.

## Regole
Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd`, niente `/tmp`, niente `&`. Italiano semplice e
conciso; il perché accompagna sempre il cosa. Skill (strumento `skill`): `caveman`, `postgresql-code-review`
(per la migrazione proposta).

## Resoconto
`strumenti/opencode/resoconto-int2-mandanti-da-clienti.md`: elenco dei punti toccati (file:riga), dati contati, le
alternative con pro/contro/ore, la consigliata, domande per Ugo/Matteo.
