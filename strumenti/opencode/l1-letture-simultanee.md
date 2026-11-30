# Pacchetto l1 — spinner «In lettura» e letture simultanee

Modello: `deepseek/deepseek-v4-pro`. Richiesta di Ugo (01/12): «mettici uno spinner quando è in lettura … posso
fare letture simultanee?». Prima di cercare nel codice: `graphify query "<domanda>"` (se il comando manca, grep mirato).

## Situazione
- `app/backend/src/lettura.ts`: `LetturaService` legge **un documento ogni 15 s** (`OGNI_MS`), uno alla volta
  (`inCorso`). Con 20 PDF caricati insieme servono almeno 5 minuti anche se la lettura dura pochi secondi.
- `prelevaDocumento` (`documenti.ts:183`) usa già `FOR UPDATE SKIP LOCKED`: più letture insieme non prendono lo
  stesso documento.

## Compito
1. **Letture simultanee** (backend, codice minimo):
   - fino a **N letture insieme** (N da `LETTURE_SIMULTANEE` in `.env`, predefinito **3**, minimo 1, massimo 10);
   - a ogni giro, finché la coda ha documenti, ogni posto libero ne preleva subito un altro (non aspetta 15 s fra un
     documento e il successivo); il timer di 15 s resta solo per accorgersi dei documenti nuovi;
   - `esegui()` (usato da *Controlla adesso*) non deve far partire più di N letture in tutto;
   - un errore del servizio (`LetturaFallita` con `servizio`) ferma il giro (non brucia la coda in parallelo);
   - aggiungi `LETTURE_SIMULTANEE=3` a `app/backend/.env.example` (non toccare `.env`).
   - Prove Jest (`app/backend/test/`, suite della lettura): con un lettore finto lento, 5 documenti in coda e N=3 →
     al massimo 3 in `in_lettura` insieme, tutti letti, nessun documento letto due volte; errore del servizio → si
     ferma. `DATABASE_URL_TEST` su `decobrands_test_m1` (URL di `DATABASE_URL` con grep della sola riga, db
     cambiato). Rilancia anche le suite della lettura e dei documenti: **0 KO**, `tsc --noEmit` pulito.
2. **Spinner sul badge «In lettura»** (frontend): nella pagina Documenti (elenco e schede/riquadri) e nel Documento,
   lo stato `in_lettura` mostra una piccola rotella che gira dentro il badge, prima del testo. Usa un componente o una
   classe esistente se c'è (`grep -i "rotella\|spinner\|gira" app/frontend/app/stile/stile.css app/frontend/componenti`),
   altrimenti una classe nuova (controlla che il nome non esista); rispetta `prefers-reduced-motion` (niente
   rotazione). Aggiungi il caso al catalogo Componenti se il badge è lì. `tsc --noEmit` pulito.
3. **Prove nel browser**: in `strumenti/prove/app_documenti.py` un controllo che il badge `in_lettura` ha la rotella;
   giro in primo piano col db rifatto:
   ```bash
   export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
   bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_m1d
   bash strumenti/collaudo/e2e/avvia-fe.sh
   bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_m1d app_documenti
   ```
   Obiettivo 0 KO. Alla fine **ferma il frontend di prova sulla 8071** (blocca il frontend vero sulla 8001).
4. **Documentazione**: `specifica-crm-provvigioni.md` §6.5 punto 2 (un documento ogni 15 s → fino a N insieme) con
   riga *Perché*, nuova riga **D-245** in §19 (01/12/2026, letture simultanee, perché: con un documento ogni 15 s un
   pacchetto di PDF resta in coda per minuti; chi: Ugo), versione in testa +0.01; `app/frontend/lib/guida.ts` se
   parla dei 15 s; poi `python strumenti/genera-pagine-doc.py` (Python313 sopra).

## Regole
- V12/V13 come sempre; D-100 (Integra mai). Codice minimo, italiano semplice, commenti con rimando `// D-245 §19`.
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura di `.env`,
  niente `cd`, niente `/tmp`, niente `&`. Jest a pezzi (`npx jest <suite>`).
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`.

## File ammessi
`app/backend/src/lettura.ts` (e `documenti.ts` solo se serve), `app/backend/test/**`, `app/backend/.env.example`,
`app/frontend/**` (non `node_modules`/`.next`), `strumenti/prove/app_documenti.py`, `specifica-crm-provvigioni.md`,
`prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`, `strumenti/opencode/resoconto-l1-letture-simultanee.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-l1-letture-simultanee.md`: cosa cambia, prove ed esito, review, dubbi.
