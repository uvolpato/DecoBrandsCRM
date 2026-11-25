# Correzioni 1 a `p4-frontend-linee-anagrafiche` — giro delle prove nel browser

Modello: DeepSeek V4 pro (tocca il ponte di Integra di prova). Il frontend di P4 è nel working tree,
non committato: **non annullarlo**.

## Esito del giro (db `decobrands_test_p4`, `strumenti/collaudo/e2e/giro.sh`)
Esiti in `strumenti/collaudo/e2e/uscita/e2e/<prova>.txt`, log del backend in `uscita/backend-<prova>.log`.

| Prova | Esito |
|---|---|
| app_oggi, app_pratiche, app_analisi | 0 KO |
| app_bollettini | 1 KO: `segmento Tutti: 12 fornitori` |
| app_liquidazioni | 3 KO: link ad Analisi completa con trimestre e subagente (ora il link porta anche `&linea=rappresentanza`) |
| app_fornitori, app_clienti, app_subagenti, app_soggetti | ferme all'avvio: `integra_prova.js ponte-aggiungi …` → `la relazione "integra_v_fornitori" non esiste` |

## Compito
1. **Ponte di prova**: capisci perché `decobrands_ponte_prova` non ha `integra_v_fornitori` (probabile:
   viste rinominate/cambiate nei commit `bb67de1`, `315d43b`, `40641b9` — D-225, D-228, D-224) e
   allinea `strumenti/prove/integra_prova.js` (creazione delle viste e `ponte-aggiungi`) alle viste che
   il backend legge oggi. Il ponte di prova si può rifare; **Integra vero (192.168.239.49) mai**.
2. **KO di Bollettini e Liquidazioni**: per ognuno decidi se è la prova vecchia (aggiornala al
   comportamento di P4: `&linea=` nei link, conteggi per linea) o un errore del frontend (correggilo).
   Scrivi nel resoconto quale dei due e perché.
3. Rilancia tu le 9 prove fino a 0 KO:
   `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_p4c && bash strumenti/collaudo/e2e/giro.sh decobrands_test_p4c app_oggi app_pratiche app_bollettini app_liquidazioni app_analisi app_fornitori app_clienti app_subagenti app_soggetti`
   (lungo: dai un timeout alto, niente `&`).

## File ammessi
`strumenti/prove/*.py`, `strumenti/prove/integra_prova.js`, `app/frontend/**` (solo per errori veri
del frontend). **Vietati**: `app/backend/src/**`, `prisma/**`, `.env` (l'URL si ricava con `grep`
come fa `giro.sh`).

## Regole
Niente `cd`, niente `/tmp`, niente `&`; mai `decobrands_db`, mai le porte 8001/8002. graphify:
`graphify query "<domanda>"` prima di grep o letture; dopo le modifiche `graphify update .`.

## Skill (strumento `skill`)
`code-review`, `ponytail-review`, `playwright-best-practices`, `caveman`.

## Resoconto
Aggiungi in fondo a `strumenti/opencode/resoconto-p4-frontend-linee-anagrafiche.md` una sezione
«Correzioni 1»: causa del ponte, file toccati, per ogni KO prova-vecchia/errore, esito finale delle 9
prove (OK/KO). Riepilogo ≤ 8 righe.
