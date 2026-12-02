'use client';
import { useEffect, useRef } from 'react';

// Aggiornamento dal vivo (D-248 §19): ricarica silenziosa ogni ~10 s, solo con la scheda del browser
// visibile (document.visibilityState), e subito al ritorno in primo piano. Il callback di chi lo usa
// ricarica senza sagome né perdita di filtri/ordinamento/pagina/scorrimento/selezione/finestre.
// Un solo meccanismo riusabile: le pagine condivise lo richiamano, non lo ricopiano.
// D-252 §19: se il giro precedente è ancora in corso (backend lento) si salta, così non si accodano
// richieste sul processo già saturo; il callback può restituire una Promise per segnalare la fine.
export function useAggiorna(fn: () => void | Promise<void>, attivo = true) {
  const cb = useRef(fn);
  cb.current = fn;
  const inCorso = useRef(false);
  useEffect(() => {
    if (!attivo) return;
    const tic = () => {
      if (document.visibilityState !== 'visible' || inCorso.current) return;
      const r = cb.current();
      if (r && typeof (r as Promise<void>).then === 'function') {
        inCorso.current = true;
        void (r as Promise<void>).finally(() => { inCorso.current = false; });
      }
    };
    const timer = setInterval(tic, 10_000);
    document.addEventListener('visibilitychange', tic);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tic); };
  }, [attivo]);
}
