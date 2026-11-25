# Pacchetto `p5-doc-linee` — documentare le linee (D-224…D-228) dopo P3 e P4

Modello: DeepSeek Flash. **Solo documentazione.** In parallelo gira `p5-linea-solleciti-bollettino-sedi`
(codice): **non toccare** `app/**` tranne `app/frontend/lib/guida.ts`, né `strumenti/prove/**`.

## Leggi prima
- `strumenti/opencode/resoconto-p3-backend-linee.md` §9 e `resoconto-p4-frontend-linee-anagrafiche.md`
  §3, §6, §7 («Da documentare»).
- `strumenti/opencode/p5-linea-solleciti-bollettino-sedi.md` (cosa sta facendo il pacchetto parallelo:
  documentalo come comportamento previsto).
- `CLAUDE.md` §4 regole 2 e 3 (dove si documenta e come).
- graphify: `graphify query "<domanda>"` prima di grep o letture.

## Compito
Allinea, nello stesso lavoro:
1. `specifica-crm-provvigioni.md`: §4 (pagine) e componenti §16.4 — selettore della linea
   (`SelettoreLinea`, ricordato come i filtri) in Oggi, Pratiche, Bollettini, Liquidazioni, Analisi,
   Fornitori, Clienti, Subagenti; percentuali, eccezioni e agenzie per linea; scheda **Sedi** del cliente;
   P.IVA «IT …»; `030` = Direzione Decobrands; solleciti per linea; linea in sola lettura nel Bollettino;
   link «sede di …» alla scheda del padrone. Riga *Perché* nelle sezioni. §19: aggiorna D-226 (dove,
   cosa) senza inventare decisioni nuove. Alza la versione in testa con il riassunto.
2. Guida: `app/frontend/lib/guida.ts` e `prototipo-alternativo/assets/guida.js` — voce sul selettore
   Rappresentanza/Distribuzione e «da sapere» nelle pagine toccate. Testi uguali nei due file.
3. `piano-lavoro-crm.md`: attività P4/P5 con le ore effettive o stimate, **da approvare** se fuori preventivo.
4. `prototipo-alternativo/LEGGIMI.md` solo se cita la linea o le pagine toccate.
5. `strumenti/regole-interfaccia.md`: regola del selettore della linea (un componente, in testata,
   ricordato) se non c'è già.
6. Lancia `python3 strumenti/genera-pagine-doc.py` (o `python`).

## Regole
Italiano semplice, niente inglese inutile. Niente `cd`, niente `/tmp`, niente `&`.

## Skill (strumento `skill`)
`caveman`.

## Resoconto
`strumenti/opencode/resoconto-p5-doc-linee.md`: file e sezioni toccati, versione nuova della spec,
ore aggiunte al piano. Riepilogo ≤ 6 righe.
