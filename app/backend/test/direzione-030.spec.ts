// 030 DIREZIONALE = Decobrands stessa (D-225): non è un subagente da pagare. Nei calcoli vale
// «nessun subagente», non compare nelle liquidazioni né nei report.
import 'dotenv/config';
import { PrismaService } from '../src/prisma.service';
import { CODICE_DIREZIONE, caricaDati } from '../src/motore/dati';
import { provvigioneDoc, righeLiquidazione } from '../src/motore/motore';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';

let db: PrismaService;
let n = 0;
let direzId: bigint;

async function scenario() {
  n++;
  const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: `Fornitore ${n}` } } } }, tipo_provvigione: 'fatturato', attivo: true } });
  const c = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: `Cliente ${n}` } } } });
  await db.provvigioni_scaglioni.create({ data: { mandante_id: f.id, sconto_min: 0, pct_agente: 10, pct_subagente: 5, valido_dal: new Date('2025-01-01') } });
  await db.interscambio.create({ data: { subagente_id: direzId, cliente_id: c.id, mandante_id: f.id, sconto: 0, valido_dal: new Date('2025-01-01') } });
  const t = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, cliente_id: c.id, mandante_ragione_sociale: `Fornitore ${n}`, cliente_ragione_sociale: `Cliente ${n}`, numero_ordine: `OF/2026/9${n}0`, data_ordine: new Date('2026-09-01') } });
  await db.ordini_fornitore_documenti.create({ data: { testata_id: t.id, tipo: 'fattura', numero: `F030-${n}`, data: new Date('2026-09-10'), importo: 1000 } });
  return { f, c };
}

beforeAll(async () => {
  db = new PrismaService();
  await svuota(db);
  await seed(db);
  // 030 DIREZIONALE e un subagente vero, creati una volta sola (il codice è univoco)
  const direz = await db.agenti.create({ data: { codice: CODICE_DIREZIONE, soggetto: { create: {   natura: 'azienda', ragione_sociale: 'DIREZIONALE'   } } } });
  await db.agenti.create({ data: { codice: '021', soggetto: { create: {   natura: 'persona', cognome: 'Rossi', nome: 'Mario'   } } } });
  direzId = direz.id;
});

afterAll(async () => {
  await svuota(db);
  await db.$disconnect();
});

describe('030 DIREZIONALE = Decobrands (D-225)', () => {
  it('il cliente con agente 030 dà tutta la provvigione a Decobrands', async () => {
    await scenario();
    const S = await caricaDati(db);
    // il 030 esce dalla mappa dei subagenti pagabili
    expect(S.subagenti.has(String(direzId))).toBe(false);
    const p = S.pratiche.find((x) => x.numero === `OF/2026/9${n}0`)!;
    const v = provvigioneDoc(S, p, p.documenti[0])!;
    expect(v.perc.subagente_id).toBeNull(); // 030 → «nessun subagente»
    expect(Number(v.sub.provvigione)).toBe(0);
    expect(Number(v.prese)).toBe(100); // 1000 × 10 %
    expect(Number(v.margine)).toBe(100); // tutta di Decobrands
  });

  it('il 030 non compare nella liquidazione', async () => {
    await scenario();
    const S = await caricaDati(db);
    const righe = righeLiquidazione(S, 2026, 3);
    expect(righe.filter((r) => r.subagente_id === String(direzId))).toHaveLength(0);
    // la pratica del cliente 030 non liquida a nessun subagente (tutta a Decobrands)
    const p = S.pratiche.find((x) => x.numero === `OF/2026/9${n}0`)!;
    expect(righe.some((r) => r.pratica_id === p.id)).toBe(false);
  });
});
