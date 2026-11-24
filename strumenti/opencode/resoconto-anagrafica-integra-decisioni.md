# Resoconto — `anagrafica-integra-decisioni` (24/11/2026)

Solo documentazione, nessuna modifica ad `app/` né al database.

## File toccati

- `specifica-anagrafica-integra.md`: risposte integrate nel modello (§4, §5); §6 ridotto a «nessuna
  domanda aperta»; sezioni nuove «Codice del fornitore e indirizzi» (§4.5, D-227) e «Primo documento
  = conferma» (§4.6, D-223, con i file backend dove si calcola lo stato e nasce la segnalazione);
  §7 riscritto con pacchetti P0/P7/P1…P5, ordine e dipendenze; stato in testa → «approvata».
- `specifica-crm-provvigioni.md`: versione 9.10; §19 con D-223…D-228; D-07 marcata «→ cambiata da D-225».
- `piano-lavoro-crm.md`: versione 2.14; sezione nuova «§10.3 Anagrafica come Integra e linee».
- `CLAUDE.md`: §1 (subagenti = agenti di Integra), §2 (riga `specifica-anagrafica-integra.md`), §5
  (riga D-224…D-226).
- `prototipo-crm/specifica.html`, `preventivo.html`: rigenerati con `genera-pagine-doc.py`.

## Ore per pacchetto (tutte **da approvare**)

| Pacchetto | Ore |
|---|---|
| P0 — Primo documento = conferma (D-223) | 5 |
| P7 — Due indirizzi dai documenti (D-227) | 4 |
| P1 — Migrazione schema | 8 |
| P2 — Import e svuotamento (D-228) | 8 |
| P3 — Backend | 12 |
| P4 — Frontend | 10 |
| P5 — Collaudo | 8 |

Totale **55 h** da approvare. P0 e P7 indipendenti (partono per primi); P1 → P2 → P3/P4 → P5.

## Domande rimaste aperte

Nessuna: le dieci domande del §6 sono risolte dalle risposte di Ugo del 24/11/2026.

## Controlli

Skill caricate davvero: `caveman`, `ponytail-review`. `graphify query` usata per localizzare
`statoPratica` (`app/backend/src/motore/motore.ts`), `aggiornaPratica` (`app/backend/src/pratiche.ts`)
e le segnalazioni (`oggi.ts`, `proposta.ts`). `ponytail-review` sul piano §10.3: nessun pacchetto o
tabella inutile (una sola tabella di pacchetti, niente colonne speculative). `graphify update` non
lanciato (regola del pacchetto).

## Correzioni 1 (24/11/2026)

Decisione di Ugo: **il codice del fornitore (es. K-11036) sta sul CLIENTE, non sulla sede** (in
Integra ogni sede è un soggetto con un suo cliente, e i clienti delle sedi di un gruppo hanno la
stessa P.IVA). Corretto:

- `specifica-anagrafica-integra.md`: §2.6 titolo «sul cliente»; §4.3 codice sul ruolo cliente
  (riga `interscambio` fornitore × cliente), non sulla sede; §4.4 `interscambio` non prende più
  `sede_id` (serviva solo al codice per sede); §4.5 riscritto (confronto indirizzo fra i clienti
  con la stessa P.IVA); §6 punto 7; §7 P7.
- `specifica-crm-provvigioni.md`: riga D-227 (decisione e perché) e riassunto della versione 9.10.
- `piano-lavoro-crm.md`: §10.3 (premessa e P7).
- `prototipo-crm/specifica.html`, `preventivo.html`: rigenerati.

Da documentare / aperto: `CLAUDE.md` §2 (riga `specifica-anagrafica-integra.md`) dice ancora
«codice del fornitore sulla sede»: file fuori dall'elenco ammesso, da correggere in un altro
passaggio. `strumenti/opencode/anagrafica-integra-decisioni.md` (pacchetto storico) resta com'era.

## Correzioni 2 (24/11/2026)

Decisioni di Ugo, che sostituiscono la versione di Correzioni 1: **D-227 riscritta** (codice del
fornitore sul soggetto per fornitore, ereditato dal cliente, cambiabile sul singolo cliente),
**D-229** (ricerca guidata del cliente con un solo campo), **D-230** (allineamento ogni minuto +
confronto notturno, storico per campo).

- `specifica-anagrafica-integra.md`: §2 numeri veri da `resoconto-verifica-clienti-stessa-piva.md`
  (§2.4 conteggio rivisto 255 righe / 253 pure sedi; §2.7 nuovo con le tabelle); §1 decisione 2;
  §3 rimando a §4.8; §4.3 e §4.4 (il codice non sta più sulla riga `interscambio`); §4.5 riscritta;
  §4.6 invariata; §4.7 e §4.8 nuove; §6 punto 7; §7 P7 riscritta (4 → 8 h) e P8 nuova (8 h), tutte
  le ore **da approvare**.
- `specifica-crm-provvigioni.md`: versione 9.11; §19 D-227 riscritta, D-229 e D-230 aggiunte.
- `piano-lavoro-crm.md`: versione 2.15; §10.3 premessa, P7 riscritta, P8 nuova, ordine dei pacchetti.
- `CLAUDE.md`: §2 riga `specifica-anagrafica-integra.md` (D-223…D-230) — chiude l'aperto di
  Correzioni 1.
- `prototipo-crm/specifica.html`, `preventivo.html`: rigenerati con `genera-pagine-doc.py`.

Controlli: `caveman` e `ponytail-review` caricate davvero; `ponytail-review` sul diff (nessuna
sezione o tabella di troppo: le due sezioni nuove sono decisioni chieste dal pacchetto, non
astrazioni). Nessuna prova di codice: solo documentazione. `graphify query` usata per localizzare la
sezione §2.6 e il §19. `graphify update` non lanciato (regola del pacchetto).

Da documentare / aperto:
- `specifica-anagrafica-soggetti.md` resta archivio: non toccata.
- Il §19 di D-224 contiene ancora «251 master pura sede»; il §2.7 dà 253. Riga di registro non
  modificata (fuori dal compito): se Ugo vuole, si allinea a 253 nella prossima correzione.
