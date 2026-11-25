# Resoconto — pacchetto `p5-doc-linee` — documentare le linee (D-224…D-228)

Modello: DeepSeek Flash. Solo documentazione. Skill caricata: `caveman`.

**Riepilogo (≤ 6 righe):** spec 9.12 con la linea documentata in §4.2, §5.6, §7.1–§7.8, §7.22,
§8.1, §16.4, §16.4.1 e §19 D-226; guida allineata nei due file (selettore, solleciti, bollettino,
sedi, P.IVA, `030`); regola d'interfaccia 6b e piano 2.16 con P5a + P5d (6 h **da approvare**).
`python3 strumenti/genera-pagine-doc.py` eseguito, `tsc --noEmit` frontend **0 errori**,
`node --check` sulla guida JS ok.

## 1. File e sezioni toccati

| File | Sezioni |
|---|---|
| `specifica-crm-provvigioni.md` | versione **9.12**; §4.2 (nota linea sulle 6 tabelle); §5.6 (attese e solleciti per linea); §7.1, §7.2, §7.4, §7.5, §7.6 (linea, P.IVA «IT …», tre schede con **Sedi**, «sede di …»), §7.7 (matrice con selettore, dettaglio in sola lettura), §7.8, §7.22; §8.1 (`?linea=` e ricontrollo); §16.4 (componente **SelettoreLinea**); §16.4.1 (la linea non è un filtro); §19 D-226 (dove: §4.2, §7.1…§7.8, §7.22, §8.1, §16.4) |
| `app/frontend/lib/guida.ts` | Oggi (selettore e solleciti per linea), Bollettini (linea della matrice e del dettaglio), Clienti (Sedi con «sede di …»), Soggetti («sede di …» con id, P.IVA «IT …») |
| `prototipo-alternativo/assets/guida.js` | stessi testi dei quattro punti sopra |
| `strumenti/regole-interfaccia.md` | regola **6b**: selettore linea in testata, un componente, ricordato, sola lettura dove fissata |
| `piano-lavoro-crm.md` | versione **2.16**; §10.3 righe **P5a** (4 h) e **P5d** (2 h), P4 consegnato, 6 h **da approvare** |
| `prototipo-crm/specifica.html` | rigenerato da `strumenti/genera-pagine-doc.py` |

`prototipo-alternativo/LEGGIMI.md` non citava la linea né le pagine toccate: lasciato com'è.

## 2. Comportamento previsto del pacchetto parallelo (documentato come tale)

- **Solleciti per linea**: `GET /api/solleciti/*` con `?linea=`, i pulsanti di Oggi mandano la linea scelta.
- **Bollettino di dettaglio**: `linea` dalla riga, mostrata in testata in sola lettura, senza selettore.
- **Sede con id**: «sede di …» apre la scheda esatta del padrone, non `?q=<nome>`.

## 3. Versioni e ore

- Spec: **9.12** (25/11/2026). Piano: **2.16** (25/11/2026).
- Ore aggiunte al piano: P5a 4 h + P5d 2 h = **6 h, da approvare** (fuori preventivo).

## 4. Controlli

- `python3 strumenti/genera-pagine-doc.py`: ok (`specifica.html` rigenerato).
- `npx --prefix app/frontend tsc --noEmit -p app/frontend`: **0 errori**.
- `node --check prototipo-alternativo/assets/guida.js`: ok.
- Nessun file di `app/**` toccato tranne `app/frontend/lib/guida.ts`; nessun file di `strumenti/prove/**`.

## 5. Punti aperti

- P3 §8 e P4 §6 restano: solleciti per linea, linea del bollettino e id del padrone sono **previsti**
  dal pacchetto parallelo; se il codice cambia contratto, la spec va riallineata.
- «Sede di …» senza id resta il comportamento del prototipo (non aggiornato): l'app userà l'id.
