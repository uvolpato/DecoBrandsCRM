// Prova della selezione multipla (D-255 §19): scarto multiplo da Documenti, recupera ed elimina
// multipli dagli Scartati. Tutto o niente (V13), un evento per documento, id unici/limite, permessi.
import 'dotenv/config';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra as cifraPassword } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { svuota } from './svuota';

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-selezione-multipla.it';
const PW = 'password-di-prova';
const token: Record<string, string> = {};

async function creaUtente(username: string, ruolo: string, aree: { area: string; livello: string }[]) {
  return db.utenti.create({
    data: { username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo, aree: { create: aree }, password_hash: await cifraPassword(PW), deve_cambiare_password: false },
  });
}
async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const r = await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200);
  token[utente] = r.body.csrf as string;
  return agente;
}
const invia = (agente: Awaited<ReturnType<typeof entra>>, utente: string, rotta: string, corpo: object = {}) =>
  agente.post(rotta).set('x-csrf-token', token[utente]).send(corpo);

let ammi: Awaited<ReturnType<typeof entra>>;
let resp: Awaited<ReturnType<typeof entra>>;
let oper: Awaited<ReturnType<typeof entra>>;

let n = 0;
/** Un documento con il suo file su disco, nello stato voluto (con i campi numero). */
async function documento(stato: 'da_controllare' | 'scartato', nome = 'doc') {
  const k = ++n;
  const contenuto = Buffer.from('%PDF-1.4\n% ' + nome + ' ' + k + '\n%%EOF\n');
  const hash = createHash('sha256').update(contenuto).digest('hex');
  const percorso = `in_arrivo/2026/20260901/${hash}.pdf`;
  const radice = process.env.DOCUMENTI_DIR!;
  await mkdir(dirname(join(radice, percorso)), { recursive: true });
  await writeFile(join(radice, percorso), contenuto);
  const d = await db.documenti_in_arrivo.create({
    data: {
      origine: 'caricamento', file_nome: `Prova_${nome}_${k}.pdf`, file_hash: hash, file_percorso: percorso,
      stato, tipo: 'fattura', ricevuto_il: new Date('2026-09-01T08:00:00Z'),
      ...(stato === 'scartato' ? { scartato_il: new Date(), motivo_scarto: 'Doppione' } : {}),
    },
  });
  await db.documenti_campi.create({ data: { documento_id: d.id, campo: 'numero', valore_letto: 'F-' + k, affidabilita: 0.95, verificato: false } });
  return d;
}
const fileCè = async (id: bigint) => {
  const d = await db.documenti_in_arrivo.findUnique({ where: { id } });
  if (!d) return false;
  return access(join(process.env.DOCUMENTI_DIR!, d.file_percorso)).then(() => true, () => false);
};
const eventi = (id: bigint) => db.registro.count({ where: { entita: 'documento', entita_id: id } });

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await creaUtente('ammi-sm', 'amministratore', [{ area: 'provvigioni', livello: 'responsabile' }]);
  await creaUtente('resp-sm', 'utente', [{ area: 'provvigioni', livello: 'responsabile' }]);
  await creaUtente('oper-sm', 'utente', [{ area: 'provvigioni', livello: 'operatore' }]);
  [ammi, resp, oper] = await Promise.all([entra('ammi-sm'), entra('resp-sm'), entra('oper-sm')]);
}, 120_000);

afterAll(async () => {
  await svuota(db);
  await app.close();
});

describe('D-255 selezione multipla: scarto (Documenti)', () => {
  it('scarta più documenti insieme: motivo e nota per tutti, un evento ciascuno', async () => {
    const a = await documento('da_controllare', 'a');
    const b = await documento('da_controllare', 'b');
    await invia(oper, 'oper-sm', '/api/documenti/scarta', { ids: [Number(a.id), Number(b.id)], motivo: 'Doppione', nota: 'arrivati due volte' }).expect(204);
    for (const id of [a.id, b.id]) {
      expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).toMatchObject({ stato: 'scartato', motivo_scarto: 'Doppione', nota_scarto: 'arrivati due volte' });
      expect(await eventi(id)).toBe(1);
    }
  });

  it('tutto o niente: un id già scartato ferma tutto con 409 e non cambia nessuno', async () => {
    const a = await documento('da_controllare', 'a');
    const b = await documento('scartato', 'b');
    await invia(oper, 'oper-sm', '/api/documenti/scarta', { ids: [Number(a.id), Number(b.id)], motivo: 'Altro' }).expect(409);
    expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ stato: 'da_controllare' });
    expect(await eventi(a.id)).toBe(0);
  });

  it('id doppi o oltre il limite (200) → 400', async () => {
    const a = await documento('da_controllare', 'a');
    await invia(oper, 'oper-sm', '/api/documenti/scarta', { ids: [Number(a.id), Number(a.id)], motivo: 'Altro' }).expect(400);
    const troppi = Array.from({ length: 201 }, (_, i) => i + 1);
    await invia(oper, 'oper-sm', '/api/documenti/scarta', { ids: troppi, motivo: 'Altro' }).expect(400);
    await invia(oper, 'oper-sm', '/api/documenti/scarta', { ids: [], motivo: 'Altro' }).expect(400);
  });
});

describe('D-255 selezione multipla: recupera ed elimina (Scartati)', () => {
  it('recupera più scartati insieme: tornano da controllare, un evento ciascuno', async () => {
    const a = await documento('scartato', 'a');
    const b = await documento('scartato', 'b');
    await invia(oper, 'oper-sm', '/api/scartati/recupera', { ids: [Number(a.id), Number(b.id)] }).expect(204);
    for (const id of [a.id, b.id]) {
      expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).toMatchObject({ stato: 'da_controllare', scartato_il: null, motivo_scarto: null });
      expect(await eventi(id)).toBe(1);
    }
  });

  it('recupera: tutto o niente, un id non più scartato ferma con 409', async () => {
    const a = await documento('scartato', 'a');
    const b = await documento('da_controllare', 'b');
    await invia(oper, 'oper-sm', '/api/scartati/recupera', { ids: [Number(a.id), Number(b.id)] }).expect(409);
    expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ stato: 'scartato' });
    expect(await eventi(a.id)).toBe(0);
  });

  it('elimina più scartati: righe, campi e file tolti, un evento ciascuno; un responsabile non amministratore → 403', async () => {
    const a = await documento('scartato', 'a');
    const b = await documento('scartato', 'b');
    expect(await fileCè(a.id)).toBe(true);
    await invia(resp, 'resp-sm', '/api/scartati/elimina', { ids: [Number(a.id), Number(b.id)] }).expect(403);
    expect(await db.documenti_in_arrivo.findUnique({ where: { id: a.id } })).not.toBeNull();

    await invia(ammi, 'ammi-sm', '/api/scartati/elimina', { ids: [Number(a.id), Number(b.id)] }).expect(204);
    for (const id of [a.id, b.id]) {
      expect(await db.documenti_in_arrivo.findUnique({ where: { id } })).toBeNull();
      expect(await db.documenti_campi.count({ where: { documento_id: id } })).toBe(0);
      expect(await fileCè(id)).toBe(false);
      expect(await eventi(id)).toBe(1);
    }
  });

  it('elimina: tutto o niente, un id non più scartato ferma con 409 e non tocca i file', async () => {
    const a = await documento('scartato', 'a');
    const b = await documento('da_controllare', 'b');
    await invia(ammi, 'ammi-sm', '/api/scartati/elimina', { ids: [Number(a.id), Number(b.id)] }).expect(409);
    expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ stato: 'scartato' });
    expect(await fileCè(a.id)).toBe(true);
  });
});
