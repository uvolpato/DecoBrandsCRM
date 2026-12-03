// Pacchetto m2 — Maturato: la provvigione riconosciuta nel bollettino = il cliente ha pagato (D-259).
// Funzioni pure del motore su dati costruiti: niente database. Copre la classe di casi, non il solo Packara:
// riconosciuta → non in sollecito; riconosciuta in parte; non riconosciuta e scaduta → in sollecito;
// fornitore sul fatturato invariato; storno nel bollettino → torna da incassare.
import { Prisma } from '@prisma/client';
import { pagamentiDaSollecitare, statoIncasso } from '../src/motore/motore';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Dec = Prisma.Decimal;
const dec = (x: number) => new Dec(x);

const OGGI = '2026-09-04'; // fattura di marzo → 187 giorni, oltre i 60 di giorni_incasso

const S = (over: any = {}): any => ({
  oggi: OGGI,
  scaglioni: [], eccezioni: [], interscambio: [], liquidazioni_chiuse: [], fotografie: new Map(),
  fornitori: new Map([
    ['f1', { id: 'f1', nome: 'Packara', maturazione: 'maturato', giorni_conferma: 30, giorno_bollettino: 10, giorni_incasso: 60, spese_base_provvigione: false, raggruppamento: 'documento', scaglioni_esatti: false, primo_documento_conferma: false }],
    ['f2', { id: 'f2', nome: 'Gasper', maturazione: 'fatturato', giorni_conferma: 30, giorno_bollettino: 10, giorni_incasso: 60, spese_base_provvigione: false, raggruppamento: 'documento', scaglioni_esatti: false, primo_documento_conferma: false }],
  ]),
  clienti: new Map([['c1', { id: 'c1', nome: 'Cliente', piva: null }]]),
  subagenti: new Map(),
  pratiche: [],
  bollettini: [],
  ...over,
});

const fattura = (numero: string, mandante = 'f1', data = '2026-03-01', importo = 1000): any => ({
  id: numero, tipo: 'fattura', numero, data, importo: dec(importo), fattura_id: null, liquidazione_id: null,
  incasso: null, solleciti: 0, sollecitata_il: null, correzione: null, calcolo: null, congelato_il: null, righe: [],
});
const pratica = (d: any, mandante = 'f1'): any => ({
  id: 'p-' + d.numero, numero: 'OF/' + d.numero, mandante_id: mandante, cliente_id: 'c1', data: '2026-02-15',
  raggruppamento: null, ordini: [], conferme: [], proforma: [], pagamenti: [], annullata: false,
  righe: { ordine: [], conferma: [], fattura: [] }, documenti: [d],
});
const riga = (numero: string, documento_id: string | null, tipo: string | null = null, quota: number | null = null): any => ({
  id: 'r-' + numero + '-' + (tipo ?? 'p'), documento_id, liquidazione_id: null, numero, data: '2026-03-01',
  imponibile: dec(1000), pct: dec(18), importo: tipo === 'storno' ? dec(-180) : dec(180),
  quota_pagata: quota == null ? null : dec(quota), tipo, pct_calcolata: null, importo_calcolato: null, decisione: null,
});
const bollettino = (mandante: string, anno: number, mese: number, stato: string, rr: any[]): any => ({
  id: `b-${mandante}-${anno}-${mese}`, mandante_id: mandante, anno, mese, stato, ricevuto: '2026-01-01', chiuso_il: null, righe: rr, attese: [],
});

describe('m2 — maturato: riconosciuta nel bollettino = pagata (D-259)', () => {
  const d = fattura('F-M2');
  const p = pratica(d);

  it('riconosciuta in un bollettino verificato → pagata, fuori dai solleciti', () => {
    const b = bollettino('f1', 2026, 6, 'verificato', [riga('F-M2', 'F-M2')]); // giugno: mese del pagamento
    const st = statoIncasso(S({ pratiche: [p], bollettini: [b] }), p, d)!;
    expect(st.stato).toBe('pagata');
    expect(st.dal).toBe('2026-06-01');
    expect(pagamentiDaSollecitare(S({ pratiche: [p], bollettini: [b] }))).toHaveLength(0);
  });

  it('riconosciuta in parte (quota 50) → comunque pagata, non si sollecita', () => {
    const b = bollettino('f1', 2026, 6, 'verificato', [riga('F-M2', 'F-M2', null, 50)]);
    const st = statoIncasso(S({ pratiche: [p], bollettini: [b] }), p, d)!;
    expect(st.stato).toBe('pagata');
    expect(pagamentiDaSollecitare(S({ pratiche: [p], bollettini: [b] }))).toHaveLength(0);
  });

  it('non riconosciuta e scaduta → da verificare, in sollecito', () => {
    const st = statoIncasso(S({ pratiche: [p], bollettini: [] }), p, d)!;
    expect(st.stato).toBe('da_verificare'); // 187 giorni > 60
    expect(pagamentiDaSollecitare(S({ pratiche: [p], bollettini: [] })).map((v) => v.numero)).toEqual(['F-M2']);
  });

  it('riconosciuta in un bollettino non ancora verificato → resta da verificare (D-51, periodo chiuso)', () => {
    const b = bollettino('f1', 2026, 6, 'da_verificare', [riga('F-M2', 'F-M2')]);
    const st = statoIncasso(S({ pratiche: [p], bollettini: [b] }), p, d)!;
    expect(st.stato).toBe('da_verificare');
  });

  it('storno in un bollettino verificato dopo la riconosciuta → torna da incassare', () => {
    const b1 = bollettino('f1', 2026, 6, 'verificato', [riga('F-M2', 'F-M2')]);
    const b2 = bollettino('f1', 2026, 8, 'verificato', [riga('F-M2', 'F-M2', 'storno')]);
    const st = statoIncasso(S({ pratiche: [p], bollettini: [b1, b2] }), p, d)!;
    expect(st.stato).toBe('da_verificare'); // non più pagata
  });

  it('sul fatturato non cambia nulla: storno → insoluta, senza righe → da incassare', () => {
    const d2 = fattura('F-FATT', 'f2');
    const p2 = pratica(d2, 'f2');
    const storno = bollettino('f2', 2026, 7, 'verificato', [riga('F-FATT', 'F-FATT', 'storno')]);
    expect(statoIncasso(S({ pratiche: [p2], bollettini: [storno] }), p2, d2)!.stato).toBe('insoluta');
    expect(statoIncasso(S({ pratiche: [p2], bollettini: [] }), p2, d2)!.stato).toBe('da_incassare');
    // una riga provvigione su un fornitore a fatturato non è un riconoscimento al pagamento
    const ricon = bollettino('f2', 2026, 7, 'verificato', [riga('F-FATT', 'F-FATT')]);
    expect(statoIncasso(S({ pratiche: [p2], bollettini: [ricon] }), p2, d2)!.stato).toBe('da_incassare');
  });
});
