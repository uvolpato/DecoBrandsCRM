# Resoconto — correzioni e2e del giro browser 03/12 (3 KO su 453)

Nessuna correzione al codice dell'app: tutti e tre i KO sono **prove da allineare** alle decisioni
D-261/D-263 o da rendere robuste. Nessun file TS/backend toccato, quindi niente Jest né `tsc`
(nessuna parte toccata); `py_compile` delle due prove: OK.

## KO 1 — conferma del bollettino: «il mese diventa chiuso» (prova)
- Causa: con **D-263** il bollettino verificato non chiude più il mese del mandante. Il frontend era
  già allineato: `VistaBollettino.tsx` `chiudiBollettino` (riga 288) dice «I documenti delle sue righe
  si congelano…» e «…la chiusura per data è solo la liquidazione (D-263)». Non parla più di «mese
  chiuso», quindi si corregge la **prova**, non il testo.
- Scelta: `strumenti/prove/app_bollettino.py:285` ora controlla «si congelano» e «chiusura per data è
  solo la liquidazione».

## KO 2 — verificato: «senza pulsanti di chiusura» (prova)
- Causa: con **D-261** il bollettino verificato mostra «Cancella il bollettino» (solo
  amministratore/superutente), quindi `.barra-decisione button` non è più 0. Il controllo «Cancella il
  bollettino» solo per amministratore/superutente è già coperto per intero dalla prova dedicata
  `app_bollettino_cancella.py` (ammi: c'è; oper e lett: assente — 0 KO nel giro), quindi qui basta non
  chiedere più «zero pulsanti».
- Scelta: `strumenti/prove/app_bollettino.py:292-295` ora controlla che non ci siano pulsanti
  «Segna come…» (chiusura/verifica) e che «Cancella il bollettino» ci sia (1, da amministratore).

## KO 3 — Solleciti di pagamento: «una scheda per cliente: 3» (prova, corsa)
- Causa: **non è un difetto vero**. Il frontend `SollecitiPagamento` mappa `dati.per_cliente` 1:1 in
  schede (`Solleciti.tsx:78-79`, senza `clienteId`), e sia il frontend sia la prova leggono lo stesso
  endpoint `/api/pagamenti/solleciti` con la stessa linea di default (rappresentanza): il numero di
  schede è per costruzione uguale a `per_cliente.length` una volta caricato.
- La prova leggeva il dato troppo presto: `locator.count()` non attende, mentre il `fetch` interno
  della finestra era ancora in volo (la finestra mostrava ancora «Carico i testi…», 0 schede). Il
  controllo successivo `input_value()` (riga 118) invece attende e passava, a conferma che i dati
  arrivano solo un attimo dopo.
- Scelta: `strumenti/prove/app_oggi.py:114` attende `.solleciti-schede [role=tab]` prima di contare.
  Nessun cambio a riquadro/finestra: riquadro (fatture) e finestra (clienti) restano due conteggi
  diversi per design, entrambi dal server (V12), nessun calcolo duplicato.
