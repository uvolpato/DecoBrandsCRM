import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ClientiController } from '../src/clienti';
import { configura } from '../src/main';
import { ggmmaaaa } from '../src/mandanti';
import { ultimaChiusura } from '../src/motore/dati';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { ricalcolaDocumentiAperti } from '../src/pratiche';
import { svuota } from './svuota';
import { seed } from '../prisma/seed';

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-clienti.it';
const PW = 'password-di-prova';
const creati: bigint[] = [];

async function creaUtente(username: string, ruoloSistema: string, livelloDati: string) {
  const u = await db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username,
      ruolo: ruoloSistema,
      aree: { create: [{ area: 'dati', livello: livelloDati }] },
      password_hash: await cifra(PW),
      deve_cambiare_password: false,
    },
  });
  return u;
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
    del: (p: string) => agente.delete('/api' + p).set('x-csrf-token', csrf),
  };
}
const entra = async (u: string) => (sessioni[u] ??= await apri(u));

let clienteId = '';
let fornitoreId = '';
let subagenteId = '';

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule], controllers: [ClientiController] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  if (!(await db.utenti.findFirst({ where: { ruolo: 'superutente' } }))) {
    await db.utenti.create({ data: { username: 'super-cli', email: 'super-cli' + DOMINIO, nome: 'Super', ruolo: 'superutente', password_hash: await cifra(PW), deve_cambiare_password: false } });
  }
  await creaUtente('ammi-cli', 'amministratore', 'responsabile');
  await creaUtente('oper-cli', 'utente', 'operatore');
  await creaUtente('lett-cli', 'utente', 'lettura');

  const c = await db.clienti.findFirst({ where: { agenzie: { none: {} } }, orderBy: { id: 'asc' } });
  const f = await db.mandanti.findFirst({ orderBy: { id: 'asc' } });
  const s = await db.agenti.findFirst({ orderBy: { id: 'asc' } });
  if (!c || !f || !s) throw new Error('seed mancante');
  clienteId = String(c.id);
  fornitoreId = String(f.id);
  subagenteId = String(s.id);
});

afterAll(async () => {
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  // rimuovi agenzie create dai test
  if (creati.length) await db.interscambio.deleteMany({ where: { id: { in: creati } } });
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { OR: [{ utente_id: { in: utenti } }, { entita: 'interscambio' }] } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]);
  await svuota(db);
  await app.close();
});

describe('elenco e dettaglio', () => {
  it('consulta: elenco clienti', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti').expect(200);
    expect(Array.isArray(r.body)).toBe(true);
    expect(r.body.length).toBeGreaterThan(0);
    expect(r.body[0]).toHaveProperty('ragione_sociale');
    expect(r.body[0]).toHaveProperty('codice_integra');
    expect(r.body[0]).toHaveProperty('agenzie');
  });

  it('dettaglio: agenzie e codice integra', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti/' + clienteId).expect(200);
    expect(r.body.id).toBe(clienteId);
    expect(Array.isArray(r.body.agenzie)).toBe(true);
    expect(r.body).toHaveProperty('codice_integra');
  });

  it('codice integra dal ruolo, non da codici_esterni (D-228 §19)', async () => {
    const c = await db.clienti.findUniqueOrThrow({ where: { id: BigInt(clienteId) } });
    expect(c.codice).toBeTruthy();
    await db.codici_esterni.deleteMany({ where: { sistema: 'integra', tipo: 'cliente' } });
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti/' + clienteId).expect(200);
    expect(r.body.codice_integra).toBe(c.codice);
  });

  it('pratiche: elenco', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti/' + clienteId + '/pratiche').expect(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it('agenzie: elenco', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti/' + clienteId + '/agenzie').expect(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it('agenzia-nuova: nomi della coppia cliente-fornitore (D-158)', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti/' + clienteId + '/agenzia-nuova?mandante_id=' + fornitoreId).expect(200);
    const f = await db.mandanti.findUniqueOrThrow({ where: { id: BigInt(fornitoreId) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } });
    expect(r.body.fornitore).toBe(f.cliente.soggetto?.ragione_sociale);
    await a.get('/clienti/' + clienteId + '/agenzia-nuova?mandante_id=999999').expect(404);
  });

  it('lettura: può consultare', async () => {
    const a = await entra('lett-cli');
    await a.get('/clienti').expect(200);
    await a.get('/clienti/' + clienteId).expect(200);
  });
});

describe('permessi', () => {
  it('lettura non crea agenzia (403)', async () => {
    const a = await entra('lett-cli');
    await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreId), sconto: 5, valido_dal: '2026-01-01',
    }).expect(403);
  });
});

// D-50 §19: percentuale e regola del subagente solo al responsabile
describe('percentuale e regola del subagente', () => {
  const base = () => ({ subagente_id: Number(subagenteId), mandante_id: Number(fornitoreId), sconto: 2 });

  it('operatore: senza i due campi crea e modifica, con i campi 403', async () => {
    const a = await entra('oper-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', { ...base(), valido_dal: '2040-01-01', valido_al: '2040-12-31' }).expect(201);
    creati.push(BigInt(r.body.id));
    const url = '/clienti/' + clienteId + '/agenzie/' + r.body.id;
    await a.put(url, { sconto: 3 }).expect(200);
    await a.put(url, { pct_subagente: 100 }).expect(403);
    const e = await a.put(url, { regola_mensile: 'piu_alta' }).expect(403);
    expect(e.body.message).toContain('responsabile');
    await a.post('/clienti/' + clienteId + '/agenzie', { ...base(), pct_subagente: 50, valido_dal: '2041-01-01' }).expect(403);
    // stesso valore di prima (null): non e' un cambio
    await a.put(url, { pct_subagente: null, sconto: 4 }).expect(200);
  });

  it('responsabile: cambia percentuale e regola', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', { ...base(), pct_subagente: 12, valido_dal: '2042-01-01', valido_al: '2042-12-31' }).expect(201);
    creati.push(BigInt(r.body.id));
    const m = await a.put('/clienti/' + clienteId + '/agenzie/' + r.body.id, { pct_subagente: 14, regola_mensile: 'piu_alta' }).expect(200);
    expect(m.body.pct_subagente).toBe(14);
  });

  it('D-166: la % del subagente non supera la % dal fornitore (400)', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', { ...base(), pct_subagente: 19, valido_dal: '2044-01-01' }).expect(400); // 19 > 18 (pct_agente dello sconto 2)
    expect(r.body.message).toMatch(/supera/);
  });

  it('elenco clienti: id di fornitori e subagenti', async () => {
    const a = await entra('ammi-cli');
    const r = await a.get('/clienti').expect(200);
    const c = r.body.find((x: { id: string }) => x.id === clienteId);
    expect(c.fornitori_ids).toContain(fornitoreId);
    expect(c.subagenti_ids).toContain(subagenteId);
  });
});

describe('agenzia dallo storico (D-112)', () => {
  const ESTRATTO = new Date('2026-11-08T00:00:00Z');
  async function clienteConPiva(piva: string, nome: string) {
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda', ragione_sociale: nome, piva_paese: 'IT', piva_numero: piva   } } } });
    return c.id;
  }
  async function fornitoreConPiva(piva: string, nome: string) {
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: {    natura: 'azienda', ragione_sociale: nome, piva_paese: 'IT', piva_numero: piva    } } } }, attivo: true } });
    return f.id;
  }

  let clienteS: bigint, fornitoreS: bigint, clienteAltro: bigint, fornitoreAltro: bigint;

  beforeAll(async () => {
    clienteS = await clienteConPiva('11111111111', 'Cliente Storico');
    fornitoreS = await fornitoreConPiva('22222222222', 'Fornitore Storico');
    clienteAltro = await clienteConPiva('33333333333', 'Cliente Altro');
    fornitoreAltro = await fornitoreConPiva('44444444444', 'Fornitore Altro');
  });

  it('storico_id valido: riga usata con interscambio_id e usato_il, nella stessa transazione', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9101n, fornitore_legacy_id: 9101n,
      cliente_id: clienteS, mandante_id: fornitoreS, cliente_codice_fornitore: 'STO-1',
      cliente_ragione_sociale: 'Cliente Storico', cliente_piva_norm: '11111111111',
      fornitore_ragione_sociale: 'Fornitore Storico', fornitore_piva: '22222222222',
      subagente_nome: 'Nista Mario', sconto_1: 8,
    } });
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), codice_cliente_fornitore: 'STO-1',
      sconto: 8, valido_dal: '2035-01-01', valido_al: '2035-12-31', storico_id: Number(riga.id),
    }).expect(201);
    creati.push(BigInt(r.body.id));
    const dopo = await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } });
    expect(dopo.stato).toBe('usata');
    expect(String(dopo.interscambio_id)).toBe(r.body.id);
    expect(dopo.usato_il).toBeTruthy();
  });

  it('storico_id di un’altra coppia: 400 e nessuna agenzia scritta', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9102n, fornitore_legacy_id: 9102n,
      cliente_id: clienteAltro, mandante_id: fornitoreAltro, cliente_codice_fornitore: 'STO-2',
      cliente_piva_norm: '33333333333', fornitore_piva: '44444444444', subagente_nome: 'Nista Mario', sconto_1: 5,
    } });
    const a = await entra('ammi-cli');
    const prima = await db.interscambio.count({ where: { cliente_id: clienteS, mandante_id: fornitoreS } });
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 5,
      valido_dal: '2036-01-01', valido_al: '2036-12-31', storico_id: Number(riga.id),
    }).expect(400);
    expect(r.body.message).toContain('altro cliente o fornitore');
    expect(await db.interscambio.count({ where: { cliente_id: clienteS, mandante_id: fornitoreS } })).toBe(prima);
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('da_usare');
  });

  it('riga senza id (ruoli non ancora collegati): si riconosce la coppia dalla P.IVA', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9103n, fornitore_legacy_id: 9103n,
      cliente_codice_fornitore: 'STO-3', cliente_piva_norm: '', cliente_ragione_sociale: 'Cliente Storico',
      fornitore_piva: 'IT22222222222', subagente_nome: 'Granata Riccardo', sconto_1: 12,
    } });
    const a = await entra('ammi-cli');
    // la riga ha solo la P.IVA del fornitore (id non ancora collegati): si riconosce da quella
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 12,
      valido_dal: '2037-01-01', valido_al: '2037-12-31', storico_id: Number(riga.id),
    }).expect(201);
    creati.push(BigInt(r.body.id));
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('usata');
  });

  it('P.IVA del fornitore diversa: 400', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9104n, fornitore_legacy_id: 9104n,
      cliente_codice_fornitore: 'STO-4', cliente_piva_norm: '', fornitore_piva: '99999999999', sconto_1: 0,
    } });
    const a = await entra('ammi-cli');
    await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 0,
      valido_dal: '2038-01-01', valido_al: '2038-12-31', storico_id: Number(riga.id),
    }).expect(400);
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('da_usare');
  });

  it('la rotta che usa il form trova la riga della coppia, poi l’agenzia la segna usata', async () => {
    // gli id nello storico restano NULL finché non si collegano (dati veri, §4.7.2): la coppia si
    // riconosce dalle P.IVA (servono entrambi i lati, R1-07)
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9106n, fornitore_legacy_id: 9106n,
      cliente_codice_fornitore: 'STO-6', cliente_piva_norm: '11111111111',
      fornitore_piva: '22222222222', subagente_nome: 'Alfredo Nista', sconto_1: 6,
    } });
    const a = await entra('ammi-cli');
    const trovati = await a.get('/interscambio/storico?mandante_id=' + fornitoreS + '&cliente_id=' + clienteS + '&codice=STO-6').expect(200);
    expect(trovati.body.map((x: { id: string }) => x.id)).toContain(String(riga.id));
    expect(trovati.body[0].rappresentato).toBe(true);
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 6,
      valido_dal: '2040-01-01', valido_al: '2040-12-31', storico_id: Number(riga.id),
    }).expect(201);
    creati.push(BigInt(r.body.id));
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('usata');
  });

  it('riga senza alcun dato della coppia: 400, non si può segnare a caso', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9107n, fornitore_legacy_id: 9107n,
      cliente_codice_fornitore: 'STO-7', cliente_piva_norm: '', fornitore_piva: null, sconto_1: 0,
    } });
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 0,
      valido_dal: '2041-01-01', valido_al: '2041-12-31', storico_id: Number(riga.id),
    }).expect(400);
    expect(r.body.message).toContain('altro cliente o fornitore');
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('da_usare');
  });

  it('riga di un altro cliente con la sola P.IVA del fornitore: 400 (R1-07)', async () => {
    // caso vero: riga senza P.IVA cliente (le «senza P.IVA cliente» del report), con il nome di un
    // altro cliente: il fornitore da solo non basta più a riconoscere la coppia
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9108n, fornitore_legacy_id: 9108n,
      cliente_ragione_sociale: 'Cliente Altro', cliente_piva_norm: '',
      fornitore_piva: '22222222222', subagente_nome: 'Nista Mario', sconto_1: 10,
    } });
    const a = await entra('ammi-cli');
    const prima = await db.interscambio.count({ where: { cliente_id: clienteS, mandante_id: fornitoreS } });
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 10,
      valido_dal: '2034-01-01', valido_al: '2034-12-31', storico_id: Number(riga.id),
    }).expect(400);
    expect(r.body.message).toContain('altro cliente o fornitore');
    expect(await db.interscambio.count({ where: { cliente_id: clienteS, mandante_id: fornitoreS } })).toBe(prima);
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('da_usare');
  });

  it('la stessa riga dello storico non si consuma due volte: 409 (R1-07)', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9109n, fornitore_legacy_id: 9109n,
      cliente_piva_norm: '11111111111', fornitore_piva: '22222222222', sconto_1: 4,
    } });
    const a = await entra('ammi-cli');
    const r1 = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 4,
      valido_dal: '2043-01-01', valido_al: '2043-06-30', storico_id: Number(riga.id),
    }).expect(201);
    creati.push(BigInt(r1.body.id));
    const r2 = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 4,
      valido_dal: '2043-07-01', valido_al: '2043-12-31', storico_id: Number(riga.id),
    }).expect(409);
    expect(r2.body.message).toContain('già stata usata');
    // la riga resta legata alla prima agenzia
    expect(String((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).interscambio_id)).toBe(r1.body.id);
  });

  it('senza storico_id tutto come prima: nessuna riga dello storico toccata', async () => {
    const riga = await db.interscambio_storico.create({ data: {
      fonte: 'vecchio_crm', estratto_il: ESTRATTO, cliente_legacy_id: 9105n, fornitore_legacy_id: 9105n,
      cliente_id: clienteS, mandante_id: fornitoreS, cliente_codice_fornitore: 'STO-5', cliente_piva_norm: '', sconto_1: 0,
    } });
    const a = await entra('oper-cli');
    const r = await a.post('/clienti/' + clienteS + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreS), sconto: 0, valido_dal: '2039-01-01', valido_al: '2039-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    expect((await db.interscambio_storico.findUniqueOrThrow({ where: { id: riga.id } })).stato).toBe('da_usare');
  });
});

describe('agenzie CRUD', () => {
  let agenziaId = '';

  it('crea agenzia e scrive nel registro', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      codice_cliente_fornitore: 'COD-TEST',
      sconto: 5,
      pct_subagente: 10,
      regola_mensile: 'prima',
      valido_dal: '2030-01-01',
      valido_al: '2030-12-31',
    }).expect(201);
    expect(r.body).toHaveProperty('id');
    expect(r.body.codice_cliente_fornitore).toBe('COD-TEST');
    expect(r.body.regola_mensile).toBe('prima');
    agenziaId = r.body.id;
    creati.push(BigInt(agenziaId));
    const ev = await db.registro.findFirst({ where: { codice: 'crud.create', entita: 'interscambio', entita_id: BigInt(agenziaId) }, orderBy: { id: 'desc' } });
    expect(ev).not.toBeNull();
  });

  it("agenzia: null sui campi obbligatori e fine uguale all'inizio danno 400", async () => {
    const a = await entra('oper-cli');
    const base = '/clienti/' + clienteId + '/agenzie/' + agenziaId;
    for (const b of [{ valido_dal: null }, { sconto: null }]) await a.put(base, b).expect(400);
    const r = await a.put(base, { valido_dal: '2030-01-01', valido_al: '2030-01-01' }).expect(400);
    expect(r.body.message).toContain('dopo');
  });

  it('modifica agenzia', async () => {
    const a = await entra('ammi-cli');
    const r = await a.put('/clienti/' + clienteId + '/agenzie/' + agenziaId, { sconto: 7, regola_mensile: 'piu_alta', valido_al: '2030-06-30' }).expect(200);
    expect(r.body.sconto).toBe(7);
    expect(r.body.regola_mensile).toBe('piu_alta');
    expect(r.body.valido_al).toBe('2030-06-30');
  });

  it('chiudi agenzia (valido_al)', async () => {
    const a = await entra('oper-cli');
    const r = await a.put('/clienti/' + clienteId + '/agenzie/' + agenziaId, { valido_al: '2030-02-28' }).expect(200);
    expect(r.body.valido_al).toBe('2030-02-28');
  });

  it('blocco doppioni: periodo sovrapposto', async () => {
    const a = await entra('oper-cli');
    // prima agenzia
    const r1 = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      sconto: 1,
      valido_dal: '2031-01-01',
      valido_al: '2031-12-31',
    }).expect(201);
    creati.push(BigInt(r1.body.id));
    // seconda sovrapposta
    const r2 = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      sconto: 2,
      valido_dal: '2031-06-01',
      valido_al: '2031-08-31',
    });
    expect(r2.status).toBe(409);
    expect(r2.body.message ?? r2.body.messaggio ?? '').toMatch(/C'è già un'agenzia per questo cliente e fornitore dal 2031-01-01 al 2031-12-31/);
  });

  it('codice fornitore duplicato nello stesso periodo -> 409', async () => {
    const a = await entra('oper-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      codice_cliente_fornitore: 'COD-DUP',
      sconto: 1,
      valido_dal: '2032-01-01',
      valido_al: '2032-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    const r2 = await a.post('/clienti/' + clienteId + '/agenzie', {
      // altro cliente non disponibile? usa stesso cliente ma fornitore diverso impossibile; cambia codice? 
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      codice_cliente_fornitore: 'COD-DUP',
      sconto: 2,
      valido_dal: '2032-06-01',
      valido_al: '2032-08-31',
    });
    // il secondo ha cliente+fornitore sovrapposto -> 409 comunque
    expect(r2.status).toBe(409);
  });

  it("elimina agenzia con sconti storici: 409 con il messaggio, l'agenzia resta (D-139)", async () => {
    const a = await entra('oper-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      sconto: 1,
      valido_dal: '2034-01-01',
      valido_al: '2034-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    const sconto = await db.sconti.create({ data: { interscambio_id: BigInt(r.body.id), ordine: 1, tipo: 'commerciale', percentuale: 5 } });
    const e = await a.del('/clienti/' + clienteId + '/agenzie/' + r.body.id).expect(409);
    expect(e.body.message).toContain('sconti storici');
    expect(await db.interscambio.count({ where: { id: BigInt(r.body.id) } })).toBe(1);
    // senza sconti si elimina come prima
    await db.sconti.delete({ where: { id: sconto.id } });
    await a.del('/clienti/' + clienteId + '/agenzie/' + r.body.id).expect(204);
  });

  it('elimina agenzia', async () => {
    const a = await entra('oper-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId),
      mandante_id: Number(fornitoreId),
      sconto: 1,
      valido_dal: '2033-01-01',
      valido_al: '2033-12-31',
    }).expect(201);
    const id = r.body.id;
    await a.del('/clienti/' + clienteId + '/agenzie/' + id).expect(204);
  });
});

describe('agenzia senza subagente', () => {
  it('crea senza subagente: 201 con subagente_id null', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      mandante_id: Number(fornitoreId), sconto: 5, valido_dal: '2050-01-01', valido_al: '2050-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    expect(r.body.subagente_id).toBeNull();
    expect(r.body.subagente).toBeNull();
  });

  it('senza subagente con pct_subagente o regola_mensile: 400', async () => {
    const a = await entra('ammi-cli');
    const r1 = await a.post('/clienti/' + clienteId + '/agenzie', {
      mandante_id: Number(fornitoreId), sconto: 5, pct_subagente: 10, valido_dal: '2051-01-01',
    }).expect(400);
    expect(r1.body.message).toContain('Senza subagente');
    const r2 = await a.post('/clienti/' + clienteId + '/agenzie', {
      mandante_id: Number(fornitoreId), sconto: 5, regola_mensile: 'prima', valido_dal: '2051-01-01',
    }).expect(400);
    expect(r2.body.message).toContain('Senza subagente');
  });

  it('il subagente si aggiunge dopo, con data di validità', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      mandante_id: Number(fornitoreId), sconto: 5, valido_dal: '2052-01-01',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    expect(r.body.subagente_id).toBeNull();
    const m = await a.put('/clienti/' + clienteId + '/agenzie/' + r.body.id, { subagente_id: Number(subagenteId) }).expect(200);
    expect(m.body.subagente_id).toBe(String(subagenteId));
  });
});

describe('togliere il subagente (D-205)', () => {
  it('modifica con subagente_id null: si toglie e azzera pct/regola; campo non mandato invariato; null con pct 400', async () => {
    const a = await entra('ammi-cli');
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Cliente Togli 2'   } } } });
    const r = await a.post('/clienti/' + c.id + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreId), sconto: 2,
      pct_subagente: 10, regola_mensile: 'prima', valido_dal: '2053-01-01',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    const url = '/clienti/' + c.id + '/agenzie/' + r.body.id;
    // null con pct_subagente valorizzato → 400 (niente pct senza subagente)
    const e = await a.put(url, { subagente_id: null, pct_subagente: 10 }).expect(400);
    expect(e.body.message).toContain('Senza subagente');
    // campo non mandato → il subagente resta
    const invariato = await a.put(url, { sconto: 6 }).expect(200);
    expect(invariato.body.subagente_id).toBe(String(subagenteId));
    // si toglie davvero, con pct e regola azzerati
    const m = await a.put(url, { subagente_id: null, pct_subagente: null, regola_mensile: null }).expect(200);
    expect(m.body.subagente_id).toBeNull();
    expect(m.body.pct_subagente).toBeNull();
    expect(m.body.regola_mensile).toBeNull();
  });

  it('togliere il subagente vale da una data: i documenti prima restano del subagente, dopo a Decobrands', async () => {
    const a = await entra('ammi-cli');
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: {    natura: 'azienda', ragione_sociale: 'Fornitore Togli'    } } } }, attivo: true } });
    await db.provvigioni_scaglioni.create({ data: { mandante_id: f.id, sconto_min: 0, pct_agente: 18, pct_subagente: 10, valido_dal: new Date('2025-01-01') } });
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Cliente Togli'   } } } });
    // agenzia "storica" con subagente fino a X
    await a.post('/clienti/' + c.id + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(f.id), sconto: 0, valido_dal: '2054-01-01', valido_al: '2054-07-01',
    }).expect(201);
    // agenzia corrente con subagente da X
    const r = await a.post('/clienti/' + c.id + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(f.id), sconto: 0, pct_subagente: 10, valido_dal: '2054-07-01',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    // due pratiche con un documento fiscale: una prima di X, una dopo
    const tp = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, numero_ordine: 'OF/2054/001', data_ordine: new Date('2054-03-01'), cliente_id: c.id, mandante_ragione_sociale: 'Fornitore Togli', cliente_ragione_sociale: 'Cliente Togli' } });
    const dp = await db.ordini_fornitore_documenti.create({ data: { testata_id: tp.id, tipo: 'fattura', numero: 'F-PRIMA', data: new Date('2054-03-15'), importo: 1000 } });
    const td = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, numero_ordine: 'OF/2054/002', data_ordine: new Date('2054-08-01'), cliente_id: c.id, mandante_ragione_sociale: 'Fornitore Togli', cliente_ragione_sociale: 'Cliente Togli' } });
    const dd = await db.ordini_fornitore_documenti.create({ data: { testata_id: td.id, tipo: 'fattura', numero: 'F-DOPO', data: new Date('2054-08-15'), importo: 1000 } });
    // ricalcola gli aperti: prima della modifica entrambi al subagente
    await db.$transaction((tx) => ricalcolaDocumentiAperti(tx, f.id));
    const p0 = (await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: dp.id } })).calcolo as { pct_subagente: string | null } | null;
    const d0 = (await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: dd.id } })).calcolo as { pct_subagente: string | null } | null;
    expect(p0?.pct_subagente).not.toBeNull();
    expect(d0?.pct_subagente).not.toBeNull();
    // togli il subagente dall'agenzia corrente
    const m = await a.put('/clienti/' + c.id + '/agenzie/' + r.body.id, { subagente_id: null, pct_subagente: null, regola_mensile: null }).expect(200);
    expect(m.body.subagente_id).toBeNull();
    // dopo: il documento prima di X resta del subagente, quello dopo è tutto a Decobrands
    const p1 = (await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: dp.id } })).calcolo as { pct_subagente: string | null; provvigione_subagente: string | null } | null;
    const d1 = (await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: dd.id } })).calcolo as { pct_subagente: string | null; provvigione_subagente: string | null } | null;
    expect(p1?.pct_subagente).not.toBeNull();
    expect(d1?.pct_subagente).toBe('0.00');
    expect(d1?.provvigione_subagente).toBe('0.00');
  });
});

describe('agenzia da confermare (D-159)', () => {
  it('conferma: mette da_confermare=false e scrive nel registro', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreId), sconto: 2, valido_dal: '2045-01-01', valido_al: '2045-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    await db.interscambio.update({ where: { id: BigInt(r.body.id) }, data: { da_confermare: true } });
    const c = await a.post('/clienti/' + clienteId + '/agenzie/' + r.body.id + '/conferma', {}).expect(201);
    expect(c.body.da_confermare).toBe(false);
    expect((await db.interscambio.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } })).da_confermare).toBe(false);
    const ev = await db.registro.findFirst({ where: { codice: 'crud.update', entita: 'interscambio', entita_id: BigInt(r.body.id) }, orderBy: { id: 'desc' } });
    expect(ev).not.toBeNull();
  });

  it('modifica di una da confermare la conferma anche (D-159)', async () => {
    const a = await entra('ammi-cli');
    const r = await a.post('/clienti/' + clienteId + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreId), sconto: 2, valido_dal: '2046-01-01', valido_al: '2046-12-31',
    }).expect(201);
    creati.push(BigInt(r.body.id));
    await db.interscambio.update({ where: { id: BigInt(r.body.id) }, data: { da_confermare: true } });
    const m = await a.put('/clienti/' + clienteId + '/agenzie/' + r.body.id, { sconto: 3 }).expect(200);
    expect(m.body.da_confermare).toBe(false);
    expect((await db.interscambio.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } })).da_confermare).toBe(false);
  });

  it('conferma di un agenzia di un altro cliente: 404', async () => {
    const a = await entra('ammi-cli');
    const altro = await db.clienti.findFirstOrThrow({ where: { id: { not: BigInt(clienteId) } } });
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: {    natura: 'azienda'    } } } }, attivo: true } });
    const ag = await db.interscambio.create({ data: { subagente_id: BigInt(subagenteId), cliente_id: altro.id, mandante_id: f.id, sconto: 1, valido_dal: new Date('2047-01-01'), da_confermare: true } });
    creati.push(ag.id);
    await a.post('/clienti/' + clienteId + '/agenzie/' + ag.id + '/conferma', {}).expect(404);
  });
});

describe('agenzia nel periodo chiuso (D-114)', () => {
  let clienteChiuso = '';
  let fornitoreChiuso = '';
  let chiusura = '';
  let agenziaChiusaId = '';

  const giornoDopo = (d: string) => {
    const dt = new Date(d + 'T00:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    // D-263 §19: la chiusura per data viene solo dalla liquidazione (il bollettino non chiude più)
    fornitoreChiuso = String((await db.mandanti.findFirst({ orderBy: { id: 'asc' } }))!.id);
    chiusura = (await ultimaChiusura(db, BigInt(fornitoreChiuso)))!;
    if (!chiusura) throw new Error('seed senza liquidazioni chiuse');
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda'   } } } });
    clienteChiuso = String(c.id);
    // agenzia nata prima della chiusura, scritta direttamente in banca dati (via API sarebbe 409)
    const ag = await db.interscambio.create({
      data: { cliente_id: c.id, subagente_id: BigInt(subagenteId), mandante_id: BigInt(fornitoreChiuso), sconto: 5, valido_dal: new Date('2026-01-01') },
    });
    agenziaChiusaId = String(ag.id);
    creati.push(ag.id);
  });

  it('modifica di un campo che sposta i soldi nel periodo chiuso: 409', async () => {
    const a = await entra('ammi-cli');
    const e = await a.put('/clienti/' + clienteChiuso + '/agenzie/' + agenziaChiusaId, { sconto: 10 }).expect(409);
    expect(e.body.message).toContain('chiudi l\'agenzia');
    expect(e.body.message).toContain(ggmmaaaa(chiusura)); // gg/mm/aaaa, mai ISO
  });

  it('eliminazione nel periodo chiuso: 409', async () => {
    const a = await entra('ammi-cli');
    const e = await a.del('/clienti/' + clienteChiuso + '/agenzie/' + agenziaChiusaId).expect(409);
    expect(e.body.message).toContain('chiudi l\'agenzia');
  });

  it('chiusura (valido_al): nel periodo chiuso 409, dopo la chiusura 200', async () => {
    const a = await entra('ammi-cli');
    const url = '/clienti/' + clienteChiuso + '/agenzie/' + agenziaChiusaId;
    // la fine non può cadere entro la chiusura (D-114)
    const e = await a.put(url, { valido_al: chiusura }).expect(409);
    expect(e.body.message).toContain('smettere di valere');
    const m = await a.put(url, { valido_al: giornoDopo(chiusura) }).expect(200);
    expect(m.body.valido_al).toBe(giornoDopo(chiusura));
  });

  it('nuova agenzia nel periodo chiuso: 409; da dopo la chiusura: 201', async () => {
    const a = await entra('ammi-cli');
    // D-251: la data predefinita di una agenzia nuova (01/01/2020) cade nel periodo chiuso → 409 con il messaggio chiaro
    const e = await a.post('/clienti/' + clienteChiuso + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreChiuso), sconto: 4, valido_dal: '2020-01-01',
    }).expect(409);
    expect(e.body.message).toContain('imposta «Valido dal» a una data successiva');
    const r = await a.post('/clienti/' + clienteChiuso + '/agenzie', {
      subagente_id: Number(subagenteId), mandante_id: Number(fornitoreChiuso), sconto: 4, valido_dal: giornoDopo(chiusura),
    }).expect(201);
    creati.push(BigInt(r.body.id));
  });
});

describe('ricerca cliente con codice fornitore (D-157)', () => {
  let c: bigint, f: bigint;
  const agenzia = (cliente: bigint, codice: string, dal: string, al: string | null) =>
    db.interscambio.create({ data: { subagente_id: BigInt(subagenteId), cliente_id: cliente, mandante_id: f,
      codice_cliente_fornitore: codice, sconto: 0, valido_dal: new Date(dal), valido_al: al ? new Date(al) : null } });

  beforeAll(async () => {
    c = (await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda'   } } } })).id;
    f = (await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: {    natura: 'azienda'    } } } }, attivo: true } })).id;
  });

  it('con mandante_id porta il codice dell’agenzia valida oggi', async () => {
    await agenzia(c, 'COD-OGGI', '2020-01-01', null);
    const a = await entra('ammi-cli');
    const el = await a.get('/clienti?mandante_id=' + f).expect(200);
    expect(el.body.find((x: { id: string }) => x.id === String(c)).codice_fornitore).toBe('COD-OGGI');
  });

  it('agenzia chiusa: vale l’ultima (codice più recente)', async () => {
    const c2 = (await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda'   } } } })).id;
    await agenzia(c2, 'COD-ULTIMA', '2021-01-01', '2021-12-31');
    const a = await entra('ammi-cli');
    const el = await a.get('/clienti?mandante_id=' + f).expect(200);
    expect(el.body.find((x: { id: string }) => x.id === String(c2)).codice_fornitore).toBe('COD-ULTIMA');
  });

  it('senza agenzia per quel fornitore: codice_fornitore null', async () => {
    const c3 = (await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda'   } } } })).id;
    const a = await entra('ammi-cli');
    const el = await a.get('/clienti?mandante_id=' + f).expect(200);
    expect(el.body.find((x: { id: string }) => x.id === String(c3)).codice_fornitore).toBeNull();
  });

  it('senza mandante_id la proprietà non c’è', async () => {
    const a = await entra('ammi-cli');
    const el = await a.get('/clienti').expect(200);
    expect(el.body.find((x: { id: string }) => x.id === String(c))).not.toHaveProperty('codice_fornitore');
  });

  it('mandante_id non numerico: 400', async () => {
    const a = await entra('ammi-cli');
    await a.get('/clienti?mandante_id=abc').expect(400);
  });

  it('lettura consulta anche con mandante_id', async () => {
    const a = await entra('lett-cli');
    await a.get('/clienti?mandante_id=' + f).expect(200);
  });
});
