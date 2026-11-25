# Pacchetto `p5-linea-solleciti-bollettino-sedi` — la linea dove manca ancora (D-226)

Modello: DeepSeek V4 pro. Backend + frontend. Parte dal commit `4679754` (P4).
In parallelo gira `p5-doc-linee` (solo documentazione): **non toccare** `*.md` della radice,
`app/frontend/lib/guida.ts`, `prototipo-alternativo/**`, `piano-lavoro-crm.md`.

## Leggi prima
- `strumenti/opencode/resoconto-p3-backend-linee.md` §8 e `resoconto-p4-frontend-linee-anagrafiche.md` §6
  (i tre punti sotto vengono da lì).
- `CLAUDE.md` §4 regole 0 e 0b (V12, V13), §3 regole delle pagine.
- graphify: `graphify query "<domanda>"` prima di grep o letture; dopo le modifiche `graphify update .`.

## Compito
1. **Solleciti per linea**: `GET /api/solleciti/*` accettano `?linea=` (stessa validazione delle altre
   rotte lineate di P3, default `rappresentanza`) e lo passano al calcolo. In Oggi (e dove altro si
   chiamano) i pulsanti «Prepara i solleciti» mandano la linea scelta.
2. **Bollettino di dettaglio**: `GET /api/bollettini/:id` restituisce `linea` (dalla riga). La pagina
   Bollettino la mostra in testata **in sola lettura** (etichetta, non selettore: il bollettino è di
   una linea sola). Le scritture continuano a usare la linea della riga sul server.
3. **Sede del cliente con id**: la lista/dettaglio soggetti dà, per un soggetto-sede, l'id del
   soggetto padrone (campo in più nella risposta, niente migrazioni se il dato c'è già; se serve una
   migrazione **fermati e scrivilo nel resoconto**). Il link «sede di <cliente>» apre la scheda esatta
   del padrone invece di `?q=<nome>`.

## Regole
- V12: la linea arriva dal browser solo come scelta; il server la valida (enum) e ricalcola. V13 se
  scrivi su più tabelle (qui non dovrebbe servire).
- Permessi invariati sulle rotte toccate.
- Niente `cd`, niente `/tmp`, niente `&`, niente lettura di `.env` (URL con `grep` come `giro.sh`);
  mai `decobrands_db`, mai le porte 8001/8002, Integra vero mai.

## Prove (0 KO)
- Backend: `npm test` (db `decobrands_test`) con prove nuove per `?linea=` sui solleciti (valore non
  valido → 400; distribuzione ≠ rappresentanza sui dati di seed se possibile), `linea` nel bollettino,
  id del padrone della sede.
- Tipi del frontend: `npx --prefix app/frontend tsc --noEmit -p app/frontend`.
- Browser: `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_p5 && bash strumenti/collaudo/e2e/giro.sh decobrands_test_p5 app_oggi app_bollettino app_bollettini app_soggetti app_clienti`
  (timeout alto, niente `&`); aggiorna le prove se il comportamento atteso cambia.

## Skill (strumento `skill`)
`owasp-security`, `code-review`, `ponytail-review`, `nestjs-best-practices`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p5-linea-solleciti-bollettino-sedi.md`: file toccati, rotte cambiate
(contratto), prove con esiti, rilievi delle skill e cosa hai corretto, punti critici. Riepilogo ≤ 10 righe.
