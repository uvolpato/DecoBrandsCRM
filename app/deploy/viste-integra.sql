-- Viste di Integra in produzione (01/12/2026): importa le foreign table che mancano e ricrea le sei viste.
-- Si può rilanciare: le tabelle già presenti non si toccano, le viste si rifanno (DROP + CREATE).
-- SOLA LETTURA verso Integra (D-100). Va lanciato come postgres (le viste e il server FDW sono suoi),
--   Lo lancia importa-integra.cmd (psql come postgres); oppure pgAdmin, Query Tool come postgres sul database del CRM.

BEGIN;

-- 1. foreign table mancanti (stessa lista di integra-fdw.sql)
DO $$
DECLARE mancanti text; server text; remoto text;
BEGIN
  -- server FDW e schema remoto: quelli delle foreign table che ci sono già (il nome cambia da server a server)
  SELECT s.srvname,
         COALESCE((SELECT split_part(o, '=', 2) FROM unnest(ft.ftoptions) o WHERE o LIKE 'schema_name=%'), 'public')
    INTO server, remoto
  FROM pg_foreign_table ft
  JOIN pg_class c ON c.oid = ft.ftrelid AND c.relnamespace = 'integra'::regnamespace
  JOIN pg_foreign_server s ON s.oid = ft.ftserver
  LIMIT 1;
  IF server IS NULL THEN
    SELECT srvname INTO server FROM pg_foreign_server ORDER BY oid LIMIT 1;
    remoto := 'public';
  END IF;
  IF server IS NULL THEN
    RAISE EXCEPTION 'nessun server FDW verso Integra: lancia prima strumenti/integra-fdw.sql';
  END IF;
  SELECT string_agg(t, ', ') INTO mancanti
  FROM unnest(ARRAY['clienti','cliazi','agenti','destinazioni','prodotti','classivoci','entleg','listest','listini',
                    'movtest','movrig','maginv','maginvt','wmagart','tabpag','tabpor','tabspe','vettori']) AS t
  WHERE NOT EXISTS (SELECT 1 FROM information_schema.foreign_tables
                    WHERE foreign_table_schema = 'integra' AND foreign_table_name = t);
  IF mancanti IS NULL THEN
    RAISE NOTICE 'foreign table: ci sono tutte';
  ELSE
    EXECUTE format('IMPORT FOREIGN SCHEMA %I LIMIT TO (%s) FROM SERVER %I INTO integra', remoto, mancanti, server);
    RAISE NOTICE 'foreign table importate da % (%): %', server, remoto, mancanti;
  END IF;
END $$;

-- 2. le sei viste e i permessi all utente dell app (copia di strumenti/crm-viste-integra.sql del 01/12/2026)
-- ============================================================================
-- VISTE INTEGRA per il CRM Decobrands (D-32, D-100, §4.5)
-- Schema public, nomi con prefisso integra_ (D-101).
-- SOLA LETTURA (D-100): queste viste leggono le foreign table integra.* e non
-- scrivono mai sul server di Integra. Eseguire come superuser (postgres), DOPO
-- `integra-fdw.sql` (le foreign table integra.* devono già esistere).
--
-- Sorgenti: integra.clienti (master anagrafica) JOIN integra.cliazi (ruolo C/F);
--           integra.agenti JOIN integra.clienti (ruolo agente, D-109).
--  - id_integra  = clienti.cli_cdcli      (id anagrafica, stabile e unico per ruolo in azi 001)
--  - codice      = cliazi.cla_codstr      (codice cliente / fornitore mostrato, es. "03208")
--  - codice_master = clienti.cli_cdclistr (codice del master, es. "00002": è la CHIAVE dei
--    soggetti, non l'id numerico; lo usa anche la vista clienti del B2B Luis)
--  - paese       = CASE su cli_stacod     (086=Italia, 094=Germania; manca la tabella nomi nazione)
--  - attivo      = master e ruolo non obsoleti
--  - modificato_il = massimo fra data+ora+minuti di modifica di master e ruolo
--    (Integra tiene data/ora/minuti in colonne separate, §4.5)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Clienti (cla_tipo = 'C')
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_clienti;

CREATE VIEW public.integra_v_clienti AS
SELECT c.cli_cdcli                                        AS id_integra,
       az.cla_codstr                                      AS codice,
       c.cli_cdclistr                                     AS codice_master,
       c.cli_rgsoc                                        AS ragione_sociale,
       c.cli_piva                                         AS piva,
       NULLIF(trim(c.cli_cfisc), '')                      AS codice_fiscale,
       c.cli_indir                                        AS indirizzo,
       c.cli_cap                                          AS cap,
       c.cli_citta                                        AS citta,
       c.cli_prov                                         AS provincia,
        CASE c.cli_stacod
          WHEN '086' THEN 'IT'
          WHEN '094' THEN 'DE'
          WHEN '050' THEN 'NL'
          ELSE NULL                                        -- shortcut: manca la tabella nomi nazione (§4.5)
        END                                                AS paese,
        NULLIF(trim(c.cli_email), '')                      AS email,
        NULLIF(trim(c.cli_pecdest), '')                    AS pec,
        NULLIF(az.cla_agecod, '--')                        AS codice_agente,
        (c.cli_obsoleto = 0 AND az.cla_obsoleto = 0)       AS attivo,
        GREATEST(
          COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtvar)  + c.cli_oravar  * 3600 + c.cli_minvar  * 60), to_timestamp(0)),
          COALESCE(to_timestamp(EXTRACT(epoch FROM az.cla_dtvar) + az.cla_oravar * 3600 + az.cla_minvar * 60), to_timestamp(0)),
          COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtins)  + c.cli_orains  * 3600 + c.cli_minins  * 60), to_timestamp(0))
        )                                                  AS modificato_il
FROM integra.clienti c
JOIN integra.cliazi az
  ON az.cla_clicdcli = c.cli_cdcli
 AND az.cla_tipo     = 'C'
 AND az.azi_cdazi    = '001'
WHERE c.cli_cdcli > 0;

-- ----------------------------------------------------------------------------
-- Fornitori (cla_tipo = 'F')
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_fornitori;

CREATE VIEW public.integra_v_fornitori AS
SELECT c.cli_cdcli                                        AS id_integra,
       az.cla_codstr                                      AS codice,
       c.cli_cdclistr                                     AS codice_master,
       c.cli_rgsoc                                        AS ragione_sociale,
       c.cli_piva                                         AS piva,
       NULLIF(trim(c.cli_cfisc), '')                      AS codice_fiscale,
       c.cli_indir                                        AS indirizzo,
       c.cli_cap                                          AS cap,
       c.cli_citta                                        AS citta,
       c.cli_prov                                         AS provincia,
        CASE c.cli_stacod
          WHEN '086' THEN 'IT'
          WHEN '094' THEN 'DE'
          WHEN '050' THEN 'NL'
          ELSE NULL
        END                                                AS paese,
        NULLIF(trim(c.cli_email), '')                      AS email,
        NULLIF(trim(c.cli_pecdest), '')                    AS pec,
        (c.cli_obsoleto = 0 AND az.cla_obsoleto = 0)       AS attivo,
       GREATEST(
         COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtvar)  + c.cli_oravar  * 3600 + c.cli_minvar  * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM az.cla_dtvar) + az.cla_oravar * 3600 + az.cla_minvar * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtins)  + c.cli_orains  * 3600 + c.cli_minins  * 60), to_timestamp(0))
       )                                                  AS modificato_il
FROM integra.clienti c
JOIN integra.cliazi az
  ON az.cla_clicdcli = c.cli_cdcli
 AND az.cla_tipo     = 'F'
 AND az.azi_cdazi    = '001'
WHERE c.cli_cdcli > 0;

-- ----------------------------------------------------------------------------
-- Agenti / subagenti (tabella `agenti`, NON cliazi)
-- Per Decobrands l'agente principale è Decobrands stessa: le righe dell'azienda
-- 001 sono i SUBAGENTI del CRM (D-109). L'agente non ha righe in `cliazi`:
-- l'identità sta nel master `clienti` (age_clicdcli).
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_agenti;

CREATE VIEW public.integra_v_agenti AS
SELECT c.cli_cdcli                                        AS id_integra,
       a.age_cod                                          AS codice,
       c.cli_cdclistr                                     AS codice_master,
       c.cli_rgsoc                                        AS ragione_sociale,
       NULLIF(trim(c.cli_cognome), '')                    AS cognome,
       NULLIF(trim(c.cli_nome), '')                       AS nome,
       NULLIF(trim(c.cli_piva), '')                       AS piva,
       NULLIF(trim(c.cli_cfisc), '')                      AS codice_fiscale,
         CASE c.cli_stacod
           WHEN '086' THEN 'IT'
           WHEN '094' THEN 'DE'
           WHEN '050' THEN 'NL'
           ELSE NULL
         END                                                AS paese,
       NULLIF(trim(c.cli_email), '')                      AS email,
       NULLIF(a.age_agecod, '--')                         AS codice_agente_padre,
       (c.cli_obsoleto = 0 AND a.age_obsoleto = 0)        AS attivo,
       GREATEST(
         COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtvar)  + c.cli_oravar  * 3600 + c.cli_minvar  * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM a.age_dtvar)  + a.age_oravar  * 3600 + a.age_minvar  * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM c.cli_dtins)  + c.cli_orains  * 3600 + c.cli_minins  * 60), to_timestamp(0))
       )                                                  AS modificato_il
FROM integra.agenti a
JOIN integra.clienti c
  ON c.cli_cdcli = a.age_clicdcli
WHERE a.azi_cdazi = '001'
  AND a.age_cod <> '--'
  AND c.cli_cdcli > 0;

-- ----------------------------------------------------------------------------
-- Destinazioni (le sedi, D-228 §19): una riga per destinazione dell'azienda 001.
-- La sede è un master `clienti` a sé (dst_clicdcli), collegato al padrone dal
-- codice del cliente principale (dst_clacod = cliazi.cla_cod di tipo C). I campi
-- indirizzo non stanno su `destinazioni` (non ci sono): si leggono dal master
-- della destinazione. Il padrone si risolve con LEFT JOIN (2 destinazioni non
-- hanno padrone risolto → padrone_codice_master NULL).
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_destinazioni;

CREATE VIEW public.integra_v_destinazioni AS
SELECT cld.cli_cdcli                                        AS id_integra,
       cld.cli_cdclistr                                     AS codice_master,
       clp.cli_cdclistr                                     AS padrone_codice_master,
       d.dst_dsfcod                                         AS tipo,
       cld.cli_rgsoc                                        AS ragione_sociale,
       cld.cli_piva                                         AS piva,
       NULLIF(trim(cld.cli_cfisc), '')                      AS codice_fiscale,
       cld.cli_indir                                        AS indirizzo,
       cld.cli_cap                                          AS cap,
       cld.cli_citta                                        AS citta,
       cld.cli_prov                                         AS provincia,
        CASE cld.cli_stacod
          WHEN '086' THEN 'IT'
          WHEN '094' THEN 'DE'
          WHEN '050' THEN 'NL'
          ELSE NULL
        END                                                 AS paese,
       NULLIF(trim(cld.cli_email), '')                      AS email,
       (cld.cli_obsoleto = 0 AND d.dst_obsoleto = 0)        AS attivo,
       GREATEST(
         COALESCE(to_timestamp(EXTRACT(epoch FROM d.dst_dtvar)   + d.dst_oravar   * 3600 + d.dst_minvar   * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM cld.cli_dtvar) + cld.cli_oravar * 3600 + cld.cli_minvar * 60), to_timestamp(0)),
         COALESCE(to_timestamp(EXTRACT(epoch FROM d.dst_dtins)   + d.dst_orains   * 3600 + d.dst_minins   * 60), to_timestamp(0))
       )                                                    AS modificato_il
FROM integra.destinazioni d
JOIN integra.clienti cld
  ON cld.cli_cdcli = d.dst_clicdcli
LEFT JOIN integra.cliazi a
  ON a.azi_cdazi = d.azi_cdazi
 AND a.cla_tipo  = 'C'
 AND a.cla_cod   = d.dst_clacod
LEFT JOIN integra.clienti clp
  ON clp.cli_cdcli = a.cla_clicdcli
WHERE d.azi_cdazi = '001'
  AND cld.cli_cdcli > 0;

-- ----------------------------------------------------------------------------
-- Articoli (Distribuzione, PD1, D-219): dal catalogo `prodotti` di Integra, in sola lettura.
--   codice            = prodotti.pro_cod      (codice anagrafica, la chiave)
--   codice2           = prodotti.pro_cod2     (EAN / codice esterno; null se vuoto)
--   descrizione       = prodotti.pro_descr    (verificato: è pro_descr, NON prodescr)
--   um                = prodotti.pro_umicod   (unità di misura; char(8) → trim)
--   famiglia          = classivoci(cld_cod='GRF') via pro_cldcod03/pro_clvcod03 (GRF = gruppo famiglia)
--   fornitore_abituale= cliazi(cla_tipo='F').cla_codstr via pro_clatipofa='F' → pro_clacodfa
--   attivo            = pro_obsoleto = 0 AND pro_stato = 'ine' (in esercizio)
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_articoli;

CREATE VIEW public.integra_v_articoli AS
SELECT p.pro_cod                                    AS codice,
       NULLIF(trim(p.pro_cod2), '')                 AS codice2,
       NULLIF(trim(p.pro_descr), '')                AS descrizione,
       NULLIF(trim(p.pro_umicod), '')               AS um,
       NULLIF(trim(fam.clv_descr), '')              AS famiglia,            -- da verificare con Ugo: GRF o GRM/GRU
       NULLIF(trim(f.cla_codstr), '')               AS fornitore_abituale,  -- da verificare con Ugo: pro_clatipofa='F'
       (p.pro_obsoleto = 0 AND p.pro_stato = 'ine') AS attivo               -- da verificare con Ugo: stato 'ine'
FROM integra.prodotti p
LEFT JOIN integra.classivoci fam
  ON fam.azi_cdazi = p.azi_cdazi
 AND fam.cld_cod   = p.pro_cldcod03
 AND fam.clv_cod   = p.pro_clvcod03
LEFT JOIN integra.cliazi f
  ON f.azi_cdazi = p.azi_cdazi
 AND f.cla_tipo  = 'F'
 AND f.cla_cod   = p.pro_clacodfa
 AND p.pro_clatipofa = 'F'
WHERE p.azi_cdazi = '001'
  AND p.pro_cod <> '--';  -- riga segnaposto di Integra (codice vuoto)

-- ----------------------------------------------------------------------------
-- Giacenze (Distribuzione, PD1, D-219, D-233): dalla GIACENZA VIVA di Integra, in sola lettura.
--   articolo   = prodotti.pro_cod (via wmagart.wmar_proid)
--   magazzino  = wmagart.wmar_magcod (codice magazzino; null = giacenza senza magazzino)
--   quantita   = wmagart.wmar_esistenza (esistenza viva)
--   disponibile= wmar_esistenza − wmar_cimpe (impegnato); Integra non lo precalcola
--   data       = wmar_dtins (+ ora/minuti): quando è stata elaborata la situazione
--   Filtro giacenza viva: wmar_tipodata = 'S' (situazione) e wmar_data = '9999-12-31'
--   (sentinella «senza data fine» = situazione corrente). Le righe si aggregano per
--   articolo+magazzino (somma su variante/lotto/conto/ubicazione).
--   DA VERIFICARE con Ugo: maginv/maginvt sono l'INVENTARIO (snapshot di conteggio), qui
--   si legge `wmagart`, la tabella «valorizzata» da cui la Gestione Ordini esporta l'XLSX
--   (wmat_esistenza/wmat_disponibile). Scelte da confermare: wmar_cimpe = impegnato,
--   wmar_data='9999-12-31' = corrente, e le righe con wmar_magcod NULL (441 articoli).
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_giacenze;

CREATE VIEW public.integra_v_giacenze AS
SELECT p.pro_cod                                      AS articolo,
       NULLIF(trim(w.wmar_magcod), '')                AS magazzino,
       sum(w.wmar_esistenza)                          AS quantita,
       sum(w.wmar_esistenza) - sum(w.wmar_cimpe)      AS disponibile,
       max(to_timestamp(EXTRACT(epoch FROM w.wmar_dtins) + w.wmar_orains * 3600 + w.wmar_minins * 60)) AS data
FROM integra.wmagart w
JOIN integra.prodotti p
  ON p.pro_id = w.wmar_proid
 AND p.azi_cdazi = w.wmar_azicdazi
WHERE w.wmar_azicdazi = '001'
  AND w.wmar_tipodata = 'S'
  AND w.wmar_data = '9999-12-31'
GROUP BY p.pro_cod, w.wmar_magcod;

-- ----------------------------------------------------------------------------
-- Permessi: l'app legge SOLO le viste, in sola lettura (D-100).
--   crm_lettura  = utente del ponte in esercizio (§4.5), se esiste
--   decobrands   = utente dell'app (DATABASE_URL); in esercizio è questo
-- I ruoli assenti si saltano: sul server di produzione `crm_lettura` non c'è.
-- ----------------------------------------------------------------------------
DO $$
DECLARE r text;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('crm_lettura', 'decobrands') LOOP
    EXECUTE format('GRANT SELECT ON public.integra_v_clienti, public.integra_v_fornitori, public.integra_v_agenti, public.integra_v_destinazioni, public.integra_v_articoli, public.integra_v_giacenze TO %I', r);
  END LOOP;
END $$;

COMMIT;

-- 3. controllo
SELECT (SELECT count(*) FROM integra_v_clienti) AS clienti, (SELECT count(*) FROM integra_v_fornitori) AS fornitori,
       (SELECT count(*) FROM integra_v_agenti) AS agenti, (SELECT count(*) FROM integra_v_destinazioni) AS sedi,
       (SELECT count(*) FROM integra_v_articoli) AS articoli, (SELECT count(*) FROM integra_v_giacenze) AS giacenze;
