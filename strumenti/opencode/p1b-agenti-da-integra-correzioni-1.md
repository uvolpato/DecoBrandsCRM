# Pacchetto `p1b-agenti-da-integra-correzioni-1` — chiudere P1b

Modello: DeepSeek V4 pro. Database di prova: **`decobrands_test_p1b`**. Continua
`strumenti/opencode/p1b-agenti-da-integra.md` (leggilo: compito, file ammessi, regole valgono uguali).

## Stato
La sessione precedente ha fatto schema, migrazione `20261125015335_agenti_da_integra`, backend e
frontend (`tsc` 0 in entrambi), ma si è **chiusa** quando ha scritto l'uscita di jest in `/tmp`
(permesso negato = sessione chiusa). L'ultimo gruppo lanciato (documenti, documenti-lettura,
documenti-pratica, documenti-sostituiti, documenti-lentezza, correzione, proposta,
riconoscimento-furbo, riconosciuto-coerente) usciva con errori. Il resoconto non c'è.

## ⚠ Regola che ha chiuso due sessioni
**MAI `/tmp`, mai `>` verso file fuori dal progetto.** Leggi l'uscita di jest direttamente:
`… npx jest <suite> 2>&1 | grep -E "✕|●|Tests:|Suites:" | head -60`. Mai `export` con l'URL scritto
in chiaro: costruiscilo sempre con grep nella stessa riga:
`DATABASE_URL_TEST="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed 's#/decobrands_db#/decobrands_test_p1b#')" npx jest …`
(workdir `app/backend`).

## Compito
1. Lancia il gruppo documenti sopra, trova le cause degli errori e correggile (codice o fixture; non
   cancellare prove per farle passare: se una prova controllava un comportamento tolto da D-225,
   trasformala).
2. Lancia **tutte** le 64 suite a gruppi (circa 15 per volta) fino a 0 KO; `npx tsc --noEmit` in
   backend e frontend.
3. Carica davvero le skill (strumento `skill`): `postgresql-code-review` sulla migrazione,
   `owasp-security`, `code-review`, `ponytail-review`, `caveman`; correggi i rilievi veri.
4. Scrivi `strumenti/opencode/resoconto-p1b-agenti-da-integra.md` come chiede il pacchetto (file
   toccati con `git status`, migrazione, scelte su nomi delle colonne e `agente_id` della pratica,
   come è trattato `030`, gruppi jest ed esito, rilievi, punti critici per Ugo, «Da documentare»).
   Riepilogo massimo 10 righe.
