// Prova dell'import completo da Integra (P2, D-228): importaIntegra su un'anagrafica vuota,
// in una transazione; --prova fa rollback. Il ponte finto decobrands_ponte_prova è riempito e
// svuotato da questa prova.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { PrismaService } from '../src/prisma.service';
import { importaIntegra } from '../prisma/importa-integra';
import { svuota } from './svuota';

let db: PrismaService;
let ponte: Pool;
const sqlPonte = readFileSync(join(__dirname, '..', 'prisma', 'ponte-prova.sql'), 'utf8');

const data = (s: string) => new Date(s);

async function tabelle() { await ponte.query(sqlPonte); }
async function pulisciPonte() { await ponte.query('TRUNCATE public.integra_v_clienti, public.integra_v_fornitori, public.integra_v_agenti, public.integra_v_destinazioni'); }

async function mettiCliente(r: Record<string, unknown>) {
  const base = {
    id_integra: 1, codice: 'C00001', codice_master: null, ragione_sociale: 'Cliente Uno', piva: '12345678901',
    codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'IT',
    email: null, pec: null, codice_agente: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_clienti (id_integra, codice, codice_master, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, pec, codice_agente, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [v.id_integra, v.codice, v.codice_master, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.pec, v.codice_agente, v.attivo, v.modificato_il],
  );
}

async function mettiFornitore(r: Record<string, unknown>) {
  const base = {
    id_integra: 100, codice: 'F00100', codice_master: null, ragione_sociale: 'Fornitore Uno', piva: 'DE123456789',
    codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'DE',
    email: null, pec: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_fornitori (id_integra, codice, codice_master, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, pec, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [v.id_integra, v.codice, v.codice_master, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.pec, v.attivo, v.modificato_il],
  );
}

async function mettiAgente(r: Record<string, unknown>) {
  const base = {
    id_integra: 9001, codice: '021', codice_master: 'MA9001', ragione_sociale: 'Bastasin Stefano', cognome: 'Bastasin', nome: 'Stefano',
    piva: null, codice_fiscale: null, paese: 'IT', email: null, codice_agente_padre: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_agenti (id_integra, codice, codice_master, ragione_sociale, cognome, nome, piva, codice_fiscale, paese, email, codice_agente_padre, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [v.id_integra, v.codice, v.codice_master, v.ragione_sociale, v.cognome, v.nome, v.piva, v.codice_fiscale, v.paese, v.email, v.codice_agente_padre, v.attivo, v.modificato_il],
  );
}

async function mettiSede(r: Record<string, unknown>) {
  const base = {
    id_integra: 8001, codice_master: 'MA8001', padrone_codice_master: null, tipo: 'SP', ragione_sociale: 'Sede Uno',
    piva: null, codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'IT',
    email: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_destinazioni (id_integra, codice_master, padrone_codice_master, tipo, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [v.id_integra, v.codice_master, v.padrone_codice_master, v.tipo, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.attivo, v.modificato_il],
  );
}

beforeAll(async () => {
  process.env.PONTE_URL = process.env.DATABASE_URL!.replace(/\/decobrands_db\b/, '/decobrands_ponte_prova');
  ponte = new Pool({ connectionString: process.env.PONTE_URL, max: 2 });
  await tabelle();
  db = new PrismaService();
});

afterAll(async () => {
  await pulisciPonte();
  await svuota(db);
  await db.$disconnect();
  await ponte.end();
});

beforeEach(async () => {
  await svuota(db);
  await pulisciPonte();
});

describe('importaIntegra', () => {
  it('--prova: importa tutto in una transazione e fa rollback, niente righe', async () => {
    await mettiCliente({ id_integra: 1, codice: 'C00001', codice_master: 'MA1' });
    const r = await importaIntegra(db, { prova: true });
    expect(r.clienti).toBe(1);
    expect(await db.soggetti.count()).toBe(0);
    expect(await db.clienti.count()).toBe(0);
    expect(await db.sedi.count()).toBe(0);
  });

  it('importa soggetti, clienti, fornitori, agenti e sedi (D-228)', async () => {
    await mettiCliente({ id_integra: 1, codice: 'C00001', codice_master: 'MA1', piva: '12345678901' });
    await mettiCliente({ id_integra: 2, codice: 'C00002', codice_master: 'MA2', piva: '22222222222' });
    await mettiFornitore({ id_integra: 100, codice: 'F00100', codice_master: 'MA100', piva: 'DE123456789', paese: 'DE' });
    await mettiAgente({ id_integra: 9001, codice: '021', codice_master: 'MA9001' });
    // sede pura, sede che è anche cliente (MA2), sede senza padrone
    await mettiSede({ id_integra: 8001, codice_master: 'MA8001', padrone_codice_master: 'MA1', tipo: 'SP', piva: '12345678901' });
    await mettiSede({ id_integra: 8002, codice_master: 'MA2', padrone_codice_master: 'MA1', tipo: 'DL', piva: '22222222222' });
    await mettiSede({ id_integra: 8003, codice_master: 'MA8003', padrone_codice_master: null, tipo: 'SA', piva: '33333333333' });

    const r = await importaIntegra(db, {});
    expect(r.clienti).toBe(2);
    expect(r.fornitori).toBe(1);
    expect(r.agenti).toBe(1);
    expect(r.sedi).toBe(2); // senza padrone non crea la riga
    expect(r.sedi_senza_padrone).toBe(1);
    expect(r.controlli.soggetti).toBe(6); // MA1, MA2, MA100, MA9001, MA8001, MA8003

    // sede pura: soggetto senza ruolo + riga spedizione
    const pura = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA8001' } });
    expect(await db.clienti.count({ where: { soggetto_id: pura.id } })).toBe(0);
    expect(await db.fornitori.count({ where: { soggetto_id: pura.id } })).toBe(0);
    expect(await db.sedi.findFirstOrThrow({ where: { sede_soggetto_id: pura.id } })).toMatchObject({ tipo: 'SP', spedizione: true });

    // sede che è anche cliente: stesso soggetto del cliente MA2
    const clienteB = await db.clienti.findFirstOrThrow({ where: { codice: 'C00002' } });
    const sedeCliente = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA2' } });
    expect(sedeCliente.id).toBe(clienteB.soggetto_id);

    // senza padrone: soggetto creato ma nessuna riga sedi
    const senza = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA8003' } });
    expect(await db.sedi.count({ where: { sede_soggetto_id: senza.id } })).toBe(0);
  });

  it('ogni cliente, fornitore e agente importato ha il codice Integra (D-228 §19)', async () => {
    await mettiCliente({ id_integra: 1, codice: 'C00001', codice_master: 'MA1' });
    await mettiFornitore({ id_integra: 100, codice: 'F00100', codice_master: 'MA100' });
    await mettiAgente({ id_integra: 9001, codice: '021', codice_master: 'MA9001' });
    await importaIntegra(db, {});
    expect((await db.clienti.findMany()).every((c) => c.codice)).toBe(true);
    expect((await db.fornitori.findMany()).every((f) => f.codice)).toBe(true);
    expect((await db.agenti.findMany()).every((a) => a.codice)).toBe(true);
    // D-224 §19, D-228: il codice di ruolo sta sulla tabella, non in codici_esterni
    expect(await db.codici_esterni.count()).toBe(0);
  });

  it('rifiuta un database non vuoto (D-228), --forza procede', async () => {
    await mettiCliente({ id_integra: 1, codice: 'C00001', codice_master: 'MA1' });
    await importaIntegra(db, {});
    await expect(importaIntegra(db, {})).rejects.toThrow(/non vuota/);
    // --forza salta il controllo di vuotezza (qui fallirebbe sul ruolo duplicato: non è il caso d'uso)
    await expect(importaIntegra(db, { forza: true })).rejects.not.toThrow(/non vuota/);
  });
});
