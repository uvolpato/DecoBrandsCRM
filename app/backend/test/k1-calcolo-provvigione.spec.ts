// k1 — Riepilogo della provvigione: una sola base per Decobrands, subagente e riga «Base provvigione»
// (D-265 §19). Caso di produzione OF/2022/001 (ordine 764,37, fattura 750,51, maturato, 16 % / 8 %):
// un acconto di 382,18 veniva usato come base «sconto anticipato» → 61,15 € invece di 120,08 €.
// Regola generale: un pagamento è base solo se è il saldo scontato della fattura (somma dei pagamenti
// entro la soglia); un acconto/parziale non è mai base. Con più pagamenti vale la loro somma.
import { Prisma } from '@prisma/client';
import { dettaglioPratica } from '../src/pratiche';
import { baseProvvigione } from '../src/motore/motore';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Dec = Prisma.Decimal;
const dec = (x: number) => new Dec(x);
const r2 = (x: number) => new Dec(x).toDecimalPlaces(2, Dec.ROUND_HALF_UP).toNumber();

const riga = (codice: string, qta: number, prezzo: number, importo?: number) =>
  ({ codice, descrizione: codice, qta: dec(qta), prezzo: dec(prezzo), importo: importo != null ? dec(importo) : dec(qta * prezzo), spesa: false });

const documento = (tipo: string, numero: string, data: string, importo: number, righe: any[] = [], calcolo: any = null, congelato = false): any =>
  ({ id: numero, tipo, numero, data, importo: dec(importo), fattura_id: null, liquidazione_id: null, incasso: null, solleciti: 0, sollecitata_il: null, correzione: null, calcolo, congelato_il: congelato ? '2026-10-31' : null, righe });

const sc = (sconto: number, pct_agente: number, pct_sub: number) =>
  ({ id: `s-${sconto}`, mandante_id: 'f1', sconto: dec(sconto), pct_agente: dec(pct_agente), pct_sub: dec(pct_sub), valido_dal: '2020-01-01' });

const pagamento = (importo: number): any => ({ id: `pag-${importo}`, numero: `P-${importo}`, data: '2026-06-18', importo: dec(importo), superato: false, primo_documento_conferma: null });

/** Dati minimi: fornitore f1 (maturato), scaglione 0 % → 16 % / 8 %, cliente c1, subagente s1. */
const S = (maturazione: 'maturato' | 'fatturato' = 'maturato'): any => ({
  oggi: '2026-12-04',
  scaglioni: [sc(0, 16, 8)],
  fornitori: new Map([['f1', { id: 'f1', nome: 'PACKARA B.V.', maturazione, giorni_conferma: 30, giorno_bollettino: 10, giorni_incasso: 60, spese_base_provvigione: false, raggruppamento: 'documento', scaglioni_esatti: false }]]),
  clienti: new Map([['c1', { id: 'c1', nome: "L'ARCOBALENO", piva: null }]]),
  subagenti: new Map([['s1', { id: 's1', nome: 'GRANATA RICCARDO', attivo: true }]]),
  eccezioni: [],
  interscambio: [{ id: 'i1', subagente_id: 's1', cliente_id: 'c1', mandante_id: 'f1', codice: 'C', sconto: dec(0), pct_subagente: null, regola_mensile: null, valido_dal: '2020-01-01', valido_al: null }],
  bollettini: [], liquidazioni_chiuse: [], pratiche: [], fotografie: new Map(),
});

const pratica = (documenti: any[], pagamenti: any[] = []): any => ({
  id: 'p1', numero: 'OF/2022/001', mandante_id: 'f1', cliente_id: 'c1', data: '2022-05-26',
  raggruppamento: null, annullata: false,
  ordini: [{ id: 'o1', numero: '23083', data: '2022-05-26', importo: dec(764.37), superato: false, primo_documento_conferma: null }],
  conferme: [], proforma: [], pagamenti,
  righe: { ordine: [riga('A', 1, 764.37, 764.37)], conferma: [], fattura: [riga('A', 1, 750.51, 750.51)] },
  documenti,
});

const fattura = (importo = 750.51) => documento('fattura', 'F-1', '2022-06-01', importo, [riga('A', 1, importo, importo)]);

describe('k1 — base provvigione: un pagamento è base solo se è il saldo scontato (D-265)', () => {
  it('un acconto/parziale (382,18 su 750,51) non è base: resta la fattura', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(382.18)]);
    expect(Number(baseProvvigione(p, d))).toBe(750.51);
  });

  it('un pagamento scontato entro la soglia (735,50 su 750,51) è la base', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(735.5)]);
    expect(Number(baseProvvigione(p, d))).toBe(735.5);
  });

  it('più pagamenti: vale la loro somma (382,18 + 368,33 = 750,51 → base 750,51)', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(382.18), pagamento(368.33)]);
    expect(Number(baseProvvigione(p, d))).toBe(750.51);
  });

  it('un pagamento a 0 non è una base (D-60): resta la fattura', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(0)]);
    expect(Number(baseProvvigione(p, d))).toBe(750.51);
  });
});

describe('k1 — riepilogo provvigione coerente (D-265)', () => {
  it('caso Packara (ordine 764,37, fattura 750,51, acconto 382,18, 16 % / 8 %): 750,51 / 120,08 / 60,04 / 60,04', () => {
    const p = pratica([fattura(750.51)], [pagamento(382.18)]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(750.51);
    expect(det.provvigione!.a_decobrands).toBe(120.08); // 750,51 × 16 %
    expect(det.provvigione!.a_subagente).toBe(60.04); // 750,51 × 8 %
    expect(det.provvigione!.margine).toBe(60.04);
    // in modalità documento le percentuali restano le nominali dello scaglione (D-199)
    expect(det.provvigione!.agente).toBe(16);
    expect(det.provvigione!.sub).toBe(8);
    expect(det.provvigione!.margine_pct).toBe(8);
  });

  it('pagamento scontato 735,50 su 750,51: la stessa base per Decobrands e subagente', () => {
    const p = pratica([fattura(750.51)], [pagamento(735.5)]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(735.5);
    expect(det.provvigione!.a_decobrands).toBe(r2(120.08 * 735.5 / 750.51)); // 117,68
    expect(det.provvigione!.a_subagente).toBe(58.84); // 735,50 × 8 %
    expect(det.provvigione!.margine).toBe(r2(120.08 * 735.5 / 750.51 - 58.84));
    expect(det.provvigione!.agente).toBe(16);
    expect(det.provvigione!.sub).toBe(8);
  });

  it('la stessa sul fatturato: nessuna differenza nel riquadro', () => {
    const p = pratica([fattura(750.51)]);
    const det = dettaglioPratica({ ...S('fatturato'), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.a_decobrands).toBe(120.08);
    expect(det.provvigione!.a_subagente).toBe(60.04);
    expect(det.provvigione!.margine).toBe(60.04);
  });

  it('senza fattura (prevista D-183): base = stima dell\'ordine e percentuali giuste', () => {
    const p = pratica([]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(764.37); // base = ordine
    expect(det.provvigione!.a_decobrands).toBe(122.30); // 764,37 × 16 %
    expect(det.provvigione!.a_subagente).toBe(61.15); // 764,37 × 8 %
    expect(det.provvigione!.margine).toBe(61.15);
    expect(det.provvigione!.agente).toBe(16);
    expect(det.provvigione!.sub).toBe(8);
  });
});
