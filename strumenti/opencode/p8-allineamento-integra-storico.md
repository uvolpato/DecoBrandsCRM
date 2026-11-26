# Pacchetto `p8-allineamento-integra-storico` — allineamento con Integra e storico (D-230)

Modello: DeepSeek V4 pro (Integra, sincronizzazione, migrazione). Backend + frontend + documentazione.
Parte dopo `p7-codice-valido-ricerca-guidata`. Ore **approvate da Ugo il 26/11/2026** (8 h).

## Leggi prima
`specifica-anagrafica-integra.md` (D-230, riga P8 di §7); `specifica-crm-provvigioni.md` §19 D-230, D-31;
`app/backend/src/integra.ts` (sincronizzazione attuale; `identita()` legge il codice dal ruolo dopo i1b, D-228).
graphify: `graphify query "sincronizzazione integra dtvar storico modifiche"`.

## Compito
1. **Servizio ogni minuto** dalle date `*_dtvar` di Integra (solo righe cambiate dall'ultimo giro) e
   **confronto completo notturno**. Giri in `servizi_esecuzioni`; un giro fallito non tocca i dati (V13: un
   giro = una transazione per soggetto o per lotto, scrivi la scelta).
2. **Storico**: `modifiche` una riga per campo cambiato, autore «Integra». Righe sparite da Integra segnate
   «non più in Integra» (niente cancellazioni). Segnalazioni nel registro (D-31) per P.IVA cambiata, agente
   cambiato, codice cambiato.
3. **Pagine**: scheda *Storico* nel dettaglio di soggetto/cliente/fornitore (componenti esistenti);
   *Stato del sistema* con ultimo giro, esito e pulsante «Allinea ora» (permesso di amministrazione esistente).
4. I dati nostri (es. `abilitato_*` dei fornitori D-236, codici del fornitore D-227/D-234) **non** si toccano.
5. **Documentazione**: §19 D-230 (stato), *Perché*, guida nei due file, versione in testa;
   `python strumenti/genera-pagine-doc.py`.

## Regole
V12, V13. Integra vero mai; ponte vero mai (prove sul ponte di prova, `npm run ponte:prova`); `decobrands_db`
solo `SELECT`. Migrazione additiva solo se serve, provata su `decobrands_test`; su `decobrands_db` la applica
Claude Code. Niente `cd`, `/tmp`, `&`, `.env` letto. Niente `next dev` né giro nel browser; non toccare
8001/8002. `graphify update .` dopo.

## Prove (0 KO)
Riga cambiata in Integra (ponte di prova) → aggiornata al giro, una riga di storico per campo; riga sparita →
«non più in Integra»; giro fallito → nessun dato cambiato; flag nostri intatti; «Allinea ora» con e senza
permesso. `npm test` completo; `tsc` del frontend.

## Skill (strumento `skill`)
`owasp-security`, `postgresql-code-review`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-p8-allineamento-integra-storico.md`. Riepilogo ≤ 8 righe.
