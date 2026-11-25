/*
  Warnings:

  - You are about to drop the column `cognome` on the `agenti` table. All the data in the column will be lost.
  - You are about to drop the column `creato_il` on the `agenti` table. All the data in the column will be lost.
  - You are about to drop the column `email` on the `agenti` table. All the data in the column will be lost.
  - You are about to drop the column `nome` on the `agenti` table. All the data in the column will be lost.
  - You are about to drop the column `telefono` on the `agenti` table. All the data in the column will be lost.
  - You are about to drop the column `agente_id` on the `ordini_fornitore_testata` table. All the data in the column will be lost.
  - You are about to drop the `subagenti` table. If the table is not empty, all the data it contains will be lost.
  - Made the column `soggetto_id` on table `agenti` required. This step will fail if there are existing NULL values in that column.

*/

-- D-225/D-228: si reimporta da Integra. `agenti` e `subagenti` si fondono; le tabelle toccate si
-- svuotano prima del cambio di struttura (CASCADE per le figlie). Su un database già popolato le
-- righe tornano dall'import di Integra (§5), non dai dati vecchi.
TRUNCATE TABLE "sconti", "provvigioni_eccezioni", "interscambio", "agenti", "subagenti" CASCADE;

-- DropForeignKey
ALTER TABLE "interscambio" DROP CONSTRAINT "interscambio_subagente_id_fkey";

-- DropForeignKey
ALTER TABLE "ordini_fornitore_testata" DROP CONSTRAINT "ordini_fornitore_testata_agente_id_fkey";

-- DropForeignKey
ALTER TABLE "provvigioni_eccezioni" DROP CONSTRAINT "provvigioni_eccezioni_subagente_id_fkey";

-- DropForeignKey
ALTER TABLE "subagenti" DROP CONSTRAINT "subagenti_agente_id_fkey";

-- DropForeignKey
ALTER TABLE "subagenti" DROP CONSTRAINT "subagenti_soggetto_id_fkey";

-- DropIndex
DROP INDEX "ordini_fornitore_testata_agente_id_idx";

-- AlterTable
ALTER TABLE "agenti" DROP COLUMN "cognome",
DROP COLUMN "creato_il",
DROP COLUMN "email",
DROP COLUMN "nome",
DROP COLUMN "telefono",
ADD COLUMN     "agente_padre_id" BIGINT,
ADD COLUMN     "modificato_il" TIMESTAMPTZ(6),
ADD COLUMN     "sincronizzato_il" TIMESTAMPTZ(6),
ALTER COLUMN "soggetto_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "ordini_fornitore_testata" DROP COLUMN "agente_id";

-- DropTable
DROP TABLE "subagenti";

-- CreateIndex
CREATE INDEX "agenti_agente_padre_id_idx" ON "agenti"("agente_padre_id");

-- AddForeignKey
ALTER TABLE "provvigioni_eccezioni" ADD CONSTRAINT "provvigioni_eccezioni_subagente_id_fkey" FOREIGN KEY ("subagente_id") REFERENCES "agenti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agenti" ADD CONSTRAINT "agenti_agente_padre_id_fkey" FOREIGN KEY ("agente_padre_id") REFERENCES "agenti"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interscambio" ADD CONSTRAINT "interscambio_subagente_id_fkey" FOREIGN KEY ("subagente_id") REFERENCES "agenti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
