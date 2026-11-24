# Pacchetto `p0-primo-documento-conferma` — D-223

Modello: DeepSeek V4 pro (stati della pratica). Database di prova: **`decobrands_test_p0`** (già
creato e migrato da Claude Code).

## Cosa vuole Ugo
Per alcuni fornitori (es. Arte) il primo documento che arriva **è già la conferma d'ordine**; oggi lo
trattiamo come «ordine» e usiamo la proforma come conferma. Va corretto così (D-223, §19 della spec;
dettagli in `specifica-anagrafica-integra.md` §4.6, leggila tutta):
- **fornitore**: campo `primo_documento_conferma` (booleano, predefinito `false`), modificabile nella
  scheda del fornitore;
- **documento**: campo `primo_documento_conferma` (null = come il fornitore), modificabile sul singolo
  documento quando il predefinito non vale;
- se il documento che **apre la pratica** vale come conferma: la pratica va subito in **attesa
  fattura** (stato «confermata»), **nessuna segnalazione** «manca l'ordine» / conferma in ritardo;
- se poi arriva l'ordine vero, **si aggancia alla stessa pratica** senza cambiare stato né segnalare;
- la proforma non deve più servire da conferma per questi fornitori (resta un documento della
  pratica);
- vale per entrambe le linee (Rappresentanza e Distribuzione; la colonna `linea` ancora non esiste:
  non crearla).

## Dove (verifica con `graphify query` prima di leggere i file, poi solo le righe utili)
- stato: `app/backend/src/motore/motore.ts` `statoPratica`; `app/backend/src/pratiche.ts`
  `aggiornaPratica` e il ricalcolo in SQL; `app/backend/src/clienti.ts` (scheda cliente);
- segnalazioni: `app/backend/src/oggi.ts` (`confermeInRitardo`, `conteggiBarra`, `calcolaOggi`),
  `app/backend/src/proposta.ts` (proposta del documento);
- **un solo punto di verità**: la regola «questo documento vale come conferma» va in una funzione
  sola del motore, usata da tutti i posti sopra (anche dall'SQL, se serve, con lo stesso criterio).
  Cerca tutti i chiamanti prima di cambiare.
- schema: `app/backend/prisma/schema.prisma` (`fornitori`, `ordini_fornitore_documenti`) + **una
  migrazione nuova** (`npx prisma migrate dev --create-only` poi applicata **solo** al db di prova).
- API e pagine: il campo del fornitore nella sua scheda (backend + `app/frontend`), il campo del
  documento nella vista del documento (`app/frontend/app/(app)/documenti/[id]/VistaDocumento.tsx`),
  con un'etichetta chiara: «Il primo documento è già la conferma» e, sul documento, «Vale come
  conferma». Componenti esistenti, niente stili nuovi se non servono (`grep` su `stile.css`).

## File ammessi
`app/backend/prisma/schema.prisma`, `app/backend/prisma/migrations/<nuova>/`, i file backend
elencati sopra più il controller/servizio del fornitore e del documento che servono (scrivili nel
resoconto), le pagine frontend del fornitore e del documento, prove nuove o esistenti in
`app/backend/test/` su questi temi, `prototipo-alternativo/assets/guida.js` (testo del campo),
`strumenti/opencode/resoconto-p0-primo-documento-conferma.md`.
**Vietati**: spec, piano, `CLAUDE.md`, altro.

## Regole
- V12: la regola e lo stato si calcolano **solo sul backend**; il frontend invia solo la scelta
  (id + booleano); il server ricarica e ricalcola.
- V13: se una modifica scrive su più tabelle (documento + pratica + registro) → **una transazione**
  (`prisma.$transaction(async (tx) => …)`), registro compreso; cambio del campo sul documento =
  evento nel registro con prima/dopo.
- Codice minimo (ponytail), commenti brevi con `// D-223 §19` nei punti non ovvi. Italiano.
- **Mai `decobrands_db`**: ogni comando prisma/jest con l'URL di prova **nella stessa riga**:
  `DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p0#')"`
  e per prisma `DATABASE_URL="$DATABASE_URL_TEST" npx prisma migrate dev ...` (workdir `app/backend`).
- Niente `cd`, `/tmp`, `&`, lettura di `.env`, commit, push, porte 8001/8002. Integra mai.

## Prove (0 KO)
- prove jest nuove: fornitore con predefinito → pratica «confermata» dal primo documento, nessuna
  conferma in ritardo in Oggi; ordine arrivato dopo → stessa pratica, stato invariato; documento con
  `false` esplicito su fornitore `true` → comportamento di oggi; fornitore senza predefinito →
  comportamento di oggi invariato;
- rilancia le suite toccate (`npx jest <suite>` con `DATABASE_URL_TEST`), una o due per volta;
- `npx tsc --noEmit` in `app/backend` e `app/frontend`.

## Skill da caricare davvero (strumento `skill`)
`code-review`, `ponytail-review`, `postgresql-code-review` (migrazione), `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p0-primo-documento-conferma.md`: file toccati, migrazione, prove ed
esito, rilievi delle skill e cosa hai corretto, dubbi, sezione «Da documentare» (testo pronto per
spec §7 pratica/documento, guida, piano). Riepilogo massimo 10 righe.
