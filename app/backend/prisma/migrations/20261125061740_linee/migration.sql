-- D-226 §19: colonna `linea` (Rappresentanza | Distribuzione) sulle 6 tabelle dei fatti, nessuna
-- tabella nuova. Unicità ed EXCLUDE dei periodi includono `linea`, così bollettini, liquidazioni,
-- percentuali e agenzie restano separati per linea (specifica-anagrafica-integra.md §1.1).

-- DropIndex
DROP INDEX "bollettini_testata_fornitore_id_mese_anno_key";

-- DropIndex
DROP INDEX "liquidazioni_anno_trimestre_key";

-- DropIndex
DROP INDEX "provvigioni_scaglioni_fornitore_id_sconto_min_valido_dal_key";

-- AlterTable
ALTER TABLE "bollettini_testata" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- AlterTable
ALTER TABLE "interscambio" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- AlterTable
ALTER TABLE "liquidazioni" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- AlterTable
ALTER TABLE "ordini_fornitore_testata" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- AlterTable
ALTER TABLE "provvigioni_eccezioni" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- AlterTable
ALTER TABLE "provvigioni_scaglioni" ADD COLUMN "linea" VARCHAR(20) NOT NULL DEFAULT 'rappresentanza';

-- Valori ammessi (Prisma non li esprime: non toglierli)
ALTER TABLE "provvigioni_scaglioni" ADD CONSTRAINT "provvigioni_scaglioni_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));
ALTER TABLE "provvigioni_eccezioni" ADD CONSTRAINT "provvigioni_eccezioni_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));
ALTER TABLE "interscambio" ADD CONSTRAINT "interscambio_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));
ALTER TABLE "ordini_fornitore_testata" ADD CONSTRAINT "ordini_fornitore_testata_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));
ALTER TABLE "bollettini_testata" ADD CONSTRAINT "bollettini_testata_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));
ALTER TABLE "liquidazioni" ADD CONSTRAINT "liquidazioni_linea_check" CHECK ("linea" IN ('rappresentanza', 'distribuzione'));

-- CreateIndex
CREATE UNIQUE INDEX "bollettini_testata_fornitore_id_linea_mese_anno_key" ON "bollettini_testata"("fornitore_id", "linea", "mese", "anno");

-- CreateIndex
CREATE UNIQUE INDEX "liquidazioni_linea_anno_trimestre_key" ON "liquidazioni"("linea", "anno", "trimestre");

-- CreateIndex
CREATE UNIQUE INDEX "provvigioni_scaglioni_fornitore_id_linea_sconto_min_valido__key" ON "provvigioni_scaglioni"("fornitore_id", "linea", "sconto_min", "valido_dal");

-- EXCLUDE dei periodi: ora valgono per linea (§1.1)
ALTER TABLE "interscambio" DROP CONSTRAINT "interscambio_cliente_periodo_excl";
ALTER TABLE "interscambio" ADD CONSTRAINT "interscambio_cliente_periodo_excl" EXCLUDE USING gist
  ("cliente_id" WITH =, "fornitore_id" WITH =, "linea" WITH =, daterange("valido_dal", "valido_al") WITH &&);

ALTER TABLE "interscambio" DROP CONSTRAINT "interscambio_codice_periodo_excl";
ALTER TABLE "interscambio" ADD CONSTRAINT "interscambio_codice_periodo_excl" EXCLUDE USING gist
  ("fornitore_id" WITH =, "codice_cliente_fornitore" WITH =, "linea" WITH =, daterange("valido_dal", "valido_al") WITH &&);

ALTER TABLE "provvigioni_eccezioni" DROP CONSTRAINT "provvigioni_eccezioni_periodo_excl";
ALTER TABLE "provvigioni_eccezioni" ADD CONSTRAINT "provvigioni_eccezioni_periodo_excl" EXCLUDE USING gist
  ("fornitore_id" WITH =, "subagente_id" WITH =, "sconto_min" WITH =, "linea" WITH =, daterange("valido_dal", "valido_al") WITH &&);
