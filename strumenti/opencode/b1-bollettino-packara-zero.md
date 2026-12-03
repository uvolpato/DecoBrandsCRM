# Pacchetto b1 — Bollettino Packara ottobre 2026: tutto a 0,00 € e 4 clienti invece di 6 (caso di produzione)

Modello: `deepseek/deepseek-v4-pro` (bollettini, provvigioni, riconciliazione, dati veri). **Esegui tu il lavoro**: non
sei l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`.

## Caso di Ugo (03/12, produzione)
Bollettini → **PACKARA B.V. — ottobre 2026** (stato «Verificato», nell'elenco Bollettini segna 0,00 €):
- in testa: importo Packara **0,00 €**, Differenza «Quadra», CRM **0,00 €**: tutto a zero, mentre il bollettino vero
  riporta provvigioni;
- nell'elenco delle righe compaiono **4 clienti**, ma il bollettino ne ha **6**;
- le righe mostrano «Incassato» con «Quadra» e importi a destra (es. 320,16 €, 20,80 €, 111,49 €, 23,49 €) che non
  finiscono nei totali.
Packara ha provvigione **sul maturato** (16/8, riconosciuta nel mese in cui il cliente paga: vedi memoria regole
fornitori di Matteo). Il PDF originale è fra i documenti del bollettino in `decobrands_db`.

## Cosa fare
1. **Diagnosi in sola lettura** su `decobrands_db` (solo `SELECT`; URL = riga `DATABASE_URL` di `app/backend/.env`
   presa con grep): il bollettino Packara 10/2026, le righe lette (testo della lettura GLM-OCR / righe salvate), i 6
   clienti del documento contro i 4 salvati/mostrati, e da dove vengono gli 0,00 €. Capisci se il problema è:
   (a) la **lettura** (righe perse, importi non estratti o col segno/formato sbagliato, es. «1.234,56» o colonne del
   maturato), (b) il **salvataggio/abbinamento** delle righe ai clienti (2 clienti non trovati e scartati in silenzio?),
   (c) il **calcolo** della riconciliazione sul maturato (totali che non sommano le righe, base sbagliata), o (d)
   l'**interfaccia** (totali presi dal campo sbagliato, righe filtrate). Scrivi la causa esatta con file e riga.
2. **Correzione** della causa, tutto sul backend (V12), una transazione (V13). Regole:
   - nessuna riga del bollettino si perde in silenzio: un cliente non riconosciuto resta visibile come riga da
     abbinare, con il motivo;
   - il totale del fornitore è la somma delle sue righe; il totale CRM è il calcolo del CRM sul maturato (incassi del
     mese); «Quadra» solo se coincidono davvero, mai 0 = 0 per dati mancanti (in quel caso: stato chiaro, es. «righe
     non lette»).
   - Bollettino = dato certo, calcolo CRM = previsione: non correggere il bollettino col calcolo.
3. **Il bollettino in produzione non si tocca**: niente scritture su `decobrands_db`. Nel resoconto scrivi come
   rimetterlo a posto dopo il rilascio (rilettura del documento, comando di servizio con `--prova`, o passi a mano di
   Ugo) e prepara l'eventuale comando di servizio.

## Attenzione: lavoro in parallelo
È in corso il pacchetto **n1** (pagamento del cliente negativo: abbinamento pagamenti e storni di incasso). **Non
modificare** i file dell'abbinamento dei pagamenti né il calcolo degli incassi: se la causa è lì, fermati e scrivilo
nel resoconto. Spec, piano e guida li tocca anche n1: rileggi la sezione subito prima di ogni modifica e cambia solo le
tue righe. Usa **D-258** e **F7-A39**; **non** alzare la versione in testa alla spec (la alzo io).

## Prove
- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = la riga `DATABASE_URL` con `decobrands_db` → `decobrands_test_m1`):
  bollettino maturato con 6 righe → 6 righe salvate e totali giusti; riga con cliente non riconosciuto visibile;
  importi in formato italiano; riconciliazione che non dà «Quadra» con righe mancanti. Poi le suite esistenti dei
  bollettini: 0 KO.
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_b1 <prova>`, una prova per db ricostruito): la prova
  esistente dei bollettini più una nuova se serve. 0 KO. Schermate a 1440 e 768 del bollettino in
  `strumenti/collaudo/e2e/uscita/e2e/app_bollettino_maturato/`.

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezione Bollettini + riga **D-258** in §19 (03/12/2026; cosa; perché: bollettino
Packara vero a 0 con righe perse; chi: Ugo). `app/frontend/lib/guida.ts` se cambia un testo. `piano-lavoro-crm.md`:
attività F7-A39 con le ore reali **da approvare**. Poi
`/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Resoconto
`strumenti/opencode/resoconto-b1-bollettino-packara.md`: causa (file:riga), correzione, prove con esiti, passi per
rimettere a posto il bollettino in produzione, dubbi aperti.

## Regole
- `decobrands_db` **solo SELECT**; mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera
  di `.env`. Niente chiamate al server GLM-OCR di produzione.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Migrazione solo se indispensabile: scrivila ma **non** applicarla a `decobrands_db`. Rimandi `// D-258 §19` nei punti
  non ovvi. Codice minimo.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `playwright-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale
  davvero e applica i rilievi veri.
