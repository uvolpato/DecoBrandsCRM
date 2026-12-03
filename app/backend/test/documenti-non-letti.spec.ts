// Prova del comando di servizio `documenti:non-letti` (D-262): elenca i documenti abbinati mai letti
// (stato abbinato, letto_il NULL, tentativi 0) e li rimette in coda. Pura lettura in --prova.
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { PrismaService } from '../src/prisma.service';
import { analizza, rimettiInCoda } from '../src/documenti-non-letti';
import { svuota } from './svuota';

let db: PrismaService;
let n = 0;

async function arrivo(opts: { stato?: string; letto_il?: Date | null; tentativi?: number; bollettino_id?: bigint | null; pratica_id?: bigint | null } = {}) {
  return db.documenti_in_arrivo.create({
    data: {
      origine: 'email', file_nome: `d${++n}.pdf`, stato: opts.stato ?? 'abbinato',
      ricevuto_il: new Date('2026-09-04T10:00:00Z'), letto_il: opts.letto_il ?? null, tentativi: opts.tentativi ?? 0,
      file_hash: createHash('sha256').update(String(++n)).digest('hex'), file_percorso: `in_arrivo/d${n}.pdf`,
      abbinato_bollettino_id: opts.bollettino_id ?? null, abbinato_pratica_id: opts.pratica_id ?? null,
    },
  });
}

beforeAll(async () => { db = new PrismaService(); });
afterAll(async () => { await db.$disconnect(); });
beforeEach(async () => { await svuota(db); });

describe('analizza (elenco dei non letti, pura lettura)', () => {
  it('trova solo i documenti abbinati mai letti (bollettino e pratica), non i letti né gli errori', async () => {
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Gasper GmbH' } } } }, attivo: true } });
    const b = await db.bollettini_testata.create({ data: { mandante_id: f.id, linea: 'rappresentanza', mese: 11, anno: 2026 } });
    const c = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Vivaio Rossi' } } } });
    const p = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, cliente_id: c.id, mandante_ragione_sociale: 'Gasper GmbH', cliente_ragione_sociale: 'Vivaio Rossi', numero_ordine: 'OF/2026/099', data_ordine: new Date('2026-09-01') } });

    const bollettino = await arrivo({ bollettino_id: b.id }); // abbinato, mai letto
    const pratica = await arrivo({ pratica_id: p.id }); // abbinato, mai letto
    await arrivo({ stato: 'da_controllare', letto_il: new Date() }); // letto: non è nel caso
    await arrivo({ letto_il: new Date() }); // abbinato ma letto: non è nel caso
    await arrivo({ tentativi: 3 }); // errore riletto 3 volte: non è «mai letto»

    const righe = await analizza(db);
    expect(righe.map((r) => String(r.id)).sort()).toEqual([String(bollettino.id), String(pratica.id)].sort());
    // pura lettura: non scrive niente
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: bollettino.id } })).stato).toBe('abbinato');
  });
});

describe('rimettiInCoda', () => {
  it('mette il documento in coda, azzerando i tentativi', async () => {
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Gasper GmbH' } } } }, attivo: true } });
    const b = await db.bollettini_testata.create({ data: { mandante_id: f.id, linea: 'rappresentanza', mese: 11, anno: 2026 } });
    const d = await arrivo({ bollettino_id: b.id });
    await rimettiInCoda(db, d.id);
    expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ stato: 'in_coda', tentativi: 0, errore: null });
  });
});
