import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { caricaDati } from '../src/motore/dati';
import { baseDoc, baseProvvigione, r2, trovaDocumento } from '../src/motore/motore';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { svuota } from './svuota';

// D-265 §19 (corr. 2): sconto per pagamento anticipato a mano sulla fattura (importo o base, motivo
// obbligatorio). Riduce la base di Decobrands e subagente, registra l'evento, rifiuta senza permesso.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-sconto.it';
const PW = 'password-di-prova';
const Dec = Prisma.Decimal;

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
  return { put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b) };
}
let op: Awaited<ReturnType<typeof entra>>, lett: Awaited<ReturnType<typeof entra>>;

/** Una fattura aperta (né congelata né liquidata) del seed. */
async function fatturaAperta() {
  return db.ordini_fornitore_documenti.findFirstOrThrow({ where: { tipo: 'fattura', congelato_il: null, liquidazione_id: null } });
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await creaUtente('op-sconto', 'operatore');
  await creaUtente('lett-sconto', 'lettura');
  [op, lett] = await Promise.all([entra('op-sconto'), entra('lett-sconto')]);
}, 120_000);

afterAll(async () => {
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  await svuota(db);
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]);
  await app.close();
});

describe('PUT /api/documenti-fiscali/:id/sconto-anticipato', () => {
  it('sconto a mano (importo) con motivo: base ridotta per il motore ed evento crud.create', async () => {
    const d = await fatturaAperta();
    const r = await op.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'importo', valore: 50, motivo: 'pagamento anticipato' }).expect(200);
    expect(r.body).toMatchObject({ documento_id: String(d.id), sconto_anticipato: 50, motivo: 'pagamento anticipato' });

    const S = await caricaDati(db);
    const { pratica: p, doc } = trovaDocumento(S, d.numero)!;
    expect(doc.sconto_anticipato).toBe('50.00');
    expect(Number(baseProvvigione(p, doc, S))).toBe(Number(r2(baseDoc(doc).minus(new Dec(50)))));

    const evento = await db.registro.findFirst({ where: { codice: 'crud.create', entita: 'sconto_anticipato' } });
    expect(evento).toBeTruthy();
    expect(evento!.dettaglio).toMatchObject({ documento_id: String(d.id), prima: null, dopo: { sconto_anticipato: 50, motivo: 'pagamento anticipato' } });
  });

  it('sconto come base: lo sconto è fattura − base', async () => {
    const d = await fatturaAperta();
    const fattura = new Dec((d.calcolo as any)?.base ?? d.importo);
    const r = await op.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'base', valore: Number(fattura.minus(30)), motivo: 'base concordata' }).expect(200);
    expect(r.body.sconto_anticipato).toBe(30);
  });

  it('motivo mancante 400, permesso 403 senza modifica, nota di credito 400, congelato 409', async () => {
    const d = await fatturaAperta();
    await op.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'importo', valore: 10 }).expect(400); // motivo mancante
    await op.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'importo', valore: 10, motivo: '   ' }).expect(400); // motivo vuoto
    await op.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'importo', valore: -1, motivo: 'x' }).expect(400); // importo negativo
    await lett.put(`/documenti-fiscali/${d.id}/sconto-anticipato`, { tipo: 'importo', valore: 10, motivo: 'x' }).expect(403); // senza modifica

    const nota = await db.ordini_fornitore_documenti.findFirstOrThrow({ where: { tipo: 'nota_credito', congelato_il: null } });
    await op.put(`/documenti-fiscali/${nota.id}/sconto-anticipato`, { tipo: 'importo', valore: 10, motivo: 'x' }).expect(400); // solo fatture

    // il seed non ha fatture congelate: se ne congela una per provare il blocco del periodo chiuso (D-183)
    const congelata = await db.ordini_fornitore_documenti.findFirstOrThrow({ where: { tipo: 'fattura', liquidazione_id: null, id: { not: d.id } } });
    await db.ordini_fornitore_documenti.update({ where: { id: congelata.id }, data: { congelato_il: new Date() } });
    await op.put(`/documenti-fiscali/${congelata.id}/sconto-anticipato`, { tipo: 'importo', valore: 10, motivo: 'x' }).expect(409); // periodo chiuso
  });
});
