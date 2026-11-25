Vista `integra_v_agenti` e ponte di prova: `paese` c'era già (commit bb67de1) con lo stesso CASE — nessuna modifica.
`pivaDivisa` (`soggetti.ts:57`), unico punto usato da sync e import: senza paese e 11 cifre → `piva_paese='IT'`; altrimenti vuoto.
Prove nuove: agente `DE` dalla vista, agente 11 cifre → IT, agente 9 cifre → vuoto (`integra.spec.ts`); `datiFornitore` 11 → IT, 9 → vuoto (`anagrafica-integra.spec.ts`).
`tsc --noEmit` 0 errori; jest `integra` + `anagrafica-integra` + `soggetti` + `importa-integra`: 0 KO.
Skill caricate: `code-review` (nessun rilievo), `caveman`.
