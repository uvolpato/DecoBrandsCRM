// D-226 §19: la linea separa percentuali, agenzie, bollettini e liquidazioni. Qui si prova che una
// riga `distribuzione` non entra mai nel calcolo di una pratica di Rappresentanza: il filtro sta nel
// caricamento dei dati del motore (caricaDatiPratica), l'unico punto che legge gli scaglioni per pratica.
import 'dotenv/config';
import { PrismaService } from '../src/prisma.service';
import { caricaDatiPratica } from '../src/motore/dati';
import { svuota } from './svuota';

const OGGI = '2026-09-04';
let db: PrismaService;

beforeAll(async () => {
  db = new PrismaService();
  await svuota(db);
});

afterAll(async () => {
  await svuota(db);
  await db.$disconnect();
});

describe('linea (D-226)', () => {
  it('scaglioni distribuzione dello stesso fornitore non cambiano il calcolo di una pratica di Rappresentanza', async () => {
    const soggettoF = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Fornitore Linea' } });
    const soggettoC = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Cliente Linea' } });
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto_id: soggettoF.id } }, attivo: true } });
    const c = await db.clienti.create({ data: { soggetto_id: soggettoC.id } });
    await db.provvigioni_scaglioni.createMany({ data: [
      { mandante_id: f.id, linea: 'rappresentanza', sconto_min: 0, pct_agente: 5, pct_subagente: 2, valido_dal: new Date('2026-01-01') },
      { mandante_id: f.id, linea: 'distribuzione', sconto_min: 0, pct_agente: 99, pct_subagente: 99, valido_dal: new Date('2026-01-01') },
    ] });
    const p = await db.ordini_fornitore_testata.create({ data: {
      mandante_id: f.id, linea: 'rappresentanza', numero_ordine: 'OF/2026/1', data_ordine: new Date('2026-03-01'), cliente_id: c.id,
      mandante_ragione_sociale: 'Fornitore Linea', cliente_ragione_sociale: 'Cliente Linea',
    } });
    const S = await caricaDatiPratica(db, p.id, OGGI);
    // solo lo scaglione di Rappresentanza entra nei dati del motore: la % distribuzione (99) è esclusa
    expect(S!.scaglioni.map((s) => s.pct_agente.toString())).toEqual(['5']);
  });
});
