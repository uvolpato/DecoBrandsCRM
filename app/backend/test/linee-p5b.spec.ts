// D-226 §19, pacchetto P5b: il tipo di provvigione è del fornitore, non della linea (D-121). Una
// chiusura di qualsiasi linea blocca il cambio: prima del fix `ultimaChiusura` usava il default
// Rappresentanza e una chiusura solo in Distribuzione non bloccava il cambio.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

const PW = 'password-di-prova';
const DOMINIO = '@prova-linee-p5b.it';
const MESSAGGIO = 'Il tipo di provvigione non si cambia dopo la prima chiusura (bollettino verificato o trimestre liquidato)';

let app: NestExpressApplication;
let db: PrismaService;
let uid: bigint;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  uid = (await db.utenti.create({
    data: {
      username: 'linee5b', email: 'linee5b' + DOMINIO, nome: 'Linee P5b', ruolo: 'utente',
      aree: { create: [{ area: 'dati', livello: 'responsabile' }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  })).id;
});

afterAll(async () => {
  await svuota(db);
  await app.close();
});

async function entra() {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente: 'linee5b', password: PW }).expect(200)).body.csrf as string;
  return {
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}

let n = 0;
async function fornitore() {
  const sf = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: `Fornitore P5b ${++n}` } });
  return (await db.mandanti.create({ data: { cliente: { create: { soggetto_id: sf.id } }, tipo_provvigione: 'fatturato', attivo: true } })).id;
}

// Una chiusura è un bollettino con chiuso_il valorizzato (D-11): nessuna liquidazione, che vale per tutti i fornitori.
async function chiudiBollettino(fid: bigint, linea: string) {
  await db.bollettini_testata.create({ data: { mandante_id: fid, linea, anno: 2026, mese: 1, stato: 'verificato', chiuso_il: new Date('2026-02-01'), chiuso_da: uid } });
}

describe('tipo di provvigione si blocca con una chiusura di qualsiasi linea (D-226, D-121)', () => {
  it('chiusura solo in Distribuzione → cambio rifiutato', async () => {
    const fid = await fornitore();
    await chiudiBollettino(fid, 'distribuzione');
    const a = await entra();
    const r = await a.put('/mandanti/' + fid, { tipo_provvigione: 'maturato' }).expect(409);
    expect(r.body.message).toBe(MESSAGGIO);
  });

  it('nessuna chiusura → cambio accettato', async () => {
    const fid = await fornitore();
    const a = await entra();
    const r = await a.put('/mandanti/' + fid, { tipo_provvigione: 'maturato' }).expect(200);
    expect(r.body.tipo_provvigione).toBe('maturato');
  });

  it('chiusura in Rappresentanza → rifiutato come prima', async () => {
    const fid = await fornitore();
    await chiudiBollettino(fid, 'rappresentanza');
    const a = await entra();
    await a.put('/mandanti/' + fid, { tipo_provvigione: 'maturato' }).expect(409);
  });
});
