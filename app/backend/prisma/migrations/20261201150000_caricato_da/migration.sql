-- D-248 §19: chi ha caricato il documento, separato da `utente_id` (che oggi è «chi ha caricato o
-- controllato», D-33, e viene sovrascritto al controllo). NULL per i documenti arrivati per email.
ALTER TABLE "documenti_in_arrivo" ADD COLUMN "caricato_da_id" BIGINT;

-- Riempie i documenti già presenti dall'evento di caricamento nel registro: l'ultimo upload è chi ha
-- caricato il file attuale. Le email (origine='email') restano NULL e si mostrano «Email».
UPDATE "documenti_in_arrivo" d
SET "caricato_da_id" = u."utente_id"
FROM (
    SELECT DISTINCT ON (r."entita_id") r."entita_id", r."utente_id"
    FROM "registro" r
    WHERE r."codice" = 'documento.upload' AND r."esito" = 'successo' AND r."utente_id" IS NOT NULL
    ORDER BY r."entita_id", r."ts" DESC, r."id" DESC
) u
WHERE d."id" = u."entita_id" AND d."origine" = 'caricamento';

CREATE INDEX "documenti_in_arrivo_caricato_da_id_idx" ON "documenti_in_arrivo"("caricato_da_id");

ALTER TABLE "documenti_in_arrivo" ADD CONSTRAINT "documenti_in_arrivo_caricato_da_id_fkey"
  FOREIGN KEY ("caricato_da_id") REFERENCES "utenti"("id") ON DELETE SET NULL ON UPDATE CASCADE;
