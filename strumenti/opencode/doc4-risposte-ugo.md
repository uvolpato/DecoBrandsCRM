# Pacchetto doc4 — risposte di Ugo/Matteo del 29/11/2026 (seguito di doc3) e colonne di Integra per «Gestione» e «Fornitori»

Modello: `deepseek/deepseek-flash` (documentazione + ricerca nei file locali; **niente accesso a Integra**, la VPN manca).

## Risposte (alle domande aperte di doc3, `resoconto-doc3-risposte-matteo.md`)
1. **Sollecito**: va **al cliente**, con il **subagente in copia**. Chiude il dubbio di D-237 («al fornitore» era un refuso).
2. **Email del cliente**: si **configura in Integra** e il CRM **usa quella** (sola lettura, D-100). Il CRM non tiene un'email sua.
3. **Modalità di pagamento** (da dove si legge, cosa diventa `giorni_incasso`): **aperta**; servono **esempi presi da
   Integra da girare a Laura** (contabilità) → si fa quando torna la VPN. Annotalo come attività in attesa.
4. **Articoli e giacenze**: un articolo da gestire a magazzino ha in Integra, scheda *Gestione amministrativa*, il campo
   **«Gestione» = «Finito»** (altri valori possibili non noti). Nella scheda *Classificazioni* c'è il classificatore
   **«Fornitori»** (esempio: articolo IFC1806 «IPURO WINTER CIDER + FROSTY WOODLAND SET 2X50ML», classificatore Fornitori =
   «IPURO»; tipologia entità «RAGP – Raggruppamento prodotti»). Non sappiamo a quali colonne del db corrispondono.
   Quindi: fornitore abituale = classificatore «Fornitori» (non `pro_clatipofa`, compilato solo all'avviamento);
   quali articoli/giacenze contare dipende dal campo «Gestione».
5. Data della giacenza e «attivo»: restano aperte, se ne parla con Matteo.

## Compito A — trovare le colonne (solo file locali)
Cerca in `schema-db-integra.md`, `strumenti/opencode/resoconto-pd1b-viste-articoli-colonne-vere.md`,
`strumenti/opencode/resoconto-pd1c-vista-giacenze-vive.md`, `strumenti/integra/viste-crm.sql` e nelle viste del ponte
di prova (`app/backend` / `strumenti`, cerca `integra_v_articoli`) le colonne candidate:
- per **«Gestione»** (Finito / …) sulla tabella dei prodotti (`pro_*`, es. tipo gestione/tipo articolo);
- per il **classificatore «Fornitori»** (tabelle delle classificazioni/classificatori collegate al prodotto, voce = codice
  fornitore come «IPURO»).
Per ognuna: nome della colonna/tabella, perché la ritieni quella giusta, grado di certezza, e la **query di verifica**
da lanciare su Integra quando torna la VPN (solo SELECT, cercando l'articolo `IFC1806`: deve dare «Finito» e «IPURO").
Non inventare: se non trovi nulla di convincente, scrivilo.

## Compito B — documentazione
- `specifica-crm-provvigioni.md`: aggiorna D-237 (destinatario al cliente, subagente in copia) e §5.14 (email da Integra:
  nuova decisione **D-241**; modalità di pagamento: aperta in attesa degli esempi per Laura). Versione **9.21**.
- `piano-distribuzione.md` §5: punti su righe senza magazzino e fornitore abituale con la risposta (campo «Gestione»,
  classificatore «Fornitori»), le colonne candidate del compito A e le query di verifica; nuova decisione **D-242**
  («fornitore abituale = classificatore Fornitori di Integra; articoli a magazzino = Gestione Finito, da verificare
  sulle colonne»). *Perché* per ognuna.
- `PRD-crm-provvigioni.md` §10.1 e `strumenti/opencode/criticita.md`: allinea le domande aperte. In `criticita.md` aggiungi
  una riga «Quando torna la VPN» con l'elenco delle cose da fare: query di verifica del compito A, esempi di modalità
  di pagamento per Laura.
- Lancia `python strumenti/genera-pagine-doc.py`.

## File ammessi
`specifica-crm-provvigioni.md`, `piano-distribuzione.md`, `PRD-crm-provvigioni.md`, `strumenti/opencode/criticita.md`,
pagine generate, `strumenti/opencode/resoconto-doc4-risposte-ugo.md` (nuovo).
Vietati: codice di `app/`, `.env`, qualunque database, porte 8001/8002, Integra (192.168.239.49) mai.

## Regole
Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd`, niente `/tmp`, niente `&`. Italiano semplice e
conciso; il perché accompagna sempre il cosa. Skill (strumento `skill`): `caveman`.

## Resoconto
`strumenti/opencode/resoconto-doc4-risposte-ugo.md`: colonne candidate con certezza e query di verifica, decisioni
aggiunte, domande ancora aperte, file toccati.
