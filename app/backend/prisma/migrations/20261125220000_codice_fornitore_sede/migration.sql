-- D-234 §19: codice del fornitore per soggetto (la sede è un soggetto). Una riga per coppia
-- fornitore × soggetto; senza riga la sede eredita il codice del cliente padrone (D-227).

-- CreateTable
CREATE TABLE "codici_fornitore" (
    "id" BIGSERIAL NOT NULL,
    "fornitore_id" BIGINT NOT NULL,
    "soggetto_id" BIGINT NOT NULL,
    "codice" VARCHAR(50) NOT NULL,
    "creato_da" BIGINT,
    "creato_il" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codici_fornitore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "codici_fornitore_fornitore_id_soggetto_id_key" ON "codici_fornitore"("fornitore_id", "soggetto_id");

-- CreateIndex
CREATE INDEX "codici_fornitore_soggetto_id_idx" ON "codici_fornitore"("soggetto_id");

-- AddForeignKey
ALTER TABLE "codici_fornitore" ADD CONSTRAINT "codici_fornitore_fornitore_id_fkey" FOREIGN KEY ("fornitore_id") REFERENCES "fornitori"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codici_fornitore" ADD CONSTRAINT "codici_fornitore_soggetto_id_fkey" FOREIGN KEY ("soggetto_id") REFERENCES "soggetti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
