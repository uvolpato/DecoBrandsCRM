# Pacchetto `d1-piano-distribuzione` — cosa abbiamo e cosa manca per la Distribuzione, rispetto alla Gestione Ordini

Modello: DeepSeek V4 pro. **Solo analisi e documento**: nessun codice, nessuna migrazione.

## Perché (Ugo, 25/11/2026)
Nella linea **Distribuzione** (D-226) Decobrands compra e rivende: se si importa un documento per la
Distribuzione, **ogni articolo deve essere in anagrafica**, quindi serve l'**anagrafica articoli** (da
Integra, D-219). La **Gestione Ordini** (programma già in uso a Decobrands) ha già questi concetti:
vanno **replicati** nel CRM per la Distribuzione, non reinventati. Alcune cose il CRM le fa già, e
meglio: ad esempio, all'importazione, il **confronto fra documento e lettura** (il nostro è migliore).

## Materiale
- **Gestione Ordini** (copia in sola lettura, solo codice e specifiche):
  `strumenti/riferimenti/gestione-ordini/` — `specifica-app-gestione-ordini.md`, `webapp/` (Node/Express:
  `routes/`, `views/`, `static/`, `scripts/`, `server.js`, `db.js`), `sql/` (schema e migrazioni),
  `n8n/` (flussi di import da email e da file). Non è indicizzata da graphify: leggi i file.
- **CRM**: `specifica-crm-provvigioni.md` (§17 vendita diretta, §19 D-219…D-230),
  `specifica-ciclo-decobrands.md` (ciclo Decobrands con Integra al centro), `specifica-anagrafica-integra.md`,
  `specifica-automazione-llm.md`, `PRD-crm-provvigioni.md`, prototipo `prototipo-alternativo/assets/viste-vendita.js`,
  `motore-vendita.js`, `esporta-integra.js` (vendita diretta spenta), app `app/backend/src/**`,
  `app/backend/prisma/schema.prisma`, `app/frontend/**`.
  graphify: `graphify query "<domanda>"` per il CRM prima di grep/letture.

## Compito
Scrivi `piano-distribuzione.md` nella radice, in italiano semplice:
1. **Mappa della Gestione Ordini**: per ogni funzione (import ordini da email/file, lettura e controllo,
   anagrafica articoli con alias/codici fornitore/kit, clienti, listini e prezzi, giacenze, stati
   dell'ordine, esportazione verso Integra, utenti e permessi, notifiche, …) cosa fa, con quali tabelle e
   file (`percorso:riga`).
2. **Tabella di confronto** funzione per funzione: *Gestione Ordini* | *CRM oggi (app vera, non solo
   prototipo)* | *stato* (c'è ed è meglio / c'è uguale / c'è solo nel prototipo o nella spec / manca) |
   *note*. Esempio già noto: confronto documento ↔ lettura all'importazione = c'è ed è meglio nel CRM
   (spiega perché, con i file).
3. **Anagrafica articoli** in dettaglio: da dove viene (viste di Integra — D-219, D-32 database ponte;
   cosa esiste già nel ponte e cosa no), codici del fornitore e alias, kit, unità, articoli non trovati
   all'import (cosa fa la Gestione Ordini, cosa proponi), legame con le linee (D-226).
4. **Piano a pacchetti** per la Distribuzione: per ognuno scopo, dipendenze, file/tabelle, ore stimate
   **da approvare**, modello (V4 pro per Integra/SQL/soldi, Flash per il resto). In testa i pacchetti che
   sbloccano «importo un documento di Distribuzione con articoli in anagrafica».
5. **Decisioni aperte per Ugo** (numerate, una riga ciascuna, con la tua raccomandazione): ciò che
   contrasta con decisioni del §19 (es. D-08 vendita spenta, D-29 CRM staccato dalla Gestione Ordini,
   D-100 Integra in sola lettura, D-102/D-219) va segnalato qui, non deciso.

Non copiare codice della Gestione Ordini nel CRM (stack diverso, D-29): replica i **concetti**.
Niente dati di clienti nel documento (nomi di esempio generici).

## Regole
Niente `cd`, niente `/tmp`, niente `&`, niente `.env`. Nessuna scrittura su database; Integra vero mai.
Non toccare `specifica-crm-provvigioni.md` né `piano-lavoro-crm.md`: le decisioni le prende Ugo dopo.

## Skill (strumento `skill`)
`prd-development` (struttura), `caveman` (risposte).

## Resoconto
Il documento stesso; in chat riepilogo ≤ 8 righe: quante funzioni, quante mancano, primi 3 pacchetti, ore totali.
