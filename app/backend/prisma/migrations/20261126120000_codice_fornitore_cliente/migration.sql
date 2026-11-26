-- D-227 §19: il codice del fornitore per il cliente passa sul soggetto, riusando `codici_fornitore`
-- (fornitore × soggetto, già usata per le sedi D-234). Migrazione additiva: si copiano i codici
-- esistenti da `interscambio.codice_cliente_fornitore` sulla coppia fornitore × soggetto del cliente.
-- La colonna `interscambio.codice_cliente_fornitore` NON si tocca: resta come archivio (da valutare
-- se toglierla in seguito).

-- Per ogni coppia (fornitore, cliente) con un codice in interscambio si prende il codice valido oggi,
-- altrimenti l'ultimo per data di inizio (stessa regola di D-157). Si salta se la coppia fornitore ×
-- soggetto ha già un codice proprio (es. il soggetto è anche una sede con codice diverso, D-234).
INSERT INTO "codici_fornitore" ("fornitore_id", "soggetto_id", "codice")
SELECT DISTINCT ON (i.fornitore_id, c.soggetto_id)
       i.fornitore_id, c.soggetto_id, i.codice_cliente_fornitore
FROM "interscambio" i
JOIN "clienti" c ON c.id = i.cliente_id
WHERE i.codice_cliente_fornitore IS NOT NULL
  AND btrim(i.codice_cliente_fornitore) <> ''
ORDER BY i.fornitore_id, c.soggetto_id,
  CASE WHEN i.valido_dal <= CURRENT_DATE AND (i.valido_al IS NULL OR i.valido_al > CURRENT_DATE) THEN 0 ELSE 1 END,
  i.valido_dal DESC
ON CONFLICT ("fornitore_id", "soggetto_id") DO NOTHING;
