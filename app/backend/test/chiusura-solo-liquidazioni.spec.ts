// D-263 §19: il bollettino verificato congela solo i documenti delle sue righe (D-183), non chiude il
// periodo del mandante. Con un bollettino verificato e nessuna liquidazione, agenzie, percentuali ed
// eccezioni si possono creare anche con una data passata (es. 01/01/2020, la data predefinita di D-251).
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { ultimaChiusura } from '../src/motore/dati';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';

const PW = 'password-di-prova';
const DOMINIO = '@prova-chiusura-liq.it';

let app: NestExpressApplication;
let db: PrismaService;
let uid: bigint;
let fid: bigint;
let clienteId: bigint;
let subagenteId: bigint;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  uid = (await db.utenti.create({
    data: {
      username: 'chiusura', email: 'chiusura' + DOMINIO, nome: 'Chiusura', ruolo: 'amministratore',
      aree: { create: [{ area: 'dati', livello: 'responsabile' }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  })).id;
  // mandante nuovo con un bollettino verificato, per non toccare i mandanti del seed
  fid = (await db.mandanti.create({ data: { attivo: true, cliente: { create: { soggetto: { create: { natura: 'azienda' } } } } } })).id;
  await db.bollettini_testata.create({ data: { mandante_id: fid, anno: 2026, mese: 10, stato: 'verificato', chiuso_il: new Date('2026-11-05'), chiuso_da: uid } });
  clienteId = (await db.clienti.findFirstOrThrow()).id;
  subagenteId = (await db.agenti.findFirstOrThrow()).id;
  // niente liquidazioni: la chiusura per data è solo loro (D-263)
  await db.$executeRaw`UPDATE ordini_fornitore_documenti SET liquidazione_id = NULL`;
  await db.$executeRaw`UPDATE bollettini_righe SET liquidazione_id = NULL`;
  await db.liquidazioni.deleteMany();
});

afterAll(async () => {
  await svuota(db);
  await app.close();
});

async function entra() {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente: 'chiusura', password: PW }).expect(200)).body.csrf as string;
  return {
    post: (p: string, b: object) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}

describe('il bollettino verificato non chiude il mandante (D-263)', () => {
  it('ultimaChiusura è null anche con un bollettino verificato', async () => {
    expect(await ultimaChiusura(db, fid)).toBeNull();
  });

  it('nuove percentuali dal 01/01/2020: ammesse', async () => {
    const a = await entra();
    await a.post(`/mandanti/${fid}/percentuali`, { valido_dal: '2020-01-01', scaglioni: [{ sconto_min: 0, pct_agente: 10, pct_subagente: 5 }] }).expect(201);
  });

  it('nuova eccezione dal 01/01/2020: ammessa', async () => {
    const a = await entra();
    await a.post('/eccezioni', { subagente_id: Number(subagenteId), mandante_id: Number(fid), sconto_min: 0, pct_personale: 5, valido_dal: '2020-01-01' }).expect(201);
  });

  it('nuova agenzia dal 01/01/2020: ammessa', async () => {
    const a = await entra();
    await a.post(`/clienti/${clienteId}/agenzie`, { subagente_id: Number(subagenteId), mandante_id: Number(fid), sconto: 4, valido_dal: '2020-01-01' }).expect(201);
  });
});
