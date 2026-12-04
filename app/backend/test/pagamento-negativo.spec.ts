import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { rmSync } from 'node:fs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { importoLetto } from '../src/proposta';
import { caricaDati } from '../src/motore/dati';
import { baseProvvigione } from '../src/motore/motore';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { svuota } from './svuota';

// D-257 §19 (corr. 1): l'importo letto si prende in valore assoluto — il segno lo decide il server dal tipo
// (nota di credito negativa, tutti gli altri ≥ 0). Il meno viene da come il documento presenta l'importo, non da
// un pagamento negativo. Qui: i formati dell'estratto conto/distinta → importo positivo abbinato; la nota di
// credito resta negativa; una fattura letta negativa diventa positiva.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-n1.it';
const PW = 'password-di-prova';
const CARTELLA = process.env.DOCUMENTI_DIR!;
let op: Awaited<ReturnType<typeof entra>>;
let base: { id: bigint; cliente_id: bigint; mandante_id: bigint };
let n = 0;
const univoco = () => String(++n).padStart(64, '0');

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
    username: 'op-n1', email: 'op-n1' + DOMINIO, nome: 'Prova', ruolo: 'utente',
    aree: { create: [{ area: 'provvigioni', livello: 'operatore' }] }, password_hash: await cifra(PW), deve_cambiare_password: false,
  } });
  op = await entra('op-n1');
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

/** Pratica nuova con un ordine e una sola fattura (per la base «sconto anticipato»). */
async function praticaConFattura(numero: string, importoFattura = 300) {
  const a = (await op.carica(pdf('ordine ' + numero), 'ordine-' + numero + '.pdf').expect(201)).body;
  const r = (await op.post(`/documenti/${a.id}/abbina`, {
    tipo: 'ordine', numero, data: '2026-09-01', importo: importoFattura, cliente_id: Number(base.cliente_id), mandante_id: Number(base.mandante_id),
  }).expect(201)).body;
  await op.post(`/pratiche/${r.pratica.id}/documenti`, { tipo: 'fattura', numero: 'F-' + numero, data: '2026-09-03', importo: importoFattura }).expect(201);
  return r.pratica.id as string;
}

/** Documento in coda «da controllare» con i campi dati, per l'abbinamento che legge l'importo (V12). */
async function arrivoConCampi(tipo: string, campi: Record<string, string>) {
  const d = await db.documenti_in_arrivo.create({
    data: { origine: 'caricamento', file_nome: `prova-${n}.pdf`, file_hash: univoco(), file_percorso: `in_arrivo/prova-${n}.pdf`, stato: 'da_controllare', tipo, mandante_id: base.mandante_id, livello: 'affidabile' },
  });
  await db.documenti_campi.createMany({
    data: Object.entries(campi).map(([campo, valore_letto]) => ({ documento_id: d.id, campo, valore_letto })),
  });
  return d;
}

describe('D-257 corr. 1 — importo letto in valore assoluto, segno per tipo dal server', () => {
  it('importoLetto legge ogni formato in valore assoluto', () => {
    const casi: Array<[string | null, number | null]> = [
      ['-1.061,87', 1061.87],
      ['1.061,87-', 1061.87],
      ['(1.061,87)', 1061.87],
      ['−1.061,87', 1061.87], // meno tipografico U+2212
      ['€ -1.061,87', 1061.87],
      ['-1061.87', 1061.87],
      ['1061,87', 1061.87],
      ['1061.87', 1061.87],
      [null, null],
      ['', null],
      ['non-numero', null],
    ];
    for (const [v, atteso] of casi) expect(importoLetto(v)).toBe(atteso);
  });

  it('importoLetto con conSegno conserva il segno (storni negativi del bollettino)', () => {
    const casi: Array<[string, number | null]> = [
      ['-1.061,87', -1061.87],
      ['1.061,87-', -1061.87],
      ['(1.061,87)', -1061.87],
      ['−1.061,87', -1061.87],
      ['€ -1.061,87', -1061.87],
      ['1.061,87', 1061.87],
      ['+1.061,87', 1061.87],
    ];
    for (const [v, atteso] of casi) expect(importoLetto(v, { conSegno: true })).toBe(atteso);
    expect(importoLetto(-1061.87, { conSegno: true })).toBe(-1061.87); // numero: resta col segno
    expect(importoLetto(-1061.87)).toBe(1061.87); // numero: in valore assoluto senza conSegno
  });

  it('importoLetto: il punto senza virgola è migliaia solo a gruppi di 3 (1.234 → 1234, 1.23 → 1.23)', () => {
    const casi: Array<[string, number | null]> = [
      ['1.234', 1234],
      ['12.345', 12345],
      ['1.234.567', 1234567],
      ['1.23', 1.23],
      ['1.2', 1.2],
      ['1234.56', 1234.56],
      ['1.2345', 1.2345],
    ];
    for (const [v, atteso] of casi) expect(importoLetto(v)).toBe(atteso);
  });

  const FORMATI: Array<[string, number]> = [
    ['-1.061,87', 1061.87],
    ['1.061,87-', 1061.87],
    ['(1.061,87)', 1061.87],
    ['−1.061,87', 1061.87],
    ['€ -1.061,87', 1061.87],
  ];

  it.each(FORMATI)('un pagamento letto «%s» si abbina a %s € (positivo)', async (formato, atteso) => {
    const pid = await praticaConFattura('FMT-' + (n + 1));
    const d = await arrivoConCampi('pagamento', { data: '2026-09-05', importo_totale: formato });
    const r = (await op.post(`/documenti/${d.id}/abbina`, { pratica_id: Number(pid) }).expect(201)).body;
    expect(r.altri.find((x: any) => x.tipo === 'pagamento')).toMatchObject({ tipo: 'pagamento', importo: atteso });
  });

  it('un pagamento registrato a mano con importo negativo è rifiutato (DTO Min(0))', async () => {
    const pid = await praticaConFattura('MAN-' + (n + 1));
    await op.post(`/pratiche/${pid}/documenti`, { tipo: 'pagamento', data: '2026-09-04', importo: -1061.87 }).expect(400);
  });

  it('una fattura letta negativa diventa positiva', async () => {
    const numero = 'FAT-' + (n + 1);
    const a = (await op.carica(pdf('ordine ' + numero), 'ordine-' + numero + '.pdf').expect(201)).body;
    const r = (await op.post(`/documenti/${a.id}/abbina`, { tipo: 'ordine', numero, data: '2026-09-01', importo: 300, cliente_id: Number(base.cliente_id), mandante_id: Number(base.mandante_id) }).expect(201)).body;
    const d = await arrivoConCampi('fattura', { numero: 'F-' + numero, data: '2026-09-03', importo_totale: '-300' });
    const res = (await op.post(`/documenti/${d.id}/abbina`, { pratica_id: Number(r.pratica.id) }).expect(201)).body;
    expect(res.documenti.find((x: any) => x.tipo === 'fattura')).toMatchObject({ tipo: 'fattura', importo: 300 });
  });

  it('la nota di credito resta negativa (il segno lo decide il tipo)', async () => {
    const pid = await praticaConFattura('NC-' + (n + 1));
    const fatt = await db.ordini_fornitore_documenti.findFirstOrThrow({ where: { testata_id: BigInt(pid), tipo: 'fattura' } });
    const r = (await op.post(`/pratiche/${pid}/documenti`, { tipo: 'nota_credito', numero: 'NC-' + (n + 1), data: '2026-09-06', importo: 120, fattura_id: Number(fatt.id) }).expect(201)).body;
    expect(r.documenti.find((x: any) => x.tipo === 'nota_credito')).toMatchObject({ tipo: 'nota_credito', importo: -120 });
  });

  it('un pagamento parziale con incasso non chiuso non è una base (D-265 corr. 2): resta la fattura', async () => {
    const pid = await praticaConFattura('POS-' + (n + 1), 300);
    await op.post(`/pratiche/${pid}/documenti`, { tipo: 'pagamento', data: '2026-09-04', importo: 250 }).expect(201);
    const S = await caricaDati(db, '2026-09-05');
    const p = S.pratiche.find((x) => x.id === pid)!;
    const fatt = p.documenti.find((x) => x.tipo === 'fattura')!;
    expect(Number(baseProvvigione(p, fatt, S))).toBe(300); // 250 è un acconto, incasso non chiuso → fattura
  });
});
