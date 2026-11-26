# Resoconto — P8 allineamento con Integra e storico (D-230)

Modello: DeepSeek V4 pro. Fatto.

## Riepilogo

- **Servizio**: ogni minuto legge le righe modificate (date `*_dtvar` → `modificato_il` delle viste); **confronto completo notturno** (`@Cron('30 2 * * *')`) che segna le righe sparite «non più in Integra» (`soggetti.fuori_integra_il`, mai cancellate). Tutte le viste si leggono **prima** di scrivere: un ponte che cade non tocca i dati.
- **Storico**: `modifiche` una riga per campo cambiato, autore «Integra» e chiave di Integra (migrazione additiva `chiave`+`autore`+`fuori_integra_il`). Il ruolo si segue per `id_integra` (stabile), non per codice.
- **Segnalazioni** (registro D-31, livello attenzione): P.IVA, agente e codice cambiati + `integra.sparita`; testi in `COSA_FARE`.
- **Pagine**: scheda *Storico* su soggetto/cliente/fornitore (`StoricoTab.tsx`); *Stato del sistema* con pulsante **«Allinea ora»** (permesso `sistema.impostazioni`).
- **Scelta V13**: una transazione **per soggetto** (soggetto + ruolo + storico + segnalazione insieme), documentata in §19 D-230.
- Flag nostri (`abilitato_*` D-236, codici D-227/D-234) intatti.

## File toccati

- `app/backend/src/integra.ts` (lettura prima di scrivere, storico per campo, segnalazioni, `confrontoCompleto`+`sparisce`, cron notturno, `identita` per `id_integra`), `app/backend/src/modifiche.ts` (nuovo), `soggetti.ts`/`clienti.ts`/`fornitori.ts` (campo `storico` nei dettagli), `sistema.ts` (cosa fare + contatore), `registro.ts` (codici segnalazione), migrazione `20261127090000_allineamento_integra_storico`, `schema.prisma`.
- `app/frontend/componenti/StoricoTab.tsx` (nuovo), `VistaSistema.tsx` («Allinea ora»), `VistaSoggetti.tsx`/`VistaClienti.tsx`/`VistaFornitori.tsx` (scheda Storico), `lib/guida.ts`.
- Documentazione: `specifica-crm-provvigioni.md` (versione 9.19, §19 D-230 «fatto P8»), `prototipo-alternativo/assets/guida.js`, `prototipo-crm/specifica.html` (rigenerato).

## Prove

- `npx jest --silent` completo: **74 suite, 1044 passati, 1 saltato** (`strumenti/opencode/uscita-p8-jest.log`).
- `integra.spec.ts` con 7 prove nuove D-230: storico per campo (autore Integra), P.IVA/agente/codice cambiati, riga sparita, giro fallito senza dati toccati, flag nostri intatti, «Allinea ora» con/senza permesso → **66 passati**.
- `npx tsc --noEmit` backend e frontend: puliti. `graphify update .` eseguito.

## Skill di controllo caricate

`owasp-security`, `postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`. Esiti: nessuna iniezione (query parametriche), migrazione additiva senza toccare dati; tolto `cambia` rimasto inutilizzato dopo `campiCambiati`.

## Resta aperto

- «Non più in Integra» è marcato sul **master** (`soggetti`): un ruolo che sparisce mentre il soggetto resta (es. fornitore che smette di esserlo ma resta cliente) non è segnalato a parte. Si può estendere al ruolo se servirà.
- Il confronto notturno gira col cron `30 2 * * *`; i giri caduti non si riprendono (le viste si rileggono al giro dopo per l'anomalia `integra.riga`, il margine di 1 giorno copre il resto).
