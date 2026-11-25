-- Anagrafica come Integra (D-224 §19, specifica-anagrafica-integra.md §4):
--   soggetti = master (id_integra + codice_master, P.IVA divisa in piva_paese + piva_numero);
--   clienti/fornitori = solo ruolo; si cancellano clienti_versioni e fornitori_versioni;
--   sedi = collegamento padrone → soggetto sede (niente indirizzo proprio);
--   fotografia leggera del cliente e del fornitore sulla pratica (ordini_fornitore_testata).

-- ---------------------------------------------------------------------------
-- svuota l'anagrafica e le pratiche: D-228 (§5 punto 2)
-- Prima di cambiare le tabelle: i dati vecchi non si migrano, si reimporta solo da Integra.
-- Si tengono utenti, utenti_aree, accessi_link, sessioni, impostazioni, registro,
-- servizi_esecuzioni, modifiche, gruppi, settori.
-- ---------------------------------------------------------------------------
TRUNCATE TABLE
  bollettini_attese, bollettini_righe, bollettini_testata,
  provvigioni_correzioni, ordini_fornitore_documenti, ordini_fornitore_righe, ordini_fornitore_testata,
  documenti_in_arrivo, documenti_campi,
  sconti, interscambio, interscambio_storico,
  provvigioni_eccezioni, provvigioni_scaglioni,
  liquidazioni,
  sedi, recapiti, persone_contatti, persone, fatturazione,
  clienti, fornitori, agenti, subagenti, codici_esterni, alias_letti, soggetti,
  clienti_versioni, fornitori_versioni
  CASCADE;

-- ---------------------------------------------------------------------------
-- Vincoli non espressi da Prisma che ora non valgono più (o bloccano i DROP COLUMN)
-- ---------------------------------------------------------------------------
-- il CHECK lega cliente_id a cliente_versione_id (colonna che sparisce)
ALTER TABLE "bollettini_righe" DROP CONSTRAINT "bollettini_righe_cliente_check";
-- idem per fornitore_id / fornitore_versione_id
ALTER TABLE "documenti_in_arrivo" DROP CONSTRAINT "documenti_in_arrivo_fornitore_check";
-- il tipo della sede ora viene da Integra (SP | DL | SA) e dal CRM (legale | …): niente CHECK chiuso
ALTER TABLE "sedi" DROP CONSTRAINT "sedi_tipo_check";

-- DropForeignKey
ALTER TABLE "bollettini_righe" DROP CONSTRAINT "bollettini_righe_cliente_versione_fkey";

-- DropForeignKey
ALTER TABLE "bollettini_testata" DROP CONSTRAINT "bollettini_testata_fornitore_versione_fkey";

-- DropForeignKey
ALTER TABLE "clienti" DROP CONSTRAINT "clienti_versione_corrente_fkey";

-- DropForeignKey
ALTER TABLE "clienti_versioni" DROP CONSTRAINT "clienti_versioni_cliente_id_fkey";

-- DropForeignKey
ALTER TABLE "clienti_versioni" DROP CONSTRAINT "clienti_versioni_creato_da_fkey";

-- DropForeignKey
ALTER TABLE "documenti_in_arrivo" DROP CONSTRAINT "documenti_in_arrivo_fornitore_versione_fkey";

-- DropForeignKey
ALTER TABLE "fornitori" DROP CONSTRAINT "fornitori_versione_corrente_fkey";

-- DropForeignKey
ALTER TABLE "fornitori_versioni" DROP CONSTRAINT "fornitori_versioni_creato_da_fkey";

-- DropForeignKey
ALTER TABLE "fornitori_versioni" DROP CONSTRAINT "fornitori_versioni_fornitore_id_fkey";

-- DropForeignKey
ALTER TABLE "ordini_fornitore_testata" DROP CONSTRAINT "ordini_fornitore_testata_cliente_versione_fkey";

-- DropForeignKey
ALTER TABLE "ordini_fornitore_testata" DROP CONSTRAINT "ordini_fornitore_testata_fornitore_versione_fkey";

-- DropIndex
DROP INDEX "sedi_citta_provincia_idx";

-- DropIndex
DROP INDEX "soggetti_piva_norm_idx";

-- AlterTable
ALTER TABLE "bollettini_righe" DROP COLUMN "cliente_versione_id";

-- AlterTable
ALTER TABLE "bollettini_testata" DROP COLUMN "fornitore_versione_id";

-- AlterTable
ALTER TABLE "clienti" DROP COLUMN "versione_corrente_id",
ADD COLUMN     "codice" VARCHAR(50),
ADD COLUMN     "codice_agente" VARCHAR(50),
ALTER COLUMN "soggetto_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "documenti_in_arrivo" DROP COLUMN "fornitore_versione_id";

-- AlterTable
ALTER TABLE "fornitori" DROP COLUMN "versione_corrente_id",
ADD COLUMN     "codice" VARCHAR(50),
ALTER COLUMN "soggetto_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "ordini_fornitore_testata" DROP COLUMN "cliente_versione_id",
DROP COLUMN "fornitore_versione_id",
ADD COLUMN     "cliente_indirizzo" VARCHAR(255),
ADD COLUMN     "cliente_piva_numero" VARCHAR(30),
ADD COLUMN     "cliente_piva_paese" CHAR(2),
ADD COLUMN     "cliente_ragione_sociale" VARCHAR(255) NOT NULL,
ADD COLUMN     "fornitore_indirizzo" VARCHAR(255),
ADD COLUMN     "fornitore_piva_numero" VARCHAR(30),
ADD COLUMN     "fornitore_piva_paese" CHAR(2),
ADD COLUMN     "fornitore_ragione_sociale" VARCHAR(255) NOT NULL;

-- AlterTable
ALTER TABLE "sedi" DROP COLUMN "cap",
DROP COLUMN "citta",
DROP COLUMN "indirizzo",
DROP COLUMN "insegna",
DROP COLUMN "paese",
DROP COLUMN "predefinita",
DROP COLUMN "provincia",
ADD COLUMN     "abituale" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sede_soggetto_id" BIGINT NOT NULL,
ADD COLUMN     "spedizione" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "soggetti" DROP COLUMN "modificato_in_origine_il",
DROP COLUMN "piva",
DROP COLUMN "piva_norm",
ADD COLUMN     "cap" VARCHAR(10),
ADD COLUMN     "citta" VARCHAR(100),
ADD COLUMN     "codice_master" VARCHAR(20),
ADD COLUMN     "cognome" VARCHAR(100),
ADD COLUMN     "email" VARCHAR(200),
ADD COLUMN     "id_integra" INTEGER,
ADD COLUMN     "indirizzo" VARCHAR(255),
ADD COLUMN     "indirizzo2" VARCHAR(255),
ADD COLUMN     "nome" VARCHAR(100),
ADD COLUMN     "pec" VARCHAR(200),
ADD COLUMN     "piva_numero" VARCHAR(30),
ADD COLUMN     "piva_paese" CHAR(2),
ADD COLUMN     "provincia" VARCHAR(5),
ADD COLUMN     "ragione_sociale" VARCHAR(255) NOT NULL DEFAULT '',
ADD COLUMN     "ragione_sociale2" VARCHAR(255);

-- DropTable
DROP TABLE "clienti_versioni";

-- DropTable
DROP TABLE "fornitori_versioni";

-- CreateIndex
CREATE INDEX "sedi_sede_soggetto_id_idx" ON "sedi"("sede_soggetto_id");

-- CreateIndex
CREATE UNIQUE INDEX "soggetti_id_integra_key" ON "soggetti"("id_integra");

-- CreateIndex
CREATE UNIQUE INDEX "soggetti_codice_master_key" ON "soggetti"("codice_master");

-- CreateIndex
-- D-224 §19: la P.IVA non è unica sul master (le sedi la condividono col cliente principale, e
-- Decobrands SRL / Decobrands SRL 2 hanno la stessa P.IVA): solo un indice normale, mai UNIQUE.
CREATE INDEX "soggetti_piva_numero_idx" ON "soggetti"("piva_numero");

-- AddForeignKey
ALTER TABLE "ordini_fornitore_testata" ADD CONSTRAINT "ordini_fornitore_testata_fornitore_id_fkey" FOREIGN KEY ("fornitore_id") REFERENCES "fornitori"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordini_fornitore_testata" ADD CONSTRAINT "ordini_fornitore_testata_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clienti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bollettini_testata" ADD CONSTRAINT "bollettini_testata_fornitore_id_fkey" FOREIGN KEY ("fornitore_id") REFERENCES "fornitori"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bollettini_righe" ADD CONSTRAINT "bollettini_righe_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clienti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documenti_in_arrivo" ADD CONSTRAINT "documenti_in_arrivo_fornitore_id_fkey" FOREIGN KEY ("fornitore_id") REFERENCES "fornitori"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sedi" ADD CONSTRAINT "sedi_sede_soggetto_id_fkey" FOREIGN KEY ("sede_soggetto_id") REFERENCES "soggetti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
