'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Aggiornamenti } from '@/componenti/Aggiornamenti';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { FilterBar, type Valori } from '@/componenti/FilterBar';
import { SelettoreLinea, useLinea } from '@/componenti/Linea';
import { Pagina, Pannello } from '@/componenti/Pagina';
import { avviso, Stato } from '@/componenti/Piccoli';
import { useSagome } from '@/componenti/Sagoma';
import { useAggiorna } from '@/lib/aggiorna';
import { api } from '@/lib/api';
import { cliente, mandante, subagente } from '@/lib/entita';
import { useEventi } from '@/lib/eventi';
import { euro, euroSegno } from '@/lib/formati';
import { useMemoria } from '@/lib/memoria';
import { ETICHETTA_PRATICA, type StatoPratica } from '@/lib/stati';

// Elenco pratiche (F2-A1, §7.2): filtri, conteggi dei segmenti, ordinamento e pagine arrivano dal
// server (D-23, V12). Qui si compone soltanto: nessun calcolo nel browser.
interface Pratica {
  id: string;
  numero: string;
  numero_ordine_fornitore: string | null;
  cliente_id: string;
  cliente: string;
  mandante_id: string;
  fornitore: string;
  subagente_id: string | null;
  subagente: string | null;
  data: string;
  importo: number;
  stato: StatoPratica;
  nota: string | null;
  variazioni: boolean;
  variazione: number;
  deroga: boolean;
}
interface Risposta {
  righe: Pratica[];
  totale: number;
  conteggi: Record<string, number>;
  totali: { importo: number };
  pagina: number;
  pagine: number;
  per_pagina: number;
}

const STATI: { value: string; label: string }[] = [
  { value: 'tutte', label: 'Tutte' },
  { value: 'scaduta', label: 'Conferma in ritardo' },
  { value: 'attesa', label: 'Attesa conferma' },
  { value: 'confermata', label: 'Attesa fattura' },
  { value: 'fatturata', label: 'Fatturate' },
  { value: 'annullata', label: 'Annullate' },
  { value: 'variazioni', label: 'Con variazioni' },
];

export function VistaPratiche() {
  const router = useRouter();
  const [linea, setLinea] = useLinea();
  const [valori, setValori] = useMemoria<Valori>('filtri', { stato: 'tutte', deroga: '', q: '', fornitori: [], clienti: [], subagenti: [] });
  const [ordine, setOrdine] = useMemoria<{ key: string; dir: 'asc' | 'desc' }>('ordine', { key: 'stato', dir: 'asc' });
  const [pagina, setPagina] = useMemoria<number>('pagina', 0);
  const [dati, setDati] = useState<Risposta | null>(null);
  const [inAttesa, setInAttesa] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState('');
  const [caricando, setCaricando] = useState(true);
  const sagome = useSagome(caricando);
  const primaVolta = useRef(true);
  const eventi = useEventi();
  // anche i documenti: una fattura o un ordine cambia stato e importi della pratica senza un evento suo
  const vEventi = (eventi.pratiche ?? 0) + (eventi.documenti ?? 0);
  const vVista = useRef(vEventi);

  const parametri = () => {
    const p = new URLSearchParams();
    p.set('linea', linea);
    p.set('stato', String(valori.stato ?? 'tutte'));
    if (valori.deroga) p.set('deroga', String(valori.deroga));
    if (valori.q) p.set('q', String(valori.q));
    for (const nome of ['fornitori', 'clienti', 'subagenti']) {
      const scelte = (valori[nome] as string[] | undefined) ?? [];
      if (scelte.length) p.set(nome, scelte.join(','));
    }
    p.set('ordina', ordine.key);
    p.set('dir', ordine.dir);
    p.set('pagina', String(pagina));
    return p;
  };

  useEffect(() => {
    let vivo = true;
    setCaricando(true);
    const t = setTimeout(() => {
      void api<Risposta>('pratiche?' + parametri().toString()).then((r) => {
        if (!vivo) return;
        setCaricando(false);
        if (r.ok) { setDati(r.dati); setInAttesa(null); setErrore(''); } else { setErrore(r.messaggio); avviso(r.messaggio, true); }
      });
    }, primaVolta.current ? 0 : 250);
    primaVolta.current = false;
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- i parametri sono valori (linea, valori, ordine, pagina)
  }, [linea, valori, ordine, pagina]);

  // aggiornamenti dal server (F4-A6, D-23): contatori subito, righe ferme; se sono cambiate compare la barra
  const ricaricaSilenziosa = () => {
    if (!dati) return;
    return api<Risposta>('pratiche?' + parametri().toString(), undefined, undefined, { automatico: true }).then((r) => {
      if (!r.ok) return;
      setDati((d) => (d ? { ...d, conteggi: r.dati.conteggi, totali: r.dati.totali } : d));
      setInAttesa(JSON.stringify(dati.righe) === JSON.stringify(r.dati.righe) ? null : r.dati);
    });
  };
  // D-248 §19: aggiornamento dal vivo ogni ~10 s con la scheda visibile (stessa ricarica silenziosa dell'SSE)
  useAggiorna(ricaricaSilenziosa);
  useEffect(() => {
    if (vEventi === vVista.current) return;
    vVista.current = vEventi;
    ricaricaSilenziosa();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo all'evento, con i filtri e la linea di adesso
  }, [vEventi, linea]);

  const applica = () => {
    if (!inAttesa) return;
    setDati(inAttesa);
    setInAttesa(null);
  };

  const colonne: Colonna<Pratica>[] = [
    { key: 'numero', header: 'Pratica', cell: (p) => <Link href={'/pratiche/' + p.id}><b>{p.numero}</b>{p.deroga && <span className="sec-riga">deroga sul raggruppamento</span>}</Link> },
    { key: 'ordine_fornitore', header: 'Ordine mandante', cell: (p) => p.numero_ordine_fornitore ?? <span className="testo-tenue">—</span> },
    { key: 'cliente', header: 'Cliente', grow: true, cell: (p) => p.cliente || '—' },
    { key: 'fornitore', header: 'Mandante', cell: (p) => p.fornitore || '—' },
    { key: 'data', header: 'Data ordine', tipo: 'data' },
    { key: 'importo', header: 'Importo', tipo: 'euro' },
    {
      key: 'stato', header: 'Stato', cell: (p) => {
        const s = ETICHETTA_PRATICA[p.stato];
        return <><Stato v={s.v}>{s.testo}</Stato>
          {p.nota && <span className="sec-riga">{p.nota}</span>}
          {p.variazioni && <span className="sec-riga">variazioni fra le fasi
            {Math.abs(p.variazione) >= 0.005 && <> · <span className={p.variazione < 0 ? 'negativo' : 'positivo'}>{euroSegno(p.variazione)}</span></>}
          </span>}
        </>;
      },
    },
    { key: 'subagente', header: 'Subagente', cell: (p) => p.subagente ?? <span className="testo-tenue">—</span> },
  ];

  return (
    <Pagina titolo="Pratiche" pieno testa={<SelettoreLinea valore={linea} onChange={(v) => { setLinea(v); setPagina(0); }} />} sottotitolo="Ogni ordine a mandante con i suoi documenti. Lo stato avanza quando arrivano conferma e fattura.">
      <div className="pila riempi">
        <FilterBar valori={valori} onChange={(v) => { setValori(v); setPagina(0); }} riepilogo caricando={sagome && !dati} campi={[
          { nome: 'stato', tipo: 'segmenti', etichetta: 'Stato', opzioni: STATI.map((s) => ({ ...s, n: dati?.conteggi[s.value] })) },
          { nome: 'deroga', tipo: 'segmenti', etichetta: 'Raggruppamento', opzioni: [{ value: '', label: 'Tutte', n: dati?.conteggi.tutte }, { value: 'si', label: 'Con deroga', n: dati?.conteggi.deroga }] },
          { nome: 'q', tipo: 'cerca', etichetta: 'Ricerca', placeholder: 'Cerca pratica, cliente, documento' },
          { nome: 'fornitori', tipo: 'ricerca', entita: mandante, multipla: true, etichetta: 'Mandante', placeholder: 'Tutti i mandanti', contesto: { linea } },
          { nome: 'clienti', tipo: 'ricerca', entita: cliente, multipla: true, etichetta: 'Cliente', placeholder: 'Tutti i clienti' },
          { nome: 'subagenti', tipo: 'ricerca', entita: subagente, multipla: true, etichetta: 'Subagente', placeholder: 'Tutti i subagenti' },
        ]} />
        {inAttesa && <Aggiornamenti onAggiorna={applica} />}
        <div className="riempi">
          {errore && !dati
            ? <Pannello><div className="vuoto"><b>Pratiche non caricate</b>{errore}</div></Pannello>
            : <DataTable righe={dati?.righe ?? []} colonne={colonne} chiave={(p) => p.id}
                caricando={sagome}
                perPagina={dati?.per_pagina ?? 25}
                ordine={ordine} onOrdine={(o) => { setOrdine(o); setPagina(0); }}
                paginaServer={dati ? { pagina: dati.pagina, pagine: dati.pagine, totale: dati.totale } : { pagina: 0, pagine: 1, totale: 0 }}
                onPagina={setPagina}
                filtro={JSON.stringify({ valori, ordine })}
                piede={dati ? 'Totale importo ' + euro(dati.totali.importo) : ''}
                // con il filtro Con variazioni si apre direttamente il confronto (D-12 §19)
                onRowClick={(p) => router.push('/pratiche/' + p.id + (valori.stato === 'variazioni' ? '?righe=1' : ''))}
                emptyText="Nessuna pratica" emptyHint="Prova a togliere il filtro o a cambiare la ricerca." />}
        </div>
      </div>
    </Pagina>
  );
}
