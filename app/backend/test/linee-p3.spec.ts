// D-226 §19, pacchetto P3: la linea attraversa i calcoli (caricaDati, ultimaChiusura) e le API di
// periodo. Qui si prova che i fatti di una linea non entrano mai nei calcoli dell'altra e che `?linea`
// fuori dai valori è un 400.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { caricaDati, ultimaChiusura } from '../src/motore/dati';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

const OGGI = '2026-09-04';
const PW = 'password-di-prova';
const DOMINIO = '@prova-linee-p3.it';

let app: NestExpressApplication;
let db: PrismaService;
let f: bigint;
let uid: bigint;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  uid = (await db.utenti.create({
    data: {
      username: 'linee', email: 'linee' + DOMINIO, nome: 'Linee', ruolo: 'utente',
      aree: { create: [{ area: 'provvigioni', livello: 'operatore' }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  })).id;
  // un fornitore e un cliente con percentuali e pratiche in entrambe le linee (stesso fornitore/cliente)
  const sf = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Fornitore P3' } });
  const sc = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Cliente P3' } });
  const fornitore = await db.fornitori.create({ data: { soggetto_id: sf.id, abilitato_rappresentanza: true, abilitato_distribuzione: true } });
  const cliente = await db.clienti.create({ data: { soggetto_id: sc.id } });
  f = fornitore.id;
  await db.provvigioni_scaglioni.createMany({ data: [
    { fornitore_id: f, linea: 'rappresentanza', sconto_min: 0, pct_agente: 5, pct_subagente: 2, valido_dal: new Date('2026-01-01') },
    { fornitore_id: f, linea: 'distribuzione', sconto_min: 0, pct_agente: 9, pct_subagente: 4, valido_dal: new Date('2026-01-01') },
  ] });
  await db.ordini_fornitore_testata.createMany({ data: [
    { fornitore_id: f, linea: 'rappresentanza', numero_ordine: 'OF/2026/1', data_ordine: new Date('2026-03-01'), cliente_id: cliente.id, fornitore_ragione_sociale: 'Fornitore P3', cliente_ragione_sociale: 'Cliente P3' },
    { fornitore_id: f, linea: 'distribuzione', numero_ordine: 'OF/2026/2', data_ordine: new Date('2026-03-01'), cliente_id: cliente.id, fornitore_ragione_sociale: 'Fornitore P3', cliente_ragione_sociale: 'Cliente P3' },
  ] });
});

afterAll(async () => {
  await svuota(db);
  await app.close();
});

describe('linea nei calcoli (P3, D-226)', () => {
  it('caricaDati carica solo la linea richiesta: pratiche e scaglioni separati', async () => {
    const SR = await caricaDati(db, OGGI, 'rappresentanza');
    const SD = await caricaDati(db, OGGI, 'distribuzione');
    expect(SR.pratiche.map((p) => p.numero)).toEqual(['OF/2026/1']);
    expect(SD.pratiche.map((p) => p.numero)).toEqual(['OF/2026/2']);
    expect(SR.scaglioni.map((s) => s.pct_agente.toString())).toEqual(['5']);
    expect(SD.scaglioni.map((s) => s.pct_agente.toString())).toEqual(['9']);
  });

  it('ultimaChiusura vale per linea: un bollettino chiuso in Rappresentanza non chiude la Distribuzione', async () => {
    await db.bollettini_testata.create({
      data: { fornitore_id: f, linea: 'rappresentanza', anno: 2026, mese: 5, stato: 'verificato', chiuso_il: new Date('2026-05-15'), chiuso_da: uid },
    });
    expect(await ultimaChiusura(db, f, 'rappresentanza')).toBe('2026-05-31');
    expect(await ultimaChiusura(db, f, 'distribuzione')).toBeNull();
  });

  it('una liquidazione chiusa in una linea non compare nell\'altra', async () => {
    await db.liquidazioni.create({ data: { linea: 'rappresentanza', anno: 2026, trimestre: 2, chiusa_da: null, totali: {} } });
    expect((await caricaDati(db, OGGI, 'rappresentanza')).liquidazioni_chiuse).toHaveLength(1);
    expect((await caricaDati(db, OGGI, 'distribuzione')).liquidazioni_chiuse).toHaveLength(0);
  });
});

describe('linea nelle API (P3, D-226)', () => {
  it('?linea fuori dai valori ammessi → 400 su tutte le viste di periodo', async () => {
    const agente = request.agent(app.getHttpServer());
    const csrf = (await agente.post('/api/accesso/entra').send({ utente: 'linee', password: PW }).expect(200)).body.csrf as string;
    for (const p of ['/oggi', '/analisi', '/pratiche', '/bollettini', '/liquidazioni', '/liquidazione/report', '/pagamenti/solleciti']) {
      await agente.get('/api' + p + '?linea=sbagliata').set('x-csrf-token', csrf).expect(400);
    }
  });
});
