'use client';
import { useMemoria } from '@/lib/memoria';

// D-226 §19: la linea del lavoro. Rappresentanza = l'agenzia di oggi (Decobrands agente dei
// fornitori); Distribuzione = la vendita diretta. È un attributo, non un'anagrafica nuova: la scelta
// cambia cosa mostrano e come si calcolano le viste di periodo, e si ricorda come gli altri filtri.
export const LINEE = [
  { value: 'rappresentanza', label: 'Rappresentanza' },
  { value: 'distribuzione', label: 'Distribuzione' },
] as const;
export type Linea = (typeof LINEE)[number]['value'];
export const LINEA_PREDEFINITA: Linea = 'rappresentanza';

/** La linea scelta in questa pagina, ricordata come gli altri filtri (spec §7.12, D-226). */
export function useLinea() {
  return useMemoria<Linea>('linea', LINEA_PREDEFINITA);
}

/** Selettore della linea: un solo componente, uguale in tutte le viste di periodo e anagrafiche. */
export function SelettoreLinea({ valore, onChange }: { valore: Linea; onChange: (v: Linea) => void }) {
  return (
    <div className="segmenti" role="tablist" aria-label="Linea">
      {LINEE.map((l) => (
        <button key={l.value} type="button" role="tab" aria-selected={valore === l.value} onClick={() => onChange(l.value)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}
