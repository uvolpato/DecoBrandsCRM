-- D-247 §19: note sul documento e sulla pratica. Due aggiunte additive:
-- 1) documenti_in_arrivo.note: nota libera del documento, salvata con la correzione
--    (finestra «Correggi i dati letti») e mostrata nella pagina del documento;
-- 2) note_pratica: elenco storico di note sulla pratica, con autore e data dal server (V12).
--    Niente modifica né cancellazione: registro storico.

ALTER TABLE "documenti_in_arrivo" ADD COLUMN "note" TEXT;

CREATE TABLE "note_pratica" (
    "id"         BIGSERIAL NOT NULL,
    "pratica_id" BIGINT NOT NULL,
    "testo"      TEXT NOT NULL,
    "utente_id"  BIGINT NOT NULL,
    "creato_il"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "note_pratica_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "note_pratica_testo_check" CHECK (char_length(btrim("testo")) BETWEEN 1 AND 4000)
);

CREATE INDEX "note_pratica_pratica_id_creato_il_idx" ON "note_pratica"("pratica_id", "creato_il" DESC);

ALTER TABLE "note_pratica" ADD CONSTRAINT "note_pratica_pratica_id_fkey" FOREIGN KEY ("pratica_id") REFERENCES "ordini_fornitore_testata"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_pratica" ADD CONSTRAINT "note_pratica_utente_id_fkey" FOREIGN KEY ("utente_id") REFERENCES "utenti"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
