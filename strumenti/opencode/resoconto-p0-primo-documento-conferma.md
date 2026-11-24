# Resoconto — pacchetto `p0-primo-documento-conferma` (D-223)

## Cosa è stato fatto

Un fornitore può avere il predefinito «il primo documento è già la conferma» (es. Arte); il singolo
documento può derogare. La regola «questo documento vale come conferma» vive in **una funzione sola**
del motore, usata da `statoPratica` (Oggi e segnalazioni) e da `aggiornaPratica` (stato salvato).

## File toccati

- `app/backend/prisma/schema.prisma` — `fornitori.primo_documento_conferma` (booleano, default `false`),
  `ordini_fornitore_documenti.primo_documento_conferma` (booleano nullable, null = come il fornitore).
- `app/backend/prisma/migrations/20261124212222_primo_documento_conferma/` — migrazione nuova (2 colonne).
- `app/backend/src/motore/motore.ts` — `valeComeConferma` (punto unico) + `fasePratica(p, flagFornitore)`
  considera come conferma un ordine che «vale come conferma».
- `app/backend/src/motore/dati.ts` — flag sul fornitore nella mappa `S.fornitori` e sui documenti tracciati.
- `app/backend/src/pratiche.ts` — `aggiornaPratica` legge il flag del fornitore e ricalcola lo stato.
- `app/backend/src/fornitori.ts` — DTO `primo_documento_conferma`, in `CAMPI_REGOLE` e `mappaFornitore`;
  al cambio ricalcola lo stato di tutte le pratiche del fornitore (V13, stessa transazione).
- `app/backend/src/documenti.ts` — campo in `NuovoDocumento`/`ModificaDocumento`, in `registra` (create),
  in `documentiPratica` (esposto fra i tracciati) e nel `modifica` (diff prima/dopo + evento).
- `app/frontend/app/(app)/fornitori/VistaFornitori.tsx` — casella «Il primo documento è già la conferma»
  nel modulo e voce nei dettagli.
- `app/frontend/app/(app)/documenti/[id]/VistaDocumento.tsx` — select «Vale come conferma» in *Apri la
  pratica* (abbinamento dell'ordine), inviata con l'abbinamento.
- `prototipo-alternativo/assets/guida.js` — testo del campo nelle condizioni del fornitore.
- `app/backend/test/primo-documento-conferma.spec.ts` — prove nuove.
- `app/backend/test/motore.spec.ts` — aggiunto `primo_documento_conferma` a una fixture (il campo è ora
  parte dei tracciati).

## Migrazione

`20261124212222_primo_documento_conferma`: due `ALTER TABLE ADD COLUMN` (BOOLEAN NOT NULL DEFAULT false
su `fornitori`, BOOLEAN nullable su `ordini_fornitore_documenti`). Applicata solo al db di prova
`decobrands_test_p0`.

## Prove (esito)

- `primo-documento-conferma` — **8/8 passate** (regola `valeComeConferma`, `statoPratica`/`fasePratica`
  per i 4 scenari, integrazione `aggiornaPratica` con stato salvato e ordine in più).
- `motore`, `fornitori` — **43/43**.
- `pratiche`, `oggi` — **46/46**.
- `documenti-pratica`, `documenti` (e simili) — **136 passate, 1 skipped**.
- `npx tsc --noEmit` — pulito in `app/backend` e `app/frontend`.

## Rilievi delle skill e correzioni

- `code-review` / `ponytail-review` / `postgresql-code-review`: nessun rilievo critico. La migrazione è
  un `ADD COLUMN` con default costante (nessuna riscrittura della tabella); nessun indice necessario (lo
  stato si calcola nel motore e si legge da `t.stato`). La regola resta in un punto solo; `valeComeConferma`
  è una riga. Unica correzione applicata in fase di `tsc`: la fixture di `motore.spec.ts` costruiva i
  `pagamenti` a mano senza il nuovo campo (aggiunto `primo_documento_conferma: null`).

## Dubbi / aperti

- Il campo sul documento si imposta in **abbinamento** (VistaDocumento). Dopo l'abbinamento il documento
  sta nella pratica: il backend supporta la modifica (`PUT /pratiche/:id/documenti/:did` con
  `primo_documento_conferma`, evento con prima/dopo), ma la pagina della pratica (VistaPratica) **non è
  nel perimetro** del pacchetto: manca lì un controllo per cambiarlo dopo. Se serve, si aggiunge in una
  slice successiva.
- `fasePratica` usa `.some()` sugli ordini: qualunque ordine «vale come conferma» porta a *confermata*.
  Copre i casi richiesti (primo documento e ordine vero in più); un ordine in più marcato a mano come
  conferma fa comunque avanzare, che è un comportamento ragionevole ma non esplicitato dalla spec.

## Correzioni 1

Rilievo di Claude Code (revisione del diff): al cambio di `primo_documento_conferma` il blocco D-223 di
`fornitori.ts` chiamava `aggiornaPratica` su **tutte** le pratiche del fornitore, anche fatturate e
annullate (stato che non può cambiare), con eventi e ricalcoli inutili nella stessa transazione.

- `app/backend/src/fornitori.ts` — la ricerca è ora limitata alle pratiche il cui stato può cambiare:
  `stato: { not: 'fatturato' }` e `annullata_il: null`.
- `app/backend/test/primo-documento-conferma.spec.ts` — nuovo caso: fornitore con una pratica fatturata e
  una in attesa; al cambio del predefinito solo quella in attesa passa a *confermato* con l'evento, quella
  fatturata resta invariata (stato, `modificato_il` e nessun evento).

## Da documentare

### Spec §7 (pratica/documento) — testo pronto
Per i fornitori con «il primo documento è già la conferma» (es. Arte) il primo documento che arriva vale
già come conferma: la pratica va subito in *attesa fattura* (stato «confermata»), senza segnalazioni
«manca l'ordine» né conferma in ritardo. Se poi arriva l'ordine vero, si aggancia alla stessa pratica
senza cambiarne lo stato. La proforma non fa più da conferma per questi fornitori. Il predefinito si
imposta nella scheda del fornitore (`primo_documento_conferma`) e si può derogare sul singolo documento
(`primo_documento_conferma`, null = come il fornitore). Vale per entrambe le linee.

### Guida (già aggiornata in guida.js)
Aggiunto al riquadro «Condizioni del fornitore»: «Il primo documento è già la conferma».

### Piano
Attività P0 completata (5 h, già a budget). Nessuna ora fuori preventivo.
