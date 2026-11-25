# Pacchetto `pv1-preventivo-aggiornato` — il preventivo con tutte le attività nuove e le ore

Modello: DeepSeek Flash. **Solo** `preventivo-crm-provvigioni.md` (+ pagine generate). In parallelo gira
`pd1-viste-articoli-giacenze` (SQL e ponte): non toccare `strumenti/*.sql`, `strumenti/prove/**`, `app/**`.

## Richiesta di Ugo (25/11/2026)
«Aggiorna il preventivo con tutti i nuovi task e aggiorna le ore.» Il preventivo è fermo al
**15/11/2026** (versione 0.2.7, variazioni §5 a 137 h con V19…V25; V18 collaudo fuori dai totali).

## Fonte delle attività e delle ore
- `piano-lavoro-crm.md` (versione 2.17): tutte le attività aggiunte **dopo il 15/11/2026** (testata con le
  versioni 2.4 → 2.17): F7-A16…F7-A31, §10.3 anagrafica come Integra (P0…P8, P5a, P5d, correzioni 2),
  §10.4 Distribuzione (PD1…PD6). Per ognuna: ore e stato (**approvate** o **da approvare**).
- `specifica-crm-provvigioni.md` §19 D-177…D-233 per il *perché* in una riga.
- `piano-distribuzione.md` per i pacchetti PD.
Usa le ore **esattamente come sono nel piano**; se piano e preventivo non coincidono su un'attività già
presente nel preventivo, vince il piano e lo segnali nel resoconto. Non inventare ore.

## Stato delle approvazioni noto
- P5a e P5d (6 h): **approvate da Ugo il 25/11/2026**.
- Ore del piano approvate il 04/11/2026: restano approvate.
- Tutto il resto dopo il 15/11: come scritto nel piano (di norma **da approvare**).

## Compito
1. §5 Variazioni: nuove voci **V26…** (una per attività o gruppo coerente: anagrafica come Integra,
   linee, Distribuzione PD1…PD6, ecc.), con ore, stato (approvata / da approvare), decisione D-nn,
   perché in una riga. Stesso formato delle voci V19…V25.
2. §3/§4 se un'attività prevista è stata consegnata o è cambiata (versioni consegnate dopo la 0.2.7: guarda
   `NOTA-RILASCIO.md` / tag git `git tag --sort=-creatordate | head` e il log).
3. §6 Riepilogo economico: totali ricalcolati (ore approvate, da approvare, totale), con le tariffe del §2.
   Mostra il conto (ore × tariffa) in modo verificabile.
4. Testata: data **25/11/2026**, riassunto della modifica (in testa alle versioni precedenti, come è fatto ora).
5. `python3 strumenti/genera-pagine-doc.py` (o `python`) per rigenerare `prototipo-crm/preventivo.html`.

## Regole
Italiano semplice, tono da documento per il cliente (Decobrands): niente nomi di modelli o di strumenti
interni (DeepSeek, OpenCode, pacchetti), niente percorsi di file; le attività si descrivono per quello che
fanno per il cliente. Niente `cd`, niente `/tmp`, niente `&`.

## Skill (strumento `skill`)
`caveman` (solo per le risposte in chat, non per il documento).

## Resoconto
`strumenti/opencode/resoconto-pv1-preventivo-aggiornato.md`: voci aggiunte (V-nn, ore, stato), totali
prima → dopo, differenze piano ↔ preventivo trovate. Riepilogo ≤ 6 righe.
