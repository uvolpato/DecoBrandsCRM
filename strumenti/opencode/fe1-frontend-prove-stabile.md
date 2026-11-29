# Pacchetto fe1 — frontend di prova (8071) in una cartella stabile

Modello: `deepseek/deepseek-flash` (script delle prove, nessun codice dell'app).

## Problema
`strumenti/collaudo/e2e/prepara.sh` copia `app/frontend` nella cartella `FE` servita da `next dev` sulla 8071, ma
`FE` punta allo scratchpad di una sessione vecchia di Claude (`C:/Users/uvolp/AppData/Local/Temp/claude/.../scratchpad/fe`):
può sparire, non ha `node_modules`, e nessuno script avvia il `next dev` sulla 8071. Il 26/11 si è aggirato a mano:
collegamento a `node_modules` + `next dev --webpack -p 8071` con `BACKEND_URL=http://127.0.0.1:8012`
(Turbopack rifiuta i `node_modules` collegati fuori dalla cartella).

## Compito
1. Nuova cartella stabile **dentro il progetto**: `strumenti/collaudo/e2e/fe/` (aggiungila a `.gitignore`).
   `prepara.sh` la usa come `FE` predefinito (resta sovrascrivibile con la variabile `FE`).
2. `prepara.sh`: dopo la copia (robocopy `/MIR` che esclude `node_modules` e `.next`, come ora), se in `FE` manca
   `node_modules` **oppure** `package-lock.json` è diverso da quello di `app/frontend`, lancia `npm ci` in `FE`
   (con `npm --prefix`, niente `cd`). Così niente collegamenti: Turbopack o webpack vanno bene tutti e due.
3. Nuovo script `strumenti/collaudo/e2e/avvia-fe.sh`: se la 8071 risponde già non fa nulla; altrimenti avvia
   `next dev -p 8071` in `FE` con `BACKEND_URL=http://127.0.0.1:8012` (controlla in `app/frontend` il nome vero
   della variabile che usa il proxy verso il backend: `next.config.*`), staccato dalla shell (`nohup … &` va bene
   **solo dentro lo script**, che poi aspetta fino a 120 s che la 8071 risponda e scrive «frontend 8071 pronto»
   o esce con errore). Log in `strumenti/collaudo/e2e/uscita/fe-8071.log`.
   Prima prova senza `--webpack`; se Turbopack non va, usa `--webpack` e scrivi il perché in un commento.
4. Aggiorna l'intestazione di `prepara.sh` e `giro.sh` (uso: `prepara.sh <db>`, `avvia-fe.sh`, `giro.sh <db> <prove…>`)
   e la sezione sulle prove nel browser di `app/README.md` (se c'è; altrimenti scrivi il testo nel resoconto).

## File ammessi
- `strumenti/collaudo/e2e/prepara.sh`, `strumenti/collaudo/e2e/giro.sh` (solo l'intestazione), `strumenti/collaudo/e2e/avvia-fe.sh` (nuovo)
- `.gitignore` (una riga)
- `app/README.md` (solo la parte sulle prove nel browser)
- `strumenti/opencode/resoconto-fe1-frontend-prove-stabile.md` (nuovo)

Vietati: `app/frontend/**`, `app/backend/**` (codice), `.env`, `decobrands_db`, porte 8001/8002, Integra.
Un pacchetto (j1) può aver appena finito di lavorare su `app/backend/test`: non toccarlo.

## Regole
- Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd` nei tuoi comandi, niente `/tmp`, niente `&`
  nei tuoi comandi (solo dentro `avvia-fe.sh`), niente lettura di `.env`.
- Se `node`/`npm` non si trovano: `export PATH="/c/Program Files/nodejs:$PATH"` nello stesso comando.
- Codice minimo (ponytail), commenti brevi in italiano.

## Skill (strumento `skill`)
`caveman`, `ponytail-review` sul tuo diff.

## Prove
- `bash -n` su tutti e tre gli script.
- `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e` deve finire con «database … pronto», «build ok»,
  «frontend copiato» e `node_modules` presente in `FE`.
- `bash strumenti/collaudo/e2e/avvia-fe.sh` deve scrivere «frontend 8071 pronto»; poi
  `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8071/` (200 o 307). Lascia il frontend acceso:
  il giro nel browser lo lancia Claude Code.

## Resoconto
`strumenti/opencode/resoconto-fe1-frontend-prove-stabile.md`: file toccati, esiti delle prove, Turbopack sì/no,
dubbi. Riepilogo finale di massimo 10 righe.
