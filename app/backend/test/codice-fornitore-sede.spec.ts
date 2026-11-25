import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';
import { codiceValidoSede, sediPerCodice } from '../src/codici-fornitore';
import { propostaDocumento, type Letto } from '../src/proposta';

// Codice del fornitore per sede (D-234 §19) e sedi pure fuori dall'elenco dei Soggetti (D-235 §19).
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-sede-codice.it';
const PW = 'password-di-prova';

async function creaUtente(username: string, ruoloSistema: string, livelloDati: string) {
  return db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo: ruoloSistema,
      aree: { create: [{ area: 'dati', livello: livelloDati }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
}

const sessioni: Record<string, Awaited<ReturnType<typeof apri>>> = {};
async function apri(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const r = await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200);
  const csrf = r.body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}
const entra = async (u: string) => (sessioni[u] ??= await apri(u));

const LETTO = (l: Partial<Letto>): Letto => ({
  tipo: 'ordine', fornitore_id: null, fornitore: null, numero: null, numero_ordine_fornitore: null,
  data: null, codice_cliente: null, cliente: null, cliente_id: null, piva_cliente: null,
  importo: null, mese: null, anno: null, riferimento_fattura: null, righe: [], ...l,
});

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  if (!(await db.utenti.findFirst({ where: { ruolo: 'superutente' } }))) {
    await db.utenti.create({ data: { username: 'super-sede', email: 'super-sede' + DOMINIO, nome: 'Super', ruolo: 'superutente', password_hash: await cifra(PW), deve_cambiare_password: false } });
  }
  await creaUtente('oper-sede', 'utente', 'operatore');
});

afterAll(async () => {
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]);
  await svuota(db);
  await app.close();
});

/** Soggetto (sede) + riga `sedi` verso il padrone; restituisce gli id. */
async function creaSede(padroneSoggettoId: bigint, indirizzo: string) {
  const sedeSoggetto = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Sede ' + indirizzo, indirizzo, paese: 'IT' } });
  const sede = await db.sedi.create({ data: { soggetto_id: padroneSoggettoId, sede_soggetto_id: sedeSoggetto.id, tipo: 'SP', spedizione: true } });
  return { sedeSoggettoId: sedeSoggetto.id, sedeId: sede.id };
}

describe('codice del fornitore per sede (D-234)', () => {
  let fornitoreId: bigint;
  let clienteId: bigint;
  let clienteSoggettoId: bigint;
  let sedeA: { sedeSoggettoId: bigint; sedeId: bigint };
  let sedeB: { sedeSoggettoId: bigint; sedeId: bigint };

  beforeAll(async () => {
    const f = await db.fornitori.findFirstOrThrow({ orderBy: { id: 'asc' } });
    fornitoreId = f.id;
    const soggetto = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Padrone Sede', piva_paese: 'IT', piva_numero: '99999999991', paese: 'IT' } });
    clienteSoggettoId = soggetto.id;
    const cliente = await db.clienti.create({ data: { soggetto_id: soggetto.id, codice: 'PADRE', attivo: true } });
    clienteId = cliente.id;
    await db.interscambio.create({ data: { cliente_id: cliente.id, fornitore_id: fornitoreId, codice_cliente_fornitore: 'K-100', valido_dal: new Date('2025-01-01') } });
    sedeA = await creaSede(soggetto.id, 'Via Alfa 1');
    sedeB = await creaSede(soggetto.id, 'Via Beta 2');
  });

  it('codice proprio della sede: si scrive e si legge dal dettaglio del cliente', async () => {
    const a = await entra('oper-sede');
    await a.put(`/clienti/${clienteId}/sedi/${sedeA.sedeId}/codice-fornitore`, { fornitore_id: Number(fornitoreId), codice: 'K-A1' }).expect(200);
    const r = await a.get(`/clienti/${clienteId}/sedi`).expect(200);
    const rigaA = r.body.sedi.find((s: { id: string }) => s.id === String(sedeA.sedeId));
    const rigaB = r.body.sedi.find((s: { id: string }) => s.id === String(sedeB.sedeId));
    expect(rigaA.codici).toContainEqual({ fornitore_id: String(fornitoreId), fornitore: expect.any(String), codice: 'K-A1', proprio: true });
    expect(rigaB.codici).toContainEqual({ fornitore_id: String(fornitoreId), fornitore: expect.any(String), codice: 'K-100', proprio: false });
  });

  it('sede senza codice → eredita quello del cliente padrone', async () => {
    const va = await codiceValidoSede(db, fornitoreId, sedeA.sedeSoggettoId);
    const vb = await codiceValidoSede(db, fornitoreId, sedeB.sedeSoggettoId);
    expect(va).toEqual({ codice: 'K-A1', proprio: true });
    expect(vb).toEqual({ codice: 'K-100', proprio: false });
  });

  it('documento con il codice di una sede → riconosce il cliente padrone', async () => {
    const p = await propostaDocumento(db, LETTO({ fornitore_id: fornitoreId, codice_cliente: 'K-A1' }));
    expect(p.abbinamento?.cliente_id).toBe(clienteId);
  });

  it('due sedi di padroni diversi con lo stesso codice → resta ambiguo', async () => {
    // un secondo cliente con una sede che ha lo stesso codice proprio K-DOPPIO
    const s2 = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Padrone Due', piva_paese: 'IT', piva_numero: '99999999992', paese: 'IT' } });
    const c2 = await db.clienti.create({ data: { soggetto_id: s2.id, attivo: true } });
    const sede2 = await creaSede(s2.id, 'Via Gamma 3');
    await db.codici_fornitore.upsert({
      where: { fornitore_id_soggetto_id: { fornitore_id: fornitoreId, soggetto_id: sedeA.sedeSoggettoId } },
      create: { fornitore_id: fornitoreId, soggetto_id: sedeA.sedeSoggettoId, codice: 'K-DOPPIO' },
      update: { codice: 'K-DOPPIO' },
    });
    await db.codici_fornitore.create({ data: { fornitore_id: fornitoreId, soggetto_id: sede2.sedeSoggettoId, codice: 'K-DOPPIO' } });
    const sedi = await sediPerCodice(db, fornitoreId, 'K-DOPPIO');
    const padroni = [...new Set(sedi.map((s) => String(s.cliente_id)))];
    expect(sedi.length).toBe(2);
    expect(padroni).toContain(String(clienteId));
    expect(padroni).toContain(String(c2.id));
    const p = await propostaDocumento(db, LETTO({ fornitore_id: fornitoreId, codice_cliente: 'K-DOPPIO' }));
    expect(p.abbinamento).toBeNull();
  });

  it('codice vuoto annulla: la sede torna a ereditare', async () => {
    const a = await entra('oper-sede');
    await a.put(`/clienti/${clienteId}/sedi/${sedeA.sedeId}/codice-fornitore`, { fornitore_id: Number(fornitoreId), codice: null }).expect(200);
    const va = await codiceValidoSede(db, fornitoreId, sedeA.sedeSoggettoId);
    expect(va).toEqual({ codice: 'K-100', proprio: false });
  });
});

describe('sedi pure fuori dall\'elenco dei Soggetti (D-235)', () => {
  it('la sede pura non sta in Tutti e sta nel segmento Sedi, col conteggio giusto', async () => {
    const padrone = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Catena', piva_paese: 'IT', piva_numero: '99999999993', paese: 'IT' } });
    const sede = await creaSede(padrone.id, 'Via Sede Pura 1');

    const a = await entra('oper-sede');
    const tutti = await a.get('/soggetti?vista=tutti&righe=200').expect(200);
    const sedi = await a.get('/soggetti?vista=sedi&righe=200').expect(200);

    // la sede pura esce da Tutti
    expect(tutti.body.righe.map((r: { id: string }) => r.id)).not.toContain(String(sede.sedeSoggettoId));
    // ma sta in Sedi, con «sede di …» verso il padrone
    const riga = sedi.body.righe.find((r: { id: string }) => r.id === String(sede.sedeSoggettoId));
    expect(riga).toBeTruthy();
    expect(riga.sede_di).toBe('Catena');
    // il conteggio del segmento Sedi include la sede pura
    expect(sedi.body.conteggi.sedi).toBeGreaterThanOrEqual(1);
  });
});
