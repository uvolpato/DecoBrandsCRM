import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { caricaDati, caricaDatiPratica, giornoRoma } from '../src/motore/dati';
import { aggiornaPratica, dettaglioPratica } from '../src/pratiche';
import { confronto, haVariazioni, importoPratica, statoPratica } from '../src/motore/motore';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { prototipo } from './prototipo';
import { svuota } from './svuota';

// F2-A1: elenco pratiche (§7.2, §8.1). Conteggi per stato, filtri, ordinamento e paginazione sul
// server; i numeri si confrontano con il prototipo vero (test/prototipo.ts) allo stesso giorno.

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
let M: any;
const DOMINIO = '@prova-pratiche.it';
const PW = 'password-di-prova';

type Riga = {
  id: string; numero: string; cliente_id: string; mandante_id: string; data: string; importo: number;
  stato: string; variazioni: boolean; variazione: number; nota: string | null; subagente_id: string | null;
};
type Elenco = {
  righe: Riga[]; totale: number; conteggi: Record<string, number>; totali: { importo: number };
  pagina: number; pagine: number; per_pagina: number;
};

async function creaUtente(username: string, aree: { area: string; livello: string }[]) {
  await db.utenti.create({
    data: {
      username, email: username + DOMINIO, nome: 'Prova ' + username, ruolo: 'utente',
      aree: { create: aree },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    },
  });
}

async function entra(utente: string) {
  const agente = request.agent(app.getHttpServer());
  await agente.post('/api/accesso/entra').send({ utente, password: PW }).expect(200);
  return { get: (p: string) => agente.get('/api' + p) };
}
let resp: Awaited<ReturnType<typeof entra>>;
let lett: Awaited<ReturnType<typeof entra>>;
let senzaPermesso: Awaited<ReturnType<typeof entra>>;

const REGOLE: Record<string, (p: any) => boolean> = {
  tutte: () => true,
  scaduta: (p) => M.statoPratica(p).chiave === 'scaduta',
  attesa: (p) => M.statoPratica(p).chiave === 'attesa',
  confermata: (p) => M.statoPratica(p).chiave === 'confermata',
  fatturata: (p) => M.statoPratica(p).chiave === 'fatturata',
  annullata: (p) => !!p.annullata, // D-207
  variazioni: (p) => M.haVariazioni(p),
  deroga: (p) => p.raggruppamento != null, // D-199
};
const attesi = () => {
  const c = Object.fromEntries(Object.keys(REGOLE).map((k) => [k, M.S.pratiche.filter(REGOLE[k]).length])) as Record<string, number>;
  return c; // D-60: le tranche di fattura si sommano anche nel prototipo (S12-2 senza variazioni in tutti e due)
};

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await creaUtente('resp-prat', [{ area: 'provvigioni', livello: 'responsabile' }, { area: 'dati', livello: 'responsabile' }]);
  await creaUtente('lett-prat', [{ area: 'provvigioni', livello: 'lettura' }]);
  await creaUtente('dati-prat', [{ area: 'dati', livello: 'responsabile' }]);
  [resp, lett, senzaPermesso] = await Promise.all([entra('resp-prat'), entra('lett-prat'), entra('dati-prat')]);
  M = prototipo();
  M.S.oggi = giornoRoma(new Date()); // lo stesso "oggi" del server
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

describe('GET /api/pratiche', () => {
  it('conteggi dei segmenti e totali come il prototipo, allo stesso giorno', async () => {
    const r = await resp.get('/pratiche').expect(200);
    const b = r.body as Elenco;
    expect(b.conteggi).toEqual(attesi());
    expect(b.totale).toBe(M.S.pratiche.length);
    expect(b.righe).toHaveLength(Math.min(25, b.totale));
    expect(b.totali.importo).toBeCloseTo(M.r2(M.S.pratiche.reduce((s: number, p: any) => s + M.importoPratica(p), 0)), 2);
    expect(b.righe[0]).toMatchObject({ id: expect.any(String), numero: expect.any(String), stato: expect.any(String), variazioni: expect.any(Boolean) });
  });

  it('filtro multiplo per fornitore: solo quelli scelti; i conteggi seguono (D-23)', async () => {
    const gries = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const gasper = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gasper'  } } } } })).id;
    const scelti = new Set([String(gries), String(gasper)]);
    const r = await resp.get(`/pratiche?fornitori=${gries},${gasper}`).expect(200);
    const b = r.body as Elenco;
    const nelPrototipo = M.S.pratiche.filter((p: any) => scelti.has(String(p.fornitore_id))).length;
    expect(b.righe.every((x) => scelti.has(x.mandante_id))).toBe(true);
    expect(b.totale).toBe(nelPrototipo);
    expect(b.conteggi.tutte).toBe(nelPrototipo);
    expect(b.conteggi.tutte).toBeLessThan((await resp.get('/pratiche').expect(200)).body.conteggi.tutte);
  });

  it('il filtro di stato non cambia i conteggi, cambia solo le righe (D-23)', async () => {
    const gries = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const base = (await resp.get(`/pratiche?fornitori=${gries}`).expect(200)).body as Elenco;
    const fatta = (await resp.get(`/pratiche?fornitori=${gries}&stato=fatturata`).expect(200)).body as Elenco;
    expect(fatta.conteggi).toEqual(base.conteggi);
    expect(fatta.totale).toBe(base.conteggi.fatturata);
    expect(fatta.righe.every((x) => x.stato === 'fatturata')).toBe(true);
  });

  it('ricerca libera su numero, cliente, fornitore e documenti', async () => {
    const p = M.S.pratiche.find((x: any) => x.documenti.length > 0);
    const r = await resp.get('/pratiche?q=' + encodeURIComponent(p.numero)).expect(200);
    expect((r.body as Elenco).righe.some((x) => x.numero === p.numero)).toBe(true);
    expect((await resp.get('/pratiche?q=zzzz-nessuno').expect(200)).body.totale).toBe(0);
  });

  it('periodo: solo le pratiche fra le due date', async () => {
    const dal = '2026-01-01', al = '2026-03-31';
    const b = (await resp.get(`/pratiche?dal=${dal}&al=${al}`).expect(200)).body as Elenco;
    expect(b.righe.every((x) => x.data >= dal && x.data <= al)).toBe(true);
    expect(b.totale).toBe(M.S.pratiche.filter((p: any) => p.data >= dal && p.data <= al).length);
  });

  it('ordinamento e paginazione valgono su tutto l\'elenco filtrato', async () => {
    const tutte = (await resp.get('/pratiche?ordina=importo&dir=desc&perPagina=200').expect(200)).body as Elenco;
    expect(tutte.righe).toHaveLength(tutte.totale);
    const importi = tutte.righe.map((x) => x.importo);
    expect(importi).toEqual([...importi].sort((a, b) => b - a)); // tutto l'elenco, non la pagina

    const p0 = (await resp.get('/pratiche?ordina=importo&dir=desc&perPagina=7&pagina=0').expect(200)).body as Elenco;
    const p1 = (await resp.get('/pratiche?ordina=importo&dir=desc&perPagina=7&pagina=1').expect(200)).body as Elenco;
    expect(p0.pagine).toBe(Math.ceil(p0.totale / 7));
    expect(p0.righe).toHaveLength(7);
    expect(p1.pagina).toBe(1);
    expect([...p0.righe, ...p1.righe].map((x) => x.importo)).toEqual(importi.slice(0, 14));

    const stato = (await resp.get('/pratiche?ordina=stato&dir=asc&perPagina=200').expect(200)).body as Elenco;
    const ordine = { scaduta: 0, attesa: 1, confermata: 2, fatturata: 3 } as Record<string, number>;
    expect(stato.righe.map((x) => ordine[x.stato])).toEqual(stato.righe.map((x) => ordine[x.stato]).slice().sort((a, b) => a - b));
  });

  it('stato, importo e variazioni salvati e lo stato della query coincidono con il motore (D-52)', async () => {
    const S = await caricaDati(db);
    const b = (await resp.get('/pratiche?perPagina=200').expect(200)).body as Elenco;
    expect(b.totale).toBe(S.pratiche.length);
    const riga = new Map(b.righe.map((x) => [x.id, x]));
    const salvate = new Map((await db.ordini_fornitore_testata.findMany()).map((t) => [String(t.id), t]));
    const nomeDb = { fatturata: 'fatturato', confermata: 'confermato', attesa: 'inviato', scaduta: 'inviato', annullata: 'inviato' } as const;
    for (const p of S.pratiche) {
      const st = statoPratica(S, p).chiave, t = salvate.get(p.id)!;
      expect([p.numero, t.stato, t.importo.toFixed(2), t.variazioni, riga.get(p.id)!.stato])
        .toEqual([p.numero, nomeDb[st], importoPratica(p).toFixed(2), haVariazioni(p), st]);
    }
  });

  it('la lettura dell\'area Provvigioni può consultare; chi non ce l\'ha: 403', async () => {
    await lett.get('/pratiche').expect(200);
    await senzaPermesso.get('/pratiche').expect(403);
  });
});

describe('GET /api/pratiche/:id', () => {
  it('testata, binario delle fasi e azione proposta dalla pratica', async () => {
    const elenco = (await resp.get('/pratiche?perPagina=200').expect(200)).body as Elenco;
    const el = elenco.righe.find((x) => x.stato === 'scaduta' || x.stato === 'attesa')!;
    const r = (await resp.get(`/pratiche/${el.id}`).expect(200)).body;
    expect(r).toMatchObject({
      id: el.id, numero: el.numero, cliente_id: el.cliente_id, mandante_id: el.mandante_id,
      data: el.data, stato: el.stato, importo: el.importo, nota: el.nota,
    });
    expect(r.fasi.map((f: any) => f.titolo)).toEqual(['Ordine', 'Conferma', 'Fattura', 'Nota di credito']);
    expect(r.fasi[0]).toMatchObject({ fatta: true, numero: el.numero, importo: el.importo });
    expect({ attesa: 'attesa', scaduta: 'sollecito', confermata: 'fattura', fatturata: 'nessuna' }[el.stato as string]).toBe(r.azione.tipo);
    expect(r.confronto.righe.length).toBeGreaterThan(0);
    expect(r.confronto.fasi[0]).toMatchObject({ tipo: 'ordine', numero: el.numero, data: el.data });
  });

  it('le righe a confronto sono quelle del motore, con le variazioni (D-12, §5.8)', async () => {
    const S = await caricaDati(db);
    const p = S.pratiche.find((x: any) => haVariazioni(x))!;
    const b = (await resp.get(`/pratiche/${p.id}`).expect(200)).body;
    const attese = confronto(p);
    expect(b.confronto.righe).toHaveLength(attese.length);
    expect(b.confronto.righe.map((x: any) => [x.codice, x.varia, x.delta]))
      .toEqual(attese.map((x) => [x.codice, x.varia, Number(x.delta)]));
    expect(b.confronto.righe.some((x: any) => x.varia)).toBe(true);
    expect(b.confronto.variazioni.numero).toBe(attese.filter((r) => r.varia).length);
    expect(b.confronto.variazioni.numero).toBeGreaterThan(0);
    expect(b.confronto.variazioni.totale).toBe(Number(attese.filter((r) => r.varia).reduce((s, r) => s.plus(r.delta), new Prisma.Decimal(0)).toFixed(2)));
  });

  it('provvigione calcolata dal server, con la quota dei documenti (D-27)', async () => {
    const S = await caricaDati(db);
    const p = S.pratiche.find((x: any) => x.documenti.some((d: any) => d.tipo === 'fattura'))!;
    const b = (await resp.get(`/pratiche/${p.id}`).expect(200)).body;
    expect(b.stato).toBe('fatturata');
    expect(b.provvigione).toMatchObject({ maturazione: S.fornitori.get(p.mandante_id)!.maturazione });
    expect(b.provvigione.imponibile).toBe(Number(importoPratica(p).toFixed(2)));
    expect(b.provvigione.a_decobrands).toBeCloseTo(b.provvigione.imponibile * b.provvigione.da_fornitore / 100, 2);
    expect(b.provvigione.regole.length).toBeGreaterThan(0);
  });

  it('prevista senza documenti fiscali: base = stima dell\'ordine, spese 0, provvigioni non nulle (D-183)', async () => {
    const S = await caricaDati(db);
    const p = S.pratiche.find((x: any) => x.numero === 'OF/2026/041')!;
    expect(p.documenti).toHaveLength(0); // solo l'ordine da 8.945,20 €
    const b = (await resp.get(`/pratiche/${p.id}`).expect(200)).body;
    expect(b.provvigione.imponibile).toBe(Number(importoPratica(p).toFixed(2)));
    expect(b.provvigione.spese).toBe(0);
    expect(b.provvigione.a_decobrands).toBeCloseTo(b.provvigione.imponibile * b.provvigione.da_fornitore / 100, 2);
    expect(b.provvigione.a_subagente).toBeCloseTo(b.provvigione.imponibile * b.provvigione.sub / 100, 2);
    expect(b.provvigione.margine).toBeCloseTo(b.provvigione.imponibile * b.provvigione.margine_pct / 100, 2);
  });

  it('prevista con solo ordine + pagamento: la base resta la stima dell\'ordine, non 0 (D-183)', async () => {
    const S = await caricaDati(db);
    const p = S.pratiche.find((x: any) => x.numero === 'OF/2026/041')!;
    const pag = await db.ordini_fornitore_documenti.create({ data: {
      testata_id: BigInt(p.id), tipo: 'pagamento', numero: 'PAG-R2', data: new Date('2026-07-29'),
    } });
    try {
      const b = (await resp.get(`/pratiche/${p.id}`).expect(200)).body;
      expect(b.provvigione.imponibile).toBe(Number(importoPratica(p).toFixed(2)));
      expect(b.provvigione.spese).toBe(0);
      expect(b.provvigione.a_decobrands).toBeCloseTo(b.provvigione.imponibile * b.provvigione.da_fornitore / 100, 2);
    } finally {
      await db.ordini_fornitore_documenti.delete({ where: { id: pag.id } }); // pulizia: il seed non ha pagamenti
    }
  });

  it('caricaDatiPratica dà per ogni pratica lo stesso dettaglio di caricaDati completo (D-52 §19)', async () => {
    const uguali = async () => {
      const tutto = await caricaDati(db), regole = new Set<string>();
      for (const p of tutto.pratiche) {
        const solo = await caricaDatiPratica(db, BigInt(p.id), tutto.oggi);
        const atteso = dettaglioPratica(tutto, p.id);
        expect({ id: p.id, r: dettaglioPratica(solo!, p.id) }).toEqual({ id: p.id, r: atteso });
        atteso!.provvigione?.regole.forEach((r) => regole.add(r));
      }
      return regole;
    };
    await uguali();
    // "una fattura al mese" (D-27) guarda le altre pratiche dell'abbinamento: il seed non la usa, si accende qui
    const prima = await db.interscambio.findMany({ select: { id: true, regola_mensile: true } });
    try {
      await db.interscambio.updateMany({ data: { regola_mensile: 'piu_alta' } });
      expect(await uguali()).toContain('mensile');
    } finally {
      for (const a of prima) await db.interscambio.update({ where: { id: a.id }, data: { regola_mensile: a.regola_mensile } });
    }
    expect(await caricaDatiPratica(db, 999999999n)).toBeNull();
  });

  it('proprietà su tutto il seed: nel riquadro base × % = importo e margine = differenza (D-265)', async () => {
    // D-265 §19: con una sola base (Decobrands, subagente e riga «Base provvigione») la percentuale
    // mostrata — nominale in modalità documento, effettiva in riga — moltiplicata per la base dà l'importo.
    const S = await caricaDati(db);
    let viste = 0;
    for (const p of S.pratiche) {
      const d = dettaglioPratica(S, p.id)!;
      const b = d.provvigione;
      if (!b || !b.imponibile) continue;
      viste++;
      expect(b.margine).toBeCloseTo(b.a_decobrands - b.a_subagente, 2);
      expect(b.imponibile * b.agente / 100).toBeCloseTo(b.a_decobrands, 2);
      expect(b.imponibile * b.sub / 100).toBeCloseTo(b.a_subagente, 2);
      expect(b.margine_pct).toBeCloseTo(b.agente - b.sub, 2);
    }
    expect(viste).toBeGreaterThan(0);
  });

  it('404 se non esiste; la lettura consulta, chi non ha l\'area Provvigioni: 403', async () => {
    const elenco = (await resp.get('/pratiche?perPagina=1').expect(200)).body as Elenco;
    await resp.get('/pratiche/999999999').expect(404);
    await lett.get(`/pratiche/${elenco.righe[0].id}`).expect(200);
    await senzaPermesso.get(`/pratiche/${elenco.righe[0].id}`).expect(403);
  });
});

describe('GET /api/pratiche/cerca (D-60: il campo di ricerca dello Sposta)', () => {
  it('solo le pratiche del fornitore, con numero, cliente, data e stato', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const b = (await resp.get(`/pratiche/cerca?mandante_id=${f}`).expect(200)).body as { id: string; numero: string; cliente: string; data: string; stato: string }[];
    const attese = M.S.pratiche.filter((p: any) => String(p.fornitore_id) === String(f));
    expect(b.map((x) => x.numero).sort()).toEqual(attese.map((p: any) => p.numero).sort());
    expect(b.every((x) => x.cliente !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(x.data) && ['attesa', 'confermata', 'fatturata'].includes(x.stato))).toBe(true);
  });

  // §16.4 §19: colonna Importo = importoPratica (l'ultima fase: fatture − note, conferme, ordini)
  it('importo = importoPratica: fatture − note di credito, conferme o ordini', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const b = (await resp.get(`/pratiche/cerca?mandante_id=${f}`).expect(200)).body as { numero: string; importo: number }[];
    const attese = new Map<string, number>(M.S.pratiche.filter((p: any) => String(p.fornitore_id) === String(f)).map((p: any) => [p.numero, Number(M.importoPratica(p))] as [string, number]));
    expect(b.every((x) => attese.has(x.numero))).toBe(true);
    for (const x of b) expect(x.importo).toBeCloseTo(attese.get(x.numero)!, 2);
    // la pratica con nota di credito: fatture − note, non la sola fattura
    const nota = M.S.pratiche.find((p: any) => String(p.fornitore_id) === String(f) && p.documenti.some((d: any) => d.tipo === 'nota_credito'));
    expect(nota).toBeTruthy();
    expect(b.find((x) => x.numero === nota.numero)!.importo).toBeCloseTo(Number(M.importoPratica(nota)), 2);
  });

  it('due ordini senza conferma: importo = somma degli ordini', async () => {
    const base = await db.ordini_fornitore_testata.findFirstOrThrow();
    const t = await db.ordini_fornitore_testata.create({ data: {
      mandante_id: base.mandante_id,
      cliente_id: base.cliente_id,
      mandante_ragione_sociale: base.mandante_ragione_sociale, cliente_ragione_sociale: base.cliente_ragione_sociale,
      numero_ordine: 'OF/2026/998', data_ordine: new Date('2026-09-01'),
    } });
    await db.ordini_fornitore_documenti.createMany({ data: [
      { testata_id: t.id, tipo: 'ordine', numero: 'AB 998a', data: new Date('2026-09-01'), importo: 100 },
      { testata_id: t.id, tipo: 'ordine', numero: 'AB 998b', data: new Date('2026-09-02'), importo: 50 },
    ] });
    await db.$transaction(async (tx) => { await aggiornaPratica(tx, t.id); });
    const b = (await resp.get(`/pratiche/cerca?mandante_id=${base.mandante_id}`).expect(200)).body as { id: string; importo: number }[];
    expect(b.find((x) => x.id === String(t.id))!.importo).toBeCloseTo(150, 2);
    await db.ordini_fornitore_testata.delete({ where: { id: t.id } }); // pulizia: non deve pesare sulle prove dopo
  });

  it('senza mandante_id: elenco vuoto, non un errore; senza l\'area Provvigioni: 403', async () => {
    expect((await resp.get('/pratiche/cerca').expect(200)).body).toEqual([]);
    await senzaPermesso.get('/pratiche/cerca?mandante_id=1').expect(403);
  });

  // D-177 §19: il filtro per stato è del server; un caso per ogni stato
  it.each(['attesa', 'confermata', 'fatturata'] as const)('filtro per stato %s: solo le pratiche in quello stato', async (stato) => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const b = (await resp.get(`/pratiche/cerca?mandante_id=${f}&stato=${stato}`).expect(200)).body as { id: string; stato: string }[];
    const nomeDb = { fatturata: 'fatturato', confermata: 'confermato', attesa: 'inviato', scaduta: 'inviato' } as const;
    const attese = M.S.pratiche.filter((p: any) => String(p.fornitore_id) === String(f) && nomeDb[M.statoPratica(p).chiave as keyof typeof nomeDb] === nomeDb[stato]);
    expect(b.map((x) => x.stato)).toEqual(Array(b.length).fill(stato));
    expect(b).toHaveLength(attese.length);
  });

  it('stato non ammesso: 400 (lista chiusa, V12)', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    await resp.get(`/pratiche/cerca?mandante_id=${f}&stato=qualsiasi`).expect(400);
  });

  // Ugo 18/11/2026: «Non pagata» = fatturata senza un documento di pagamento (sostituisce `senza_pagamento`)
  it('stato=non_pagata: le fatturate senza un pagamento, non tutte le fatturate', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    const fatturate = (await resp.get(`/pratiche/cerca?mandante_id=${f}&stato=fatturata`).expect(200)).body as { id: string }[];
    expect(fatturate.length).toBeGreaterThan(0); // il seed ha pratiche fatturate
    const pag = await db.ordini_fornitore_documenti.create({ data: {
      testata_id: BigInt(fatturate[0].id), tipo: 'pagamento', numero: 'PAG-PROVA', data: new Date('2026-09-04'),
    } });
    try {
      const senza = (await resp.get(`/pratiche/cerca?mandante_id=${f}&stato=non_pagata`).expect(200)).body as { id: string; stato: string }[];
      expect(senza.map((x) => x.id)).toEqual(fatturate.slice(1).map((x) => x.id));
      expect(senza.every((x) => x.stato === 'fatturata')).toBe(true);
      // «Fatturata» invece la comprende: il pagamento non cambia lo stato della pratica
      expect(((await resp.get(`/pratiche/cerca?mandante_id=${f}&stato=fatturata`).expect(200)).body as { id: string }[]).map((x) => x.id)).toEqual(fatturate.map((x) => x.id));
    } finally {
      await db.ordini_fornitore_documenti.delete({ where: { id: pag.id } }); // pulizia: il seed non ha pagamenti
    }
  });

  it('il parametro nascosto senza_pagamento non esiste più: 400 (V12)', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    await resp.get(`/pratiche/cerca?mandante_id=${f}&senza_pagamento=1`).expect(400);
  });

  it('con cliente_id filtra per cliente e fornitore: esclude le pratiche di altri clienti (15/11/2026)', async () => {
    const pratiche = await db.ordini_fornitore_testata.findMany({ select: { id: true, mandante_id: true, cliente_id: true } });
    const clientiPer = new Map<string, Set<string>>();
    for (const p of pratiche) {
      const k = String(p.mandante_id);
      if (!clientiPer.has(k)) clientiPer.set(k, new Set());
      clientiPer.get(k)!.add(String(p.cliente_id));
    }
    const coppia = [...clientiPer.entries()].find(([, c]) => c.size > 1);
    expect(coppia).toBeTruthy(); // il seed ha un fornitore con più clienti
    const [f, clienti] = coppia!;
    const cliente = [...clienti][0];
    const attese = pratiche.filter((p) => String(p.mandante_id) === f && String(p.cliente_id) === cliente).map((p) => String(p.id));
    const b = (await resp.get(`/pratiche/cerca?mandante_id=${f}&cliente_id=${cliente}`).expect(200)).body as { id: string }[];
    expect(attese.length).toBeGreaterThan(0);
    expect(b.map((x) => x.id).sort()).toEqual(attese.sort());
    // senza il vincolo sul cliente il risultato è più ampio
    const tutte = (await resp.get(`/pratiche/cerca?mandante_id=${f}`).expect(200)).body as { id: string }[];
    expect(tutte.length).toBeGreaterThan(b.length);
  });

  it('cliente_id non valido: 400 (15/11/2026)', async () => {
    const f = (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: 'Gries'  } } } } })).id;
    await resp.get(`/pratiche/cerca?mandante_id=${f}&cliente_id=abc`).expect(400);
  });
});

describe('GET /api/pratiche/:id/documenti/:did/confronto (A5-02, D-78, V12)', () => {
  it('le righe con lo stesso codice si sommano: nessuna variazione e delta zero (D-60)', async () => {
    // ordine con l'articolo X su due righe (10 + 5 pezzi), fattura con X su una riga (15 pezzi)
    const base = await db.ordini_fornitore_testata.findFirstOrThrow();
    const t = await db.ordini_fornitore_testata.create({ data: {
      mandante_id: base.mandante_id,
      cliente_id: base.cliente_id,
      mandante_ragione_sociale: base.mandante_ragione_sociale, cliente_ragione_sociale: base.cliente_ragione_sociale,
      numero_ordine: 'OF/2026/999', data_ordine: new Date('2026-09-01'),
    } });
    const ordine = await db.ordini_fornitore_documenti.create({ data: { testata_id: t.id, tipo: 'ordine', numero: 'AB 999', data: new Date('2026-09-01'), importo: 75 } });
    const fattura = await db.ordini_fornitore_documenti.create({ data: { testata_id: t.id, tipo: 'fattura', numero: 'RE-999', data: new Date('2026-09-03'), importo: 75 } });
    await db.ordini_fornitore_righe.createMany({ data: [
      { testata_id: t.id, documento_id: ordine.id, fase: 'ordine', numero_riga: 1, codice: 'X', descrizione: 'X', quantita: 10, prezzo_unitario: 5, importo: 50 },
      { testata_id: t.id, documento_id: ordine.id, fase: 'ordine', numero_riga: 2, codice: 'X', descrizione: 'X', quantita: 5, prezzo_unitario: 5, importo: 25 },
      { testata_id: t.id, documento_id: fattura.id, fase: 'fattura', numero_riga: 1, codice: 'X', descrizione: 'X', quantita: 15, prezzo_unitario: 5, importo: 75 },
    ] });
    const r = (await resp.get(`/pratiche/${t.id}/documenti/${fattura.id}/confronto?rif=${ordine.id}`).expect(200)).body;
    expect(r.righe).toHaveLength(1);
    expect(r.righe[0]).toMatchObject({ codice: 'X', varia: false, delta: 0 });
    expect(r.righe[0].a).toEqual({ quantita: 15, prezzo: 5, importo: 75 }); // ordine: X sulle due righe, sommate
    expect(r.righe[0].b).toEqual({ quantita: 15, prezzo: 5, importo: 75 }); // fattura
    expect(r.differenza).toBe(0);
  });
});
