'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Campo } from '@/componenti/Campo';
import { DataTable, type Colonna } from '@/componenti/DataTable';
import { Cerniera, type GruppoCerniera, type RigaCerniera } from '@/componenti/Flussi';
import { FormModal } from '@/componenti/FormModal';
import { Modale } from '@/componenti/Modale';
import { ConfermaGrave } from '@/componenti/ConfermaGrave';
import { Icona } from '@/componenti/Icona';
import { LINEE } from '@/componenti/Linea';
import { Nota, Pagina, Pannello } from '@/componenti/Pagina';
import { PdfEvidenziato } from '@/componenti/PdfEvidenziato';
import { avviso, Dettagli, Stato, type Variante } from '@/componenti/Piccoli';
import { Sagoma, useSagome } from '@/componenti/Sagoma';
import { usePuo, useUtente } from '@/componenti/Utente';
import { useImprevisti } from '@/componenti/Imprevisti';
import { api } from '@/lib/api';
import { documentoFornitore } from '@/lib/entita';
import { data, euro, euroSegno, pct } from '@/lib/formati';

// Dettaglio del bollettino a cerniera (F3-A2, §7.7): righe del fornitore contro il nostro calcolo,
// gruppi Da decidere · Decise · Quadrano · Incassi, decisioni (D-49, D-56), abbinamento a mano e
// chiusura (D-51). Il server dà numeri e scelte (V12); qui si compone e si mandano solo le scelte.

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const CATEG: Record<string, string> = {
  differenza: 'importo diverso', mancante: 'manca nel bollettino', sconosciuta: 'non è fra le nostre pratiche',
  storno: 'storno: il cliente non ha pagato', riaccredito: 'riaccredito: il cliente ha pagato',
  attesa_incasso: 'non ancora pagata dal cliente', pagata_dopo: 'pagata dopo',
};
const TIPI: Record<string, string> = {
  ordine: 'Ordine', conferma: 'Conferma', proforma: 'Proforma', fattura: 'Fattura',
  nota_credito: 'Nota di credito', pagamento: 'Pagamento', altro: 'Documento', bollettino: 'Bollettino',
};

interface Lato { imponibile: number; pct: number | null; pct_nominale?: number | null; importo: number }

/** Dettaglio del lato «noi»: percentuale nominale + quota (D-201 §19). */
const dettNoi = (l: Lato, quota: number | null) =>
  l.pct_nominale != null
    ? pct(l.pct_nominale) + ' di ' + euro(l.imponibile) + (quota != null ? ' · quota ' + pct(quota) : '')
    : l.pct != null ? pct(l.pct) + ' di ' + euro(l.imponibile) : euro(l.imponibile);

interface Riga {
  id: string | null; documento_id: string | null; numero: string; data: string | null; tipo: string | null;
  pratica_id: string | null; cliente_id: string | null; cliente: string | null;
  categoria: string; gruppo: 'da_decidere' | 'decise' | 'quadrano' | 'incassi';
  loro: Lato | null; noi: Lato | null; differenza: number | null;
  aperta: boolean; incasso: boolean; pagamento: boolean; giorni: number | null;
  pagata_in: { id: string; mese: number; anno: number } | null;
  decisione: { esito: 'accettato' | 'contestato' | 'attendere'; motivo: string | null; da: string | null; da_nome?: string | null; il: string | null } | null;
  scelte: string[];
  // D-201 §19: il dettaglio delle righe del bollettino (gruppo) e la quota pagata
  righe: { id: string | null; importo: number; pct: number | null; quota: number | null }[];
  quota: number | null; quote_diverse: boolean;
}
interface Dettaglio {
  id: string; mandante_id: string; fornitore: string; maturazione: string; mese: number; anno: number;
  linea: string; // D-226 §19: il bollettino è di una linea sola, mostrata in sola lettura
  stato: string; badge: string; ricevuto: string; chiuso_il: string | null; chiuso_da: string | null; note: string | null;
  file: { arrivo_id: string; nome: string } | null; modificabile: boolean;
  righe_fornitore: number; // le righe vere del bollettino (dal PDF o inserite), non quelle del confronto
  righe: Riga[];
  totali: { riconosciuto: number; calcolato: number; differenza: number; aperte: number; contestate: number };
  azione: { tipo: 'decidi' | 'contesta' | 'verifica' | 'importa' | 'chiuso'; testo: string };
}

/** Quello che il sistema ha letto dal PDF del bollettino (GET /api/documenti/:id), in sola lettura. */
interface Letto {
  letto_il: string | null; // D-262: distingue «non ancora letto» da «letto senza righe»
  testata: {
    tipo: string | null; numero: string | null; data: string | null; fornitore: string | null;
    cliente: string | null; mese: number | null; anno: number | null; importo: number | null;
  };
  righe: {
    i: number; numero_fattura: string | null; data_fattura: string | null; importo: number | null;
    provvigione: number | null; quota_pagata: number | null; spesa?: boolean | null;
  }[];
}

const COLONNE_LETTE: Colonna<Letto['righe'][number]>[] = [
  { key: 'numero_fattura', header: 'Fattura', cell: (x) => <b>{x.numero_fattura || '—'}</b> },
  { key: 'data_fattura', header: 'Data', valore: (x) => x.data_fattura, cell: (x) => (x.data_fattura ? data(x.data_fattura) : '—') },
  { key: 'importo', header: 'Importo', align: 'right', valore: (x) => x.importo, cell: (x) => (x.importo == null ? '—' : euro(x.importo)) },
  { key: 'provvigione', header: 'Provvigione', align: 'right', valore: (x) => x.provvigione, cell: (x) => (x.provvigione == null ? '—' : euro(x.provvigione)) },
  { key: 'quota_pagata', header: 'Quota pagata', align: 'right', valore: (x) => x.quota_pagata, cell: (x) => (x.quota_pagata == null ? '—' : pct(x.quota_pagata)) },
  { key: 'spesa', header: 'Spesa', cell: (x) => (x.spesa ? 'Sì' : ''), sortable: false },
];

export function VistaBollettino({ id }: { id: string }) {
  const puo = usePuo();
  const io = useUtente();
  const router = useRouter();
  const { chiedi, segnala } = useImprevisti();
  const [d, setD] = useState<Dettaglio | null>(null);
  const [errore, setErrore] = useState('');
  const [finestra, setFinestra] = useState<ReactNode>(null);
  const [bozza, setBozza] = useState<{ oggetto: string; testo: string } | null>(null);
  const [importando, setImportando] = useState(false);
  const puoModifica = puo('provvigioni.modifica');
  // D-261 §19: la cancellazione è dell'amministratore e del superutente (operazione grave)
  const puoCancella = puoModifica && (io.ruolo === 'amministratore' || io.ruolo === 'superutente');
  const sagome = useSagome(!d);

  const carica = useCallback(async () => {
    const r = await api<Dettaglio>('bollettini/' + id);
    if (r.ok) { setD(r.dati); setErrore(''); } else setErrore(r.messaggio);
  }, [id]);
  useEffect(() => { void carica(); }, [carica]);

  const chiudi = () => setFinestra(null);
  const salvato = (x: Dettaglio & { registro_id?: string }, testo: string) => { setD(x); avviso(testo); chiudi(); if (x.registro_id) chiedi(x.registro_id, 'bollettino', id); };

  if (!d) {
    return (
      <Pagina titolo="Bollettino" pieno>
        {errore
          ? <Pannello>
            <div className="vuoto"><b>Bollettino non caricato</b>{errore}
              <button type="button" className="btn sec piccolo" onClick={() => void carica()}>Riprova</button>
            </div>
          </Pannello>
          : sagome && (
            <div className="pila" aria-busy="true" style={{ flex: '1 1 auto', minHeight: 0 }}>
              <Sagoma larghezza="100%" altezza={44} />
              <div className="colonne riempi" style={{ '--colonne': 'minmax(300px, 0.8fr) minmax(0, 1.9fr)' } as React.CSSProperties}>
                <Pannello riempi><Sagoma larghezza="100%" altezza={420} /></Pannello>
                <div className="pila">
                  <Sagoma larghezza="100%" altezza={72} />
                  {Array.from({ length: 4 }, (_, i) => <Sagoma key={i} larghezza="100%" altezza={64} />)}
                </div>
              </div>
            </div>
          )}
      </Pagina>
    );
  }

  const modificabile = d.modificabile && puoModifica;
  const bollettinoId = d.id;
  const fornitoreId = d.mandante_id;
  const conMancanti = d.righe.some((x) => x.categoria === 'mancante' || x.categoria === 'sconosciuta');
  const meseBollettino = `${d.anno}-${String(d.mese).padStart(2, '0')}`;
  const nomeMese = MESI[d.mese - 1];
  const annoBollettino = d.anno;
  const statoBollettino = d.stato;

  const percorso = (x: Riga) => x.categoria === 'mancante'
    ? `bollettini/${d.id}/documenti/${x.documento_id}/decisione`
    : `bollettini/${d.id}/righe/${x.id}/decisione`;

  function decidi(x: Riga) {
    const esito = x.categoria === 'mancante' ? 'attendere' : 'accettato';
    apriDecisione(x, esito);
  }

  function apriDecisione(x: Riga, esito: 'accettato' | 'contestato' | 'attendere') {
    const T = {
      accettato: [`Accetta l’importo di ${x.numero}`, 'Registriamo il loro importo come corretto. Al subagente resta la provvigione calcolata sull’imponibile.', 'Conferma'],
      contestato: [`Contesta la riga ${x.numero}`, 'La riga finirà nella contestazione da inviare al mandante.', 'Contesta'],
      attendere: [`Attendi il prossimo bollettino`, 'Il documento non c’è in questo bollettino: lo aspettiamo nel prossimo.', 'Conferma'],
    }[esito];
    setFinestra(
      <FormModal titolo={T[0]} testo={T[1]} conferma={T[2]} pericolo={esito === 'contestato'}
        campi={esito === 'attendere' ? [] : [{
          nome: 'motivo', etichetta: 'Motivo',
          aiuto: esito === 'contestato' ? 'Obbligatorio: comparirà nel testo della contestazione.' : 'Facoltativo, resta nello storico.',
        }]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          const r = await api<Dettaglio>(percorso(x), { decisione: esito, motivo: v.motivo || null }, 'PUT');
          if (!r.ok) return r.messaggio;
          salvato(r.dati, esito === 'contestato' ? 'Riga contestata' : esito === 'attendere' ? 'Al prossimo bollettino' : 'Importo accettato');
        }} />);
  }

  async function annullaDecisione(x: Riga) {
    const r = await api<Dettaglio>(percorso(x), { decisione: null }, 'PUT');
    if (!r.ok) { avviso(r.messaggio, true); return; }
    salvato(r.dati, 'Decisione annullata');
  }

  function abbina(x: Riga) {
    setFinestra(
      <FormModal titolo={`Abbina la riga ${x.numero}`} conferma="Abbina"
        testo="Scegli il documento del mandante che corrisponde davvero a questa riga. Il documento sta su una sola riga."
        campi={[{ nome: 'documento_id', etichetta: 'Documento', tipo: 'ricerca', entita: documentoFornitore, contesto: { mandante_id: fornitoreId, mese: meseBollettino } }]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          if (!v.documento_id) return 'Scegli il documento.';
          const r = await api<Dettaglio>(`bollettini/${bollettinoId}/righe/${x.id}/documento`, { documento_id: Number(v.documento_id) }, 'PUT');
          if (!r.ok) return r.messaggio;
          salvato(r.dati, 'Riga abbinata al documento');
        }} />);
  }

  /** Scorre alla prima riga del gruppo Da decidere e la evidenzia un attimo (D-49, §7.7). */
  function vaiAllaPrima() {
    const x = document.querySelector<HTMLElement>('.cerniera [data-gruppo="Da decidere"] .c-riga');
    if (!x) return;
    x.scrollIntoView({ behavior: 'smooth', block: 'center' });
    x.classList.add('evidenzia');
    setTimeout(() => x.classList.remove('evidenzia'), 1600);
  }

  // F7-A7: le righe del PDF sono già lette sul server; qui si chiede solo di importarle (V12).
  async function importaRighe() {
    setImportando(true);
    const r = await api<Dettaglio>(`bollettini/${bollettinoId}/righe/importa`, {});
    setImportando(false);
    if (!r.ok) { avviso(r.messaggio, true); return; }
    setD(r.dati);
    avviso('Righe importate dal PDF');
  }

  // F7-A7: cosa il sistema ha letto dal PDF del bollettino, in sola lettura (V12). Chi corregge lo fa
  // dalla pagina Documenti: qui c'è solo il collegamento.
  async function apriDatiLetti() {
    const arrivo = d?.file?.arrivo_id;
    if (!arrivo) return;
    const r = await api<Letto>('documenti/' + arrivo);
    if (!r.ok) { avviso(r.messaggio, true); return; }
    const t = r.dati.testata;
    setFinestra(
      <Modale titolo="Dati letti dal bollettino" larga corpoClasse="ricerca-corpo"
        testo="Quello che il sistema ha letto dal PDF. Per correggerlo apri il documento in Documenti."
        onChiudi={chiudi}
        piede={<>
          <Link className="btn sec" href={'/documenti/' + arrivo}>Apri il documento in Documenti</Link>
          <button type="button" className="btn sec" onClick={chiudi}>Chiudi</button>
        </>}>
        <div className="colonne riempi" style={{ '--colonne': 'minmax(280px, 0.8fr) minmax(0, 1.2fr)' } as React.CSSProperties}>
          <div style={{ minHeight: 0, overflow: 'hidden', borderRadius: 8 }}>
            <PdfEvidenziato src={'/api/documenti/' + arrivo + '/file'} pagina={1} posizione={null} />
          </div>
          <div className="pila" style={{ minHeight: 0, overflow: 'auto' }}>
            <Dettagli inColonne voci={[
              { etichetta: 'Tipo', valore: TIPI[t.tipo ?? ''] ?? t.tipo ?? '—' },
              { etichetta: 'Numero', valore: t.numero ?? '—' },
              { etichetta: 'Data', valore: t.data ? data(t.data) : '—' },
              { etichetta: 'Mandante', valore: t.fornitore ?? '—' },
              { etichetta: 'Cliente', valore: t.cliente ?? '—' },
              { etichetta: 'Periodo', valore: t.mese && t.anno ? `${MESI[t.mese - 1]} ${t.anno}` : '—' },
              { etichetta: 'Importo', valore: t.importo == null ? '—' : euro(t.importo) },
            ]} />
            <DataTable righe={r.dati.righe} colonne={COLONNE_LETTE} chiave={(x) => String(x.i)} naturale perPagina={false}
              emptyText={r.dati.letto_il ? 'Nessuna riga trovata' : 'Non ancora letto'}
              emptyHint={r.dati.letto_il ? 'Il PDF è stato letto ma non ha righe di fatture.' : 'Il PDF non è ancora stato letto: la lettura partirà a breve, oppure aprilo in Documenti.'} />
          </div>
        </div>
      </Modale>);
  }

  // Testo della contestazione calcolato dal server (V12): qui si copia o si scarica, non si salva.
  async function preparaContestazione() {
    const r = await api<{ oggetto: string; testo: string }>(`bollettini/${bollettinoId}/contestazione`);
    if (!r.ok) { avviso(r.messaggio, true); return; }
    setBozza(r.dati);
  }

  function copiaContestazione() {
    if (!bozza) return;
    const t = document.getElementById('contestazione-testo') as HTMLTextAreaElement | null;
    const ripiego = () => { t?.select(); document.execCommand('copy'); };
    try {
      void navigator.clipboard.writeText(bozza.testo).catch(ripiego);
    } catch {
      ripiego(); // browser senza appunti: si seleziona il testo e si copia
    }
    avviso('Testo copiato');
  }

  function scaricaContestazione() {
    if (!bozza) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bozza.oggetto + '\n\n' + bozza.testo], { type: 'text/plain;charset=utf-8' }));
    a.download = `contestazione-${meseBollettino}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function chiudiBollettino(stato: 'verificato' | 'contestato') {
    setFinestra(
      <ConfermaGrave titolo={stato === 'verificato' ? 'Segnare il bollettino come verificato?' : 'Segnare il bollettino come contestato?'}
        punti={['I documenti delle sue righe si congelano e non si cambiano più.', 'Percentuali, agenzie ed eccezioni restano modificabili: la chiusura per data è solo la liquidazione (D-263).']}
        etichettaCasella="Ho capito: il bollettino si chiude e i documenti si congelano"
        etichetta={stato === 'verificato' ? 'Segna come verificato' : 'Segna come contestato'}
        onRisposta={(si) => {
          chiudi();
          if (!si) return;
          void api<Dettaglio & { registro_id?: string }>(`bollettini/${bollettinoId}/stato`, { stato }, 'PUT').then((r) => {
            if (!r.ok) { avviso(r.messaggio, true); return; }
            setD(r.dati);
            if (r.dati.registro_id) chiedi(r.dati.registro_id, 'bollettino', id); // D-254 §19
            avviso(stato === 'verificato' ? 'Bollettino verificato' : 'Bollettino segnato come contestato');
          });
        }} />);
  }

  /** Cancellazione del bollettino (D-261 §19): motivo obbligatorio, conferma grave. Dopo torna all'elenco. */
  function cancellaBollettino() {
    setFinestra(
      <FormModal titolo={`Cancellare il bollettino di ${nomeMese} ${annoBollettino}?`}
        testo={<>
          Il bollettino, le sue righe e le decisioni vengono eliminati. Il PDF torna fra i documenti da
          controllare, per riabbinarlo o sostituirlo.
          {statoBollettino !== 'da_verificare' && <> I documenti congelati da questo bollettino tornano liberi.</>}
        </>}
        conferma="Cancella il bollettino"
        pericolo
        casella="Ho capito: righe e decisioni si perdono e i documenti congelati tornano liberi"
        campi={[{ nome: 'motivo', etichetta: 'Motivo', aiuto: 'Obbligatorio: resterà nel registro.' }]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          if (!v.motivo) return 'Scrivi il motivo: resterà nel registro.';
          const r = await api(`bollettini/${bollettinoId}`, { motivo: v.motivo }, 'DELETE');
          if (!r.ok) return r.messaggio;
          router.push('/bollettini');
        }} />);
  }

  const esitoIncasso = (x: Riga): ReactNode => x.categoria === 'storno' ? <Stato v="errore">Non pagata</Stato>
    : x.categoria === 'riaccredito' ? <Stato v="ok">Pagata</Stato>
      : x.categoria === 'pagata_dopo' && x.pagata_in ? <Stato v="ok">Riconosciuta a {MESI_BREVI[x.pagata_in.mese - 1]}</Stato>
        : <Stato v="neutro">{(x.giorni ?? 0) + ' giorni'}</Stato>;

  const riga = (x: Riga): RigaCerniera => {
    const esitoDecisione = x.decisione && (x.decisione.esito === 'contestato' ? <Stato v="errore">Da contestare</Stato>
      : x.decisione.esito === 'attendere' ? <Stato v="neutro">Al prossimo bollettino</Stato>
        : <Stato v="ok">Accettata</Stato>);
    const azioni: RigaCerniera['azioni'] = [];
    if (modificabile) {
      if (x.decisione) {
        azioni.push({ etichetta: 'Annulla', variante: 'testo', onClick: () => void annullaDecisione(x) });
      } else {
        if (x.categoria === 'mancante') azioni.push({ etichetta: 'Attendi il prossimo', variante: 'sec', onClick: () => decidi(x) });
        else if (x.categoria !== 'quadra' && !x.incasso) azioni.push({ etichetta: 'Accetta il loro importo', variante: 'sec', onClick: () => decidi(x) });
        if (x.categoria !== 'quadra' && !x.incasso) azioni.push({ etichetta: 'Contesta', variante: 'pericolo', onClick: () => apriDecisione(x, 'contestato') });
        if (x.id && !x.incasso && (x.categoria !== 'quadra' || conMancanti)) {
          azioni.push({ etichetta: 'Abbina il documento', variante: 'testo', onClick: () => abbina(x) });
        }
      }
    }
    return {
      titolo: x.pratica_id ? <Link href={'/pratiche/' + x.pratica_id}><b>{x.numero}</b></Link> : <b>{x.numero}</b>,
      dettagli: <>
        {x.cliente ? (x.cliente_id ? <Link href={'/clienti/' + x.cliente_id}>{x.cliente}</Link> : x.cliente) : ''}
        {x.cliente ? ' · ' : ''}{x.data ? data(x.data) : 'senza data'}
        {CATEG[x.categoria] && !x.incasso && x.categoria !== 'quadra' ? ' · ' + CATEG[x.categoria] : ''}
        {x.pagamento && x.data ? ` · fattura di ${MESI_BREVI[Number(x.data.slice(5, 7)) - 1]}, il cliente ha pagato questo mese` : ''}
        {x.decisione?.motivo ? <><br />Motivo: {x.decisione.motivo}</> : null}
        {x.decisione ? <><br />Decisa da {x.decisione.da_nome ?? 'un utente'}{x.decisione.il ? ' il ' + data(x.decisione.il) : ''}</> : null}
        {x.righe.length > 1 && <>
          <br /><span className="testo-tenue">{x.righe.map((r) => euro(r.importo) + (r.pct != null ? ' al ' + pct(r.pct) : '') + (r.quota != null ? ' · quota ' + pct(r.quota) : '')).join(' · ')}</span>
        </>}
        {x.quote_diverse && <><br /><span className="testo-tenue">Quote pagate diverse nel gruppo</span></>}
      </>,
      sinistra: x.loro ? { importo: x.loro.importo, dett: (x.quota != null ? 'quota ' + pct(x.quota) + ' · ' : '') + (x.loro.pct != null ? pct(x.loro.pct) + ' di ' + euro(x.loro.imponibile) : euro(x.loro.imponibile)) } : null,
      // D-201 §19: la percentuale vera del fornitore, con la quota a parte (l'effettiva sembrava la regola)
      destra: x.noi ? { importo: x.noi.importo, dett: dettNoi(x.noi, x.quota) } : null,
      differenza: x.differenza ?? 0, // D-126 §19: la differenza arriva dal server, non si calcola qui (V12)
      quadra: x.categoria === 'quadra' || x.incasso,
      esito: x.incasso ? esitoIncasso(x) : esitoDecisione,
      azioni,
    };
  };

  const gruppi: GruppoCerniera[] = [
    { titolo: 'Da decidere', variante: 'attesa', righe: d.righe.filter((x) => x.gruppo === 'da_decidere').map(riga) },
    { titolo: 'Decise', variante: 'neutro', righe: d.righe.filter((x) => x.gruppo === 'decise').map(riga) },
    { titolo: 'Quadrano', variante: 'ok', chiuso: d.righe.some((x) => x.gruppo === 'da_decidere' || x.gruppo === 'decise'), righe: d.righe.filter((x) => x.gruppo === 'quadrano').map(riga) },
    {
      titolo: d.maturazione === 'maturato' ? 'Incassi dei clienti: fatture non ancora pagate o pagate dopo' : 'Incassi dei clienti: storni e riaccrediti',
      variante: 'neutro', righe: d.righe.filter((x) => x.gruppo === 'incassi').map(riga),
    },
  ];

  const badge = d.badge === 'verificato' ? { t: 'Verificato', v: 'ok' as Variante }
    : d.badge === 'contestato' ? { t: 'Contestato', v: 'errore' as Variante }
      : d.badge === 'pronto' ? { t: 'Pronto da chiudere', v: 'primario' as Variante }
        : { t: 'Da verificare', v: 'attesa' as Variante };

  const barra = (
    <div className="barra-decisione">
      <span>{d.azione.testo}{d.chiuso_il ? ` Chiuso il ${data(d.chiuso_il)}${d.chiuso_da ? ' da ' + d.chiuso_da : ''}.` : ''}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {d.totali.aperte > 0 && <>
          <span className="testo-tenue">{d.totali.aperte === 1 ? 'Manca 1 riga da decidere' : `Mancano ${d.totali.aperte} righe da decidere`}</span>
          <button type="button" className="link-azzera" onClick={vaiAllaPrima}>Vai alla prima</button>
        </>}
        {d.totali.contestate > 0 && <button type="button" className="btn sec" onClick={() => void preparaContestazione()}>Prepara la contestazione</button>}
        {modificabile && d.azione.tipo === 'verifica' && <button type="button" className="btn" onClick={() => chiudiBollettino('verificato')}>Segna come verificato</button>}
        {modificabile && d.azione.tipo === 'contesta' && <button type="button" className="btn" onClick={() => chiudiBollettino('contestato')}>Segna come contestato</button>}
        {modificabile && (d.azione.tipo === 'decidi' || d.azione.tipo === 'importa') && <button type="button" className="btn" disabled>Segna come verificato</button>}
        {io.registro_imprevisti && <button type="button" className="btn sec" onClick={() => segnala('bollettino', id)}>Segnala imprevisto</button>}
        {puoCancella && <button type="button" className="btn sec" onClick={cancellaBollettino}>Cancella il bollettino</button>}
      </span>
    </div>
  );

  const cerniera = (
    <div className="pila" style={{ minHeight: 0, flex: '1 1 auto' }}>
      {d.note && <Nota>{d.note}</Nota>}
      <Cerniera sinistra={`${d.fornitore} riconosce`} destra="Noi calcoliamo"
        totali={{ sinistra: d.totali.riconosciuto, destra: d.totali.calcolato, differenza: d.righe_fornitore === 0 ? null : d.totali.differenza }}
        gruppi={gruppi} />
    </div>
  );

  return (
    <Pagina pieno titolo={`${d.fornitore} · ${MESI[d.mese - 1]} ${d.anno}`} badge={<Stato v={badge.v}>{badge.t}</Stato>}
      sottotitolo={<>
        <Link href={'/mandanti/' + d.mandante_id}>{d.fornitore}</Link> · linea {LINEE.find((l) => l.value === d.linea)?.label ?? d.linea} · ricevuto il {data(d.ricevuto)} · {d.file ? d.file.nome : 'nessun file allegato'} · paga sul {d.maturazione}
        {d.maturazione === 'maturato' ? ': verificando il bollettino si sbloccano le provvigioni dei subagenti su queste fatture.' : '.'}
      </>}>
      <div className="pila" style={{ flex: '1 1 auto', minHeight: 0 }}>
        {barra}
        {d.file ? (
          <div className="colonne riempi" style={{ '--colonne': 'minmax(300px, 0.8fr) minmax(0, 1.9fr)', flex: '1 1 auto', minHeight: 0 } as React.CSSProperties}>
            <Pannello titolo="Bollettino del mandante" nota={d.file.nome} riempi
              azioni={[{ etichetta: 'Dati letti', onClick: () => void apriDatiLetti() }]}>
              {modificabile && d.righe_fornitore === 0 && (
                <div className="avviso-variazioni" role="status" style={{ marginBottom: 12 }}>
                  <Icona nome="avviso" />
                  <span>Le righe del PDF non sono ancora state importate: senza righe non c&apos;è confronto.</span>
                  <button type="button" className="btn sec piccolo" disabled={importando} onClick={() => void importaRighe()}>
                    Importa le righe dal PDF
                  </button>
                </div>
              )}
              {/* PDF.js invece di <object>: il file arriva con CSP sandbox e il visualizzatore di Chromium non si apre (A4-10) */}
              <PdfEvidenziato src={'/api/documenti/' + d.file.arrivo_id + '/file'} pagina={1} posizione={null} />
            </Pannello>
            {cerniera}
          </div>
        ) : cerniera}
      </div>
      {bozza && (
        <Modale titolo="Prepara la contestazione" testo="Copia il testo nella tua email al mandante. Le modifiche non si salvano."
          onChiudi={() => setBozza(null)}
          piede={<>
            <button type="button" className="btn sec" onClick={() => setBozza(null)}>Chiudi</button>
            <button type="button" className="btn sec" onClick={scaricaContestazione}>Scarica .txt</button>
            <button type="button" className="btn" onClick={copiaContestazione}>Copia</button>
          </>}>
          <div className="modulo">
            <div className="campo">
              <label htmlFor="contestazione-oggetto">Oggetto</label>
              <input id="contestazione-oggetto" value={bozza.oggetto} onChange={(e) => setBozza({ ...bozza, oggetto: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="contestazione-testo">Testo</label>
              <textarea id="contestazione-testo" className="testo-email" value={bozza.testo} onChange={(e) => setBozza({ ...bozza, testo: e.target.value })} />
            </div>
          </div>
        </Modale>
      )}
      {finestra}
    </Pagina>
  );
}
