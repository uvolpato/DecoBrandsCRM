# Resoconto `ui1-pulsante-info-in-testata` (25/11/2026)

Riepilogo: il pulsante «i» non occupa più una riga sua. `Pannello` usa lo slot `info` già esistente; `Schede` ha un nuovo `info` per scheda, mostrato a destra della barra solo quando la scheda è attiva (barra con azioni fissate a destra via `position: sticky`). Spostati tutti gli usi che stavano su una riga dedicata; comportamento e `aria-label` invariati. `tsc` a 0 errori.

## Componenti cambiati
- `app/frontend/componenti/Schede.tsx`: `Scheda.info?: ReactNode`, renderizzato dentro `.schede-azioni` insieme ad `azioni` (visibile solo per la scheda attiva).
- `app/frontend/app/stile/stile.css`: `.schede-azioni` con `position: sticky; right: 0; background: var(--superficie)` così il pulsante resta a destra anche quando le schede scorrono.
- `Pannello` (invariato): usato il suo `info` già presente.

## Pagine toccate
- `clienti/VistaClienti.tsx`: «i» del cliente nella testata del pannello; «i» delle sedi nella barra della scheda Sedi.
- `fornitori/VistaFornitori.tsx`: «i» delle percentuali nella scheda Percentuali (bottone «Aggiungi scaglione» resta nel corpo).
- `soggetti/VistaSoggetti.tsx`: «i» di Ruoli, Sedi e Fatturazione nelle rispettive schede; bottoni di aggiunta restano nel corpo.
- `utenti/VistaUtenti.tsx`: «i» dei permessi nella scheda Permessi.
- `oggi/VistaOggi.tsx`: «i» delle scadenze nella scheda Prossime scadenze.
- `subagenti/VistaSubagenti.tsx`: «i» delle eccezioni nella scheda Eccezioni personali.
- `liquidazioni/VistaLiquidazioni.tsx`: «i» del report nella scheda Report subagenti; tolto il parametro `analisi` ormai inutile a `ReportSubagenti`.
- `componenti/page.tsx`: catalogo `Schede` aggiornato con `info`.
- `strumenti/regole-interfaccia.md`: regola 26d.

Lasciati invariati: Bollettini (il «i» è già nella barra del periodo, non su una riga sua) e Analisi (già nella testata del riquadro).

## Schermate da guardare
- Clienti → dettaglio: «i» accanto alla ragione sociale; scheda Sedi: «i» a destra delle schede.
- Soggetti → dettaglio, schede Ruoli / Sedi / Fatturazione.
- Fornitori → scheda Percentuali.
- Utenti → Permessi; Oggi → Prossime scadenze; Subagenti → Eccezioni; Liquidazioni → Report subagenti.
- A 768 px: le schede scorrono e il «i» resta a destra.

## Controlli
- `npx --prefix app/frontend tsc --noEmit -p app/frontend`: 0 errori.
- Skill caricate e applicate: `code-review`, `ponytail-review`, `vercel-composition-patterns`, `caveman`. Nessun rilievo bloccante.
- `graphify update .` eseguito.
