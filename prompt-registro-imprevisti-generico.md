# Prompt generico: Registro imprevisti (abilitabile)

Versione riutilizzabile per qualsiasi app che prepara il terreno a un "upgrade agentico". Compila le parti tra [parentesi quadre] prima di usarlo.

---

Lavori sull'app **[NOME APP]** ([STACK, es. Next.js + NestJS + PostgreSQL]). L'app gestisce [COSA FA, in una riga].

## Obiettivo

Aggiungere un **Registro imprevisti**: ogni volta che una persona interviene a mano per correggere o sistemare qualcosa che l'app aveva preparato o previsto, l'app le chiede in modo leggero *perché*. Per qualche mese raccogliamo questi dati, poi li usiamo per scegliere i casi più frequenti da affidare a un agente AI. In questa fase **non c'è nessuna AI**: solo raccolta e consultazione.

## Prima di scrivere codice

1. Studia il repository e dimmi in breve:
   - se esiste un registro delle modifiche o un audit log, dove viene scritto e come;
   - quali azioni manuali di correzione esistono in [AREA DELL'APP, es. pianificazione, ordini, magazzino];
   - se esiste già un meccanismo di impostazioni o feature flag;
   - come sono organizzati i test e come si avviano.
2. Proponimi il piano di implementazione e aspetta il mio ok prima di procedere.

## Comportamento richiesto

**Richiesta del motivo**
- Dopo il salvataggio di un intervento manuale compare un piccolo pannello non bloccante «Perché questa modifica?».
- Scelta rapida a un clic tra categorie: [ELENCO CATEGORIE DEL DOMINIO, 6-8 voci], Altro.
- Nota libera facoltativa, una riga.
- Si può sempre saltare («Non ora»). **Il salvataggio non deve mai dipendere dalla risposta.**
- Più interventi della stessa persona sullo stesso oggetto entro pochi minuti: chiedi il motivo una volta sola e collegalo a tutti.

**Segnalazione manuale**
- Un pulsante «Segnala imprevisto» in [SCHERMATE PRINCIPALI], anche da telefono, per problemi che non portano a una modifica.

**Dati da salvare**
- Riferimento alle voci del registro modifiche (se esiste) o all'azione eseguita, oggetto coinvolto, utente, data e ora, categoria, nota, se è stato saltato.
- Tempo tra il primo e l'ultimo intervento della stessa sequenza.
- Solo riferimenti, nessuna duplicazione di dati già presenti.

**Consultazione (solo amministratori)**
- Pagina con elenco filtrabile per periodo, categoria e utente, conteggi per categoria e per settimana, esportazione CSV.

## Abilitazione (punto fisso)

- **Interruttore globale** nelle impostazioni, solo per amministratori, registrato come ogni altra modifica.
- **Abilitazione per ruolo.**
- **Variabile d'ambiente** `FEATURE_REGISTRO_IMPREVISTI` (`on` / `off` / non impostata). `off` vince su tutto; se non è impostata vale l'impostazione dell'app.
- **Nell'ambiente di test è spenta per default**: i test esistenti non vedono il pannello e non cambiano comportamento.
- Quando è spenta: nessun pannello, nessun pulsante, nessuna scrittura, nessuna query in più.
- Il controllo sta sia nel frontend sia nelle API (rispondono 404 o 403 se spenta).

## Privacy

- Nessuna categoria che porti a raccogliere dati sanitari o sensibili (es. «Assenza», non «Malattia»). Sotto la nota libera: «Non scrivere motivi di salute o dati personali».
- Nessun invio di questi dati a servizi esterni.
- Conservazione configurabile (predefinito 12 mesi) e comando per cancellare le voci più vecchie.

## Test

- Tutti i test esistenti passano senza modifiche, con la funzione spenta.
- Nuovi test con la funzione accesa esplicitamente: richiesta del motivo, salto, raggruppamento, segnalazione manuale, permessi per ruolo, variabile d'ambiente che spegne tutto, API che rifiutano con funzione spenta, esportazione CSV.
- Un test che verifica che l'intervento venga salvato anche se il salvataggio del motivo fallisce.

## Cosa consegnare

- Migrazione del database, API, componenti di interfaccia, pagina di consultazione.
- Breve nota nel README su come accendere e spegnere la funzione.
- Riepilogo finale: file toccati, come provarla a mano, risultati dei test.
