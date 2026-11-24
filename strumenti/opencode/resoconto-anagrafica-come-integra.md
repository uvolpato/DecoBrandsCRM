# Resoconto — pacchetto `anagrafica-come-integra`

Solo lettura e documentazione. Nessuna modifica a `app/`, nessuna migrazione, nessuna scrittura su
database. Modello: DeepSeek V4 pro. Skill caricate: `postgresql-code-review`, `system-design`,
`ponytail-review`, `caveman`.

## Query lanciate (solo `SELECT`, via `node -e` + `pg`, workdir `app/backend`)

Connessione costruita dentro il comando senza mai leggere né stampare `.env`:
`DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" node -e "…"`.

1. `SELECT count(*) …, count(*) FILTER (WHERE trim(cli_piva) ~ '^[A-Z]{2}') … FROM integra.clienti WHERE cli_cdcli > 0`
2. `SELECT cli_piva, cli_stacod, … FROM integra.clienti WHERE … trim(cli_piva) NOT ~ '^[0-9]+$' LIMIT 20`
3. `SELECT cli_stacod, count(*) FROM integra.clienti WHERE cli_cdcli > 0 GROUP BY cli_stacod`
4. `SELECT azi_cdazi, cla_tipo, count(*) FROM integra.cliazi GROUP BY azi_cdazi, cla_tipo`
5. `SELECT table_name, count(*) FROM information_schema.columns WHERE table_schema='integra' GROUP BY …`
6. `SELECT table_schema, table_name, table_type FROM information_schema.tables WHERE table_schema='integra'`
7. `SELECT foreign_table_name FROM information_schema.foreign_tables WHERE foreign_table_schema='integra'`
8. `SELECT column_name, data_type FROM information_schema.columns WHERE table_name='destinazioni'`
9. `SELECT count(*), count(DISTINCT dst_clicdcli), count(DISTINCT dst_dsfcod) FROM integra.destinazioni`
10. `SELECT * FROM integra.destinazioni LIMIT 5`
11. `SELECT nspname, relname, relkind FROM pg_class … WHERE nspname='integra' AND relkind='f'` (17 foreign table, `agenti` inclusa)
12. `SELECT count(*) FROM public.integra_v_agenti` → 21
13. `SELECT count(*) FROM integra.agenti` → **`permesso negato per la tabella esterna agenti`** (nessun grant diretto; si legge dalla vista)
14. `SELECT a.attname, format_type(…) FROM pg_attribute a WHERE a.attrelid='integra.agenti'::regclass` (colonne di `agenti`)
15. `SELECT codice, codice_master, ragione_sociale, codice_agente_padre, attivo FROM public.integra_v_agenti ORDER BY codice`
16. `SELECT cla_excod, cla_excodstr, cla_clacodf, count(*) FROM integra.cliazi WHERE azi='001' AND tipo='C' GROUP BY …`
17. `SELECT … FROM integra.destinazioni d LEFT JOIN integra.clienti c … LEFT JOIN integra.cliazi az … LIMIT 20`
18. `SELECT dst_dsfcod, count(*) … GROUP BY dst_dsfcod`
19. `SELECT dst_clacod, count(*) … GROUP BY dst_clacod HAVING count(*)>1 ORDER BY 2 DESC`
20. `SELECT count(*) FILTER (WHERE trim(dst_liberoc1)<>'') … FROM integra.destinazioni`
21. `SELECT column_name FROM information_schema.columns WHERE table_name='movtest' AND column_name ILIKE '%cli%' OR '%cod%'`
22. `SELECT count(*), count(DISTINCT codice_cliente_fornitore) FROM interscambio WHERE …`
23. `SELECT count(*) FILTER (WHERE cla_agecod <> '--') … FROM integra.cliazi WHERE tipo='C'` (e `'F'`)
24. `SELECT count(DISTINCT d.dst_clicdcli), count(DISTINCT …) FILTER (WHERE az.cla_clicdcli IS NOT NULL) FROM integra.destinazioni d LEFT JOIN …`

## Cosa ho trovato

- **Foreign table: 17** (non 16): `agenti` esiste ma senza grant diretto all'utente dell'app;
  `SELECT` diretto dà «permesso negato», si legge solo da `public.integra_v_agenti` (21 righe).
- **`clienti`**: 1894 master; 1056 con P.IVA; **0 con prefisso dentro il campo**; 1052 solo cifre;
  4 «altre» (3 `*B01` Olanda + 1 `,`); 936 con CF; paesi 086=982, `--`=884, 094=21, 050=3, 029=3, 071=1.
- **`cliazi`** (azi 001): C=701, F=116, A=791; agente su 677/701 clienti, **0/116 fornitori**;
  `cla_excodstr` vuoto e `cla_clacodf`=0 → niente «codice esterno» del fornitore in anagrafica.
- **`destinazioni`**: 257 righe, 253 master distinti, **solo 2 sono anche clienti** (251 «pure
  sede»); nessun campo indirizzo; campi liberi vuoti; `dst_dsfcod` SP/DL/SA. La sede è un `clienti`
  master a sé collegato al padrone da `dst_clacod` → `dst_clicdcli`.
- **`agenti`**: 21 in azi 001 (codici 001–021+030, obsoleti 004/016/020); padre `--` per tutti;
  presenti `age_clatipo`/`age_clacod` e `age_provvfissa/incr(/cz)`.
- **Codice del fornitore per sede (K-11036)**: **non esiste in anagrafica**; solo a livello
  documento (`movtest.mvt_cdicodns/vs`, `mvt_coddest`). Il CRM lo tiene in
  `interscambio.codice_cliente_fornitore` (1590 righe, 1566 codici) — dato CRM-only, da conservare.

## File scritti

- `specifica-anagrafica-integra.md` (nuovo): struttura Integra verificata, nuovo modello,
  sezione «Linee: Rappresentanza e Distribuzione», piano di svuotamento/import, pacchetti, domande.
- `strumenti/opencode/resoconto-anagrafica-come-integra.md` (questo file).

## Da documentare (dopo l'approvazione di Ugo)

- Decisione 4 cambia **D-07** (subagenti non più gestiti a mano, sono gli `agenti` di Integra) e la
  nota finale di **D-219**.
- Decisione 2 cambia **D-107** (i 251 master «pure sede» delle `destinazioni` entrano in `soggetti`).
- **D-223** («primo documento = conferma» per fornitore) e le **linee** Rappresentanza/Distribuzione
  da registrare; il registro §19 lo scrive un pacchetto successivo (P6).

## Domande aperte (in `specifica-anagrafica-integra.md` §6)

1 versioni/fotografia; 2 chiave; 3 sedi senza ruolo e codice fornitore; 4 grant `agenti`;
5 `age_clatipo`; 6 P.IVA tedesche; 7 gerarchia; 8 `030` DIREZIONALE; 9 linea e D-223;
10 `interscambio` in Distribuzione.
