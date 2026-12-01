# uso: prepara.sh <database> — rifà il database delle prove nel browser (solo decobrands_test*), build del backend
# e copia del frontend nella cartella servita da `next dev` sulla 8071 (FE). Poi: avvia-fe.sh, giro.sh <database> <prove...>
# FE predefinito: strumenti/collaudo/e2e/fe (dentro il progetto, stabile); sovrascrivibile con la variabile FE.
SP="$(cd "$(dirname "$0")" && pwd)"
FE="${FE:-$SP/fe}"
case "$1" in decobrands_test*) ;; *) echo "solo database decobrands_test*"; exit 1;; esac
cd /c/Progetti/Decobrands_CRM/app/backend
B=$(grep ^DATABASE_URL= .env | cut -d= -f2-); E=$(echo $B | sed "s#/decobrands_db#/$1#")
node -e "const {Client}=require('pg');const c=new Client({connectionString:process.argv[1].replace(/\/decobrands_db.*/,'/postgres')});(async()=>{await c.connect();await c.query('DROP DATABASE IF EXISTS $1 WITH (FORCE)');await c.query('CREATE DATABASE $1');await c.end()})()" "$B" || exit 1
DATABASE_URL="$E" npx prisma migrate deploy > /dev/null 2>&1 && DATABASE_URL="$E" npx prisma db seed > /dev/null 2>&1 && echo "database $1 pronto" || exit 1
rm -rf dist-prove; npx tsc -p tsconfig.build.json --outDir dist-prove > /dev/null 2>&1 && echo "build ok" || exit 1  # cartella sua: non tocca dist del backend di Ugo (start:dev)
# /MIR porta anche package-lock.json: per sapere se serve npm ci va confrontato prima della copia
cmp -s /c/Progetti/Decobrands_CRM/app/frontend/package-lock.json "$FE/package-lock.json" || LOCK_DIVERSO=1
FEW="$(cygpath -w "$FE")"  # robocopy vuole percorsi Windows, non /c/... (difetto a6)
powershell -NoProfile -Command "robocopy C:\Progetti\Decobrands_CRM\app\frontend '$FEW' /MIR /XD node_modules .next /NFL /NDL /NJH /NJS | Out-Null; if (\$LASTEXITCODE -lt 8) { 'frontend copiato' } else { exit 1 }" || exit 1
# npm ci solo quando serve: node_modules assente o dipendenze cambiate (FE non ha collegamenti a app/frontend)
if [ ! -d "$FE/node_modules" ] || [ -n "$LOCK_DIVERSO" ]; then
  export PATH="/c/Program Files/nodejs:$PATH"
  npm --prefix "$FE" ci > /dev/null 2>&1 && echo "node_modules pronto in FE" || exit 1
fi
