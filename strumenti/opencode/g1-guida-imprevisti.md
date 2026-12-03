# Pacchetto g1 — Guida in linea: registro imprevisti completo (D-254)

Modello: `deepseek/deepseek-flash`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni, non
caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Problema
In `app/frontend/lib/guida.ts` il registro imprevisti (D-254, spec §19 e sezione 9.32, `app/README.md` «Registro
imprevisti») compare solo come scheda del Registro (~riga 831) e nella conservazione (~riga 848). Ugo (03/12) non trova
come si accende né cosa succede quando è acceso.

## Cosa fare (solo testi della guida, stile e struttura delle voci esistenti)
1. **Impostazioni**: voce «Registro imprevisti»: cosa raccoglie e perché (scegliere in futuro i casi da affidare a un
   agente, §18; nessuna AI ora), come si accende (spunta «Raccogli i motivi delle correzioni a mano», solo
   amministratore), ruoli a cui si chiede (Utenti, Amministratori; superutente sempre), che è **spento di serie** e
   che `FEATURE_REGISTRO_IMPREVISTI=off` nel `.env` del backend lo spegne comunque (frase breve per l'amministratore).
   Controlla i testi veri dell'interfaccia in `app/frontend/app/(app)/impostazioni/**` e usa le stesse parole.
2. **Pannello «Perché questa modifica?»**: dove compare (dopo abbinamento a mano, spostamento, rilettura, scarto,
   Correggi del documento, verifica e rettifiche del bollettino, percentuali/scaglioni/eccezioni, agenzie), le categorie,
   la nota di una riga con l'avviso sui dati personali, «Non ora», il motivo chiesto una volta per più correzioni allo
   stesso oggetto entro 10 minuti, e che il salvataggio non dipende mai dalla risposta. Mettilo nelle pagine
   interessate come «da sapere» breve (una riga che rimanda alla voce generale), non ripetuto per intero.
3. **Pulsante «Segnala imprevisto»** nell'elenco dei pulsanti di Documento, Pratica, Bollettino e Oggi (solo quando la
   raccolta è accesa).
4. Testi brevi, in italiano semplice. Se la guida ha una ricerca o un indice, la parola «imprevisti» e «tracciamento
   delle modifiche» devono trovare la voce.

## Prove
`npx tsc --noEmit` nel frontend (con `--prefix app/frontend` o equivalente, niente `cd`) senza errori. Se esiste una
prova della guida in `strumenti/prove/`, lanciala con `giro.sh` su db ricostruito (`decobrands_test_e2e_g1`); 0 KO.

## Regole
Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente `.env`, niente `cd`,
`/tmp`, `&`. Skill (strumento `skill`): `caveman`; caricala davvero.

## File ammessi
`app/frontend/lib/guida.ts`, `strumenti/opencode/resoconto-g1-guida-imprevisti.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-g1-guida-imprevisti.md`: voci aggiunte (righe), prove.
