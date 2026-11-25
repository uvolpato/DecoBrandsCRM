// D-226 §19, pacchetto P5: la linea chiude i punti rimasti aperti (P3 §8, P4 §6): solleciti per
// linea, `linea` nel dettaglio del bollettino, id del padrone per un soggetto-sede.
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
const DOMINIO = '@prova-linee-p5.it';

let app: NestExpressApplication;
let db: PrismaService;
let fornitore: bigint;
let padrone: bigint;
let sede: bigint;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await db.utenti.create({
    data: {
      username: 'linee5', email: 'linee5' + DOMINIO, nome: 'Linee P5', ruolo: 'utente',
      aree: { create: [{ area: 'provvigioni', livello: 'operatore' }, { area: 'dati', livello: 'operatore' }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
  const sf = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Fornitore P5' } });
  fornitore = (await db.fornitori.create({ data: { soggetto_id: sf.id, abilitato_rappresentanza: true, abilitato_distribuzione: true } })).id;
  // un padrone con una sede: il soggetto-sede deve esporre l'id del padrone (D-226)
  const sp = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Padrone P5' } });
  const ss = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Sede P5' } });
  padrone = sp.id;
  sede = ss.id;
  await db.sedi.create({ data: { soggetto_id: padrone, sede_soggetto_id: sede, tipo: 'punto_vendita' } });
});

afterAll(async () => {
  await svuota(db);
  await app.close();
});

async function entra() {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente: 'linee5', password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p).set('x-csrf-token', csrf),
  };
}

describe('solleciti per linea (P5, D-226)', () => {
  it('?linea fuori dai valori ammessi → 400 su conferme e bollettini', async () => {
    const a = await entra();
    await a.get('/solleciti/conferme?linea=sbagliata').expect(400);
    await a.get('/solleciti/bollettini?fornitore_id=' + fornitore + '&anno=2026&mese=1&linea=sbagliata').expect(400);
  });

  it('?linea valido → 200 (default rappresentanza se assente)', async () => {
    const a = await entra();
    await a.get('/solleciti/conferme').expect(200);
    await a.get('/solleciti/conferme?linea=distribuzione').expect(200);
    await a.get('/solleciti/bollettini?fornitore_id=' + fornitore + '&anno=2026&mese=1&linea=distribuzione').expect(200);
  });
});

describe('linea nel dettaglio del bollettino (P5, D-226)', () => {
  it('GET /bollettini/:id restituisce la linea della riga', async () => {
    const b = await db.bollettini_testata.create({ data: { fornitore_id: fornitore, linea: 'distribuzione', anno: 2026, mese: 1 } });
    const a = await entra();
    await a.get('/bollettini/' + b.id).expect(200).expect((r) => {
      expect(r.body.linea).toBe('distribuzione');
    });
  });
});

describe('sede del cliente con id (P5, D-226)', () => {
  it('la lista dà sede_di e sede_di_id per un soggetto-sede', async () => {
    const a = await entra();
    // D-235 §19: la sede pura sta nel segmento Sedi, non più in Tutti
    await a.get('/soggetti?vista=sedi').expect(200).expect((r) => {
      const riga = r.body.righe.find((x: { id: string }) => x.id === String(sede));
      expect(riga.sede_di).toBe('Padrone P5');
      expect(riga.sede_di_id).toBe(String(padrone));
    });
  });

  it('il dettaglio dà sede_di e sede_di_id per un soggetto-sede', async () => {
    const a = await entra();
    await a.get('/soggetti/' + sede).expect(200).expect((r) => {
      expect(r.body.sede_di).toBe('Padrone P5');
      expect(r.body.sede_di_id).toBe(String(padrone));
    });
  });
});
