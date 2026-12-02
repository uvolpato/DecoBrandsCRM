-- D-243 §19: lo storico dei legami (interscambio_storico) linka il mandante, non più il vecchio
-- fornitore. La colonna è sempre NULL (l'import dello storico non la riempie, il legame va per
-- P.IVA/ragione sociale): rinomina senza perdita di dati e senza FK da ricreare (nessuna FK né
-- indice sulla colonna, migrazione 20261112090000).
ALTER TABLE "interscambio_storico" RENAME COLUMN "fornitore_id" TO "mandante_id";
