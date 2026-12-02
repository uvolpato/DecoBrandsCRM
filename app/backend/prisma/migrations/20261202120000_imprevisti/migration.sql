-- D-254 §19: registro imprevisti (abilitabile): i motivi delle correzioni a mano, raccolti per
-- qualche mese e poi usati per scegliere i casi da affidare a un agente (§18). Append-only:
-- si legge, si esporta e si pulisce, non si modifica. `registro_id` punta all'evento innescante;
-- SET NULL se la pulizia del registro passa prima. Solo riferimenti: nessun dato ricopiato.
CREATE TABLE "imprevisti" (
    "id" BIGSERIAL NOT NULL,
    "registro_id" BIGINT,
    "utente_id" BIGINT NOT NULL,
    "entita" VARCHAR(50) NOT NULL,
    "entita_id" BIGINT,
    "categoria" VARCHAR(40),
    "nota" VARCHAR(500),
    "saltato" BOOLEAN NOT NULL DEFAULT false,
    "sequenza_id" BIGINT,
    "ts" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_ts" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imprevisti_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "imprevisti_registro_id_key" ON "imprevisti"("registro_id");
CREATE INDEX "imprevisti_utente_id_entita_entita_id_ts_idx" ON "imprevisti"("utente_id", "entita", "entita_id", "ts");
CREATE INDEX "imprevisti_categoria_ts_idx" ON "imprevisti"("categoria", "ts");
CREATE INDEX "imprevisti_ts_idx" ON "imprevisti"("ts");

-- AddForeignKey
ALTER TABLE "imprevisti" ADD CONSTRAINT "imprevisti_registro_id_fkey" FOREIGN KEY ("registro_id") REFERENCES "registro"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "imprevisti" ADD CONSTRAINT "imprevisti_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
