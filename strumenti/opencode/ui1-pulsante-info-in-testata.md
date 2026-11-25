# Pacchetto `ui1-pulsante-info-in-testata` — il pulsante «i» non occupa una riga sua

Modello: DeepSeek Flash. Solo frontend (`app/frontend`). In parallelo gira `pd1-viste-articoli-giacenze`
(SQL, ponte, `app/backend/src/integra.ts`): non toccare `app/backend/**`, `strumenti/*.sql`.

## Segnalazione di Ugo (25/11/2026, schermata di Clienti → dettaglio del cliente)
Il pulsante informazioni «i» sta su una **riga vuota tutta sua**, due volte:
1. sotto i dati del cliente (dopo «Dati da Integra: …») → deve stare **nella testata del riquadro**, a
   destra, sulla stessa riga del titolo (ragione sociale del cliente);
2. sotto la barra delle schede «Agenzie · Sedi · Pratiche» (scheda Sedi) → deve stare **nella barra
   delle schede**, a destra, sulla stessa riga delle schede.
Lo spazio verticale sprecato è il problema.

## Compito
1. Trova il componente del pulsante «i» e quelli del riquadro (Pannello) e delle schede (Schede) in
   `app/frontend/componenti/`. graphify: `graphify query "pulsante informazioni riquadro schede"` prima di grep.
2. Correggi **nel componente**, non solo in Clienti: il riquadro accetta azioni in testata (se c'è già
   uno slot per le azioni, usalo) e le schede accettano azioni a destra della barra. Poi sposta lì il «i»
   in **tutte** le pagine dove oggi sta su una riga a sé (cerca tutti gli usi).
3. Il comportamento del pulsante (cosa apre) non cambia. Accessibilità: `aria-label` invariato.
4. A 768 px la barra delle schede non deve andare a capo male: se non c'è spazio, il «i» resta a destra
   e le schede si accorciano/scorrono come oggi.
5. Aggiungi la regola in `strumenti/regole-interfaccia.md`: «Il pulsante informazioni sta nella testata
   del riquadro o nella barra delle schede, mai su una riga sua» (Ugo, 25/11/2026).

## Regole
Niente `cd`, niente `/tmp`, niente `&`. **Niente giro nel browser e niente `next dev`**: Ugo ha l'app
accesa sulla 8001 dalla stessa cartella; non toccare 8001/8002. `graphify update .` dopo.

## Prove
`npx --prefix app/frontend tsc --noEmit -p app/frontend` a 0 errori.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `vercel-composition-patterns`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-ui1-pulsante-info-in-testata.md`: componenti cambiati, pagine toccate,
schermate da guardare. Riepilogo ≤ 5 righe.
