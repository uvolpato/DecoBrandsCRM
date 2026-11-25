# Resoconto — pacchetto `doc1-risposte-ugo-26-11`

Modello: DeepSeek Flash. Solo documentazione, nessun codice. Skill: `caveman`.

## File toccati

| File | Cosa |
|---|---|
| `specifica-crm-provvigioni.md` | v9.17: D-236 confermato (blocca solo le pratiche nuove; abilita Matteo da Fornitori) in §19 e nei *Perché* di §7.4 e §7.9; *Perché* del tipo di provvigione sulle due linee (D-226) in §4.2; rimando alle domande Matteo/Integra in §17.2 |
| `piano-lavoro-crm.md` | v2.20: S1 e f1-fornitori-abilitati **approvate 26/11/2026** (§10.3, nota aggiornata); PD1 **fatto il 26/11/2026** e stato dei pacchetti in §10.4 |
| `preventivo-crm-provvigioni.md` | V31 approvata, nuova **V49** (18 h), totali §5.3 e §6 rifatti; nota «esclusa la sostituzione della Gestione Ordini» corretta per D-231 |
| `piano-distribuzione.md` | v1.2: §5 punti 9–14, domande per Matteo/Integra (giacenze e articoli) |
| `prototipo-crm/specifica.html`, `preventivo.html` | rigenerati con `python strumenti/genera-pagine-doc.py` |
| `graphify-out/` | aggiornato con `graphify update .` |

## Ore stimate per D-208…D-218

Nessuna attività del piano aveva ore per queste decisioni (D-216/D-217 sono invece in F7-A30 3 h +
F7-A31 4 h = **V31 7 h**, non ricontate). Stime nuove, a coppie di decisioni dello stesso lavoro:

| Decisione | Cosa | Ore |
|---|---|---|
| D-208 | superutente senza livelli (`permessiDi`, Utenti, profilo, guida, prova) | 2 |
| D-209 | posta in uscita dal `.env` (`postaConfig`, `AMBIENTE`, `.env.example`, prove) | 2 |
| D-210 | pagina di attesa + `handle` Caddy + copia nel deploy | 3 |
| D-211 + D-214 | email HTML multipart con logo in linea + anteprima | 4 |
| D-212 | mini-server sulla porta del frontend (senza Caddy) | 2 |
| D-213 | ordine del deploy e uscite dedicate | 1 |
| D-215 | cartello nella cartella del progetto, senza mini-server, protezioni | 2 |
| D-218 | Guida nel layout, cambio argomento senza rimontare | 2 |
| **Totale** | | **18** |

18 h × € 55,00 = **€ 990,00** → variazione **V49**, approvata il 26/11/2026. **S1 + F1** (6 + 6 h) sono la **V50** (12 h, € 660,00), pure approvata il 26/11/2026.

## Nuovi totali del preventivo

| Voce | Prima | Ora |
|---|---|---|
| V26…V48 → V26…V50 | 231 h / € 12.705 | **261 h / € 14.355** |
| di cui approvate | 6 h / € 330 (V40, V41) | **43 h / € 2.365** (V31, V40, V41, V49, V50) |
| di cui da approvare | 225 h / € 12.375 | **218 h / € 11.990** |
| Totale variazioni §5 | 368 h / € 20.240 | **398 h / € 21.890** |
| Totale con tutte le variazioni | 473 h / € 26.415 | **503 h / € 28.065** |
| Margine sulle variazioni (25 %) | fino a 92 h / € 5.060 | **fino a 99 h / € 5.445** |

Restano fuori dai totali solo **V18** (collaudo onde 0–2, ore da definire).

## Riepilogo

- S1 e F1 (F1b compreso) approvate 26/11/2026; D-208…D-218 stimate (18 h) e approvate in **V49**, V31 pure approvata.
- D-236 confermato: un fornitore disabilitato blocca solo le pratiche nuove; i fornitori li abilita Matteo da Fornitori.
- Aggiunto il *Perché* del tipo di provvigione sulle due linee (D-226) e sei domande per Matteo/Integra (giacenze, articoli).
- Nota sulla Gestione Ordini corretta per D-231; PD1 segnato fatto nel piano; pagine doc rigenerate.
