'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FilterBar, type Valori } from '@/componenti/FilterBar';
import { BarraSelezionati } from '@/componenti/BarraSelezionati';
import { FormModal } from '@/componenti/FormModal';
import { Caricamento, Elenco, ElencoSelezionabile } from '@/componenti/Flussi';
import { Icona } from '@/componenti/Icona';
import { Nota, Pagina, Pannello } from '@/componenti/Pagina';
import { avviso, Informazioni, quando, Stato, type Variante } from '@/componenti/Piccoli';
import { Sagoma, useSagome } from '@/componenti/Sagoma';
import { usePuo } from '@/componenti/Utente';
import { useAggiorna } from '@/lib/aggiorna';
import { api, caricaPdf } from '@/lib/api';
import { useEventi } from '@/lib/eventi';
import { data, euro } from '@/lib/formati';
import { useMemoria } from '@/lib/memoria';
import { VistaDocumento } from './[id]/VistaDocumento';

// Pagina Documenti come il prototipo (F6-A4b, §7.9, D-73): una sola pagina, a sinistra
// «Da controllare» con il caricamento e l'elenco selezionabile, a destra il documento scelto
// (dati, azione proposta, righe lette). Il file originale sta nella finestra di correzione.

const TIPO: Record<string, string> = {
  ordine: 'Ordine', conferma: 'Conferma', proforma: 'Proforma', fattura: 'Fattura',
  nota_credito: 'Nota di credito', pagamento: 'Pagamento', altro: 'Documento', bollettino: 'Bollettino',
};
const LIVELLO: Record<string, { testo: string; v: Variante }> = {
  affidabile: { testo: 'Affidabile', v: 'ok' },
  da_controllare: { testo: 'Da controllare', v: 'attesa' },
  bassa: { testo: 'Affidabilità bassa', v: 'errore' },
};

interface Documento {
  id: string; file_nome: string; file_tipo: string; tipo: string | null; numero: string | null;
  numero_ordine_fornitore: string | null; data: string | null; mandante_id: string | null; fornitore: string | null; codice_cliente: string | null;
  cliente: string | null; importo: number | null; livello: string | null; stato: string; ricevuto_il: string;
  letto_il: string | null; controlli_n: number; confronto_n: number; manca_agenzia: boolean;
  manca_rappresentanza: boolean; mandante_da_integra: boolean; cliente_da_integra: boolean;
  origine: string; caricato_da: { id: string; nome: string } | null; // D-248 §19: chi ha caricato (NULL per le email)
}
interface Risposta {
  documenti: Documento[];
  conteggi: Record<string, number>;
  totale: number; pagina: number; per_pagina: number; lettura_configurata: boolean;
  integra?: 'non_disponibile' | null;
}

export function VistaDocumenti() {
  const { id } = useParams<{ id?: string[] }>();
  const puo = usePuo();
  const puoModifica = puo('provvigioni.modifica');
  // D-248 §19: i filtri (stato e «Solo i miei») si ricordano come il resto della schermata (§7.12)
  const [valori, setValori] = useMemoria<Valori>('filtri', { stato: 'aperte', solo_miei: '' });
  const [dati, setDati] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState('');
  const [caricando, setCaricando] = useState(true);
  const [versione, setVersione] = useState(0);
  const [scartati, setScartati] = useState<number | null>(null); // il link «N scartati» (§7.16)
  // file rifiutato dal server (409 del doppione, §6.5): resta in pagina finché non arriva un altro rifiuto
  const [rifiutato, setRifiutato] = useState<{ messaggio: string; pratica: { id: string; numero: string } | null; documento: { id: string } | null } | null>(null);
  const sagome = useSagome(caricando);
  const attesaLettura = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eventi = useEventi();
  const vEventi = eventi.documenti ?? 0;
  const vVista = useRef(vEventi);
  // D-255 §19: selezione multipla dei documenti da controllare (scarto multiplo)
  const [scelti, setScelti] = useState<string[]>([]);
  const [finestra, setFinestra] = useState<ReactNode>(null);
  const chiudi = () => setFinestra(null);

  const ricarica = useCallback(() => setVersione((v) => v + 1), []);

  const parametri = useCallback(() => {
    const p = new URLSearchParams();
    p.set('stato', String(valori.stato ?? 'aperte'));
    if (valori.solo_miei === '1') p.set('solo_miei', '1'); // D-248 §19: «Solo i miei» (filtro sul server)
    p.set('pagina', '1');
    p.set('per_pagina', '200');
    return 'documenti?' + p.toString();
  }, [valori]);

  // il numero degli scartati è un conteggio del server, solo per chi può vederli (§7.16)
  const puoScartati = puo('provvigioni.scartati');
  useEffect(() => {
    if (!puoScartati) return;
    let vivo = true;
    void api<{ totale: number }>('scartati?per_pagina=1').then((r) => { if (vivo && r.ok) setScartati(r.dati.totale); });
    return () => { vivo = false; };
  }, [puoScartati, versione]);

  useEffect(() => {
    let vivo = true;
    setCaricando(true);
    void api<Risposta>(parametri()).then((r) => {
      if (!vivo) return;
      setCaricando(false);
      if (r.ok) { setDati(r.dati); setErrore(''); } else { setErrore(r.messaggio); avviso(r.messaggio, true); }
    });
    return () => { vivo = false; };
  }, [versione, parametri]);

  // D-248 §19: aggiornamento dal vivo, silenzioso (senza sagome), ogni ~10 s con la scheda visibile
  useAggiorna(() =>
    api<Risposta>(parametri(), undefined, undefined, { automatico: true }).then((r) => { if (r.ok) setDati(r.dati); }),
  );

  // nuovi documenti dal server (SSE, §16.4.2): aggiorna solo elenco e conteggi, senza sagome
  useEffect(() => {
    if (vEventi === vVista.current) return;
    vVista.current = vEventi;
    let vivo = true;
    void api<Risposta>(parametri(), undefined, undefined, { automatico: true }).then((r) => {
      if (vivo && r.ok) setDati(r.dati);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo all'evento, con i filtri correnti
  }, [vEventi]);

  useEffect(() => () => { if (attesaLettura.current) clearTimeout(attesaLettura.current); }, []);

  async function carica(files: File[]) {
    setRifiutato(null);
    let letti = 0;
    for (const f of files) {
      const r = await caricaPdf(f);
      if (r.ok) letti++;
      else setRifiutato({ messaggio: r.messaggio, pratica: r.dati?.pratica ?? null, documento: r.dati?.documento ?? null });
    }
    if (!letti) return;
    avviso(letti === 1 ? 'Documento caricato: la lettura parte da sola' : 'Documenti caricati: la lettura parte da sola');
    ricarica();
    // il lettore prende un documento ogni 15 s: si ricontrolla da soli appena finito
    if (attesaLettura.current) clearTimeout(attesaLettura.current);
    attesaLettura.current = setTimeout(ricarica, 16_000);
  }

  /** D-255 §19: scarto multiplo. Stessa finestra del singolo «Scarta il documento»: motivo obbligatorio
   *  (vale per tutti), nota, casella da spuntare. Il server fa tutto o niente (V13). */
  function scartaSelezionati() {
    setFinestra(
      <FormModal titolo={'Scartare ' + scelti.length + (scelti.length === 1 ? ' documento?' : ' documenti?')}
        conferma="Scarta" pericolo colonne={1}
        casella="Ho capito: i documenti escono dall'elenco e restano solo fra gli scartati"
        testo="I documenti escono dall'elenco e non vengono registrati. Restano fra i documenti scartati e si possono recuperare."
        campi={[
          { nome: 'motivo', etichetta: 'Motivo', tipo: 'select', opzioni: ['Doppione', 'Non riguarda Decobrands', 'Documento illeggibile', 'Altro'].map((x) => ({ value: x, label: x })) },
          { nome: 'nota', etichetta: 'Nota (facoltativa)', segnaposto: 'es. arrivati due volte' },
        ]}
        onChiudi={chiudi}
        onConferma={async (v) => {
          const r = await api('documenti/scarta', { ids: scelti.map(Number), motivo: v.motivo, nota: v.nota || undefined });
          if (!r.ok) return r.messaggio;
          avviso(scelti.length === 1 ? 'Documento scartato: lo trovi fra gli scartati' : scelti.length + ' documenti scartati: li trovi fra gli scartati');
          setScelti([]);
          ricarica();
          // niente pannello imprevisti: il motivo dello scarto è già stato chiesto (D-255 §19)
        }} />,
    );
  }

  const documenti = dati?.documenti ?? [];
  const selezionato = id?.[0] ?? documenti[0]?.id ?? null;
  const c = dati?.conteggi;
  // D-248 §19: segmenti di stato; «aperte» = in coda + in lettura + da controllare + errore (D-208). I
  // conteggi vengono dal server (D-23) e includono il filtro «Solo i miei».
  const nAperte = c ? c.in_coda + c.in_lettura + c.da_controllare + c.errore : undefined;
  const SEGMENTI = [
    { value: 'aperte', label: 'Tutte', n: nAperte },
    { value: 'in_coda', label: 'In coda', n: c?.in_coda },
    { value: 'in_lettura', label: 'In lettura', n: c?.in_lettura },
    { value: 'da_controllare', label: 'Da controllare', n: c?.da_controllare },
    { value: 'errore', label: 'Non letti', n: c?.errore },
  ];
  const chiCaricato = (d: Documento) => d.origine === 'email' ? 'Email' : d.caricato_da?.nome ?? '—';

  return (
    <Pagina titolo="Documenti" pieno
      sottotitolo="Qui entrano tutti i documenti dei mandanti: ordini, conferme, fatture, note di credito e bollettini. Caricali, controlla i dati letti e abbinali: la pratica avanza da sola.">
      <div className="colonne riempi" style={{ '--colonne': 'minmax(300px,0.85fr) minmax(0,2fr)' } as React.CSSProperties}>
        <Pannello titolo="Da controllare" nota={dati ? <>
          {dati.totale} {dati.totale === 1 ? 'documento' : 'documenti'}
          {scartati != null && <> · <Link href="/scartati">{scartati} scartati</Link></>}
        </> : ' '} info={<Informazioni titolo="Informazioni sui documenti da controllare">
          Il lettore prende i documenti in coda, fino a tre alla volta.
        </Informazioni>} riempi>
          <FilterBar valori={valori} onChange={(v) => { setValori(v); setScelti([]); }} riepilogo caricando={sagome && !dati} campi={[
            { nome: 'stato', tipo: 'segmenti', etichetta: 'Stato', opzioni: SEGMENTI },
            { nome: 'solo_miei', tipo: 'casella', etichetta: 'Solo i miei' },
          ]} />
          <div style={{ height: 12 }} />
          {dati && !dati.lettura_configurata && (
            <div className="avviso-variazioni" role="status">
              <Icona nome="avviso" />
              <span>La lettura dei documenti non è configurata: i file restano in coda. Impostala in <Link href="/impostazioni">Impostazioni → Lettura</Link> (superutente).</span>
            </div>
          )}
          {puoModifica && (
            <>
              <Caricamento titolo="Trascina qui i documenti"
                testo="PDF, foto ed Excel di ordini, conferme, fatture e note di credito; bollettini in PDF. Gli Excel si convertono in PDF."
                accetta="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,application/vnd.ms-excel,.xls,.xlsx" onFile={(f) => void carica(f)} />
              <div style={{ height: 12 }} />
              {rifiutato && (
                <div className="avviso-variazioni" role="alert">
                  <Icona nome="avviso" />
                  <span>{rifiutato.messaggio}
                    {rifiutato.pratica
                      ? <> <Link href={'/pratiche/' + rifiutato.pratica.id}>Apri la pratica {rifiutato.pratica.numero}</Link></>
                      : rifiutato.documento && <> <Link href={'/documenti/' + rifiutato.documento.id}>Apri il documento</Link></>}
                  </span>
                </div>
              )}
            </>
          )}
          {dati?.integra === 'non_disponibile' && (
            <Nota>Integra non raggiungibile: i candidati da importare non sono aggiornati.</Nota>
          )}
          {(c?.errore ?? 0) > 0 && (
            <Nota>{c!.errore} {c!.errore === 1 ? 'documento non letto' : 'documenti non letti'} dopo 3 tentativi: aprili per inserire i dati a mano o scartali.</Nota>
          )}
          {errore && !dati ? (
            <div className="vuoto"><b>Documenti non caricati</b>{errore}
              <button type="button" className="btn sec piccolo" onClick={ricarica}>Riprova</button></div>
          ) : sagome && !dati ? (
            <div className="pila" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => <Sagoma key={i} larghezza="100%" altezza={54} />)}
            </div>
          ) : documenti.length ? (
            <>
              {puoModifica && (
                <BarraSelezionati n={scelti.length} onAzzera={() => setScelti([])}
                  azioni={[{ etichetta: 'Scarta', titolo: 'Scarta i documenti selezionati', variante: 'pericolo', onClick: scartaSelezionati }]} />
              )}
              <ElencoSelezionabile selezionata={selezionato ?? undefined}
                selezione={puoModifica ? { scelti, onCambia: setScelti } : undefined}
                voci={documenti.map((d) => {
                const inCoda = d.stato === 'in_coda' || d.stato === 'in_lettura';
                const l = !inCoda && d.livello ? LIVELLO[d.livello] : null;
                return {
                  id: d.id,
                  href: '/documenti/' + d.id,
                  titolo: inCoda || d.stato === 'errore' ? d.file_nome : (d.tipo ? TIPO[d.tipo] ?? d.tipo : 'Documento') + (d.numero ? ' ' + d.numero : d.tipo === 'pagamento' && d.data ? ' del ' + data(d.data) + (d.importo != null ? ' · ' + euro(d.importo) : '') : '') + (d.numero_ordine_fornitore && d.tipo !== 'ordine' ? ' · ordine ' + d.numero_ordine_fornitore : ''),
                  valore: inCoda ? '' : d.importo == null ? '' : euro(d.importo),
                  // D-248 §19: «Caricato da» con il nome di chi ha caricato, o «Email» per la posta
                  sotto: (inCoda ? 'arrivato il ' + quando(d.ricevuto_il) : (d.fornitore ?? 'mandante non riconosciuto') + ' · caricato il ' + quando(d.ricevuto_il)) + ' · caricato da ' + chiCaricato(d),
                  stato: inCoda ? <Stato v="info" gira={d.stato === 'in_lettura'}>{d.stato === 'in_coda' ? 'In coda' : 'In lettura'}</Stato>
                    : d.stato === 'errore' || l || d.confronto_n > 0 || d.manca_agenzia || d.manca_rappresentanza || d.mandante_da_integra || d.cliente_da_integra ? <>
                      {/* D-208 §19: un documento non letto dopo 3 tentativi si apre e si sistema a mano o si scarta */}
                      {d.stato === 'errore' ? <Stato v="errore">Non leggibile</Stato> : null}
                      {l ? <Stato v={l.v}>{l.testo}</Stato> : null}
                      {d.confronto_n > 0 ? <Stato v="attesa">{d.confronto_n} {d.confronto_n === 1 ? 'avviso' : 'avvisi'}</Stato> : null}
                      {d.mandante_da_integra ? <Stato v="info">Cliente di Integra non ancora mandante</Stato> : null}
                      {d.cliente_da_integra ? <Stato v="info">Cliente in Integra</Stato> : null}
                      {d.manca_rappresentanza ? <Stato v="attesa">Non rappresentato</Stato> : null}
                      {d.manca_agenzia ? <Stato v="attesa">Manca l’agenzia</Stato> : null}
                    </> : undefined,
                };
              })} />
            </>
          ) : (
            <Nota>Nessun documento da controllare.</Nota>
          )}
          {dati && dati.totale > documenti.length && (
            <Nota>Mostrati i primi {documenti.length} documenti: gli altri compaiono man mano che li controlli.</Nota>
          )}
        </Pannello>

        {selezionato ? (
          <VistaDocumento key={selezionato} id={selezionato} onFatto={ricarica} aggiorna={vEventi} />
        ) : (
          <Pannello titolo="Come entrano i documenti" riempi info={<Informazioni titolo="Informazioni su come entrano i documenti">
            Le foto dei documenti arrivano come JPEG o PNG; gli Excel si convertono in PDF (l'originale resta scaricabile); i messaggi di Outlook si rifiutano.
          </Informazioni>}>
            <Elenco voci={[
              { testo: <><b>Carica</b> il file qui a sinistra o con <b>Carica documenti</b> nella barra laterale, da qualsiasi pagina.</> },
              { testo: <><b>Lettura automatica</b>: il sistema riconosce mandante, tipo, numero, data, codice cliente e righe.</> },
              { testo: <><b>Controlla</b> i dati letti e correggili se serve.</> },
              { testo: <><b>Abbina</b>: un ordine apre una nuova pratica; conferme, fatture e note di credito si agganciano alla pratica proposta; un bollettino si registra e si verifica riga per riga.</> },
            ]} />
          </Pannello>
        )}
      </div>
      {finestra}
    </Pagina>
  );
}
