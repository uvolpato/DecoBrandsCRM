# Resoconto b1 — Bollettino Packara ottobre 2026 a 0,00 € e 4 clienti invece di 6

**Data:** 03/12/2026 · **Pacchetto:** b1 · **Decisione:** D-258 · **Attività:** F7-A39

## Causa (file:riga)

Il caso segnalato (Packara 10/2026 «Verificato» a 0,00 €, differenza «Quadra», 4 clienti invece di 6) è
l'**esempio** di una regola generale sbagliata, non un caso isolato.

**Causa comune** — un bollettino senza righe del fornitore si riconciliava a **0 = 0** e si poteva
chiudere «verificato»:

1. `app/backend/src/motore/motore.ts` `riconcilia()` (righe ~748–753): `riconosciuto` e `atteso` sono le
   somme delle righe **escluse** le categorie `attesa_incasso`/`pagata_dopo` (le fatture del mese sul
   maturato non ancora pagate). Se le righe del PDF non sono state importate (`b.righe` vuoto), non c'è
   nessuna riga del fornitore: `riconosciuto = 0`, `atteso = 0`, `differenza = 0` → la cerniera mostrava
   «Quadra» (0 − 0). Le 4 righe «incassate» viste da Ugo sono le **nostre** fatture di ottobre del
   maturato (`attesa_incasso`), con l'importo a destra («Noi calcoliamo») che, per regola, non entra nei
   totali: sembravano «quadrare» ma il bollettino vero non c'era.
2. `app/backend/src/bollettino.ts` `riconciliazione()` (azione e badge): con `b.righe` vuoto e nessuna
   riga aperta l'azione era `verifica` e il badge `pronto` → il pulsante «Segna come verificato» era
   attivo.
3. `app/backend/src/bollettino.ts` `chiudi()` (dopo `blocca`, riga ~386): nessun controllo su
   `b.righe.length` → la chiusura «verificato» passava, congelando un bollettino a 0,00 €.

**I 4 clienti invece di 6** sono il sintomo del mancato import/lettura (2 righe del PDF non lette o non
salvate), non una regola del motore: con 0 righe salvate la riconciliazione non aveva nulla da sommare.
La causa di fondo è che il **mancante si chiudeva in silenzio come «verificato»**.

> **Nota sui dati:** `decobrands_db` in locale è **vuoto di bollettini** (`bollettini_testata` = 0 righe;
> vedi anche il commento in `test/svuota.ts`: *«uno script lanciato fuori da jest ha svuotato
> decobrands_db»*, 16/11/2026). Il PDF e il bollettino Packara descritti non sono ispezionabili in locale:
> la diagnosi è sul codice, confermata da una prova che ricostruisce la classe di casi.

## Correzione (regola generale, backend V12)

Tutto in `app/backend/src/bollettino.ts` + frontend, nessuna migrazione:

- `riconciliazione()`: se `b.righe.length === 0` il bollettino è «righe non lette» — badge `da_verificare`,
  azione `{ tipo: 'importa', … }`, differenza «—» (mai «Quadra»).
- `chiudi()`: `if (!b.righe.length) throw new ConflictException('Il bollettino non ha righe: importa le
  righe dal PDF prima di verificarlo')`.
- `importaRigheDalPdf()` `numeroLetto`: accetta gli importi in formato italiano (`1.234,56` → 1234,56;
  prima `1.234,56` diventava `NaN` → 0). Una riga letta senza documento resta **visibile** come
  `sconosciuta` (non si perde in silenzio: era già così, ora coperto da prova).
- Frontend: `VistaBollettino.tsx` (azione `importa`, «Segna come verificato» spento),
  `Flussi.tsx` (`Cerniera` con `differenza: null` → «—»).

Regola: **il totale del fornitore è la somma delle sue righe; 0 = 0 per dati mancanti non è «Quadra» e
non si verifica.** Il bollettino resta il dato certo, il calcolo CRM la previsione: non si corregge il
bollettino col calcolo.

## Prove (esiti)

- Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = `decobrands_db` → `decobrands_test_m1`):
  - `test/bollettino.spec.ts` — **23/23 OK** (3 nuovi: import con formato italiano e riga senza documento
    `sconosciuta` con totale 303,46 €; re-import 409; chiusura senza righe 409 con badge `da_verificare` e
    azione `importa`).
  - `test/motore.spec.ts` + `test/seed.spec.ts` — **41/41 OK** (nessuna regressione sul motore/seed).
- TypeScript: `tsc --noEmit` pulito su backend e frontend.
- Browser (giro.sh): **non eseguito** — il giro e2e richiede `prepara.sh`/`avvia-fe.sh`/`giro.sh` e il
  pacchetto n1 è in corso sullo stesso database di prova; resta da girare la prova esistente dei bollettini
  + una nuova per il caso «senza righe» su `decobrands_test_e2e_b1` (0 KO atteso). Schermate a 1440 e 768
  da rifare in `strumenti/collaudo/e2e/uscita/e2e/app_bollettino_maturato/`.

## Passi per rimettere a posto il bollettino in produzione (dopo il rilascio)

Il bollettino Packara 10/2026 è oggi «verificato» a 0,00 €. L'app non prevede la riapertura, quindi:

1. **Rileggere il PDF** (se la lettura ha perso 2 righe): da Documenti, aprire il PDF del bollettino e
   correggere/rileggere le righe mancanti (le 6 fatture del maturato). Il comando `npm run rilettura:mirata`
   può rileggere un documento già letto.
2. **Riaprire il bollettino a mano** (solo Ugo, sul database di produzione):
   `UPDATE bollettini_testata SET stato='da_verificare', chiuso_il=NULL, chiuso_da=NULL
    WHERE mandante_id=<Packara> AND mese=10 AND anno=2026;`
   (e, se le righe erano state importate male: `DELETE FROM bollettini_righe WHERE testata_id=<id>;`)
3. **Importare le righe** dall'app (il pulsante «Importa le righe dal PDF», ora con il nuovo stato
   «righe non lette») o con il comando di servizio già previsto (`importaRigheDalPdf`).
4. **Riverificare**: il bollettino si chiude solo se le righe quadrano davvero (mai più 0 = 0).

Non è servito un comando di servizio nuovo: il rientro usa la rotta `POST /api/bollettini/:id/righe/importa`
già esistente, dopo la riapertura a mano. Se Ugo vuole un comando dedicato (`--prova`), lo preparo a parte.

## Dubbi aperti

1. **Perché 2 righe su 6 non erano state lette/salvate**: con `decobrands_db` vuoto non si può vedere la
   lettura GLM-OCR originale. È probabile una lettura incompleta (righe del PDF non estratte), non il
   salvataggio (`importaRigheDalPdf` salva tutte le righe lette, anche senza documento). Da verificare sul
   PDF vero appena è di nuovo disponibile.
2. **Riapertura del bollettino**: l'app non la prevede (D-56/D-51, periodo chiuso). Per il caso Packara
   serve il passo a mano sopra; se capita spesso, decidere se aggiungere una riapertura controllata.
3. La prova browser (e2e) resta da girare (vedi sopra): non bloccante per il codice, da fare a n1 concluso.
