# `doc2-sedi-senza-descrizione` — segnalare a Matteo le sedi senza descrizione in Integra

Modello: DeepSeek Flash. Solo documentazione e una lettura in sola lettura.

Ugo (26/11/2026): le sedi pure (D-235) senza un nome proprio compaiono nel segmento «Sedi» come «sede di <cliente>»
ripetuto (es. tre sedi dello stesso cliente indistinguibili). **Non si corregge nel CRM**: Matteo modifica in
Integra la descrizione di quelle sedi (Integra è il centro di verità, D-219).

1. Conta in sola lettura su `decobrands_db` (`SELECT`, URL con `grep '^DATABASE_URL=' app/backend/.env | cut -d= -f2-`
   come `giro.sh`, senza leggere il resto del `.env`) quante sedi pure hanno nome vuoto o uguale al cliente, e quanti
   clienti ne hanno più d'una. Guarda come `soggetti.ts` calcola il nome del segmento «Sedi» (`nomeDi`).
2. Aggiungi in `doppioni-anagrafica-integra.md` una sezione «Sedi senza descrizione» nello stile delle altre:
   cosa si vede nel CRM, cosa deve fare Matteo in Integra (campo da compilare: località o nome della sede), i
   conteggi e la **query** per ritrovarle. **Niente nomi di clienti** nel documento (solo conteggi e query).
3. `python strumenti/genera-pagine-doc.py` se il file è tra quelli generati (altrimenti salta).

Regole: Integra mai; `decobrands_db` solo `SELECT`; niente `cd`, `&`, `/tmp`. Riepilogo ≤ 4 righe con i conteggi.
