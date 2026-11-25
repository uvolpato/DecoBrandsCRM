# Resoconto `p5c-chiavi-uniche`

## Causa (query in sola lettura su `decobrands_db`)
Sono **fornitori diversi con la stessa ragione sociale**, non righe doppie del backend:

| id fornitore | ragione sociale | tipo_provvigione |
|---|---|---|
| 123 | MOTEL ONE FRANKFURT | fatturato |
| 128 | MOTEL ONE FRANKFURT | fatturato |
| 94 | SACCHI GIUSEPPE SPA | fatturato |
| 143 | SACCHI GIUSEPPE SPA | fatturato |

```sql
SELECT f.id, s.ragione_sociale, f.tipo_provvigione FROM fornitori f JOIN soggetti s ON s.id=f.soggetto_id
WHERE upper(s.ragione_sociale) IN ('MOTEL ONE FRANKFURT','SACCHI GIUSEPPE SPA') ORDER BY 2,1;
```
Nessuna modifica al backend: `bollettini.ts` raggruppa già per `fornitore_id` (`perFornitore`), una riga per fornitore.

## Chiavi cambiate
| File:riga | Prima | Dopo |
|---|---|---|
| `componenti/Flussi.tsx:27,33` | `key={r.titolo}` | `key={r.id ?? r.titolo}` (riga con `id?`) |
| `app/(app)/bollettini/VistaBollettini.tsx:169` | riga senza id | passa `id: f.id` |
| `componenti/FilterBar.tsx:73` | riepilogo valori `{testo, togli}` | `+ chiave: k` (id della voce) |
| `componenti/RiepilogoFiltri.tsx:11,44` | `key={x.testo}` | `key={x.chiave ?? x.testo}` |
| `app/(app)/soggetti/VistaSoggetti.tsx:378` | `key={r.tipo}` | `key={r.id}` |
| `app/(app)/soggetti/VistaSoggetti.tsx:407` | `chiave={(r) => r.tipo}` | `chiave={(r) => r.id}` |

Su Soggetti l'unica chiave non per id era `r.tipo`; nessun ruolo doppio per tipo su `decobrands_db` (query `HAVING count(*)>1` su `clienti`/`fornitori`/`agenti`: 0 righe), ma ora è id comunque.

## Restano (fuori dal pacchetto, segnalati)
- `app/(app)/pratiche/[id]/VistaPratica.tsx:706`: `chiave={(r) => r.codice}` — `codice` può essere `null` o ripetuto (righe raggruppate per `chiaveRiga`, non per codice): possibile collisione.
- `componenti/Flussi.tsx:55` (`ListaDaFare`): `key={titolo + '|' + href}` — nome di entità, ma `href` contiene l'id e la coppia è unica.

## Prove
`npx --prefix app/frontend tsc --noEmit -p app/frontend` → 0 errori. Nessun `next dev`, nessun tocco a 8001/8002.

## Review
`code-review`, `ponytail-review`, `vercel-react-best-practices`, `caveman` caricate davvero: solo aggiunte di un token per file, nessun rilievo; net ≈ -1 riga (dopo review).
