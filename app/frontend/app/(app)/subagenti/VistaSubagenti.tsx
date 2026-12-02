'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { CampoProps } from '@/componenti/Campo';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { FilterBar, type Valori } from '@/componenti/FilterBar';
import { Elenco } from '@/componenti/Flussi';
import { FormModal } from '@/componenti/FormModal';
import { Modale } from '@/componenti/Modale';
import { ConfermaGrave } from '@/componenti/ConfermaGrave';
import { SelettoreLinea, useLinea } from '@/componenti/Linea';
import { Nota, Pagina, Pannello, indirizzoCorretto, type Azione } from '@/componenti/Pagina';
import { avviso, Dettagli, Informazioni, Stato } from '@/componenti/Piccoli';
import { Sagoma, SagomaCorpo, SagomaElenco, useSagome } from '@/componenti/Sagoma';
import { Schede } from '@/componenti/Schede';
import { usePuo } from '@/componenti/Utente';
import { useImprevisti } from '@/componenti/Imprevisti';
import { api } from '@/lib/api';
import { mandante } from '@/lib/entita';
import { useMemoria } from '@/lib/memoria';
import { data as dataIt, oggi, pct } from '@/lib/formati';

// D-225: i subagenti sono gli agenti di Integra, in sola lettura. Niente più creazione/modifica a
// mano di nome, codice o email: arrivano dalla sincronizzazione; restano del CRM le eccezioni personali.

interface Subagente {
  id: string;
  codice: string;
  agente_padre_id: string | null;
  agente_padre_codice: string | null;
  soggetto_codice: string | null;
  nome: string;
  email: string | null;
  attivo: boolean;
}

// Eccezioni personali con periodo proprio (§4.2.3, §5.2, D-51): non sono legate a una versione
// delle percentuali e non si copiano.
interface Eccezione {
  id: string;
  subagente_id: string;
  subagente: string;
  mandante_id: string;
  fornitore: string | null;
  sconto_min: number;
  pct_personale: number;
  pct_standard: number | null;
  valido_dal: string;
  valido_al: string | null;
  modificabile: boolean;
}
interface Percentuali {
  versioni: { in_vigore: boolean; scaglioni: { sconto_min: number }[] }[];
}
interface FormEccezione {
  riga: Eccezione | null;
  mandante_id: string;
  scaglioni: number[];
}

const VISTE: Record<string, (x: Subagente) => boolean> = { attivi: (x) => x.attivo, disattivati: (x) => !x.attivo, tutti: () => true };
// D-225: 030 è la direzione (Decobrands stessa), non un subagente da pagare.
const DIREZIONE = '030';
const nomeAgente = (x: Subagente) => (x.codice === DIREZIONE ? 'Direzione Decobrands' : x.nome);
const nomePadre = (codice: string | null) => (codice === DIREZIONE ? 'Direzione Decobrands' : codice);

export function VistaSubagenti({ idSel }: { idSel?: string }) {
  const puo = usePuo();
  const { chiedi } = useImprevisti();
  const router = useRouter();
  const [linea, setLinea] = useLinea();
  const [subagenti, setSubagenti] = useState<Subagente[] | null>(null);
  const [eccezioni, setEccezioni] = useState<Eccezione[] | null>(null);
  const [valori, setValori] = useMemoria<Valori>('filtri', { vista: 'attivi', q: '' });
  const [finestra, setFinestra] = useState<ReactNode>(null);
  const [bozzaEccezione, setBozzaEccezione] = useState<FormEccezione | null>(null);
  const [errore, setErrore] = useState('');
  const sagome = useSagome(!subagenti);

  const carica = useCallback(async () => {
    const r = await api<Subagente[]>('subagenti');
    if (r.ok) { setSubagenti(r.dati); setErrore(''); } else if (!subagenti) setErrore(r.messaggio); else avviso(r.messaggio, true);
  }, [subagenti]);

  useEffect(() => {
    void carica();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!subagenti || subagenti.length === 0) return;
    const id = idSel ?? subagenti[0].id;
    if (!idSel) { indirizzoCorretto('/subagenti/' + id); router.replace('/subagenti/' + id); }
  }, [subagenti, idSel, router]);

  const cercati = useMemo(() => {
    const q = String(valori.q ?? '').toLowerCase();
    return (subagenti ?? []).filter((x) => !q || [x.nome, x.codice, x.agente_padre_codice ?? '', x.email ?? ''].some((t) => t.toLowerCase().includes(q)));
  }, [subagenti, valori.q]);
  const righe = useMemo(() => cercati.filter(VISTE[String(valori.vista ?? 'attivi')]), [cercati, valori.vista]);

  const chiudi = () => setFinestra(null);
  const chiediGrave = (titolo: string, punti: ReactNode[], etichetta: string, etichettaCasella?: string) =>
    new Promise<boolean>((ok) => setFinestra(<ConfermaGrave titolo={titolo} punti={punti} etichettaCasella={etichettaCasella} etichetta={etichetta} onRisposta={(si) => { chiudi(); ok(si); }} />));

  const u = subagenti?.find((x) => x.id === idSel) ?? subagenti?.[0] ?? null;
  const puoCondizioni = puo('dati.condizioni');

  const caricaEccezioni = useCallback(async (id: string) => {
    const r = await api<Eccezione[]>('eccezioni?subagente_id=' + id + '&linea=' + linea);
    if (r.ok) setEccezioni(r.dati); else avviso(r.messaggio, true);
  }, [linea]);

  useEffect(() => {
    setEccezioni(null);
    if (u) void caricaEccezioni(u.id);
  }, [u?.id, linea]); // eslint-disable-line react-hooks/exhaustive-deps -- al cambio di subagente o di linea

  /* ---------- Eccezioni personali del subagente (D-26, D-51) ---------- */

  function periodo(e: Eccezione) {
    return 'dal ' + dataIt(e.valido_dal) + (e.valido_al ? ' al ' + dataIt(e.valido_al) : '');
  }

  async function cambiaFornitore(id: string) {
    setBozzaEccezione((b) => b ? { ...b, mandante_id: id, scaglioni: [] } : b);
    if (!id) return;
    const r = await api<Percentuali>('mandanti/' + id + '/percentuali?linea=' + linea);
    if (!r.ok) { avviso(r.messaggio, true); return; }
    const versione = r.dati.versioni.find((v) => v.in_vigore) ?? r.dati.versioni[0];
    const scaglioni = [...new Set((versione?.scaglioni ?? []).map((s) => s.sconto_min))].sort((a, b) => a - b);
    setBozzaEccezione((b) => b && b.mandante_id === id ? { ...b, scaglioni } : b);
  }

  function nuovaEccezione() {
    setBozzaEccezione({ riga: null, mandante_id: '', scaglioni: [] });
  }

  function modificaEccezione(e: Eccezione) {
    setBozzaEccezione({ riga: e, mandante_id: e.mandante_id, scaglioni: [e.sconto_min] });
  }

  function campiEccezione(b: FormEccezione): CampoProps[] {
    if (b.riga) {
      return [
        { nome: 'pct_personale', etichetta: 'Al subagente %', valore: String(b.riga.pct_personale), aiuto: 'Da 0 a 100.' },
        { nome: 'valido_dal', etichetta: 'Dal', tipo: 'data', valore: b.riga.valido_dal },
      ];
    }
    return [
      { nome: 'mandante_id', etichetta: 'Mandante', tipo: 'ricerca', entita: mandante, valore: b.mandante_id, largo: true, contesto: { linea }, onCambia: (v) => void cambiaFornitore(v) },
      {
        nome: 'sconto', etichetta: 'Sconto al cliente %', tipo: 'select',
        valore: b.scaglioni.length === 1 ? String(b.scaglioni[0]) : '',
        opzioni: [{ value: '', label: b.scaglioni.length ? 'Scegli lo sconto' : 'Scegli prima il mandante' }, ...b.scaglioni.map((s) => ({ value: String(s), label: pct(s) }))],
      },
      { nome: 'pct_personale', etichetta: 'Al subagente %', valore: '', aiuto: 'Da 0 a 100; 0 = nessuna provvigione su questo sconto.' },
      { nome: 'valido_dal', etichetta: 'Dal', tipo: 'data', valore: oggi() },
    ];
  }

  async function salvaEccezione(v: Record<string, string>) {
    const b = bozzaEccezione;
    if (!b || !u) return;
    if (v.pct_personale === '') return 'Indica la percentuale al subagente.';
    if (!v.valido_dal) return 'Indica il giorno da cui vale.';
    if (b.riga) {
      const r = await api<Eccezione & { registro_id?: string }>('eccezioni/' + b.riga.id, { pct_personale: Number(v.pct_personale), valido_dal: v.valido_dal, linea }, 'PUT');
      if (!r.ok) return r.messaggio;
      avviso('Eccezione salvata');
      if (r.dati.registro_id) chiedi(r.dati.registro_id, 'subagente', u.id); // D-254 §19
    } else {
      if (!v.mandante_id) return 'Scegli il mandante dall’elenco.';
      if (!v.sconto) return 'Scegli lo sconto.';
      const r = await api<Eccezione & { registro_id?: string }>('eccezioni', {
        subagente_id: Number(u.id), mandante_id: Number(v.mandante_id), sconto_min: Number(v.sconto),
        pct_personale: Number(v.pct_personale), valido_dal: v.valido_dal, linea,
      });
      if (!r.ok) return r.messaggio;
      avviso('Eccezione aggiunta');
      if (r.dati.registro_id) chiedi(r.dati.registro_id, 'subagente', u.id); // D-254 §19
    }
    setBozzaEccezione(null);
    await caricaEccezioni(u.id);
    return undefined;
  }

  function apriEccezione(e: Eccezione) {
    setFinestra(
      <Modale titolo={'Eccezione · ' + (u ? nomeAgente(u) : '')} onChiudi={chiudi}
        piede={<>
          <button type="button" className="btn sec" onClick={chiudi}>Chiudi</button>
          {puoCondizioni && <>
            <button type="button" className="btn sec" onClick={() => { chiudi(); cambiaPercentuale(e); }}>Cambia la %</button>
            <button type="button" className="btn sec" onClick={() => { chiudi(); termina(e); }}>Termina</button>
            {e.modificabile && <button type="button" className="btn sec" onClick={() => { chiudi(); modificaEccezione(e); }}>Modifica</button>}
            {e.modificabile && <button type="button" className="btn pericolo" onClick={() => { chiudi(); void eliminaEccezione(e); }}>Elimina</button>}
          </>}
        </>}>
        <Dettagli inColonne voci={[
          { etichetta: 'Mandante', valore: <Link href={'/mandanti/' + e.mandante_id}>{e.fornitore ?? '—'}</Link> },
          { etichetta: 'Sconto al cliente', valore: pct(e.sconto_min) },
          { etichetta: 'Al subagente', valore: pct(e.pct_personale) },
          { etichetta: 'Percentuale standard', valore: e.pct_standard == null ? '—' : pct(e.pct_standard) },
          { etichetta: 'Periodo', valore: periodo(e) },
        ]} />
        {!e.modificabile && <Nota>Questa eccezione è già usata in un periodo chiuso: si può cambiare la percentuale o terminarla da una data successiva, ma non correggerla né eliminarla.</Nota>}
      </Modale>,
    );
  }

  function cambiaPercentuale(e: Eccezione) {
    setFinestra(
      <FormModal titolo="Cambia la percentuale" conferma="Cambia" colonne={2}
        testo="Dal giorno indicato la vecchia eccezione finisce e ne comincia una nuova con la percentuale scelta."
        campi={[
          { nome: 'pct_personale', etichetta: 'Nuova % al subagente', valore: '' },
          { nome: 'dal', etichetta: 'Dal', tipo: 'data', valore: oggi() },
        ]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          if (!v.pct_personale) return 'Indica la nuova percentuale.';
          if (!v.dal) return 'Indica il giorno del cambio.';
          const r = await api<{ registro_id?: string }>('eccezioni/' + e.id + '/cambia', { pct_personale: Number(v.pct_personale), dal: v.dal, linea });
          if (!r.ok) return r.messaggio;
          avviso('Percentuale cambiata');
          if (r.dati?.registro_id && u) chiedi(r.dati.registro_id, 'subagente', u.id); // D-254 §19
          if (u) await caricaEccezioni(u.id);
        }}
      />,
    );
  }

  function termina(e: Eccezione) {
    setFinestra(
      <FormModal titolo="Termina l’eccezione" conferma="Termina" colonne={2}
        testo="Dal giorno indicato l’eccezione non vale più e torna la percentuale standard dello scaglione (quel giorno è escluso)."
        campi={[{ nome: 'al', etichetta: 'Primo giorno senza l’eccezione', tipo: 'data', valore: oggi() }]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          if (!v.al) return 'Indica il giorno.';
          const r = await api<{ registro_id?: string }>('eccezioni/' + e.id + '/termina', { al: v.al, linea });
          if (!r.ok) return r.messaggio;
          avviso('Eccezione terminata');
          if (r.dati?.registro_id && u) chiedi(r.dati.registro_id, 'subagente', u.id); // D-254 §19
          if (u) await caricaEccezioni(u.id);
        }}
      />,
    );
  }

  async function eliminaEccezione(e: Eccezione) {
    if (!(await chiediGrave('Eliminare l’eccezione?',
      ['L’eccezione viene eliminata in modo definitivo.', 'Torna a valere la percentuale standard dello scaglione.'],
      'Elimina'))) return;
    const r = await api('eccezioni/' + e.id, undefined, 'DELETE');
    if (!r.ok) { avviso(r.messaggio, true); return; }
    avviso('Eccezione eliminata');
    if (r.registro_id && u) chiedi(r.registro_id, 'subagente', u.id); // D-254 §19 (X-Registro-Id)
    if (u) await caricaEccezioni(u.id);
  }

  function tabEccezioni() {
    if (!u) return null;
    if (eccezioni === null) return <div className="pila riempi" aria-busy="true">
      <div className="strumenti-scheda"><h3>Eccezioni personali</h3></div>
      <div className="pila">{Array.from({ length: 4 }, (_, i) => <Sagoma key={i} larghezza="100%" altezza={34} />)}</div>
    </div>;
    const voci = [...(eccezioni ?? [])].sort((a, b) => b.valido_dal.localeCompare(a.valido_dal)).map((e) => {
      const finita = !!e.valido_al && e.valido_al <= oggi();
      return {
        testo: <span className={finita ? 'testo-tenue' : undefined}><b>{e.fornitore ?? '—'}</b>, sconto {pct(e.sconto_min)} <span className="testo-tenue">· {periodo(e)}</span></span>,
        destra: <>{pct(e.pct_personale)} <span className="testo-tenue">invece di {e.pct_standard == null ? '—' : pct(e.pct_standard)}</span></>,
        onClick: puoCondizioni ? () => apriEccezione(e) : undefined,
        titolo: puoCondizioni ? 'Apri l’eccezione' : undefined,
      };
    });
    return (
      <div className="pila riempi">
        <div className="strumenti-scheda">
          <h3>Eccezioni personali</h3>
          <span className="spazio" />
          {puoCondizioni && <button type="button" className="btn sec piccolo" onClick={nuovaEccezione}>Aggiungi eccezione</button>}
        </div>
        <div className="riempi">
          <Elenco voci={voci} vuoto="Nessuna: valgono le percentuali standard dei mandanti." />
        </div>
      </div>
    );
  }

  const colonne: Colonna<Subagente>[] = [
    { key: 'nome', header: 'Subagente', grow: true, cell: (x) => <><b>{nomeAgente(x)}</b>{x.attivo === false && <> <Stato v="neutro">non attivo</Stato></>}<span className="sec-riga">{[x.soggetto_codice, x.codice, x.email].filter(Boolean).join(' · ')}</span></> },
    { key: 'agente_padre', header: 'Padre', valore: (x) => x.agente_padre_codice ?? '', cell: (x) => nomePadre(x.agente_padre_codice) ?? <span className="testo-tenue">—</span> },
    { key: 'stato', header: 'Stato', valore: (x) => (x.attivo ? 'Attivo' : 'Non attivo'), cell: (x) => x.attivo ? <Stato v="ok">Attivo</Stato> : <Stato v="neutro">Non attivo</Stato> },
  ];

  const azioni: Azione[] = [];

  const filtri = (
    <FilterBar valori={valori} onChange={setValori} caricando={sagome} campi={[
      { nome: 'q', tipo: 'cerca', placeholder: 'Nome, codice o email' },
      { nome: 'vista', tipo: 'segmenti', opzioni: [
        { value: 'attivi', label: 'Attivi', n: subagenti ? cercati.filter(VISTE.attivi).length : undefined },
        { value: 'disattivati', label: 'Disattivati', n: subagenti ? cercati.filter(VISTE.disattivati).length : undefined },
        { value: 'tutti', label: 'Tutti', n: subagenti ? cercati.length : undefined },
      ] },
    ]} />
  );

  if (!subagenti) {
    return (
      <Pagina titolo="Subagenti" pieno testa={<SelettoreLinea valore={linea} onChange={setLinea} />}>
        {errore
          ? <Pannello><div className="vuoto"><b>Subagenti non caricati</b>{errore} <button type="button" className="btn sec piccolo" onClick={() => void carica()}>Riprova</button></div></Pannello>
          : sagome && <SagomaElenco larghezze="minmax(0,1.15fr) minmax(560px,1fr)" filtri={filtri} />}
        {finestra}
      </Pagina>
    );
  }

  const pagina = (corpo?: ReactNode) => (
    <Pagina titolo="Subagenti" pieno testa={<SelettoreLinea valore={linea} onChange={setLinea} />}
      sottotitolo="Gli agenti di Integra che seguono i clienti. I dati anagrafici vengono da Integra, qui si leggono soltanto.">
      {corpo}
      {finestra}
      {bozzaEccezione && u && (
        <FormModal titolo={(bozzaEccezione.riga ? 'Modifica l’eccezione · ' : 'Nuova eccezione · ') + (u ? nomeAgente(u) : '')}
          testo="La percentuale personale vale al posto di quella dello scaglione, nei giorni del periodo indicato."
          conferma={bozzaEccezione.riga ? 'Salva' : 'Aggiungi eccezione'} colonne={2}
          campi={campiEccezione(bozzaEccezione)} onChiudi={() => setBozzaEccezione(null)} onConferma={salvaEccezione} />
      )}
    </Pagina>
  );

  function datiSubagente() {
    if (!u) return null;
    return (
      <>
        <Dettagli inColonne voci={[
          { etichetta: 'Codice soggetto', valore: u.soggetto_codice ?? '—' },
          { etichetta: 'Codice Integra', valore: u.codice },
          { etichetta: 'Nome', valore: nomeAgente(u) },
          { etichetta: 'Email', valore: u.email ?? '—' },
          { etichetta: 'Padre', valore: nomePadre(u.agente_padre_codice) ?? '—' },
          { etichetta: 'Stato', valore: u.attivo ? <Stato v="ok">Attivo</Stato> : <Stato v="neutro">Non attivo</Stato> },
        ]} />
        <Nota>Dati da Integra: si modificano in Integra e arrivano con la sincronizzazione.</Nota>
      </>
    );
  }

  return pagina(
    <div className="colonne riempi" style={{ '--colonne': 'minmax(0,1.15fr) minmax(560px,1fr)' } as CSSProperties}>
      <div className="pila riempi">
        {filtri}
        <div className="riempi">
          <DataTable righe={righe} filtro={String(valori.q ?? '') + '|' + String(valori.vista ?? '')} colonne={colonne} chiave={(x) => x.id} ordinamentoIniziale={{ key: 'nome', dir: 'asc' }}
            rowClass={(x) => (x.id === u?.id ? 'selezionata' : '')} onRowClick={(x) => router.push('/subagenti/' + x.id)}
            emptyText="Nessun subagente" emptyHint="Cambia la ricerca o il filtro." memoria="subagenti" />
        </div>
      </div>
      <Pannello titolo={u ? nomeAgente(u) : 'Subagente'} riempi azioni={azioni}>
        {u ? <Schede riempi memoria="subagenti" schede={[
          { id: 'dati', etichetta: 'Dati', contenuto: datiSubagente },
          {
            id: 'eccezioni', etichetta: 'Eccezioni personali', conta: eccezioni?.length, contenuto: tabEccezioni,
            info: <Informazioni titolo="Informazioni sulle eccezioni personali">
              <ul>
                <li>La percentuale personale vale al posto di quella dello scaglione, nei giorni del suo periodo.</li>
                <li>Non è legata a una versione delle percentuali: con le versioni nuove continua da sola.</li>
                <li>Un cambio o una fine valgono da una data dopo l’ultima chiusura del mandante.</li>
              </ul>
            </Informazioni>,
          },
        ]} /> : <SagomaCorpo />}
      </Pannello>
    </div>,
  );
}
