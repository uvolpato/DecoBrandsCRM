'use client';

// Barra delle azioni sui selezionati (D-255 §19): compare solo quando c'è almeno una scelta, dice
// quanti e porta le azioni (etichetta breve + `titolo` esteso) più il «Togli» che azzera la selezione.

export interface AzioneSelezionati {
  etichetta: string;
  titolo?: string; // testo esteso per title/aria (es. «Scarta i documenti selezionati»)
  variante?: 'sec' | 'pericolo';
  onClick: () => void;
  disabilitata?: boolean;
}

export function BarraSelezionati({ n, azioni, onAzzera }: { n: number; azioni: AzioneSelezionati[]; onAzzera: () => void }) {
  if (n === 0) return null;
  return (
    <div className="barra-selezionati" role="group" aria-label="Azioni sui documenti selezionati">
      <span className="barra-selezionati-n">{n} selezionat{n === 1 ? 'o' : 'i'}</span>
      {azioni.map((a) => (
        <button key={a.etichetta} type="button" className={'btn piccolo' + (a.variante ? ' ' + a.variante : '')} disabled={a.disabilitata} title={a.titolo} onClick={a.onClick}>{a.etichetta}</button>
      ))}
      <button type="button" className="btn testo piccolo" onClick={onAzzera}>Togli</button>
    </div>
  );
}
