// Registro imprevisti (D-254 §19): categorie e il piccolo aiuto «chiedi una volta sola» lato client.
// Le categorie rispecchiano il server (imprevisti.ts CATEGORIE): il server le valida di nuovo (V12).

import type { Entita } from '@/lib/entita';

export const CATEGORIE: { codice: string; testo: string }[] = [
  { codice: 'lettura', testo: 'Dato letto male' },
  { codice: 'abbinamento', testo: 'Abbinamento sbagliato' },
  { codice: 'errore_mio', testo: 'Errore mio (digitazione o clic)' },
  { codice: 'regola_mandante', testo: 'Regola del mandante (percentuale/scaglione)' },
  { codice: 'caso_cliente', testo: 'Caso particolare del cliente' },
  { codice: 'documento', testo: 'Documento mancante o doppio' },
  { codice: 'integra', testo: 'Dato errato da Integra' },
  { codice: 'altro', testo: 'Altro' },
];

const MINUTI = 10 * 60_000;

// D-254 §19: stessa persona, stesso oggetto, entro 10 minuti → il motivo si chiede una volta sola.
// È solo un aiuto al browser: il raggruppamento vero (e il «vale per tutti») lo fa il server.
let ultima: { chiave: string; at: number } | null = null;

/** Da chiamare dopo una correzione riuscita: restituisce true se va mostrato il pannello. */
export function chiediImprevisto(registroId: string, entita: string, entitaId: string | null): boolean {
  const chiave = entita + ':' + (entitaId ?? '');
  const ora = Date.now();
  if (ultima && ultima.chiave === chiave && ora - ultima.at < MINUTI) return false;
  ultima = { chiave, at: ora };
  return true;
}

/** Entità fissa delle categorie, per il filtro multiplo della consultazione (D-22). */
export const categoriaEntita: Entita<{ id: string; testo: string }> = {
  titolo: 'Categoria',
  voci: async () => CATEGORIE.map((c) => ({ id: c.codice, testo: c.testo })),
  chiave: (r) => r.id,
  testo: (r) => r.testo,
  cerca: (r) => r.testo,
  colonne: [{ key: 'testo', header: 'Categoria', grow: true }],
};
