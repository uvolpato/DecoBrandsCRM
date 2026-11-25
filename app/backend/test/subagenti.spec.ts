// Prova delle API dei subagenti (agenti di Integra, D-225): sola lettura, niente CRUD.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Module } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { SubagentiController } from '../src/subagenti';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';

@Module({ imports: [AppModule], controllers: [SubagentiController] })
class ProvaModule {}

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-sub.it';
const PW = 'password-di-prova';
const id: Record<string, string> = {};

async function crea(username: string, ruolo: string, area = 'dati', livello = 'operatore') {
  const u = await db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username,
      ruolo: ruolo === 'superutente' ? 'superutente' : 'utente',
      password_hash: await cifra(PW), deve_cambiare_password: false,
      aree: ruolo === 'superutente' ? undefined : { create: [{ area, livello }] },
    },
  });
  id[username] = String(u.id);
}

const sessioni: Record<string, Awaited<ReturnType<typeof apri>>> = {};
const entra = async (utente: string) => (sessioni[utente] ??= await apri(utente));
async function apri(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const r = await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200);
  const csrf = r.body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
    del: (p: string) => agente.delete('/api' + p).set('x-csrf-token', csrf),
  };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [ProvaModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);

  if (!(await db.utenti.findFirst({ where: { ruolo: 'superutente' } }))) await crea('super', 'superutente');
  await crea('ammi', 'amministratore');
  await db.utenti.create({
    data: { username: 'lett', email: 'lett' + DOMINIO, nome: 'Prova lett', ruolo: 'utente', password_hash: await cifra(PW), deve_cambiare_password: false,
      aree: { create: [{ area: 'dati', livello: 'lettura' }] } },
  }).then((u) => { id.lett = String(u.id); });
  await db.utenti.create({
    data: { username: 'oper', email: 'oper' + DOMINIO, nome: 'Prova oper', ruolo: 'utente', password_hash: await cifra(PW), deve_cambiare_password: false,
      aree: { create: [{ area: 'dati', livello: 'operatore' }] } },
  }).then((u) => { id.oper = String(u.id); });
});

afterAll(async () => {
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]).catch(() => {});
  await svuota(db);
  await app.close();
});

describe('subagenti (agenti di Integra, D-225)', () => {
  it('elenco richiede dati.consulta', async () => {
    await (await entra('lett')).get('/subagenti').expect(200);
    await (await entra('oper')).get('/subagenti').expect(200);
  });
  it('elenco: 4 agenti dal seed, nome dal soggetto, codice Integra', async () => {
    const r = await (await entra('oper')).get('/subagenti').expect(200);
    expect(r.body).toHaveLength(4);
    const bastasin = r.body.find((x: any) => x.codice === 'SUB01');
    expect(bastasin).toBeDefined();
    expect(bastasin.nome).toBe('Stefano Bastasin'); // D-225: nome+cognome dal soggetto
    expect(bastasin.agente_padre_id).toBeNull();
  });
  it('scheda per id', async () => {
    const el = await (await entra('oper')).get('/subagenti').expect(200);
    const s = await (await entra('oper')).get('/subagenti/' + el.body[0].id).expect(200);
    expect(s.body.codice).toBe(el.body[0].codice);
    expect(s.body.nome).toBe(el.body[0].nome);
  });
  it('scheda inesistente: 404', async () => {
    await (await entra('oper')).get('/subagenti/999999').expect(404);
  });
  it('nessuna creazione/modifica a mano (D-225): il post non esiste più', async () => {
    await (await entra('oper')).post('/subagenti', { codice: 'X', nome: 'Anna', cognome: 'Rossi' }).expect(404);
  });
});
