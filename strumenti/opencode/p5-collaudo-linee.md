# Pacchetto `p5-collaudo-linee` — collaudo della Rappresentanza dopo P0–P8, S1, F1

Modello: DeepSeek V4 pro. Prove + correzioni piccole. Ore **approvate** (8 h, 26/11/2026).
Il frontend 8001 è **spento** da Claude Code per questo pacchetto: puoi usare `prepara.sh` + `giro.sh`
(server di prova 8071/8012). Non toccare 8002 (backend di Ugo).

## Da collaudare (commit dal 25/11)
p5c (chiavi per id), ui1 (pulsante «i» in testata/barra schede), ui2 (codice soggetto → Soggetti), i1/i1b
(codice Integra dal ruolo), S1 (codice per sede, segmento «Sedi»), F1/F1b (fornitori abilitati, griglia e
Modifica le regole, documento di fornitore non abilitato), P7 (codice del cliente sul soggetto, ricerca
guidata cliente → sede, codice per indirizzo), P8 (scheda Storico, «Allinea ora» in Stato del sistema).

## Compito
1. **Prove nel browser** (`strumenti/prove/app_*.py`, Playwright; skill `webapp-testing`,
   `playwright-best-practices`): aggiorna le prove esistenti rotte dai cambi e aggiungine dove mancano per i
   punti sopra. Schermate a **1440 e 768 px** delle pagine toccate (Clienti dettaglio + Sedi, Soggetti
   segmento Sedi, Fornitori dettaglio, Documenti con fornitore non abilitato, Stato del sistema, Storico).
   Guarda le schermate e scrivi nel resoconto cosa non va. Schede con `.schede-barra [role=tab]`.
   Giro: `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e && bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e app_...`.
2. **Numeri sul seed** (piano §12): liquidazione, bollettini, Analisi sul seed uguali al prototipo dopo le
   linee (Rappresentanza). Nel seed i fornitori devono essere **abilitati** (D-236): controllalo.
3. **Controlli mancati di P7** (strumento `skill`, caricati davvero): `postgresql-code-review` e
   `ponytail-review` sul diff di `b917701` (`git show b917701 -- app/backend`). Correggi i rilievi veri.
4. Correzioni piccole che emergono: fai tu; quelle grosse: elencale nel resoconto senza farle.

## Regole
V12, V13. Integra mai, `decobrands_db` mai (solo db di prova). Niente `cd`, `/tmp`, `&`, `.env`.
`graphify update .` dopo. Alla fine **ferma** i server di prova (8071/8012) che hai acceso.

## Prove (0 KO)
Giri nel browser toccati a 0 KO; `npx jest --silent > strumenti/opencode/uscita-p5-jest.log 2>&1` completo 0 KO;
`tsc` del frontend.

## Skill (strumento `skill`)
`webapp-testing`, `playwright-best-practices`, `postgresql-code-review`, `ponytail-review`, `code-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p5-collaudo-linee.md`: giri e esiti, schermate (percorsi) e cosa si vede,
numeri sul seed, rilievi delle skill, correzioni fatte, problemi aperti. Riepilogo ≤ 8 righe.
