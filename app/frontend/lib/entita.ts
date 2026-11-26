import type { CampoFiltro } from '@/componenti/FilterBar';
import type { Colonna } from '@/componenti/DataTable';

// Entità per i campi di ricerca (CRM.Entita di entita.js): fornitore, cliente, subagente, pratica, …
// Ognuna si definisce una volta sola e si passa al campo (`entita`). A differenza del prototipo le
// voci non sono nei dati del browser: `voci` le chiede al server (/api/lookup/*, fase F1) e può
// restituire l'elenco o una promessa. Niente dati finti qui dentro (V12).
export interface Contesto {
  limita?: string[] | null; // restringe alle voci con queste chiavi (es. solo quelle con dati nel periodo)
  tutti?: boolean; // anche le voci non attive (es. subagenti cessati, nelle analisi)
  [altro: string]: unknown; // es. fornitore_id: va a `voci`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Entita<R> si passa ai campi senza R
export interface Entita<R = any> {
  titolo: string;
  voci: (ctx: Contesto) => R[] | Promise<R[]>; // tutte le voci: attive e non (ctx.tutti è sempre vero qui)
  chiave: (r: R) => string;
  testo: (r: R) => string;
  dettaglio?: (r: R) => string; // seconda riga nel menu
  cerca?: (r: R) => string; // testo in più su cui cercare
  attiva?: (r: R) => boolean; // false: la voce sta nel menu solo con contesto.tutti
  colonne: Colonna<R>[] | ((ctx: Contesto) => Colonna<R>[]); // della maschera di ricerca (funzione se dipende dal contesto)
  apriEtichetta?: string; // a11y del pulsante «apri in una nuova scheda» nella maschera (es. «Apri la pratica in una nuova scheda»)
  filtri?: (ctx: Contesto) => CampoFiltro[]; // filtri in più nella maschera (oltre alla ricerca)
  filtra?: (r: R, valori: Record<string, string | string[]>) => boolean;
  integra?: 'fornitore' | 'cliente'; // D-152: la ricerca guarda anche le viste di Integra, solo per questi
}

// Le voci si chiedono una volta per contesto: più campi con la stessa entità (barra, riepilogo,
// maschera) non fanno più richieste. La copia vale 5 secondi, poi si richiede al server.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CACHE = new WeakMap<Entita, Map<string, { t: number; p: Promise<any[]> }>>();

export function caricaVoci<R>(ent: Entita<R>, ctx: Contesto = {}, forza = false): Promise<R[]> {
  const mappa = CACHE.get(ent) ?? new Map();
  CACHE.set(ent, mappa);
  const k = JSON.stringify({ ...ctx, limita: undefined, tutti: undefined }), c = mappa.get(k);
  if (!forza && c && Date.now() - c.t < 5000) return c.p;
  const p = Promise.resolve(ent.voci({ ...ctx, limita: null, tutti: true }));
  mappa.set(k, { t: Date.now(), p });
  p.catch(() => mappa.delete(k));
  return p;
}

/** Le voci del menu: attive (tutte con ctx.tutti) e, se c'è, ristrette a ctx.limita. */
export function vociMenu<R>(ent: Entita<R>, ctx: Contesto, tutte: R[]) {
  const k = ctx.limita ? new Set(ctx.limita.map(String)) : null;
  return tutte.filter((r) => (ctx.tutti || !ent.attiva || ent.attiva(r)) && (!k || k.has(String(ent.chiave(r)))));
}

import { api } from '@/lib/api';
import { data } from '@/lib/formati';

export const fornitore: Entita<any> = {
  titolo: 'Fornitore',
  voci: async (ctx) => {
    // D-236 §19: la ricerca vede solo i fornitori abilitati alla linea (predefinito Rappresentanza)
    const linea = ctx.linea ?? 'rappresentanza';
    const r = await api<any[]>('fornitori?solo_abilitati=1&linea=' + linea);
    if (!r.ok) return [];
    return r.dati.map((f: any) => ({ id: f.id, nome: f.ragione_sociale ?? f.id, piva: f.piva }));
  },
  chiave: (r: any) => r.id,
  testo: (r: any) => r.nome ?? '',
  dettaglio: (r: any) => (r.piva ? 'P.IVA ' + r.piva : ''),
  cerca: (r: any) => (r.nome ?? '') + ' ' + (r.piva ?? ''),
  colonne: [
    { key: 'nome', header: 'Fornitore', grow: true },
    { key: 'piva', header: 'P.IVA' },
  ] as any,
  integra: 'fornitore',
};

export const cliente: Entita<any> = {
  titolo: 'Cliente',
  voci: async (ctx) => {
    // D-229 §19: ricerca guidata — un solo campo su ragione sociale, P.IVA, codice, città, CAP e
    // nome della sede; ogni voce porta le sedi (indirizzo) e l'agente per mostrare «cliente → sede».
    const q = ctx.fornitore_id ? '?fornitore_id=' + String(ctx.fornitore_id) : '';
    const r = await api<any[]>('clienti/ricerca' + q);
    if (!r.ok) return [];
    return r.dati.map((c: any) => ({
      id: c.id, nome: c.nome ?? c.id, piva: c.piva, citta: c.citta, cap: c.cap,
      codice_fornitore: c.codice_fornitore ?? '', agente: c.agente ?? '',
      sedi: (c.sedi ?? []).map((s: any) => [s.nome, s.indirizzo, s.cap, s.citta, s.codice_fornitore].filter(Boolean).join(' ')).join(' '),
    }));
  },
  chiave: (r: any) => r.id,
  testo: (r: any) => r.nome ?? '',
  dettaglio: (r: any) => [r.codice_fornitore ? 'Cod. ' + r.codice_fornitore : '', r.piva ? 'P.IVA ' + r.piva : '', r.agente ? 'agente ' + r.agente : ''].filter(Boolean).join(' · '),
  cerca: (r: any) => [r.nome ?? '', r.piva ?? '', r.codice_fornitore ?? '', r.citta ?? '', r.cap ?? '', r.sedi ?? ''].join(' '),
  colonne: (ctx) => [
    { key: 'nome', header: 'Cliente', grow: true },
    ...(ctx.fornitore_id ? [{ key: 'codice_fornitore', header: 'Cod. cliente', cell: (r: any) => r.codice_fornitore || '' }] : []),
    { key: 'piva', header: 'P.IVA' },
  ] as any,
  integra: 'cliente',
};

export const subagente: Entita<any> = {
  titolo: 'Subagente',
  voci: async () => {
    const r = await api<any[]>('subagenti');
    if (!r.ok) return [];
    // D-225: il subagente è l'agente di Integra; il nome sta sul soggetto, il codice è age_cod
    return r.dati.map((s: any) => ({ id: s.id, nome: s.nome, codice: s.codice, email: s.email, attivo: s.attivo }));
  },
  chiave: (r: any) => r.id,
  testo: (r: any) => r.nome ?? '',
  dettaglio: (r: any) => [r.codice, r.email].filter(Boolean).join(' · '),
  attiva: (r: any) => r.attivo !== false,
  colonne: [
    { key: 'nome', header: 'Subagente', grow: true },
    { key: 'codice', header: 'Codice' },
  ] as any,
};

export const utente: Entita<any> = {
  titolo: 'Utente',
  voci: async () => {
    const r = await api<any[]>('utenti');
    return r.ok ? r.dati.map((u: any) => ({ id: u.id, nome: u.nome, username: u.username })) : [];
  },
  chiave: (r: any) => r.id,
  testo: (r: any) => r.nome ?? '',
  dettaglio: (r: any) => r.username ?? '',
  cerca: (r: any) => [r.nome, r.username].filter(Boolean).join(' '),
  colonne: [
    { key: 'nome', header: 'Utente', grow: true },
    { key: 'username', header: 'Nome utente' },
  ] as any,
};

/** Documenti fiscali di un fornitore per l'abbinamento a mano (§7.7, F3-A2b): fatture e note di
 *  credito di ogni periodo, cercate dal server per numero o cliente; quelle già su una riga di un
 *  bollettino lo dicono, ma si possono scegliere lo stesso (il 409 del server lo spiega). */
export const documentoFornitore: Entita<any> = {
  titolo: 'Documento',
  voci: async (ctx) => {
    // il limite tiene i documenti più utili per la ricerca nel campo (che filtra fra le voci ricevute)
    const p = new URLSearchParams({ fornitore_id: String(ctx.fornitore_id ?? ''), limite: '50' });
    if (ctx.mese) p.set('mese', String(ctx.mese));
    const r = await api<any[]>('documenti/cerca?' + p.toString());
    return r.ok ? r.dati : [];
  },
  chiave: (r: any) => r.id,
  testo: (r: any) => r.numero ?? '',
  dettaglio: (r: any) => [data(r.data), r.cliente, r.tipo === 'nota_credito' ? 'nota di credito' : 'fattura',
    r.su_riga ? `già sul bollettino ${r.su_riga.mese}/${r.su_riga.anno}` : ''].filter(Boolean).join(' · '),
  cerca: (r: any) => [r.numero, r.cliente, r.pratica].filter(Boolean).join(' '),
  colonne: [
    { key: 'numero', header: 'Documento', grow: true },
    { key: 'data', header: 'Data', tipo: 'data' },
    { key: 'cliente', header: 'Cliente' },
    { key: 'bollettino', header: 'Bollettino', cell: (r: any) => (r.su_riga ? `${r.su_riga.mese}/${r.su_riga.anno}` : '—') },
  ] as any,
};

