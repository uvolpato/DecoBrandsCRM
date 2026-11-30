# Resoconto pacchetto m1e — app_clienti: dettaglio cliente dopo la navigazione

Modello: `deepseek/deepseek-flash`. Esito: **app_clienti 59 OK / 0 KO (uscita 0)**, **app_mandanti 39 OK / 0 KO
(uscita 0)**, `tsc --noEmit` pulito sul frontend.

## 1. Causa vera (misurata, non indovinata)

Ho fatto girare una copia strumentata della prova (fuori dal progetto, in una cartella temporanea) che registra
ogni richiesta e risposta a `/api/clienti*` con il tempo, più l'URL e il titolo del pannello nei punti chiave.
Sequenza al clic della riga (riga 112 della prova):

```
4.32 GET clienti/1          ← go_back: torna sul cliente 1 (Gries)
5.70 GET clienti/24         ← clic sulla riga «Senza agenzie» (Consorzio Agrario Lombardo)
SNAP1 url=/clienti/1 h2="Gries GmbH & Co. KG" selezionata=1
```

Al momento della lettura (riga 114) **la navigazione non era ancora avvenuta**: il clic sulla riga avvia un
passaggio lato client che completa circa 1,3 s dopo. La riga restava `.selezionata` perché era ancora selezionato
il cliente precedente (1) e il titolo mostrava ancora «Gries». La prova legge quindi `cliente = "Gries GmbH & Co.
KG"` e `url_cliente = /clienti/1`, mentre il clic aveva aperto il cliente **24** (Consorzio Agrario Lombardo).

Tutto il resto è conseguenza: le due agenzie di prova vengono create sul cliente 24 (corretto per la pagina in
quel momento), ma alla fine la prova cerca di nuovo il cliente salvato in `cliente` («Gries», id 1), dove le
agenzie `T<RUN>` non ci sono → timeout alla riga 248. Non è quindi una risposta vecchia che sovrascrive quella
nuova: è **la prova che legge il pannello prima che il nuovo cliente sia arrivato**.

## 2. Secondo difetto, vero e distinto (corretto)

Dentro `VistaClienti.tsx` la finestra fra il cambio di URL e l'arrivo del dettaglio mostrava ancora i dati del
cliente precedente (`u` restava il vecchio `dettaglio`), e `caricaDettaglio` non aveva nessuna guardia: una
risposta lenta di un cliente lasciato poteva sovrascrivere quella del cliente scelto. In quella finestra
«Aggiungi agenzia» poteva quindi scrivere sul cliente precedente (è quello che si era visto in m1d come POST su
`/api/clienti/8` con la pagina su `/clienti/1`).

## 3. Correzioni

**`app/frontend/app/(app)/clienti/VistaClienti.tsx`** (codice minimo):
- `const chiesto = useRef<string | null>(null)` con l'id dell'ultimo cliente richiesto; dopo ogni `await` si
  scarta la risposta se `chiesto.current !== id` (guardia, come indicato nel pacchetto);
- all'inizio di `caricaDettaglio` il pannello lascia il cliente precedente (`setDettaglio(d => d && d.id !== id
  ? null : d)`): durante il caricamento si vede la sagoma (`SagomaCorpo`), mai i dati di un altro cliente. Il
  ricaricamento dello stesso cliente dopo un salvataggio non svuota il pannello.

**`strumenti/prove/app_clienti.py`** (la prova era sbagliata, corretta):
- nuova funzione `apri_cliente(pg, riga)`: legge il nome dalla riga, clicca, poi aspetta che il titolo del
  pannello sia **proprio quel nome** e che la riga sia `.selezionata`; ritorna il nome;
- usata nei tre punti in cui la prova clicca una riga e poi legge il pannello (righe 112, 238, 247). Via le
  attese fisse di 600 ms, che non garantivano nulla.

## 4. Prove

Comandi del pacchetto, database rifatto prima di ogni giro, tutto in primo piano:

| Comando | Esito |
|---|---|
| `prepara.sh decobrands_test_e2e_m1d` | database pronto, build ok, frontend copiato |
| `giro.sh decobrands_test_e2e_m1d app_clienti` | **exit=0 OK=59 KO=0** |
| `prepara.sh decobrands_test_e2e_m1d` + `giro.sh … app_mandanti` | **exit=0 OK=39 KO=0** |

`npx tsc --noEmit` eseguito da `app/frontend`: nessun errore. (La forma letterale `npx --prefix app/frontend tsc
--noEmit` da questa macchina non legge il `tsconfig.json`: `--prefix` non sposta la cartella di lavoro e il
compilatore stampa l'aiuto. Ho quindi eseguito lo stesso controllo nella cartella del frontend.) Nessun test Jest
toccato (nessuna modifica in `app/backend/src`).

Schermate: guardate `app-clienti-1440.png` (pannello e riga coerenti) e `app-clienti-768.png` (nessuno
scorrimento orizzontale, pannello sotto l'elenco).

## 5. Controlli e regole

- `code-review` e `caveman` caricate con lo strumento `skill`;
- nessun commit, nessun push, nessun `.env`, nessuna porta 8001/8002, nessun `decobrands_db`;
- `graphify update .` eseguito dopo le modifiche.

## 6. Cosa resta

- Il difetto era **pre-esistente**, non legato a D-243: prima la prova si fermava alla riga 99 e lo nascondeva.
- Non ho toccato la scheda «Sedi»/«Pratiche» per la stessa finestra di caricamento: condividono `dettaglio`, che
  ora viene svuotato, quindi mostrano già la sagoma e non dati di un altro cliente.
