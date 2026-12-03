# Resoconto g1 — Guida in linea: registro imprevisti (D-254)

File modificato: `app/frontend/lib/guida.ts` (solo testi). Nessun altro file di codice.

## Voci aggiunte (righe del file dopo la modifica)

- **Oggi** — pulsante «Segnala imprevisto» (89); «da sapere» sul pulsante e sulla raccolta spenta di serie (111).
- **Documenti** — pulsante «Segnala imprevisto» sul documento aperto (141); «da sapere» con pannello «Perché questa modifica?» e salvataggio indipendente (215).
- **Pratiche** — pulsante «Segnala imprevisto» in testata (248); «da sapere» con spostamento, rilettura, percentuali, agenzie (338).
- **Bollettini** — pulsante «Segnala imprevisto» in testata del bollettino (370); «da sapere» con verifica e rettifiche (402).
- **Mandanti** — «da sapere» su percentuali e scaglioni (648).
- **Subagenti** — «da sapere» sulle eccezioni (681).
- **Clienti** — «da sapere» sulle agenzie (730).
- **Impostazioni**:
  - elenco delle sezioni a sinistra: aggiunta «Registro imprevisti» (803);
  - cosa raccoglie e perché (§18, nessuna AI ora), dove si consulta, con la frase «tracciamento delle modifiche» per la ricerca (818);
  - come si accende: spunta «Raccogli i motivi delle correzioni a mano», solo amministratore; ruoli Utenti/Amministratori, superutente sempre (819);
  - spento di serie; `FEATURE_REGISTRO_IMPREVISTI=off` nel `.env` del backend lo spegne comunque, `on` lo accende a forza (820).
- **Registro** — «da sapere»: come si accende e che da spenta la scheda Imprevisti non c'è (865).

Testi presi dalle parole vere dell'interfaccia (`app/backend/src/impostazioni.ts`, sezione `imprevisti`, e `PannelloImprevisto.tsx`): «Raccogli i motivi delle correzioni a mano», «Chiedi il motivo a», «Utenti», «Amministratori», «Perché questa modifica?», «Segnala imprevisto», «Non ora».

La ricerca della Guida guarda tutto il testo delle voci: «imprevisti» trova Impostazioni e Registro; «tracciamento delle modifiche» trova Impostazioni.

## Prove

- `.\app\frontend\node_modules\.bin\tsc.cmd --noEmit -p app\frontend\tsconfig.json` → nessun errore.
- `prepara.sh decobrands_test_e2e_g1` → database pronto, build ok, frontend copiato.
- `avvia-fe.sh` → frontend 8071 pronto.
- `giro.sh decobrands_test_e2e_g1 app_guida` → `app_guida exit=0 OK=26 KO=0`.

Nessun commit, nessuna modifica a `.env`, database di prova `decobrands_test_e2e_g1` (mai `decobrands_db`).
