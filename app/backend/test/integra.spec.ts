// Prova della sincronizzazione da Integra (F1-A4/F1-A7/F1-A11, §4.5, D-32, D-46, D-111). Il CRM sta su
// decobrands_test; il ponte finto decobrands_ponte_prova lo riempie e lo svuota questa prova.
// D-111: la sincronizzazione aggiorna e non crea più: i clienti/mandanti si pre-seedano con importa.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { confrontoCompleto, creaPonte, IntegraService, pulisci, sincronizzaGiro } from '../src/integra';
import { cerca, importa } from '../src/anagrafica-integra';
import { svuota } from './svuota';

let app: NestExpressApplication;
let db: PrismaService;
let ponte: Pool;
let PONTE_URL: string;
const PW = 'password-di-prova';
const DOMINIO = '@prova-integra.it';
const sqlPonte = readFileSync(join(__dirname, '..', 'prisma', 'ponte-prova.sql'), 'utf8');

const data = (s: string) => new Date(s);

async function tabelle() {
  await ponte.query(sqlPonte);
}

async function pulisciPonte() {
  await ponte.query('TRUNCATE public.integra_v_clienti, public.integra_v_fornitori, public.integra_v_agenti, public.integra_v_destinazioni');
}

async function mettiCliente(r: Record<string, unknown>) {
  const base = {
    id_integra: 1, codice: 'C00001', codice_master: null, ragione_sociale: 'Cliente Uno', piva: '12345678901',
    codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'IT',
    email: null, pec: null, codice_agente: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_clienti (id_integra, codice, codice_master, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, pec, codice_agente, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [v.id_integra, v.codice, v.codice_master, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.pec, v.codice_agente, v.attivo, v.modificato_il],
  );
}

async function mettiFornitore(r: Record<string, unknown>) {
  const base = {
    id_integra: 1, codice: 'F00001', codice_master: null, ragione_sociale: 'Fornitore Uno', piva: '12345678901',
    codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'IT',
    email: null, pec: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_fornitori (id_integra, codice, codice_master, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, pec, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [v.id_integra, v.codice, v.codice_master, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.pec, v.attivo, v.modificato_il],
  );
}

async function mettiSede(r: Record<string, unknown>) {
  const base = {
    id_integra: 8001, codice_master: 'MA801', padrone_codice_master: null, tipo: 'SP', ragione_sociale: 'Sede Uno',
    piva: '12345678901', codice_fiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, paese: 'IT',
    email: null, attivo: true, modificato_il: data('2026-09-04T09:00:00Z'),
  };
  const v = { ...base, ...r };
  await ponte.query(
    `INSERT INTO public.integra_v_destinazioni (id_integra, codice_master, padrone_codice_master, tipo, ragione_sociale, piva, codice_fiscale, indirizzo, cap, citta, provincia, paese, email, attivo, modificato_il)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [v.id_integra, v.codice_master, v.padrone_codice_master, v.tipo, v.ragione_sociale, v.piva, v.codice_fiscale, v.indirizzo, v.cap, v.citta, v.provincia, v.paese, v.email, v.attivo, v.modificato_il],
  );
}

// D-111: l'identità nasce con l'import su richiesta, non con il giro (che aggiorna soltanto).
async function importaCliente(r: Record<string, unknown> = {}) {
  await mettiCliente(r);
  return importa(db, ponte, 'public', 'cliente', (r.id_integra as number) ?? 1, {});
}

async function importaFornitore(r: Record<string, unknown> = {}) {
  await mettiFornitore(r);
  return importa(db, ponte, 'public', 'fornitore', (r.id_integra as number) ?? 1, {});
}

const ora = new Date('2026-09-04T10:00:00Z');

beforeAll(async () => {
  PONTE_URL = process.env.DATABASE_URL!.replace(/\/decobrands_db\b/, '/decobrands_ponte_prova');
  process.env.PONTE_URL = PONTE_URL;
  ponte = new Pool({ connectionString: PONTE_URL, max: 2 });
  await tabelle();

  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
});

afterAll(async () => {
  await pulisciPonte();
  await db.utenti.deleteMany({ where: { email: { endsWith: DOMINIO } } });
  await svuota(db);
  await app.close();
  await ponte.end();
});

beforeEach(async () => {
  await svuota(db);
  await pulisciPonte();
});

describe('un giro', () => {
  it('non crea: righe in vista ma nessun cliente o fornitore (D-111)', async () => {
    await mettiCliente({});
    await mettiFornitore({});
    const c = await sincronizzaGiro(db, ponte, ora);
    expect(c.clienti.nuovi).toBe(0);
    expect(c.fornitori.nuovi).toBe(0);
    expect(c.clienti.letti).toBe(1);
    expect(c.fornitori.letti).toBe(1);
    expect(await db.clienti.count()).toBe(0);
    expect(await db.fornitori.count()).toBe(0);
    const esecuzione = await db.servizi_esecuzioni.findFirstOrThrow({ where: { servizio: 'integra' }, orderBy: { id: 'desc' } });
    expect(esecuzione.esito).toBe('ok');
    expect(esecuzione.testo).toMatch(/Clienti: 1 letti, 0 versioni/);
  });

  it('crea gli agenti da Integra (D-225): soggetto + agente, padre -- → null, obsoleto → non attivo', async () => {
    await ponte.query(
      `INSERT INTO public.integra_v_agenti (id_integra, codice, codice_master, ragione_sociale, cognome, nome, piva, codice_fiscale, paese, email, codice_agente_padre, attivo, modificato_il)
       VALUES (9001, '021', '04321', 'Bastasin Stefano', 'Bastasin', 'Stefano', '12345678901', null, 'IT', 's.bastasin@example.it', null, true, '2026-09-04T09:00:00Z'),
              (9002, '030', '04903', 'DIREZIONALE', 'DIREZIONALE', null, null, null, 'IT', null, null, true, '2026-09-04T09:00:00Z'),
              (9003, '004', '04322', 'Agente Obsoleto', 'Obsoleto', 'Agente', null, null, 'IT', null, '021', false, '2026-09-04T09:00:00Z')`,
    );
    const c = await sincronizzaGiro(db, ponte, ora);
    expect(c.agenti.nuovi).toBe(3);
    expect(await db.agenti.count()).toBe(3);
    const bastasin = await db.agenti.findUniqueOrThrow({ where: { codice: '021' }, include: { soggetto: true } });
    expect(bastasin.agente_padre_id).toBeNull(); // age_agecod '--' → null
    expect(bastasin.soggetto.cognome).toBe('Bastasin');
    expect(bastasin.soggetto.nome).toBe('Stefano');
    expect(bastasin.attivo).toBe(true);
    const obsoleto = await db.agenti.findUniqueOrThrow({ where: { codice: '004' } });
    expect(obsoleto.attivo).toBe(false); // obsoleto in Integra → non attivo
    expect(obsoleto.agente_padre_id).not.toBeNull(); // padre risolto per codice '021'
  });

  it('paese della P.IVA dell\'agente: dalla vista, oppure IT se 11 cifre (D-224 §19)', async () => {
    await ponte.query(
      `INSERT INTO public.integra_v_agenti (id_integra, codice, codice_master, ragione_sociale, cognome, nome, piva, codice_fiscale, paese, email, codice_agente_padre, attivo, modificato_il)
       VALUES (9101, '101', 'M101', 'Tedesco', 'Tedesco', null, '123456789', null, 'DE', null, null, true, '2026-09-04T09:00:00Z'),
              (9102, '102', 'M102', 'Undici Cifre', 'Undici', null, '12345678901', null, null, null, null, true, '2026-09-04T09:00:00Z'),
              (9103, '103', 'M103', 'Nove Cifre', 'Nove', null, '123456789', null, null, null, null, true, '2026-09-04T09:00:00Z')`,
    );
    await sincronizzaGiro(db, ponte, ora);
    const tedesco = await db.agenti.findUniqueOrThrow({ where: { codice: '101' }, include: { soggetto: true } });
    expect(tedesco.soggetto).toMatchObject({ piva_paese: 'DE', piva_numero: '123456789' });
    const undici = await db.agenti.findUniqueOrThrow({ where: { codice: '102' }, include: { soggetto: true } });
    expect(undici.soggetto).toMatchObject({ piva_paese: 'IT', piva_numero: '12345678901' });
    const nove = await db.agenti.findUniqueOrThrow({ where: { codice: '103' }, include: { soggetto: true } });
    expect(nove.soggetto).toMatchObject({ piva_paese: null, piva_numero: '123456789' });
  });

  it('sedi: sede pura → soggetto senza ruolo + riga sedi; senza padrone → segnalata, niente riga (D-228)', async () => {
    await importaCliente({ id_integra: 700, codice: 'C00700', codice_master: 'MA700', piva: '12345678901' });
    await sincronizzaGiro(db, ponte, ora);
    await mettiSede({ id_integra: 8001, codice_master: 'MA801', padrone_codice_master: 'MA700', tipo: 'SP', piva: '12345678901' });
    await mettiSede({ id_integra: 8002, codice_master: 'MA802', padrone_codice_master: null, tipo: 'SA', piva: '22222222222' });
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.sedi.nuovi).toBe(1); // solo la sede con padrone crea la riga
    expect(c.sedi.scartati).toBe(1); // senza padrone: segnalata
    // sede pura: soggetto senza ruolo, riga sedi con spedizione
    const sede = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA801' } });
    expect(await db.clienti.count({ where: { soggetto_id: sede.id } })).toBe(0);
    expect(await db.fornitori.count({ where: { soggetto_id: sede.id } })).toBe(0);
    const riga = await db.sedi.findFirstOrThrow({ where: { sede_soggetto_id: sede.id } });
    expect(riga).toMatchObject({ tipo: 'SP', spedizione: true });
    // senza padrone: il soggetto c'è ma nessuna riga sedi, anomalia aperta
    const senza = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA802' } });
    expect(await db.sedi.count({ where: { sede_soggetto_id: senza.id } })).toBe(0);
    expect(await db.registro.count({ where: { codice: 'integra.sede_senza_padrone', stato: 'aperta' } })).toBe(1);
  });

  it('sede che è anche cliente: stesso soggetto del cliente (D-228)', async () => {
    await importaCliente({ id_integra: 700, codice: 'C00700', codice_master: 'MA700', piva: '12345678901' });
    await importaCliente({ id_integra: 701, codice: 'C00701', codice_master: 'MA701', piva: '22222222222' });
    await sincronizzaGiro(db, ponte, ora);
    // la sede MA701 è anche il cliente C00701: il soggetto è lo stesso
    await mettiSede({ id_integra: 8010, codice_master: 'MA701', padrone_codice_master: 'MA700', tipo: 'DL', piva: '22222222222' });
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.sedi.nuovi).toBe(1);
    const cliente = await db.clienti.findFirstOrThrow({ where: { codice: 'C00701' } });
    const sede = await db.soggetti.findUniqueOrThrow({ where: { codice_master: 'MA701' } });
    expect(sede.id).toBe(cliente.soggetto_id); // stesso soggetto, nessun doppione
    expect(await db.soggetti.count()).toBe(2);
  });

  it('cliente sconosciuto senza P.IVA valida: ignorato, nessuna anomalia (D-111)', async () => {
    await mettiCliente({ piva: 'X' });
    await sincronizzaGiro(db, ponte, ora);
    expect(await db.clienti.count()).toBe(0);
    expect(await db.registro.count({ where: { codice: 'integra.piva_mancante' } })).toBe(0);
  });

  it('secondo giro senza cambi: nessuna modifica al soggetto', async () => {
    await importaCliente({});
    await sincronizzaGiro(db, ponte, ora);
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.clienti.versioni).toBe(0);
  });

  it('cambia la ragione sociale: il soggetto cambia, la fotografia della pratica resta (D-224)', async () => {
    await importaCliente({});
    await importaFornitore({ id_integra: 2, piva: '22222222222' });
    await sincronizzaGiro(db, ponte, ora);
    const cliente = await db.clienti.findFirstOrThrow({ include: { soggetto: true } });
    const fornitore = await db.fornitori.findFirstOrThrow({ include: { soggetto: true } });
    // D-243: il mandante è un cliente sullo stesso soggetto del fornitore importato
    const mc = await db.clienti.create({ data: { soggetto_id: fornitore.soggetto_id, codice: 'C99001' } });
    const mandante = await db.mandanti.create({ data: { cliente_id: mc.id } });
    const pratica = await db.ordini_fornitore_testata.create({
      data: {
        mandante_id: mandante.id,
        cliente_id: cliente.id,
        mandante_ragione_sociale: fornitore.soggetto.ragione_sociale,
        cliente_ragione_sociale: cliente.soggetto.ragione_sociale,
        numero_ordine: 'OF/2026/900', data_ordine: new Date('2026-09-01'),
      },
    });
    await ponte.query("UPDATE public.integra_v_clienti SET ragione_sociale = 'Cliente Due', modificato_il = now()");

    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 120_000));
    expect(c.clienti.versioni).toBe(1);
    const dopo = await db.clienti.findUniqueOrThrow({ where: { id: cliente.id }, include: { soggetto: true } });
    expect(dopo.soggetto.ragione_sociale).toBe('Cliente Due');
    const praticaDopo = await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: pratica.id } });
    expect(praticaDopo.cliente_ragione_sociale).toBe('Cliente Uno');
  });

  it('cambia solo modificato_il o solo spazi e maiuscole della P.IVA: nessuna modifica al soggetto', async () => {
    await importaCliente({ piva: '12345678901' });
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET piva = ' IT 123 456 789 01 ', modificato_il = now()");
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.clienti.versioni).toBe(0);
  });

  it('disattivato in Integra: resta, attivo=false, pratiche ancora presenti', async () => {
    await importaCliente({});
    await importaFornitore({ id_integra: 2, piva: '22222222222' });
    await sincronizzaGiro(db, ponte, ora);
    const cliente = await db.clienti.findFirstOrThrow({ include: { soggetto: true } });
    const fornitore = await db.fornitori.findFirstOrThrow({ include: { soggetto: true } });
    // D-243: il mandante è un cliente sullo stesso soggetto del fornitore importato
    const mc = await db.clienti.create({ data: { soggetto_id: fornitore.soggetto_id, codice: 'C99002' } });
    const mandante = await db.mandanti.create({ data: { cliente_id: mc.id } });
    await db.ordini_fornitore_testata.create({
      data: {
        mandante_id: mandante.id,
        cliente_id: cliente.id,
        mandante_ragione_sociale: fornitore.soggetto.ragione_sociale,
        cliente_ragione_sociale: cliente.soggetto.ragione_sociale,
        numero_ordine: 'OF/2026/901', data_ordine: new Date('2026-09-01'),
      },
    });
    await ponte.query('UPDATE public.integra_v_clienti SET attivo = false, modificato_il = now()');
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.clienti.disattivati).toBe(1);
    expect((await db.clienti.findUniqueOrThrow({ where: { id: cliente.id } })).attivo).toBe(false);
    expect(await db.ordini_fornitore_testata.count()).toBe(1);
  });

  it('cliente già in anagrafica con P.IVA che diventa non valida: anomalia aperta e poi chiusa', async () => {
    await importaCliente({});
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET piva = 'X', modificato_il = now()");
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(await db.registro.count({ where: { codice: 'integra.piva_mancante', stato: 'aperta' } })).toBe(1);

    await ponte.query("UPDATE public.integra_v_clienti SET piva = '12345678901', modificato_il = now()");
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 120_000));
    expect(await db.registro.count({ where: { codice: 'integra.piva_mancante', stato: 'aperta' } })).toBe(0);
  });

  it('P.IVA estera di un fornitore: accettata (numero nudo, paese separato)', async () => {
    await importaFornitore({ piva: 'DE123456789' });
    await sincronizzaGiro(db, ponte, ora);
    expect(await db.fornitori.count()).toBe(1);
    const s = await db.soggetti.findFirstOrThrow();
    expect(s.piva_paese).toBe('DE');
    expect(s.piva_numero).toBe('123456789');
  });

  it('due clienti attivi con la stessa P.IVA: anomalia piva_doppia (D-224)', async () => {
    await importaCliente({ id_integra: 700, codice: 'C00700', piva: '12345678901' });
    await importaCliente({ id_integra: 701, codice: 'C00701', piva: '12345678901' });
    await sincronizzaGiro(db, ponte, ora);
    expect(await db.registro.count({ where: { codice: 'integra.piva_doppia', stato: 'aperta' } })).toBe(1);
  });

  it('sede con la stessa P.IVA del cliente principale: nessuna anomalia piva_doppia (D-224)', async () => {
    await importaCliente({ id_integra: 700, codice: 'C00700', piva: '12345678901' });
    await importaCliente({ id_integra: 701, codice: 'C00701', piva: '12345678901' });
    // la seconda è una sede della prima: stessa P.IVA sul master, non è un doppione (§2.7)
    const padrone = await db.clienti.findFirstOrThrow({ where: { codice: 'C00700' } });
    const sede = await db.clienti.findFirstOrThrow({ where: { codice: 'C00701' } });
    await db.sedi.create({ data: { soggetto_id: padrone.soggetto_id, sede_soggetto_id: sede.soggetto_id, tipo: 'SP' } });
    await sincronizzaGiro(db, ponte, ora);
    expect(await db.registro.count({ where: { codice: 'integra.piva_doppia', stato: 'aperta' } })).toBe(0);
  });

  it('ponte irraggiungibile: esito errore; connessione solo al terzo giro; nessuna password nei testi', async () => {
    const rotto = new Pool({ connectionString: 'postgresql://x:segreta@127.0.0.1:1/nope', connectionTimeoutMillis: 300, max: 1 });
    for (let i = 0; i < 3; i++) {
      await expect(sincronizzaGiro(db, rotto, new Date(ora.getTime() + i * 60_000))).rejects.toThrow();
    }
    await rotto.end();
    expect(await db.servizi_esecuzioni.count({ where: { esito: 'errore' } })).toBe(3);
    expect(await db.registro.count({ where: { codice: 'integra.connessione', stato: 'aperta' } })).toBe(1);
    const testi = (await db.registro.findMany({ where: { codice: 'integra.connessione' } })).map((r) => r.messaggio ?? '').join(' ');
    expect(testi).not.toContain('segreta');
  });

  it('colonna mancante nella vista: anomalia integra.vista', async () => {
    await ponte.query('ALTER TABLE public.integra_v_clienti RENAME COLUMN email TO email_x');
    await sincronizzaGiro(db, ponte, ora);
    expect(await db.registro.count({ where: { codice: 'integra.vista', stato: 'aperta' } })).toBe(1);
    await ponte.query('ALTER TABLE public.integra_v_clienti RENAME COLUMN email_x TO email');
  });

  it('campi del CRM invariati dopo un giro', async () => {
    await importaFornitore({});
    await sincronizzaGiro(db, ponte, ora);
    const f = await db.fornitori.findFirstOrThrow();
    await db.fornitori.update({ where: { id: f.id }, data: { abilitato_distribuzione: true } });
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    const dopo = await db.fornitori.findUniqueOrThrow({ where: { id: f.id } });
    expect(dopo.abilitato_distribuzione).toBe(true);
  });

  it('margine: una riga di poco prima dell\'ultimo giro viene letta', async () => {
    await db.servizi_esecuzioni.create({ data: { servizio: 'integra', tipo: 'lavoro', inizio: new Date(ora.getTime() - 60_000), fine: new Date(ora.getTime() - 50_000), esito: 'ok' } });
    await importaCliente({ id_integra: 77, codice: 'C00077', modificato_il: new Date(ora.getTime() - 2 * 3600_000) });
    const c = await sincronizzaGiro(db, ponte, ora);
    expect(c.clienti.letti).toBe(1);
  });

  it('rotte: prova e sincronizza; 403 senza sistema.impostazioni; nessun PONTE_URL nella risposta', async () => {
    await db.utenti.create({ data: { username: 'ammi-int', email: 'ammi-int' + DOMINIO, nome: 'Amministratore', ruolo: 'amministratore', password_hash: await cifra(PW), deve_cambiare_password: false } });
    await db.utenti.create({ data: { username: 'oper-int', email: 'oper-int' + DOMINIO, nome: 'Operatore', ruolo: 'utente', password_hash: await cifra(PW), deve_cambiare_password: false, aree: { create: [{ area: 'dati', livello: 'operatore' }] } } });

    const agente = request.agent(app.getHttpServer());
    const r = await agente.post('/api/accesso/entra').send({ utente: 'ammi-int', password: PW }).expect(200);
    const csrf = r.body.csrf as string;
    const prova = await agente.post('/api/integra/prova').set('x-csrf-token', csrf).expect(200);
    expect(prova.body.ok).toBe(true);
    expect(prova.body.clienti).toBe(0);
    expect(JSON.stringify(prova.body)).not.toContain('postgres');
    // D-230 §19: «Allinea ora» è POST /integra/sincronizza con lo stesso permesso di amministrazione
    const sincronizza = await agente.post('/api/integra/sincronizza').set('x-csrf-token', csrf).expect(200);
    expect(sincronizza.body.clienti.letti).toBe(0);

    const oper = request.agent(app.getHttpServer());
    const r2 = await oper.post('/api/accesso/entra').send({ utente: 'oper-int', password: PW }).expect(200);
    await oper.post('/api/integra/prova').set('x-csrf-token', r2.body.csrf).expect(403);
    await oper.post('/api/integra/sincronizza').set('x-csrf-token', r2.body.csrf).expect(403);
  });

  it('un giro alla volta: la seconda sincronizzazione dà 409', async () => {
    await mettiCliente({});
    const svc = app.get(IntegraService);
    const esiti = await Promise.allSettled([svc.sincronizza(), svc.sincronizza()]);
    expect(esiti.filter((e) => e.status === 'fulfilled')).toHaveLength(1);
    const ko = esiti.find((e) => e.status === 'rejected') as PromiseRejectedResult;
    expect(ko.reason.message).toBe('Sincronizzazione già in corso');
    expect(await db.clienti.count()).toBe(0); // D-111: il giro non crea
  });

  it('una riga in errore resta in anomalia e si rilegge al giro dopo', async () => {
    await importaCliente({ id_integra: 5, codice: 'C00005' });
    await sincronizzaGiro(db, ponte, ora);
    // anomalia aperta e vecchia: il giro dopo rilegge da prima dell'ultima esecuzione
    await db.registro.create({ data: {
      ts: new Date(ora.getTime() - 90 * 60_000), genere: 'anomalia', livello: 'attenzione',
      codice: 'integra.riga', servizio: 'integra', messaggio: 'prova', chiave: 'clienti:5',
      ultimo: new Date(), stato: 'aperta',
    } });
    // il cliente cambia con modificato_il fuori dalla finestra normale (25 ore fa): si rilegge per l'anomalia
    await ponte.query(`UPDATE public.integra_v_clienti SET ragione_sociale = 'Cliente Cinque', modificato_il = $1`,
      [new Date(ora.getTime() - 25 * 3600_000)]);
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.clienti.versioni).toBe(1);
    expect((await db.soggetti.findFirstOrThrow()).ragione_sociale).toBe('Cliente Cinque');
    expect(await db.registro.count({ where: { codice: 'integra.riga', stato: 'aperta' } })).toBe(0);
  });

  it('connessione: solo il ponte giù conta, non una vista mancante', async () => {
    await ponte.query('ALTER TABLE public.integra_v_clienti RENAME COLUMN email TO email_x');
    await sincronizzaGiro(db, ponte, ora);
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    await ponte.query('ALTER TABLE public.integra_v_clienti RENAME COLUMN email_x TO email');
    expect(await db.registro.count({ where: { codice: 'integra.connessione' } })).toBe(0);

    const rotto = new Pool({ connectionString: 'postgresql://x:y@127.0.0.1:1/nope', connectionTimeoutMillis: 300, max: 1 });
    await expect(sincronizzaGiro(db, rotto, new Date(ora.getTime() + 120_000))).rejects.toThrow();
    expect(await db.registro.count({ where: { codice: 'integra.connessione' } })).toBe(0);
    await expect(sincronizzaGiro(db, rotto, new Date(ora.getTime() + 180_000))).rejects.toThrow();
    await expect(sincronizzaGiro(db, rotto, new Date(ora.getTime() + 240_000))).rejects.toThrow();
    await rotto.end();
    expect(await db.registro.count({ where: { codice: 'integra.connessione', stato: 'aperta' } })).toBe(1);
  });

  it('ponte in sola lettura anche per il CRM', async () => {
    const soloLettura = creaPonte(PONTE_URL);
    try {
      expect((await soloLettura.query('SHOW transaction_read_only')).rows[0].transaction_read_only).toBe('on');
      await expect(soloLettura.query("INSERT INTO public.integra_v_clienti (id_integra) VALUES (1)")).rejects.toMatchObject({ code: '25006' });
    } finally {
      await soloLettura.end();
    }
  });

  it('pulisci toglie indirizzi, host e password', () => {
    const esempi = [
      'connect ECONNREFUSED 192.168.1.5:5432',
      'getaddrinfo ENOTFOUND nome-host',
      'postgresql://utente:segreta@host:5432/db password=abc',
    ];
    for (const e of esempi) {
      const p = pulisci(new Error(e));
      expect(p).not.toMatch(/192\.168\.1\.5|nome-host|segreta|password=abc/);
    }
    expect(pulisci(new Error('getaddrinfo ENOTFOUND nome-host'))).toBe('getaddrinfo ENOTFOUND [indirizzo rimosso]');
  });
});

describe('D-230 allineamento e storico', () => {
  it('campo cambiato → una riga di storico per campo, autore Integra', async () => {
    await importaCliente({});
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET ragione_sociale = 'Cliente Due', indirizzo = 'Via Nuova 1', modificato_il = now()");
    const c = await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(c.clienti.versioni).toBe(1);
    const righe = await db.modifiche.findMany({ where: { entita: 'soggetto' }, orderBy: { campo: 'asc' } });
    expect(righe.map((r) => r.campo)).toEqual(['indirizzo', 'ragione_sociale']);
    expect(righe.every((r) => r.autore === 'Integra')).toBe(true);
    expect(righe.find((r) => r.campo === 'indirizzo')).toMatchObject({ valore_prima: null, valore_dopo: 'Via Nuova 1' });
  });

  it('P.IVA cambiata → segnalazione integra.piva_cambiata', async () => {
    await importaCliente({ piva: '12345678901' });
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET piva = '22222222222', modificato_il = now()");
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(await db.registro.count({ where: { codice: 'integra.piva_cambiata', stato: 'aperta' } })).toBe(1);
    expect((await db.soggetti.findFirstOrThrow()).piva_numero).toBe('22222222222');
  });

  it('codice del ruolo cambiato → si segue per id_integra + segnalazione', async () => {
    await importaCliente({ codice: 'C00001' });
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET codice = 'C00099', modificato_il = now()");
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect((await db.clienti.findFirstOrThrow()).codice).toBe('C00099'); // il ruolo si segue per id_integra, non per codice
    expect(await db.registro.count({ where: { codice: 'integra.codice_cambiato', stato: 'aperta' } })).toBe(1);
  });

  it('agente del cliente cambiato → segnalazione integra.agente_cambiato', async () => {
    await importaCliente({ codice_agente: '021' });
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET codice_agente = '022', modificato_il = now()");
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    expect(await db.registro.count({ where: { codice: 'integra.agente_cambiato', stato: 'aperta' } })).toBe(1);
  });

  it('riga sparita → «non più in Integra» (mai cancellata) + segnalazione', async () => {
    await importaCliente({ id_integra: 700, codice: 'C00700' });
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query('DELETE FROM public.integra_v_clienti');
    const r = await confrontoCompleto(db, ponte, new Date(ora.getTime() + 60_000));
    expect(r.sparite).toBe(1);
    const s = await db.soggetti.findFirstOrThrow();
    expect(s.fuori_integra_il).not.toBeNull();
    expect(await db.clienti.count()).toBe(1); // mai cancellata
    expect(await db.registro.count({ where: { codice: 'integra.sparita', stato: 'aperta' } })).toBe(1);
  });

  it('giro fallito (ponte giù) → nessun dato cambiato', async () => {
    await importaCliente({});
    await sincronizzaGiro(db, ponte, ora);
    await ponte.query("UPDATE public.integra_v_clienti SET ragione_sociale = 'Cliente Due', modificato_il = now()");
    const rotto = new Pool({ connectionString: 'postgresql://x:y@127.0.0.1:1/nope', connectionTimeoutMillis: 300, max: 1 });
    await expect(sincronizzaGiro(db, rotto, new Date(ora.getTime() + 60_000))).rejects.toThrow();
    await rotto.end();
    expect((await db.soggetti.findFirstOrThrow()).ragione_sociale).toBe('Cliente Uno'); // non toccata
    expect(await db.modifiche.count()).toBe(0);
  });

  it('flag nostri intatti dopo un giro (D-236)', async () => {
    await importaFornitore({});
    await sincronizzaGiro(db, ponte, ora);
    const f = await db.fornitori.findFirstOrThrow();
    await db.fornitori.update({ where: { id: f.id }, data: { attivo: true, abilitato_distribuzione: true } });
    await sincronizzaGiro(db, ponte, new Date(ora.getTime() + 60_000));
    const dopo = await db.fornitori.findUniqueOrThrow({ where: { id: f.id } });
    expect(dopo.abilitato_distribuzione).toBe(true);
  });
});

describe('ponte su richiesta', () => {
  it('creaPonte: tempi massimi sulla connessione, nessun limite alle query del giro (R1-02, C2)', async () => {
    const p = creaPonte('postgresql://utente:parola@127.0.0.1:1/nulla');
    try {
      expect(p.options).toMatchObject({ max: 2, connectionTimeoutMillis: 3000 });
      expect(p.options.options).toBe('-c default_transaction_read_only=on');
      expect(p.options.options).not.toContain('statement_timeout');
      expect(p.options.query_timeout).toBeUndefined();
    } finally {
      await p.end();
    }
  });

  it('il limite di 5 s vale solo per la ricerca: pg_sleep dà «ponte lento» (C2)', async () => {
    await mettiCliente({ id_integra: 300, codice: 'C00300', ragione_sociale: 'Negozio Lento' });
    await ponte.query('CREATE SCHEMA IF NOT EXISTS lento_prova');
    await ponte.query(`CREATE OR REPLACE VIEW lento_prova.integra_v_clienti AS
      SELECT c.* FROM public.integra_v_clienti c
      CROSS JOIN LATERAL (SELECT pg_sleep(4) WHERE c.id_integra IS NOT NULL) s`);
    try {
      const r = await cerca(db, ponte, 'lento_prova', 'cliente', 'C00300');
      expect(r.errore).toBe('ponte lento');
      expect(r.ms).toBeGreaterThanOrEqual(3000);
      expect(r.ms).toBeLessThan(5000);
    } finally {
      await ponte.query('DROP SCHEMA IF EXISTS lento_prova CASCADE');
    }
  }, 15000);
});
