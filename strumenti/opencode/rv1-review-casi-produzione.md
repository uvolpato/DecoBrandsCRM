# Pacchetto rv1 — Review completa dei fix di produzione del 03/12 (sola lettura)

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Cosa rivedere
`git diff 596aef7..cf27dbd -- app/` (commit b68d050, b7ee005, b8d51fb, cf27dbd): bollettini (D-258, D-261, D-262,
D-263), importo letto (D-257), maturato pagato (D-259), agenzie (D-260), visore PDF. È **codice sensibile** (soldi,
chiusure, permessi, transazioni, cancellazioni): tre controlli caricando davvero le skill (strumento `skill`):
1. sicurezza: `owasp-security` + `postgresql-code-review`;
2. correttezza: `code-review`;
3. complessità: `ponytail-review`.
In più controlla in particolare:
- V12: nessun valore calcolato preso dal browser; V13: una transazione per operazione, `SELECT … FOR UPDATE`, ordine
  dei blocchi coerente fra `DELETE /api/bollettini/:id`, chiusura, import righe e `lettura.ts salva` (rischio stallo);
- DOGMA (CLAUDE.md §4 0c): nessun `if` su id, nomi, fornitori o date di un caso;
- D-263: ogni uso rimasto di `ultimaChiusura` e del congelamento D-183 è coerente; nessun documento congelato si
  sposta cambiando agenzia/percentuali/eccezioni;
- D-259: abbinamento per numero normalizzato — falsi abbinamenti possibili (numeri corti, stesso numero su clienti
  diversi)? la disambigua per data/importo è sufficiente?
- D-257: `importoLetto` — casi ambigui (`1.234` = mille o 1,234?), valori enormi, stringhe vuote;
- D-261: cancellazione — permessi, 409 su liquidazione chiusa, scongelamento solo dei documenti di quel bollettino.

## Cosa NON fare
**Nessuna modifica al codice.** Solo lettura e, se serve, prove Jest su `decobrands_test_m1` per confermare un
rilievo (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con `decobrands_db` →
`decobrands_test_m1`; uscita letta con `2>&1 | grep -E "✕|●|Tests:" | head`). Mai `decobrands_db`, mai porte
8001/8002/8071 e le porte delle prove browser (è in corso un giro e2e: non lanciare `prepara.sh`, `avvia-fe.sh`,
`giro.sh`), mai 192.168.239.49; niente `cd`, `/tmp`, `&`; niente lettura intera di `.env`.

## Resoconto
`strumenti/opencode/resoconto-rv1-review.md`: rilievi **veri** in ordine di gravità (file:riga, scenario concreto che
rompe, correzione proposta in una riga), poi i rilievi scartati con il motivo in una riga. Niente rilievi di stile.
Carica anche `caveman`.
