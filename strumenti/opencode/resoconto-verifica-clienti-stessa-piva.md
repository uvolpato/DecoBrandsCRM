# Resoconto `verifica-clienti-stessa-piva` (solo `SELECT`, 24/11/2026)

Database `decobrands_db`, schema `integra` (FDW in sola lettura). Conteggi di oggi: 1895 master in
`integra.clienti`; azienda `001`: 701 righe `cliazi` tipo `C` = 701 master clienti distinti;
255 righe `destinazioni`; 255 master usati come sede.

## Base delle query

Tutti i conteggi partono da clienti veri (ruolo `C`, non master qualsiasi) salvo dove indicato:

```sql
WITH c AS (
  SELECT DISTINCT a.cla_clicdcli AS cdcli
  FROM integra.cliazi a
  WHERE a.azi_cdazi = '001' AND a.cla_tipo = 'C'
),
p AS (
  SELECT c.cdcli, upper(btrim(cl.cli_piva)) AS piva
  FROM c JOIN integra.clienti cl ON cl.cli_cdcli = c.cdcli
  WHERE btrim(coalesce(cl.cli_piva, '')) <> ''
),
g AS (
  SELECT piva, count(DISTINCT cdcli) AS n
  FROM p GROUP BY piva HAVING count(DISTINCT cdcli) >= 2
)
-- conteggi e distribuzione su g
```

Stesso schema per il codice fiscale, filtrando `cli_piva` vuota e `cli_cfisc` non vuoto.

Legame padrone ↔ sede:

```sql
FROM integra.destinazioni d
JOIN integra.cliazi a       ON a.azi_cdazi = d.azi_cdazi AND a.cla_tipo = 'C'
                           AND a.cla_cod = d.dst_clacod          -- padrone
JOIN integra.clienti clp    ON clp.cli_cdcli = a.cla_clicdcli     -- master padrone
JOIN integra.clienti cld    ON cld.cli_cdcli = d.dst_clicdcli     -- master sede
WHERE d.azi_cdazi = '001'
```

## 1. P.IVA condivisa fra 2 o più clienti (ruolo `C`)

| Dato | Valore |
|---|---|
| P.IVA non vuote | 677 clienti su 701 (24 senza P.IVA) |
| P.IVA condivise da **2 o più clienti** | **1** |
| Clienti coinvolti | **2** |
| Distribuzione | 2 clienti: 1 · 3 clienti: 0 · 4+ clienti: 0 |

L'unico caso: `03601260130` — DECOBRANDS SRL (cliente `03208`) e DECOBRANDS SRL 2 (cliente
`03656`), entrambe Merate. **Non** sono legate da `destinazioni`.

## 2. Esempi

Clienti `C` con P.IVA condivisa: solo i 2 sopra.

Master (qualunque ruolo) con P.IVA condivisa — 12 righe di esempio:

| P.IVA | Cod. master | Cod. cliente | Ragione sociale | Città | Sede di | Ha sedi |
|---|---|---|---|---|---|---|
| 00067620930 | 03946 | 03452 | CIRCOLO AGRARIO FRIULANO SOC. | SAN GIORGIO DELLA RICHINVELDA | 0 | 1 |
| 00067620930 | 03947 | - | CIRCOLO AGRARIO FRIULANO SOC. | GRADISCA D'ISONZO | 1 | 0 |
| 00067980961 | 03368 | 03281 | STEFLOR DI BUSATTI STEFANO | PADERNO DUGNANO | 0 | 1 |
| 00067980961 | 03369 | - | STEFLOR DI BUSATTI STEFANO | VIMODRONE | 1 | 0 |
| 00122240211 | 03948 | 03453 | CONSORZIO AGRARIO DI BOLZANO | BOLZANO | 0 | 13 |
| 00122240211 | 03949…03955 | - | TUTTOGIARDINO MATTARELLO / ARCO / APPIANO / VARNA / BRUNICO / LANA / MERANO | varie | 1 | 0 |

Il caso «2» ha 20 righe esemplificabili (1 con ruolo C, 1 senza); il caso «3» ha gruppi misti con
1 master cliente e le sedi senza ruolo.

## 3. Legame fra questi soggetti tramite `destinazioni`

| Dato | Valore |
|---|---|
| `destinazioni` azienda `001` | 255 (253 con padrone risolto, 2 senza) |
| Sedi con P.IVA **uguale** al padrone | **230** su 233 casi con entrambe le P.IVA (20 diverse) |
| Padroni coinvolti | 149 · sedi coinvolte 230 |
| Master distinti usati come sede | 255, di cui **solo 2** hanno anche un ruolo `C` |

Sui clienti veri (`C`): **161** clienti condividono la P.IVA con almeno un altro master; **149** di
questi sono padroni o sedi in `destinazioni`; **12** no.

Ripartizione dei 424 master con P.IVA condivisa: **161** hanno il ruolo `C`, **263** no. Le sedi
sono quindi quasi sempre master **senza ruolo** in `cliazi`, non «un cliente con la sua scheda».

## 4. Codice fiscale quando la P.IVA è vuota

| Dato | Valore |
|---|---|
| Clienti `C` senza P.IVA ma con codice fiscale | **2** |
| Codici fiscali condivisi da 2+ clienti | **0** |

## Conclusione (3 righe)

1. **No:** la sede è sì un master `clienti` a sé, con indirizzo e ragione sociale propri, e nel
   99% dei casi ha la **stessa P.IVA** del padrone (230 su 233), ma **non** ha un ruolo cliente:
   solo 2 sedi su 255 hanno una riga `cliazi` tipo `C`.
2. Fra i veri clienti (`C`) quasi nessuna P.IVA è condivisa: **1 sola coppia** su 701 clienti
   (Decobrands e Decobrands SRL 2), non legata da `destinazioni`; il codice fiscale non ha
   doppioni.
3. Per il CRM il doppione da tenere presente è quindi **padrone + sedi senza ruolo** (149 gruppi,
   230 sedi): la P.IVA identifica il gruppo, non la singola scheda.

## Da documentare

- `schema-db-integra.md` §4 e `specifica-anagrafica-integra.md` §2.4 possono aggiungere il
  numero «230 sedi su 233 con P.IVA uguale al padrone» e «solo 2 sedi su 255 con ruolo `C`».
- Verificare se nel nuovo modello `soggetti` + `sedi` una sede senza ruolo `C` vada importata:
  oggi i 251 master «pure sede» restano fuori dalle viste `integra_v_clienti/fornitori/agenti`.
