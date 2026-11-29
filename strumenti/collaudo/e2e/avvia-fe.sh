# uso: avvia-fe.sh — avvia il frontend di prova (copia in FE, vedi prepara.sh) su 8071, staccato,
# con il proxy verso il backend di prova 8012 (BACKEND_URL, app/frontend/next.config.ts).
# Se la 8071 risponde già non fa nulla. Log: strumenti/collaudo/e2e/uscita/fe-8071.log
SP="$(cd "$(dirname "$0")" && pwd)"
FE="${FE:-$SP/fe}"
export PATH="/c/Program Files/nodejs:$PATH"
OUT="${E2E_OUT:-$SP/uscita}"; mkdir -p "$OUT"

risponde() { [ "$(curl -s -o /dev/null -m 2 -w '%{http_code}' http://127.0.0.1:8071/)" != "000" ]; }

if risponde; then echo "frontend 8071 già acceso"; exit 0; fi
[ -d "$FE/node_modules" ] || { echo "manca $FE/node_modules: lancia prima prepara.sh"; exit 1; }

# cd in un sottoprocesso: npx trova il next di FE, la shell che chiama non si sposta
( cd "$FE" && BACKEND_URL=http://127.0.0.1:8012 nohup npx next dev -p 8071 > "$OUT/fe-8071.log" 2>&1 & )

for i in $(seq 1 60); do
  risponde && { echo "frontend 8071 pronto"; exit 0; }
  sleep 2
done
echo "frontend 8071 NON pronto: guarda $OUT/fe-8071.log"; exit 1
