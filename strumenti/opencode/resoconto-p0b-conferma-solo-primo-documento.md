# Resoconto — pacchetto `p0b-conferma-solo-primo-documento` (rifinitura D-223)

## Riepilogo (≤ 8 righe)

1. `fasePratica` ora conta solo l'ordine che **apre** la pratica (non ogni ordine); se sostituito (`superato`), il sostituto eredita il valore.
2. La **proforma non conferma** quando il primo documento è già la conferma (predefinito del fornitore o scelta sul documento); resta un documento della pratica, confrontato ma senza effetto sullo stato.
3. Comando **«Vale come conferma»** sull'ordine d'apertura nella pagina della pratica (sì / no / come il fornitore), stato ricalcolato e evento prima/dopo nella stessa transazione.
4. Prove: 16/16 nella suite dedicata; `motore`+`pratiche` 59/59, `oggi`+`fornitori` 30/30, `documenti*` 136+1 skip; `tsc --noEmit` pulito in backend e frontend.

## File toccati

- `app/backend/src/motore/motore.ts` — `aperturaPratica` (nuova) + `fasePratica` riscritta (solo apertura, proforma gated).
- `app/frontend/app/(app)/pratiche/[id]/VistaPratica.tsx` — campo `primo_documento_conferma` sul tipo `Documento`, azione `conferma` in `AZIONI_ALTRO`, funzione `cambiaValeComeConferma`, calcolo dell'ordine d'apertura.
- `prototipo-alternativo/assets/guida.js` — testo «Più ordini…» aggiornato + finestra «Vale come conferma».
- `app/backend/test/primo-documento-conferma.spec.ts` — fixture estese (`superato`), 5 casi motore nuovi, 2 casi d'integrazione nuovi.

## Prove (esito)

- `primo-documento-conferma` — **16/16** (proforma non conferma, apertura «no» + proforma, proforma su fornitore senza predefinito, secondo ordine parziale, apertura sostituita, integrazione proforma e comando).
- `motore`, `pratiche` — **59/59**. `oggi`, `fornitori` — **30/30**. `documenti*` — **136 passate, 1 skipped**.
- `npx tsc --noEmit` — pulito in `app/backend` e `app/frontend`.

## Rilievi (code-review / ponytail-review)

- Nessun rilievo critico. La regola resta in un punto solo (`fasePratica`); `aperturaPratica` è una riga.
- Il comando sul frontend riusa il `PUT /pratiche/:id/documenti/:did` già esistente (nessuna rotta nuova): il server ricontrolla e ricalcola (V12), il registro tiene prima/dopo (V13).
- Il campo `primo_documento_conferma` è opzionale sul tipo `Documento` perché i documenti fiscali non lo espongono.

## Punti critici per Ugo

- **Nessuna estensione del ruolo `parziale`/`sostituisce` agli ordini in `registra`**: oggi gli ordini non vengono mai marcati `superato_da` (il meccanismo D-174 è solo per conferma/proforma), quindi il caso «apertura sostituita» è coperto dal motore ma non è ancora producibile dalla UI. Se in futuro gli ordini avranno una revisione che crea un documento nuovo, servirà copiare `primo_documento_conferma` dall'ordine sostituito (e distinguere `parziale` da `sostituisce` nei tracciati del motore, oggi assente).
- **Controllo visivo non eseguito**: il pacchetto vieta di avviare l'app (porte 8001/8002). Il comando va verificato a schermo appena si può.
- L'identificazione dell'ordine d'apertura nel frontend (`find(!superato)`) replica la regola del motore: è solo per mostrare il comando sul documento giusto, lo stato resta calcolato sul server.

## Da documentare (testo pronto per spec §19)

**D-… §19 — solo il primo documento conferma.** Il valore «vale come conferma» conta solo per l'ordine che **apre** la pratica, non per ogni ordine: i documenti `parziale` aggiunti dopo non confermano da soli e non cambiano lo stato. Se l'ordine d'apertura è sostituito, il valore passa al documento che lo sostituisce. La **proforma** non conferma quando il primo documento è già la conferma (predefinito del fornitore o scelta sul documento): si registra e al più si confronta (righe, importi). Nella pagina della pratica, sull'ordine d'apertura, il comando **«Vale come conferma»** (sì / no / come il fornitore) ricalcola lo stato e scrive l'evento prima/dopo nella stessa transazione.
