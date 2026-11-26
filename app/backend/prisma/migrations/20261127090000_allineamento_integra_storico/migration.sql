-- D-230 §19: allineamento con Integra e storico. Migrazione additiva, niente modifiche ai dati.
-- `modifiche` guadagna la chiave di Integra e l'autore («Integra» per la sincronizzazione, l'utente
-- per il CRM); `soggetti` guadagna la data in cui il soggetto è sparito da Integra (mai cancellato).

ALTER TABLE "modifiche" ADD COLUMN "chiave" VARCHAR(120);
ALTER TABLE "modifiche" ADD COLUMN "autore" VARCHAR(40);
ALTER TABLE "soggetti" ADD COLUMN "fuori_integra_il" TIMESTAMPTZ(6);
