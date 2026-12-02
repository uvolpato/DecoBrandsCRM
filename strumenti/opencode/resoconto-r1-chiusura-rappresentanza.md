# Resoconto r1 — chiusura della Rappresentanza

Modello: `deepseek/deepseek-v4-pro`. Lavoro eseguito direttamente (non orchestratore, nessuna skill `fase`,
nessuna altra sessione). La Distribuzione non è stata toccata (D-244).

Risultato finale: **Jest 78/78 suite verdi (0 KO)**, **prove browser 31/31 verdi (0 KO)**, schermate a 1440 e
768 senza scorrimento orizzontale.

---

## 1. Storico sui mandanti (D-243)

`interscambio_storico.fornitore_id` era l'id del vecchio fornitore (pre D-243). La colonna è **sempre NULL**
(l'import dello storico non la riempie: il legame storico → mandante si ricostruisce per P.IVA/ragione sociale).
Quindi il minimo corretto è una **rinomina senza perdita di dati**, senza FK/indice/riempimento da ricreare.

Scelta: rinomina additiva `fornitore_id` → `mandante_id`.

| File | Modifica |
|---|---|
| `app/backend/prisma/migrations/20261202100000_storico_mandante_id/migration.sql` | **nuova**: `ALTER TABLE "interscambio_storico" RENAME COLUMN "fornitore_id" TO "mandante_id"` (con rimando `// D-243 §19`) |
| `app/backend/prisma/schema.prisma` (riga 917) | `mandante_id BigInt?` sul model `interscambio_storico` |
| `app/backend/src/storico.ts` | `FiltroStorico.fornitore_id` → `mandante_id` |
| `app/backend/src/documenti.ts` | `CercaLegame.fornitoreId/Piva/Nome` → `mandante*` + chiamata aggiornata |
| `app/backend/src/clienti.ts` | `stessaCoppia` allineata al campo rinominato |
| `app/frontend/componenti/FormAgenzia.tsx` | query param `mandante_id` |
| `app/backend/test/storico.spec.ts`, `clienti.spec.ts`, `documenti.spec.ts` | riferimenti aggiornati al nome nuovo |

Prova: suite `storico`, `clienti`, `documenti` verdi (0 KO); `tsc --noEmit` pulito; `dist-prove` ricostruito.

---

## 2. Giro completo Jest (`decobrands_test_m1`)

Eseguito a gruppi (mai tutto in un colpo: crash su Windows). **78 suite, 1131 test passati, 16 skipped,
0 falliti.**

| Gruppo | Suite | Esito |
|---|---|---|
| 1 | accesso, agenzia-senza-subagente, anagrafica-integra, analisi, avvio, bollettini, bollettino-quota-db, bollettino-quota, bollettino, carica-limite | 126 ✓ / 7 skip |
| 2 | casella, clienti, coda, codice-fornitore-cliente, codice-fornitore-sede, concorrenza, correzione, direzione-030, documenti-excel, documenti-lentezza | 96 ✓ / 1 skip |
| 3 | documenti-lettura, documenti-pratica, documenti-sostituiti, documenti, eventi, importa-integra, impostazioni, incassi, integra, lettore | 253 ✓ / 8 skip |
| 4 | lettura, linee-p3, linee-p5, linee-p5b, linee, liquidazioni, mandanti-controller, mandanti, motore-volumi, motore | 144 ✓ |
| 5 | note, numero-ordine-fornitore, oggi, ordine-aggiornato, pagamento-prima-fattura, pd1-articoli-giacenze, percentuali, permessi, posta-modello, pratica-elimina-annulla | 109 ✓ |
| 6 | pratiche, primo-documento-conferma, profilo, proposta, raggruppamento-scaglioni-db, raggruppamento-scaglioni, registro-api, registro, riconoscimento-furbo | 201 ✓ |
| 7 | riconosciuto-coerente, righe-nota-credito, rilettura-mirata, scaglioni-esatti-db, scaglioni-esatti, scartati, sconto-medio, seed, sistema-dati, sistema | 92 ✓ |
| 8 | soggetti, storico, subagenti, superutente, utenti, valori-congelati-db, valori-congelati, versione, vincoli | 110 ✓ |

---

## 3. Giro completo prove browser (`decobrands_test_e2e_r1`)

Ognuna su database rifatto (`prepara.sh` + `giro.sh`). **31 prove, tutte 0 KO** (1545 OK totali).

| Prova | OK | KO | | Prova | OK | KO |
|---|---|---|---|---|---|---|
| app_analisi | 38 | 0 | | app_menu_utente | 19 | 0 |
| app_bollettini | 23 | 0 | | app_multiutenza | 25 | 0 |
| app_bollettino | 48 | 0 | | app_oggi | 44 | 0 |
| app_caricamento | 43 | 0 | | app_pratica | 121 | 0 |
| app_carico | 7 | 0 | | app_pratiche | 24 | 0 |
| app_clienti | 59 | 0 | | app_profilo | 11 | 0 |
| app_componenti | 59 | 0 | | app_registro | 28 | 0 |
| app_documenti | 191 | 0 | | app_scartati | 31 | 0 |
| app_eventi | 18 | 0 | | app_sistema | 28 | 0 |
| app_f7_collaudo | 183 | 0 | | app_soggetti | 66 | 0 |
| app_f7_numeri | 0* | 0 | | app_subagenti | 20 | 0 |
| app_f7_ritocchi | 13 | 0 | | app_utenti | 28 | 0 |
| app_filtri_lampeggio | 18 | 0 | | | | |
| app_flusso | 192 | 0 | | | | |
| app_guida | 26 | 0 | | | | |
| app_guscio | 39 | 0 | | | | |
| app_impostazioni | 27 | 0 | | | | |
| app_liquidazioni | 77 | 0 | | | | |
| app_mandanti | 39 | 0 | | | | |

\* `app_f7_numeri` stampa i numeri del seed visti dal server (criterio 6), non produce righe OK/KO; esce 0.

### Prove con firma diversa (non nel giro di `giro.sh`)

- `app_accesso.py` (firma `PROVVISORIA LOG USCITA U [BASE]`) e `app_scena.py` (firma `USCITA`): usano la
  **vecchia infrastruttura** (porta `http://localhost:8001`, regola «mai 8001/8002»). La scena d'accesso e il
  flusso password sono già coperti da `app_guscio` (39 OK) e `app_menu_utente` (19 OK): **non eseguite** in
  questo pacchetto, lasciate a parte.
- `app_f7_analisi_fornitori.py` (firma `S [BASE]`): sotto-verifica del numero dell'Analisi, già coperta da
  `app_analisi` (38 OK); non eseguita a parte.

---

## 4. Difetti trovati e correzioni

### Nell'app (correzioni vere)

| Difetto | Correzione |
|---|---|
| Export Analisi: etichette CSV/Excel "Fornitore" / "Dai fornitori" / "Provvigioni dai fornitori" / foglio "Per fornitore" (vecchio nome post D-243) | `app/backend/src/analisi.ts`: → "Mandante" / "Dai mandanti" / foglio "Per mandante"; `app/backend/test/analisi.spec.ts` (header CSV riga 286, grafici riga 125, nomi fogli riga 258) allineati |
| Pagina Mandanti: la `FilterBar` non passava `caricando={sagome}` (i segmenti "Attivi/Non attivi" mostravano `0` durante il caricamento invece delle sagome, D-59) | `app/frontend/app/(app)/mandanti/VistaMandanti.tsx` riga 326: aggiunto `caricando={sagome}` (era l'unica pagina che mancava) |
| Storico → mandante (D-243) | vedi §1 |

### Nelle prove (aggiornate a comportamento già corretto dell'app)

Drift pre-esistente da D-226 / D-243 / ui1 / D-216; la causa era nella prova, non nell'app.

| Prova (riga) | Cambiamento |
|---|---|
| `app_oggi.py`, `app_liquidazioni.py` | il pulsante «i» (informazioni) si cerca in `.schede-barra`, non più fuori |
| `app_liquidazioni.py` (~316-319) | link «Analisi completa di Marco Nista» → ora è azione Pannello «Analisi completa» con `href` calcolato (`scelto.id`) |
| `app_soggetti.py` | voce di menu «Mandanti» (non più «Fornitori») + ruoli MCL `1` |
| `app_caricamento.py` (~35) | i segmenti collassano a tendina: il controllo «segmento a 0» non usa più `.segmenti .n` |
| `app_eventi.py`, `app_flusso.py` | segmenti via helper `segmenti.py` + **D-216**: le due schede dello stesso utente condividono il CONTESTO (stessi cookie), la seconda salta l'accesso e usa `r1-oper` (non chiude la sessione di `r1-ammi`) |
| `app_flusso.py` (208) | pratica: «due schede» → «tre schede (Riepilogo, Righe a confronto, Note)» |
| `app_flusso.py` (392) | link «Analisi completa» in `.pannello-testa`, non `.report-sub` |
| `app_flusso.py` (418) | header CSV: «Imponibile» → «Base provvigione» |
| `app_flusso.py` (429) | conteggi dei segmenti via `segm.quanti` (tendina), non `[role=tab]` |
| `app_bollettini.py` (~71) | «Non arrivato»: Gasper ha la nota di credito del 02/09 senza bollettino; la cella si cerca nella riga (non indice fisso), perché il periodo predefinito scorre col tempo (seed «oggi»=04/09, app usa `giornoRoma(new Date())` → ~dic 2026) |

---

## 5. Schermate (1440 e 768)

`app_f7_collaudo.py` genera le schermate a 1440×900 e 768×900 di **tutte** le pagine (Oggi, Documenti,
Documento, Pratica, Bollettino, Bollettini, Liquidazioni, Analisi, Mandanti, Clienti, Subagenti, Utenti,
Registro, Scartati, Impostazioni, Sistema, Guida, Componenti) e controlla:

- nessuno scorrimento orizzontale (`scorrimento()` righe 44-51);
- nessun errore JavaScript;
- a 768 px le due colonne (Documenti, Liquidazione, Pratica) si impilano.

Esito: **183 OK, 0 KO**; tutte le asserzioni di assenza scorrimento superate. Le immagini `.png` stanno in
`strumenti/collaudo/e2e/uscita/e2e/app_f7_collaudo/` (non committate).

---

## 6. Cosa resta aperto

- **Niente di bloccante.** Tutte le prove Jest e browser sono a 0 KO.
- `app_accesso.py` e `app_scena.py` restano «a parte» (vecchie porte 8001/8002): se servono, vanno migrate a
  porte e firma del giro attuale; oggi sono ridondanti con `app_guscio`/`app_menu_utente`.
- Il working tree è sporco con le modifiche di questo pacchetto e i file `.log`/cartelle di uscita dei
  pacchetti precedenti: **nessun commit/push eseguito** (come da regole), decide Ugo.

**Controlli fatti**: caricate davvero le skill `code-review`, `ponytail-review`, `postgresql-code-review`
(per la migrazione), `playwright-best-practices`, `webapp-testing`, `caveman`. Nessun rilievo aperto.
