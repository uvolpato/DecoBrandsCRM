-- D-243 §19: tabella `mandanti` (una riga per mandante, `cliente_id` UNIQUE → `clienti`, con le
-- impostazioni del mandante oggi su `fornitori`). Migrazione **diretta** (niente colonne doppie): in
-- `decobrands_db` non ci sono fatti (solo anagrafica), quindi le FK della Rappresentanza passano da
-- `fornitore_id` a `mandante_id`. La migrazione **fallisce** se trova fatti con `fornitore_id`
-- valorizzato (non perdere dati). Da `fornitori` restano `abilitato_distribuzione` (D-236) e il ruolo;
-- `codici_fornitore` → `codici_mandante` (D-227/D-234).

-- 1. Guardia: nessun fatto da spostare. Se ci sono righe, la migrazione si ferma (dati da migrare a passi).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ordini_fornitore_testata" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: ordini_fornitore_testata ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "documenti_in_arrivo" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: documenti_in_arrivo ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "bollettini_testata" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: bollettini_testata ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "provvigioni_scaglioni" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: provvigioni_scaglioni ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "provvigioni_eccezioni" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: provvigioni_eccezioni ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "interscambio" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: interscambio ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
  IF EXISTS (SELECT 1 FROM "codici_fornitore" WHERE "fornitore_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'D-243: codici_fornitore ha fatti con fornitore_id, migrazione non applicabile';
  END IF;
END $$;

-- 2. Tabella `mandanti`.
CREATE TABLE "mandanti" (
    "id"                       BIGSERIAL NOT NULL,
    "cliente_id"               BIGINT NOT NULL,
    "giorni_attesa_conferma"   INTEGER NOT NULL DEFAULT 30,
    "giorno_bollettino"        SMALLINT NOT NULL DEFAULT 10,
    "tipo_provvigione"         VARCHAR(20) NOT NULL DEFAULT 'fatturato',
    "giorni_incasso"           SMALLINT NOT NULL DEFAULT 60,
    "spese_base_provvigione"   BOOLEAN NOT NULL DEFAULT false,
    "raggruppamento"           VARCHAR(10) NOT NULL DEFAULT 'documento',
    "scaglioni_esatti"         BOOLEAN NOT NULL DEFAULT false,
    "primo_documento_conferma" BOOLEAN NOT NULL DEFAULT false,
    "note"                     TEXT,
    "attivo"                   BOOLEAN NOT NULL DEFAULT true,
    "creato_il"                TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modificato_il"            TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mandanti_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mandanti_cliente_id_key" ON "mandanti"("cliente_id");

ALTER TABLE "mandanti" ADD CONSTRAINT "mandanti_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clienti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mandanti" ADD CONSTRAINT "mandanti_giorno_bollettino_check" CHECK ("giorno_bollettino" BETWEEN 1 AND 28);
ALTER TABLE "mandanti" ADD CONSTRAINT "mandanti_tipo_provvigione_check" CHECK ("tipo_provvigione" IN ('maturato', 'fatturato'));
ALTER TABLE "mandanti" ADD CONSTRAINT "mandanti_raggruppamento_check" CHECK ("raggruppamento" IN ('documento', 'riga'));

-- 3. Dato da portare: il fornitore abilitato oggi (Gasper, P.IVA 121967733) → una riga in `mandanti`
--    sul cliente con la stessa P.IVA (codice 03266), con le sue impostazioni. Per P.IVA (`soggetti`),
--    mai per nome; 0 o più clienti → nessun inserimento, solo un RAISE NOTICE.
DO $$
DECLARE
  f record;
  n_cli int;
  c_id bigint;
BEGIN
  SELECT f0.* INTO f
    FROM "fornitori" f0
    JOIN "soggetti" s ON s.id = f0.soggetto_id
    WHERE s.piva_numero = '121967733' AND f0.abilitato_rappresentanza
    ORDER BY f0.id
    LIMIT 1;
  IF NOT FOUND THEN
    RAISE NOTICE 'D-243: nessun fornitore abilitato con P.IVA 121967733, nessun mandante inserito';
  ELSE
    SELECT count(*) INTO n_cli FROM "clienti" c JOIN "soggetti" s ON s.id = c.soggetto_id WHERE s.piva_numero = '121967733';
    IF n_cli <> 1 THEN
      RAISE NOTICE 'D-243: P.IVA 121967733 → % clienti, nessun mandante inserito', n_cli;
    ELSE
      SELECT c.id INTO c_id FROM "clienti" c JOIN "soggetti" s ON s.id = c.soggetto_id WHERE s.piva_numero = '121967733';
      INSERT INTO "mandanti" ("cliente_id", "giorni_attesa_conferma", "giorno_bollettino", "tipo_provvigione", "giorni_incasso", "spese_base_provvigione", "raggruppamento", "scaglioni_esatti", "primo_documento_conferma", "note", "attivo")
      VALUES (c_id, f.giorni_attesa_conferma, f.giorno_bollettino, f.tipo_provvigione, f.giorni_incasso, f.spese_base_provvigione, f.raggruppamento, f.scaglioni_esatti, f.primo_documento_conferma, f.note, f.attivo);
    END IF;
  END IF;
END $$;

-- 4. FK della Rappresentanza: `fornitore_id` → `mandante_id`. Le colonne che fanno parte di un
--    EXCLUDE (interscambio, provvigioni_eccezioni) seguono la rinomina per numero di attributo: i
--    vincoli restano validi senza essere ricreati.

-- provvigioni_scaglioni
ALTER TABLE "provvigioni_scaglioni" DROP CONSTRAINT "provvigioni_scaglioni_fornitore_id_fkey";
ALTER TABLE "provvigioni_scaglioni" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "provvigioni_scaglioni_fornitore_id_linea_sconto_min_valido__key" RENAME TO "provvigioni_scaglioni_mandante_id_linea_sconto_min_valido__key";
ALTER TABLE "provvigioni_scaglioni" ADD CONSTRAINT "provvigioni_scaglioni_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- provvigioni_eccezioni
ALTER TABLE "provvigioni_eccezioni" DROP CONSTRAINT "provvigioni_eccezioni_fornitore_id_fkey";
ALTER TABLE "provvigioni_eccezioni" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER TABLE "provvigioni_eccezioni" ADD CONSTRAINT "provvigioni_eccezioni_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- interscambio
ALTER TABLE "interscambio" DROP CONSTRAINT "interscambio_fornitore_id_fkey";
ALTER TABLE "interscambio" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "interscambio_fornitore_id_codice_cliente_fornitore_idx" RENAME TO "interscambio_mandante_id_codice_cliente_fornitore_idx";
ALTER TABLE "interscambio" ADD CONSTRAINT "interscambio_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ordini_fornitore_testata
ALTER TABLE "ordini_fornitore_testata" DROP CONSTRAINT "ordini_fornitore_testata_fornitore_id_fkey";
ALTER TABLE "ordini_fornitore_testata" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "ordini_fornitore_testata_fornitore_id_stato_idx" RENAME TO "ordini_fornitore_testata_mandante_id_stato_idx";
ALTER INDEX "ordini_fornitore_testata_fornitore_numero_fornitore_key" RENAME TO "ordini_fornitore_testata_mandante_numero_fornitore_key";
ALTER TABLE "ordini_fornitore_testata" ADD CONSTRAINT "ordini_fornitore_testata_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- bollettini_testata
ALTER TABLE "bollettini_testata" DROP CONSTRAINT "bollettini_testata_fornitore_id_fkey";
ALTER TABLE "bollettini_testata" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "bollettini_testata_fornitore_id_linea_mese_anno_key" RENAME TO "bollettini_testata_mandante_id_linea_mese_anno_key";
ALTER TABLE "bollettini_testata" ADD CONSTRAINT "bollettini_testata_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- documenti_in_arrivo
ALTER TABLE "documenti_in_arrivo" DROP CONSTRAINT "documenti_in_arrivo_fornitore_id_fkey";
ALTER TABLE "documenti_in_arrivo" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "documenti_in_arrivo_fornitore_id_idx" RENAME TO "documenti_in_arrivo_mandante_id_idx";
ALTER TABLE "documenti_in_arrivo" ADD CONSTRAINT "documenti_in_arrivo_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- codici_fornitore → codici_mandante
ALTER TABLE "codici_fornitore" DROP CONSTRAINT "codici_fornitore_fornitore_id_fkey";
ALTER TABLE "codici_fornitore" RENAME TO "codici_mandante";
ALTER TABLE "codici_mandante" RENAME COLUMN "fornitore_id" TO "mandante_id";
ALTER INDEX "codici_fornitore_pkey" RENAME TO "codici_mandante_pkey";
ALTER INDEX "codici_fornitore_fornitore_id_soggetto_id_key" RENAME TO "codici_mandante_mandante_id_soggetto_id_key";
ALTER INDEX "codici_fornitore_soggetto_id_idx" RENAME TO "codici_mandante_soggetto_id_idx";
ALTER TABLE "codici_mandante" RENAME CONSTRAINT "codici_fornitore_soggetto_id_fkey" TO "codici_mandante_soggetto_id_fkey";
ALTER TABLE "codici_mandante" ADD CONSTRAINT "codici_mandante_mandante_id_fkey" FOREIGN KEY ("mandante_id") REFERENCES "mandanti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Fotografia leggera della pratica: il "fornitore" fotografato è il mandante (D-224, D-243).
ALTER TABLE "ordini_fornitore_testata" RENAME COLUMN "fornitore_ragione_sociale" TO "mandante_ragione_sociale";
ALTER TABLE "ordini_fornitore_testata" RENAME COLUMN "fornitore_piva_paese" TO "mandante_piva_paese";
ALTER TABLE "ordini_fornitore_testata" RENAME COLUMN "fornitore_piva_numero" TO "mandante_piva_numero";
ALTER TABLE "ordini_fornitore_testata" RENAME COLUMN "fornitore_indirizzo" TO "mandante_indirizzo";

-- 6. Da `fornitori` si tolgono `abilitato_rappresentanza` e le impostazioni del mandante (ora su
--    `mandanti`); restano il ruolo e `abilitato_distribuzione` (D-236, per la Distribuzione).
ALTER TABLE "fornitori" DROP CONSTRAINT "fornitori_giorno_bollettino_check";
ALTER TABLE "fornitori" DROP CONSTRAINT "fornitori_tipo_provvigione_check";
ALTER TABLE "fornitori" DROP CONSTRAINT "fornitori_raggruppamento_check";
ALTER TABLE "fornitori" DROP COLUMN "giorni_attesa_conferma";
ALTER TABLE "fornitori" DROP COLUMN "giorno_bollettino";
ALTER TABLE "fornitori" DROP COLUMN "tipo_provvigione";
ALTER TABLE "fornitori" DROP COLUMN "giorni_incasso";
ALTER TABLE "fornitori" DROP COLUMN "spese_base_provvigione";
ALTER TABLE "fornitori" DROP COLUMN "raggruppamento";
ALTER TABLE "fornitori" DROP COLUMN "scaglioni_esatti";
ALTER TABLE "fornitori" DROP COLUMN "primo_documento_conferma";
ALTER TABLE "fornitori" DROP COLUMN "note";
ALTER TABLE "fornitori" DROP COLUMN "abilitato_rappresentanza";

-- 7. Vocabolario imparato (D-164): il tipo «fornitore» ora è «mandante» (D-243 §19).
ALTER TABLE "alias_letti" DROP CONSTRAINT "alias_letti_tipo_check";
ALTER TABLE "alias_letti" ADD CONSTRAINT "alias_letti_tipo_check" CHECK ("tipo" IN ('mandante', 'cliente'));
