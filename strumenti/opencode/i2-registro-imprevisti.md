# Pacchetto i2 — Registro imprevisti (abilitabile), implementazione (D-254)

Modello: `deepseek/deepseek-v4-pro` (migrazione, permessi, molte pagine). **Esegui tu il lavoro**: non sei
l'orchestratore, non lanciare altre sessioni, non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

Leggi tutto: `prompt-registro-imprevisti-generico.md` (radice: requisiti) e
`strumenti/opencode/resoconto-i1-registro-imprevisti-piano.md` (studio e piano già fatti). Qui sotto le **scelte di Ugo
(02/12)** che prevalgono sul piano dove differiscono.

## Scelte approvate da Ugo
1. **Categorie** (codice → testo): `lettura` Dato letto male · `abbinamento` Abbinamento sbagliato · `errore_mio`
   Errore mio (digitazione o clic) · `regola_mandante` Regola del mandante (percentuale/scaglione) · `caso_cliente` Caso
   particolare del cliente · `documento` Documento mancante o doppio · `integra` Dato errato da Integra · `altro` Altro.
2. **Il pannello compare solo dopo le correzioni che non chiedono già un motivo**: abbinamento a mano (`documento.match`),
   spostamento (`documento.move`), rilettura, scarto, Correggi del documento (`documento.update` da Correggi), verifica e
   rettifiche del bollettino, percentuali/scaglioni/eccezioni del mandante, agenzie (crea/modifica). **Non** dopo
   correzione quota, annulla, elimina, deroga del raggruppamento (hanno già il `motivo` obbligatorio).
3. **Consultazione**: **segmento/scheda «Imprevisti» dentro la pagina Registro** esistente, stesso permesso
   `sistema.registro`; filtri standard D-22 (periodo, categoria multipla, utente multiplo con `RicercaEntita`),
   riepilogo, conteggi per categoria e per settimana, Esporta CSV come il registro. Niente pagina nuova.
4. **Accensione**: `FEATURE_REGISTRO_IMPREVISTI` (`off` vince; non impostata → impostazione dell'app; nei test
   `off` di default) + interruttore globale nelle Impostazioni (solo amministratori, evento come ogni modifica) +
   **ruoli di Sistema** abilitati (`utente`, `amministratore`; il superutente sempre se acceso). Spenta: nessun
   pannello, nessun pulsante, nessuna scrittura, **nessuna query in più** (il frontend sa se è accesa da `/accesso/io`
   o da un campo già caricato, non da una chiamata nuova a ogni pagina); API 404 se spenta, 403 se ruolo non abilitato.
5. **Raggruppamento**: stessa persona, stesso oggetto, entro **10 minuti** → il motivo si chiede una volta sola e vale
   per tutti (lato server); tempo fra primo e ultimo intervento della sequenza.
6. **Pulsante «Segnala imprevisto»** in Documento, Pratica, Bollettino, Oggi (computer e tablet, niente telefono D-44).
7. Privacy: sotto la nota «Non scrivere motivi di salute o dati personali»; nessun invio esterno; conservazione
   `conservazione.imprevisti_mesi` (predefinito 12) + pulizia nella routine notturna e funzione riusabile da comando.

## Regole tecniche
- Migrazione additiva (tabella `imprevisti`, FK `registro_id` → `registro` ON DELETE SET NULL, `utente_id` → `utenti`,
  indici del piano). Codici evento nuovi in `SCHEMI` di `registro.ts`. Applica su `decobrands_test_m1`
  (`npx prisma migrate deploy`).
- **Il salvataggio dell'intervento non dipende mai dal motivo**: il pannello si apre dopo la risposta riuscita della
  rotta, con l'id dell'evento restituito dalla rotta (se una rotta non lo restituisce, aggiungilo alla risposta);
  il motivo si salva con una chiamata a parte; un errore lì mostra al massimo un avviso, mai un rollback.
- V12 (dal browser solo `registro_id`, categoria, nota, saltato; il server verifica che l'evento sia dell'utente della
  sessione e coperto dalla funzione), V13 (una transazione), rimandi `// D-254 §19`.
- Componenti: un componente parametrico `PannelloImprevisto` riusato da tutte le pagine (aggiungilo al catalogo
  `app/(app)/componenti/page.tsx` e alla spec §16.4); niente copie pagina per pagina.
- Classi CSS: controlla che non esistano già prima di crearne.

## Prove
- Jest a pezzi su `decobrands_test_m1` (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con
  grep, `decobrands_db` → `decobrands_test_m1`): nuova `imprevisti.spec.ts` con funzione **accesa esplicitamente**
  (richiesta del motivo, salto, raggruppamento 10 min, segnalazione manuale, ruoli, variabile `off` che spegne tutto,
  API 404/403, CSV, **intervento salvato anche se il salvataggio del motivo fallisce**, evento di un altro utente
  rifiutato). Poi le suite esistenti toccate e un giro largo a gruppi: **tutte verdi senza modifiche** (funzione spenta).
- Browser (`export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"`,
  `prepara.sh` → `avvia-fe.sh` → `giro.sh decobrands_test_e2e_i2 <prova>`): nuova `app_imprevisti.py` (accende la
  funzione per la prova e la rispegne alla fine: ripetibile), più `app_documenti`, `app_pratica`, `app_bollettino`,
  `app_oggi`, `app_registro`, `app_impostazioni`, `app_mandanti`, `app_clienti` invariate. 0 KO. Schermate a 1440 e
  768 del pannello e della scheda Imprevisti, guardate (o asserzioni se non puoi leggere immagini).

## Documentazione
Spec `specifica-crm-provvigioni.md`: sezione nuova + §16.4 componente + riga **D-254** in §19 (02/12/2026; registro
imprevisti abilitabile; perché: raccogliere per qualche mese i motivi delle correzioni a mano per scegliere i casi da
affidare in futuro a un agente, §18; chi: Ugo) + versione in testa. `app/frontend/lib/guida.ts`. `app/README.md`:
come accenderla e spegnerla. `piano-lavoro-crm.md`: attività nuova con **ore da approvare** (stima ~34–36 h,
scrivi le ore reali). Poi `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe strumenti/genera-pagine-doc.py`.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Comandi in primo piano; alla fine nessun lavoro in background aperto.
- Skill (strumento `skill`): `owasp-security`, `postgresql-code-review`, `supabase-postgres-best-practices`,
  `nestjs-best-practices`, `vercel-react-best-practices`, `playwright-best-practices`, `code-review`,
  `ponytail-review`, `caveman`; caricale davvero e applica i rilievi veri.

## File ammessi
`app/backend/prisma/**`, `app/backend/src/**`, `app/backend/test/**`, `app/frontend/**` (non `node_modules`/`.next`),
`app/README.md`, `strumenti/prove/**`, `strumenti/collaudo/e2e/prep.js`, `specifica-crm-provvigioni.md`,
`piano-lavoro-crm.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-i2-registro-imprevisti.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-i2-registro-imprevisti.md`: migrazione, rotte agganciate (elenco), API, componenti,
interruttore, prove con numeri, schermate, review, ore, cosa fare in produzione.
