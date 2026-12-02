-- D-254 §19: la sezione «imprevisti» entra nel vincolo delle chiavi delle Impostazioni
-- (aggiunto in 20261101120000_schema_completo). Si rifà il CHECK con la chiave nuova.
ALTER TABLE "impostazioni" DROP CONSTRAINT "impostazioni_chiave_check";
ALTER TABLE "impostazioni" ADD CONSTRAINT "impostazioni_chiave_check"
  CHECK ("chiave" IN ('azienda', 'casella', 'lettura', 'posta', 'accesso', 'integra', 'conservazione', 'imprevisti'));
