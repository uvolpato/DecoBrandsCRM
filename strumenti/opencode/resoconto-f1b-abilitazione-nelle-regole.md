# Resoconto — `f1b-abilitazione-nelle-regole`

L'abilitazione alla linea diventa un parametro della griglia, modificato dalla finestra «Modifica le regole».
Esecutore: DeepSeek V4 pro (OpenCode). Nessun commit né push.

## Riepilogo

Nel dettaglio del fornitore i flag `abilitato_rappresentanza` / `abilitato_distribuzione` stanno ora nella
griglia dei parametri («Sì/No») e si cambiano dalla finestra **«Modifica le regole»** con due caselle come
«Spese nella base». Rimossi la casella a sé sotto la griglia e la chiamata `abilita` (usava già lo stesso
`PUT /fornitori/:id`). **Backend invariato**: i due campi erano già in `ModificaFornitore`/`CAMPI_REGOLE`
(V13, registro D-31 prima/dopo, `@Richiede('dati.condizioni')`); nessun endpoint separato da eliminare.

## Scelte da confermare

- **«se la Distribuzione è accesa»**: non esiste un flag a runtime — il selettore di linea mostra sempre
  entrambe le linee (D-226, D-231). Ho mostrato **entrambe le righe** («Abilitato alla Rappresentanza» e
  «Abilitato alla Distribuzione») nella griglia e nella finestra. Se in futuro compare un interruttore che
  spegne la Distribuzione, si gaterà la sola riga della Distribuzione su quel flag.

## Prove (0 KO)

`npm test -- --runTestsByPath test/fornitori.spec.ts test/fornitori-abilitati.spec.ts test/codice-fornitore-sede.spec.ts`:
3 suite, 23 prove verdi. `npx tsc --noEmit` (frontend) pulito. `graphify update .` eseguito.

## Documentazione

`strumenti/regole-interfaccia.md` regola 22b (Ugo, 25/11/2026); `app/frontend/lib/guida.ts` voci
«Modifica condizioni» e «Abilitato alla linea» + campo nella finestra «Condizioni del fornitore»;
`specifica-crm-provvigioni.md` §7.4 (Perché f1b) e testa a 9.16.
