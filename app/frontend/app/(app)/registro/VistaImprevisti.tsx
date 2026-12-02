'use client';
import { useEffect, useRef, useState } from 'react';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { FilterBar, type Valori } from '@/componenti/FilterBar';
import { Pannello, type Azione } from '@/componenti/Pagina';
import { avviso, Stato, quando } from '@/componenti/Piccoli';
import { useSagome } from '@/componenti/Sagoma';
import { api } from '@/lib/api';
import { utente } from '@/lib/entita';
import { data } from '@/lib/formati';
import { useMemoria } from '@/lib/memoria';
import { CATEGORIE, categoriaEntita } from '@/lib/imprevisti';

// Consultazione degli imprevisti (D-254 §19), dentro la pagina Registro come scheda: elenco con
// filtri standard (periodo, categoria multipla, utente multiplo), conteggi per categoria e per
// settimana, esportazione CSV. Stesso permesso `sistema.registro` del registro (il server, V12).

interface Riga {
  id: string; ts: string; ultimo_ts: string; entita: string; entita_id: string | null;
  categoria: string | null; nota: string | null; saltato: boolean; sequenza_id: string | null;
  utente: { id: string; nome: string }; riferimento: { testo: string; href: string | null };
}
interface Risposta {
  righe: Riga[]; pagina: number; pagine: number; totale: number; per_pagina: number;
  conteggi: { per_categoria: { categoria: string; etichetta: string; n: number }[]; per_settimana: { settimana: string; n: number }[] };
  opzioni: { categorie: { valore: string; etichetta: string }[] };
}

const FILTRI: Valori = { dal: '', al: '', categorie: [], utenti: [] };
// etichette brevi per la tabella (la forma lunga resta nel pannello e nella guida)
const TESTO: Record<string, string> = {
  lettura: 'Dato letto male', abbinamento: 'Abbinamento sbagliato', errore_mio: 'Errore mio',
  regola_mandante: 'Regola mandante', caso_cliente: 'Caso del cliente', documento: 'Documento mancante o doppio',
  integra: 'Dato da Integra', altro: 'Altro',
};

/** Tempo fra il primo e l'ultimo intervento della sequenza (D-254 §19); vuoto per un solo intervento. */
const durata = (r: Riga) => {
  const ms = new Date(r.ultimo_ts).getTime() - new Date(r.ts).getTime();
  if (ms < 1000) return '—';
  const m = Math.floor(ms / 60000);
  const s = Math.round((ms % 60000) / 1000);
  return m ? `${m} min${s ? ' ' + s + ' s' : ''}` : `${s} s`;
};

export function VistaImprevisti() {
  const [valori, setValori] = useMemoria<Valori>('filtri-imp', FILTRI);
  const [pagina, setPagina] = useMemoria<number>('pagina-imp', 0);
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState('');
  const [caricando, setCaricando] = useState(true);
  const sagome = useSagome(caricando && !dati);
  const primaVolta = useRef(true);

  const parametri = () => {
    const p = new URLSearchParams();
    if (valori.dal) p.set('dal', String(valori.dal));
    if (valori.al) p.set('al', String(valori.al));
    const categorie = (valori.categorie as string[] | undefined) ?? [];
    if (categorie.length) p.set('categorie', categorie.join(','));
    const utenti = (valori.utenti as string[] | undefined) ?? [];
    if (utenti.length) p.set('utenti', utenti.join(','));
    p.set('pagina', String(pagina));
    return p;
  };

  useEffect(() => {
    let vivo = true;
    setCaricando(true);
    const t = setTimeout(() => {
      void api<Risposta>('imprevisti?' + parametri().toString()).then((r) => {
        if (!vivo) return;
        setCaricando(false);
        if (r.ok) { setDati(r.dati); setErrore(''); } else { setErrore(r.messaggio); avviso(r.messaggio, true); }
      });
    }, primaVolta.current ? 0 : 250);
    primaVolta.current = false;
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- i parametri sono valori (filtri, pagina)
  }, [valori, pagina]);

  const cambia = (v: Valori) => { setValori(v); setPagina(0); };

  const scarica = async () => {
    const p = parametri();
    p.delete('pagina');
    const r = await fetch('/api/imprevisti/export?' + p.toString(), { credentials: 'same-origin' });
    if (!r.ok) { avviso('Non è stato possibile esportare: riprova.', true); return; }
    const nome = (r.headers.get('content-disposition') ?? '').match(/filename="([^"]+)"/)?.[1] ?? 'imprevisti.csv';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    avviso('Scaricato ' + nome);
  };

  const azioni: Azione[] = [{
    etichetta: 'Esporta', icona: 'scarica', variante: 'sec', onClick: () => void scarica(),
    disabilitato: !dati?.totale, titolo: dati?.totale ? 'Scarica le righe filtrate in CSV' : 'Nessuna riga con questi filtri',
  }];

  const colonne: Colonna<Riga>[] = [
    { key: 'ts', header: 'Data e ora', cell: (r) => quando(r.ts) },
    { key: 'utente', header: 'Utente', cell: (r) => r.utente.nome },
    {
      key: 'categoria', header: 'Categoria', cell: (r) => r.saltato
        ? <Stato v="neutro">Saltato</Stato>
        : r.categoria ? <Stato v="attesa">{TESTO[r.categoria] ?? r.categoria}</Stato> : '—',
    },
    {
      key: 'riferimento', header: 'Oggetto', sortable: false, classe: () => 'avvolgi', cell: (r) => (r.riferimento.href
        ? <a href={r.riferimento.href}>{r.riferimento.testo}</a>
        : r.riferimento.testo || <span className="testo-tenue">—</span>),
    },
    { key: 'nota', header: 'Nota', grow: true, cell: (r) => r.nota ?? <span className="testo-tenue">—</span> },
    { key: 'durata', header: 'Durata', sortable: false, cell: (r) => durata(r) },
  ];

  const filtri = (
    <FilterBar valori={valori} onChange={cambia} caricando={sagome} riepilogo campi={[
      { nome: 'dal', tipo: 'data', etichetta: 'Dal' },
      { nome: 'al', tipo: 'data', etichetta: 'Al' },
      { nome: 'categorie', tipo: 'ricerca', entita: categoriaEntita, multipla: true, etichetta: 'Categorie', placeholder: 'Tutte le categorie' },
      { nome: 'utenti', tipo: 'ricerca', entita: utente, multipla: true, etichetta: 'Utenti', placeholder: 'Tutti gli utenti' },
    ]} />
  );

  const conteggi = dati && (dati.conteggi.per_categoria.length || dati.conteggi.per_settimana.length) ? (
    <div className="imprevisti-conteggi">
      {dati.conteggi.per_categoria.length > 0 && (
        <div className="riga">
          <span className="titolo">Per categoria</span>
          {dati.conteggi.per_categoria.map((c) => <span key={c.categoria} className="conteggio-voce">{c.etichetta}&#160;<b>{c.n}</b></span>)}
        </div>
      )}
      {dati.conteggi.per_settimana.length > 0 && (
        <div className="riga">
          <span className="titolo">Per settimana</span>
          {dati.conteggi.per_settimana.map((s) => <span key={s.settimana} className="conteggio-voce">dal {data(s.settimana)}&#160;<b>{s.n}</b></span>)}
        </div>
      )}
    </div>
  ) : null;

  return (
    <Pannello titolo="Imprevisti" azioni={azioni} nota="I motivi delle correzioni a mano, raccolti per qualche mese: serviranno a scegliere i casi da affidare a un agente." riempi>
      <div className="pila riempi">
        {filtri}
        {conteggi}
        {errore && !dati
          ? <div className="vuoto"><b>Imprevisti non caricati</b>{errore}</div>
          : <div className="riempi">
              <DataTable righe={dati?.righe ?? []} colonne={colonne} chiave={(r) => r.id}
                caricando={dati ? caricando : sagome}
                perPagina={dati?.per_pagina ?? 50}
                paginaServer={dati ? { pagina: dati.pagina, pagine: dati.pagine, totale: dati.totale } : { pagina: 0, pagine: 1, totale: 0 }}
                onPagina={setPagina}
                filtro={JSON.stringify(valori)}
                memoria="imprevisti"
                emptyText="Nessun imprevisto" emptyHint="I motivi compariranno qui dopo le prime correzioni a mano." />
            </div>}
      </div>
    </Pannello>
  );
}
