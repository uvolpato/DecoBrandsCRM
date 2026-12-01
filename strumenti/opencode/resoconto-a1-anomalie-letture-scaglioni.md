# Resoconto a1 — letture (uno alla volta), data degli scaglioni, ordini antecedenti

Pacchetto `strumenti/opencode/a1-anomalie-letture-scaglioni.md` (D-246). Tre anomalie segnalate da Ugo il 01/12. Fatto e collaudato.

## 1. Documenti in coda: partono in parallelo, poi uno alla volta

**Causa.** `giroLettura` (D-245) lancia fino a N posti in parallelo, ma ogni posto **esce appena trova la coda vuota** (`if (esito === 'vuota') return;`, `app/backend/src/lettura.ts`). Un lotto già in coda viene letto davvero in parallelo (verificato con una prova: massimo 3 `in_lettura` insieme), ma i documenti che **arrivano durante il giro** (a ondate, dall'email o dal caricamento) trovano i posti già usciti: restano in coda fino al timer dopo (15 s), che — avendone ormai uno solo — li legge **uno alla volta**. Il timer di 15 s resta l'unico svegliatore dei nuovi documenti, e ogni giro successivo parte con pochi documenti.

**Correzione (minima).** In `giroLettura`, quando un posto trova la coda vuota **non esce subito**: attende 1 s e ricontrolla una volta (`ATTESA_VUOTA_MS`, due controlli vuoti di fila = fine del giro). Così i documenti che arrivano a ondate durante il giro vengono presi dai posti ancora vivi, fino a N insieme, senza aspettare il timer. Il timer resta solo il ripiego per i documenti che arrivano a giro finito.

**Prova.** `test/lettura.spec.ts`, nuova prova «documenti arrivati durante il giro»: 1 documento in coda, il lettore finto ne aggiunge altri 2 durante la prima lettura → un solo `giroLettura` li legge tutti e 3, 0 in coda. Senza la correzione ne resterebbero 2 in coda. Le prove esistenti (lotto di 5, errore del servizio che ferma il giro) restano verdi.

## 2. Nell'agenzia non posso modificare la data, prende quella dell'ordine

**Causa.** La finestra `FormPercentuali` ha la data «Valide dal» **disabilitata** in due casi: in modifica (`validoDalFisso={!!formPct.scaglione}` in `VistaMandanti.tsx`) e da «Apri la pratica» (`validoDalFisso` in `VistaDocumento.tsx`). La prima versione, creata con la data di un ordine, non si può più spostare indietro. In più, se la data fosse libera, `salva()` ricompone la versione copiando «gli scaglioni in vigore a quella data»: prima della prima versione non c'è nulla → la versione nascerebbe con un solo scaglione (incompleta).

**Correzione (minima).** La data è sempre modificabile (via `validoDalFisso` tolto ovunque, il prop è sparito); la data dell'ordine resta solo una **proposta**. In `salva()` (D-168), quando si sposta la data **prima della prima versione**, la base è la versione dello scaglione modificato (non più «in vigore», che è vuota): la versione si sposta intera indietro con tutti gli scaglioni. V12 rispettato: il server ricontrolla data (chiusura) e soglie come sempre (`dopoChiusura`, `controllaSoglie`, `controllaPct`).

**Prova.** `test/percentuali.spec.ts`, nuova suite «spostare la prima versione indietro»: un mandante nuovo con versione dal 2026-09-01 → il motore non ha scaglioni per il 2026-06-01; una versione nuova dal 2026-07-01 (dopo l'ultima chiusura del seed) → il motore la vede dal 2026-07-15.

## 3. Con gli ordini antecedenti poi non la legge

**Causa (verificata in `motore/`).** `scaglione` sceglie la soglia con `soglieInVigore`, che filtra `valido_dal <= data` (`motore/motore.ts`). Una pratica con data **prima della prima versione** non ha soglie → `percentuali` torna `null` → provvigione «da decidere» (agente null), nessuna anomalia (D-113: senza versione non è un'anomalia di sconto medio). In più `nuovaPratica` rifiuta di aprire la pratica (`scaglione_mancante`, `documenti.ts`) e obbliga a creare la versione proprio alla data dell'ordine: da qui nasce la prima versione «troppo tardi».

**Non ho introdotto regole nuove sui soldi** (es. usare la prima versione anche all'indietro): spostando indietro la data della versione (punto 2) le pratiche precedenti **trovano la provvigione**. Il ricalcolo è già agganciato: POST/PUT delle percentuali chiamano `ricalcolaDocumentiAperti` → `salvaCalcolo` → `calcoloDocumento`, che ricalcola i `calcolo` dei documenti aperti (i congelati restano, D-183). La prova del punto 2 lo verifica dal lato motore.

## Prove ed esito

- **Jest** (database `decobrands_test_m1`): `lettura.spec.ts` **22 passati** (1 nuova), `coda.spec.ts` **6 passati**, `percentuali.spec.ts` **37 passati** (2 nuove) — 0 KO.
- **`tsc --noEmit`** backend e frontend: **puliti** (exit 0).
- **Browser**: non toccato nulla di visivo (la finestra resta identica, solo il campo data non è più disabilitato); nessuna schermata necessaria.

## Review

- **Sicurezza (`owasp-security`)**: nessun rilievo. Punto 1: nessun input esterno (loop di polling). Punto 2: la data e gli scaglioni restano valori inviati al server, che li ricontrolla tutti (`@Richiede('dati.condizioni')`, `dopoChiusura`, `controllaSoglie`, `controllaPct`, DTO `@Data()`/`@Pct()`); niente fiducia nei dati del browser (V12), niente SQL concat.
- **Correttezza (`code-review`)**: `giroLettura` non può girare all'infinito (esce dopo due controlli vuoti di fila; l'errore del servizio ferma subito); `lavorato`/`ferma` condivisi solo in scritture idempotenti, `vuote` è per-posto. `salva()` copre i tre casi (data uguale → PUT, data nuova → POST, data prima della prima → copia la versione modificata).
- **Complessità (`ponytail-review`)**: `net: 0` righe tagliabili. Il fallback a tre livelli in `salva()` e il contatore `vuote` sono il minimo che serve; nessuna astrazione nuova.

## Proposte per Ugo

1. **Spostare la data crea una versione nuova e lascia la vecchia** (due versioni uguali). È innocuo e basta per lo scopo (gli ordini antecedenti trovano la provvigione), ma se vuoi una **«sposta versione» pulita** (che cambia `valido_dal` senza duplicare, con i controlli del periodo chiuso) si fa una rotta dedicata.
2. Se nella stessa operazione si **cambia anche la percentuale** mentre si sposta la data indietro, la percentuale nuova vale solo nella versione nuova (la vecchia, rimasta, tiene la vecchia): per i documenti dopo la data vecchia vale ancora la percentuale vecchia. Con la sola data (il caso segnalato) non c'è differenza. Da decidere se serve il «move» del punto 1 per coprire anche questo.

## Da documentare

- **Spec** — nuova decisione **D-246** in §19: «**La data «Valide dal» degli scaglioni è sempre modificabile** (in modifica e da «Apri la pratica», dove la data dell'ordine è solo una proposta); spostarla prima della prima versione sposta indietro la versione intera. **Il lettore non esce quando la coda è vuota**: attende 1 s e ricontrolla, così i documenti che arrivano a ondate durante il giro vengono letti fino a N insieme invece di aspettare il timer (uno alla volta).» *Perché*: la prima versione nasce con la data di un ordine e non si poteva più anticipare; i documenti che arrivano durante un giro trovavano i posti già usciti. §6.5 punto 2 e §7.4 (finestra delle percentuali) con il testo aggiornato.
- **Guida** (`guida.js`/`lib/guida.ts`): nella voce delle percentuali, dire che la data si può cambiare anche in modifica e che anticiparla prima della prima versione sposta indietro l'inizio (una data nel periodo chiuso resta rifiutata).
