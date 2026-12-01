-- Impostazioni mancanti in produzione (01/12/2026): azienda, casella, conservazione, posta. Lettura c'è già; Integra NO: senza la scheda il CRM usa PONTE_URL del .env (database del CRM con le viste integra_v_*).
-- Password NON ci sono: casella e posta le metti dalla pagina Impostazioni dopo il lancio.
-- Lancio: psql -d "<DATABASE_URL di produzione>" -v ON_ERROR_STOP=1 -f impostazioni-produzione.sql
BEGIN;
INSERT INTO impostazioni (chiave, valore, aggiornato_il) VALUES ('azienda', '{"piva": "IT03589740163", "email": "amministrazione@decobrands.it", "indirizzo": "Via dell’Industria 12, 24040 Bergamo", "ragione_sociale": "Decobrands SRL"}'::jsonb, now())
  ON CONFLICT (chiave) DO UPDATE SET valore = impostazioni.valore || EXCLUDED.valore, aggiornato_il = now();
INSERT INTO impostazioni (chiave, valore, aggiornato_il) VALUES ('casella', '{"porta": 993, "minuti": 2, "server": "outlook.office365.com", "utente": "documenti@decobrands.it", "cartella": "Fornitori", "cartella_lette": "Fornitori/Letti"}'::jsonb, now())
  ON CONFLICT (chiave) DO UPDATE SET valore = impostazioni.valore || EXCLUDED.valore, aggiornato_il = now();
INSERT INTO impostazioni (chiave, valore, aggiornato_il) VALUES ('conservazione', '{"eventi_mesi": 36, "righe_pagina": 25, "scartati_giorni": 90}'::jsonb, now())
  ON CONFLICT (chiave) DO UPDATE SET valore = impostazioni.valore || EXCLUDED.valore, aggiornato_il = now();
INSERT INTO impostazioni (chiave, valore, aggiornato_il) VALUES ('posta', '{"porta": 587, "server": "smtp.office365.com", "utente": "noreply@decobrands.it", "mittente": "Decobrands CRM <noreply@decobrands.it>"}'::jsonb, now())
  ON CONFLICT (chiave) DO UPDATE SET valore = impostazioni.valore || EXCLUDED.valore, aggiornato_il = now();
COMMIT;
-- controllo: SELECT chiave, valore - 'password' - 'llamacloud_chiave' FROM impostazioni ORDER BY 1;
