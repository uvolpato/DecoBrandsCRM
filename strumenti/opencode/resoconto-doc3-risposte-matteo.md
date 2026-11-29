# Resoconto doc3 — risposte di Matteo del 29/11/2026 ed elenco delle sedi

Modello: `deepseek/deepseek-flash`. Pacchetto: `strumenti/opencode/doc3-risposte-matteo.md`.

## Decisioni aggiunte (registro §19 della spec)

| Decisione | Argomento |
|---|---|
| **D-237** | Il sollecito di pagamento al cliente lo manda **Decobrands**, su entrambe le linee; a volte anche i fornitori. Da confermare con Ugo il destinatario (Matteo scrive «il sollecito al fornitore») |
| **D-238** | I solleciti dei fornitori arrivano in **forma libera** (email con elenco, PDF per cliente, altro): entrano dall'ingresso unico documenti come documento, niente tipo `sollecito_insoluti` |
| **D-239** | L'incasso si registra per **modalità di pagamento**: in Distribuzione le ricevute bancarie alla scadenza e solo dopo il riscontro della banca, il resto appena si riceve il pagamento |
| **D-240** | **Giacenze**: `wmar_cimpe` è l'impegnato (confermato); un disponibile negativo è una **segnalazione** (esistenza iniziale sbagliata); un solo magazzino `001` – Principale |

Ognuna ha la riga *Perché*: nella §5.14 della spec per D-237…D-239, nel §5 di
`piano-distribuzione.md` per D-240.

## Domande rimaste aperte (per Ugo)

1. **Email del cliente** per il sollecito: da Integra non è mai partita un'email, il campo non è
   provato; da dove si prende (vista di Integra, anagrafica del CRM, o la scrive l'operatore)?
2. **Modalità di pagamento**: da dove arriva nel CRM, e cosa diventa `giorni_incasso` (oggi per
   cliente, non per modalità).
3. **Destinatario del sollecito** (D-237): confermare che va al cliente, e se il subagente va in
   copia (Matteo non lo nomina).
4. **Righe di `wmagart` con `wmar_magcod` NULL**: contarle nel `001` o scartarle? (cambia i totali)
5. **Data della giacenza**: nessuna risposta da Matteo.
6. **«Attivo» = `pro_stato = 'ine'`**: Matteo dice «sentiamoci».
7. **Fornitore abituale**: `pro_clatipofa` non è affidabile (compilato solo all'avviamento); il
   classificatore «Fornitori» è da verificare quando torna l'accesso a Integra.
8. **Fornitori della Rappresentanza**: Matteo li censisce dopo un confronto con Laura e Rosario.

## Elenco delle sedi (compito B)

- File: `sedi-da-descrivere.xlsx` (radice del progetto), script riutilizzabile
  `strumenti/integra/sedi-da-descrivere.js`.
- **114 righe** (le stesse del conteggio del 26/11 in `doppioni-anagrafica-integra.md` §6), tutte
  sedi pure `SP` con descrizione vuota o uguale al nome del cliente padrone.
- Colonne: codice Integra della sede, codice e ragione sociale del cliente padrone, descrizione
  attuale, indirizzo, CAP, località, provincia; ordinate per cliente padrone. Intestazione bloccata e
  filtri. Foglio «Leggimi» con le due righe di istruzioni per Integra (compilare sul master della
  sede, non toccare il legame sede → cliente).
- Lettura **solo SELECT** su `decobrands_db`; `DATABASE_URL` passata nell'ambiente dal comando, mai
  stampata (né password né URL nel resoconto e nei log).
- Rimando aggiunto in `doppioni-anagrafica-integra.md` §6.

## File toccati

- `specifica-crm-provvigioni.md` — versione **9.20**, §5.14 (risposte, *Perché*, domande aperte),
  §19 (D-237…D-240)
- `piano-distribuzione.md` — versione 1.3, §5 punti 9–14
- `PRD-crm-provvigioni.md` — §10.1 domande aperte
- `doppioni-anagrafica-integra.md` — §6 rimando all'elenco
- `strumenti/opencode/criticita.md` — righe «fornitori da censire» e «giacenze/articoli»
- `prototipo-crm/specifica.html` — rigenerato con `python strumenti/genera-pagine-doc.py`
- `strumenti/integra/sedi-da-descrivere.js`, `sedi-da-descrivere.xlsx` — nuovi

## Note

- `genera-pagine-doc.py` chiedeva il modulo Python `markdown`: installato con
  `python -m pip install markdown` (utente), nessuna modifica al progetto.
- La shell di questa sessione è PowerShell: `grep`/`head` non esistono, `.env` letto con
  `Select-String` e `DATABASE_URL` passata solo come variabile d'ambiente.
- Nessuna scrittura su database, nessun tocco a `app/`, Integra, porte 8001/8002.
