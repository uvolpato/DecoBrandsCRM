# Correzioni 2 al pacchetto `anagrafica-integra-decisioni` (solo documentazione)

Leggi prima `strumenti/opencode/resoconto-verifica-clienti-stessa-piva.md` (numeri veri: le sedi sono
soggetti con la stessa P.IVA del cliente principale, legati da `destinazioni`, quasi mai con un ruolo
cliente proprio; es. Consorzio Agrario di Bolzano = 1 cliente, 13 sedi). Aggiungi questi numeri al
§2 di `specifica-anagrafica-integra.md`.

Decisioni di Ugo del 24/11/2026 da scrivere (sostituiscono la versione di Correzioni 1):

**D-227 (riscritta) — Codice del fornitore: sul soggetto, ereditato dal cliente.** Il codice che il
fornitore dà al cliente (es. K-11036) si imposta **sul soggetto, per fornitore** (fornitore ×
soggetto); i clienti di quel soggetto lo **ereditano** e si può **cambiare sul singolo cliente**
(fornitore × cliente). Codice valido = quello del cliente se c'è, altrimenti quello del soggetto. Resta
nel CRM (Integra non lo ha), con storico delle modifiche. Lettura di un documento: si cercano i
clienti con quel codice valido per quel fornitore; uno solo → abbinamento automatico; più di uno (es.
sedi che ereditano lo stesso codice) → si confronta l'indirizzo di spedizione letto dal documento con
gli indirizzi delle sedi; se non è sicuro si chiede all'operatore; se l'operatore sceglie un cliente
con il codice solo ereditato, il CRM propone di salvargli un codice proprio. Perché: in Integra un
soggetto può avere più clienti/sedi con la stessa P.IVA e il fornitore spesso dà un codice per punto
vendita; il predefinito sul soggetto copre il caso comune, la modifica sul cliente il resto.

**D-229 — Ricerca guidata del cliente.** Dal documento si leggono ragione sociale, P.IVA, indirizzo di
fatturazione e di spedizione. Ordine dei segnali: (1) codice del fornitore valido → ~certo; (2) P.IVA
(numero senza prefisso e spazi) → cliente principale; (3) indirizzo di spedizione (CAP + città + via
ripulita) confrontato con le sedi di quella P.IVA → sede; (4) ragione sociale simile senza forme
societarie (SRL, SNC, Soc. Agr., …) → candidati; (5) CAP + città → candidati. Con (1), o (2)+(3)
concordi, abbinamento automatico; altrimenti candidati in ordine con punteggio. Quando chiede:
**un solo campo di ricerca** su ragione sociale, P.IVA, codice cliente, città, CAP e **nome della
sede**; ogni risultato mostra **cliente → sede** con indirizzo e agente. Ogni scelta si ricorda (salva
il codice del fornitore, D-227). Serve l'indirizzo completo di ogni sede dal ponte (vista da
aggiungere in `strumenti/crm-viste-integra.sql`, solo lettura). Calcoli sul backend (V12).

**D-230 — Allineamento con Integra e storico.** Servizio ogni **minuto**: legge dalle viste del ponte
le righe modificate dopo l'ultimo giro (date `*_dtvar` + ora + minuti di master, ruolo, agente, con
qualche minuto di margine); **ogni notte** confronto completo (per righe sparite o modificate senza
data). Per ogni riga: se uguale niente; se diversa aggiorna la copia e scrive in `modifiche` una riga
per campo (entità, chiave, campo, prima, dopo, quando, autore «Integra»); una transazione per giro
(V13). Riga nuova → si crea (+ segnalazione se cliente/fornitore nuovo); riga sparita → **mai
cancellata**, segnata «non più in Integra» con data + segnalazione; cambio di P.IVA, agente del
cliente o codice del ruolo → segnalazione; indirizzo/ragione sociale → solo storico. Integra non
risponde → giro fallito senza toccare dati + segnalazione `integra.connessione`. Storico **per
sempre**. Scheda *Storico* su ogni anagrafica; in *Stato del sistema* ultimo giro, esito, conteggi,
«Allinea ora», elenco dei giri (`servizi_esecuzioni`). Mai scritture verso Integra (D-100).

Compito:
- `specifica-anagrafica-integra.md`: §2 numeri, §4.5 riscritta (D-227), sezione nuova «Ricerca guidata
  del cliente» (D-229), sezione nuova «Allineamento con Integra e storico» (D-230), §7: aggiorna P7
  e aggiungi il pacchetto dell'allineamento (circa 8 h), tutte le ore **da approvare**.
- `specifica-crm-provvigioni.md` §19: riscrivi D-227, aggiungi D-229 e D-230 (data 24/11/2026, chi
  Ugo, perché, dove); riassunto versione **9.11**.
- `piano-lavoro-crm.md` §10.3: stesso aggiornamento del §7.
- `CLAUDE.md`: solo la riga di `specifica-anagrafica-integra.md` nel §2 (cita D-223…D-230).
- `python3 strumenti/genera-pagine-doc.py`.

File ammessi: quelli sopra, `prototipo-crm/specifica.html` e `preventivo.html` (solo con lo script),
`strumenti/opencode/resoconto-anagrafica-integra-decisioni.md` (aggiungi «Correzioni 2»).
Niente `cd`, `/tmp`, `&`, `.env`, database, commit. Skill: `caveman`, `ponytail-review`. Riepilogo
massimo 6 righe.
