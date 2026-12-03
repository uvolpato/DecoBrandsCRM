# rv1 — correzioni 1: rilievi veri della review dei fix del 03/12

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Leggi
`strumenti/opencode/resoconto-rv1-review.md` (rilievi 1–4 con file:riga e scenario). DOGMA CLAUDE.md §4 0c: regole
generali.

## Cosa correggere
1. **Stallo `cancella` ↔ `lettura.ts salva`** (rilievo 1): ordine unico dei blocchi `mandante → bollettini_testata →
   documenti_in_arrivo` ovunque. In `salva`: leggi senza blocco `abbinato_bollettino_id`, blocca la testata (se c'è) e
   poi il documento; dopo il blocco ricontrolla `stato === 'in_lettura'` **e** che `abbinato_bollettino_id` non sia
   cambiato nel frattempo (se è cambiato, rifai o esci pulito). Controlla anche gli altri punti che bloccano documento
   e testata insieme (carica bollettino, abbina, scarta, recupera) e allineali. Commento `// V13 ordine dei blocchi`.
2. **D-259 falsi abbinamenti** (rilievo 2): se dopo data e importo restano candidati di **clienti diversi**, la riga
   resta senza `documento_id` («sconosciuta», da decidere, con motivo «più fatture con questo numero») invece di
   scegliere in silenzio. Se la riga ha un cliente letto, usalo per disambiguare.
3. **Testo della cancellazione** (rilievo 3): `VistaBollettino.tsx` ~310–314: niente «il mese torna aperto / il periodo
   si riapre»; dire che i documenti congelati da questo bollettino tornano liberi e il PDF torna in Documenti.
4. **Parser degli importi** (rilievo 4): una sola funzione per gli importi letti (`importoLetto` in `proposta.ts`) con
   un'opzione per **conservare il segno** (il bollettino ha storni negativi: `numeroLetto` deve restare col segno, ma
   riconoscere `€`, parentesi, meno tipografico U+2212, spazi non separabili, segno in coda). `importaRigheDalPdf` la
   usa. Ambiguità `1.234`: punto seguito da esattamente 3 cifre e nessuna virgola → migliaia (1234); `1.23`/`1.2` →
   decimali. Prove su entrambi i casi.
5. **Date nei messaggi** (segnalato da Ugo): «Il periodo fino al 2026-10-31 è chiuso…» mostra la data ISO. Tutti i
   messaggi di chiusura (agenzie, percentuali, eccezioni, tipo provvigione: `clienti.ts`, `mandanti.ts`) usano
   `gg/mm/aaaa` (c'è già `ggmmaaaa` in `mandanti.ts`: riusala).

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`): prova di concorrenza cancella + salva (due transazioni insieme, nessun 40P01,
esito coerente), abbinamento ambiguo su clienti diversi → riga sconosciuta, parser (tutti i formati, segno conservato
nel bollettino, `1.234`), messaggi con data `gg/mm/aaaa`. Poi la **suite completa**: 0 KO. Uscita letta con
`2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` backend e frontend puliti.

## Documentazione
Righe D-257, D-259, D-261 in §19 aggiornate con una frase ciascuna; guida se cambia un testo; resoconto rv1 sezione
«Correzioni 1». `genera-pagine-doc.py`. Non alzare la versione in testa.

## Regole
- È in corso un giro di prove nel browser: **non** lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`, non usare le porte
  8001/8002/8012/8071. `decobrands_db` mai; mai 192.168.239.49; niente commit/push; niente lettura intera di `.env`;
  niente `cd`, `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero.
