# `p5d-etichette-griglia-fornitori` — etichette sovrapposte nella griglia dei parametri del fornitore

Modello: DeepSeek Flash. Solo frontend, piccolo.

Nel dettaglio del fornitore (Fornitori → riga, griglia dei parametri, `VistaFornitori.tsx`) le etichette
«Abilitato alla Rappresentanza», «Abilitato alla Distribuzione» e «Note» si **sovrappongono** a 1440 px
(schermata `strumenti/collaudo/e2e/uscita/e2e/app_fornitori/app-fornitori-1440.png`): l'etichetta non va a capo.
Correggi perché le etichette della griglia vadano a capo dentro la loro colonna come le altre («Giorni attesa
conferma» ecc.). Prima cerca la classe in `app/frontend` e in `stile.css` (`grep`), riusa quella esistente;
niente classi nuove se non servono. Se il motivo è un `white-space: nowrap` comune ad altre griglie, correggilo
una volta sola lì e controlla che le altre pagine non peggiorino.

Regole: niente `cd`, `&`, `.env`; non toccare 8001/8002 e niente `next dev`. `graphify update .` dopo.
Prove: `npx tsc --noEmit` nel frontend; giro `bash strumenti/collaudo/e2e/prepara.sh decobrands_test_e2e && bash strumenti/collaudo/e2e/giro.sh decobrands_test_e2e app_fornitori`
0 KO, poi **ferma** 8071/8012. Riepilogo ≤ 4 righe con il file e la riga cambiata.
