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
--   codice      = prodotti.pro_cod      (codice anagrafica, la chiave)
--   codice2     = prodotti.pro_cod2     (EAN / codice esterno; null se vuoto)
--   descrizione = prodotti.prodescr     (DA VERIFICARE: prodescr o pro_descr)
--   um          = prodotti.pro_umicod   (unità di misura)
--   famiglia, fornitore_abituale, attivo = DA VERIFICARE su Integra (v. sotto)
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_articoli;

CREATE VIEW public.integra_v_articoli AS
SELECT p.pro_cod                                     AS codice,
       NULLIF(trim(p.pro_cod2), '')                  AS codice2,
       NULLIF(trim(p.prodescr), '')                  AS descrizione,
       NULLIF(trim(p.pro_umicod), '')                AS um,
       NULL::varchar(100)                            AS famiglia,           -- DA VERIFICARE: tabella classivoci
       NULL::varchar(20)                             AS fornitore_abituale, -- DA VERIFICARE: campo su prodotti?
       NULL::boolean                                 AS attivo              -- DA VERIFICARE: probabile pro_obsoleto = 0
FROM integra.prodotti p;

-- ----------------------------------------------------------------------------
-- Giacenze (Distribuzione, PD1, D-219): dal magazzino `maginv`/`maginvt` di Integra, in sola lettura.
--   NESSUNA colonna è verificata: le sorgenti vanno confermate su Integra (v. sotto).
--   Riferimento per la verifica: la Gestione Ordini legge le giacenze dall'XLSX
--   «Esportazione valorizzata magazzino» (colonne `procod`, `wmat_disponibile`/`wmat_esistenza`);
--   qui NON si inventano i nomi delle colonne delle foreign table maginv/maginvt.
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_giacenze;

CREATE VIEW public.integra_v_giacenze AS
SELECT NULL::varchar(20)                             AS articolo,   -- DA VERIFICARE: codice articolo
       NULL::varchar(20)                             AS magazzino,  -- DA VERIFICARE: deposito
       NULL::numeric                                 AS quantita,   -- DA VERIFICARE: disponibile
       NULL::timestamptz                             AS data        -- DA VERIFICARE: data aggiornamento
FROM integra.maginv
WHERE false;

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
