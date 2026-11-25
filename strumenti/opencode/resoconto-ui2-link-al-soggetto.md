# Resoconto `ui2-link-al-soggetto`

Fatto: in Clienti e Fornitori il campo «Codice soggetto» è ora un `<Link>` a `/soggetti/<soggetto_id>` (route `[id]` → `VistaSoggetti idSel`, apertura per id). `soggetto_id` c'era già in entrambe le risposte del backend (`clienti.ts:104`, `fornitori.ts:240`); a Fornitori ho solo aggiunto il campo all'interfaccia TS. Stile: `<Link>` nudo come «Sede di» in `VistaSoggetti.tsx`; ritorno al punto garantito dalla `useMemoria` esistente. `tsc --noEmit` 0 errori, `graphify update .` fatto, review code/ponytail/caveman OK (diff minimo, niente CSS nuovo).
