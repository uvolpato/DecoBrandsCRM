# Resoconto pacchetto m1f — documentazione di M1 (tabella mandanti, D-243)

Modello: `deepseek/deepseek-flash`. Stato: **fatto**. Solo documenti, nessun codice; niente commit.

## 1. `specifica-crm-provvigioni.md` (9.23 → 9.24)

- **Versione in testa 9.24** con il riassunto: pagina «Mandanti» descritta in §7.4, modello in §4.2.1.1,
  mandante cercato fra i clienti di Integra, D-152 aggiornata, D-243 **fatta**.
- **§4.2.1 `fornitori`**: tolto `abilitato_rappresentanza` (per la Rappresentanza vale `mandanti`),
  resta `abilitato_distribuzione` con il rimando a D-243.
- **Nuovo §4.2.1.1 `mandanti`** (D-243): colonne (`cliente_id` UNIQUE → `clienti` RESTRICT, le
  impostazioni del mandante, `note`, `attivo`, date), regola «esserci = abilitato alla Rappresentanza»
  e riga *Perché*.
- **§7.4 riscritta: «Anagrafica mandanti (`/mandanti`, `/mandanti/:id`) — D-243»**: chi è il mandante
  (cliente di Integra, redirect da `/fornitori`); elenco con segmento **Attivi / Non attivi**;
  **Aggiungi mandante** (ricerca cliente, `POST /mandanti`, solo `dati.condizioni`, pulsante **nascosto**
  a chi non ha il permesso); **Togli mandante** (`DELETE`, disattiva se ha fatti, altrimenti cancella);
  scheda con le impostazioni, Percentuali, Clienti seguiti; tabella scaglioni e D-51 conservati.
  Riga *Perché (D-243)* sul pulsante nascosto e riga *Perché (D-138)*; «Abilitazione alla linea» ora è
  l'esistenza della riga in `mandanti`, la Distribuzione resta su `fornitori` (D-244).
- **D-152 aggiornata**: per la Rappresentanza il mandante si cerca fra i **clienti** di Integra e la
  ricerca a mano «Cerca mandante» **non interroga più Integra**; un mandante non riconosciuto ma
  cliente di Integra mostra **«Cliente di Integra non ancora mandante»** (poi «Cliente importato da
  Integra: aggiungilo in Mandanti»).
- **§6.5, «Segni dell'elenco e import dal documento»**: aggiunto il segno del mandante e il testo dopo
  l'import (D-243/D-152).
- **§19 D-243**: aggiunto **«Stato: fatto il 30/11/2026»** (M1a…M1d; aperti il PDF di `app_analisi` e
  `storico.ts`) e nella colonna *Dove* i file del codice: migrazione
  `20261130120000_mandanti`, `mandanti.ts`, `motore/dati.ts`, `motore/motore.ts`, `proposta.ts`,
  `documenti.ts`, `app/frontend/app/(app)/mandanti/`, `next.config.ts`, `strumenti/prove/app_mandanti.py`.

## 2. `piano-lavoro-crm.md` (2.23 → 2.24)

- Versione 2.24 con il riassunto di M1 fatto.
- **M1** resta la voce madre (20 h **approvate 30/11/2026**) e rimanda a quattro righe nuove:
  - **M1a** migrazione — fatto 30/11/2026;
  - **M1b** backend — fatto 30/11/2026 (74 suite Jest verdi, 10 test saltati per D-244);
  - **M1c** frontend — fatto 30/11/2026 (pagina «Mandanti», redirect, Aggiungi/Togli, build);
  - **M1d** prove nel browser — fatto 30/11/2026 (6 prove a 0 KO) con gli aperti: **PDF di
    `app_analisi`** (serve LibreOffice sulla macchina di collaudo), `app_clienti` (difetto pre-esistente
    del dettaglio cliente) e **`storico.ts`** ancora su `interscambio_storico.fornitore_id`, da
    riallineare con l'import dello storico.

## 3. `specifica-anagrafica-integra.md` §4.9

- Aggiunto **«Stato (30/11/2026): fatto»** (M1a…M1d).
- In `decobrands_db` i mandanti sono **Gasper 03266**, **Ing's 03265**, **Gries 03635**, **Arte 03177**,
  **Packara 03176**, tutti sul ruolo cliente; Gasper e Ing's con `tipo_provvigione` **maturato**.
- Gli **scaglioni** non sono migrati: si inseriscono dalla pagina **Mandanti** (*Nuove percentuali da
  una data*).

## 4. `strumenti/regole-interfaccia.md`

- Nuova sezione **Permessi**, regola **35**: un'azione che il permesso non consente **non si mostra** —
  il pulsante è nascosto, non spento (esempio «Aggiungi mandante», D-243); il divieto resta sul server
  (403, V12).

## 5. Pagine generate

- `python3` non c'è sul PATH; lanciato
  `C:\Users\uvolp\AppData\Local\Programs\Python\Python313\python.exe strumenti/genera-pagine-doc.py`:
  **`prototipo-crm/specifica.html` rigenerato** (19 sezioni), `preventivo.html` aggiornato.

## 6. Controlli

- Nessun codice toccato: controlli d'interfaccia non applicabili.
- Riletti i diff dei quattro documenti: nessun collegamento rotto, le sezioni di §7.4 (D-51, D-138,
  D-236) restano coerenti con D-243.
- La `specifica.html` rigenerata include le nuove sezioni.

## 7. Resta aperto

- `app_clienti` (riga 248, dettaglio cliente «sporco»): pre-esistente, non D-243, va in un pacchetto
  suo.
- PDF di `app_analisi`: serve **LibreOffice** sulla macchina di collaudo.
- `storico.ts`: il confronto con `interscambio_storico.fornitore_id` (legacy) si riallinea quando si
  importa lo storico.
- La **Distribuzione** resta sospesa (D-244): la pagina «Soggetti» ha ancora il ruolo `fornitore` e il
  link `/fornitori/:id` che con il redirect porta a un id diverso.
