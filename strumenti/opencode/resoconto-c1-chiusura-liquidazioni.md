# Resoconto c1 — Il bollettino chiude solo le sue fatture; per data chiudono solo le liquidazioni (D-263)

**Data:** 03/12/2026 · **Pacchetto:** c1 · **Decisione:** D-263 · **Attività:** F7-A44 · **Modello:** deepseek/deepseek-v4-pro

## La regola nuova (parole di Ugo)

Un bollettino chiude le provvigioni **per il suo mese rispetto alle fatture che provvigionano**, non deve
vincolare nulla di più. Per data chiudono **solo le liquidazioni** ai subagenti (trimestre). I documenti
congelati (da bollettino o liquidazione) restano intoccabili in ogni caso.

## Cosa è stato fatto

### 1. `ultimaChiusura` (`app/backend/src/motore/dati.ts`)

Tolta la parte dei bollettini dal `greatest(...)`: ora legge **solo** `max(make_date(anno, trimestre*3, 1))`
dalle `liquidazioni` (per linea; `linea = null` = tutte le linee, per il tipo di provvigione). `mandante_id`
resta nel contratto per uniformità dei chiamanti (un `void mandante_id;` lo dice), ma la chiusura non dipende
più da lui. JSDoc aggiornato a D-263.

### 2. Usi di `ultimaChiusura` trovati e scelta per ognuno

| Uso | File:riga | Scelta |
|---|---|---|
| tipo di provvigione (D-121) | `mandanti.ts:399` | resta: ora blocca solo dopo la **prima liquidazione** (linea null = tutte). Messaggio aggiornato |
| `dopoChiusura` (percentuali, eccezioni, agenzie) | `mandanti.ts:152`, `clienti.ts` | resta: la data non cade in un trimestre liquidato. Nessun uso aveva davvero bisogno della chiusura del bollettino |
| `modificabile` versioni scaglioni / eccezioni | `mandanti.ts:124, 594` | resta: ora «dopo la liquidazione» |
| `termina` eccezione (`valido_al`) | `mandanti.ts:709` | resta: solo liquidazione |
| import vecchio CRM (`correggiDate`) | `prisma/import-vecchio-crm.ts:262` | resta (commento aggiornato): salta le agenzie in un trimestre liquidato |
| **protezione dei documenti già riconosciuti** | — | **non serve un controllo per data**: i documenti sono già protetti dal congelamento D-183 (`congelato_il` in `documenti.ts`, `congelaDocumenti`). Il bollettino verificato li congela ancora; il cambio di agenzia/percentuali/eccezioni dentro il mese del bollettino ricalcola **solo gli aperti** (`ricalcolaDocumentiAperti`, i congelati restano). Nessun punto ha dovuto passare al controllo «documento congelato» |

`fornitori.ts` non esiste più: è `mandanti.ts` (D-243); nessun suo uso.

### 3. Testi e messaggi

- `mandanti.ts:400` → «non si cambia dopo la prima liquidazione».
- `guida.ts`: chiusura del bollettino (congela i documenti, il mandante non si chiude), cancellazione
  (scongela i documenti, non «riapre il mese»), tipo di provvigione (prima liquidazione), agenzia nel periodo
  chiuso (trimestre liquidato).
- `VistaBollettino.tsx`: conferma di chiusura («i documenti si congelano; percentuali/agenzie/eccezioni restano modificabili»).
- `VistaMandanti.tsx`: nota «date di validità e chiusure» (ultimo trimestre liquidato).

## Prove (Jest su `decobrands_test_m1`)

- **Nuovo** `test/chiusura-solo-liquidazioni.spec.ts` (4 test): mandante con bollettino verificato, **senza
  liquidazioni** → `ultimaChiusura` null; **nuove percentuali**, **nuova eccezione** e **nuova agenzia** dal
  01/01/2020 (il predefinito D-251) tutte **ammesse** (201).
- **Aggiornate** dove codificavano la vecchia regola (bollettino chiude il mese):
  - `percentuali.spec.ts`: describe «ultima chiusura» riscritta (Gries agosto verificato → 2026-06-30, non
    2026-08-31; il contestato non cambia nulla); date dei 409 spostate dentro il trimestre liquidato
    (2026-06-30) e messaggi allineati;
  - `bollettino.spec.ts`: la verifica congela i documenti ma `ultimaChiusura` resta 2026-06-30; il test
    «verificato→cancellato» ora verifica che la chiusura per data **non** cambia;
  - `clienti.spec.ts`: il blocco D-114 ora parte da una **liquidazione** (non dal bollettino);
  - `linee-p5b.spec.ts`: `chiudiBollettino` → `chiudiLiquidazione` (il tipo si blocca con una liquidazione di
    qualsiasi linea); aggiunto il caso «solo bollettino verificato → tipo ammesso»;
  - `linee-p3.spec.ts`: un bollettino chiuso non chiude nessuna linea;
  - `mandanti-controller.spec.ts`: tipo di provvigione con liquidazione (409) e senza (200), messaggio nuovo.
- **Regressione completa**: `jest --runInBand` → **85 suite, 1133 test verdi, 8 skipped, 0 KO**.
- `tsc --noEmit` pulito su backend e frontend.

Il caso maturato (m2) è già coperto da `maturato-pagato.spec.ts` (abbinamento per numero su ogni mese) e dal
cambio stesso: senza chiusura per data del bollettino, la fattura vecchia non pagata resta aperta e arriva nel
bollettino successivo.

## Documentazione

- `specifica-crm-provvigioni.md`: §4.2 (nota D-226/D-121), §4.2.2, §4.2.6, §5.5, §5.11, §7.7 (dove si parlava
  di chiusura); riga **D-263** in §19 + note **«modificata da D-263»** su D-51 e D-114; corretta anche la frase
  ormai sbagliata in D-261 («ultimaChiusura torna indietro da sola»). **Versione in testa non alzata** (come da
  istruzione).
- `app/frontend/lib/guida.ts` aggiornata.
- `piano-lavoro-crm.md`: attività **F7-A44**, 6 h **da approvare**.
- `genera-pagine-doc.py` eseguito (`specifica.html` rigenerato).

## Controlli (skill caricate davvero)

`code-review`, `ponytail-review`, `postgresql-code-review`: nessun rilievo vero. Il solo SQL nuovo
(`max(make_date(...))` sulle liquidazioni, parametrizzato, niente bollettini) è corretto e coperto dai test;
la protezione dei documenti non è mai affidata alla chiusura per data ma al congelamento D-183, che resta
intatto. `void mandante_id;` è una riga che documenta il parametro tenuto per uniformità dei chiamanti (toglierlo
avrebbe toccato tutti i chiamanti, più righe, nessun beneficio). `owasp-security`/`nestjs-best-practices`: nessuna
nuova superficie (nessun input nuovo, nessuna rotta nuova).

## Rischi / cosa resta aperto

1. Il **giro browser e2e** non è stato eseguito (come i pacchetti paralleli n1/r1/l1: gli script `.sh` del
   collaudo hanno fine riga CRLF e non partono da Git Bash). Resta da girare il controllo «nuova agenzia/percentuali
   dentro il mese di un bollettino verificato → ammesse» a pacchetti conclusi.
2. La **regola del maturato** (fattura vecchia non riconosciuta resta aperta) si vede solo a rilascio, con i
   bollettini veri di Packara.
