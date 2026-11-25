import 'dotenv/config';
import { createHash } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { caricaDati, caricaDatiPratica, fornitoreAbilitato, giornoRoma } from '../src/motore/dati';
import { propostaDocumento, type Letto } from '../src/proposta';
import { svuota } from './svuota';

// D-236 §19: solo i fornitori abilitati alla linea entrano nella gestione delle agenzie.
// Prova il flag sul ruolo (fornitoreAbilitato), la proposta del documento (ordine di un fornitore
// non abilitato → non apre la pratica), il filtro delle viste di periodo (caricaDati), lo storico
// (caricaDatiPratica), l'elenco/ricerca e il rifiuto dell'abbinamento a mano.

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@f1test.it';
const PW = 'password-di-prova';
let op: Awaited<ReturnType<typeof entra>>;
let n = 0;

async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
    carica: (dati: Buffer, nome: string) => agente.post('/api/documenti/carica').set('x-csrf-token', csrf).attach('file', dati, nome),
  };
}
const pdf = (t: string) => Buffer.from(`%PDF-1.4\n% ${t}\n%%EOF\n`);
const giorno = (s: string) => new Date(s + 'T00:00:00Z');
const L = (over: Partial<Letto>): Letto => ({
  tipo: null, fornitore_id: null, fornitore: null, numero: null, numero_ordine_fornitore: null, data: null, codice_cliente: null, cliente: null, cliente_id: null, piva_cliente: null,
  importo: null, mese: null, anno: null, riferimento_fattura: null, righe: [], ...over,
});

async function creaFornitore(nome: string, abilitato = false) {
  return db.fornitori.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: nome } }, abilitato_rappresentanza: abilitato } });
}
async function creaCliente(nome: string) {
  return db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: nome } } } });
}
async function creaArrivo() {
  const id = await db.documenti_in_arrivo.create({
    data: { origine: 'caricamento', file_nome: `d${++n}.pdf`, stato: 'in_coda', file_hash: createHash('sha256').update(String(n)).digest('hex'), file_percorso: `in_arrivo/d${n}.pdf` },
  });
  return id.id;
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await db.utenti.create({ data: {
    username: 'f1', email: 'f1' + DOMINIO, nome: 'Prova', ruolo: 'utente',
    aree: { create: [{ area: 'provvigioni', livello: 'operatore' }, { area: 'dati', livello: 'responsabile' }] },
    password_hash: await cifra(PW), deve_cambiare_password: false,
  } });
  op = await entra('f1');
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
});

describe('fornitore abilitato alla linea (D-236)', () => {
  it('fornitoreAbilitato: falso per un fornitore nuovo, vero dopo l’abilitazione', async () => {
    await svuota(db);
    const f = await creaFornitore('Arte GmbH');
    expect(await fornitoreAbilitato(db, f.id)).toBe(false);
    await db.fornitori.update({ where: { id: f.id }, data: { abilitato_rappresentanza: true } });
    expect(await fornitoreAbilitato(db, f.id)).toBe(true);
    expect(await fornitoreAbilitato(db, f.id, 'distribuzione')).toBe(false);
  });

  it('propostaDocumento: un ordine di un fornitore non abilitato non apre la pratica', async () => {
    await svuota(db);
    const f = await creaFornitore('Gasper GmbH');
    const p = await propostaDocumento(db, L({ tipo: 'ordine', fornitore_id: f.id, numero: 'AB 1', data: '2026-09-01' }));
    expect(p.esito).toBe('fornitore_non_abilitato');
    expect(p.fornitore_non_abilitato).toMatchObject({ fornitore_id: f.id, linea: 'rappresentanza' });
    // abilitazione: l'ordine non è più bloccato (l'esito cambia, qui senza agenzia né scaglioni)
    await db.fornitori.update({ where: { id: f.id }, data: { abilitato_rappresentanza: true } });
    const q = await propostaDocumento(db, L({ tipo: 'ordine', fornitore_id: f.id, numero: 'AB 1', data: '2026-09-01' }));
    expect(q.esito).not.toBe('fornitore_non_abilitato');
  });

  it('caricaDati: solo i fornitori abilitati e i loro fatti (pratiche e bollettini)', async () => {
    await svuota(db);
    const e = await creaFornitore('Abilitato SRL', true);
    const d = await creaFornitore('Non abilitato SRL', false);
    const c = await creaCliente('Cliente A');
    for (const f of [e, d]) {
      await db.ordini_fornitore_testata.create({ data: { fornitore_id: f.id, cliente_id: c.id, fornitore_ragione_sociale: '', cliente_ragione_sociale: '', numero_ordine: 'OF/2026/' + (f.id === e.id ? '901' : '902'), data_ordine: giorno('2026-09-01') } });
      await db.bollettini_testata.create({ data: { fornitore_id: f.id, linea: 'rappresentanza', mese: 8, anno: 2026 } });
    }
    const S = await caricaDati(db, giornoRoma(new Date()), 'rappresentanza');
    expect(S.fornitori.has(String(e.id))).toBe(true);
    expect(S.fornitori.has(String(d.id))).toBe(false);
    expect(S.pratiche.map((p) => p.fornitore_id)).toEqual([String(e.id)]);
    expect(S.bollettini.map((b) => b.fornitore_id)).toEqual([String(e.id)]);
  });

  it('storico: la pratica di un fornitore disabilitato dopo resta leggibile', async () => {
    await svuota(db);
    const f = await creaFornitore('Arte GmbH', true);
    const c = await creaCliente('Cliente B');
    const t = await db.ordini_fornitore_testata.create({ data: { fornitore_id: f.id, cliente_id: c.id, fornitore_ragione_sociale: '', cliente_ragione_sociale: '', numero_ordine: 'OF/2026/910', data_ordine: giorno('2026-09-01') } });
    await db.fornitori.update({ where: { id: f.id }, data: { abilitato_rappresentanza: false } });
    const P = await caricaDatiPratica(db, t.id);
    expect(P).not.toBeNull();
    expect(P!.pratiche[0].id).toBe(String(t.id));
  });

  it('elenco: solo_abilitati restituisce solo i fornitori abilitati alla linea', async () => {
    await svuota(db);
    const e = await creaFornitore('Abilitato SRL', true);
    await creaFornitore('Non abilitato SRL', false);
    const tutti = (await op.get('/fornitori').expect(200)).body;
    expect(tutti.length).toBe(2);
    const solo = (await op.get('/fornitori?solo_abilitati=1&linea=rappresentanza').expect(200)).body;
    expect(solo.map((x: { id: string }) => x.id)).toEqual([String(e.id)]);
  });

  it('abbina a mano: rifiuto con fornitore non abilitato, poi l’abilitazione apre la pratica', async () => {
    await svuota(db);
    const f = await creaFornitore('Arte GmbH', false);
    const c = await creaCliente('Cliente C');
    // agenzia e scaglione: servono solo per la pratica dopo l'abilitazione
    await db.interscambio.create({ data: { subagente_id: null, cliente_id: c.id, fornitore_id: f.id, codice_cliente_fornitore: 'K-1', valido_dal: giorno('2025-01-01') } });
    await db.provvigioni_scaglioni.create({ data: { fornitore_id: f.id, linea: 'rappresentanza', sconto_min: 0, pct_agente: 10, pct_subagente: 2, valido_dal: giorno('2025-01-01') } });
    const a = (await op.carica(pdf('ordine'), 'Auftrag.pdf').expect(201)).body;
    const corpo = { tipo: 'ordine', numero: 'AB 999', data: '2026-09-01', importo: 100, cliente_id: Number(c.id), fornitore_id: Number(f.id) };
    const no = await op.post(`/documenti/${a.id}/abbina`, corpo).expect(409);
    expect(no.body.message).toBe('Fornitore non abilitato alla Rappresentanza: abilitalo in Fornitori prima di creare la pratica');
    expect(await db.ordini_fornitore_testata.count({ where: { fornitore_id: f.id } })).toBe(0);
    // abilitazione e riprova sullo stesso documento
    await op.put('/fornitori/' + f.id, { abilitato_rappresentanza: true }).expect(200);
    const r = (await op.post(`/documenti/${a.id}/abbina`, corpo).expect(201)).body;
    expect(r.pratica.numero).toMatch(/^OF\/2026\//);
    expect(await db.ordini_fornitore_testata.count({ where: { fornitore_id: f.id } })).toBe(1);
  });
});
