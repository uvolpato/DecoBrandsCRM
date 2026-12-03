# Pacchetto c1 — Il bollettino chiude solo le sue fatture; per data chiudono solo le liquidazioni (D-263)

Modello: `deepseek/deepseek-v4-pro` (regole dei soldi, chiusure, agenzie, percentuali). **Esegui tu il lavoro**: non
sei l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`. Leggi i resoconti `resoconto-a1-errore-nuova-agenzia.md`, `resoconto-r1-bollettino-cancella.md`,
`resoconto-m2-maturato-pagato.md` e, se c'è, `resoconto-l1-documento-mai-letto.md` in `strumenti/opencode/`.

## Decisione di Ugo (03/12/2026)
«Un bollettino chiude le provvigioni **per il suo mese rispetto alle fatture che vengono provvigionate**; non deve
vincolare nulla di più. In funzione dei bollettini noi liquidiamo i subagenti: se ci sono ordini pregressi non chiusi,
sono segnati negli avvisi e verranno provvigionati quando il fornitore riconoscerà le provvigioni, altrimenti entrano
in contestazione; ma non generano provvigioni, per cui i subagenti non sono toccati.»

Quindi:
- **bollettino verificato** = chiusura **a livello di documento**: si congelano i documenti delle sue righe (D-183, già
  così). **Non** fissa più una data di chiusura del mandante;
- **liquidazione ai subagenti chiusa** = resta la chiusura **per data** (trimestre): lì i soldi sono pagati, e agenzie
  o percentuali cambiate all'indietro manderebbero storni al subagente sbagliato (D-114, collaudo A2-01/A3-01);
- i documenti già congelati (da bollettino o liquidazione) restano intoccabili in ogni caso.

Esempio che l'ha fatto emergere: Packara 10/2026 verificato ⇒ tutto Packara chiuso fino al 31/10/2026 ⇒ «Nuova
agenzia» dal 01/01/2020 rifiutata, e sul maturato le fatture vecchie non ancora pagate restavano bloccate. **DOGMA
(CLAUDE.md §4 0c)**: regola generale per tutti i mandanti, linee, agenzie, percentuali, eccezioni.

## Cosa fare
1. `ultimaChiusura` (`app/backend/src/motore/dati.ts:364`): togli i bollettini, resta solo la liquidazione (per linea
   come oggi). Cerca **tutti** gli usi (`clienti.ts`, `mandanti.ts`, `fornitori.ts`, eccezioni, scaglioni, `dopoChiusura`,
   `modificabile` delle versioni, frontend che mostra «chiuso fino al…») e controlla che ognuno resti giusto con la
   regola nuova. Se un uso aveva davvero bisogno della chiusura del bollettino (es. proteggere documenti già
   riconosciuti), sostituiscilo con il controllo **sul documento congelato**, non con la data.
2. Verifica che modificare agenzia/percentuali/eccezioni con data dentro un mese di bollettino verificato **non cambi**
   i documenti congelati (valori fermi, D-183) e cambi solo quelli aperti. Se oggi non è così, correggi.
3. Testi: i messaggi «periodo chiuso fino al…» ora parlano di liquidazione (trimestre, linea). Guida aggiornata.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`):
- bollettino verificato, nessuna liquidazione → nuova agenzia dal 01/01/2020 ammessa; documenti del bollettino
  congelati invariati, documenti aperti ricalcolati;
- liquidazione chiusa → nuova agenzia dentro il trimestre rifiutata come oggi;
- stessa cosa per percentuali/scaglioni ed eccezioni;
- maturato: fattura vecchia non pagata, bollettino del mese dopo verificato senza di lei → resta aperta, arriva nel
  bollettino successivo e si abbina (m2).
Poi le suite esistenti di clienti/agenzie, mandanti/fornitori, bollettini, liquidazioni, motore, vincoli: 0 KO
(aggiorna solo le prove che codificavano la vecchia regola, e dillo). Uscita letta con
`2>&1 | grep -E "✕|●|Tests:" | head`.

## Documentazione
Spec: §4.2.6, §7.4, §7.6, §7.7 dove si parla di chiusura + riga **D-263** in §19 (03/12/2026; il bollettino chiude solo
i documenti delle sue righe, la chiusura per data resta solo per le liquidazioni ai subagenti; modifica D-51 e D-114;
perché: le parole di Ugo sopra; chi: Ugo) e una nota «modificata da D-263» sulle righe D-51 e D-114. Guida. Piano
F7-A44 ore **da approvare**. `genera-pagine-doc.py`. Non alzare la versione in testa.

## Resoconto
`strumenti/opencode/resoconto-c1-chiusura-liquidazioni.md`: usi di `ultimaChiusura` trovati e scelta per ognuno, prove,
rischi.

## Regole
- `decobrands_db` mai; mai porte 8001/8002, mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero e applica i rilievi veri.
