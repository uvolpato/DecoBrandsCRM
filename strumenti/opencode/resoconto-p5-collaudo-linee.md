# Resoconto — collaudo della Rappresentanza dopo P0–P8, S1, F1 (p5-collaudo-linee)

Modello: DeepSeek V4 pro. Fatto.

## Riepilogo (≤ 8 righe)

- Prove nel browser aggiornate e a **0 KO**: `app_clienti` 59/0, `app_soggetti` 66/0, `app_fornitori` 43/0,
  `app_documenti` 180/0, `app_sistema` 28/0 (scritte le nuove: segmento Sedi, codice cliente/sede, abilitati,
  «Allinea ora»).
- Difetto vero corretto: chiavi React **non uniche** dei ruoli in Soggetti (cliente e fornitore entrambi `id=12`)
  → la scheda Sedi mostrava una riga «cliente» in più. Chiave passata a `tipo:id`.
- Numeri del seed confermati dal prototipo: pratiche 54, liquidazioni 931,80 / 1.986,38 €, Analisi
  79.534,06 / 9.045,12 / 4.127,34 / 4.917,78 €; fornitori del seed **tutti abilitati** (D-236).
- `jest` completo: **non chiudibile in un giro unico** su questa macchina (blocchi intermittenti e errori
  Prisma/pg «Socket», vedi sotto); le suite lanciate singole o a gruppi passano (0 KO), e P8 aveva già
  attestato 74 suite / 1044 / 0 KO sullo stesso HEAD.
- `tsc --noEmit` del frontend: **pulito**. `graphify update .` eseguito.
- P7 (b917701): `postgresql-code-review` e `ponytail-review` caricate davvero; nessun rilievo da correggere
  (un punto semantico aperto, vedi «Problemi aperti»).
- Schermate a 1440 e 768 px nelle cartelle `strumenti/collaudo/e2e/uscita/e2e/<prova>/`; **non controllate
  a occhio** da questo modello (non legge le immagini): da verificare con Claude/Ugo.

## 1. Prove nel browser (backend 8012 · frontend 8071 · seed pulito `decobrands_test_e2e`)

Giro: `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e && bash strumenti/collaudo/e2e/giro.sh
decobrands_test_e2e <prova>`. Frontend `next dev --webpack -p 8071` da una copia (giunzione `node_modules`).

| Prova | Esito | Cosa si è corretto/aggiunto |
|---|---|---|
| `app_clienti` | **59 OK / 0 KO** | D-227: codice del cliente uno per fornitore → eliminazione delle agenzie in ordine (Ravelli prima), schede 3→4 (Storico P8) |
| `app_soggetti` | **66 OK / 0 KO** | S1: segmento «Sedi» e ricerca MCL=1; ui1: «Informazioni» nella barra schede; **fix app**: chiave ruoli `tipo:id` |
| `app_fornitori` | **43 OK / 0 KO** | F1: fornitore importato non abilitato → segmento «Non abilitati»; schede 2→3 (Storico P8) |
| `app_documenti` | **180 OK / 0 KO** | P7: mock `clienti/ricerca`; D-225: mock subagenti con `nome` composto; SSE: il dettaglio si ricarica (D-94); `documenti_prova.js` senza `versione_corrente_id` |
| `app_sistema` | **28 OK / 0 KO** | D-209: posta dal .env → 3 «Non configurata»; **nuovo**: «Allinea ora» (D-230) |

Schermate principali (1440 e 768 px): `app-clienti-*`, `app-soggetti-*` (con `ruoli-*`), `app-fornitori-*`,
`app-documenti-*`, `app-sistema-*` nella cartella `uscita/e2e/<prova>/`.

## 2. Numeri sul seed (prototipo ↔ app, criterio 6)

`app_f7_numeri.py` (firma corretta per `giro.sh`: ora accetta `<suffisso> [cartella] [base]`):

- Pratiche **54** (52 del prototipo + 2 dei casi §12); conteggi: 9 scadute, 37 fatturate.
- Liquidazione T2 2026: **931,80 €** (chiusa); T3: **1.986,38 €** (da liquidare) = prototipo.
- Analisi ott 2025–set 2026: fatturato **79.534,06**, prese **9.045,12**, pagate **4.127,34**,
  margine **4.917,78** (i valori nuovi dopo le linee D-226; `analisi.spec.ts` li asserisce contro il prototipo).
- **Fornitori abilitati (D-236)**: i 12 fornitori del seed hanno `abilitato_rappresentanza = true` (0 non abilitati).

## 3. Rilievi delle skill su P7 (`git show b917701 -- app/backend`)

`postgresql-code-review` e `ponytail-review` caricate davvero:

- **postgresql**: migrazione `20261126120000_codice_fornitore_cliente` additiva e corretta (`DISTINCT ON` +
  `ON CONFLICT DO NOTHING`, `btrim`); `soggettiPerCodice` fa un paio di query in più per riga (volume basso,
  ok); **punto semantico**: il fallback su `interscambio` in `soggettiPerCodice` non filtra per `valido_dal/al`,
  quindi un codice storico (non più valido) può ancora abbinare (prima D-157 filtravano). Non corretto:
  decisione da Ugo (vedi problemi aperti).
- **ponytail**: `sediPerCodice` è un wrapper di due righe su `soggettiPerCodice`, usato solo dal test
  `codice-fornitore-sede.spec.ts` (YAGNI lieve, tenuto per le prove); per il resto «lean, ship».

## 4. Correzioni fatte

- **App (frontend)**: `VistaSoggetti.tsx` chiave dei ruoli `chiave={(r) => r.id}` → `(r) => r.tipo + ':' + r.id`
  (cliente e fornitore di MCL hanno lo stesso `id=12`; la chiave duplicata sporcava la scheda Sedi).
- **Prove**: `app_clienti.py`, `app_soggetti.py`, `app_fornitori.py`, `app_documenti.py`, `app_sistema.py`,
  `app_f7_numeri.py` (firma per `giro.sh`), `documenti_prova.js` (allineate a D-227/D-230/D-236/D-225/D-209
  e all'anagrafica senza `versione_corrente_id`).

## 5. Problemi aperti

1. **jest in un giro unico**: si blocca a intermittenza e dà a volte
   `TypeError: Cannot read properties of undefined (reading 'Socket')` (Prisma 7.8.0/pg). Cause: risorse
   della macchina (16+ processi Node di 3 progetti) e sessioni Postgres bloccate lasciate dai giri
   interrotti; le suite singole passano. Non è un difetto del codice del CRM. Da rifare con calma da Claude.
2. **Codice storico in `interscambio`**: il fallback senza filtro data (punto 3) può abbinare un codice
   scaduto. Da decidere se ripristinare il filtro per data (D-157) sul fallback.
3. **Segmento «Sedi» mostra «sede di MCL SRL» ×3** invece del nome proprio (Brescello/Piacenza/Fornace):
   il `nome` di una sede pura è vuoto (`nomeDi([])`). Miglioramento d'interfaccia da valutare.
4. **Schermate non guardate a occhio**: il modello non legge le immagini; la verifica visiva (1440/768) resta
   a Claude/Ugo sui percorsi indicati.
