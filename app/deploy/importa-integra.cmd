@echo off
rem Import iniziale da Integra in esercizio (D-228), in un colpo solo:
rem   1. viste integra_v_* (importa le foreign table mancanti e rifa' le sei viste, come postgres)
rem   2. backup del database   3. prova a vuoto   4. import vero, dopo SI
rem Uso, da cmd.exe:  C:\Decobrands\app\deploy\importa-integra.cmd
rem Integra si legge SOLTANTO (D-100). L'import vuole l'anagrafica del CRM vuota (subito dopo il setup).
setlocal EnableDelayedExpansion
where psql >nul 2>&1 || (
  for /d %%v in ("C:\Program Files\PostgreSQL\*") do if exist "%%v\bin\psql.exe" set "PGPATH=%%v\bin"
  if defined PGPATH set "PATH=!PGPATH!;!PATH!"
)
call "%~dp0node24.bat"
set "BACK=%~dp0..\backend"
set "ENVFILE=%BACK%\.env"
set "PGCLIENTENCODING=UTF8"

set "DBURL="
for /f "usebackq delims=" %%u in (`powershell -NoProfile -Command "$m=Select-String -LiteralPath '%ENVFILE%' -Pattern '^DATABASE_URL=(.+)$'; if($m){$m.Matches[0].Groups[1].Value.Trim().Trim([char]34)}"`) do set "DBURL=%%u"
if "!DBURL!"=="" (echo DATABASE_URL non trovato in %ENVFILE% & goto errore)
rem server, porta e nome del database dal DATABASE_URL: le viste si rifanno come postgres sullo stesso database
for /f "usebackq tokens=1-3" %%a in (`powershell -NoProfile -Command "$u=[uri]('!DBURL!'.Split('?')[0]); $p=$u.Port; if($p -lt 1){$p=5432}; '{0} {1} {2}' -f $u.Host,$p,$u.AbsolutePath.TrimStart('/')"`) do (
  set "PGHOST_=%%a" & set "PGPORT_=%%b" & set "PGDB_=%%c"
)
echo Database del CRM: !PGDB_! su !PGHOST_!:!PGPORT_!

echo.
echo == 1. Viste di Integra (ti chiede la password di postgres)
psql -h !PGHOST_! -p !PGPORT_! -U postgres -d !PGDB_! -v ON_ERROR_STOP=1 -f "%~dp0viste-integra.sql" || (echo Viste non riuscite: niente e' cambiato. & goto errore)

rem Le viste integra_v_* stanno nel database del CRM: se la .env non ha PONTE_URL o la ha vuota (e le Impostazioni non
rem hanno la sezione Integra) l'import le legge dallo stesso DATABASE_URL. dotenv non sovrascrive.
findstr /b /r /c:"PONTE_URL=.." "%ENVFILE%" >nul 2>&1 || for /f "tokens=1 delims=?" %%q in ("!DBURL!") do set "PONTE_URL=%%q"
cd /d "%BACK%" || goto errore
if not exist "node_modules" (
  echo Primo giro: installo le dipendenze del backend
  call npm ci --no-audit --no-fund || goto errore
)

echo.
echo == 2. Backup del database
call "%~dp0backup.cmd" || (echo Backup non riuscito: mi fermo & goto errore)

echo.
echo == 3. Prova a vuoto (una transazione, poi torna indietro: non scrive niente)
call npx ts-node prisma/importa-integra.ts --prova || goto errore

echo.
set "RISPOSTA="
set /p RISPOSTA=Se i numeri tornano scrivi SI e premi Invio per importare davvero: 
if /i not "!RISPOSTA!"=="SI" (echo Import annullato. & goto fine)

echo.
echo == 4. Import (una sola transazione)
call npx ts-node prisma/importa-integra.ts || goto errore

echo.
echo Fatto. Poi: Mandanti, Aggiungi mandante (03266 Gasper, 03265 Ing's, 03635 Gries, 03177 Arte, 03176 Packara).
echo Non serve riavviare: sono solo dati.
goto fine

:errore
echo.
echo *** Non riuscito: guarda il messaggio qui sopra. Viste, prova e import girano ciascuno
echo *** in una sola transazione: un passo fallito non lascia niente a meta'.
:fine
echo.
pause
endlocal
