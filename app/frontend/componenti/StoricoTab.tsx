'use client';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { quando } from '@/componenti/Piccoli';

// Scheda *Storico* delle anagrafiche (D-230 §19): le righe di `modifiche`, una per campo cambiato,
// con autore («Integra» per la sincronizzazione) e valore prima → dopo. Componente condiviso da
// soggetti, clienti e fornitori.

export interface RigaStorico {
  id: string;
  quando: string;
  campo: string;
  prima: string | null;
  dopo: string | null;
  autore: string | null;
}

const NOME_CAMPO: Record<string, string> = {
  ragione_sociale: 'Ragione sociale', cognome: 'Cognome', nome: 'Nome', natura: 'Natura', paese: 'Paese',
  piva_paese: 'Paese P.IVA', piva_numero: 'P.IVA', codice_fiscale: 'Codice fiscale', cf_norm: 'C.F. normalizzato',
  indirizzo: 'Indirizzo', cap: 'CAP', citta: 'Città', provincia: 'Provincia', email: 'Email', pec: 'PEC',
  codice: 'Codice Integra', codice_agente: 'Agente', attivo: 'Attivo', tipo: 'Tipo', spedizione: 'Spedizione',
  fuori_integra: 'In Integra', note: 'Note',
};

const cambio = (prima: string | null, dopo: string | null) => (
  <>{prima ?? <span className="testo-tenue">—</span>}<span className="testo-tenue"> → </span>{dopo ?? <span className="testo-tenue">—</span>}</>
);

export function StoricoTab({ righe }: { righe: RigaStorico[] }) {
  const colonne: Colonna<RigaStorico>[] = [
    { key: 'quando', header: 'Quando', cell: (r) => quando(r.quando) },
    { key: 'campo', header: 'Campo', cell: (r) => NOME_CAMPO[r.campo] ?? r.campo },
    { key: 'cambio', header: 'Da → a', grow: true, sortable: false, cell: (r) => cambio(r.prima, r.dopo) },
    { key: 'autore', header: 'Autore', cell: (r) => r.autore ?? <span className="testo-tenue">—</span> },
  ];
  return (
    <div className="riempi">
      <DataTable compatta righe={righe} colonne={colonne} chiave={(r) => r.id}
        emptyText="Nessuna modifica" emptyHint="Le modifiche dei campi di questa anagrafica compaiono qui, con chi e quando." />
    </div>
  );
}
