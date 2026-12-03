# Resoconto — h1 approvazione delle ore del lavoro già fatto (03/12/2026)

Pacchetto `h1-approva-ore-fatte.md` eseguito direttamente (niente altre sessioni, niente skill `fase`).
Decisione D-256 (03/12/2026): si approvano le ore del lavoro **già fatto**, restano da approvare le stime non iniziate.

## Voci approvate (con ore)

### Attività F7-A0…F7-A37 (collaudo e correzioni) — 241 h

| Attività | Ore |
|---|---|
| F7-A0 (sicurezza OWASP) | 3 |
| F7-A3 (profilo, ingresso, timeout) | 4 |
| F7-A5 (onda 1 — già fatte) | 10 |
| F7-A6 (onda 1 — correzioni) | 4 |
| F7-A7 (righe bollettini dal PDF) | 12 |
| F7-A8 (documenti in coda e lettura) | 8 |
| F7-A9 (riconoscimento fornitore/cliente) | 10 |
| F7-A10 (vecchio CRM e agenzie) | 7 |
| F7-A11 (percentuali/scaglioni dal flusso) | 5 |
| F7-A12 (correzione dati letti) | 5 |
| F7-A13 (sconto di riga) | 6 |
| F7-A14 (filtro stato ricerca) | 4 |
| F7-A16 (sconto medio, spese, congelati) | 14 |
| F7-A17 (ora unica del server) | 2 |
| F7-A18 (filtri e ricerca) | 6 |
| F7-A19 (documenti e coda) | 8 |
| F7-A20 (visualizzatore, Oggi, email) | 6 |
| F7-A21 (righe nota di credito) | 8 |
| F7-A22 (pratica dalla ricerca) | 4 |
| F7-A23 (raggruppamento scaglione) | 12 |
| F7-A24 (scaglioni esatti) | 6 |
| F7-A25 (quota pagata bollettino) | 8 |
| F7-A26 (scaglioni «da soglia in su») | 5 |
| F7-A27 (sostituzione documenti aggiornati) | 5 |
| F7-A28 (agenzia senza subagente) | 5 |
| F7-A29 (elimina e annulla pratica) | 8 |
| F7-A30 (una sola sessione) | 3 |
| F7-A31 (preavviso nel deploy) | 4 |
| F7-A34 (ordini Excel → PDF) | 6 |
| F7-A35 (cache dati del motore) | 9 |
| F7-A36 (registro imprevisti) | 36 |
| F7-A37 (selezione multipla) | 8 |
| **Totale F7** | **241** |

Già approvate prima, non toccate: F7-A1 (3), F7-A2 (2), F7-A4 (6, 04/11), F7-A32 (6, 02/12), F7-A33 (8, 02/12). F7-A15 resta «da definire (Ugo)».

### Pacchetti §10.3 già eseguiti — 43 h

| Pacchetto | Ore |
|---|---|
| P0 (primo documento = conferma) | 5 |
| P1 (migrazione schema) | 8 |
| P2 (import e svuotamento) | 8 |
| P3 (backend) | 12 |
| P4 (frontend) | 10 |
| **Totale** | **43** |

Già approvate prima, non toccate: P5, P7, P8, S1, f1-fornitori-abilitati (26/11), M1 (30/11), P5a e P5d (25/11).

## Voci lasciate «da approvare»

- **§10.2** (ciclo con Integra, V0–V3): bozza non quotata, resta da approvare.
- **Distribuzione PD1–PD6** (§10.4): 54 h, non toccata (D-244).
- **D1** (copia locale, D-244): 18 h — **dubbio, vedi sotto**.
- **F7-A15**: ore «da definire (Ugo)».

## Totale prima/dopo (preventivo §5)

| Voce | Prima | Dopo |
|---|---|---|
| Variazioni totali | 398 h | **509 h** |
| approvate | 67 h | **378 h** |
| da approvare | 331 h | **131 h** |
| Totale con le variazioni | 503 h / € 28.065,00 | **614 h / € 34.170,00** |

Il delta +111 h sono le attività prima mancanti dal preventivo, ora in §5.4: M1 (20), F7-A32 (6), F7-A33 (8), F7-A34 (6), F7-A35 (9), F7-A36 (36), F7-A37 (8), D1 (18). Le voci F7 e P0–P4 già presenti (V13–V38) sono state solo segnate «approvata il 03/12/2026».

## Dubbi / punti aperti

1. **D1 (18 h)**: la decisione la elenca fra le «si approvano», ma il secondo elenco dice «Distribuzione PD1–PD6 (D-244, non toccata)»; inoltre non c'è commit né resoconto che consegni D1 (la decisione D-244 è del 30/11, il lavoro è solo pianificato in `int3`). **Lasciata «da approvare»**, da confermare con Ugo.
2. **F7-A30/A31 (7 h = V31)**: nel piano erano rimaste «da approvare» ma nel preventivo erano già «approvate il 26/11/2026» (V31). Allineato il piano al 03/12; nessun doppio conteggio nei totali.
3. **V1–V12 (59 h)**: il preventivo non le segna mai fra le «approvate» pur essendo «approvate il 04/11/2026» nel piano. Difetto pre-esistente, **fuori** da questo pacchetto: resta nel «da approvare» del preventivo (da sistemare a parte, se Ugo vuole).
4. **F7-A7**: nel preventivo (V17) c'era «⚠ non ancora fatta»; il lavoro risulta consegnato (resoconti `bollettino-righe-dal-pdf`, `bollettino-dati-letti`, codice e prove in `bollettino.ts`/`bollettini.spec.ts`). Segnata approvata; se Ugo la ritiene solo parziale (la «correzione» completa delle righe non è fatta), la riconsidera.

## File modificati

- `piano-lavoro-crm.md` (v2.32, D-256)
- `preventivo-crm-provvigioni.md` (§5.2, §5.4 nuova, §5.3, §6)
- `specifica-crm-provvigioni.md` (v9.34, D-256 in §19)
- `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html` (rigenerati con `genera-pagine-doc.py`)

## Correzioni 1 (orchestratore, 03/12/2026)

1. **PD1 (6 h) approvata.** La Distribuzione PD1 (viste `integra_v_articoli` e `integra_v_giacenze`) è già fatta (commit `99acf40` «PD1: viste integra_v_articoli e integra_v_giacenze», `5693d1c` «PD1 fatto»): approvata il 03/12/2026. **PD2–PD6 e D1 restano «da approvare»** (D1 non eseguito).
2. **V1–V12 (59 h) approvate.** Nel piano erano «approvate il 04/11/2026» (commit `a4420d1`); nel preventivo ora sono contate fra le approvate. Corretta la classificazione e i totali.

### Totali finali (prima → dopo)

| Voce | Prima (h1) | Dopo (correzioni 1) |
|---|---|---|
| Variazioni totali | 509 h | 509 h |
| approvate | 378 h / € 20.790,00 | **443 h / € 24.365,00** |
| da approvare | 131 h / € 7.205,00 | **66 h / € 3.630,00** |
| Totale con le variazioni | 614 h / € 34.170,00 | 614 h / € 34.170,00 |

Il totale 509 h non cambia: le due correzioni spostano 65 h (PD1 6 + V1–V12 59) da «da approvare» a «approvate». Il residuo «da approvare» (66 h) = Distribuzione PD2–PD6 (48 h) + D1 (18 h).
