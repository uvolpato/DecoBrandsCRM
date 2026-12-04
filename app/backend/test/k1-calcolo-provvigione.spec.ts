// k1 — Riepilogo della provvigione: una sola base per Decobrands, subagente e riga «Base provvigione»
// (D-265 §19, corr. 2). Un pagamento è base solo quando l'incasso della fattura è **chiuso come pagato**
// e ci sono pagamenti; altrimenti resta la fattura (nessuno sconto). Lo sconto a mano vince sull'automatica.
// Caso di produzione OF/2022/001 (ordine 764,37, fattura 750,51, maturato, 16 % / 8 %): un acconto di
// 382,18 non è base (incasso non chiuso) → 750,51 / 120,08 / 60,04 / 60,04.
import { Prisma } from '@prisma/client';
import { dettaglioPratica } from '../src/pratiche';
import { baseProvvigione } from '../src/motore/motore';

/* eslint-disable @typescript-eslint/no-explicit-any */
const Dec = Prisma.Decimal;
const dec = (x: number) => new Dec(x);
const r2 = (x: number) => new Dec(x).toDecimalPlaces(2, Dec.ROUND_HALF_UP).toNumber();

const riga = (codice: string, qta: number, prezzo: number, importo?: number) =>
  ({ codice, descrizione: codice, qta: dec(qta), prezzo: dec(prezzo), importo: importo != null ? dec(importo) : dec(qta * prezzo), spesa: false });

const documento = (tipo: string, numero: string, data: string, importo: number, righe: any[] = [], calcolo: any = null, congelato = false, incasso: any = null): any =>
  ({ id: numero, tipo, numero, data, importo: dec(importo), fattura_id: null, liquidazione_id: null, incasso, solleciti: 0, sollecitata_il: null, correzione: null, sconto_anticipato: null, sconto_anticipato_motivo: null, calcolo, congelato_il: congelato ? '2026-10-31' : null, righe });

const sc = (sconto: number, pct_agente: number, pct_sub: number) =>
  ({ id: `s-${sconto}`, mandante_id: 'f1', sconto: dec(sconto), pct_agente: dec(pct_agente), pct_sub: dec(pct_sub), valido_dal: '2020-01-01' });

const pagamento = (importo: number): any => ({ id: `pag-${importo}`, numero: `P-${importo}`, data: '2026-06-18', importo: dec(importo), superato: false, primo_documento_conferma: null });

/** Incasso segnato a mano «pagata» (rotta PUT /api/documenti/:id/incasso): per simulare l'incasso chiuso. */
const pagata = (): any => ({ stato: 'pagata', dal: '2026-12-04', nota: null });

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

describe('k1 — base provvigione: l\'incassato è base solo a incasso chiuso pagato (D-265 corr. 2)', () => {
  it('un acconto/parziale (382,18 su 750,51) con incasso non chiuso: resta la fattura', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(382.18)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(750.51);
  });

  it('pagamento 735,50 e incasso chiuso pagato: base 735,50', () => {
    const d = fattura(750.51);
    d.incasso = pagata();
    const p = pratica([d], [pagamento(735.5)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(735.5);
  });

  it('pagamento 735,50 ma incasso non chiuso: base 750,51 (nessuno sconto automatico)', () => {
    const d = fattura(750.51);
    const p = pratica([d], [pagamento(735.5)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(750.51);
  });

  it('più pagamenti con incasso pagato: vale la loro somma (382,18 + 368,33 = 750,51)', () => {
    const d = fattura(750.51);
    d.incasso = pagata();
    const p = pratica([d], [pagamento(382.18), pagamento(368.33)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(750.51);
  });

  it('un pagamento a 0 non è una base (D-60): resta la fattura anche a incasso pagato', () => {
    const d = fattura(750.51);
    d.incasso = pagata();
    const p = pratica([d], [pagamento(0)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(750.51);
  });

  it('sconto a mano (50,51 €) vince sulla regola automatica: base 700', () => {
    const d = fattura(750.51);
    d.sconto_anticipato = '50.51'; d.sconto_anticipato_motivo = 'accordo';
    const p = pratica([d], [pagamento(735.5)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(700);
  });

  it('documento congelato: invariato anche con sconto a mano e pagamenti (D-183)', () => {
    const d = fattura(750.51);
    d.congelato_il = '2026-10-31';
    d.sconto_anticipato = '50.51'; d.sconto_anticipato_motivo = 'accordo';
    const p = pratica([d], [pagamento(735.5)]);
    expect(Number(baseProvvigione(p, d, S()))).toBe(750.51);
  });
});

describe('k1 — riepilogo provvigione coerente (D-265 corr. 2)', () => {
  it('caso Packara (ordine 764,37, fattura 750,51, acconto 382,18, incasso non chiuso): 750,51 / 120,08 / 60,04 / 60,04', () => {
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
    expect(det.provvigione!.sconto_anticipato).toBeNull();
  });

  it('pagamento 735,50 e incasso chiuso pagato: la stessa base 735,50 per Decobrands e subagente', () => {
    const d = fattura(750.51);
    d.incasso = pagata();
    const p = pratica([d], [pagamento(735.5)]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(735.5);
    expect(det.provvigione!.a_decobrands).toBe(r2(120.08 * 735.5 / 750.51)); // 117,68
    expect(det.provvigione!.a_subagente).toBe(58.84); // 735,50 × 8 %
    expect(det.provvigione!.margine).toBe(r2(120.08 * 735.5 / 750.51 - 58.84));
    expect(det.provvigione!.agente).toBe(16);
    expect(det.provvigione!.sub).toBe(8);
    expect(det.provvigione!.sconto_anticipato).toEqual({ importo: r2(750.51 - 735.5), manuale: false, motivo: null });
  });

  it('pagamento 735,50 ma incasso non chiuso: base 750,51, nessuno sconto', () => {
    const p = pratica([fattura(750.51)], [pagamento(735.5)]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(750.51);
    expect(det.provvigione!.sconto_anticipato).toBeNull();
  });

  it('sconto a mano con motivo: base ridotta e fonte manuale nel riquadro', () => {
    const d = fattura(750.51);
    d.sconto_anticipato = '50.51'; d.sconto_anticipato_motivo = 'pagamento anticipato concordato';
    const p = pratica([d]);
    const det = dettaglioPratica({ ...S(), pratiche: [p] }, 'p1')!;
    expect(det.provvigione!.imponibile).toBe(700);
    expect(det.provvigione!.a_decobrands).toBe(r2(120.08 * 700 / 750.51)); // 112,00
    expect(det.provvigione!.a_subagente).toBe(56); // 700 × 8 %
    expect(det.provvigione!.sconto_anticipato).toEqual({ importo: 50.51, manuale: true, motivo: 'pagamento anticipato concordato' });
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
