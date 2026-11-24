# Resoconto — piano-vendita-integra (bozza del piano: ciclo di Decobrands con Integra al centro)

Solo documentazione. Nessun codice, nessuna migrazione, nessun database.

## File toccati

- `specifica-ciclo-decobrands.md` — **nuovo**. Organizzato con gli schemi di `system-design`
  (componenti e confini, flussi di dati, contratti API, modello dati, trade-off), `architecture`
  (D-219…D-222 in forma di ADR con contesto, opzioni, conseguenze) e `prd-development` (problema,
  utenti, misure di successo, storie con criteri di accettazione, fuori ambito).
- `piano-lavoro-crm.md` — nuova sezione **§10.2** dopo §10.1: fasi V0–V3 con ore **da approvare**
  (V0 4 h, V1 14 h, V2 14 h, V3 8 h), dipendenze e file; V1 (sola lettura + Analisi) prima.
- `specifica-crm-provvigioni.md` — §19: aggiunte D-219, D-220, D-221, D-222 (data 24/11/2026,
  chi Ugo); riga D-102 marcata «→ sostituita da D-219»; §17 con paragrafo in testa che rimanda al
  nuovo documento e riga *Perché*; versione in testa **9.09** (24/11/2026).
- `CLAUDE.md` — §2: riga per `specifica-ciclo-decobrands.md`; §5: punto su D-102 corretto in D-219.
- `prototipo-crm/specifica.html` e `prototipo-crm/preventivo.html` — rigenerati dallo script.

## Sintesi del piano (§10.2)

| Fase | Ambito | Ore* |
|---|---|---|
| V0 | decisioni e viste del ponte (verificare cosa espone Integra) | 4 |
| V1 | lettura + Analisi della vendita diretta su dati di Integra (basso rischio) | 14 |
| V2 | ordini nel CRM con esportazione OC/OF e rilettura | 14 |
| V3 | riordino delle anagrafiche dopo D-102 | 8 |

*Tutte **da approvare**; fuori dai totali del preventivo.

## Domande aperte (per Ugo e Matteo)

8 domande numerate in `specifica-ciclo-decobrands.md` §11: viste che Integra espone (famiglie, UM,
listini, costi, fatture con righe), destino di `sedi`/`recapiti`/`persone`/`fatturazione`/`gruppi`/
`settori` dopo D-219, spegnimento dell'export anagrafico (F1-A10), storico del vecchio CRM,
subagenti della vendita diretta, quale costo per il margine.

## Dubbi

- Le righe «da verificare» della tabella §6.2 sono ipotesi su ciò che Integra espone: nessuna è
  stata confermata sui dati veri (V0 del piano).
- L'impatto su D-102 (§10) è una proposta con pro e contro, **non** una decisione: si chiude con Ugo.

## Esito di `genera-pagine-doc.py`

`python3 strumenti/genera-pagine-doc.py` → OK: `specifica.html` 19 sezioni, `preventivo.html` aggiornato.

## Riepilogo

Rilievi: nessuno (lavoro solo di documentazione). Prove: nessuna (nessun codice). `genera-pagine-doc.py` OK.
Cose aperte: ore del piano **da approvare**; domande §11; revisione di `specifica-anagrafica-soggetti.md`
da allineare a D-219 (non toccata, vietato dal pacchetto).
