# Pacchetto p2 — Bollettini con la provvigione solo in testata (percentuale e totale), non per riga

Modello: `deepseek/deepseek-v4-pro` (lettura, provvigioni riconosciute, soldi). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare:
`graphify query "<domanda>"`. Leggi i resoconti b1, m2, l1, rv1 in `strumenti/opencode/`.

## Caso (03/12, produzione) — esempio, non regola speciale (DOGMA CLAUDE.md §4 0c)
Bollettino Packara ottobre 2026 riletto: LlamaCloud ha letto le **6 righe** (numero fattura + imponibile: 750,51 /
378,43 / 858,86 / 696,65 / 103,77 / 667,75) ma **Provvigione 0,00 €** su ogni riga, **Anno vuoto**, date vuote, totale
0,00 €. Il PDF però riporta la provvigione **solo in testata**:
- Total Amount **3.455,97** (= somma delle 6 righe);
- «Colourcards, Costs, Porto / Correction Sept, okt porto» **−39** (0%);
- base **3.416,97**, **16% commission** → Total Commission **546,72 €**.
Quindi: provvigione = (somma imponibili + rettifiche) × percentuale. Le righe del fornitore hanno solo «Paid»,
numero cliente e nome cliente (es. «870112 L'arcobaleno Di Del Nista»).

## Istruzioni al modello di lettura: cercare i dati, MAI inventarli (Ugo, 03/12)
Nel prompt/schema di estrazione del tipo **bollettino** (vale per ogni fornitore):
- **dire al modello cosa cercare e dove**: elenco esplicito dei campi che servono al CRM (per riga: numero fattura,
  data, codice e nome cliente, imponibile, % e provvigione se presenti, stato «Paid»; in testata: mese e anno, totale
  imponibile, rettifiche con descrizione/importo/%, percentuale di provvigione, totale provvigione) con i sinonimi
  usati dai fornitori (Total Amount, Commission %, Total Commission, Correction, Costs, Porto, Provvigione, Imponibile,
  Netto, …) e i posti tipici (tabella righe, riquadro dei totali, intestazione, pagine ruotate);
- **regola anti-invenzione, scritta in chiaro nel prompt**: un campo si compila **solo se è scritto nel documento**;
  se non c'è o non è leggibile → `null`. **Vietato calcolare, dedurre, completare o copiare da un'altra riga** (niente
  provvigione = imponibile × %, niente anno indovinato, niente date ricostruite): i calcoli li fa **solo il server**;
- **prova di provenienza**: chiedi/usa citazione (pagina, testo letto) e confidenza per ogni campo (LlamaCloud le dà
  già: verifica dove sono in `lettore.ts`). Lato server: un campo **senza citazione** o con confidenza sotto soglia
  non entra nei calcoli → punto «da controllare»;
- **controlli incrociati sul server** (non nel modello): somma imponibili righe = totale imponibile letto; (totale +
  rettifiche) × % = totale provvigione letto; somma delle provvigioni per riga = totale provvigione. Se un controllo non
  torna → «da controllare» con i due numeri. Un valore che non compare nel testo citato è considerato inventato.
Aggiungi una prova Jest con una lettura finta che «inventa» (provvigione per riga senza citazione, o anno che non è
nel testo): il server non la usa e segnala il punto da controllare.

## Regola generale
Un bollettino può dare la provvigione **per riga** (come oggi) **oppure solo in testata** (percentuale unica e/o totale
provvigione, con rettifiche di costi/porto). Il CRM deve:
1. **Leggere anche la testata**: percentuale, totale imponibile, rettifiche (descrizione, importo, % propria), totale
   provvigione dichiarato, anno e mese del bollettino. Aggiorna lo schema/istruzioni di estrazione del tipo bollettino
   (dove sta: `lettore.ts`, schemi per tipo; cercalo) senza rompere i bollettini per riga. Leggi anche il codice e il
   nome del cliente sulla riga quando ci sono (aiutano l'abbinamento m2/rv1).
2. **Importare** (`importaRigheDalPdf`): se la riga non ha provvigione ma la testata ha la percentuale → riconosciuto
   della riga = imponibile × percentuale (arrotondato al centesimo, V12 sul server); ogni rettifica diventa una riga a
   sé (tipo esistente adatto, es. rettifica/storno; se non c'è, scegli il più vicino e scrivilo) con il suo
   riconosciuto (−39 × 16% = −6,24). Arrotondamenti: la somma deve tornare **esattamente** al totale dichiarato
   (546,72): eventuale differenza di centesimi sulla riga più grande, scritta nel registro.
3. **Controllo**: se la somma calcolata non coincide col totale provvigione dichiarato (oltre i centesimi), il
   documento resta «da controllare» con il punto da controllare chiaro (dichiarato vs calcolato), non si importa in
   silenzio.
4. **Anno/mese** letti dal bollettino; se manca l'anno, usare quello del bollettino a cui il PDF è abbinato (o della
   data di ricezione) e segnalarlo come punto da controllare.
5. Nella pagina del documento (Testata) mostra i campi nuovi letti (percentuale, rettifiche, totale dichiarato) in
   sola lettura/modificabili come gli altri campi di testata, con i componenti esistenti.

## Prove
Jest su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, con
`decobrands_db` → `decobrands_test_m1`; lettore finto come nelle prove esistenti): lettura «Packara-like» (6 righe senza
provvigione, 16%, rettifica −39, totale 546,72) → 6 righe + 1 rettifica, somma 546,72; totale dichiarato diverso →
«da controllare»; bollettino per riga (formato attuale) invariato; anno mancante → preso dal bollettino e segnalato.
Suite lettura, lettore, proposta, bollettino, bollettini, maturato-pagato: 0 KO; poi la suite completa. Uscita letta
con `2>&1 | grep -E "✕|●|Tests:" | head`. `tsc` puliti.

## Documentazione
Spec (lettura dei bollettini, §7.7) + riga **D-264** in §19 (03/12/2026; provvigione dei bollettini anche solo in
testata: percentuale × imponibile, rettifiche come righe, somma = totale dichiarato; perché: Packara dichiara 16% sul
totale, le righe hanno solo l'imponibile; chi: Ugo). Guida. Piano F7-A45 ore **da approvare**. `genera-pagine-doc.py`.
Non alzare la versione in testa.

## Resoconto
`strumenti/opencode/resoconto-p2-provvigione-testata.md`: schema cambiato, regola di import, arrotondamenti, prove,
cosa deve fare Ugo (rileggere il documento Packara dopo il rilascio: «Rileggi»).

## Regole
- **rv1-correzioni-1** è finito (commit fd23d41): rileggi `bollettino.ts`, `lettura.ts`, `proposta.ts` prima di modificarli. In parallelo gira **e2e-correzioni** (prove browser, Oggi, testo conferma del bollettino): non toccare `oggi.ts` né le prove `app_oggi.py`/`app_bollettino.py`.
- Non lanciare `prepara.sh`, `avvia-fe.sh`, `giro.sh`; mai porte 8001/8002/8012/8071; `decobrands_db` mai; mai
  192.168.239.49; niente chiamate a LlamaCloud; niente commit/push; niente lettura intera di `.env`; niente `cd`,
  `/tmp`, `&`; nessun lavoro in background alla fine. Niente migrazioni salvo indispensabili (scritte, non applicate).
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `nestjs-best-practices`,
  `vercel-react-best-practices`, `code-review`, `ponytail-review`, `caveman`; caricale davvero.
