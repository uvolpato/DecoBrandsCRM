-- D-236 §19: flag di abilitazione del fornitore alla linea. È un dato nostro (non di Integra:
-- la sincronizzazione D-230 non lo tocca). Due colonne booleane sul ruolo `fornitori`, una per
-- linea (D-226). Predefinito disabilitato: si abilita a mano in Fornitori.

ALTER TABLE "fornitori" ADD COLUMN "abilitato_rappresentanza" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "fornitori" ADD COLUMN "abilitato_distribuzione" BOOLEAN NOT NULL DEFAULT false;

-- Valore iniziale (default sicuro): abilitati alla Rappresentanza i fornitori che hanno già dati
-- (pratiche, documenti in arrivo, bollettini, scaglioni, eccezioni o agenzie); gli altri no.
-- Distribuzione: nessuno.
UPDATE "fornitori" SET "abilitato_rappresentanza" = true WHERE "id" IN (
    SELECT "fornitore_id" FROM "ordini_fornitore_testata"
    UNION SELECT "fornitore_id" FROM "documenti_in_arrivo" WHERE "fornitore_id" IS NOT NULL
    UNION SELECT "fornitore_id" FROM "bollettini_testata"
    UNION SELECT "fornitore_id" FROM "provvigioni_scaglioni"
    UNION SELECT "fornitore_id" FROM "provvigioni_eccezioni"
    UNION SELECT "fornitore_id" FROM "interscambio"
);

-- Storico nel registro unico (D-31): chi = Sistema (utente_id null), quando = adesso.
INSERT INTO "registro" ("genere", "livello", "codice", "tipo", "azione", "servizio", "entita", "esito", "messaggio", "dettaglio")
SELECT 'evento', 'info', 'crud.update', 'crud', 'update', 'provvigioni', 'fornitore', 'successo',
       'Fornitori abilitati alla Rappresentanza: ' || count(*) || ' con dati (pratiche, documenti, bollettini, scaglioni, eccezioni o agenzie)',
       jsonb_build_object('etichetta', 'Abilitazione Rappresentanza (migrazione D-236)', 'prima', jsonb_build_object('abilitato_rappresentanza', false), 'dopo', jsonb_build_object('abilitato_rappresentanza', count(*)::text))
FROM "fornitori" WHERE "abilitato_rappresentanza";
