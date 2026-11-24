# Correzioni 1 al pacchetto `anagrafica-integra-decisioni` (solo documentazione)

Ugo, 24/11/2026: **il codice del fornitore (es. K-11036) si tiene sul CLIENTE, non sulla sede.**
Perché: in Integra ogni sede è codificata come un soggetto **con un suo cliente**, e i clienti delle
sedi di uno stesso gruppo hanno **la stessa P.IVA**. Quindi il codice sta sul ruolo cliente
(l'agenzia fornitore × cliente, `interscambio`), e il confronto dell'indirizzo letto dal documento
serve a scegliere **fra i clienti con la stessa P.IVA**; se non è sicuro si chiede all'operatore
(scelta registrata e ricordata). I due indirizzi dai documenti (fatturazione/sede e spedizione)
restano.

Correggi in modo coerente, senza toccare altro:
- `specifica-anagrafica-integra.md`: §4.3, §4.5, §7 (P7) e ogni altro punto che dice «sulla sede»;
- `specifica-crm-provvigioni.md` §19 riga **D-227** (decisione e perché) e il riassunto della
  versione 9.10 se lo cita;
- `piano-lavoro-crm.md` §10.3 (P7) se lo cita.
Poi `python3 strumenti/genera-pagine-doc.py`.

File ammessi: quelli sopra, `prototipo-crm/specifica.html` e `preventivo.html` (solo con lo script),
`strumenti/opencode/resoconto-anagrafica-integra-decisioni.md` (aggiungi in fondo «Correzioni 1»).
Niente `cd`, `/tmp`, `&`, `.env`, database, commit. Skill: `caveman`. Riepilogo massimo 5 righe.
