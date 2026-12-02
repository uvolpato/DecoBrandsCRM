// Cache dei dati del motore (D-253 §19): ricalcola solo quando una scrittura cambia i dati (revisione)
// o dopo la scadenza di sicurezza. Stesso risultato di caricaDati; una scrittura vera invalida e la
// richiesta successiva vede il dato nuovo; due richieste insieme = una sola lettura; chiave per linea.
import 'dotenv/config';
import { PrismaService } from '../src/prisma.service';
import { seed } from '../prisma/seed';
import { datiInCache, svuotaCache } from '../src/cache-dati';
import * as dati from '../src/motore/dati';
import { logEvent } from '../src/registro';
import { svuota } from './svuota';

/* eslint-disable @typescript-eslint/no-explicit-any */
const OGGI = '2026-09-04'; // "oggi" del prototipo
let db: PrismaService;

beforeAll(async () => {
  db = new PrismaService();
  await svuota(db);
  await seed(db);
}, 120_000);

afterAll(async () => {
  await svuota(db);
  await db.$disconnect();
});

describe('cache-dati (D-253 §19)', () => {
  it('restituisce gli stessi dati di caricaDati', async () => {
    const S = await dati.caricaDati(db, OGGI);
    const C = await datiInCache(db, OGGI);
    expect(C.pratiche.length).toBe(S.pratiche.length);
    expect(C.bollettini.length).toBe(S.bollettini.length);
    expect([...C.fornitori.keys()].sort()).toEqual([...S.fornitori.keys()].sort());
  });

  it('senza scritture riusa lo stesso oggetto (cache)', async () => {
    svuotaCache();
    const a = await datiInCache(db, OGGI);
    const b = await datiInCache(db, OGGI);
    expect(b).toBe(a); // stessa istanza = niente ricarica
  });

  it('una scrittura che passa dal registro invalida e si vede il dato nuovo', async () => {
    const S1 = await datiInCache(db, OGGI);
    const m = await db.mandanti.findFirstOrThrow({ select: { id: true, giorni_attesa_conferma: true } });
    const prima = m.giorni_attesa_conferma;
    expect(S1.fornitori.get(String(m.id))!.giorni_conferma).toBe(prima);
    await db.$transaction(async (tx) => {
      await tx.mandanti.update({ where: { id: m.id }, data: { giorni_attesa_conferma: prima + 1 } });
      await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'mandante', entita_id: m.id, esito: 'successo',
        dettaglio: { etichetta: 'prova cache', prima: { giorni: prima }, dopo: { giorni: prima + 1 } },
      });
    });
    const S2 = await datiInCache(db, OGGI);
    expect(S2).not.toBe(S1);
    expect(S2.fornitori.get(String(m.id))!.giorni_conferma).toBe(prima + 1);
  });

  it('una scrittura su soggetti senza evento (come Integra) invalida lo stesso', async () => {
    const S1 = await datiInCache(db, OGGI);
    const s = await db.soggetti.findFirstOrThrow({ select: { id: true } });
    await db.soggetti.update({ where: { id: s.id }, data: { ragione_sociale: 'Nome cambiato dalla prova cache' } }); // nessun evento
    const S2 = await datiInCache(db, OGGI);
    expect(S2).not.toBe(S1); // max(modificato_il) cambia → revisione nuova
  });

  it('due richieste insieme con la stessa chiave = una sola lettura', async () => {
    svuotaCache();
    const [a, b] = await Promise.all([datiInCache(db, OGGI), datiInCache(db, OGGI)]);
    expect(b).toBe(a); // stessa istanza = una sola caricaDati condivisa
  });

  it('una scrittura fra due caricamenti in volo non riusa la Promise vecchia (gara)', async () => {
    svuotaCache();
    const orig = dati.caricaDati;
    let sbloccaA!: () => void;
    const cancelloA = new Promise<void>((r) => { sbloccaA = r; });
    let entrataA!: () => void;
    const AInVolo = new Promise<void>((r) => { entrataA = r; });
    let chiamate = 0;
    const spia = jest.spyOn(dati, 'caricaDati').mockImplementation(async (db: any, o?: string, l?: any) => {
      chiamate++;
      if (chiamate === 1) {
        const datiPrima = await orig(db, o, l); // legge la revisione di partenza (pre-scrittura)
        entrataA();
        await cancelloA; // caricamento lento: A resta in volo
        return datiPrima;
      }
      return orig(db, o, l); // letture successive: subito, dati nuovi
    });

    try {
      // A parte con la revisione attuale e resta in volo
      const p1 = datiInCache(db, OGGI);
      await AInVolo;
      // una scrittura vera porta la revisione avanti (dato e registro)
      const m = await db.mandanti.findFirstOrThrow({ select: { id: true, giorni_attesa_conferma: true } });
      const prima = m.giorni_attesa_conferma;
      await db.$transaction(async (tx) => {
        await tx.mandanti.update({ where: { id: m.id }, data: { giorni_attesa_conferma: prima + 1 } });
        await logEvent(tx, {
          tipo: 'crud', azione: 'update', entita: 'mandante', entita_id: m.id, esito: 'successo',
          dettaglio: { etichetta: 'prova gara', prima: { giorni: prima }, dopo: { giorni: prima + 1 } },
        });
      });
      // B: revisione nuova → deve caricare i suoi dati senza aspettare A (col bug riuserebbe la Promise
      // vecchia di A, ancora in volo, e resterebbe appeso finché A non si sblocca)
      const p2 = datiInCache(db, OGGI);
      const b = await Promise.race([
        p2,
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('B ha riusato la Promise in corso di A (dato vecchio)')), 1000)),
      ]);
      expect(chiamate).toBe(2); // A e B hanno caricato ognuno i propri dati
      expect(b.fornitori.get(String(m.id))!.giorni_conferma).toBe(prima + 1);
      sbloccaA();
      const a = await p1;
      expect(a.fornitori.get(String(m.id))!.giorni_conferma).toBe(prima);
    } finally {
      sbloccaA?.();
      spia.mockRestore();
    }
  });

  it('chiave per linea: rappresentanza e distribuzione non si mischiano', async () => {
    svuotaCache();
    const r = await datiInCache(db, OGGI, 'rappresentanza');
    const d = await datiInCache(db, OGGI, 'distribuzione');
    expect(d).not.toBe(r);
  });

  it('scadenza di sicurezza: dopo 60 s si ricalcola anche senza scritture', async () => {
    svuotaCache();
    const a = await datiInCache(db, OGGI);
    const adesso = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    try {
      const b = await datiInCache(db, OGGI);
      expect(b).not.toBe(a);
    } finally {
      adesso.mockRestore();
    }
  });
});
