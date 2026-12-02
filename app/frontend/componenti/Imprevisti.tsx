'use client';
import { createContext, use, useState, type ReactNode } from 'react';
import { useUtente } from '@/componenti/Utente';
import { chiediImprevisto as chiediSe } from '@/lib/imprevisti';
import { PannelloImprevisto } from './PannelloImprevisto';

// Registro imprevisti (D-254 §19): il pannello vive qui, sopra il guscio, così compare anche quando
// la correzione porta su un'altra pagina (scarto, rilettura, abbinamento). Le pagine chiamano `chiedi`
// dopo una correzione riuscita (con l'id dell'evento) o `segnala` per il pulsante «Segnala imprevisto».

interface ImprevistiApi {
  chiedi: (registroId: string, entita: string, entitaId: string | null) => void;
  segnala: (entita: string, entitaId?: string) => void;
}

const Ctx = createContext<ImprevistiApi>({ chiedi: () => {}, segnala: () => {} });

export const useImprevisti = () => use(Ctx);

export function ImprevistiProvider({ children }: { children: ReactNode }) {
  const io = useUtente();
  const [pannello, setPannello] = useState<ReactNode>(null);
  const chiudi = () => setPannello(null);

  const chiedi = (registroId: string, entita: string, entitaId: string | null) => {
    if (!io?.registro_imprevisti) return;
    if (!chiediSe(registroId, entita, entitaId)) return; // D-254: una volta sola ogni 10 minuti per oggetto
    setPannello(<PannelloImprevisto tipo="motivo" registroId={registroId} onChiudi={chiudi} />);
  };
  const segnala = (entita: string, entitaId?: string) => {
    if (!io?.registro_imprevisti) return;
    setPannello(<PannelloImprevisto tipo="segnala" entita={entita} entitaId={entitaId} onChiudi={chiudi} />);
  };

  return <Ctx.Provider value={{ chiedi, segnala }}>{children}{pannello}</Ctx.Provider>;
}
