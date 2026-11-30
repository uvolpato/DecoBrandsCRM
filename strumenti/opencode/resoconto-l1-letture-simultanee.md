# Resoconto l1 — spinner «In lettura» e letture simultanee

Pacchetto `strumenti/opencode/l1-letture-simultanee.md` (D-245). Fatto e collaudato.

## Cosa cambia

**Backend (`app/backend/src/lettura.ts`)**
- `leggiDallaCoda` ora ritorna un esito a tre valori (`fatto` · `vuota` · `servizio`) invece di un booleano: `servizio` quando l'errore è del servizio (`LetturaFallita` con `servizio`), così il giro sa di doversi fermare.
- Nuova `lettureSimultanee()`: legge `LETTURE_SIMULTANEE` (predefinito **3**, minimo **1**, massimo **10**).
- Nuova `giroLettura(db, config, n, lettore)`: fa partire fino a `n` posti in parallelo; ogni posto, finita una lettura, preleva subito il documento dopo finché la coda non si svuota. Un errore **del servizio** ferma subito tutti i posti (non si brucia la coda in parallelo). `prelevaDocumento` era già pronto (`FOR UPDATE SKIP LOCKED`): due letture insieme non prendono lo stesso file.
- `LetturaService.esegui()` (timer e futuro *Controlla adesso*) chiama `giroLettura` con `lettureSimultanee()`; il timer di 15 s resta solo per accorgersi dei documenti nuovi. Il flag `inCorso` garantisce che in tutto non partano mai più di N letture.

**`.env.example`**: aggiunto `LETTURE_SIMULTANEE=3` (non toccato `.env`).

**Frontend**
- `componenti/Piccoli.tsx`: prop `gira` su `Stato` — una rotellina al posto del pallino.
- `app/stile/stile.css`: classe `.rotella` + `@keyframes rotella`, ferma con `prefers-reduced-motion` (nome nuovo, verificato che non esisteva).
- `VistaDocumenti.tsx`: il badge «In lettura» usa `gira`; aggiornato il testo della finestra «i» (non più «un documento ogni 15 secondi»).
- `componenti/page.tsx` (catalogo) e `lib/guida.ts`: caso «In lettura» con la rotella e testo aggiornato.

**Prove nel browser (`strumenti/prove/app_documenti.py`)**: controllo che il badge «In lettura» ha la rotella, e aggiornato il controllo sul testo della finestra «i».

**Documentazione**: `specifica-crm-provvigioni.md` §6.5 punto 2 (fino a N insieme, con riga *Perché*), nuova riga **D-245** in §19, versione in testa **9.25**; poi `python strumenti/genera-pagine-doc.py` (rigenerati `specifica.html`/`preventivo.html`).

## Prove ed esito

- **Jest** (database `decobrands_test_m1`, `DATABASE_URL_TEST`): suite lettura + coda + documenti → **170 passati, 0 KO** (1 saltato). Nuove prove: 5 documenti con N=3 → al massimo 3 in `in_lettura` insieme, tutti letti una volta; errore del servizio → il giro si ferma (al massimo 3 tentativi, non 5); `lettureSimultanee` ai limiti.
- **`tsc --noEmit`** backend e frontend: **puliti**.
- **Browser** (Playwright, `giro.sh decobrands_test_e2e_m1d app_documenti`): **180 OK, 0 KO**. Frontend di prova sulla 8071 fermato alla fine.

## Review

Controllo leggero rileggendo il diff (codice non sensibile: lettura documenti e stile, niente accessi/soldi/SQL). Verificati: nessun doppione nel prelievo (`SKIP LOCKED`), errore del servizio non consuma i tentativi e ferma il giro, `aria-hidden` sulla rotella, `prefers-reduced-motion` rispettato, classe CSS nuova e non esistente. Correttezza e complessità minime: `giroLettura` è l'unica funzione nuova, nessuna astrazione in più.

## Dubbi / note

- Il testo «fino a tre alla volta» (finestra «i» e guida) è fisso su **tre**, il predefinito; se in un impianto si alza `LETTURE_SIMULTANEE` il testo non segue il valore. È una semplificazione voluta: è un messaggio d'uso, non un resoconto della configurazione.
- `prepara.sh` (robocopy) non ha aggiornato la copia del frontend in `strumenti/collaudo/e2e/fe` durante questo giro: ho copiato a mano i cinque file cambiati e riavviato la 8071. Il problema era il frontend già acceso sulla 8071 prima del giro; da tenere presente nei prossimi collaudi.
- Non ho toccato `.env`, `decobrands_db`, le porte 8001/8002 né i file non ammessi. Niente commit.
