# Pacchetto `i1-codice-integra-mancante` — il codice Integra del cliente è vuoto

Modello: DeepSeek V4 pro (Integra, dati veri, sincronizzazione). Backend. Parte dopo `pd1-viste-articoli-giacenze`.

## Segnalazione di Ugo (25/11/2026)
In Clienti → dettaglio, **«Codice Integra» è vuoto («—»)** su clienti importati da Integra, es.
`C001911` AZIENDA AGRICOLA GARDEN SHOP DI PASINI VALENTINO e `C002014` A & V SRL (codici soggetto del
CRM). «Ci deve essere il codice Integra: l'anagrafica viene da Integra!» È un **errore dell'importazione**.

## Compito
1. **Capisci la causa** (sola lettura su `decobrands_db`: solo `SELECT`, URL con `grep` dal `.env` del
   backend come fa `strumenti/collaudo/e2e/giro.sh`; nessuna scrittura): dove sta il codice Integra del
   cliente nello schema (D-224…D-228, `specifica-anagrafica-integra.md`), quanti clienti/fornitori/agenti
   lo hanno vuoto, se lo scrive l'import (D-228) e/o la sincronizzazione (D-230), e se la pagina lo legge
   dal campo giusto (potrebbe essere anche solo il frontend che legge un campo vecchio).
   graphify: `graphify query "codice integra cliente import sincronizzazione"` prima di grep.
2. **Correggi la causa** (import, sincronizzazione, API o pagina: dove sta l'errore), con un commento `// D-228 §19`.
3. **Riparazione dei dati veri**: prepara il comando (o il passo della sincronizzazione già esistente) che
   riempie il codice mancante per tutti i soggetti già importati, con modalità `--prova` che conta e mostra
   le righe senza scrivere. **Non lanciarlo su `decobrands_db`**: lo lancia Claude Code dopo, con la copia
   di sicurezza. Scrivi nel resoconto il comando esatto e il conteggio atteso dalla tua query.
4. Prova automatica: import/sincronizzazione sul ponte di prova → ogni cliente, fornitore e agente
   importato ha il codice Integra; la pagina lo mostra.

## Regole
- V13: la riparazione scrive in una transazione; Integra vero mai; ponte vero mai; `decobrands_db` **solo
  lettura**. Niente `cd`, `/tmp`, `&`, `.env` letto direttamente.
- Non toccare le viste/SQL di PD1 (`strumenti/*.sql`, `prisma/ponte-prova.*`) se non per aggiungere il codice
  dove manca davvero; in quel caso scrivilo nel resoconto.
- Niente `next dev` né giro nel browser (Ugo usa la 8001); non toccare 8001/8002.

## Prove (0 KO)
`npm test` nel backend (db `decobrands_test`) con la prova nuova + regressione import/sincronizzazione/clienti;
`tsc` del frontend se lo tocchi.

## Skill (strumento `skill`)
`postgresql-code-review`, `owasp-security`, `code-review`, `ponytail-review`, `caveman`.

## Resoconto
`strumenti/opencode/resoconto-i1-codice-integra-mancante.md`: causa (con query e conteggi), file toccati,
comando di riparazione (prova e vero) con conteggio atteso, prove. Riepilogo ≤ 6 righe.
