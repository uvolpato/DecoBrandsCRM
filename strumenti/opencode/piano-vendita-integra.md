# Pacchetto `piano-vendita-integra` — bozza del piano: ciclo di Decobrands con Integra al centro

**Solo documentazione. Nessun codice, nessuna migrazione, nessun database.** Modello: DeepSeek V4 pro
(architettura e Integra).

## Contesto: decisioni di Ugo del 23–24/11/2026 (da registrare)

Il CRM deve far vedere e gestire anche il **ciclo commerciale proprio di Decobrands** (vendita
diretta: compra e rivende), oltre all'agenzia. Gli ordini hanno tutte le chiavi esterne giuste
(cliente, fornitore, articolo censito) come in un gestionale, per avere statistiche su fatturato,
margine, quantità, ecc.

Decisioni prese da Ugo:
1. **Integra è il centro di tutto.** Clienti, fornitori, articoli, listini, costi, giacenze,
   fatture: la fonte di verità è Integra. Il CRM li **legge** (database ponte, D-32; sola lettura,
   D-100 resta). **Questo rovescia D-102** (il CRM centro di verità delle anagrafiche): la nuova
   decisione la sostituisce. Va valutato cosa succede a quanto già costruito su D-102 (tabelle
   `soggetti`, `sedi`, `recapiti`, `persone`, `fatturazione`, `sconti`, `soggetti_storico`,
   `interscambio_storico`, esportazione verso Integra, `specifica-anagrafica-soggetti.md`):
   elencalo, proponi cosa resta, cosa si spegne, cosa si migra. **Non decidere**: proponi, con i pro
   e i contro, e metti tutto fra le domande aperte.
2. **Costi per il margine e giacenze: da Integra.** Il CRM non tiene un magazzino suo e non
   calcola costi propri.
3. **Ordini della vendita diretta: misto.** Alcuni nascono nel CRM (es. arrivati per email o
   caricati, letti con l'OCR, al posto della Gestione Ordini, D-29) e vanno a Integra con un file;
   altri nascono direttamente in Integra. Il CRM li **rilegge tutti da Integra**, che resta il dato
   certo (stesso principio "il bollettino vince": quello del CRM è una previsione).
4. **Agenzia: nessun abbinamento degli articoli.** Le righe degli ordini a fornitore dell'agenzia
   restano con il codice libero; niente statistiche per articolo sull'agenzia (la maggior parte dei
   codici non è nell'anagrafica di Integra: sarebbe lavoro inutile).
5. **Indicatori separati**: agenzia = fatturato del fornitore + provvigione; vendita diretta =
   fatturato proprio + margine (prezzo di vendita − costo da Integra). Mai mescolati nello stesso
   totale.

## Compito

1. Leggi (solo le parti indicate, con `grep`/lettura per intervalli):
   - `specifica-crm-provvigioni.md`: §1, §4.5 (riga 1119 circa: viste di Integra), §7.18–§7.21
     (ordini cliente, articoli, giacenze, alias e kit), §17 (riga 4951 circa), §19 righe di D-08,
     D-29, D-32, D-100, D-102 e le ultime (D-217, D-218);
   - `piano-lavoro-crm.md` §3 e §10.1;
   - `specifica-anagrafica-soggetti.md` (sommario e decisioni);
   - `app/backend/prisma/schema.prisma`: solo i nomi dei modelli e i campi di
     `ordini_fornitore_righe`, `soggetti`, `interscambio`, `codici_esterni`, `alias_letti`;
   - `prototipo-alternativo/assets/viste-vendita.js` e `motore-vendita.js`: solo per capire cosa è
     già disegnato (non modificarli).
2. Scrivi un documento **nuovo** `specifica-ciclo-decobrands.md` (italiano semplice, conciso):
   1. scopo e decisioni di partenza (le 5 sopra);
   2. i due cicli a confronto (agenzia / vendita diretta): chi vende, chi fattura, cosa misura il CRM;
   3. **dati letti da Integra**: elenco delle viste necessarie nel database ponte (clienti,
      fornitori, articoli con famiglie e unità di misura, listini di vendita e di acquisto, costi,
      giacenze, ordini cliente e fornitore registrati, fatture e note di credito di vendita con righe,
      fatture di acquisto se servono al costo). Per ognuna: campi minimi, chiave, frequenza. Segna
      **da verificare con Ugo** tutto ciò che non sai se Integra espone;
   4. **modello dati del CRM**: tabelle nuove o riusate (`ordini_cliente_*`, `impegni_giacenza`,
      `ordini_cliente_esportazioni`, `codici_alias`, `kit_*` di §4.2.16–17 e §17), tutte con FK verso
      le chiavi di Integra (codice cliente, codice articolo), niente copie modificabili delle
      anagrafiche; come si lega un ordine nato nel CRM al suo gemello registrato in Integra;
   5. **flussi**: ordine dal CRM → file per Integra → rilettura e abbinamento; ordine nato in
      Integra → solo lettura; classificazione agenzia / vendita diretta dei documenti in ingresso
      (§17.2, ancora da decidere: riprendi la proposta);
   6. **analisi**: indicatori (fatturato, margine, margine %, quantità, numero ordini, prezzo medio),
      dimensioni (periodo, cliente, articolo, famiglia, fornitore, subagente se applicabile),
      separazione dai numeri dell'agenzia; tutto calcolato sul backend (V12);
   7. **impatto su D-102**: punto 1 del Contesto (inventario, proposta, pro e contro);
   8. **rischi** (qualità dei codici di Integra, conversioni di unità, kit, ritardo della
      sincronizzazione, costi mancanti, ordini misti) e **domande aperte per Ugo e Matteo**,
      numerate.
3. Nel `piano-lavoro-crm.md` aggiungi una sezione nuova dopo §10.1 (es. «§10.2 Ciclo di Decobrands
   con Integra al centro») con le fasi (V0 decisioni e viste del ponte, V1 lettura e Analisi della
   vendita diretta su dati di Integra, V2 ordini nel CRM con esportazione, V3 riordino delle
   anagrafiche dopo D-102, …), attività con ore, dipendenze, file. **Tutte le ore «da approvare».**
   Suggerimento: V1 (solo lettura + Analisi) dà valore subito ed è a basso rischio, mettila prima.
4. In `specifica-crm-provvigioni.md`:
   - §19: aggiungi **D-219** (Integra centro di verità di anagrafiche, articoli, costi, giacenze e
     fatture; sostituisce D-102 — data 24/11/2026, chi: Ugo), **D-220** (ordini della vendita diretta
     misti, Integra dato certo), **D-221** (nessun abbinamento articoli sull'agenzia), **D-222**
     (indicatori dei due cicli separati). Ogni riga: data, decisione, **perché**, chi, dove. Sulla
     riga di D-102 aggiungi in fondo «→ sostituita da D-219» senza cancellarla;
   - §17: un paragrafo in testa che rimanda a `specifica-ciclo-decobrands.md` e una riga *Perché*;
   - versione in testa: **9.09**, data 24/11/2026, riassunto in una riga.
5. In `CLAUDE.md` §2 aggiungi una riga alla tabella per `specifica-ciclo-decobrands.md`; in §5
   correggi il punto su D-102 (ora D-219: Integra centro di verità, il CRM legge). Niente altro.
6. Lancia `python3 strumenti/genera-pagine-doc.py` (se fallisce, scrivilo nel resoconto).

## File ammessi
`specifica-ciclo-decobrands.md` (nuovo), `piano-lavoro-crm.md`, `specifica-crm-provvigioni.md`,
`CLAUDE.md`, `prototipo-crm/specifica.html` e `prototipo-crm/preventivo.html` (solo tramite lo
script), `strumenti/opencode/resoconto-piano-vendita-integra.md` (nuovo).

**Vietato** toccare qualunque altro file: `app/`, il prototipo, `specifica-anagrafica-soggetti.md`,
`PRD-*`, la memoria.

## Regole
- Italiano semplice e conciso, niente parole inglesi inutili. Il perché accompagna sempre il cosa.
- Regole del progetto da rispettare nel disegno: V12 (ogni calcolo sul backend, dal database, mai
  dai dati del frontend), V13 (una operazione, una transazione), D-100 (Integra sola lettura, mai
  scritture: verso Integra solo file).
- Non prendere decisioni nuove oltre alle 4 elencate: ciò che manca va fra le domande aperte.
- Niente `cd`, niente `/tmp` o cartelle fuori dal progetto, niente `&`, niente lettura di `.env`,
  niente database, niente commit né push. Integra (192.168.239.49) mai.
- Skill da caricare davvero con lo strumento `skill`: `caveman` (risposte), `ponytail-review` sulla
  bozza del piano (cerca fasi o tabelle inutili, YAGNI).

## Resoconto
`strumenti/opencode/resoconto-piano-vendita-integra.md`: file toccati, sintesi del piano (fasi e
ore), domande aperte, dubbi, esito di `genera-pagine-doc.py`. Rispondi con un riepilogo di massimo
10 righe.
