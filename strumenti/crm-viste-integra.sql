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
-- Giacenze (Distribuzione, PD1, D-219, D-233): da `maginv`/`maginvt` di Integra, in sola lettura.
--   articolo  = prodotti.pro_cod (via maginv.mai_proid)
--   magazzino = maginvt.mah_cod  (via maginv.mai_mahid)
--   quantita  = maginv.mai_esistenza (esistenza, NON il disponibile netto)
--   data      = maginv.mai_dtvar (null sulle righe base → fallback mai_dtins)
--   DA VERIFICARE con Ugo: maginv/maginvt sono il magazzino INVENTARIO (snapshot di
--   conteggio: 2 «magazzini», mai_stato N/C/R, esistenza 0 per la maggior parte). Il
--   «disponibile» che la Gestione Ordini legge dall'XLSX «Esportazione valorizzata
--   magazzino» (wmat_disponibile/wmat_esistenza) sta in un'altra tabella non importata.
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.integra_v_giacenze;

CREATE VIEW public.integra_v_giacenze AS
SELECT pr.pro_cod                                                        AS articolo,
       NULLIF(trim(mt.mah_cod), '')                                      AS magazzino,
       mi.mai_esistenza                                                  AS quantita,
       COALESCE(
         to_timestamp(EXTRACT(epoch FROM mi.mai_dtvar) + mi.mai_oravar * 3600 + mi.mai_minvar * 60),
         to_timestamp(EXTRACT(epoch FROM mi.mai_dtins) + mi.mai_orains * 3600 + mi.mai_minins * 60)
       )                                                                 AS data
FROM integra.maginv mi
JOIN integra.prodotti pr
  ON pr.pro_id = mi.mai_proid
 AND pr.azi_cdazi = mi.azi_cdazi
JOIN integra.maginvt mt
  ON mt.mah_id = mi.mai_mahid
 AND mt.azi_cdazi = mi.azi_cdazi
WHERE mi.azi_cdazi = '001'
  AND mi.mai_obsoleto = 0;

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
