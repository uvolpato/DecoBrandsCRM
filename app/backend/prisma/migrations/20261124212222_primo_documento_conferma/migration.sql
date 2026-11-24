-- AlterTable
ALTER TABLE "fornitori" ADD COLUMN     "primo_documento_conferma" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ordini_fornitore_documenti" ADD COLUMN     "primo_documento_conferma" BOOLEAN;
