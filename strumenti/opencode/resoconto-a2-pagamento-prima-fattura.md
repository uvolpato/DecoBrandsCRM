# Resoconto — a2: pagamento prima della fattura

## Causa

L'avviso «Il campo Importo deve essere un numero positivo» nasce dal DTO di validazione, non dalla
logica degli incassi. Catena:

- `app/backend/src/documenti.ts:1372` — il decoratore `Importo()` metteva `IsPositive()` (oltre a
  `IsNumber` e `Max`), quindi rifiutava `importo: 0`.
- `app/backend/src/errori.filter.ts:55` — traduce il rifiuto di class-validator
  (`must be a positive number`) in «Il campo Importo deve essere un numero positivo».

Perché l'importo arriva 0: un pagamento è **solo un segno** (D-60): l'importo è facoltativo e non
tocca le provvigioni. `importoValido` (`documenti.ts`, ramo `!fiscale(d.tipo)`) restituisce già
`r2(d.importo ?? 0)`, cioè 0 quando manca. Il vincolo del database
(`prisma/migrations/20261103180000_documenti_pratica/migration.sql:10-11`, D-60) ammette
`importo >= 0` per ogni tipo tranne la nota di credito. Il DTO era quindi **più stretto** sia del
backend sia del database: un pagamento caricato prima della fattura (acconto sulla proforma, senza
residuo di fattura da proporre) arriva con importo 0 o assente e veniva rifiutato.

Il caso nasce in due punti del frontend che mandano `importo: 0`:

- `app/frontend/app/(app)/documenti/[id]/VistaDocumento.tsx:466` — `importo: t.importo ?? undefined`
  (se il lettore ha letto `importo_totale` = "0").
- `app/frontend/app/(app)/pratiche/[id]/VistaPratica.tsx:846` — `if (importo) corpo.importo = Number(importo)`.

Non ho trovato nessun punto che «propone l'importo = residuo della fattura» per un pagamento: il
residuo esiste solo per la nota di credito. La causa vera è il DTO troppo rigido.

## Correzione

`app/backend/src/documenti.ts`:

- `Importo()`: `IsPositive()` → `Min(0)` (non-negativo, ammette 0, rifiuta ancora i negativi);
  allineato al vincolo del database e a `importoValido`.
- tolto `IsPositive` dagli import (non più usato).
- commento `// D-60 §19` che spiega il perché.

Nessun cambio al calcolo delle provvigioni (fatturato/maturato): `baseProvvigione` già ignora i
pagamenti con importo 0 (`motore.ts:72`, `!x.importo.isZero()`) e si applica solo alle fatture;
prima della fattura non c'è base su cui incidere.

## Prove

Database `decobrands_test_m1` (`DATABASE_URL_TEST`).

- **Nuova prova**: `app/backend/test/pagamento-prima-fattura.spec.ts` — 2 test, 0 KO:
  1. pagamento con `importo: 0` su una pratica con ordine + proforma (senza fattura) → 201, salvato
     con importo 0, `pagato` = true, provvigioni e liquidazione invariate;
  2. pagamento abbinato dalla coda con `importo_totale` letto come "0" → 201, importo 0.
- **Suite toccate** (0 KO): `documenti-pratica`, `documenti-sostituiti`, `documenti`, `incassi`,
  `vincoli`, `pratiche`, `proposta`, `correzione` → 296 passati, 1 saltato.
- `tsc` pulito su backend e frontend.

Prima della correzione il test 1 dava 400 con il messaggio segnalato; dopo, 201.

## Domande per Ugo

1. Un pagamento prima della fattura deve poter avere importo 0 (solo segno) o in quel caso serve
   comunque un importo positivo letto dal documento? Oggi (D-60) il pagamento è solo un segno e
   l'importo resta facoltativo: la correzione segue questa regola, non la cambia.

## Da documentare

- La regola «l'importo digitato è non-negativo, non strettamente positivo» (allineata al vincolo DB
  D-60) andrebbe registrata nel §19 della specifica e nella nota della sezione §4.2.7.1: **fuori dai
  file ammessi** per questo pacchetto (specifiche vietate), da fare in un lavoro separato.
- Effetto collaterale minimo: ora anche una fattura o una nota di credito con `importo: 0` passa il
  DTO (prima rifiutata). Il database già lo ammetteva (`>= 0`); il frontend non lo propone. Nessun
  effetto sul netto (0 resta 0).
