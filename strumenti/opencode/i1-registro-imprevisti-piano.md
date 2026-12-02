# Pacchetto i1 — Registro imprevisti: studio e piano (NIENTE codice)

Modello: `deepseek/deepseek-v4-pro`. **Esegui tu il lavoro**: non sei l'orchestratore, non lanciare altre sessioni,
non caricare la skill `fase`. Prima di cercare: `graphify query "<domanda>"`.

## Richiesta di Ugo (02/12)
Implementare `prompt-registro-imprevisti-generico.md` (radice del repository): leggilo tutto. Il prompt chiede
**prima** lo studio del repository e un piano da approvare: questo pacchetto fa **solo** quello. Il codice verrà dopo,
con un pacchetto nuovo, quando Ugo approva il piano.

Valori per le [parentesi quadre]:
- app: **Decobrands CRM** (Sistema Informativo Aziendale, D-43), stack Next.js 16 + NestJS 11 + Prisma 7 + PostgreSQL;
- cosa fa: segue il ciclo delle provvigioni d'agenzia (documenti → pratiche → bollettini → liquidazioni);
- area: correzioni a mano su ciò che l'app ha letto o proposto — documenti (Correggi, abbinamento, scarto, rilettura),
  pratiche (annulla, elimina, note), bollettini (verifica, rettifiche), percentuali/scaglioni e agenzie, liquidazioni;
- schermate principali: Documento, Pratica, Bollettino, Oggi.
- **Niente telefono** (D-44): «anche da telefono» del prompt diventa computer e tablet (≥ 744 px).

## Compito
1. Rispondi ai quattro punti di «Prima di scrivere codice» del prompt, con file:riga:
   - registro esistente (`registro`, `logEvent`, D-31: `dettaglio` JSON con schema per codice) e come agganciarvisi
     (riferimento all'id dell'evento, nessuna duplicazione);
   - **elenco delle azioni manuali di correzione** che esistono oggi (rotta, servizio, codice d'evento) e quali
     andrebbero coperte;
   - impostazioni esistenti (`impostazioni`, permessi per ruolo `Richiede(...)`) e come fare interruttore globale +
     per ruolo + `FEATURE_REGISTRO_IMPREVISTI`;
   - prove (Jest su `decobrands_test*`, Playwright `strumenti/prove/app_*.py` con `giro.sh`) e come tenerle invariate
     con la funzione spenta.
2. **Piano**: modello dati (tabelle, FK al registro, indici, conservazione 12 mesi + comando di pulizia), API (con
   404/403 da spenta, V12: categoria/nota dal browser, il resto dal server), raggruppamento «stessa persona, stesso
   oggetto, pochi minuti» (lato server), componenti (pannello non bloccante, pulsante «Segnala imprevisto», pagina di
   consultazione per amministratori con filtri standard D-22, conteggi, esporta CSV come le altre esportazioni),
   **categorie proposte** (6–8 voci del dominio, senza dati sensibili), privacy, prove, documentazione (D-nn,
   spec, guida, piano), rischi.
3. **Ore** per voce e totale (sviluppo, prove, documentazione), marcate **da approvare**.
4. **Domande per Ugo** (poche, solo quelle che cambiano il lavoro).

## Regole
- **Niente codice, niente migrazioni**, niente modifiche a file del progetto tranne il resoconto.
- Mai `decobrands_db`, mai porte 8001/8002, mai 192.168.239.49, niente commit/push, niente lettura intera di `.env`.
- Niente `cd`, niente `/tmp`, niente `&`. Alla fine nessun lavoro in background aperto.
- Skill (strumento `skill`): `prd-development`, `supabase-postgres-best-practices`, `owasp-security`,
  `ponytail-review` (per tenere il piano minimo), `caveman`; caricale davvero.

## File ammessi
Solo `strumenti/opencode/resoconto-i1-registro-imprevisti-piano.md` (nuovo).

## Resoconto
`strumenti/opencode/resoconto-i1-registro-imprevisti-piano.md`: risposte ai quattro punti, piano, categorie, ore,
domande per Ugo.
