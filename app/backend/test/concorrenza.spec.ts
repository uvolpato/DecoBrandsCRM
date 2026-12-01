import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

// Concorrenza sulle operazioni critiche (V13, D-36): due richieste insieme → una riesce, l'altra
// riceve un messaggio chiaro (409/400); il database resta coerente. Prove aggiunte dal pacchetto
// a5 (prova notturna di multiutenza), per le operazioni che non avevano ancora una prova insieme:
// note sulla stessa pratica (D-247), scarto dello stesso documento, versioni delle percentuali.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-concorrenza.it';
const PW = 'password-di-prova';

async function creaUtente(username: string, area: string, livello: string) {
  await db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo: 'utente',
      aree: { create: [{ area, livello }] }, password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
}

async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}

let op1: Awaited<ReturnType<typeof entra>>;
let op2: Awaited<ReturnType<typeof entra>>;
let adm1: Awaited<ReturnType<typeof entra>>;
let adm2: Awaited<ReturnType<typeof entra>>;
let pratica: bigint;
let fornitore: bigint; // mandante con scaglioni per le percentuali
const op1Id = async () => (await db.utenti.findUniqueOrThrow({ where: { username: 'op1-conc' } })).id;
const op2Id = async () => (await db.utenti.findUniqueOrThrow({ where: { username: 'op2-conc' } })).id;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await creaUtente('op1-conc', 'provvigioni', 'operatore');
  await creaUtente('op2-conc', 'provvigioni', 'operatore');
  await creaUtente('adm1-conc', 'dati', 'responsabile');
  await creaUtente('adm2-conc', 'dati', 'responsabile');
  [op1, op2, adm1, adm2] = await Promise.all([entra('op1-conc'), entra('op2-conc'), entra('adm1-conc'), entra('adm2-conc')]);

  const forn = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Fornitore Concorrenza' } } } }, attivo: true } });
  const cli = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Cliente Concorrenza' } } } });
  pratica = (await db.ordini_fornitore_testata.create({
    data: {
      mandante_id: forn.id, cliente_id: cli.id,
      mandante_ragione_sociale: 'Fornitore Concorrenza', cliente_ragione_sociale: 'Cliente Concorrenza',
      numero_ordine: 'OF/2026/902', data_ordine: new Date('2026-08-01'), importo_merce: 100,
    },
  })).id;

  // mandante con una versione di scaglioni in vigore (per la prova delle percentuali)
  fornitore = (await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Fornitore Percentuali Concorrenza' } } } }, attivo: true } })).id;
  await db.provvigioni_scaglioni.createMany({ data: [
    { mandante_id: fornitore, sconto_min: 0, pct_agente: 20, pct_subagente: 11, valido_dal: new Date('2025-01-01') },
    { mandante_id: fornitore, sconto_min: 5, pct_agente: 14, pct_subagente: 7, valido_dal: new Date('2025-01-01') },
    { mandante_id: fornitore, sconto_min: 100, pct_agente: 0, pct_subagente: 0, valido_dal: new Date('2025-01-01') },
  ] });
}, 120_000);

afterAll(async () => {
  await svuota(db);
  await app.close();
});

describe('due note insieme sulla stessa pratica (D-247)', () => {
  it('entrambe salvate, ognuna col suo autore (dalla sessione, mai mescolata)', async () => {
    const esiti = await Promise.allSettled([
      op1.post(`/pratiche/${pratica}/note`, { testo: 'nota di op1' }),
      op2.post(`/pratiche/${pratica}/note`, { testo: 'nota di op2' }),
    ]);
    expect(esiti.map((e) => (e.status === 'fulfilled' ? (e.value as any).status : 0)).sort()).toEqual([201, 201]);
    const note = await db.note_pratica.findMany({ where: { pratica_id: pratica } });
    expect(note).toHaveLength(2);
    const autoreDi = new Map(note.map((n) => [n.testo, n.utente_id]));
    expect(autoreDi.get('nota di op1')).toBe(await op1Id());
    expect(autoreDi.get('nota di op2')).toBe(await op2Id());
  });
});

describe('lo stesso documento scartato da due utenti insieme (V13, D-36)', () => {
  it('uno 204 e uno 409: resta un solo scarto, mai un doppio', async () => {
    const d = await db.documenti_in_arrivo.create({ data: {
      origine: 'email', file_nome: 'scarto-conteso.pdf', stato: 'da_controllare',
      file_hash: 'e'.repeat(64), file_percorso: 'in_arrivo/scarto-conteso.pdf',
      ricevuto_il: new Date('2026-09-01T10:00:00Z'),
    } });
    const esiti = await Promise.allSettled([
      op1.post(`/documenti/${d.id}/scarta`, { motivo: 'Doppione' }),
      op2.post(`/documenti/${d.id}/scarta`, { motivo: 'Altro' }),
    ]);
    expect(esiti.map((e) => (e.status === 'fulfilled' ? (e.value as any).status : 0)).sort()).toEqual([204, 409]);
    const x = await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: d.id } });
    expect(x.stato).toBe('scartato');
    expect([await op1Id(), await op2Id()]).toContain(x.scartato_da);
  });
});

describe('percentuali: due amministratori insieme sulla stessa data (V13, D-36)', () => {
  it('una 201 e una 400 «usa la correzione»: una sola versione, nessuna rotta', async () => {
    const corpo = {
      valido_dal: '2027-06-01',
      scaglioni: [
        { sconto_min: 0, pct_agente: 21, pct_subagente: 11 },
        { sconto_min: 5, pct_agente: 14, pct_subagente: 7 },
        { sconto_min: 100, pct_agente: 0, pct_subagente: 0 },
      ],
    };
    const esiti = await Promise.allSettled([
      adm1.post(`/mandanti/${fornitore}/percentuali`, corpo),
      adm2.post(`/mandanti/${fornitore}/percentuali`, corpo),
    ]);
    const stati = esiti.map((e) => (e.status === 'fulfilled' ? (e.value as any).status : 0)).sort();
    expect(stati).toEqual([201, 400]);
    const rifiutata = esiti.find((e) => e.status === 'fulfilled' && (e.value as any).status === 400) as PromiseFulfilledResult<any>;
    expect(rifiutata.value.body.message).toMatch(/usa la correzione/);
    // una sola versione alla data, con le sue tre soglie (mai doppia né rotta)
    expect(await db.provvigioni_scaglioni.count({ where: { mandante_id: fornitore, valido_dal: new Date('2027-06-01') } })).toBe(3);
  });
});
