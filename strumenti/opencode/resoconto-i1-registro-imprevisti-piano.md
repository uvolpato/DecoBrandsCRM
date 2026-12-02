# Resoconto i1 — Registro imprevisti: studio e piano (NIENTE codice)

Pacchetto `i1-registro-imprevisti-piano.md`, eseguito in proprio (DeepSeek V4 pro). Studio del
repository + piano da approvare. Nessun file di progetto toccato tranne questo resoconto.

Prompt di riferimento: `prompt-registro-imprevisti-generico.md` (radice). Valori [quadre]:
Decobrands CRM (D-43), Next.js 16 + NestJS 11 + Prisma 7 + PostgreSQL; segue il ciclo delle
provvigioni d'agenzia; area = correzioni a mano su ciò che l'app ha letto o proposto; schermate
principali Documento, Pratica, Bollettino, Oggi. «Anche da telefono» → computer e tablet (≥ 744 px, D-44).

---

## 1. Risposte ai quattro punti di «Prima di scrivere codice»

### 1.1 Registro esistente e come agganciarvisi

C'è un registro unico, già conforme a D-31.

- **Tabella** `registro` (`app/backend/prisma/schema.prisma:621`): `genere` (evento/anomalia),
  `codice`, `tipo`, `azione`, `entita`, `entita_id`, `esito`, `messaggio`, `dettaglio` (JSONB),
  `utente_id`, `operazione_id`, `ip`, `ts`; per le anomalie `chiave`, `volte`, `stato`, `ultimo`, `chiusa_il`.
  È **immutabile** (trigger `registro_eventi_immutabili`, migrazione `…/migrations/20261030000000_iniziale/migration.sql:662`):
  le cancellazioni passano solo con `SET LOCAL decobrands.pulizia_registro = 'si'` (vedi `pulisciRegistro`).
- **Scrittura** `app/backend/src/registro.ts:107` `logEvent(db, e, ctx)` — unico helper, chiamato
  sempre dal server con `tx` dentro la transazione (V13); `logEventSicuro` (`registro.ts:137`) per gli
  eventi fuori transazione (mai far fallire l'operazione). `controlla()` (`registro.ts:94`) valida il
  `dettaglio` contro lo schema del codice: **`SCHEMI`** (`registro.ts:29`) è la mappa `codice → chiavi
  obbligatorie`. Un codice nuovo si aggiunge lì insieme alla rotta che lo genera.
- **Lettura/API** `app/backend/src/registro-api.ts`: `RegistroController` con `GET /registro`
  (`@Richiede('sistema.registro')`, elenco + segmenti + filtri), `GET /registro/export` (CSV),
  `GET /registro/:id` (dettaglio con `riferimento` alla pagina vera). `PuliziaRegistro`
  (`registro-api.ts:264`) cron `30 3 * * *` chiama `pulisciRegistro` (info 12 mesi, eventi
  `conservazione.eventi_mesi`, default 36).
- **Conservazione** `app/backend/src/registro.ts:168-191`: `INFO_MESI = 12`, `EVENTI_MESI = 36`;
  `pulisciRegistro` cancella in una transazione con il flag di pulizia.

**Come agganciarsi (senza duplicare)**: il registro imprevisti è una **tabella nuova** `imprevisti`
con FK `registro_id → registro.id` (riferimento all'evento che ha innescato la richiesta, o a un nuovo
evento `imprevisto.segnalato` per la segnalazione manuale). Salva solo `categoria`, `nota`, `saltato`,
`entita`/`entita_id` (copia del riferimento per il raggruppamento) e i timestamp: **nessun dato già nel
registro viene ricopiato** (utente, azione, dettaglio restano nell'evento). Nuovi codici evento nel
registro (`imprevisto.registrato`, `imprevisto.segnalato`, `imprevisto.saltato`) aggiunti a `SCHEMI`.

### 1.2 Elenco delle azioni manuali di correzione esistenti

Rotta/servizio → codice evento. Tutte le scritture sensibili sono già nel backend, in transazione,
con evento nel registro (V12/V13). Il permesso è tra parentesi.

**Documenti**
- `PUT /documenti-fiscali/:id/correzione` (`app/backend/src/documenti.ts:2291`, `provvigioni.modifica`)
  → `crud.create`/`crud.update` entita `correzione` (`documenti.ts:2320`). **Ha già un `motivo`
  obbligatorio** (tabella `provvigioni_correzioni`, `schema.prisma:321`, colonna `motivo`).
- `DELETE /documenti-fiscali/:id/correzione` (`documenti.ts:2333`) → `crud.delete` entita `correzione`.
- Correzione/aggiornamento documento → `documento.update`; eliminazione → `documento.delete`
  (codici in `registro.ts:49-50`).
- Abbinamento a mano di un file in coda → `documento.match` (D-60, `registro.ts:51`); spostamento in
  altra pratica → `documento.move` (D-60, `registro.ts:52`); cambio stato coda → `documento.stato`
  (D-164, `registro.ts:53`).
- Rilettura: `POST /documenti/:id/rileggi` (`rileggiDocumento` in `documenti.ts`, riusata dal comando
  `rilettura-mirata.ts`); scarto → `documento.update` con stato scartato (`scartati.ts:146,176`).

**Pratiche** (`app/backend/src/pratiche.ts`)
- `POST /pratiche/:id/note` (`pratiche.ts:404`, `provvigioni.modifica`) → `pratica.nota` (`registro.ts:54`).
- `POST /pratiche/:id/annulla` (`pratiche.ts:456`) → `stato.change_state` (motivo obbligatorio).
- `POST /pratiche/:id/ripristina` (`pratiche.ts:480`) → `stato.change_state`.
- `DELETE /pratiche/:id` (`pratiche.ts:505`, `provvigioni.elimina`) → `crud.delete` entita `pratica`.
- `PUT /pratiche/:id/raggruppamento` (`pratiche.ts:430`) → `crud.update` entita `pratica` (deroga D-199, motivo obbligatorio).

**Bollettini** (`app/backend/src/bollettino.ts`)
- Verifica → `calcolo.verify` (`bollettino.ts:419`); decisione/rettifica riga → `crud.update` entita
  `riga_bollettino` (`bollettino.ts:161`); rettifica bollettino → `crud.update` entita `bollettino`
  (`bollettino.ts:330`); chiusura → `stato.change_state` entita `bollettino` (`bollettino.ts:423`).
- Incassi → `incassi.ts` (`crud.*`, storni D-11).

**Percentuali/scaglioni e agenzie**
- `mandanti.ts`: condizioni, scaglioni, percentuali, eccezioni → `crud.create/update/delete` entita
  `eccezione` (`mandanti.ts:663,686,755`). Agenzie/subagenti → `subagenti.ts`, `soggetti.ts`,
  `clienti.ts` (`crud.*`); codici fornitore → `codici-fornitore.ts` (`codici-fornitore.ts:138`).

**Liquidazioni**
- Chiusura trimestre → `stato.change_state` entita `liquidazione`; esportazione → `export.export`
  (`esporta-liquidazione.ts:336`); sollecito copiato → `documento.export` (`registro.ts:55`).

**Quali coprire**: le azioni che "correggono ciò che l'app ha letto o proposto" — correzione quota,
abbinamento, spostamento, rilettura, scarto, note/annulla/elimina pratica, deroga raggruppamento,
verifica/rettifica bollettino, eccezioni/scaglioni/percentuali, agenzie. Il pannello si aggancia al
**salvataggio riuscito** di queste rotte (non a letture o azioni automatiche). Le operazioni già con
`motivo` obbligatorio (correzione quota, annulla, elimina, deroga) restano com'erano: il pannello è
**in più** e non blocca (vedi §4, domanda sul confine).

### 1.3 Impostazioni esistenti e interruttore

- **Impostazioni**: tabella `impostazioni` (chiave/valore JSON, `schema.prisma:662`); metadati,
  validazione e valori in `app/backend/src/impostazioni.ts` (`SEZIONI` con `Campo`/`Sezione`,
  `INIZIALI`, `applica()` con diff prima/dopo, `sezionePubblica()`); controller `impostazioni-api.ts`
  (`GET /impostazioni`, `PUT /impostazioni/:chiave` — salva in transazione con evento `crud.update`
  entita `impostazione`, `impostazioni-api.ts:97-123`). Sezione `conservazione` già ospita
  `eventi_mesi` (registro) e `scartati_giorni`.
- **Permessi per ruolo**: `app/backend/src/accesso.ts` — `PERMESSI` (`accesso.ts:50`) mappa
  id→(area, testo, ruoli/minimo); `Richiede(permesso)` (`accesso.ts:145`) dichiara il permesso per
  rotta; `permessiDi(ruolo, livelli)` (`accesso.ts:78`) lo calcola dal ruolo di Sistema
  (`superutente`/`amministratore`/`utente`) + livelli per area (`dati`/`provvigioni`/`vendite`).
  Il superutente ha tutto (`accesso.ts:82`). Guard `AccessoGuard` (`accesso.ts:176`) nega per default.

**Come fare l'interruttore** (punto fisso del prompt):
1. **Variabile d'ambiente** `FEATURE_REGISTRO_IMPREVISTI` (`on`/`off`/non impostata). `off` vince su
   tutto; non impostata → vale l'impostazione dell'app; in `NODE_ENV=test` default `off`.
   Un unico punto di lettura server, es. `registroImprevistiAttivo(db, ruolo)` che combina env →
   impostazione → ruolo. Nessuna scrittura, nessuna query extra, nessun pannello quando è spenta.
2. **Interruttore globale** nelle Impostazioni (solo amministratori): nuova sezione `imprevisti`
   (o un campo nella sezione `conservazione`) con `attivo: boolean`, salvata come ogni altra modifica
   (evento `crud.update` entita `impostazione` già coperto).
3. **Abilitazione per ruolo**: un campo nella stessa sezione (es. `ruoli: string[]` tra
   `superutente`/`amministratore`/`utente`, oppure sui livelli di area — vedi §4, domanda 4). Il
   controllo vale sia nel frontend (pannello/pulsante) sia nelle API (guard).
4. **API rispondono 404** quando spenta (la funzione "non esiste"), 403 quando attiva ma il ruolo non
   è abilitato. La pagina di consultazione e il toggle globale restano raggiungibili dall'amministratore.

### 1.4 Prove e come tenerle invariate

- **Backend** Jest: `app/backend/test/*.spec.ts` su database `decobrands_test`
  (`app/backend/test/ambiente.ts` imposta `DATABASE_URL` e **rifiuta se non è `decobrands_test`**);
  si lanciano con `npm test`. Suite già ampia (registro, pratiche, bollettini, documenti, permessi…).
- **Browser** Playwright: `strumenti/prove/app_*.py`, lanciate con
  `bash strumenti/collaudo/e2e/prepara.sh <db>` + `bash strumenti/collaudo/e2e/giro.sh <db> <prove…>`
  (backend di prova 8012, frontend 8071, mai 8001/8002).
- **Invariate con la funzione spenta**: default `off` in test — `ambiente.ts` aggiunge
  `process.env.FEATURE_REGISTRO_IMPREVISTI ??= 'off'` e/o la lettura restituisce `off` sotto
  `NODE_ENV=test`. Così: nessun pannello dopo il salvataggio, nessun pulsante, nessuna query o scrittura
  in più; tutti i test esistenti restano identici e verdi. Il seed non abilita la funzione.

---

## 2. Piano di implementazione

### 2.1 Modello dati

Nuova tabella `imprevisti` (append-only, come `note_pratica`: niente modifica né cancellazione, solo
lettura + esportazione + pulizia):

```
model imprevisti {
  id          BigInt   @id @default(autoincrement())
  registro_id BigInt   @unique          // FK → registro.id: l'evento che ha innescato la richiesta
  utente_id   BigInt                     // autore, dal server/sessione (mai dal browser)
  entita      String   @db.VarChar(50)   // oggetto coinvolto (pratica, documento, bollettino, …)
  entita_id   BigInt?                    // id dell'oggetto (null per segnalazione generica)
  categoria   String?  @db.VarChar(40)   // null se saltato
  nota        String?  @db.VarChar(500)  // una riga, facoltativa
  saltato     Boolean  @default(false)
  sequenza_id BigInt?                    // id del capo della sequenza (raggruppamento); null se è il capo
  ts          DateTime @default(now())    // primo intervento della sequenza
  ultimo_ts   DateTime @default(now())    // ultimo intervento collegato (misura primo→ultimo)

  evento  registro @relation(fields: [registro_id], references: [id], onDelete: SetNull)  // rete
  autore  utenti   @relation(fields: [utente_id], references: [id], onDelete: Restrict)

  @@index([utente_id, entita, entita_id, ts])   // raggruppamento
  @@index([categoria, ts])                       // conteggi per categoria
  @@index([ts])                                  // consultazione e pulizia
}
```

- **FK al registro**: solo riferimento, nessuna duplicazione; `onDelete: SetNull` come rete nel caso
  la pulizia del registro (12 mesi, info) passi prima di quella degli imprevisti.
- **Raggruppamento** («stessa persona, stesso oggetto, pochi minuti»): lato server, al salvataggio.
  Si cerca l'imprevisto "aperto" più recente di stesso `(utente_id, entita, entita_id)` con
  `ultimo_ts` entro N minuti (default 10, costante/configurabile): se c'è, il nuovo intervento aggiorna
  `ultimo_ts` (e `sequenza_id` resta quello del capo); il pannello non si ripresenta e il motivo vale
  per tutti. La finestra è chiusa dal salvataggio della risposta (categoria/nota o saltato), non dal
  solo passare del tempo.
- **Conservazione 12 mesi** (default, configurabile): campo `imprevisti_mesi` nella sezione
  `conservazione` (min 12, come `eventi_mesi`); pulizia nella stessa routine notturna, **prima** di
  `pulisciRegistro`, `deleteMany` su `ts < now − mesi`. Comando di pulizia a mano = stesso codice della
  routine (una funzione `pulisciImprevisti(db, mesi)` esportata, riusabile da uno script `npm run`).
- **Privacy**: nessuna categoria che porta a dati sanitari/sensibili; `nota` una riga (max 500) con il
  disclaimer sotto (vedi §2.5); nessun invio a servizi esterni (tutto in locale, come il resto del CRM).

### 2.2 API (tutte dietro il guard della funzione)

- `POST /imprevisti` (`@Richiede('collegato')`): dal browser arrivano **solo** `registro_id`
  (o `evento_id`), `categoria`, `nota`, `saltato`; **il resto dal server** (utente dalla sessione,
  entita/entita_id/timestamp dall'evento referenziato, sequenza dal raggruppamento) — V12. Scrive in
  una transazione: riga `imprevisti` + eventuale evento `imprevisto.registrato`/`imprevisto.saltato`.
  Se il salvataggio della **risposta** fallisce, l'operazione originaria è già committata: nessun
  impatto (il motivo è facoltativo).
- `GET /imprevisti` e `GET /imprevisti/export` (`@Richiede('sistema.imprevisti')` o `sistema.registro`):
  elenco filtrabile per periodo, categoria, utente (filtri standard D-22, selezione multipla), conteggi
  per categoria e per settimana, ordinamento/pagine sul server, CSV come `registro-api.ts` (colonne
  fisse, `;`, UTF-8 BOM).
- **Spento → 404** (rotte di scrittura e consultazione), **attivo ma ruolo non abilitato → 403**;
  il toggle globale e la pagina di consultazione restano all'amministratore. Il controllo è sia nel
  frontend (niente pannello/pulsante) sia nel backend (guard/guardia che risponde 404/403 prima di
  ogni query).

### 2.3 Componenti (frontend Next.js, `app/frontend/componenti/*.tsx`)

- **`PannelloImprevisti`**: pannello piccolo non bloccante che compare **dopo il salvataggio riuscito**
  di un intervento manuale; scelta rapida a un clic tra le categorie + «Altro», nota libera facoltativa
  (una riga), «Non ora» per saltare. Il salvataggio dell'intervento **non dipende mai** dalla risposta.
  Reusa i componenti esistenti (`Modale`/riquadro, `Campo`, sagome se serve).
- **Pulsante «Segnala imprevisto»** nelle schermate principali (Documento, Pratica, Bollettino, Oggi)
  per problemi che non portano a una modifica; computer e tablet ≥ 744 px (D-44, niente telefono).
- **Pagina di consultazione** `/imprevisti` (`app/(app)/imprevisti/`): solo amministratori, con
  `FilterBar` standard D-22 (periodo, categoria, utente), `RiepilogoFiltri`, conteggi per categoria e
  settimana, `DataTable` con paginazione, esporta CSV. Stile e componenti come le pagine esistenti
  (`VistaRegistro.tsx`, `VistaImpostazioni.tsx`).

### 2.4 Categorie proposte (6–8 voci del dominio, senza dati sensibili)

1. Dato letto male (il documento diceva altro)
2. Abbinamento sbagliato
3. Errore mio (digitazione o clic)
4. Regola del fornitore (percentuale/scaglione)
5. Caso particolare del cliente
6. Documento mancante o doppio
7. Dato mancante o errato da Integra
8. Altro (sempre presente)

### 2.5 Privacy

Nessuna categoria che porta a dati sanitari/sensibili («Assenza», non «Malattia»). Sotto la nota
libera il disclaimer «Non scrivere motivi di salute o dati personali». Nessun invio a servizi esterni
(tutto locale). Conservazione configurabile (default 12 mesi) + comando di pulizia.

### 2.6 Prove

- **Backend (Jest)**, nuova `app/backend/test/imprevisti.spec.ts` (e integrazioni minime a
  `impostazioni.spec.ts`/`permessi.spec.ts`), con la funzione **accesa esplicitamente**:
  richiesta del motivo, salto («Non ora»), raggruppamento entro N minuti, segnalazione manuale,
  permesso per ruolo, `FEATURE_REGISTRO_IMPREVISTI=off` che spegne tutto, API 404/403 con funzione
  spenta/ruolo non abilitato, esportazione CSV, e **intervento salvato anche se il salvataggio del
  motivo fallisce**. I test esistenti restano identici (default off).
- **Browser (Playwright)**: nuova `strumenti/prove/app_imprevisti.py` (pannello non bloccante dopo un
  intervento, pulsante Segnala, pagina di consultazione con filtri e conteggi, esportazione), più un
  controllo in `app_impostazioni.py` per il toggle. Si lancia con `prepara.sh` + `giro.sh`.

### 2.7 Documentazione

- `specifica-crm-provvigioni.md`: nuova sezione (pagina, componenti §16.4, comportamento) + riga
  **D-nn** in §19 (decisione, perché, chi, dove); versione in testa alzata.
- `app/frontend/lib/guida.ts` (e `prototipo-alternativo/assets/guida.js` se serve mostrare l'idea):
  voce Guida e «da sapere».
- `piano-lavoro-crm.md` §12: attività nuova con ore **da approvare**.
- `app/README.md` (o `app/NOTA-RILASCIO.md`): come accendere/spegnere
  (`FEATURE_REGISTRO_IMPREVISTI` + Impostazioni → sezione imprevisti).

### 2.8 Rischi

- **Doppio "perché"**: esistono già `motivo` obbligatori (correzione quota, annulla, elimina, deroga)
  e `note_pratica`. Il registro imprevisti è una **raccolta categorizzata e facoltativa**, non
  sostituisce il `motivo` (che è parte dell'operazione e resta obbligatorio). Da chiarire il confine
  per non confondere gli operatori (vedi §4).
- **Raggruppamento**: finestra «pochi minuti» troppo larga unisce interventi diversi, troppo stretta
  ripropone il pannello di continuo. Il default (10 min, chiusa dalla risposta) va validato.
- **FK vs pulizia**: `registro_id` referenzia eventi purgati a 12 mesi → `onDelete: SetNull` + pulizia
  imprevisti prima di quella del registro.
- **Fastidio/abitudine**: il pannello non bloccante può diventare rumore; mitigato da «Non ora» e
  dall'abilitazione per ruolo.
- **Perimetro grande**: molte rotte da agganciare; conviene partire dalle 4–6 azioni più frequenti
  (correzione quota, abbinamento, annulla, verifica bollettino) e aggiungere le altre in un secondo giro.

---

## 3. Ore (da approvare)

| Voce | Ore |
|---|---|
| Modello dati + migrazione (tabella, FK, indici, pulizia 12 mesi) | 4 |
| API (scrittura + guard 404/403, raggruppamento lato server, consultazione, export CSV) | 10 |
| Interruttore (sezione imprevisti, globale + per ruolo, `FEATURE_REGISTRO_IMPREVISTI`) | 4 |
| Frontend (pannello non bloccante, pulsante Segnala, pagina di consultazione) | 10 |
| Prove (Jest nuova + esistenti invariate, Playwright nuova + toggle) | 8 |
| Documentazione (spec + D-nn, guida, piano, README) | 4 |
| **Totale** | **40** |

Tutte le ore sono **da approvare** (fuori preventivo): il preventivo `preventivo-crm-provvigioni.md`
non prevede il registro imprevisti.

---

## 4. Domande per Ugo (poche, solo quelle che cambiano il lavoro)

1. **Categorie**: la lista §2.4 va bene? (6–8 voci di dominio, nessun dato sensibile).
2. **Confine con i `motivo` esistenti**: il pannello va mostrato anche dopo le operazioni che hanno già
   un `motivo` obbligatorio (correzione quota, annulla, elimina, deroga), o solo dopo quelle che non
   ne hanno (abbinamento, spostamento, rilettura, verifica bollettino)? Cambia quali rotte agganciare.
3. **Permesso di consultazione**: nuovo `sistema.imprevisti` o riuso di `sistema.registro`?
4. **«Per ruolo»**: l'abilitazione opera sui ruoli di Sistema (`utente`/`amministratore`) o sui livelli
   di area (`lettura`/`operatore`/`responsabile`)? Cambia il modello dell'interruttore.
5. **Finestra di raggruppamento**: «pochi minuti» = 10 minuti va bene come default?
6. **Pagina di consultazione**: pagina separata `/imprevisti` (come chiede il prompt) o un segmento
   dentro la pagina Registro esistente?
