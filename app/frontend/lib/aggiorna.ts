'use client';
import { useEffect, useRef } from 'react';

// Aggiornamento dal vivo (D-248 §19): ricarica silenziosa ogni ~10 s, solo con la scheda del browser
// visibile (document.visibilityState), e subito al ritorno in primo piano. Il callback di chi lo usa
// ricarica senza sagome né perdita di filtri/ordinamento/pagina/scorrimento/selezione/finestre.
// Un solo meccanismo riusabile: le pagine condivise lo richiamano, non lo ricopiano.
export function useAggiorna(fn: () => void, attivo = true) {
  const cb = useRef(fn);
  cb.current = fn;
  useEffect(() => {
    if (!attivo) return;
    const tic = () => { if (document.visibilityState === 'visible') cb.current(); };
    const timer = setInterval(tic, 10_000);
    document.addEventListener('visibilitychange', tic);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tic); };
  }, [attivo]);
}
