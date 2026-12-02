// Registro imprevisti (D-254 §19): richiesta del motivo, salto, raggruppamento 10 min, segnalazione
// manuale, ruoli, variabile `off` che spegne tutto, API 404/403, CSV, e l'intervento salvato anche se
// il salvataggio del motivo fallisce. La funzione è accesa esplicitamente (env o impostazione).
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

let app: NestExpressApplication;
let db: PrismaService;
const DOMINIO = '@prova-imprevisti.it';
const PW = 'password-di-prova';

const comeRuolo = (ruolo: string) => ['operatore', 'lettura'].includes(ruolo)
  ? { ruolo: 'utente', aree: { create: [{ area: 'provvigioni', livello: ruolo }] } }
  : ruolo === 'amministratore'
    ? { ruolo, aree: { create: [{ area: 'provvigioni', livello: 'responsabile' }] } }
    : { ruolo };

async function crea(username: string, ruolo: string) {
  return db.utenti.create({
    data: { username, email: username + DOMINIO, nome: username, ...comeRuolo(ruolo), password_hash: await cifra(PW), deve_cambiare_password: false },
  });
}
async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  const csrf = (await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200)).body.csrf as string;
  return {
    get: (p: string) => agente.get('/api' + p),
    post: (p: string, b: object = {}) => agente.post('/api' + p).set('x-csrf-token', csrf).send(b),
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
    raw: agente,
    csrf,
  };
}

/** Un evento di correzione già committato, come lo scriverebbe la rotta agganciata (D-254 §19). */
async function eventoCorrezione(utenteId: bigint, codice = 'documento.update', entita = 'documento', entitaId = 1n) {
  return db.registro.create({
    data: {
      genere: 'evento', codice, tipo: codice.split('.')[0], azione: codice.split('.')[1] ?? '',
      entita, entita_id: entitaId, esito: 'successo', livello: 'info',
      dettaglio: { etichetta: 'prova' }, utente_id: utenteId,
    },
  });
}

let ammi: { id: bigint; username: string };
let oper: { id: bigint; username: string };
let sup: { id: bigint; username: string };
let opAgente: Awaited<ReturnType<typeof entra>>;
let ammAgente: Awaited<ReturnType<typeof entra>>;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  ammi = await crea('imp-ammi', 'amministratore');
  oper = await crea('imp-oper', 'operatore');
  sup = await crea('imp-sup', 'superutente');
  opAgente = await entra('imp-oper');
  ammAgente = await entra('imp-ammi');
  // la funzione è accesa esplicitamente (default dei test); i singoli test cambiano env o impostazione
  process.env.FEATURE_REGISTRO_IMPREVISTI = 'on';
  await db.impostazioni.upsert({ where: { chiave: 'imprevisti' }, update: {}, create: { chiave: 'imprevisti', valore: { attivo: true, ruoli: ['utente', 'amministratore'] } } });
});

afterAll(async () => {
  delete process.env.FEATURE_REGISTRO_IMPREVISTI;
  await app.close();
});

beforeEach(async () => {
  process.env.FEATURE_REGISTRO_IMPREVISTI = 'on';
  await db.impostazioni.update({ where: { chiave: 'imprevisti' }, data: { valore: { attivo: true, ruoli: ['utente', 'amministratore'] } } });
  await db.imprevisti.deleteMany({});
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { codice: { in: ['imprevisto.registrato', 'imprevisto.saltato', 'imprevisto.segnalato'] } } }),
  ]);
});

describe('registro imprevisti (D-254)', () => {
  it('richiesta del motivo: categoria e nota salvate, evento imprevisto.registrato scritto', async () => {
    const ev = await eventoCorrezione(oper.id);
    const r = await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'abbinamento', nota: ' codici simili ' }).expect(201);
    expect(r.body.sequenza_id).toBeNull();
    const i = await db.imprevisti.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } });
    expect(i).toMatchObject({ registro_id: ev.id, utente_id: oper.id, entita: 'documento', categoria: 'abbinamento', nota: 'codici simili', saltato: false });
    expect(await db.registro.count({ where: { codice: 'imprevisto.registrato', utente_id: oper.id } })).toBe(1);
  });

  it('salto («Non ora»): saltato con categoria nulla e evento imprevisto.saltato', async () => {
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), saltato: true }).expect(201);
    const i = await db.imprevisti.findFirstOrThrow({ where: { registro_id: ev.id } });
    expect(i).toMatchObject({ saltato: true, categoria: null });
    expect(await db.registro.count({ where: { codice: 'imprevisto.saltato' } })).toBe(1);
  });

  it('senza categoria né salto: 400', async () => {
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id) }).expect(400);
  });

  it('categoria non valida: 400', async () => {
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'boh' }).expect(400);
  });

  it('raggruppamento: stesso oggetto entro 10 minuti → la seconda si collega al capo e aggiorna ultimo_ts', async () => {
    const e1 = await eventoCorrezione(oper.id);
    const e2 = await eventoCorrezione(oper.id);
    const r1 = await opAgente.post('/imprevisti', { registro_id: String(e1.id), categoria: 'lettura' }).expect(201);
    const r2 = await opAgente.post('/imprevisti', { registro_id: String(e2.id), categoria: 'lettura' }).expect(201);
    expect(r2.body.sequenza_id).toBe(r1.body.id);
    const capo = await db.imprevisti.findUniqueOrThrow({ where: { id: BigInt(r1.body.id) } });
    expect(capo.ultimo_ts).not.toBeNull();
    expect(await db.imprevisti.count()).toBe(2);
  });

  it('segnalazione manuale: crea evento imprevisto.segnalato e la riga che lo riferisce', async () => {
    const r = await opAgente.post('/imprevisti/segnala', { entita: 'bollettino', entita_id: '7', categoria: 'documento', nota: 'manca il PDF' }).expect(201);
    const i = await db.imprevisti.findUniqueOrThrow({ where: { id: BigInt(r.body.id) } });
    expect(i).toMatchObject({ entita: 'bollettino', entita_id: 7n, categoria: 'documento', saltato: false });
    expect(await db.registro.count({ where: { codice: 'imprevisto.segnalato', entita_id: 7n } })).toBe(1);
  });

  it('evento di un altro utente: 403 (V12)', async () => {
    const ev = await eventoCorrezione(ammi.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'altro' }).expect(403);
    expect(await db.imprevisti.count()).toBe(0);
  });

  it('evento che non è una correzione: 400', async () => {
    const ev = await db.registro.create({
      data: { genere: 'evento', codice: 'auth.login', tipo: 'auth', azione: 'login', esito: 'successo', livello: 'info', dettaglio: { etichetta: 'x', modo: 'password' }, utente_id: oper.id },
    });
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'altro' }).expect(400);
  });

  it('ruolo non abilitato: 403; il superutente resta abilitato', async () => {
    await db.impostazioni.update({ where: { chiave: 'imprevisti' }, data: { valore: { attivo: true, ruoli: ['amministratore'] } } });
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'altro' }).expect(403);
    const supAgente = await entra('imp-sup');
    const ev2 = await eventoCorrezione(sup.id);
    await supAgente.post('/imprevisti', { registro_id: String(ev2.id), categoria: 'altro' }).expect(201);
  });

  it('FEATURE_REGISTRO_IMPREVISTI=off spegne tutto: 404 su scrittura e consultazione', async () => {
    process.env.FEATURE_REGISTRO_IMPREVISTI = 'off';
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'altro' }).expect(404);
    await opAgente.post('/imprevisti/segnala', { entita: 'oggi', categoria: 'altro' }).expect(404);
    await ammAgente.get('/imprevisti').expect(404);
    await ammAgente.get('/imprevisti/export').expect(404);
  });

  it('non impostata → vale l’impostazione dell’app (attivo true da qui)', async () => {
    delete process.env.FEATURE_REGISTRO_IMPREVISTI;
    await db.impostazioni.update({ where: { chiave: 'imprevisti' }, data: { valore: { attivo: true, ruoli: ['utente', 'amministratore'] } } });
    const ev = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev.id), categoria: 'altro' }).expect(201);
    // spenta nell'impostazione → 404 (nei test il default è off)
    await db.impostazioni.update({ where: { chiave: 'imprevisti' }, data: { valore: { attivo: false, ruoli: ['utente', 'amministratore'] } } });
    const ev2 = await eventoCorrezione(oper.id);
    await opAgente.post('/imprevisti', { registro_id: String(ev2.id), categoria: 'altro' }).expect(404);
  });

  it('consultazione: elenco, conteggi per categoria e settimana, filtro; CSV con le stesse righe', async () => {
    const e1 = await eventoCorrezione(oper.id, 'documento.update', 'documento', 11n);
    const e2 = await eventoCorrezione(oper.id, 'documento.match', 'documento', 22n);
    await opAgente.post('/imprevisti', { registro_id: String(e1.id), categoria: 'lettura', nota: 'numero' }).expect(201);
    await opAgente.post('/imprevisti', { registro_id: String(e2.id), categoria: 'abbinamento' }).expect(201);
    const el = await ammAgente.get('/imprevisti').expect(200);
    expect(el.body.totale).toBe(2);
    expect(el.body.righe).toHaveLength(2);
    expect(el.body.conteggi.per_categoria).toEqual(expect.arrayContaining([{ categoria: 'lettura', n: 1 }, { categoria: 'abbinamento', n: 1 }].map((x) => expect.objectContaining(x))));
    expect(el.body.conteggi.per_settimana.reduce((s: number, x: { n: number }) => s + x.n, 0)).toBe(2);
    // filtro per categoria (multipla): solo la lettura
    const filt = await ammAgente.get('/imprevisti?categorie=lettura').expect(200);
    expect(filt.body.totale).toBe(1);
    expect(filt.body.righe[0].categoria).toBe('lettura');
    const csv = await ammAgente.get('/imprevisti/export?categorie=abbinamento').expect(200);
    expect(csv.text).toContain('Abbinamento sbagliato');
    expect(csv.headers['content-type']).toContain('text/csv');
  });

  it('intervento salvato anche se il salvataggio del motivo fallisce (scarto + motivo con id errato)', async () => {
    const d = await db.documenti_in_arrivo.create({
      data: {
        origine: 'email', file_nome: 'da-scartare.pdf', stato: 'da_controllare',
        file_hash: createHash('sha256').update('imp-x').digest('hex'), file_percorso: 'in_arrivo/2026/20260901/imp.pdf',
        ricevuto_il: new Date('2026-09-01T10:00:00Z'),
      },
    });
    const scarta = await opAgente.raw.post('/api/documenti/' + d.id + '/scarta').set('x-csrf-token', opAgente.csrf).send({ motivo: 'Doppione' }).expect(204);
    expect(scarta.headers['x-registro-id']).toBeTruthy();
    // il motivo fallisce (id inesistente): l'intervento resta
    await opAgente.post('/imprevisti', { registro_id: '999999999', categoria: 'altro' }).expect(404);
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: d.id } })).stato).toBe('scartato');
    expect(await db.imprevisti.count()).toBe(0);
  });
});
