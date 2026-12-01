# Resoconto a5 — prova notturna di multiutenza

Data: 01/12/2026 · Modello: DeepSeek V4 pro · Eseguito direttamente (non orchestratore, nessuna altra sessione, nessuna skill `fase`).

## Esito in breve

Nessun difetto nell'app (backend/frontend): le operazioni critiche erano già protette (V13, `SELECT … FOR UPDATE`). Tutti i controlli passano. Le uniche correzioni sono all'harness di prova, non all'app.

File nuovi: `app/backend/test/concorrenza.spec.ts`, `strumenti/prove/app_multiutenza.py`, `strumenti/prove/app_carico.py`, `strumenti/prove/carico_prova.js`.
File corretto: `strumenti/prove/utenti_prova.js`.

---

## 1. Prove Jest di concorrenza (nuovo `concorrenza.spec.ts`, su `decobrands_test_m1`)

3 prove nuove, **tutte verdi** (3/3):

| Controllo | Esito |
|---|---|
| Due note insieme sulla stessa pratica (D-247) | **OK** — entrambe 201, ognuna con l'autore giusto (dalla sessione, mai mescolata) |
| Stesso documento scartato da due utenti insieme (V13) | **OK** — uno 204, l'altro 409; un solo scarto, `scartato_da` = uno dei due |
| Percentuali del mandante da due amministratori insieme sulla stessa data (V13) | **OK** — una 201, l'altra 400 «usa la correzione»; una sola versione (3 soglie), nessuna rotta |

Copertura di concorrenza già presente (verificata leggendo le suite, non aggiunta):
- doppio abbinamento dello stesso file: `documenti-pratica.spec.ts` («lo stesso file abbinato a due pratiche insieme», 201+409);
- doppia chiusura liquidazione: `liquidazioni.spec.ts` (200+409);
- doppia chiusura bollettino: `bollettino.spec.ts`;
- letture simultanee D-245/D-246 («fino a N insieme, mai due volte», «documenti arrivati durante il giro»): `lettura.spec.ts`;
- `apriAnomalia` atomica (A3-09): `registro.spec.ts`;
- doppia sincronizzazione Integra: `integra.spec.ts`;
- doppio import della stessa anagrafica: `anagrafica-integra.spec.ts`.

---

## 2. Prova nel browser multiutenza (`app_multiutenza.py`) — 25 OK, 0 KO

Tre persone collegate insieme (r1-ammi = amministratore, r1-oper = operatore, r1-lett = lettura), ognuna nel suo `browser.new_context()` (l'app tiene una sola sessione per utente, D-216):

| Controllo | Esito |
|---|---|
| ognuno vede il proprio nome (piede) | OK |
| la sessione di ammi risponde il nome giusto (cookie isolati) | OK |
| lett: niente area di caricamento (sola lettura); ammi e oper sì | OK |
| oper esce: pagina di accesso; ammi e lett restano dentro (401 solo per chi esce) | OK |
| password sbagliata: messaggio unico, nessuna sessione, non tocca chi è dentro | OK |
| due utenti caricano insieme: ognuno vede il proprio file comparire dal vivo (SSE, D-248) | OK |
| coda condivisa: ognuno vede anche il file dell'altro | OK |
| «Caricato da» giusto per ciascuno (D-248) | OK |
| «Solo i miei» giusto per ciascuno | OK |
| stesso documento «Togli dalla coda» da due utenti: uno 204, l'altro 409 con messaggio chiaro, niente doppio nel database | OK |
| due note insieme sulla stessa pratica: entrambe salvate, ognuna col suo autore (D-247) | OK |

Il limite ai tentativi D-41 è coperto da Jest (`accesso.spec.ts` «oltre 10 tentativi su un nome utente: 429, gli altri entrano»); nel browser si è verificato solo che un tentativo fallito non tocca gli altri.

---

## 3. Prova di carico (`app_carico.py` + `carico_prova.js`) — 7 OK, 0 KO

10 utenti di carico (`r1-c01…r1-c10`), caricamento concorrente con thread; un file comune a tutti prova i doppioni; 2 utenti aprono Documenti/Oggi/Pratiche di continuo.

| Controllo | Esito |
|---|---|
| 10 utenti di carico creati, tutti entrano (200) | OK |
| run 5 utenti × 10 file: nessun 500 né timeout; 46 salvati (201) + 4 doppioni (409) | OK |
| run 10 utenti × 10 file: nessun 500 né timeout; 91 salvati (201) + 9 doppioni (409) | OK |
| nessuna attesa sui lock alla fine (pg_stat_activity: 0 bloccate, 18 connessioni) | OK |

**Tempi di risposta** (mediana / massimo):

| | upload | elenco documenti |
|---|---|---|
| run 5 utenti | 94,6 ms / 230,1 ms | 27,0 ms / 167,2 ms |
| run 10 utenti | 119,4 ms / 258,2 ms | 19,1 ms / 40,7 ms |

A 10 utenti la mediana di upload sale di ~26 % (94,6 → 119,4 ms): nessun collo di bottiglia evidente, nessun 500 né blocco.

---

## 4. Altre prove nel browser (regressione) — nessun KO

| Prova | Esito |
|---|---|
| app_documenti | 189 OK, 0 KO |
| app_pratica | 121 OK, 0 KO |
| app_pratiche | 24 OK, 0 KO |
| app_mandanti | 39 OK, 0 KO |
| app_utenti | 28 OK, 0 KO |
| app_guscio | 29 OK, 0 KO |
| app_accesso | firma diversa (5 argomenti + log del backend per il link di reset): **non gira da giro.sh**; il flusso di accesso è coperto da Jest `accesso.spec.ts` (**28 verdi**, girato) |

---

## 5. Difetti trovati e correzioni

**Nessun difetto nell'app.** Le scritture concorrenti (abbinamento, scarto, note, percentuali, chiusure, letture) rispondono già con 409/400 chiari e lasciano il database coerente.

Correzioni (solo harness di prova):
- `strumenti/prove/utenti_prova.js`: `togli` non toglieva le note sulla pratica (`note_pratica → utenti` è RESTRICT), quindi falliva dopo la prova delle note con «viola il vincolo note_pratica_utente_id_fkey». Aggiunto `DELETE FROM note_pratica WHERE utente_id = ANY($1)` prima della cancellazione dell'utente. Verificato: `togli` esce 0.
- bug nei soli script nuovi (non nell'app): `'% %s\n' % nome` → `'%% %s\n' % nome` (app_multiutenza.py); `pagina=1` → `pagina=0` per la lista pratiche (0-based).

---

## 6. Schermate

Generate `a5-ammi.png` e `a5-lett.png` (1440 px) nella cartella di uscita. **Non ispezionabili da questo modello** (niente input immagini): la verifica visiva richiesta dalla regola 5 va fatta da Ugo; qui le verifiche sono sulle asserzioni DOM (tutte passate).

---

## 7. Resta aperto / domande per Ugo

1. **app_accesso.py non è compatibile con giro.sh**: riceve 5 argomenti (password, log del backend, cartella, utente, base) e legge il link di reset dal log del backend; il giro.sh standard ne passa 3. Serve un harness dedicato (o un adattamento) se lo si vuole far girare nel collaudo notturno. Il flusso è comunque verde su Jest.
2. **Lettore non configurato nel backend di prova**: i file restano `in_coda` e «ogni documento letto una sola volta» è verificato solo da Jest (`lettura.spec.ts`, D-245/D-246). Se serve una prova di lettura dal vivo nel browser, va aggiunto un lettore finto al backend e2e.
3. **`carico_prova.js togli`** non ripulisce `note_pratica` (i suoi utenti non ne creano): se in futuro i test di carico aggiungono note, va allineato a `utenti_prova.js`.
4. I tempi di caricamento sono sani a 10 utenti concorrenti; per trovare il vero punto di rottura servirebbero più utenti (oltre 10) o un carico su hardware reale, non la macchina di sviluppo.
