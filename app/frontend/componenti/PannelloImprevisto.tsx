'use client';
import { useState } from 'react';
import { Modale } from '@/componenti/Modale';
import { avviso } from '@/componenti/Piccoli';
import { api } from '@/lib/api';
import { CATEGORIE } from '@/lib/imprevisti';

// Registro imprevisti (D-254 §19): il pannello leggero «Perché questa modifica?» che compare dopo una
// correzione riuscita, e il modulo del pulsante «Segnala imprevisto». Non blocca mai: il salvataggio
// dell'intervento è già avvenuto e un errore qui mostra al massimo un avviso (mai un rollback, V12).

export interface ImprevistoProps {
  tipo: 'motivo' | 'segnala';
  registroId?: string; // motivo: l'evento della correzione già salvata
  entita?: string;     // segnala: l'oggetto (documento, pratica, bollettino, …)
  entitaId?: string;
  onChiudi: () => void;
}

export function PannelloImprevisto({ tipo, registroId, entita, entitaId, onChiudi }: ImprevistoProps) {
  const [categoria, setCategoria] = useState('');
  const [nota, setNota] = useState('');
  const [attesa, setAttesa] = useState(false);

  const salva = async (saltato = false) => {
    if (attesa) return;
    setAttesa(true);
    const corpo = tipo === 'motivo'
      ? { registro_id: registroId, categoria: categoria || undefined, nota: nota || undefined, saltato }
      : { entita, entita_id: entitaId, categoria, nota: nota || undefined };
    const r = await api(tipo === 'motivo' ? 'imprevisti' : 'imprevisti/segnala', corpo);
    setAttesa(false);
    onChiudi();
    if (r.ok) avviso(saltato ? 'Puoi spiegarlo la prossima volta' : 'Grazie: motivo registrato');
    else avviso(r.messaggio, true);
  };

  return (
    <Modale titolo={tipo === 'motivo' ? 'Perché questa modifica?' : 'Segnala un imprevisto'}
      testo={tipo === 'motivo'
        ? 'Così scegliamo i casi più frequenti da affidare in futuro a un agente. Puoi anche saltare.'
        : 'Segnala un problema che non porta a una modifica.'}
      onChiudi={onChiudi}
      piede={<>
        {tipo === 'motivo' && <button type="button" className="btn sec" disabled={attesa} onClick={() => void salva(true)}>Non ora</button>}
        <button type="button" className="btn" disabled={attesa || !categoria}
          title={categoria ? undefined : 'Scegli una categoria'} onClick={() => void salva(false)}>
          {attesa ? 'Attendi…' : 'Salva'}
        </button>
      </>}>
      <div className="imprevisto-categorie" role="group" aria-label="Categoria">
        {CATEGORIE.map((c) => (
          <button key={c.codice} type="button"
            className={'imprevisto-categoria' + (categoria === c.codice ? ' scelto' : '')}
            aria-pressed={categoria === c.codice}
            onClick={() => setCategoria(c.codice)}>
            {c.testo}
          </button>
        ))}
      </div>
      <div className="campo">
        <label htmlFor="c-imprevisto-nota">Nota (facoltativa, una riga)</label>
        <input id="c-imprevisto-nota" type="text" maxLength={500} value={nota}
          onChange={(e) => setNota(e.target.value)} placeholder="es. il documento diceva un altro importo" />
        <span className="aiuto">Non scrivere motivi di salute o dati personali.</span>
      </div>
    </Modale>
  );
}
