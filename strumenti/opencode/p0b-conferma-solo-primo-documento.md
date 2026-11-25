# Pacchetto `p0b-conferma-solo-primo-documento` — rifinitura di D-223

Modello: DeepSeek V4 pro (stati della pratica). Database di prova: **`decobrands_test_p0b`** (creato
e migrato da Claude Code). Parte **dopo** P1a: lavora sul codice com'è dopo P1a.

## Decisioni di Ugo del 24/11/2026
1. **Proforma**: se il primo documento è già la conferma (predefinito del fornitore o scelta sul
   documento), la proforma **non conferma nulla**: si registra nella pratica e al più si confronta
   (righe, importi), ma non fa avanzare lo stato.
2. **Solo il documento che apre la pratica** vale come conferma, non ogni ordine. Attenzione: nella
   stessa pratica ci possono essere **più documenti che si sommano** (ruolo `parziale`, D-174) e
   documenti che **sostituiscono** quelli caricati (ruolo `sostituisce`, `superato_da`): se il
   documento che apre la pratica viene **sostituito**, il valore «vale come conferma» passa al
   documento che lo sostituisce; i documenti `parziale` aggiunti dopo **non** valgono come conferma
   da soli e non cambiano lo stato.
3. **Comando sulla pratica**: nella pagina della pratica, sul documento che l'ha aperta, comando per
   cambiare «Vale come conferma» (sì / no / come il fornitore), con evento nel registro prima/dopo e
   ricalcolo dello stato nella **stessa transazione** (V13).

## Dove
`valeComeConferma` e `fasePratica` in `app/backend/src/motore/motore.ts` (unico punto di verità),
`aggiornaPratica` in `app/backend/src/pratiche.ts`, i chiamanti (`graphify query`, `grep`), API di
modifica del documento in `app/backend/src/documenti.ts` (esiste già il campo
`primo_documento_conferma`), pagina della pratica
`app/frontend/app/(app)/pratiche/[id]/VistaPratica.tsx` (menu del documento, componenti esistenti),
`prototipo-alternativo/assets/guida.js` (testo).

## File ammessi
I file sopra, `app/backend/test/primo-documento-conferma.spec.ts`,
`strumenti/opencode/resoconto-p0b-conferma-solo-primo-documento.md`. Nient'altro.

## Prove (0 KO)
Nuovi casi in `primo-documento-conferma.spec.ts`:
- fornitore con predefinito: proforma arrivata dopo → stato invariato, proforma registrata;
- documento d'apertura con «vale come conferma» = no, poi proforma → stato resta «attesa» (la
  proforma non conferma per questo fornitore);
- secondo ordine `parziale` → non vale come conferma da solo, stato invariato;
- documento d'apertura sostituito (`sostituisce`) → il sostituto eredita il valore, stato coerente;
- comando sulla pratica: cambio del valore → stato ricalcolato + evento nel registro.
Poi le suite `motore`, `pratiche`, `oggi`, `fornitori`, `documenti*` a gruppi, `npx tsc --noEmit` in
backend e frontend.

## Regole
V12 (regola e stato solo sul backend; il frontend manda id + scelta), V13 (una transazione, registro
compreso). Codice minimo; commenti `// D-223 §19`. **Mai `decobrands_db`**: comandi con l'URL di
prova nella stessa riga (workdir `app/backend`):
`DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p0b#')" npx jest …`.
Niente `cd`, `/tmp`, `&`, lettura di `.env`, commit, push, porte 8001/8002.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p0b-conferma-solo-primo-documento.md`: file, prove ed esito, rilievi,
punti critici per Ugo, «Da documentare». Riepilogo massimo 8 righe.
