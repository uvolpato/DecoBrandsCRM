import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { cifra } from '../src/password';
import { configura } from '../src/main';
import { PrismaService } from '../src/prisma.service';
import { aggiornaPratica } from '../src/pratiche';
import { fasePratica, statoPratica, valeComeConferma } from '../src/motore/motore';
import type { Dati, Pratica } from '../src/motore/dati';
import { svuota } from './svuota';
import { creaSubagente } from './subagente-prova';
import { seed } from '../prisma/seed';

// D-223 §19: il primo documento può essere già la conferma (predefinito del fornitore, modificabile sul
// singolo documento). La regola vive in una funzione sola del motore (valeComeConferma / fasePratica),
// usata da statoPratica e da aggiornaPratica (che salva lo stato della pratica).

/* eslint-disable @typescript-eslint/no-explicit-any */
const S = (primo: boolean, giorni = 30) => ({
  oggi: '2026-09-04',
  fornitori: new Map([['f1', {
    id: 'f1', nome: 'Arte', maturazione: 'fatturato', giorni_conferma: giorni, giorno_bollettino: 10,
    giorni_incasso: 60, spese_base_provvigione: false, raggruppamento: 'documento', scaglioni_esatti: false,
    primo_documento_conferma: primo,
  }]]),
}) as unknown as Dati;

const ordine = (o: { primo_documento_conferma: boolean | null; superato?: boolean }, id = 'o0') => ({ id, numero: 'O1', data: '2026-08-01', importo: 100 as any, superato: o.superato ?? false, primo_documento_conferma: o.primo_documento_conferma });
const proformaDoc = (id = 'pf1') => ({ id, numero: 'PF1', data: '2026-08-05', importo: 100 as any, superato: false, primo_documento_conferma: null });
const pratica = (ordini: { primo_documento_conferma: boolean | null; superato?: boolean }[], conferme: unknown[] = [], proforma: unknown[] = []) => ({
  id: 'p1', numero: 'OF/2026/001', mandante_id: 'f1', cliente_id: 'c1', data: '2026-08-01',
  raggruppamento: null, annullata: false,
  ordini: ordini.map((o, i) => ordine(o, 'o' + i)),
  conferme, proforma, pagamenti: [], righe: { ordine: [], conferma: [], fattura: [] }, documenti: [],
}) as unknown as Pratica;

describe('valeComeConferma (D-223)', () => {
  it('null = come il fornitore; il flag del documento vince', () => {
    expect(valeComeConferma({ primo_documento_conferma: null }, true)).toBe(true);
    expect(valeComeConferma({ primo_documento_conferma: null }, false)).toBe(false);
    expect(valeComeConferma({ primo_documento_conferma: false }, true)).toBe(false);
    expect(valeComeConferma({ primo_documento_conferma: true }, false)).toBe(true);
  });
});

describe('stato con primo documento = conferma (D-223)', () => {
  it('fornitore con predefinito: il primo documento porta la pratica in confermata, nessuna scadenza', () => {
    const p = pratica([{ primo_documento_conferma: null }]);
    expect(fasePratica(p, true)).toBe('confermata');
    const s = statoPratica(S(true), p);
    expect(s.chiave).toBe('confermata');
  });

  it('l\'ordine vero che arriva dopo si aggancia senza cambiare lo stato', () => {
    const p = pratica([{ primo_documento_conferma: null }, { primo_documento_conferma: null }]);
    expect(fasePratica(p, true)).toBe('confermata');
  });

  it('documento con false esplicito su fornitore true: comportamento di oggi (attesa)', () => {
    const p = pratica([{ primo_documento_conferma: false }]);
    expect(fasePratica(p, true)).toBe('attesa');
    expect(statoPratica(S(true), p).chiave).not.toBe('confermata');
  });

  it('fornitore senza predefinito: comportamento di oggi invariato', () => {
    const p = pratica([{ primo_documento_conferma: null }]);
    expect(fasePratica(p, false)).toBe('attesa');
  });

  it('una fattura resta fatturata anche senza conferma', () => {
    const p = { ...pratica([]), documenti: [{ id: 'f1', tipo: 'fattura' }] } as unknown as Pratica;
    expect(fasePratica(p, false)).toBe('fatturata');
  });
});

describe('solo il primo documento conferma; proforma (D-223, p0b)', () => {
  it('fornitore con predefinito: la proforma arrivata dopo non conferma, stato invariato', () => {
    const p = pratica([{ primo_documento_conferma: null }], [], [proformaDoc()]);
    expect(fasePratica(p, true)).toBe('confermata');
  });

  it('apertura «vale come conferma» = no, poi proforma → resta attesa (la proforma non conferma per questo fornitore)', () => {
    const p = pratica([{ primo_documento_conferma: false }], [], [proformaDoc()]);
    expect(fasePratica(p, true)).toBe('attesa');
  });

  it('la proforma continua a confermare per un fornitore senza predefinito', () => {
    const p = pratica([{ primo_documento_conferma: null }], [], [proformaDoc()]);
    expect(fasePratica(p, false)).toBe('confermata');
  });

  it('secondo ordine parziale non vale come conferma da solo: stato invariato', () => {
    // apertura «no», ordine in più «come il fornitore» (= sì): conta solo l'apertura, resta attesa
    const p = pratica([{ primo_documento_conferma: false }, { primo_documento_conferma: null }]);
    expect(fasePratica(p, true)).toBe('attesa');
  });

  it('apertura sostituita: il sostituto eredita il valore, stato coerente', () => {
    // apertura superata «no» → il sostituto (che ne eredita il valore) tiene la pratica in attesa
    const p = pratica([{ primo_documento_conferma: false, superato: true }, { primo_documento_conferma: false }]);
    expect(fasePratica(p, true)).toBe('attesa');
    // apertura superata col predefinito (null) → il sostituto eredita e conferma
    const q = pratica([{ primo_documento_conferma: null, superato: true }, { primo_documento_conferma: null }]);
    expect(fasePratica(q, true)).toBe('confermata');
  });
});

describe('aggiornaPratica salva lo stato (D-223, V12)', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let scenarioN = 0;

  /** Fornitore (con predefinito), cliente, agenzia e scaglioni: una pratica con un solo ordine. */
  async function scenario(primoFornitore: boolean, primoDocumento: boolean | null) {
    const s = String(++scenarioN);
    const f = await db.mandanti.create({ data: { primo_documento_conferma: primoFornitore, attivo: true, cliente: { create: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Fornitore ' + s   } } } } } });
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Cliente ' + s   } } } });
    const sub = await creaSubagente(db, { codice: 'SUBP' + s, nome: 'Sub', cognome: 'P' });
    await db.interscambio.create({ data: { subagente_id: sub.id, cliente_id: c.id, mandante_id: f.id, sconto: 0, valido_dal: new Date('2025-01-01') } });
    await db.provvigioni_scaglioni.create({ data: { mandante_id: f.id, sconto_min: 0, pct_agente: 15, pct_subagente: 8, valido_dal: new Date('2025-01-01') } });
    const t = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, cliente_id: c.id, mandante_ragione_sociale: 'Fornitore ' + s, cliente_ragione_sociale: 'Cliente ' + s, numero_ordine: 'OF/2026/1' + s, data_ordine: new Date('2026-10-01') } });
    const d = await db.ordini_fornitore_documenti.create({ data: { testata_id: t.id, tipo: 'ordine', numero: 'O' + s, data: new Date('2026-10-01'), importo: 100, primo_documento_conferma: primoDocumento } });
    return { t, d };
  }

  const PW = 'password-di-prova';

  async function apriSessione() {
    const agente = request.agent(app.getHttpServer());
    const r = await agente.post('/api/accesso/entra').send({ utente: 'ammi-pdc', password: PW }).expect(200);
    const csrf = r.body.csrf as string;
    return { put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b) };
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
    await app.init();
    db = app.get(PrismaService);
    await svuota(db);
    await seed(db);
    await db.utenti.create({
      data: {
        username: 'ammi-pdc', email: 'ammi-pdc@prova-pdc.it', nome: 'Amm Pdc', ruolo: 'amministratore',
        aree: { create: [{ area: 'dati', livello: 'responsabile' }, { area: 'provvigioni', livello: 'responsabile' }] },
        password_hash: await cifra(PW), deve_cambiare_password: false,
      },
    });
  }, 120_000);

  afterAll(async () => {
    await svuota(db);
    await app.close();
  });

  it('predefinito del fornitore: l\'ordine (null) porta la pratica a confermato', async () => {
    const { t } = await scenario(true, null);
    await db.$transaction((tx) => aggiornaPratica(tx, t.id));
    const dopo = await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: t.id } });
    expect(dopo.stato).toBe('confermato');
  });

  it('l\'ordine vero in più non cambia lo stato; false esplicito tiene la pratica in inviato', async () => {
    const a = await scenario(true, null);
    await db.$transaction((tx) => aggiornaPratica(tx, a.t.id));
    await db.ordini_fornitore_documenti.create({ data: { testata_id: a.t.id, tipo: 'ordine', numero: 'O' + scenarioN + 'b', data: new Date('2026-10-02'), importo: 50, primo_documento_conferma: null } });
    await db.$transaction((tx) => aggiornaPratica(tx, a.t.id));
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: a.t.id } })).stato).toBe('confermato');

    const b = await scenario(true, false);
    await db.$transaction((tx) => aggiornaPratica(tx, b.t.id));
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: b.t.id } })).stato).toBe('inviato');

    const c = await scenario(false, null);
    await db.$transaction((tx) => aggiornaPratica(tx, c.t.id));
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: c.t.id } })).stato).toBe('inviato');
  });

  it('cambio del predefinito: ricalcola solo le pratiche non fatturate e non annullate', async () => {
    const a = await apriSessione();
    // fornitore con predefinito false e due pratiche: una fatturata, una in attesa
    const f = await db.mandanti.create({ data: { primo_documento_conferma: false, attivo: true, cliente: { create: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Fornitore PDC'   } } } } } });
    const c = await db.clienti.create({ data: { soggetto: { create: {   natura: 'azienda', ragione_sociale: 'Cliente PDC'   } } } });

    const fatturata = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, cliente_id: c.id, mandante_ragione_sociale: 'Fornitore PDC', cliente_ragione_sociale: 'Cliente PDC', numero_ordine: 'OF/2099/901', data_ordine: new Date('2026-10-01'), stato: 'fatturato' } });
    await db.ordini_fornitore_documenti.create({ data: { testata_id: fatturata.id, tipo: 'fattura', numero: 'F901', data: new Date('2026-10-10'), importo: 100 } });

    const attesa = await db.ordini_fornitore_testata.create({ data: { mandante_id: f.id, cliente_id: c.id, mandante_ragione_sociale: 'Fornitore PDC', cliente_ragione_sociale: 'Cliente PDC', numero_ordine: 'OF/2099/902', data_ordine: new Date('2026-10-01'), stato: 'inviato' } });
    await db.ordini_fornitore_documenti.create({ data: { testata_id: attesa.id, tipo: 'ordine', numero: 'O902', data: new Date('2026-10-01'), importo: 100, primo_documento_conferma: null } });

    const fatturataPrima = await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: fatturata.id } });

    await a.put(`/mandanti/${f.id}`, { primo_documento_conferma: true }).expect(200);

    const fatturataDopo = await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: fatturata.id } });
    const attesaDopo = await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: attesa.id } });

    // la pratica in attesa passa a confermato e scrive l'evento
    expect(attesaDopo.stato).toBe('confermato');
    expect(await db.registro.findFirst({ where: { codice: 'stato.change_state', entita_id: attesa.id } })).not.toBeNull();
    // la fatturata non si tocca: stato invariato, nessun ricalcolo, nessun evento
    expect(fatturataDopo.stato).toBe('fatturato');
    expect(fatturataDopo.modificato_il.toISOString()).toBe(fatturataPrima.modificato_il.toISOString());
    expect(await db.registro.findFirst({ where: { codice: 'stato.change_state', entita_id: fatturata.id } })).toBeNull();
  });

  it('predefinito del fornitore: la proforma arrivata dopo non cambia lo stato e resta registrata', async () => {
    const { t } = await scenario(true, null);
    await db.$transaction((tx) => aggiornaPratica(tx, t.id));
    await db.ordini_fornitore_documenti.create({ data: { testata_id: t.id, tipo: 'proforma', numero: 'PF' + scenarioN, data: new Date('2026-10-05'), importo: 100 } });
    await db.$transaction((tx) => aggiornaPratica(tx, t.id));
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: t.id } })).stato).toBe('confermato');
    expect(await db.ordini_fornitore_documenti.count({ where: { testata_id: t.id, tipo: 'proforma' } })).toBe(1);
  });

  it('comando sulla pratica: il cambio di «vale come conferma» ricalcola lo stato e scrive l\'evento', async () => {
    const { t, d } = await scenario(false, null); // fornitore senza predefinito → inviato
    await db.$transaction((tx) => aggiornaPratica(tx, t.id));
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: t.id } })).stato).toBe('inviato');

    const a = await apriSessione();
    await a.put(`/pratiche/${t.id}/documenti/${d.id}`, { primo_documento_conferma: true }).expect(200);

    // lo stato si ricalcola (V12) e il registro tiene prima/dopo
    expect((await db.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: t.id } })).stato).toBe('confermato');
    const ev = await db.registro.findFirst({ where: { codice: 'documento.update', entita_id: d.id }, orderBy: { id: 'desc' } });
    expect(ev).not.toBeNull();
    expect((ev!.dettaglio as { prima?: { primo_documento_conferma?: boolean | null } }).prima?.primo_documento_conferma).toBeNull();
    expect((ev!.dettaglio as { dopo?: { primo_documento_conferma?: boolean | null } }).dopo?.primo_documento_conferma).toBe(true);
    expect(await db.registro.findFirst({ where: { codice: 'stato.change_state', entita_id: t.id } })).not.toBeNull();
  });
});
