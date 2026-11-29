# Pacchetto doc3 — risposte di Matteo del 29/11/2026 ed elenco delle sedi da descrivere

Modello: `deepseek/deepseek-flash` (documentazione + una lettura in sola lettura su `decobrands_db`).

## Risposte di Matteo (testo fedele, in sintesi)

**Integra / CRM**
1. *Fornitori della Rappresentanza da censire in Integra*: li censisce **dopo un confronto con Laura e Rosario**
   (parte contabile), per non toccare in Integra qualcosa che comprometta altro. Resta in attesa.
2. *Sedi senza descrizione*: **aspetta l'elenco preciso** da noi (vedi Compito B).

**Incassi** (domande della spec §5.14)
3. *Chi manda il sollecito di pagamento al cliente*: **di norma lo manda Decobrands**, sia per la Rappresentanza
   sia per la Distribuzione; a volte lo mandano anche i fornitori. (Nella risposta Matteo scrive «il sollecito
   **al fornitore**»: annota che il destinatario va confermato con Ugo.)
4. *Forma dei solleciti dei fornitori*: **cambia da fornitore a fornitore**: email con un elenco, PDF per singolo
   cliente, altre volte a caso.
5. *Giorni d'incasso per cliente*: **non per cliente, dipendono dalla modalità di pagamento**. Distribuzione:
   Rosario incassa e **registra le ricevute bancarie alla scadenza** (es. 30/11, 02/12) **solo quando ha il
   riscontro dalla banca**. Il resto: incassato **appena si riceve il pagamento**.
6. *Email del cliente da Integra*: da Integra **non è mai stato mandato nessun sollecito né alcuna email**.
   Quindi l'email in Integra non è un dato provato: resta da decidere da dove si prende (domanda aperta).

**Giacenze e articoli** (`piano-distribuzione.md` §5, punti 9–14)
- 9 (`wmar_cimpe` = impegnato): **confermato**; un disponibile negativo vuol dire che l'**esistenza iniziale non
  era corretta** → va mostrato come segnalazione, non nascosto.
- 10 (righe senza magazzino): **Decobrands ha un solo magazzino, 001 – Principale**. Resta da capire se le righe
  con `wmar_magcod` NULL vanno contate nel 001 o scartate: domanda aperta per Ugo.
- 11 (data della giacenza unica): **nessuna risposta**, resta aperta.
- 12 (famiglia GRF o GRM): oggi si usa GRF; Matteo dice che **è compilato anche il classificatore «Fornitori»**.
- 13 (fornitore abituale, `pro_clatipofa` su 4 articoli): **era stato compilato solo all'avviamento** → non è
  affidabile; probabilmente il dato giusto è il classificatore «Fornitori» del punto 12 (da verificare quando
  torna l'accesso a Integra).
- 14 (attivo = `pro_stato = 'ine'`): **«sentiamoci»**: da discutere con Matteo, resta aperta.

## Compito A — documentazione
1. `specifica-crm-provvigioni.md`:
   - §5.14: segna come risolte le domande 3, 4, 5 (con riga *Perché*) e lascia aperta la 6 riscritta come sopra.
   - registro §19: nuove decisioni da **D-237** in poi (data 29/11/2026, chi: Matteo), una per argomento:
     sollecito al cliente da Decobrands; solleciti dei fornitori in forma libera (entrano dall'ingresso unico come
     documento, nessun formato fisso); incasso per modalità di pagamento (Ri.Ba. registrate alla scadenza dopo il
     riscontro della banca, il resto al ricevimento); giacenze (impegnato confermato, negativo = segnalazione,
     magazzino unico 001). Non inventare regole nuove oltre quello che ha detto Matteo: dove serve una scelta,
     scrivila come domanda aperta per Ugo.
   - versione in testa: **9.20** con il riassunto.
2. `piano-distribuzione.md` §5: punti 9–14 con la risposta (barrati quelli chiusi, come i punti già presi) e le
   domande che restano.
3. `PRD-crm-provvigioni.md`: aggiorna solo la sezione delle domande aperte, se le cita.
4. `strumenti/opencode/criticita.md`: aggiorna le righe «fornitori da censire» e «giacenze/articoli: 6 domande»
   con lo stato nuovo (data 29/11).
5. Lancia `python strumenti/genera-pagine-doc.py`.

## Compito B — elenco delle sedi da descrivere, per Matteo
Da `decobrands_db` (copia di Integra già sincronizzata; **solo SELECT**, niente scritture), produci
`sedi-da-descrivere.xlsx` nella radice del progetto: le **sedi** (soggetti-sede, D-224/D-235) la cui
descrizione/insegna è **vuota o uguale al nome del cliente padrone** (vedi `doppioni-anagrafica-integra.md` §6 e
`app/backend/src/soggetti.ts` per capire le tabelle). Colonne: codice Integra della sede, codice e ragione sociale
del cliente padrone, descrizione attuale, indirizzo, CAP, località, provincia. Ordine per cliente padrone. Un foglio,
intestazione bloccata, filtri. In testa al foglio (o in un secondo foglio «Leggimi») due righe: cosa fare in Integra
(compilare sul **master della sede** la descrizione con località o nome del punto vendita, senza toccare il legame
sede → cliente). Riporta il numero di righe nel resoconto e aggiungi a `doppioni-anagrafica-integra.md` §6 il
rimando al file.
- URL del db: ricavalo con `grep DATABASE_URL app/backend/.env` e cambia il nome del db in `decobrands_db`
  solo se serve; **non stampare la password** nel resoconto né nei log.
- Per l'xlsx usa `exceljs` da `app/backend/node_modules` (script in `strumenti/integra/sedi-da-descrivere.js`,
  riutilizzabile) oppure Python con `openpyxl` se c'è già.

## File ammessi
- `specifica-crm-provvigioni.md`, `piano-distribuzione.md`, `PRD-crm-provvigioni.md`,
  `doppioni-anagrafica-integra.md`, `strumenti/opencode/criticita.md`
- pagine generate da `genera-pagine-doc.py`
- `strumenti/integra/sedi-da-descrivere.js` (nuovo), `sedi-da-descrivere.xlsx` (nuovo)
- `strumenti/opencode/resoconto-doc3-risposte-matteo.md` (nuovo)

Vietati: codice di `app/`, `.env` (solo il grep sopra), scritture su qualunque database, porte 8001/8002,
Integra (192.168.239.49) mai.

## Regole
- Leggi `strumenti/opencode/regole-onda-parallela.md`. Niente `cd`, niente `/tmp`, niente `&`.
- Se `node` non si trova: `export PATH="/c/Program Files/nodejs:$PATH"` nello stesso comando.
- Italiano semplice e conciso (CLAUDE.md §4 punto 1); il perché accompagna sempre il cosa (§4 punto 2).

## Skill (strumento `skill`)
`caveman`.

## Resoconto
`strumenti/opencode/resoconto-doc3-risposte-matteo.md`: decisioni aggiunte (D-nn), domande rimaste aperte, numero di
sedi nell'elenco, file toccati.
