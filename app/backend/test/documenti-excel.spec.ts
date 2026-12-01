import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { svuota } from './svuota';
import { giornoRoma } from '../src/motore/dati';
import { sofficeDisponibile } from '../src/converti-pdf';
import * as convertiPdf from '../src/converti-pdf';

// D-250 §19: gli Excel (.xlsx, .xls) si accettano e si convertono in PDF al caricamento; l'originale
// resta accanto e si scarica dalla pagina del documento. Il doppione si conta sull'originale.

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-excel.it';
const PW = 'password-di-prova';
const CARTELLA = process.env.DOCUMENTI_DIR!;
const suDisco = (hash: string, est: string) => { const g = giornoRoma(new Date()).replace(/-/g, ''); return join(CARTELLA, 'in_arrivo', g.slice(0, 4), g, `${hash}.${est}`); };

async function creaUtente(username: string, livello: string, area = 'provvigioni') {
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
    carica: (dati: Buffer, nome: string) => agente.post('/api/documenti/carica').set('x-csrf-token', csrf).attach('file', dati, nome),
  };
}
let op: Awaited<ReturnType<typeof entra>>;
let senzaArea: Awaited<ReturnType<typeof entra>>;

const pdf = (testo: string) => Buffer.from(`%PDF-1.4\n% ${testo}\n%%EOF\n`);
const raccogli = (res: any, cb: (e: Error | null, dati?: Buffer) => void) => {
  const parti: Buffer[] = [];
  res.on('data', (c: Buffer) => parti.push(c));
  res.on('end', () => cb(null, Buffer.concat(parti)));
};
async function excelFinto(codice = 'ART-1'): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  ws.getCell('A1').value = 'Codice';
  ws.getCell('B1').value = 'Descrizione';
  ws.getCell('A2').value = codice;
  ws.getCell('B2').value = 'Articolo di prova';
  return Buffer.from(await wb.xlsx.writeBuffer());
}

beforeAll(async () => {
  rmSync(CARTELLA, { recursive: true, force: true });
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await creaUtente('op-excel', 'operatore');
  await creaUtente('dati-excel', 'responsabile', 'dati');
  [op, senzaArea] = await Promise.all([entra('op-excel'), entra('dati-excel')]);
}, 120_000);

afterAll(async () => {
  jest.restoreAllMocks();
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

describe('Excel caricato: conversione in PDF (D-250)', () => {
  (sofficeDisponibile() ? it : it.skip)('un .xlsx si accetta, si converte in PDF e l\'originale si scarica', async () => {
    const dati = await excelFinto();
    const hash = createHash('sha256').update(dati).digest('hex');
    const r = await op.carica(dati, 'ordine.xlsx').expect(201);
    const riga = await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } });
    expect(riga.file_hash).toBe(hash); // D-250: l'impronta è quella dell'originale
    expect(riga.file_percorso.endsWith('.pdf')).toBe(true);
    expect(riga.file_originale).toBe(riga.file_percorso.replace(/\.pdf$/, '.xlsx'));
    expect(existsSync(join(CARTELLA, riga.file_percorso))).toBe(true);
    expect(existsSync(join(CARTELLA, riga.file_originale!))).toBe(true);

    const pdfDati = await op.get(`/documenti/${r.body.id}/file`).buffer(true).parse(raccogli).expect(200);
    expect(pdfDati.body.subarray(0, 5).toString()).toBe('%PDF-'); // il documento è il PDF convertito
    const orig = await op.get(`/documenti/${r.body.id}/originale`).buffer(true).parse(raccogli).expect(200);
    expect(orig.headers['content-disposition']).toBe("attachment; filename*=UTF-8''ordine.xlsx");
    expect(orig.body).toEqual(dati); // l'originale è intatto
  });

  (sofficeDisponibile() ? it : it.skip)('lo stesso .xlsx caricato due volte: doppione (impronta sull\'originale)', async () => {
    const dati = await excelFinto();
    await op.carica(dati, 'ordine.xlsx').expect(201);
    await op.carica(dati, 'ordine-bis.xlsx').expect(409);
  });

  // Correzione 1: due conversioni insieme non condividono il profilo LibreOffice (ogni conversione ha
  // la sua cartella temporanea col suo profilo), quindi entrambe riescono.
  (sofficeDisponibile() ? it : it.skip)('due Excel convertiti insieme (Promise.all): entrambi 201 e PDF validi', async () => {
    const a = await excelFinto('ART-A');
    const b = await excelFinto('ART-B');
    const [ra, rb] = await Promise.all([
      op.carica(a, 'a.xlsx').expect(201),
      op.carica(b, 'b.xlsx').expect(201),
    ]);
    for (const r of [ra, rb]) {
      const riga = await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } });
      expect(riga.file_percorso.endsWith('.pdf')).toBe(true);
      expect(riga.file_originale).toBeTruthy();
      const pdfDati = await op.get(`/documenti/${r.body.id}/file`).buffer(true).parse(raccogli).expect(200);
      expect(pdfDati.body.subarray(0, 5).toString()).toBe('%PDF-');
    }
  }, 120_000);

  it('senza LibreOffice: rifiuto chiaro, evento nel registro e nessun file orfano', async () => {
    jest.spyOn(convertiPdf, 'excelInPdf').mockRejectedValue(new Error('soffice assente'));
    const dati = await excelFinto();
    const hash = createHash('sha256').update(dati).digest('hex');
    const r = await op.carica(dati, 'ordine.xlsx').expect(415);
    expect(r.body.message).toBe("Non riesco a convertire l'Excel in PDF: carica il PDF");
    expect(await db.documenti_in_arrivo.findUnique({ where: { file_hash: hash } })).toBeNull();
    expect(existsSync(suDisco(hash, 'pdf'))).toBe(false);
    expect(existsSync(suDisco(hash, 'xlsx'))).toBe(false);
    expect(await db.registro.count({ where: { codice: 'documento.upload', esito: 'errore' } })).toBe(1);
  });

  it('un PDF non ha originale (404); senza area Provvigioni il download è negato (403)', async () => {
    const id = BigInt((await op.carica(pdf('fattura'), 'fattura.pdf').expect(201)).body.id);
    await op.get(`/documenti/${id}/originale`).expect(404);
    await senzaArea.get(`/documenti/${id}/originale`).expect(403);
    await senzaArea.get('/documenti/999999999/originale').expect(403);
  });
});
