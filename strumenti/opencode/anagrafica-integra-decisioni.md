# Pacchetto `anagrafica-integra-decisioni` — chiudere la proposta e registrare le decisioni

**Solo documentazione. Nessuna modifica a `app/`, nessun database.** Modello: DeepSeek V4 pro.

Base: `specifica-anagrafica-integra.md` (scritta dal pacchetto `anagrafica-come-integra`, leggila
tutta) e `specifica-ciclo-decobrands.md` (bozza di ieri, D-219…D-222 già nel §19).

## Risposte di Ugo del 24/11/2026 alle domande del §6

1. **Struttura esatta di Integra**: si ricalca com'è, anche i 251 master «pura sede» entrano.
2. **Fotografia leggera sulla pratica**: ragione sociale, P.IVA (paese + numero), indirizzo del
   cliente e del fornitore come erano all'arrivo del documento, salvati sulla pratica; le anagrafiche
   non hanno più le `_versioni`.
3. **Agente `030` DIREZIONALE = Decobrands stessa** (la direzione che vende direttamente): non è un
   subagente da pagare; nei calcoli e nelle liquidazioni vale come «nessun subagente / vendita della
   direzione».
4. **Distribuzione**: resta il legame **agente × cliente × fornitore**, come in Rappresentanza (con
   `linea`).
5. **Il predefinito «primo documento = conferma»** vale per **entrambe** le linee.
6. **A** chiave del soggetto = codice del master di Integra; codice cliente e codice fornitore sono
   campi del ruolo. **B** gli agenti si leggono da `integra_v_agenti`; se servono altri dati si
   aggiungono **viste nuove** nel ponte (`strumenti/crm-viste-integra.sql`). **C** agente anche
   cliente/fornitore: si specchia com'è. **D** P.IVA: `piva_paese` + `piva_numero`, mai il prefisso nel
   numero. **E** gerarchia agenti: si copia (`agente_padre`).
7. **Codice del fornitore (es. K-11036) sulla sede**: il codice che il fornitore dà al cliente si
   tiene **sulla sede** (che in Integra è un soggetto). Può capitare che più clienti con la **stessa
   P.IVA** abbiano lo stesso codice del fornitore: allora si cerca la sede giusta **confrontando
   l'indirizzo** letto dal documento; se il confronto non è sicuro **si chiede all'operatore** (scelta
   registrata, poi ricordata).
8. **Due indirizzi dai documenti**: la lettura (OCR, §6.5) estrae, se ci sono, **l'indirizzo di
   fatturazione (o sede legale)** e **l'indirizzo di spedizione**; servono al confronto del punto 7.
9. **Punto 1 di Ugo** (già deciso): ogni fornitore ha il predefinito **«il primo documento è già la
   conferma»** (es. Arte: quello che arriva per primo è la conferma; la proforma non fa più da
   conferma), modificabile sul singolo documento; la pratica va subito in *attesa fattura*, nessuna
   segnalazione «manca l'ordine»; se poi arriva l'ordine si aggancia alla stessa pratica senza
   cambiare stato né segnalare.
10. **Svuotamento** (da eseguire dopo, da Claude Code, con `pg_dump` prima): si svuotano soggetti,
    clienti, fornitori, pratiche, documenti, bollettini, liquidazioni, percentuali di provvigione e
    subagenti (che diventano gli agenti di Integra, cambia D-07); si tengono utenti e impostazioni.

## Compito
1. `specifica-anagrafica-integra.md`: integra le risposte nel modello (§4, §5), togli le domande
   risolte dal §6 (lascia solo quelle davvero aperte), aggiungi una sezione «Codice del fornitore e
   indirizzi» (punti 7–8: dove si salva, come si confronta l'indirizzo, quando si chiede, dove si
   ricorda la scelta), una sezione «Primo documento = conferma» (punto 9: campo sul fornitore, campo
   sul documento, effetto sullo stato della pratica e sulle segnalazioni: trova nel backend dove si
   calcola lo stato e dove nasce la segnalazione, con `graphify query`, e cita i file), e nel §7 le
   **ore** stimate per ogni pacchetto (tutte **da approvare**), con ordine e dipendenze:
   P1 migrazione schema, P2 import e svuotamento, P3 backend, P4 frontend, P5 collaudo, più il
   pacchetto del punto 9 (indipendente, può partire per primo) e quello degli indirizzi OCR.
2. `specifica-crm-provvigioni.md` §19: registra **D-223** (primo documento = conferma, predefinito
   per fornitore), **D-224** (anagrafica ricalcata su Integra: master, ruoli, sedi, P.IVA divisa,
   niente versioni, fotografia sulla pratica), **D-225** (agenti da Integra: cambia D-07; `030` =
   Decobrands direzione), **D-226** (linee Rappresentanza e Distribuzione: agente × cliente ×
   fornitore per linea, percentuali per linea, bollettini e liquidazioni separati), **D-227**
   (codice del fornitore sulla sede, confronto indirizzi, due indirizzi dai documenti), **D-228**
   (svuotamento e reimportazione solo da Integra). Ogni riga: data 24/11/2026, decisione, **perché**,
   chi (Ugo), dove. Su D-07 aggiungi «→ cambiata da D-225». Versione in testa **9.10** con riassunto.
3. `piano-lavoro-crm.md`: aggiungi una sezione «§10.3 Anagrafica come Integra e linee» con i pacchetti
   e le ore **da approvare** (stesse del punto 1).
4. `CLAUDE.md`: §1 correggi «I subagenti non sono in Integra…» (ora sono gli agenti di Integra); §2
   riga per `specifica-anagrafica-integra.md`; §5 una riga per D-224…D-226. Niente altro.
5. Lancia `python3 strumenti/genera-pagine-doc.py`.

## File ammessi
`specifica-anagrafica-integra.md`, `specifica-crm-provvigioni.md`, `piano-lavoro-crm.md`, `CLAUDE.md`,
`prototipo-crm/specifica.html` e `preventivo.html` (solo con lo script),
`strumenti/opencode/resoconto-anagrafica-integra-decisioni.md` (nuovo). Nient'altro.

## Regole
Italiano semplice e conciso; il perché accompagna il cosa. V12, V13, D-100 valgono nel disegno.
Niente `cd`, `/tmp`, `&`, `.env`, database, commit, push. Skill da caricare davvero con lo strumento
`skill`: `caveman`, `ponytail-review` (sul piano: niente pacchetti o tabelle inutili).

## Resoconto
`strumenti/opencode/resoconto-anagrafica-integra-decisioni.md`: file toccati, ore per pacchetto,
domande rimaste aperte. Rispondi con un riepilogo di massimo 10 righe.
