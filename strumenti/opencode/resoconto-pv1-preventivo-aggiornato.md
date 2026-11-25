# Resoconto — Preventivo aggiornato al 25/11/2026

Modificati: `preventivo-crm-provvigioni.md` (testata, §4 nota di consegna, §5 riscritto in 5.1/5.2/5.3,
§6 con il conto, §7) e `prototipo-crm/preventivo.html` (rigenerato). Ore prese **come nel piano**
2.17: nessuna inventata.

## Voci aggiunte in §5 (`da approvare`, salvo dove indicato)

| # | Attività | Piano | Ore | Stato |
|---|---|---|---|---|
| V26 | Sconto medio, spese in fattura, valori congelati | F7-A16 | 14 | da approvare |
| V27 | Documenti e coda, filtri e ricerca, visualizzatore | F7-A18…A20 | 20 | da approvare |
| V28 | Righe nota di credito, raggruppamento, scaglioni esatti e «da soglia in su» | F7-A21, A23, A24, A26 | 31 | da approvare |
| V29 | Apertura della pratica dalla ricerca | F7-A22 | 4 | da approvare |
| V30 | Quota pagata nel bollettino, sostituzione documenti, agenzia senza subagente, annulla/elimina | F7-A25, A27, A28, A29 | 26 | da approvare |
| V31 | Sessione unica e uscita al timeout, preavviso nel deploy | F7-A30, A31 | 7 | da approvare |
| V32 | Ora unica del server | F7-A17 | 2 | da approvare |
| V33 | Primo documento = conferma | P0 | 5 | da approvare |
| V34 | Codice del fornitore sul soggetto, ricerca guidata del cliente | P7 | 8 | da approvare |
| V35 | Schema di Integra (P.IVA, ruoli, agenti, sedi, linea) | P1 | 8 | da approvare |
| V36 | Import e svuotamento da Integra | P2 | 8 | da approvare |
| V37 | Backend anagrafica e linee | P3 | 12 | da approvare |
| V38 | Pagine anagrafica e linee | P4 | 10 | da approvare |
| V39 | Collaudo anagrafica come Integra | P5 | 8 | da approvare |
| V40 | Linea: solleciti, bollettino, «sede di …» | P5a | 4 | **approvata 25/11** |
| V41 | Documentazione delle linee | P5d | 2 | **approvata 25/11** |
| V42 | Allineamento con Integra e storico | P8 | 8 | da approvare |
| V43 | Viste articoli e giacenze | PD1 | 6 | da approvare |
| V44 | Articoli, alias e kit | PD2 | 10 | da approvare |
| V45 | Giacenze e impegni | PD3 | 8 | da approvare |
| V46 | Ordini cliente ed esportazione | PD4 | 12 | da approvare |
| V47 | Margine e Analisi della Distribuzione | PD5 | 10 | da approvare |
| V48 | Collaudo della Distribuzione | PD6 | 8 | da approvare |
| | **Totale nuovo** | | **231** | 6 approvate, 225 da approvare |

Controlli: F7-A16…A31 = 104 h; §10.3 P0…P8 + P5a/P5d = 73 h (67 + 6 approvate); §10.4 = 54 h.
104 + 73 + 54 = 231 h; 231 × € 55 = € 12.705; 225 × 55 = € 12.375; 6 × 55 = € 330.

## Totali prima → dopo

| Voce | Prima | Dopo |
|---|---|---|
| Ore variazioni §5 | 137 | 368 |
| Importo variazioni §5 | € 7.535,00 | € 20.240,00 |
| Totale con tutte le variazioni | 242 h / € 13.710,00 | 473 h / € 26.415,00 |
| Margine 25 % sulle variazioni | 34 h / € 1.870,00 | 92 h / € 5.060,00 (368 × 0,25 = 92) |

Il preventivo base (§3 + §4) non cambia: 105 h / € 6.175,00. Aggiunta in §4 solo la nota di consegna
(versioni 0.2.1 → 0.2.20).

## Differenze piano ↔ preventivo trovate

1. **Lavoro senza attività nel piano.** Dopo il 15/11 sono consegnati e documentati, ma il piano non
   dà loro un'attività con ore: D-208 (superutente senza livelli), D-209 (posta dal `.env`),
   D-210…D-215 (pagina di attesa e riavvio servizi nel deploy), D-211/D-214 (email HTML e logo
   incorporato), D-218 (Guida senza rimontare). Messe in §5.3 come **«ore da definire (Ugo), fuori
   dai totali»**, sullo stampo di V18: niente ore inventate.
2. **Totale §10.3.** Il piano dice «~67 h»: è la somma P0…P8 senza P5a/P5d (5+8+8+8+12+10+8+8 = 67).
   Con P5a/P5d approvate fa 73 h. Nel preventivo ho usato 73 h, divise in 67 da approvare + 6 approvate.
3. **D-231 cambia D-08.** La nota §7 «Esclusa la sostituzione della Gestione Ordini» contraddiceva le
   nuove V43…V48: riscritta (resta escluso lo spostamento degli ordini dal vecchio programma e lo
   spegnimento di n8n; la Distribuzione ora è quotata).
4. **Attività 7 di §4.** La lettura passa da un connettore con modello scelto da un menu (F6-A2): nota
   in §7 aggiornata, ore invariate.
5. **Voci senza numero di registro.** Sconto di riga e importo calcolato (V24) restano citati come
   D-178/D-179, che il piano 2.5 segnala come numeri già usati da altre decisioni: non li ho cambiati.
6. **V18** resta «—» fuori dai totali, come prima.

## Righe di sintesi

1. §5 diviso in 5.1 (V1…V25, 137 h) e 5.2 (V26…V48, 231 h) con la colonna *Stato* in 5.2.
2. Totali: variazioni 368 h / € 20.240,00 (6 h approvate, 362 h da approvare); con tutte le variazioni 473 h / € 26.415,00.
3. §6 ha ora il conto riga per riga (ore × tariffa) e il margine ricalcolato (92 h / € 5.060,00).
4. Consegna dichiarata in §4: versioni 0.2.1 → 0.2.20, importi di preventivo invariati.
5. Aperti: ore da definire per D-208…D-218 (punto 1 sopra); niente approvato oltre P5a/P5d.
6. `prototipo-crm/preventivo.html` rigenerato (`specifica.html` identica); nessun commit.
