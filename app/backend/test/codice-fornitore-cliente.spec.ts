import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';
import { codiceClienteFornitore, codiceValidoSoggetto } from '../src/codici-fornitore';
import { propostaDocumento, type Letto } from '../src/proposta';

// Codice del fornitore sul soggetto del cliente (D-227 §19) e disambiguazione per indirizzo (D-229 §19).
let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-codice-cliente.it';
const PW = 'password-di-prova';

async function creaUtente(username: string, ruoloSistema: string, livelloDati: string) {
  return db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo: ruoloSistema,
      aree: { create: [{ area: 'dati', livello: livelloDati }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
}

const sessioni: Record<string, Awaited<ReturnType<typeof apri>>> = {};
async function apri(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const r = await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200);
  const csrf = r.body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}
const entra = async (u: string) => (sessioni[u] ??= await apri(u));

const LETTO = (l: Partial<Letto>): Letto => ({
  tipo: 'ordine', fornitore_id: null, fornitore: null, numero: null, numero_ordine_fornitore: null,
  data: null, codice_cliente: null, cliente: null, cliente_id: null, piva_cliente: null,
  importo: null, mese: null, anno: null, riferimento_fattura: null, righe: [], ...l,
});

async function creaSoggettoCliente(piva: string, nome: string) {
  const s = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: nome, piva_paese: 'IT', piva_numero: piva, paese: 'IT' } });
  const c = await db.clienti.create({ data: { soggetto_id: s.id, attivo: true } });
  return { soggetto_id: s.id, cliente_id: c.id };
}

/** Sede (soggetto + riga `sedi`) con indirizzo, verso il cliente padrone. */
async function creaSede(padroneSoggettoId: bigint, indirizzo: string, cap: string, citta: string) {
  const ss = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Sede ' + citta, indirizzo, cap, citta, paese: 'IT' } });
  const sede = await db.sedi.create({ data: { soggetto_id: padroneSoggettoId, sede_soggetto_id: ss.id, tipo: 'SP', spedizione: true } });
  return { sede_soggetto_id: ss.id, sede_id: sede.id };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  if (!(await db.utenti.findFirst({ where: { ruolo: 'superutente' } }))) {
    await db.utenti.create({ data: { username: 'super-cliente', email: 'super-cliente' + DOMINIO, nome: 'Super', ruolo: 'superutente', password_hash: await cifra(PW), deve_cambiare_password: false } });
  }
  await creaUtente('oper-cliente', 'utente', 'operatore');
});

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

describe('codice del fornitore sul soggetto del cliente (D-227)', () => {
  let fornitoreId: bigint;
  let clienteId: bigint;
  let clienteSoggettoId: bigint;

  beforeAll(async () => {
    fornitoreId = (await db.fornitori.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    const s = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Cliente D227', piva_paese: 'IT', piva_numero: '99999999980', paese: 'IT' } });
    clienteSoggettoId = s.id;
    clienteId = (await db.clienti.create({ data: { soggetto_id: s.id, attivo: true } })).id;
  });

  it('il codice si scrive sul cliente (PUT codice-fornitore) e si legge dal punto unico', async () => {
    const a = await entra('oper-cliente');
    await a.put(`/clienti/${clienteId}/codice-fornitore`, { fornitore_id: Number(fornitoreId), codice: 'K-CLIENTE' }).expect(200);
    expect(await codiceValidoSoggetto(db, fornitoreId, clienteSoggettoId)).toBe('K-CLIENTE');
    expect(await codiceClienteFornitore(db, fornitoreId, clienteId, new Date())).toBe('K-CLIENTE');
  });

  it('il documento col codice del soggetto riconosce il cliente', async () => {
    const p = await propostaDocumento(db, LETTO({ fornitore_id: fornitoreId, codice_cliente: 'k-cliente' }));
    expect(p.abbinamento?.cliente_id).toBe(clienteId);
  });

  it('il cambio è nello storico (modifiche) e nel registro', async () => {
    const a = await entra('oper-cliente');
    await a.put(`/clienti/${clienteId}/codice-fornitore`, { fornitore_id: Number(fornitoreId), codice: 'K-NUOVO' }).expect(200);
    const m = await db.modifiche.findMany({ where: { entita: 'cliente', entita_id: clienteId, campo: 'codice_fornitore' }, orderBy: { id: 'asc' } });
    expect(m.length).toBeGreaterThanOrEqual(1);
    expect(m[m.length - 1].valore_dopo).toBe('K-NUOVO');
    expect(await db.registro.count({ where: { entita: 'cliente_codice_fornitore', entita_id: clienteId } })).toBeGreaterThanOrEqual(2);
  });

  it('codice vuoto annulla: si torna all\'archivio interscambio', async () => {
    await db.interscambio.create({ data: { cliente_id: clienteId, fornitore_id: fornitoreId, codice_cliente_fornitore: 'K-ARCHIVIO', valido_dal: new Date('2025-01-01') } });
    const a = await entra('oper-cliente');
    await a.put(`/clienti/${clienteId}/codice-fornitore`, { fornitore_id: Number(fornitoreId), codice: null }).expect(200);
    expect(await codiceValidoSoggetto(db, fornitoreId, clienteSoggettoId)).toBeNull();
    expect(await codiceClienteFornitore(db, fornitoreId, clienteId, new Date())).toBe('K-ARCHIVIO');
  });

  it('il codice scritto dalla finestra Agenzia vale nel riconoscimento (D-227)', async () => {
    // coppia nuova per non sovrapporre il periodo dell'archivio creato sopra
    const f2 = await db.fornitori.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Fornitore Agenzia' } }, abilitato_rappresentanza: true } });
    const s3 = await db.soggetti.create({ data: { natura: 'azienda', ragione_sociale: 'Cliente Agenzia', piva_paese: 'IT', piva_numero: '99999999983', paese: 'IT' } });
    const c3 = await db.clienti.create({ data: { soggetto_id: s3.id, attivo: true } });
    const a = await entra('oper-cliente');
    const ag = await a.post(`/clienti/${c3.id}/agenzie`, { fornitore_id: Number(f2.id), valido_dal: '2027-01-01', codice_cliente_fornitore: 'K-AGENZIA' }).expect(201);
    expect(await codiceValidoSoggetto(db, f2.id, s3.id)).toBe('K-AGENZIA');
    // l'interscambio non si scrive più: resta archivio (null sulla riga nuova)
    const riga = await db.interscambio.findUnique({ where: { id: BigInt(ag.body.id) } });
    expect(riga?.codice_cliente_fornitore).toBeNull();
    // e il documento col codice si riconosce
    const p = await propostaDocumento(db, LETTO({ fornitore_id: f2.id, codice_cliente: 'K-AGENZIA' }));
    expect(p.abbinamento?.cliente_id).toBe(c3.id);
  });
});

describe('disambiguazione per indirizzo di spedizione (D-229)', () => {
  let fornitoreId: bigint;

  beforeAll(async () => {
    fornitoreId = (await db.fornitori.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  it('due clienti con lo stesso codice → decide l\'indirizzo di spedizione', async () => {
    const a = await creaSoggettoCliente('99999999981', 'Catena Uno');
    const b = await creaSoggettoCliente('99999999982', 'Catena Due');
    const sedeA = await creaSede(a.soggetto_id, 'Via Alfa 10', '20100', 'Milano');
    const sedeB = await creaSede(b.soggetto_id, 'Via Beta 20', '00100', 'Roma');
    await db.codici_fornitore.create({ data: { fornitore_id: fornitoreId, soggetto_id: sedeA.sede_soggetto_id, codice: 'K-CONDIVISO' } });
    await db.codici_fornitore.create({ data: { fornitore_id: fornitoreId, soggetto_id: sedeB.sede_soggetto_id, codice: 'K-CONDIVISO' } });

    // senza indirizzo resta ambiguo
    const senza = await propostaDocumento(db, LETTO({ fornitore_id: fornitoreId, codice_cliente: 'K-CONDIVISO' }));
    expect(senza.abbinamento).toBeNull();
    // l'indirizzo di spedizione letto combacia con la sede di B → B
    const con = await propostaDocumento(db, LETTO({ fornitore_id: fornitoreId, codice_cliente: 'K-CONDIVISO', indirizzo_spedizione: 'Via Beta 20, 00100 Roma' }));
    expect(con.abbinamento?.cliente_id).toBe(b.cliente_id);
  });
});
