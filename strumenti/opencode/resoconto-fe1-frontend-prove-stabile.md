# Resoconto fe1 — frontend di prova (8071) in una cartella stabile

## File toccati
- `strumenti/collaudo/e2e/prepara.sh`: `FE` predefinito `strumenti/collaudo/e2e/fe` (ricavato dalla posizione dello
  script, resta sovrascrivibile con `FE`); confronto di `package-lock.json` **prima** della copia (robocopy `/MIR` lo
  porta sempre aggiornato, quindi dopo non si distinguerebbe) e `npm --prefix "$FE" ci` solo se `node_modules` manca
  o il lock è diverso; intestazione aggiornata.
- `strumenti/collaudo/e2e/avvia-fe.sh` (**nuovo**): se la 8071 risponde non fa nulla; altrimenti avvia
  `npx next dev -p 8071` in un sottoprocesso su `FE` (niente `cd` nella shell chiamante), staccato con `nohup`,
  `BACKEND_URL=http://127.0.0.1:8012` (nome vero della variabile: `rewrites()` in `app/frontend/next.config.ts`),
  log in `uscita/fe-8071.log`, attesa fino a 120 s, poi «frontend 8071 pronto» o errore con il percorso del log.
- `strumenti/collaudo/e2e/giro.sh`: solo intestazione (uso: `prepara.sh <db>`, `avvia-fe.sh`, `giro.sh <db> <prove…>`).
- `.gitignore`: una riga, `strumenti/collaudo/e2e/fe/`.
- `app/README.md`: paragrafo sui tre script nella sezione «Prove nel browser».

## Esiti delle prove
- `bash -n` su `prepara.sh`, `avvia-fe.sh`, `giro.sh`: ok tutti e tre.
- `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e`: «database decobrands_test_e2e pronto», «build ok»,
  «frontend copiato», «node_modules pronto in FE».
- Seconda esecuzione dello stesso comando: stesse righe **senza** «node_modules pronto» (cioè `npm ci` saltato: il
  confronto del lock funziona).
- `bash strumenti/collaudo/e2e/avvia-fe.sh`: «frontend 8071 pronto»; `curl -s -o /dev/null -w "%{http_code}"
  http://127.0.0.1:8071/` → `200`. Seconda esecuzione: «frontend 8071 già acceso».
- Frontend **lasciato acceso** sulla 8071 (Turbopack), come chiede il pacchetto.

## Turbopack
Sì. `npx next dev -p 8071` senza `--webpack`: log `▲ Next.js 16.2.9 (Turbopack)`, `GET / 200`.
Niente collegamenti a `node_modules` di `app/frontend`, quindi il motivo del 26/11 (Turbopack che rifiuta i
`node_modules` fuori cartella) non si ripresenta.

## Dubbi
- `strumenti/collaudo/e2e/fe/` contiene `node_modules` (~centinaia di MB): è in `.gitignore`, ma resta sul disco.
- `npm --prefix "$FE" ci` installa nel prefisso indicato: verificato in pratica (il frontend è partito e serve le
  pagine), non solo per documentazione.
- Il primo giro dopo un cambio di dipendenze paga `npm ci` qualche decina di secondi in più: voluto.

## Da documentare
- In `app/README.md` è già scritto (fatto qui). Nella spec/guida non va nulla: sono script delle prove, non
  comportamento dell'app.
- **Aperto (file non ammesso)**: `strumenti/opencode/criticita.md` riga del 26/11 dice «da spostare `FE` in una
  cartella stabile»: ora è fatto, la riga va chiusa con il rimando a `avvia-fe.sh`.
