'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { FilterBar, type Valori } from '@/componenti/FilterBar';
import { FormAgenzia, type Agenzia } from '@/componenti/FormAgenzia';
import { CercaInIntegra } from '@/componenti/CercaInIntegra';
import { AzioniRiga, type AzioneRiga } from '@/componenti/AzioniRiga';
import { Copiabile } from '@/componenti/Copiabile';
import { Icona } from '@/componenti/Icona';
import { ConfermaGrave } from '@/componenti/ConfermaGrave';
import { FormModal } from '@/componenti/FormModal';
import { SelettoreLinea, useLinea } from '@/componenti/Linea';
import { Nota, Pagina, Pannello, indirizzoCorretto, type Azione } from '@/componenti/Pagina';
import { avviso, Dettagli, Informazioni, quando, Stato } from '@/componenti/Piccoli';
import { SagomaCorpo, SagomaElenco, useSagome } from '@/componenti/Sagoma';
import { Schede } from '@/componenti/Schede';
import { StoricoTab, type RigaStorico } from '@/componenti/StoricoTab';
import { usePuo, useUtente } from '@/componenti/Utente';
import { api } from '@/lib/api';
import { data, euro } from '@/lib/formati';
import { useMemoria } from '@/lib/memoria';
import { mandante, subagente } from '@/lib/entita';
import { ETICHETTA_PRATICA, type StatoPratica } from '@/lib/stati';

interface Cliente {
  id: string;
  ragione_sociale: string | null;
  piva: string | null;
  citta: string | null;
  codice_integra: string | null;
  soggetto_codice: string | null;
  attivo: boolean;
  agenzie: number;
  fornitori_ids: string[];
  subagenti_ids: string[];
  pratiche_aperte: number;
}

interface Pratica {
  id: string;
  numero_ordine: string;
  data_ordine: string;
  mandante_id: string;
  fornitore: string | null;
  importo_merce: number | null;
  stato: StatoPratica;
}

interface Dettaglio {
  id: string;
  ragione_sociale: string | null;
  piva: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  email: string | null;
  codice_integra: string | null;
  soggetto_id: string | null;
  soggetto_codice: string | null;
  attivo: boolean;
  agenzie: Agenzia[];
  storico: RigaStorico[]; // D-230 §19: modifiche del ruolo e del soggetto, con autore
}

interface Sede {
  id: string;
  sede_soggetto_id: string;
  tipo: string;
  ragione_sociale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  abituale: boolean;
  spedizione: boolean;
  codici: { mandante_id: string; fornitore: string | null; codice: string | null; proprio: boolean }[];
}

const TITOLO_SEDE: Record<string, string> = {
  SP: 'Spedizione', DL: 'Destinazione', SA: 'Sede', legale: 'Sede legale', operativa: 'Sede operativa',
  punto_vendita: 'Punto vendita', magazzino: 'Magazzino', fatturazione: 'Sede di fatturazione',
};

// D-171: azioni di riga a icone in colonne fisse; l'ordine è fisso, lo slot vuoto se manca
const AZIONI_AGENZIA: AzioneRiga[] = [
  { nome: 'conferma', icona: 'spunta', etichetta: 'Conferma', variante: 'primario' },
  { nome: 'modifica', icona: 'matita', etichetta: 'Modifica' },
  { nome: 'elimina', icona: 'cestino', etichetta: 'Elimina', variante: 'pericolo' },
];

export function VistaClienti({ idSel }: { idSel?: string }) {
  const io = useUtente();
  const puo = usePuo();
  const router = useRouter();
  const cerca = useSearchParams();
  const [linea, setLinea] = useLinea();
  // ?scheda=agenzie apre la scheda Agenzie già selezionata (link diretto, 15/11/2026)
  const schedaParam = cerca.get('scheda');
  const [clienti, setClienti] = useState<Cliente[] | null>(null);
  const [dettaglio, setDettaglio] = useState<Dettaglio | null>(null);
  const [sedi, setSedi] = useState<Sede[] | null>(null);
  const [pratiche, setPratiche] = useState<Pratica[] | null>(null);
  const [valori, setValori] = useMemoria<Valori>('filtri', { vista: 'tutti', q: '', fornitori: [], subagenti: [] });
  const [valoriAg, setValoriAg] = useMemoria<Valori>('filtri-agenzie', { fornitori: [], subagenti: [], da_confermare: 'tutte' });
  const [valoriPr, setValoriPr] = useMemoria<Valori>('filtri-pratiche', { vista: 'aperte', fornitori: [], q: '' });
  const [finestra, setFinestra] = useState<ReactNode>(null);
  const [errore, setErrore] = useState('');

  const carica = useCallback(async () => {
    const r = await api<Cliente[]>('clienti');
    if (r.ok) { setClienti(r.dati); setErrore(''); } else if (!clienti) setErrore(r.messaggio); else avviso(r.messaggio, true);
  }, [clienti]);

  // ultimo cliente chiesto: la risposta di un cliente lasciato nel frattempo non deve sovrascrivere
  const chiesto = useRef<string | null>(null);
  const caricaDettaglio = useCallback(async (id: string) => {
    chiesto.current = id;
    // mentre arrivano i dati del nuovo cliente il pannello non mostra quelli del precedente
    setDettaglio((d) => (d && d.id !== id ? null : d));
    setPratiche(null);
    setSedi(null);
    const r = await api<Dettaglio>('clienti/' + id);
    if (chiesto.current !== id) return;
    if (r.ok) setDettaglio(r.dati);
    else avviso(r.messaggio, true);
    // D-234: le sedi con il codice del fornitore arrivano da clienti/:id/sedi; le pratiche non dipendono
    const [p, s] = await Promise.all([
      api<Pratica[]>('clienti/' + id + '/pratiche'),
      r.ok ? api<{ sedi: Sede[] }>('clienti/' + id + '/sedi') : Promise.resolve(null),
    ]);
    if (chiesto.current !== id) return;
    setPratiche(p.ok ? p.dati : []);
    setSedi(s?.ok ? s.dati.sedi : []);
  }, []);

  useEffect(() => { void carica(); }, []);
  useEffect(() => {
    if (!clienti || clienti.length === 0) return;
    const id = idSel ?? clienti[0].id;
    if (!idSel) { indirizzoCorretto('/clienti/' + id); router.replace('/clienti/' + id); }
    void caricaDettaglio(id);
  }, [clienti, idSel, router, caricaDettaglio]);

  const cercati = useMemo(() => {
    const q = String(valori.q ?? '').toLowerCase();
    const fs = valori.fornitori as string[], ss = valori.subagenti as string[];
    return (clienti ?? []).filter((x) => {
      if (fs.length && !x.fornitori_ids.some((i) => fs.includes(i))) return false;
      if (ss.length && !x.subagenti_ids.some((i) => ss.includes(i))) return false;
      if (!q) return true;
      return [x.ragione_sociale, x.piva, x.codice_integra, x.citta].some((t) => (t ?? '').toLowerCase().includes(q));
    });
  }, [clienti, valori.q, valori.fornitori, valori.subagenti]);
  // D-23: i numeri dei segmenti contano con gli altri filtri
  const nCon = cercati.filter((x) => x.agenzie > 0).length;
  const nSenza = cercati.filter((x) => x.agenzie === 0).length;
  const righe = cercati.filter((x) => (valori.vista === 'con' ? x.agenzie > 0 : valori.vista === 'senza' ? x.agenzie === 0 : true));
  const agenzieFiltrate = useMemo(() => {
    const fs = valoriAg.fornitori as string[], ss = valoriAg.subagenti as string[];
    const dc = valoriAg.da_confermare === 'da_confermare';
    return (dettaglio?.agenzie ?? []).filter((a) => (a.linea ?? 'rappresentanza') === linea && (!fs.length || fs.includes(a.mandante_id)) && (!ss.length || (a.subagente_id != null && ss.includes(a.subagente_id))) && (!dc || a.da_confermare));
  }, [dettaglio, valoriAg.fornitori, valoriAg.subagenti, valoriAg.da_confermare, linea]);
  // D-159: il filtro «Da confermare» compare solo se c'è almeno un'agenzia da confermare
  const nDaConfermare = useMemo(() => (dettaglio?.agenzie ?? []).filter((a) => (a.linea ?? 'rappresentanza') === linea && a.da_confermare).length, [dettaglio, linea]);

  const u = dettaglio;
  const chiudi = () => setFinestra(null);
  // D-172: conferma con casella per le operazioni senza ritorno
  const chiediGrave = (titolo: string, punti: ReactNode[], etichetta: string, etichettaCasella?: string) =>
    new Promise<boolean>((ok) => setFinestra(<ConfermaGrave titolo={titolo} punti={punti} etichettaCasella={etichettaCasella} etichetta={etichetta} onRisposta={(si) => { chiudi(); ok(si); }} />));

  const puoModificare = puo('dati.modifica');
  const sagome = useSagome(!clienti);

  async function eliminaAgenzia(x: Dettaglio, a: Agenzia) {
    if (!(await chiediGrave('Eliminare questa agenzia?',
      ['L’agenzia viene eliminata in modo definitivo.', 'Le pratiche già chiuse e i documenti la citano nello storico.'],
      'Elimina'))) return;
    const r = await api('clienti/' + x.id + '/agenzie/' + a.id, undefined, 'DELETE');
    if (!r.ok) { avviso(r.messaggio, true); return; }
    avviso('Agenzia eliminata');
    await caricaDettaglio(x.id);
  }

  async function confermaAgenzia(x: Dettaglio, a: Agenzia) {
    const r = await api('clienti/' + x.id + '/agenzie/' + a.id + '/conferma', {});
    if (!r.ok) { avviso(r.messaggio, true); return; }
    avviso('Agenzia confermata');
    await caricaDettaglio(x.id);
  }

  // D-234: codice del fornitore per una sede (proprio, o vuoto = torna a ereditare quello del cliente)
  function formCodiceSede(x: Dettaglio, sede: Sede) {
    const fornitori = new Map<string, string>();
    for (const a of x.agenzie) fornitori.set(a.mandante_id, a.fornitore ?? a.mandante_id);
    for (const k of sede.codici) fornitori.set(k.mandante_id, k.fornitore ?? k.mandante_id);
    const opzioni = [...fornitori.entries()].map(([value, label]) => ({ value, label: label || value }));
    const primo = sede.codici[0];
    setFinestra(
      <FormModal titolo={'Codice mandante · ' + (sede.ragione_sociale || TITOLO_SEDE[sede.tipo] || sede.tipo)}
        conferma="Salva" colonne={1}
        testo="Vuoto = la sede torna a usare il codice del cliente."
        campi={[
          { nome: 'mandante_id', etichetta: 'Mandante', tipo: 'select', valore: primo?.mandante_id ?? opzioni[0]?.value ?? '', opzioni },
          { nome: 'codice', etichetta: 'Codice', valore: primo?.proprio ? (primo.codice ?? '') : '' },
        ]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          const r = await api('clienti/' + x.id + '/sedi/' + sede.id + '/codice-fornitore', { mandante_id: Number(v.mandante_id), codice: (v.codice || '').trim() || null }, 'PUT');
          if (!r.ok) return r.messaggio;
          avviso('Codice salvato');
          await caricaDettaglio(x.id);
        }}
      />,
    );
  }

  // D-227: codice del fornitore per il cliente (sul suo soggetto), stessa finestra dei codici delle sedi
  function formCodiceCliente(x: Dettaglio) {
    const fornitori = new Map<string, string>();
    for (const a of x.agenzie) fornitori.set(a.mandante_id, a.fornitore ?? a.mandante_id);
    const opzioni = [...fornitori.entries()].map(([value, label]) => ({ value, label: label || value }));
    const prima = x.agenzie[0];
    setFinestra(
      <FormModal titolo={'Codice mandante · ' + (x.ragione_sociale ?? 'cliente')}
        conferma="Salva" colonne={1}
        testo="Vuoto = il cliente torna a usare il codice dell'archivio."
        campi={[
          { nome: 'mandante_id', etichetta: 'Mandante', tipo: 'select', valore: prima?.mandante_id ?? opzioni[0]?.value ?? '', opzioni },
          { nome: 'codice', etichetta: 'Codice', valore: prima?.codice_cliente_fornitore ?? '' },
        ]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          const r = await api('clienti/' + x.id + '/codice-fornitore', { mandante_id: Number(v.mandante_id), codice: (v.codice || '').trim() || null }, 'PUT');
          if (!r.ok) return r.messaggio;
          avviso('Codice salvato');
          await caricaDettaglio(x.id);
        }}
      />,
    );
  }

  const colonneClienti: Colonna<Cliente>[] = [
    { key: 'ragione_sociale', header: 'Cliente', grow: true, cell: (x) => <><b>{x.ragione_sociale ?? '—'}</b><span className="sec-riga">{[x.soggetto_codice, x.piva, x.codice_integra, x.citta].filter(Boolean).join(' · ')}</span></> },
    { key: 'agenzie', header: 'Agenzie', align: 'center', cell: (x) => String(x.agenzie) },
    { key: 'pratiche_aperte', header: 'Pratiche aperte', align: 'center', cell: (x) => String(x.pratiche_aperte) },
  ];

  // 17/11/2026: due colonne essenziali, i dettagli in seconda riga tenue (niente scorrimento di lato)
  const regolaAgenzia = (a: Agenzia) => (a.regola_mensile === 'prima' ? 'una fattura: la prima' : a.regola_mensile === 'piu_alta' ? 'una fattura: la più alta' : 'ogni fattura');
  const periodoAgenzia = (a: Agenzia) => (a.valido_dal === '2000-01-01' ? 'da sempre' : data(a.valido_dal)) + (a.valido_al ? ' → ' + data(a.valido_al) : ''); // D-158: 2000-01-01 = «da sempre» (import dal vecchio CRM)
  const colonneSedi: Colonna<Sede>[] = [
    { key: 'tipo', header: 'Tipo', cell: (x) => <Stato v={x.spedizione ? 'attesa' : 'neutro'}>{TITOLO_SEDE[x.tipo] ?? x.tipo}</Stato> },
    {
      key: 'indirizzo', header: 'Sede', grow: true,
      cell: (x) => <><b>{x.ragione_sociale || '—'}</b><span className="sec-riga">{[x.indirizzo, x.cap, x.citta, x.provincia].filter(Boolean).join(', ')}</span></>,
    },
    {
      key: 'codice', header: 'Codice mandante', grow: true, sortable: false,
      cell: (x) => x.codici.length === 0 ? <span className="testo-tenue">—</span> : (
        <span className="pila">
          {x.codici.map((k) => (
            <span key={k.mandante_id} className={k.proprio ? undefined : 'testo-tenue'}>
              {k.fornitore ?? 'Mandante'}: <b>{k.codice ?? '—'}</b>{k.proprio ? null : ' · ereditato'}
            </span>
          ))}
        </span>
      ),
    },
    { key: 'spedizione', header: 'Spedizione', align: 'center', cell: (x) => (x.spedizione ? <Stato v="ok">Sì</Stato> : null) },
    { key: 'abituale', header: '', sortable: false, cell: (x) => (x.abituale ? <Stato v="ok">Abituale</Stato> : null) },
  ];

  const colonneAgenzie: Colonna<Agenzia>[] = [
    {
      key: 'fornitore', header: 'Mandante', grow: true, cell: (a) => <>
        <b>{a.fornitore ? <Link href={'/mandanti/' + a.mandante_id}>{a.fornitore}</Link> : '—'}</b>
        {a.da_confermare && <Stato v="attesa">da confermare</Stato>}
        <span className="sec-riga">{[a.codice_cliente_fornitore ? 'codice ' + a.codice_cliente_fornitore : null, a.subagente ? 'seguito da ' + a.subagente : null].filter(Boolean).join(' · ')}</span>
      </>,
    },
    {
      key: 'condizioni', header: 'Condizioni', valore: (a) => a.sconto, classe: () => 'avvolgi', cell: (a) => <>
        <span>Sconto {a.sconto} %{a.pct_subagente !== null && <> · al subagente {a.pct_subagente} %</>}</span>
        <span className="sec-riga">{regolaAgenzia(a)} · {periodoAgenzia(a)}</span>
      </>,
    },
  ];

  const colonnePratiche: Colonna<Pratica>[] = [
    { key: 'numero_ordine', header: 'Pratica', cell: (p) => p.numero_ordine },
    { key: 'fornitore', header: 'Mandante', grow: true, cell: (p) => p.fornitore ?? '—' },
    { key: 'data_ordine', header: 'Data', cell: (p) => quando(p.data_ordine) },
    { key: 'importo_merce', header: 'Importo', tipo: 'euro', cell: (p) => (p.importo_merce === null ? '—' : euro(p.importo_merce)) },
    {
      key: 'stato', header: 'Stato', cell: (p) => {
        const s = ETICHETTA_PRATICA[p.stato];
        return <Stato v={s.v}>{s.testo}</Stato>;
      },
    },
  ];

  // filtri standard della scheda Pratiche (D-22): i conteggi dei segmenti valgono con gli altri filtri
  const praticheFiltrate = useMemo(() => {
    const tutte = pratiche ?? [];
    const q = String(valoriPr.q ?? '').trim().toLowerCase();
    const scelti = (valoriPr.fornitori as string[] | undefined) ?? [];
    const base = tutte.filter((p) => (!scelti.length || scelti.includes(p.mandante_id)) && (!q || p.numero_ordine.toLowerCase().includes(q)));
    const dentro = (p: Pratica, v: string) => (v === 'aperte' ? p.stato !== 'fatturata' : v === 'ritardo' ? p.stato === 'scaduta' : v === 'fatturate' ? p.stato === 'fatturata' : true);
    const conteggi = Object.fromEntries(['aperte', 'ritardo', 'fatturate', 'tutte'].map((v) => [v, base.filter((p) => dentro(p, v)).length]));
    return { righe: base.filter((p) => dentro(p, String(valoriPr.vista ?? 'aperte'))), conteggi, fornitori: [...new Set(tutte.map((p) => p.mandante_id))] };
  }, [pratiche, valoriPr]);

  const pagina = (corpo?: ReactNode) => (
    <Pagina titolo="Clienti" pieno azioni={[]} testa={<SelettoreLinea valore={linea} onChange={setLinea} />} sottotitolo="Anagrafica da Integra (sola lettura). Qui si gestiscono le agenzie (interscambio) del cliente per la linea scelta.">
      {corpo}
      {finestra}
    </Pagina>
  );

  const filtri = (
    <FilterBar valori={valori} onChange={setValori} caricando={sagome} campi={[
      { nome: 'vista', tipo: 'segmenti', opzioni: [
        { value: 'tutti', label: 'Tutti', n: clienti ? cercati.length : undefined },
        { value: 'con', label: 'Con agenzie', n: clienti ? nCon : undefined },
        { value: 'senza', label: 'Senza agenzie', n: clienti ? nSenza : undefined },
      ] },
      { nome: 'q', tipo: 'cerca', placeholder: 'Ragione sociale, P.IVA, codice' },
                      { nome: 'fornitori', tipo: 'ricerca', entita: mandante, multipla: true, placeholder: 'Tutti i mandanti', contesto: { linea } },
                      { nome: 'subagenti', tipo: 'ricerca', entita: subagente, multipla: true, placeholder: 'Tutti i subagenti' },
    ]} riepilogo />
  );

  if (!clienti) return pagina(errore
    ? <Pannello><div className="vuoto"><b>Clienti non caricati</b>{errore} <button type="button" className="btn sec piccolo" onClick={() => void carica()}>Riprova</button></div></Pannello>
    : sagome && <SagomaElenco classe="clienti-filtri" filtri={<>{filtri}<CercaInIntegra tipo="cliente" onImportato={async (id) => { await carica(); router.push('/clienti/' + id); }} /></>} larghezze="minmax(0,1.1fr) minmax(560px,1fr)" />);

  const azioni: Azione[] = [];

  return pagina(
    <div className="colonne riempi" style={{ '--colonne': 'minmax(0,1.1fr) minmax(560px,1fr)' } as CSSProperties}>
      <div className="pila riempi clienti-filtri">
        {filtri}
        <CercaInIntegra tipo="cliente" onImportato={async (id) => { await carica(); router.push('/clienti/' + id); }} />
        <div className="riempi">
          <DataTable righe={righe} filtro={JSON.stringify(valori)} colonne={colonneClienti} chiave={(x) => x.id} ordinamentoIniziale={{ key: 'ragione_sociale', dir: 'asc' }}
            rowClass={(x) => (x.id === u?.id ? 'selezionata' : '')} onRowClick={(x) => router.push('/clienti/' + x.id)}
            emptyText="Nessun cliente" emptyHint="Cambia la ricerca." memoria="clienti" />
        </div>
      </div>
      <Pannello titolo={u?.ragione_sociale ?? 'Cliente'} riempi azioni={azioni} info={<Informazioni titolo="Informazioni sul cliente">
        <ul>
          <li>Anagrafica da Integra (sola lettura).</li>
          <li>Qui si gestiscono le agenzie (interscambio) del cliente.</li>
          <li>Nelle agenzie codice cliente e subagente stanno sotto il fornitore; sconto, regola e periodo sotto «Condizioni».</li>
        </ul>
      </Informazioni>}>
        {u ? (
          <>
            <Dettagli inColonne voci={[
              { etichetta: 'Ragione sociale', valore: u.ragione_sociale ?? '—' },
              { etichetta: 'P.IVA', valore: u.piva ? <>{u.piva}<Copiabile valore={u.piva} /></> : '—' },
              { etichetta: 'Indirizzo', valore: [u.indirizzo, u.cap, u.citta, u.provincia].filter(Boolean).join(' ') || '—' },
              { etichetta: 'Email', valore: u.email ?? '—' },
              { etichetta: 'Codice soggetto', valore: u.soggetto_id ? <Link href={'/soggetti/' + u.soggetto_id}>{u.soggetto_codice ?? u.soggetto_id}</Link> : u.soggetto_codice ?? '—' },
              { etichetta: 'Codice Integra', valore: u.codice_integra ?? '—' },
            ]} />
            <Nota>Dati da Integra: l’anagrafica del cliente si corregge in Integra. Qui restano in sola lettura le agenzie (interscambio) del cliente.</Nota>
            <Schede riempi memoria={schedaParam ? undefined : 'clienti'} attiva={schedaParam ?? undefined} schede={[
              {
                id: 'agenzie', etichetta: 'Agenzie', contenuto: () => (
                  <div className="pila riempi">
                    {puoModificare && <div className="azioni-riga"><button type="button" className="btn primario piccolo"
                      onClick={() => setFinestra(<FormAgenzia cliente={{ id: u.id, nome: u.ragione_sociale }} linea={linea} onSalvata={async () => { await carica(); await caricaDettaglio(u.id); }} onChiudi={chiudi} />)}>
                      <Icona nome="piu" /> Aggiungi agenzia</button></div>}
                    <FilterBar valori={valoriAg} onChange={setValoriAg} riepilogo campi={[
                      ...(nDaConfermare > 0 ? [{ nome: 'da_confermare', tipo: 'segmenti' as const, opzioni: [
                        { value: 'tutte', label: 'Tutte' },
                        { value: 'da_confermare', label: 'Da confermare', n: nDaConfermare },
                      ] }] : []),
      { nome: 'fornitori', tipo: 'ricerca', entita: mandante, multipla: true, placeholder: 'Tutti i mandanti', contesto: { linea } },
                      { nome: 'subagenti', tipo: 'ricerca', entita: subagente, multipla: true, placeholder: 'Tutti i subagenti' },
                    ]} />
                    <div className="riempi">
                      <DataTable righe={agenzieFiltrate} filtro={JSON.stringify(valoriAg)} colonne={[...colonneAgenzie, ...(puoModificare ? [{
                        key: 'azioni', header: '', align: 'center' as const, sortable: false,
                        cell: (a: Agenzia) => (
                          <AzioniRiga azioni={AZIONI_AGENZIA} oggetto={'l’agenzia ' + (a.fornitore ?? '')}
                            riga={[
                              ...(a.da_confermare ? [{ nome: 'conferma', onClick: () => void confermaAgenzia(u, a) }] : []),
                              { nome: 'modifica', onClick: () => setFinestra(<FormAgenzia cliente={{ id: u.id, nome: u.ragione_sociale }} agenzia={a} linea={a.linea ?? linea} onSalvata={async () => { await caricaDettaglio(u.id); }} onChiudi={chiudi} />) },
                              { nome: 'elimina', onClick: () => void eliminaAgenzia(u, a) },
                            ]} />
                        ),
                      }] : [])]} chiave={(a) => a.id} emptyText="Nessuna agenzia" memoria="clienti-agenzie" />
                    </div>
                  </div>
                ),
              },
              {
                id: 'sedi', etichetta: 'Sedi', conta: sedi?.length, info: <Informazioni titolo="Informazioni sulle sedi">
                  <ul>
                    <li>Una sede è un indirizzo di consegna o di fatturazione del cliente; l’indirizzo sta sul soggetto della sede (D-224).</li>
                    <li>«Spedizione» dice se è un indirizzo dove si consegna la merce.</li>
                  </ul>
                </Informazioni>,
                contenuto: () => (
                  <div className="pila riempi">
                    {puoModificare && <div className="azioni-riga">
                      <button type="button" className="btn primario piccolo" onClick={() => formCodiceCliente(u!)}>
                        <Icona nome="matita" /> Codice del cliente
                      </button>
                      <span className="testo-tenue">Vuoto = torna al codice dell'archivio; le sedi senza codice proprio lo ereditano (D-227).</span>
                    </div>}
                    <div className="riempi">
                      <DataTable compatta righe={sedi ?? []} colonne={[...colonneSedi, ...(puoModificare ? [{
                        key: 'azioni', header: '', align: 'center' as const, sortable: false,
                        cell: (x: Sede) => (
                          <AzioniRiga azioni={[{ nome: 'modifica', icona: 'matita', etichetta: 'Codice mandante', variante: 'primario' }]}
                            oggetto={'il codice della sede ' + (x.ragione_sociale ?? '')}
                            riga={[{ nome: 'modifica', onClick: () => formCodiceSede(u!, x) }]} />
                        ),
                      }] : [])]} chiave={(x) => x.id} caricando={!sedi}
                        ordinamentoIniziale={{ key: 'tipo', dir: 'asc' }} emptyText="Nessuna sede" emptyHint="Il cliente non ha indirizzi di consegna o di fatturazione diversi dalla sede principale." />
                    </div>
                  </div>
                ),
              },
              {
                id: 'pratiche', etichetta: 'Pratiche', contenuto: () => (
                  <div className="pila riempi">
                    <FilterBar valori={valoriPr} onChange={setValoriPr} riepilogo caricando={!pratiche} campi={[
                      {
                        nome: 'vista', tipo: 'segmenti', etichetta: 'Stato', opzioni: [
                          { value: 'aperte', label: 'Aperte', n: praticheFiltrate.conteggi.aperte },
                          { value: 'ritardo', label: 'In ritardo', n: praticheFiltrate.conteggi.ritardo },
                          { value: 'fatturate', label: 'Fatturate', n: praticheFiltrate.conteggi.fatturate },
                          { value: 'tutte', label: 'Tutte', n: praticheFiltrate.conteggi.tutte },
                        ],
                      },
                      { nome: 'fornitori', tipo: 'ricerca', entita: mandante, multipla: true, etichetta: 'Mandante', placeholder: 'Tutti i mandanti', contesto: { limita: praticheFiltrate.fornitori, linea } },
                      { nome: 'q', tipo: 'cerca', etichetta: 'Numero', placeholder: 'Numero' },
                    ]} />
                    <div className="riempi">
                      <DataTable righe={praticheFiltrate.righe} colonne={colonnePratiche} chiave={(p) => p.id} caricando={!pratiche}
                        filtro={JSON.stringify(valoriPr)} memoria="clienti-pratiche" emptyText="Nessuna pratica" emptyHint="Prova a togliere il filtro." />
                    </div>
                  </div>
                ),
              },
              { id: 'storico', etichetta: 'Storico', contenuto: () => <StoricoTab righe={u.storico} /> },
            ]} />
          </>
        ) : <SagomaCorpo />}
      </Pannello>
    </div>,
  );
}