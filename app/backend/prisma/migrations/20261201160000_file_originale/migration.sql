-- D-250 §19: per gli Excel caricati (convertiti in PDF al caricamento) si conserva l'originale
-- accanto al PDF, scaricabile dalla pagina del documento. NULL per i PDF e le foto.
ALTER TABLE "documenti_in_arrivo" ADD COLUMN "file_originale" VARCHAR(255);
