import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { rmSync } from 'node:fs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { caricaDati } from '../src/motore/dati';
import { fattiAnalisi, righeLiquidazione } from '../src/motore/motore';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { svuota } from './svuota';

// a2 — pagamento caricato dopo la proforma e prima della fattura: «Il campo Importo deve essere un
// numero positivo». Un pagamento è solo un segno (D-60), può arrivare prima della fattura (acconto sulla
// proforma) e con importo 0 (nessun importo letto): il DTO non deve rifiutarlo.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-a2.it';
const PW = 'password-di-prova';
const CARTELLA = process.env.DOCUMENTI_DIR!;
let op: Awaited<ReturnType<typeof entra>>;
let base: { id: bigint; cliente_id: bigint; mandante_id: bigint };

async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    carica: (dati: Buffer, nome: string) => agente.post('/api/documenti/carica').set('x-csrf-token', csrf).attach('file', dati, nome),
  };
}
const pdf = (t: string) => Buffer.from(`%PDF-1.4\n% ${t}\n%%EOF\n`);

beforeAll(async () => {
  rmSync(CARTELLA, { recursive: true, force: true });
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await db.utenti.create({ data: {
    username: 'op-a2', email: 'op-a2' + DOMINIO, nome: 'Prova', ruolo: 'utente',
    aree: { create: [{ area: 'provvigioni', livello: 'operatore' }] }, password_hash: await cifra(PW), deve_cambiare_password: false,
  } });
  op = await entra('op-a2');
  base = await db.ordini_fornitore_testata.findFirstOrThrow({ where: { numero_ordine: 'OF/2026/041' } });
}, 120_000);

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
  rmSync(CARTELLA, { recursive: true, force: true });
});

/** Pratica nuova con ordine e proforma, senza fattura (stato «confermata»). */
async function praticaConProforma(numero: string) {
  const a = (await op.carica(pdf('ordine ' + numero), 'ordine-' + numero + '.pdf').expect(201)).body;
  const r = (await op.post(`/documenti/${a.id}/abbina`, {
    tipo: 'ordine', numero, data: '2026-09-01', importo: 300, cliente_id: Number(base.cliente_id), mandante_id: Number(base.mandante_id),
  }).expect(201)).body;
  await op.post(`/pratiche/${r.pratica.id}/documenti`, { tipo: 'proforma', numero: 'PF-' + numero, data: '2026-09-02', importo: 300 }).expect(201);
  const p = (await op.get(`/pratiche/${r.pratica.id}`).expect(200)).body;
  expect(p.stato).toBe('confermata');
  return r.pratica.id as string;
}

describe('a2 — pagamento prima della fattura', () => {
  it('un pagamento con importo 0 si registra prima della fattura, come solo segno', async () => {
    const pid = await praticaConProforma('AB-A2-0');
    const S0 = await caricaDati(db, '2026-09-04');
    const liq0 = JSON.stringify(righeLiquidazione(S0, 2026, 3)), fatti0 = JSON.stringify(fattiAnalisi(S0));

    const r = (await op.post(`/pratiche/${pid}/documenti`, { tipo: 'pagamento', data: '2026-09-04', importo: 0 }).expect(201)).body;

    const pag = r.altri.find((x: any) => x.tipo === 'pagamento');
    expect(pag).toMatchObject({ tipo: 'pagamento', importo: 0 });
    const p = (await op.get(`/pratiche/${pid}`).expect(200)).body;
    expect(p.pagato).toBe(true);
    // nessun effetto sulle provvigioni (D-60): il pagamento è solo un segno
    const S1 = await caricaDati(db, '2026-09-04');
    expect(JSON.stringify(righeLiquidazione(S1, 2026, 3))).toBe(liq0);
    expect(JSON.stringify(fattiAnalisi(S1))).toBe(fatti0);
  });

  it('un pagamento senza importo (dal file letto come 0) si abbina dalla coda', async () => {
    const pid = await praticaConProforma('AB-A2-C');
    // un file in coda già letto: tipo pagamento e importo_totale 0, come lo può leggere il lettore
    const d = await db.documenti_in_arrivo.create({
      data: {
        origine: 'caricamento', file_nome: 'bonifico.pdf', file_hash: 'b'.repeat(64),
        file_percorso: 'in_arrivo/bonifico.pdf', stato: 'da_controllare', tipo: 'pagamento',
        mandante_id: base.mandante_id, livello: 'affidabile',
      },
    });
    await db.documenti_campi.createMany({ data: [
      { documento_id: d.id, campo: 'data', valore_letto: '2026-09-04' },
      { documento_id: d.id, campo: 'importo_totale', valore_letto: '0' },
    ] });
    const r = (await op.post(`/documenti/${d.id}/abbina`, { pratica_id: Number(pid) }).expect(201)).body;
    const pag = r.altri.find((x: any) => x.tipo === 'pagamento');
    expect(pag).toMatchObject({ tipo: 'pagamento', importo: 0, arrivo_id: String(d.id) });
  });
});
