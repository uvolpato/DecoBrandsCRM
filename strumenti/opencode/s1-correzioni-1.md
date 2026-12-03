# s1 — correzioni 1 (dalle schermate guardate da Claude)

Stesse regole, file ammessi e prove del pacchetto `s1-selezione-multipla-documenti.md`. Aggiorna il resoconto
(sezione «Correzioni 1»).

1. **Documenti, «Seleziona tutti» sovrapposto all'elenco** (1440 e 768): la riga fissa di «Seleziona tutti» è
   trasparente e l'elenco le scorre sotto: a 1440 il primo documento è coperto e si legge «03/12/2026 10:54 · caricato
   da —» attraverso; a 768 spunta il bollino «Da controllare» del documento sopra. Serve sfondo pieno (stesso colore del
   pannello) e il primo elemento dell'elenco non deve finire sotto la riga all'apertura. Meglio ancora: metti
   «Seleziona tutti» **dentro la barra dei selezionati** o subito sopra l'elenco senza `sticky`, se così è più semplice.
2. **Documenti 1440, barra stretta**: nella colonna sinistra «Togli» va a capo su una seconda riga da sola. Tieni la
   barra su una riga (testi brevi, «Togli» come pulsante testo accanto) o fai andare a capo in modo ordinato.
3. **Scartati 768, tabella schiacciata**: con la barra dei selezionati la tabella è alta ~170 px, la seconda riga è
   tagliata e sotto resta mezza pagina vuota. Le DataTable riempiono lo spazio disponibile (regola del progetto): la
   barra non deve rompere il calcolo dell'altezza. Verifica anche a 1440 e senza selezione.
4. **Ordine dei blocchi** (backend, le tre rotte multiple): ordina gli id in modo crescente prima del ciclo
   `FOR UPDATE`, così due operazioni multiple contemporanee non si bloccano a vicenda (deadlock). Commento `// D-255 §19`.

Nuove schermate a 1440 e 768 (Documenti con selezione e elenco scorso un po' in giù; Scartati con 1 e con 2+ righe
selezionate) nella stessa cartella; rilancia `app_selezione_multipla`, `app_documenti`, `app_scartati` e la Jest
`selezione-multipla.spec.ts`: 0 KO.
