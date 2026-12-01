import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

// D-247 §19: note sul documento e sulla pratica. Autore e data dal server (V12): il corpo non può
// impostarli. Testo vuoto rifiutato, permessi: chi vede legge, chi modifica scrive. Niente modifica
// né cancellazione.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-note.it';
const PW = 'password-di-prova';

async function creaUtente(username: string, livello: string) {
  await db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo: 'utente',
      aree: { create: [{ area: 'provvigioni', livello }] }, password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
}
async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}

let op: Awaited<ReturnType<typeof entra>>;
let op2: Awaited<ReturnType<typeof entra>>;
let lett: Awaited<ReturnType<typeof entra>>;
let opId: bigint;
let lettId: bigint;
let pratica: bigint;

/** Un documento in arrivo da controllare, senza campi letti (per la prova della nota di correzione). */
async function creaDoc(k: number) {
  return (await db.documenti_in_arrivo.create({
    data: {
      origine: 'email', file_nome: `doc-${k}.pdf`, stato: 'da_controllare',
      file_hash: createHash('sha256').update('nota-' + k).digest('hex'),
      file_percorso: `in_arrivo/2026/20260901/doc-${k}.pdf`,
      ricevuto_il: new Date('2026-09-01T10:00:00Z'),
    },
  })).id;
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await creaUtente('op-nota', 'operatore');
  await creaUtente('op-nota-2', 'operatore');
  await creaUtente('lett-nota', 'lettura');
  [op, op2, lett] = await Promise.all([entra('op-nota'), entra('op-nota-2'), entra('lett-nota')]);
  opId = (await db.utenti.findUniqueOrThrow({ where: { username: 'op-nota' } })).id;
  lettId = (await db.utenti.findUniqueOrThrow({ where: { username: 'lett-nota' } })).id;

  const forn = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Fornitore Note' } } } }, attivo: true } });
  const cli = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Cliente Note' } } } });
  const t = await db.ordini_fornitore_testata.create({
    data: {
      mandante_id: forn.id, cliente_id: cli.id,
      mandante_ragione_sociale: 'Fornitore Note', cliente_ragione_sociale: 'Cliente Note',
      numero_ordine: 'OF/2026/901', data_ordine: new Date('2026-08-01'), importo_merce: 100,
    },
  });
  pratica = t.id;
}, 120_000);

afterAll(async () => {
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  // prima si svuota (il TRUNCATE … CASCADE toglie anche note_pratica), poi si eliminano gli utenti
  // (note_pratica → utenti è RESTRICT, quindi l'ordine conta)
  await svuota(db);
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]);
  await app.close();
});

describe('POST /api/pratiche/:id/note — nota sulla pratica', () => {
  it('salva con autore dalla sessione (mai dal corpo) e data del server', async () => {
    const r = await op.post(`/pratiche/${pratica}/note`, { testo: '  telefonata con il mandante  ' }).expect(201);
    expect(r.body).toMatchObject({ testo: 'telefonata con il mandante', autore: 'Prova op-nota', creato_il: expect.any(String) });
    const n = await db.note_pratica.findFirstOrThrow({ where: { pratica_id: pratica } });
    expect(n.utente_id).toBe(opId); // non è la sessione di nessun altro
    expect(n.testo).toBe('telefonata con il mandante');
  });

  it('il corpo non può impostare l’autore: un campo estraneo è rifiutato (400)', async () => {
    await op.post(`/pratiche/${pratica}/note`, { testo: 'x', utente_id: String(lettId) }).expect(400);
    expect(await db.note_pratica.count({ where: { pratica_id: pratica } })).toBe(1);
  });

  it('più note in ordine cronologico inverso, ognuna col suo autore', async () => {
    await op2.post(`/pratiche/${pratica}/note`, { testo: 'seconda nota' }).expect(201);
    const r = await op.get(`/pratiche/${pratica}/note`).expect(200);
    expect(r.body.note).toHaveLength(2);
    expect(r.body.note[0].testo).toBe('seconda nota'); // la più recente in alto
    expect(r.body.note[0].autore).toBe('Prova op-nota-2');
    expect(r.body.note[1].autore).toBe('Prova op-nota');
    expect(new Date(r.body.note[0].creato_il).getTime()).toBeGreaterThanOrEqual(new Date(r.body.note[1].creato_il).getTime());
  });

  it('testo vuoto o solo spazi rifiutato; oltre 4000 rifiutato; pratica inesistente 404', async () => {
    await op.post(`/pratiche/${pratica}/note`, { testo: '   ' }).expect(400);
    await op.post(`/pratiche/${pratica}/note`, { testo: 'x'.repeat(4001) }).expect(400);
    await op.post('/pratiche/999999999/note', { testo: 'x' }).expect(404);
  });

  it('permessi: chi vede legge, chi non modifica non scrive (403)', async () => {
    await lett.get(`/pratiche/${pratica}/note`).expect(200);
    await lett.post(`/pratiche/${pratica}/note`, { testo: 'non posso' }).expect(403);
  });
});

describe('PUT /api/documenti/:id — nota nella correzione', () => {
  it('salva la nota con la correzione e il dettaglio la restituisce; vuota = NULL', async () => {
    const id = await creaDoc(1);
    const r = await op.put(`/documenti/${id}`, { testata: { tipo: 'fattura', numero: 'F-N1' }, righe: [], note: '  nota sul documento  ' }).expect(200);
    expect(r.body.note).toBe('nota sul documento');
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).note).toBe('nota sul documento');
    const det = await op.get(`/documenti/${id}`).expect(200);
    expect(det.body.note).toBe('nota sul documento');

    // una nota vuota si svuota (NULL), non si lascia lo spazio
    const r2 = await op.put(`/documenti/${id}`, { testata: { tipo: 'fattura', numero: 'F-N1' }, righe: [], note: '   ' }).expect(200);
    expect(r2.body.note).toBeNull();
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).note).toBeNull();
  });

  it('oltre 4000 caratteri rifiutato; senza note nel corpo resta quella precedente', async () => {
    const id = await creaDoc(2);
    await op.put(`/documenti/${id}`, { testata: { tipo: 'fattura', numero: 'F-N2' }, righe: [], note: 'prima' }).expect(200);
    await op.put(`/documenti/${id}`, { testata: { tipo: 'fattura', numero: 'F-N2' }, righe: [], note: 'x'.repeat(4001) }).expect(400);
    // senza `note` nel corpo la nota non si tocca (altri flussi correggono senza passarla)
    await op.put(`/documenti/${id}`, { testata: { tipo: 'fattura', numero: 'F-N3' }, righe: [] }).expect(200);
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).note).toBe('prima');
  });
});
