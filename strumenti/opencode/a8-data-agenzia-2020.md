# Pacchetto a8 — agenzia nuova: «Valido dal» predefinito 01/01/2020 (D-251)

Modello: `deepseek/deepseek-flash`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`. Distribuzione non si tocca (D-244).

## Richiesta di Ugo (02/12)
In produzione stanno inserendo le agenzie dopo il primo import. Una data «Valido dal» = oggi (o = data dell'ordine)
lascia scoperti gli ordini precedenti. **Quando si crea un'agenzia nuova, «Valido dal» parte da 01/01/2020**
(si può sempre cambiare a mano).

## Compito
1. `app/frontend/componenti/FormAgenzia.tsx` ~r. 159: per un'agenzia **nuova** (nessuna `agenzia`) il valore
   predefinito di `valido_dal` è `2020-01-01`, anche quando la finestra si apre da un documento (`iniziali.valido_dal`
   = data dell'ordine): per le nuove vince 01/01/2020. Le agenzie esistenti mostrano la loro data.
2. Stessa regola per la **prima versione delle percentuali/scaglioni** di un mandante che non ne ha ancora
   (`app/frontend/componenti/FormPercentuali.tsx` e chi lo chiama: `VistaMandanti.tsx`, `VistaDocumento.tsx`): se
   non esiste una versione precedente, «Valide dal» parte da 01/01/2020. Con versioni già presenti resta il
   comportamento attuale (a1, D-246).
3. Se il backend mette una data predefinita quando manca (DTO/servizio di agenzie o percentuali), allinealo a
   2020-01-01; altrimenti non toccarlo. Una costante sola (es. `DATA_INIZIO_PREDEFINITA`), niente copie.
4. Documentazione: spec `specifica-crm-provvigioni.md` riga **D-251** in §19 (02/12/2026; agenzia nuova e prima
   versione delle percentuali partono dal 01/01/2020; perché: dopo l'import le agenzie si inseriscono a posteriori e
   una data recente lasciava scoperti gli ordini vecchi; chi: Ugo), *Perché* nella sezione dell'agenzia, versione in
   testa; `app/frontend/lib/guida.ts`; poi `/c/Users/uvolp/AppData/Local/Programs/Python/Python313/python.exe
   strumenti/genera-pagine-doc.py`. Nessuna ora nuova (dentro F7-A33).

## Prove
- `tsc --noEmit` del frontend (e del backend se toccato) pulito; Jest toccate a pezzi su `decobrands_test_m1`
  (`DATABASE_URL_TEST` = riga `DATABASE_URL` di `app/backend/.env` presa con grep, `decobrands_db` → `decobrands_test_m1`).
- Browser: aggiungi i controlli (finestra agenzia nuova da Clienti e dal documento → 01/01/2020; agenzia esistente →
  sua data) in `strumenti/prove/app_clienti.py` (o la prova adatta) e gira `app_clienti`, `app_mandanti`,
  `app_documenti`:
  ```bash
  export PATH="/c/Users/uvolp/AppData/Local/Programs/Python/Python313:/c/Program Files/nodejs:$PATH"
  bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e_a8
  bash strumenti/collaudo/e2e/avvia-fe.sh
  bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e_a8 <prova>
  ```
  0 KO.

## Regole
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Codice minimo. Niente migrazioni. Alla fine nessun lavoro in background aperto.
- Skill (strumento `skill`): `code-review`, `ponytail-review`, `caveman`; caricale davvero.

## File ammessi
`app/frontend/**` (non `node_modules`/`.next`), `app/backend/src/**`, `app/backend/test/**`, `strumenti/prove/**`,
`specifica-crm-provvigioni.md`, `prototipo-crm/specifica.html`, `prototipo-crm/preventivo.html`,
`strumenti/opencode/resoconto-a8-data-agenzia-2020.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-a8-data-agenzia-2020.md`: file:riga cambiati, prove, documentazione.
