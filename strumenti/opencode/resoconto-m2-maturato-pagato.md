# Resoconto m2 — Maturato: la provvigione riconosciuta nel bollettino vale come incasso del cliente (D-259)

**Data:** 03/12/2026 · **Pacchetto:** m2 · **Decisione:** D-259 · **Attività:** F7-A40

## Causa (regola generale, non il singolo caso)

Il caso segnalato (4 fatture Packara «Verifica l'incasso della fattura…», scadute da oltre 180 giorni, in
Oggi → Pagamenti da sollecitare) è l'**esempio** di una regola che in parte mancava e in parte era già scritta:

1. **La regola c'era già** — `statoIncasso` (`app/backend/src/motore/motore.ts:768`) sul maturato marca già
   `pagata` una fattura riconosciuta in un bollettino **verificato** (`ric = rb.find(!tipo && verificato)`), con
   `dal` = primo del mese del bollettino. Il test `motore.spec.ts:184` (F-2026-0858 di giugno riconosciuta nel
   bollettino di agosto verificato → `pagata`) lo prova. Quindi il riconoscimento, **quando la riga è agganciata
   alla fattura**, spegne già gli avvisi.
2. **Mancava l'aggancio robusto** — il riconoscimento si vede solo se la riga del bollettino è legata alla
   fattura (`righeSuDocumento`, `dati.ts:300`, per `documento_id` o per `fattura_numero`). L'import
   (`importaRigheDalPdf`, `bollettino.ts:146`) abbinava per **numero esatto**: se il numero letto dal PDF
   differisce da quello salvato per spazi, punti, barre o maiuscole, `documento_id` resta nullo e la fattura
   resta `da_verificare` → compare nei solleciti anche se il fornitore l'ha riconosciuta.
3. **Mancava lo storno sul maturato** — `statoIncasso` ignorava le righe `storno` sul maturato (guardava solo
   `!r.tipo`): una riconosciuta e poi stornata restava `pagata`.

> **Nota sui dati:** `decobrands_db` in locale è **vuoto di bollettini** (`bollettini_testata` = 0 righe) e non
> contiene fatture Packara: la diagnosi è sul codice, confermata da prove che ricostruiscono la classe di casi.

## Correzione (regola generale, backend V12, calcolato — niente scritture)

- **`src/motore/motore.ts` `statoIncasso`** — sul maturato vale l'**ultima riga in un bollettino verificato**:
  una provvigione riconosciuta (riga senza `tipo`) → `pagata` (data = mese del bollettino); uno **storno
  successivo** (riga negativa) riporta la fattura da incassare. Sul fatturato non cambia nulla.
- **`src/bollettino.ts` `importaRigheDalPdf`** — la riga si abbina per **numero normalizzato** (maiuscole, solo
  lettere e cifre) su **tutte** le fatture del mandante, di qualunque mese (nessun limite inferiore: una fattura
  riconosciuta può essere di mesi prima del bollettino); con più candidati disambigua per **data** e poi per
  **importo**, infine il più recente entro la fine del mese (limite superiore, già c'era). Una query sola per
  tutte le fatture, non più una per riga.
- Regola scelta per l'importo (la più semplice coerente coi dati): il riconoscimento vale per lo **stato**
  (pagata/non pagata), senza tenere un importo «incassato» a parte; il riconoscimento **parziale** (quota < 100)
  marca comunque `pagata` (il cliente ha pagato quella parte, la fattura non si sollecita).
- **Nessuna scrittura su `decobrands_db`** e nessuna migrazione: l'effetto è un calcolo, compare da solo appena
  il bollettino che riconosce è verificato con le righe agganciate.

## Prove (esiti)

- **Jest su `decobrands_test_m1`**: nuovo `test/maturato-pagato.spec.ts` — **6 test verdi** (riconosciuta in un
  bollettino verificato → `pagata` e fuori dai solleciti; riconosciuta in parte (quota 50) → `pagata`; non
  riconosciuta e scaduta → `da_verificare` in sollecito; riconosciuta in un bollettino non ancora verificato →
  `da_verificare` (D-51); storno dopo la riconosciuta → torna da incassare; fatturato invariato: storno →
  `insoluta`, senza righe → `da_incassare`, una riga provvigione su fatturato non conta come pagamento).
- **Regressione**: suite esistenti di incassi, Oggi, bollettini (bollettino, bollettini, bollettino-quota,
  bollettino-quota-db), motore, riconosciuto-coerente, riconoscimento-furbo — **145 test verdi, 0 KO**.
- **Browser (giro.sh)**: **non eseguito** — gli script `.sh` del collaudo hanno fine riga CRLF e non partono da
  Git Bash (problema d'ambiente preesistente, già nei resoconti n1 e b1). Resta da girare la prova di Oggi
  esistente + il controllo «fattura maturato riconosciuta non in sollecito» su `decobrands_test_e2e_m2`, con le
  schermate a 1440 e 768 in `strumenti/collaudo/e2e/uscita/e2e/app_maturato_pagato/`.

## Passi per Ugo (dopo il rilascio)

1. **Nessuna migrazione** da applicare (calcolo, non scrittura).
2. Per le 4 fatture Packara già in sollecito: il riconoscimento si vede appena il bollettino che le riconosce è
   verificato **con le righe agganciate**. Se le righe sono già importate ma non agganciate, si riabbinano a mano
   (o si ricarica il PDF con `importaRigheDalPdf`, che ora abbina per numero normalizzato); se il PDF non era
   stato letto (b1), prima si rilegge e si importano le righe. È la regola generale, non il caso solo.

## Documentazione

- Spec §19 riga **D-259** + «Perché (D-259)» in §5.14 (maturato). **Versione in testa non alzata** (come da
  istruzione «lavoro in parallelo»: r1 e v1 stanno ancora modificando la spec, l'alzata si farà al merge).
- `app/frontend/lib/guida.ts` (Oggi → Pagamenti da sollecitare; Incassi dei clienti → Maturato).
- `piano-lavoro-crm.md` attività **F7-A40**, 4 h **da approvare**.
- Rigenerato `prototipo-crm/specifica.html` con `genera-pagine-doc.py`.

## Dubbi aperti

1. **Causa vera in produzione**: oltre all'abbinamento per numero, è probabile anche una **lettura incompleta**
   del PDF (b1 ha visto 2 righe su 6 non lette). Con `decobrands_db` vuoto non si può confermare: da verificare
   sul PDF vero appena disponibile.
2. **Riconoscimento parziale**: ho scelto di marcare `pagata` anche con quota < 100 (il cliente ha pagato quella
   parte, non si sollecita), senza tenere un importo «incassato». Se in futuro serve mostrare quanto è incassato
   (es. quota pagata di Arte), serve una decisione a parte sull'importo.
3. **Storno sul maturato**: la spec (§5.5) dice che sul maturato «se il cliente non paga semplicemente non viene
   riconosciuta», quindi lo storno non dovrebbe capitare; l'ho gestito comunque (riporta da incassare) per
   robustezza, coerente con la regola.
4. Prova browser (e2e) resta da girare (vedi sopra): non bloccante per il codice, da fare a r1/v1 conclusi.
