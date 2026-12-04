import 'dotenv/config';
import { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { riconciliazione } from '../src/bollettino';
import { configura } from '../src/main';
import { caricaDati, caricaDatiBollettino, giornoRoma, ultimaChiusura } from '../src/motore/dati';
import { cifra } from '../src/password';
import { PrismaService } from '../src/prisma.service';
import * as registro from '../src/registro';
import { seed } from '../prisma/seed';
import { prototipo } from './prototipo';
import { svuota } from './svuota';

// F3-A2: dettaglio del bollettino, riconciliazione "a cerniera", decisioni (D-49, D-56), abbinamento, chiusura (D-51).

/* eslint-disable @typescript-eslint/no-explicit-any */
let app: NestExpressApplication;
let db: PrismaService;
let M: any;
const DOMINIO = '@prova-bollettino.it';
const PW = 'password-di-prova';
const OGGI = giornoRoma(new Date()); // lo stesso "oggi" del server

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
    put: (p: string, b: object) => agente.put('/api' + p).set('x-csrf-token', csrf).send(b),
    del: (p: string, b: object = {}) => agente.delete('/api' + p).set('x-csrf-token', csrf).send(b),
  };
}
let op: Awaited<ReturnType<typeof entra>>;
let lett: Awaited<ReturnType<typeof entra>>;
let dati: Awaited<ReturnType<typeof entra>>; // responsabile dei dati, senza l'area provvigioni

const fornitore = async (nome: string) => (await db.mandanti.findFirstOrThrow({ where: { cliente: { soggetto: { ragione_sociale: { startsWith: nome  } } } } })).id;
const bollettino = async (nome: string, mese: number) => (await db.bollettini_testata.findFirstOrThrow({ where: { mandante_id: await fornitore(nome), mese, anno: 2026 } })).id;
const documento = async (numero: string) => (await db.ordini_fornitore_documenti.findFirstOrThrow({ where: { numero } })).id;
const eventi = (codice: string, entita_id: bigint) => db.registro.count({ where: { codice, entita_id } });
const riga = (b: any, numero: string) => b.righe.find((x: any) => x.numero === numero);

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  await svuota(db);
  await seed(db);
  await creaUtente('op-boll', 'operatore');
  await creaUtente('lett-boll', 'lettura');
  await creaUtente('dati-boll', 'responsabile', 'dati');
  [op, lett, dati] = await Promise.all([entra('op-boll'), entra('lett-boll'), entra('dati-boll')]);
  M = prototipo();
  M.S.oggi = OGGI;
}, 120_000);

afterAll(async () => {
  jest.restoreAllMocks();
  const utenti = (await db.utenti.findMany({ where: { email: { endsWith: DOMINIO } } })).map((u) => u.id);
  await svuota(db); // prima i bollettini: le righe decise puntano agli utenti di prova
  await db.$transaction([
    db.$executeRaw`SET LOCAL decobrands.pulizia_registro = 'si'`,
    db.registro.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.sessioni.deleteMany({ where: { utente_id: { in: utenti } } }),
    db.utenti.deleteMany({ where: { id: { in: utenti } } }),
  ]);
  await app.close();
});

/** Coerenza: caricamento parziale e completo danno la stessa risposta per ogni bollettino. */
async function coerenza() {
  const S = await caricaDati(db, OGGI);
  for (const b of S.bollettini) {
    const parziale = (await caricaDatiBollettino(db, BigInt(b.id), OGGI))!;
    expect(riconciliazione(parziale, b.id)).toEqual(riconciliazione(S, b.id));
  }
  return S.bollettini.length;
}

describe('GET /api/bollettini/:id', () => {
  it('ogni bollettino del seed come il prototipo: righe, categorie, totali, azione', async () => {
    const ids = (await db.bollettini_testata.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).map((b) => b.id);
    expect(ids).toHaveLength(M.S.bollettini.length);
    for (const [i, id] of ids.entries()) {
      const b = (await lett.get(`/bollettini/${id}`).expect(200)).body;
      const pb = M.S.bollettini[i], x = M.riconcilia(pb);
      const forma = (y: any) => [y.numero, y.categoria, y.loro?.importo ?? null, y.noi?.importo ?? null, y.differenza ?? y.loro?.importo ?? null, !!y.aperta, !!y.incasso, !!y.pagamento];
      expect([b.mese, b.anno, b.stato, b.totali.riconosciuto, b.totali.calcolato, b.totali.differenza, b.totali.aperte])
        .toEqual([pb.mese, pb.anno, pb.stato, x.riconosciuto, x.atteso, x.differenza, x.aperte]);
      expect(b.righe.map(forma)).toEqual(JSON.parse(JSON.stringify(x.righe.map(forma))));
      expect(b.badge).toBe(pb.stato !== 'da_verificare' ? pb.stato : x.aperte ? 'da_verificare' : 'pronto');
    }
    // àncore di §12: Gries luglio, F-2026-0912 al 17,5 % invece del 18 %; Ing's agosto, documento che non conosciamo
    const luglio = (await lett.get(`/bollettini/${await bollettino('Gries', 7)}`).expect(200)).body;
    expect(riga(luglio, 'F-2026-0912')).toMatchObject({ categoria: 'differenza', gruppo: 'da_decidere', differenza: -32.7, scelte: ['accettato', 'contestato'] });
    expect(luglio.azione.tipo).toBe('decidi');
    const gasper = (await lett.get(`/bollettini/${await bollettino('Gasper', 8)}`).expect(200)).body;
    expect(riga(gasper, 'F-2026-0822')).toMatchObject({ categoria: 'storno', gruppo: 'incassi', scelte: [] });
    expect(riga(gasper, 'F-2026-0933')).toMatchObject({ categoria: 'mancante', id: null, scelte: ['attendere', 'contestato'] });
    // D-126: la differenza riga per riga arriva dal server; su una riga sconosciuta vale l'importo del fornitore
    const ing = (await lett.get(`/bollettini/${await bollettino('Ing', 8)}`).expect(200)).body;
    const sconosciuta = ing.righe.find((x: any) => x.categoria === 'sconosciuta');
    expect(sconosciuta).toBeDefined();
    expect(sconosciuta.differenza).toBe(sconosciuta.loro.importo);
  });

  it('caricamento solo del bollettino = caricamento completo', async () => {
    expect(await coerenza()).toBe(7);
  });

  it('senza area provvigioni: 403; bollettino che non c\'è: 404', async () => {
    await dati.get(`/bollettini/${await bollettino('Gries', 7)}`).expect(403);
    await lett.get('/bollettini/999999').expect(404);
  });
});

describe('decisioni sulle righe (D-49)', () => {
  let id: bigint, rid: string;
  beforeAll(async () => {
    id = await bollettino('Gries', 7);
    rid = riga((await op.get(`/bollettini/${id}`)).body, 'F-2026-0912').id;
  });

  it('in sola lettura: 403', async () => {
    await lett.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'accettato' }).expect(403);
  });

  it('contestare senza motivo: 400; scelta non ammessa: 400; riga che quadra: 409', async () => {
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'contestato', motivo: '  ' }).expect(400);
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'attendere' }).expect(400);
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'boh' }).expect(400);
    const quadra = riga((await op.get(`/bollettini/${id}`)).body, 'F-2026-0891').id;
    await op.put(`/bollettini/${id}/righe/${quadra}/decisione`, { decisione: 'accettato' }).expect(409);
  });

  it('accettare: la riga passa fra le decise con chi e quando; evento; annullare la riapre', async () => {
    const b = (await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'accettato', motivo: 'Promozione estiva' }).expect(200)).body;
    expect(riga(b, 'F-2026-0912')).toMatchObject({ gruppo: 'decise', aperta: false, decisione: { esito: 'accettato', motivo: 'Promozione estiva', da_nome: 'Prova op-boll' } });
    expect([b.totali.aperte, b.badge, b.azione.tipo]).toEqual([0, 'pronto', 'verifica']);
    expect(await eventi('crud.update', BigInt(rid))).toBe(1);
    const annullata = (await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: null }).expect(200)).body;
    expect(riga(annullata, 'F-2026-0912')).toMatchObject({ gruppo: 'da_decidere', decisione: null });
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'accettato' }).expect(200);
  });

  it('rollback: se il registro fallisce la decisione non resta', async () => {
    const vero = registro.logEvent;
    const spia = jest.spyOn(registro, 'logEvent').mockImplementation(async (d, e, c) => {
      if (e.entita === 'riga_bollettino') throw new Error('registro rotto');
      return vero(d, e, c);
    });
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'contestato', motivo: 'no' }).expect(500);
    spia.mockRestore();
    expect((await db.bollettini_righe.findUniqueOrThrow({ where: { id: BigInt(rid) } })).decisione).toBe('accettato');
  });
});

describe('documento mancante, abbinamento e chiusura (Gasper agosto, fatturato)', () => {
  let id: bigint, gasper: bigint;
  const url = () => `/bollettini/${id}`;
  beforeAll(async () => {
    id = await bollettino('Gasper', 8);
    gasper = await fornitore('Gasper');
  });

  const attese = () => db.bollettini_attese.findMany({ where: { testata_id: id }, orderBy: { id: 'asc' } });

  it('decisione su un documento assente: va in bollettini_attese (D-56), non fra le righe; annullarla la toglie', async () => {
    const did = await documento('F-2026-0933');
    const righePrima = await db.bollettini_righe.count({ where: { testata_id: id } });
    await op.put(`${url()}/documenti/${did}/decisione`, { decisione: 'accettato' }).expect(400);
    await op.put(`${url()}/documenti/${did}/decisione`, { decisione: 'contestato' }).expect(400); // senza motivo
    let b = (await op.put(`${url()}/documenti/${did}/decisione`, { decisione: 'attendere' }).expect(200)).body;
    expect(riga(b, 'F-2026-0933')).toMatchObject({ id: null, categoria: 'mancante', gruppo: 'decise', loro: null, decisione: { esito: 'attendere', il: OGGI, da_nome: 'Prova op-boll' } });
    expect(b.totali.aperte).toBe(0);
    expect((await attese()).map((a) => [a.documento_id, a.decisione])).toEqual([[did, 'attendere']]);
    expect(await db.bollettini_righe.count({ where: { testata_id: id } })).toBe(righePrima); // le righe del fornitore restano sue
    expect(b.totali.riconosciuto).toBe(M.riconcilia(M.S.bollettini[5]).riconosciuto);
    expect(await eventi('crud.update', id)).toBe(1);
    b = (await op.put(`${url()}/documenti/${did}/decisione`, { decisione: null }).expect(200)).body;
    expect(riga(b, 'F-2026-0933')).toMatchObject({ aperta: true, decisione: null });
    expect(await attese()).toHaveLength(0);
  });

  it('abbinamento a un documento dello stesso fornitore; già su un altro bollettino: 409; altro fornitore: 400', async () => {
    const b = (await op.get(url())).body;
    const rid = riga(b, 'F-2026-0921').id;
    const E = await documento('F-2026-0933');
    await lett.put(`${url()}/righe/${rid}/documento`, { documento_id: Number(E) }).expect(403);
    await op.put(`${url()}/righe/${rid}/documento`, { documento_id: Number(await documento('F-2026-0907')) }).expect(409); // nel bollettino di luglio
    await op.put(`${url()}/righe/${rid}/documento`, { documento_id: Number(await documento('F-2026-0912')) }).expect(400); // Gries
    expect(await eventi('crud.update', BigInt(rid))).toBe(0);
  });

  it('D→E: l’attesa di E si toglie, D torna mancante senza decisione; un’attesa orfana non conta (D-56)', async () => {
    const rid = riga((await op.get(url())).body, 'F-2026-0921').id;
    const D = await documento('F-2026-0921'), E = await documento('F-2026-0933');
    await op.put(`${url()}/documenti/${E}/decisione`, { decisione: 'attendere' }).expect(200);
    // un'attesa orfana su D (scritta a mano: D è sulla riga) non vale e non deve tornare quando D si libera
    await db.bollettini_attese.create({ data: { testata_id: id, documento_id: D, decisione: 'contestato', decisione_motivo: 'vecchia' } });
    const conOrfana = (await op.get(url())).body;
    expect([riga(conOrfana, 'F-2026-0921').categoria, riga(conOrfana, 'F-2026-0921').decisione, conOrfana.totali.aperte]).toEqual(['quadra', null, 0]);
    const dopo = (await op.put(`${url()}/righe/${rid}/documento`, { documento_id: Number(E) }).expect(200)).body;
    expect(dopo.righe.filter((x: any) => x.categoria === 'mancante').map((x: any) => [x.numero, x.aperta, x.decisione])).toEqual([['F-2026-0921', true, null]]);
    expect(await attese()).toHaveLength(0);
    expect(await eventi('crud.update', BigInt(rid))).toBe(1);
    // e indietro: D sulla sua riga, E di nuovo mancante e da decidere
    const giusto = (await op.put(`${url()}/righe/${rid}/documento`, { documento_id: Number(D) }).expect(200)).body;
    expect(riga(giusto, 'F-2026-0921')).toMatchObject({ categoria: 'quadra', documento_id: String(D) });
    expect(riga(giusto, 'F-2026-0933')).toMatchObject({ aperta: true, decisione: null });
  });

  it('chiusura con righe aperte: 409; verificato con righe contestate: 409; contestato senza: 409', async () => {
    await op.put(`${url()}/stato`, { stato: 'verificato' }).expect(409);
    await op.put(`${url()}/documenti/${await documento('F-2026-0933')}/decisione`, { decisione: 'attendere' }).expect(200);
    await op.put(`${url()}/stato`, { stato: 'contestato' }).expect(409);
    // attesa orfana su un documento che sta su una riga: la chiusura la toglie
    await db.bollettini_attese.create({ data: { testata_id: id, documento_id: await documento('F-2026-0921'), decisione: 'attendere' } });
    await lett.put(`${url()}/stato`, { stato: 'verificato' }).expect(403);
  });

  it('rollback: registro che fallisce = bollettino ancora da verificare, niente congelato', async () => {
    const vero = registro.logEvent;
    const spia = jest.spyOn(registro, 'logEvent').mockImplementation(async (d, e, c) => {
      if (e.tipo === 'calcolo') throw new Error('registro rotto');
      return vero(d, e, c);
    });
    await op.put(`${url()}/stato`, { stato: 'verificato' }).expect(500);
    spia.mockRestore();
    expect((await db.bollettini_testata.findUniqueOrThrow({ where: { id } })).stato).toBe('da_verificare');
    // la riga F-2026-0921 è già abbinata a mano (prova sopra); lo storno no
    expect(await db.bollettini_righe.count({ where: { testata_id: id, OR: [{ importo_calcolato: { not: null } }, { documento_id: { not: null }, tipo_riga: 'storno' }] } })).toBe(0);
  });

  it('verificato: congela e abbina le righe, eventi; il bollettino non chiude il periodo (D-263)', async () => {
    expect(await ultimaChiusura(db, gasper)).toBe('2026-06-30'); // la chiusura per data è solo la liquidazione
    const prima = (await op.get(url())).body;
    const b = (await op.put(`${url()}/stato`, { stato: 'verificato', note: 'ok' }).expect(200)).body;
    expect([b.stato, b.badge, b.modificabile, b.chiuso_da, b.note, b.azione.tipo]).toEqual(['verificato', 'verificato', false, 'Prova op-boll', 'ok', 'chiuso']);
    expect(b.chiuso_il).toBe(OGGI);
    expect(b.totali).toEqual(prima.totali); // i valori congelati sono quelli calcolati
    const righe = await db.bollettini_righe.findMany({ where: { testata_id: id }, orderBy: { id: 'asc' } });
    const f0921 = righe.find((r) => r.fattura_numero === 'F-2026-0921')!, storno = righe.find((r) => r.tipo_riga === 'storno')!;
    expect([f0921.documento_id, Number(f0921.importo_calcolato), Number(f0921.differenza)]).toEqual([await documento('F-2026-0921'), Number(riga(prima, 'F-2026-0921').noi.importo), 0]);
    expect([storno.documento_id, storno.importo_calcolato]).toEqual([await documento('F-2026-0822'), null]);
    expect([await eventi('calcolo.verify', id), await eventi('stato.change_state', id)]).toEqual([1, 1]);
    // F3-A3: la verifica cambia lo stato d'incasso dello storno e lascia l'evento sul documento
    const evStorno = await db.registro.findFirst({ where: { codice: 'stato.change_state', entita: 'documento', entita_id: await documento('F-2026-0822') } });
    expect(evStorno?.dettaglio).toMatchObject({ tipo_riga: 'storno', bollettino_id: String(id), dopo: { stato_incasso: 'insoluta' } });
    expect((await attese()).map((x) => x.documento_id)).toEqual([await documento('F-2026-0933')]);
    // D-263: il bollettino verificato non estende la chiusura del mandante (resta la liquidazione del seed)
    expect(await ultimaChiusura(db, gasper)).toBe('2026-06-30');
  });

  it('bollettino chiuso: decisioni, abbinamenti e nuova chiusura 409; la riconciliazione resta uguale', async () => {
    const b = (await op.get(url())).body;
    await op.put(`${url()}/documenti/${await documento('F-2026-0933')}/decisione`, { decisione: 'contestato', motivo: 'x' }).expect(409);
    await op.put(`${url()}/righe/${riga(b, 'F-2026-0921').id}/documento`, { documento_id: Number(await documento('F-2026-0921')) }).expect(409);
    await op.put(`${url()}/stato`, { stato: 'verificato' }).expect(409);
    expect(b.righe.every((x: any) => x.scelte.length === 0)).toBe(true);
  });
});

describe('contestazione pronta (F3-A2b)', () => {
  let id: bigint;
  beforeAll(async () => {
    id = await bollettino('Gries', 7);
  });

  it('il testo ha fornitore e mese, i due lati, la differenza e il motivo; le righe accettate non ci sono', async () => {
    const rid = riga((await op.get(`/bollettini/${id}`)).body, 'F-2026-0912').id;
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'contestato', motivo: 'Sconto diverso da quello concordato' }).expect(200);
    const r = (await lett.get(`/bollettini/${id}/contestazione`).expect(200)).body;
    expect(r.oggetto).toContain('Gries');
    expect(r.oggetto).toContain('luglio 2026');
    for (const pezzo of ['F-2026-0912', 'Vivaio Verde Azzurro s.r.l.', '28/07/2026', '1.144,50 €', '17,5 %',
      '1.177,20 €', '18 %', '-32,70 €', 'Sconto diverso da quello concordato', 'Totale della differenza contestata: -32,70 €']) {
      expect(r.testo).toContain(pezzo);
    }
    expect(r.testo).not.toContain('F-2026-0891'); // quadra, non contestata
    expect(r.testo).toContain('Gentili colleghi di Gries');
    expect(r.testo).toContain('Decobrands SRL');
  });

  it('nessuna riga contestata: 409', async () => {
    await lett.get(`/bollettini/${await bollettino('Gries', 8)}/contestazione`).expect(409);
  });

  it('senza area Provvigioni: 403', async () => {
    await dati.get(`/bollettini/${id}/contestazione`).expect(403);
  });
});

describe('contestazione (Ing\'s agosto)', () => {
  it('riga sconosciuta contestata → bollettino contestato, chiuso', async () => {
    const id = await bollettino("Ing", 8);
    const rid = riga((await op.get(`/bollettini/${id}`)).body, 'F-2026-0930').id;
    await op.put(`/bollettini/${id}/righe/${rid}/decisione`, { decisione: 'contestato', motivo: 'Non ci risulta' }).expect(200);
    await op.put(`/bollettini/${id}/stato`, { stato: 'verificato' }).expect(409);
    const b = (await op.put(`/bollettini/${id}/stato`, { stato: 'contestato' }).expect(200)).body;
    expect([b.stato, b.azione.tipo]).toEqual(['contestato', 'chiuso']);
    // D-119 §19: il contestato non aspetta un bollettino rettificato, ma le correzioni nel bollettino del mese dopo
    expect(b.azione.testo).toBe('Bollettino contestato: le correzioni del fornitore arrivano nel bollettino di settembre 2026.');
    expect(await ultimaChiusura(db, await fornitore('Ing'))).toBe('2026-06-30'); // D-263: il contestato non chiude il periodo
  });

  it('dopo le scritture il caricamento parziale resta uguale al completo', async () => {
    expect(await coerenza()).toBe(7);
  });
});

describe('importa righe dal PDF (F7-A7) e bollettino senza righe (D-258)', () => {
  let gries: bigint;
  beforeAll(async () => { gries = await fornitore('Gries'); });

  const arrivoCon = async (id: bigint, righe: any[]) =>
    db.documenti_in_arrivo.create({ data: {
      origine: 'caricamento', file_nome: 'bollettino.pdf', file_hash: String(id).padStart(64, '0'), file_percorso: 'in_arrivo/2026/20260901/bollettino.pdf',
      stato: 'da_controllare', tipo: 'bollettino', mandante_id: gries, abbinato_bollettino_id: id,
      lettura_grezza: { extract_result: { righe } },
    } });

  it('importa le righe: formato italiano, riga senza documento visibile, totali dalla somma delle righe', async () => {
    const id = (await db.bollettini_testata.create({ data: { mandante_id: gries, mese: 9, anno: 2026 } })).id;
    await arrivoCon(id, [
      { numero_fattura: 'F-2026-0862', data_fattura: '2026-06-12', importo: '1.234,56', provvigione: '123,46' },
      { numero_fattura: 'F-9999', data_fattura: '2026-09-10', importo: 1000, provvigione: 180 },
    ]);
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    expect(b.righe_fornitore).toBe(2);
    // D-258 §19: importi in formato italiano (1.234,56 → 1234.56; 123,46 → 123.46)
    const italiana = b.righe.find((x: any) => x.numero === 'F-2026-0862');
    expect(italiana.loro).toMatchObject({ imponibile: 1234.56, importo: 123.46 });
    // riga senza documento: resta visibile come sconosciuta, con l'importo del fornitore (non si perde)
    const sconosciuta = b.righe.find((x: any) => x.numero === 'F-9999');
    expect(sconosciuta).toMatchObject({ categoria: 'sconosciuta', loro: { importo: 180 } });
    // il totale del fornitore è la somma delle sue righe
    expect(b.totali.riconosciuto).toBe(303.46);
    expect(b.badge).toBe('da_verificare');
  });

  it('importare di nuovo: 409 (le righe ci sono già)', async () => {
    const id = (await db.bollettini_testata.create({ data: { mandante_id: gries, mese: 12, anno: 2026 } })).id;
    await arrivoCon(id, [{ numero_fattura: 'F-9999', data_fattura: '2026-09-10', importo: 1000, provvigione: 180 }]);
    await op.post(`/bollettini/${id}/righe/importa`).expect(200);
    await op.post(`/bollettini/${id}/righe/importa`).expect(409);
  });

  it('D-259: numero con più fatture di clienti diversi → riga sconosciuta, mai un cliente a caso', async () => {
    const f = await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Fornitore Ambigui' } } } }, attivo: true } });
    const cA = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Cliente Alfa' } } } });
    const cB = await db.clienti.create({ data: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Cliente Beta' } } } });
    const pratica = (cliente: bigint, ordine: string) => db.ordini_fornitore_testata.create({ data: {
      mandante_id: f.id, cliente_id: cliente, numero_ordine: ordine, data_ordine: new Date('2026-01-01'),
      mandante_ragione_sociale: 'Fornitore Ambigui', cliente_ragione_sociale: 'Cliente',
    } });
    // due fatture con lo stesso numero normalizzato (12-345 e 123/45 → 12345) ma clienti diversi
    await db.ordini_fornitore_documenti.create({ data: { testata_id: (await pratica(cA.id, 'OF/2026/9101')).id, tipo: 'fattura', numero: '12-345', data: new Date('2026-04-15'), importo: 500 } });
    await db.ordini_fornitore_documenti.create({ data: { testata_id: (await pratica(cB.id, 'OF/2026/9102')).id, tipo: 'fattura', numero: '123/45', data: new Date('2026-04-15'), importo: 500 } });
    const id = (await db.bollettini_testata.create({ data: { mandante_id: f.id, mese: 5, anno: 2026 } })).id;
    await db.documenti_in_arrivo.create({ data: {
      origine: 'caricamento', file_nome: 'bollettino-ambiguo.pdf', file_hash: String(id).padStart(64, '0'), file_percorso: 'in_arrivo/2026/20260501/bollettino-ambiguo.pdf',
      stato: 'da_controllare', tipo: 'bollettino', mandante_id: f.id, abbinato_bollettino_id: id,
      lettura_grezza: { extract_result: { righe: [{ numero_fattura: '12345', importo: 500, provvigione: 100 }] } },
    } });
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    const riga = b.righe.find((x: any) => x.numero === '12345');
    expect(riga.documento_id).toBeNull();
    expect(riga.categoria).toBe('sconosciuta');
  });
});

describe('provvigione solo in testata (D-264)', () => {
  let packara: bigint;
  beforeAll(async () => {
    packara = (await db.mandanti.create({ data: { cliente: { create: { soggetto: { create: { natura: 'azienda', ragione_sociale: 'Packara SRL' } } } }, attivo: true } })).id;
  });

  const arrivo = (id: bigint, risultato: Prisma.InputJsonValue) => db.documenti_in_arrivo.create({ data: {
    origine: 'caricamento', file_nome: 'bollettino-packara.pdf', file_hash: String(id).padStart(64, '0'),
    file_percorso: 'in_arrivo/2026/20261001/bollettino-packara.pdf', stato: 'da_controllare', tipo: 'bollettino',
    mandante_id: packara, abbinato_bollettino_id: id,
    lettura_grezza: { extract_result: risultato },
  } });

  const righePackara = () => [
    { numero_fattura: 'PA-750', importo: 750.51 },
    { numero_fattura: 'PA-378', importo: 378.43 },
    { numero_fattura: 'PA-858', importo: 858.86 },
    { numero_fattura: 'PA-696', importo: 696.65 },
    { numero_fattura: 'PA-103', importo: 103.77 },
    { numero_fattura: 'PA-667', importo: 667.75 },
  ];

  it('6 righe senza provvigione + 16 % e rettifica −39 → 6 righe + 1 rettifica, somma 546,72', async () => {
    const id = (await db.bollettini_testata.create({ data: { mandante_id: packara, mese: 10, anno: 2026 } })).id;
    await arrivo(id, { righe: righePackara(), percentuale_provvigione: 16, rettifiche: [{ descrizione: 'Colourcards, Costs, Porto', importo: -39, pct: 0 }], totale_provvigione: 546.72 });
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    expect(b.righe_fornitore).toBe(7);
    expect(b.totali.riconosciuto).toBe(546.72);
    // la riga più grande (858,86) assorbe il centesimo di arrotondamento: 137,42 → 137,43
    expect(riga(b, 'PA-858').loro.importo).toBe(137.43);
    // la rettifica è una riga a sé, negativa
    const rettifica = b.righe.find((x: any) => x.numero === 'Colourcards, Costs, Porto');
    expect(rettifica).toBeDefined();
    expect(rettifica.loro.importo).toBe(-6.24);
  });

  it('«,xx5»: imponibile × percentuale che dà x,xx5 arrotonda al centesimo giusto (mezzo verso l’alto)', async () => {
    // 26,75 × 10 % = 2,675 → 2,68 (i float darebbero 2,67)
    const id = (await db.bollettini_testata.create({ data: { mandante_id: packara, mese: 9, anno: 2026 } })).id;
    await arrivo(id, { righe: [{ numero_fattura: 'PA-XX5', importo: 26.75 }], percentuale_provvigione: 10 });
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    expect(riga(b, 'PA-XX5').loro.importo).toBe(2.68);
  });

  it('per riga (formato attuale) invariato: la provvigione scritta resta quella', async () => {
    const id = (await db.bollettini_testata.create({ data: { mandante_id: packara, mese: 11, anno: 2026 } })).id;
    await arrivo(id, { righe: [{ numero_fattura: 'PA-1', importo: 1000, provvigione: 180 }] });
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    expect(b.righe_fornitore).toBe(1);
    expect(riga(b, 'PA-1').loro.importo).toBe(180);
  });

  it('provvigione per riga senza citazione (inventata) non si usa: vale la testata', async () => {
    const id = (await db.bollettini_testata.create({ data: { mandante_id: packara, mese: 12, anno: 2026 } })).id;
    const d = await arrivo(id, { righe: [{ numero_fattura: 'PA-1', importo: 750.51, provvigione: 500 }], percentuale_provvigione: 16 });
    // la provvigione 500 non è scritta davvero (nessuna citazione): il server non la usa
    await db.documenti_campi.create({ data: { documento_id: d.id, campo: 'righe[0].provvigione', valore_letto: '500', affidabilita: 0.95, posizione: Prisma.JsonNull } });
    const b = (await op.post(`/bollettini/${id}/righe/importa`).expect(200)).body;
    expect(riga(b, 'PA-1').loro.importo).toBe(120.08); // 750,51 × 16 %
  });
});

describe('due chiusure insieme (V13, D-36)', () => {
  it('una 200 e una 409: il bollettino si chiude una volta, con un solo evento', async () => {
    const gries = await fornitore('Gries');
    // D-258 §19: un bollettino senza righe non si verifica; qui una riga sconosciuta già accettata lo rende chiudibile
    const id = (await db.bollettini_testata.create({ data: { mandante_id: gries, mese: 10, anno: 2026 } })).id;
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'X-2026-01', importo_riconosciuto: 10, decisione: 'accettato', deciso_il: new Date() } });
    const esiti = await Promise.allSettled([
      op.put(`/bollettini/${id}/stato`, { stato: 'verificato' }),
      op.put(`/bollettini/${id}/stato`, { stato: 'verificato' }),
    ]);
    const stati = esiti.map((e) => (e.status === 'fulfilled' ? e.value.status : 0)).sort();
    expect(stati).toEqual([200, 409]);
    expect((await db.bollettini_testata.findUniqueOrThrow({ where: { id } })).stato).toBe('verificato');
    expect(await eventi('stato.change_state', id)).toBe(1);
  });

  it('un bollettino senza righe non si verifica (D-258): 409 e stato chiaro «righe non lette»', async () => {
    const gries = await fornitore('Gries');
    const id = (await db.bollettini_testata.create({ data: { mandante_id: gries, mese: 11, anno: 2026 } })).id;
    const b = (await op.get(`/bollettini/${id}`).expect(200)).body;
    expect([b.badge, b.azione.tipo, b.totali.riconosciuto, b.totali.calcolato, b.totali.differenza]).toEqual(['da_verificare', 'importa', 0, 0, 0]);
    await op.put(`/bollettini/${id}/stato`, { stato: 'verificato' }).expect(409);
    expect((await db.bollettini_testata.findUniqueOrThrow({ where: { id } })).stato).toBe('da_verificare');
  });
});

describe('cancellazione del bollettino (D-261)', () => {
  let ammi: Awaited<ReturnType<typeof entra>>;
  let gasper: bigint;
  beforeAll(async () => {
    await db.utenti.create({ data: {
      username: 'ammi-boll', email: 'ammi-boll' + DOMINIO, nome: 'Amministratore', ruolo: 'amministratore',
      aree: { create: [{ area: 'provvigioni', livello: 'responsabile' }] },
      password_hash: await cifra(PW), deve_cambiare_password: false,
    } });
    ammi = await entra('ammi-boll');
    gasper = await fornitore('Gasper');
  });

  const crea = (mese: number) => db.bollettini_testata.create({ data: { mandante_id: gasper, mese, anno: 2026 } });
  const arrivo = (id: bigint, righe: any[] = []) => db.documenti_in_arrivo.create({ data: {
    origine: 'caricamento', file_nome: 'bollettino-' + id + '.pdf', file_hash: 'c' + String(id).padStart(63, '0'),
    file_percorso: 'in_arrivo/2026/20261001/bollettino-' + id + '.pdf', stato: 'abbinato', tipo: 'bollettino',
    mandante_id: gasper, abbinato_bollettino_id: id,
    lettura_grezza: righe.length ? { extract_result: { righe } } : Prisma.JsonNull,
  } });

  it('permessi: operatore, lettore e responsabile dati 403; motivo mancante o vuoto 400; inesistente 404', async () => {
    const { id } = await crea(9);
    await op.del(`/bollettini/${id}`, { motivo: 'x' }).expect(403); // operatore, non amministratore
    await lett.del(`/bollettini/${id}`, { motivo: 'x' }).expect(403); // lettore, senza provvigioni.modifica
    await dati.del(`/bollettini/${id}`, { motivo: 'x' }).expect(403); // responsabile dei dati, senza area provvigioni
    await ammi.del(`/bollettini/${id}`).expect(400); // motivo mancante
    await ammi.del(`/bollettini/${id}`, { motivo: '   ' }).expect(400); // motivo vuoto
    await ammi.del('/bollettini/999999', { motivo: 'x' }).expect(404);
    expect(await db.bollettini_testata.findUnique({ where: { id } })).not.toBeNull();
  });

  it('da verificare: righe, attese e testata via; il PDF torna «da controllare»; evento di registro', async () => {
    const { id } = await crea(10);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'Z-2026-99', importo_riconosciuto: 50 } });
    await db.bollettini_attese.create({ data: { testata_id: id, documento_id: await documento('F-2026-0933'), decisione: 'attendere' } });
    const doc = await arrivo(id);
    await ammi.del(`/bollettini/${id}`, { motivo: 'letto male' }).expect(204);
    expect(await db.bollettini_testata.findUnique({ where: { id } })).toBeNull();
    expect(await db.bollettini_righe.count({ where: { testata_id: id } })).toBe(0);
    expect(await db.bollettini_attese.count({ where: { testata_id: id } })).toBe(0);
    // il PDF non si cancella: torna «da controllare», staccato dal bollettino
    const dopo = await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: doc.id } });
    expect([dopo.stato, dopo.abbinato_bollettino_id]).toEqual(['da_controllare', null]);
    const ev = await db.registro.findFirst({ where: { codice: 'crud.delete', entita: 'bollettino', entita_id: id } });
    expect(ev).not.toBeNull();
    expect(ev!.dettaglio).toMatchObject({ motivo: 'letto male', stato: 'da_verificare', numero_righe: 1, mese: 10, anno: 2026, linea: 'rappresentanza' });
    expect((ev!.dettaglio as { importo_riconosciuto: number }).importo_riconosciuto).toBe(50);
  });

  it('verificato e poi cancellato: la chiusura per data non cambia (D-263)', async () => {
    const { id } = await crea(11);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'Z-2026-11', importo_riconosciuto: 50, decisione: 'accettato', deciso_il: new Date() } });
    const prima = await ultimaChiusura(db, gasper);
    await ammi.put(`/bollettini/${id}/stato`, { stato: 'verificato' }).expect(200);
    expect(await ultimaChiusura(db, gasper)).toBe(prima); // il bollettino non conta nella chiusura per data
    await ammi.del(`/bollettini/${id}`, { motivo: 'chiuso per errore' }).expect(204);
    expect(await ultimaChiusura(db, gasper)).toBe(prima);
  });

  it('contestato: si cancella', async () => {
    const { id } = await crea(12);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'Z-2026-12', importo_riconosciuto: 50, decisione: 'contestato', decisione_motivo: 'non ci risulta', deciso_il: new Date() } });
    await ammi.put(`/bollettini/${id}/stato`, { stato: 'contestato' }).expect(200);
    await ammi.del(`/bollettini/${id}`, { motivo: 'bollettino sbagliato' }).expect(204);
    expect(await db.bollettini_testata.findUnique({ where: { id } })).toBeNull();
  });

  it('verificato con riga abbinata: i documenti congelati tornano liberi alla cancellazione (D-261)', async () => {
    const did = await documento('F-2026-0933'); // fattura di Gasper non in altri bollettini
    const { id } = await crea(3);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'F-2026-0933', importo_riconosciuto: 0, documento_id: did, decisione: 'accettato', deciso_il: new Date() } });
    await ammi.put(`/bollettini/${id}/stato`, { stato: 'verificato' }).expect(200);
    expect((await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: did } })).congelato_il).not.toBeNull();
    await ammi.del(`/bollettini/${id}`, { motivo: 'chiuso per errore' }).expect(204);
    expect((await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: did } })).congelato_il).toBeNull();
    const ev = await db.registro.findFirst({ where: { codice: 'crud.delete', entita: 'bollettino', entita_id: id } });
    expect(ev!.dettaglio).toMatchObject({ documenti_scongelati: 1 });
  });

  it('documento in una liquidazione chiusa: resta congelato (non si scongela)', async () => {
    const did = await documento('NC-2026-007');
    const { id } = await crea(4);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'NC-2026-007', importo_riconosciuto: 0, documento_id: did } });
    const liq = await db.liquidazioni.create({ data: { linea: 'rappresentanza', anno: 2025, trimestre: 3, totali: {} } });
    await db.ordini_fornitore_documenti.update({ where: { id: did }, data: { congelato_il: new Date(), liquidazione_id: liq.id } });
    await ammi.del(`/bollettini/${id}`, { motivo: 'x' }).expect(204);
    expect((await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: did } })).congelato_il).not.toBeNull();
    const ev = await db.registro.findFirst({ where: { codice: 'crud.delete', entita: 'bollettino', entita_id: id } });
    expect(ev!.dettaglio).toMatchObject({ documenti_scongelati: 0 });
  });

  it('dopo la cancellazione la riverifica ricalcola il documento (valori nuovi)', async () => {
    const did = await documento('F-2026-0933'); // già scongelata dal primo test
    const { id } = await crea(5);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'F-2026-0933', importo_riconosciuto: 0, documento_id: did, decisione: 'accettato', deciso_il: new Date() } });
    await ammi.put(`/bollettini/${id}/stato`, { stato: 'verificato' }).expect(200);
    expect((await db.ordini_fornitore_documenti.findUniqueOrThrow({ where: { id: did } })).calcolo).not.toBeNull();
  });

  it('riga già in una liquidazione chiusa: 409 e niente cambia', async () => {
    const liq = await db.liquidazioni.create({ data: { linea: 'rappresentanza', anno: 2025, trimestre: 4, totali: {} } });
    const { id } = await crea(1);
    await db.bollettini_righe.create({ data: { testata_id: id, fattura_numero: 'S-2026-01', tipo_riga: 'storno', importo_riconosciuto: 10, liquidazione_id: liq.id } });
    const r = await ammi.del(`/bollettini/${id}`, { motivo: 'x' }).expect(409);
    expect(r.body.message).toContain('liquidazione');
    expect(await db.bollettini_testata.findUnique({ where: { id } })).not.toBeNull();
    expect(await db.bollettini_righe.count({ where: { testata_id: id } })).toBe(1);
  });

  it('ricarica dello stesso PDF dopo la cancellazione: nuovo bollettino con le righe importate', async () => {
    const { id } = await crea(2);
    const doc = await arrivo(id, [{ numero_fattura: 'F-2026-0862', data_fattura: '2026-06-12', importo: '1.234,56', provvigione: '123,46' }]);
    await ammi.del(`/bollettini/${id}`, { motivo: 'da ricaricare' }).expect(204);
    // il PDF è tornato fra i documenti da controllare: si riabbina al bollettino del mese (che si ricrea)
    const nuovo = (await ammi.post('/bollettini', { mandante_id: Number(gasper), anno: 2026, mese: 2, arrivo_id: Number(doc.id) }).expect(201)).body;
    const b = (await ammi.get(`/bollettini/${nuovo.id}`).expect(200)).body;
    expect(b.righe_fornitore).toBe(1);
    expect((await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id: doc.id } })).stato).toBe('abbinato');
  });
});
