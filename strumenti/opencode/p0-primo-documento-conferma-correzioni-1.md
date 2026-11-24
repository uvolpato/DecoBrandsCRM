# Correzioni 1 a `p0-primo-documento-conferma`

Rilievo di Claude Code (revisione del diff):
- **Dove**: `app/backend/src/fornitori.ts`, blocco D-223 nel salvataggio del fornitore (cambio di
  `primo_documento_conferma`).
- **Scenario**: si cambia il predefinito su un fornitore con centinaia di pratiche: si chiama
  `aggiornaPratica` su **tutte**, anche fatturate e annullate (lo stato non può cambiare), con un evento
  nel registro per ognuna e ricalcoli inutili dentro la stessa transazione.
- **Correzione**: limita la ricerca alle pratiche il cui stato può cambiare: non fatturate e non
  annullate (usa i valori di stato salvati, `STATO_DB`/campo `annullata` come già fa il codice).
  Nient'altro.
- **Prova**: aggiungi in `app/backend/test/primo-documento-conferma.spec.ts` un caso: fornitore con una
  pratica fatturata e una in attesa; cambio del predefinito → solo la pratica in attesa riceve
  l'evento/ricalcolo, quella fatturata resta com'era (nessun evento).

File ammessi: `app/backend/src/fornitori.ts`, `app/backend/test/primo-documento-conferma.spec.ts`,
`strumenti/opencode/resoconto-p0-primo-documento-conferma.md` (aggiungi «Correzioni 1»).
Database di prova `decobrands_test_p0`, URL nella stessa riga:
`DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p0#')" npx jest primo-documento-conferma fornitori`
(workdir `app/backend`) + `npx tsc --noEmit`. Niente `cd`, `/tmp`, `&`, `.env` in lettura, commit.
Skill: `code-review`, `caveman`. Riepilogo massimo 5 righe.
