-- D-265 §19 (corr. 2): sconto per pagamento anticipato a mano, sulla fattura.
-- Due colonne additive su ordini_fornitore_documenti:
-- 1) sconto_anticipato: importo dello sconto in € (la riga «−X €»); NULL = nessuno sconto a mano (vale la regola automatica);
-- 2) sconto_anticipato_motivo: motivazione obbligatoria dello sconto a mano (D-31: resta nel registro).

ALTER TABLE "ordini_fornitore_documenti"
    ADD COLUMN "sconto_anticipato" DECIMAL(12, 2),
    ADD COLUMN "sconto_anticipato_motivo" TEXT;
