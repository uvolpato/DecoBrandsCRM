-- DDL ponte finto per F1-A4/F1-A7 (tabelle come viste)
-- Schema public con integra_v_clienti, integra_v_fornitori e integra_v_agenti (colonne come proposte §4.5, D-101)
-- Eseguibile da prisma/ponte-prova.ts (solo sul database decobrands_ponte_prova)

DROP TABLE IF EXISTS public.integra_v_fornitori;
DROP TABLE IF EXISTS public.integra_v_clienti;
DROP TABLE IF EXISTS public.integra_v_agenti;
DROP TABLE IF EXISTS public.integra_v_destinazioni;
DROP TABLE IF EXISTS public.integra_v_articoli;
DROP TABLE IF EXISTS public.integra_v_giacenze;

CREATE TABLE public.integra_v_clienti (
  id_integra integer NOT NULL,
  codice varchar(20),
  codice_master varchar(20),
  ragione_sociale varchar(170),
  piva varchar(20),
  codice_fiscale varchar(20),
  indirizzo varchar(130),
  cap varchar(10),
  citta varchar(100),
  provincia varchar(5),
  paese varchar(100),
  email varchar(100),
  pec varchar(100),
  codice_agente varchar(6),
  attivo boolean DEFAULT true,
  modificato_il timestamptz
);

CREATE TABLE public.integra_v_fornitori (
  id_integra integer NOT NULL,
  codice varchar(20),
  codice_master varchar(20),
  ragione_sociale varchar(170),
  piva varchar(20),
  codice_fiscale varchar(20),
  indirizzo varchar(130),
  cap varchar(10),
  citta varchar(100),
  provincia varchar(5),
  paese varchar(100),
  email varchar(100),
  pec varchar(100),
  attivo boolean DEFAULT true,
  modificato_il timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS integra_v_clienti_id_integra_key ON public.integra_v_clienti (id_integra);
CREATE UNIQUE INDEX IF NOT EXISTS integra_v_fornitori_id_integra_key ON public.integra_v_fornitori (id_integra);

-- Agenti (D-225): i subagenti del CRM. `codice_agente_padre` è `--`→NULL nella vista vera.
CREATE TABLE public.integra_v_agenti (
  id_integra integer NOT NULL,
  codice varchar(20),
  codice_master varchar(20),
  ragione_sociale varchar(170),
  cognome varchar(100),
  nome varchar(100),
  piva varchar(20),
  codice_fiscale varchar(20),
  paese varchar(100),
  email varchar(100),
  codice_agente_padre varchar(20),
  attivo boolean DEFAULT true,
  modificato_il timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS integra_v_agenti_id_integra_key ON public.integra_v_agenti (id_integra);

-- Destinazioni (le sedi, D-228): una riga per destinazione. Il padrone si risolve per codice_master.
CREATE TABLE public.integra_v_destinazioni (
  id_integra integer NOT NULL,
  codice_master varchar(20),
  padrone_codice_master varchar(20),
  tipo varchar(20),
  ragione_sociale varchar(170),
  piva varchar(20),
  codice_fiscale varchar(20),
  indirizzo varchar(130),
  cap varchar(10),
  citta varchar(100),
  provincia varchar(5),
  paese varchar(100),
  email varchar(100),
  attivo boolean DEFAULT true,
  modificato_il timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS integra_v_destinazioni_id_integra_key ON public.integra_v_destinazioni (id_integra);

-- Articoli (PD1, D-219): stesse colonne della vista vera integra_v_articoli (famiglia/fornitore/attivo
-- come «da verificare», qui popolati a piacere per far lavorare PD2). Nessun dato vero.
CREATE TABLE public.integra_v_articoli (
  codice varchar(20) NOT NULL,
  codice2 varchar(30),
  descrizione varchar(170),
  um varchar(10),
  famiglia varchar(100),
  fornitore_abituale varchar(20),
  attivo boolean DEFAULT true
);

CREATE UNIQUE INDEX IF NOT EXISTS integra_v_articoli_codice_key ON public.integra_v_articoli (codice);

-- Giacenze (PD1, D-219): stesse colonne della vista vera integra_v_giacenze. Nessun dato vero.
CREATE TABLE public.integra_v_giacenze (
  articolo varchar(20) NOT NULL,
  magazzino varchar(20),
  quantita numeric,
  disponibile numeric,
  data timestamptz
);

CREATE INDEX IF NOT EXISTS integra_v_giacenze_articolo_key ON public.integra_v_giacenze (articolo);
