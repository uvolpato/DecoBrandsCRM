// Prova della casella dei documenti (F6-A1, §6.5 punti 1–2, §7.14, D-66): un giro con una casella
// finta (nessuna rete), anomalie e giri in servizi_esecuzioni; il servizio pianificato rispetta minuti.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';
import { configura } from '../src/main';
import { CasellaService, giroCasella, leggiMessaggi, opzioniImap, type ApriCasella, type ConfigCasella, type MessaggioEmail } from '../src/casella';
import type { ImapFlow } from 'imapflow';
import { cifra } from '../src/segreto';
import { MAX_BYTE } from '../src/documenti';
import * as documenti from '../src/documenti';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

let app: NestExpressApplication;
let db: PrismaService;
let servizio: CasellaService;

const config: ConfigCasella = {
  server: 'imap.x', porta: 993, utente: 'u', password: 'p', cartella: 'Fornitori', cartella_lette: 'Fornitori/Letti', minuti: 2,
};
const ora = new Date('2026-09-04T10:00:00Z');

const pdf = (testo: string) => Buffer.from(`%PDF-1.4\n% ${testo}\n%%EOF\n`);
const excel = () => Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]); // firma zip (xlsx/xlsm)
const msg = (uid: number, oggetto: string, da: string, allegati: { nome: string; dati: Buffer }[]): MessaggioEmail =>
  ({ uid, da, oggetto, allegati });

// una email MIME minima con un allegato, per provare leggiMessaggi senza rete né file grossi (A4-12)
const emailMime = (nome: string, dati: Buffer): Buffer => {
  const corpo = [
    'MIME-Version: 1.0',
    'From: <fornitore@x.it>',
    'Subject: Fattura',
    'Content-Type: multipart/mixed; boundary="bnd"',
    '',
    '--bnd',
    `Content-Type: application/pdf; name="${nome}"`,
    `Content-Disposition: attachment; filename="${nome}"`,
    'Content-Transfer-Encoding: base64',
    '',
    dati.toString('base64'),
    '--bnd--',
    '',
  ].join('\r\n');
  return Buffer.from(corpo, 'utf-8');
};

const raccogli = async (it: AsyncIterable<MessaggioEmail>): Promise<MessaggioEmail[]> => {
  const out: MessaggioEmail[] = [];
  for await (const m of it) out.push(m);
  return out;
};

// client imapflow finto: solo fetch (uid+dimensione) e fetchOne (source), quel che usa leggiMessaggi
const clientFinto = (righe: { uid: number; size?: number }[], fonte: (uid: number) => Buffer | null): unknown => ({
  fetch: () => (async function* () { for (const r of righe) yield r; })(),
  fetchOne: async (uid: string) => { const s = fonte(Number(uid)); return s ? { source: s } : false; },
});

function apriFinto(messaggi: MessaggioEmail[]) {
  const sposta = jest.fn(async () => undefined);
  const chiudi = jest.fn(async () => undefined);
  const apri: ApriCasella = async () => ({
    messaggi: (async function* () { for (const m of messaggi) yield m; })(),
    sposta, chiudi,
  });
  return { apri, sposta, chiudi };
}

const anomalia = (codice: string, stato?: string) => db.registro.count({ where: { codice, ...(stato ? { stato } : {}) } });

beforeAll(async () => {
  process.env.SEGRETI_CHIAVE = 'chiave-di-prova-casella';
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configura(mod.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  db = app.get(PrismaService);
  servizio = app.get(CasellaService);
}, 120_000);

afterAll(async () => {
  await svuota(db);
  await app.close();
});

beforeEach(async () => {
  await svuota(db);
});

describe('F6-A1 un giro della casella', () => {
  it('un PDF entra in coda con origine email e l\'evento; un Excel non convertibile è ignorato con casella.allegato', async () => {
    const { apri, sposta } = apriFinto([
      msg(1, 'Fattura', 'fornitore@x.it', [{ nome: 'fattura.pdf', dati: pdf('fattura 1') }]),
      msg(2, 'Bollettino', 'fornitore@x.it', [{ nome: 'bollettino.xlsx', dati: excel() }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 2, presi: 1, ignorati: 1, esito: 'attenzione' });
    const riga = await db.documenti_in_arrivo.findFirstOrThrow();
    expect(riga).toMatchObject({ origine: 'email', email_da: 'fornitore@x.it', email_oggetto: 'Fattura', stato: 'in_coda', file_nome: 'fattura.pdf' });
    // D-250 §19: l'Excel (qui non convertibile) è rifiutato con un evento di errore in più, oltre al successo del PDF
    expect(await db.registro.count({ where: { codice: 'documento.upload' } })).toBe(2);
    expect(await anomalia('casella.allegato', 'aperta')).toBe(1);
    expect(sposta).toHaveBeenCalledTimes(2); // anche l'email con l'allegato ignorato
    const esecuzione = await db.servizi_esecuzioni.findFirstOrThrow({ where: { servizio: 'casella' } });
    expect(esecuzione.esito).toBe('attenzione');
    expect(esecuzione.misure).toMatchObject({ email: 2, allegati: 1, ignorati: 1, connessione: true });
  });

  it('lo stesso PDF in due email: una sola riga, il secondo ignorato senza errore né anomalia', async () => {
    const dati = pdf('doppione');
    const { apri } = apriFinto([
      msg(1, 'Uno', 'a@x.it', [{ nome: 'a.pdf', dati }]),
      msg(2, 'Due', 'a@x.it', [{ nome: 'b.pdf', dati }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 2, presi: 1, ignorati: 1, esito: 'ok' });
    expect(await db.documenti_in_arrivo.count()).toBe(1);
    expect(await anomalia('casella.allegato')).toBe(0);
  });

  it('uno scartato rimandato per email resta scartato e conta fra gli ignorati (U10/D-122)', async () => {
    const dati = pdf('scartato-u10');
    const prima = await documenti.riceviDocumento(db, { nome: 'u10.pdf', dati, origine: 'caricamento' }, {});
    if (prima.esito !== 'in_coda') throw new Error('atteso in_coda');
    const id = BigInt(prima.id);
    await db.documenti_in_arrivo.update({ where: { id }, data: { stato: 'scartato', scartato_il: new Date(), motivo_scarto: 'Altro' } });
    const { apri, sposta } = apriFinto([
      msg(1, 'Promemoria', 'fornitore@x.it', [{ nome: 'u10.pdf', dati }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 1, presi: 0, ignorati: 1, esito: 'ok' });
    expect(await db.documenti_in_arrivo.findUniqueOrThrow({ where: { id } })).toMatchObject({ stato: 'scartato' });
    expect(sposta).toHaveBeenCalledTimes(1);
  });

  it('email senza allegati: casella.vuota, nessuna riga', async () => {
    const { apri } = apriFinto([msg(1, 'Senza allegati', 'a@x.it', [])]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 1, presi: 0, ignorati: 0, esito: 'attenzione' });
    expect(await db.documenti_in_arrivo.count()).toBe(0);
    expect(await anomalia('casella.vuota', 'aperta')).toBe(1);
  });

  it('email oltre il limite: non scaricata, casella.allegato e si sposta', async () => {
    const { apri, sposta } = apriFinto([
      { uid: 1, da: '', oggetto: '', allegati: [], troppoGrande: 123456789 },
      msg(2, 'Fattura', 'fornitore@x.it', [{ nome: 'fattura.pdf', dati: pdf('fattura 1') }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 2, presi: 1, ignorati: 0, esito: 'attenzione' });
    expect(await anomalia('casella.allegato', 'aperta')).toBe(1);
    expect(await db.documenti_in_arrivo.count()).toBe(1);
    expect(sposta).toHaveBeenCalledTimes(2); // anche l'email troppo grande va spostata
  });

  it('email illeggibile in mezzo alle altre: le buone entrano, lei resta e apre casella.allegato (A4-05)', async () => {
    const { apri, sposta } = apriFinto([
      msg(1, 'Fattura', 'a@x.it', [{ nome: 'a.pdf', dati: pdf('a') }]),
      { uid: 2, da: '', oggetto: '', allegati: [], errore: 'MIME non valido' },
      msg(3, 'Fattura', 'b@x.it', [{ nome: 'b.pdf', dati: pdf('b') }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 3, presi: 2, ignorati: 1, esito: 'attenzione' });
    expect(await db.documenti_in_arrivo.count()).toBe(2);
    expect(await anomalia('casella.allegato', 'aperta')).toBe(1);
    expect(sposta).toHaveBeenCalledTimes(2); // la seconda non si sposta
    expect(sposta).toHaveBeenCalledWith(1);
    expect(sposta).toHaveBeenCalledWith(3);
  });

  it('errore interno del server su un allegato: casella.interno, non si sposta, si va avanti (C1)', async () => {
    const spia = jest.spyOn(documenti, 'riceviDocumento').mockRejectedValueOnce(new Error('database giù'));
    const { apri, sposta } = apriFinto([
      msg(1, 'Fattura', 'a@x.it', [{ nome: 'a.pdf', dati: pdf('a') }]),
      msg(2, 'Fattura', 'b@x.it', [{ nome: 'b.pdf', dati: pdf('b') }]),
    ]);
    const r = await giroCasella(db, config, apri, ora);
    expect(r).toMatchObject({ email: 2, presi: 1, ignorati: 1, esito: 'attenzione' });
    expect(await anomalia('casella.interno', 'aperta')).toBe(1);
    expect(await anomalia('casella.allegato', 'aperta')).toBe(0);
    expect(sposta).toHaveBeenCalledTimes(1); // la prima non si sposta
    expect(sposta).toHaveBeenCalledWith(2);
    spia.mockRestore();
  });

  it('connessione fallita 3 volte: casella.connessione aperta; al primo giro riuscito si chiude', async () => {
    const apriKo: ApriCasella = async () => { throw new Error('ECONNREFUSED'); };
    for (let i = 0; i < 3; i++) {
      expect((await giroCasella(db, config, apriKo, new Date(ora.getTime() + i * 60_000))).esito).toBe('errore');
    }
    expect(await anomalia('casella.connessione', 'aperta')).toBe(1);
    expect(await anomalia('casella.cartella')).toBe(0);
    const { apri } = apriFinto([]);
    await giroCasella(db, config, apri, new Date(ora.getTime() + 4 * 60_000));
    expect(await anomalia('casella.connessione', 'aperta')).toBe(0);
  });

  it('cartella mancante: casella.cartella subito, nessuna casella.connessione', async () => {
    const apriKo: ApriCasella = async () => { throw Object.assign(new Error('cartella assente'), { cartella: 'Fornitori' }); };
    expect((await giroCasella(db, config, apriKo, ora)).esito).toBe('errore');
    expect(await anomalia('casella.cartella', 'aperta')).toBe(1);
    expect(await anomalia('casella.connessione')).toBe(0);
  });
});

describe('F6-A1 opzioni imapflow e soglia dell\'email', () => {
  it('porta 993: TLS diretto, nessuno STARTTLS; altra porta: STARTTLS obbligatorio (A4-04)', () => {
    const su993 = opzioniImap(config);
    expect(su993.secure).toBe(true);
    expect(su993.doSTARTTLS).toBeUndefined();
    const su143 = opzioniImap({ ...config, porta: 143 });
    expect(su143.secure).toBe(false);
    expect(su143.doSTARTTLS).toBe(true);
  });

  it('email sopra MAX_BYTE ma sotto la nuova soglia si scarica e l\'allegato entra (A4-12)', async () => {
    const fonte = emailMime('fattura.pdf', pdf('fattura'));
    const client = clientFinto([{ uid: 1, size: MAX_BYTE * 2 }], (uid) => (uid === 1 ? fonte : null)) as unknown as ImapFlow;
    const [m] = await raccogli(leggiMessaggi(client));
    expect(m.troppoGrande).toBeUndefined();
    expect(m.allegati.map((a) => a.nome)).toEqual(['fattura.pdf']);
  });

  it('email oltre la soglia: troppoGrande, non si scarica (A4-12)', async () => {
    const soglia = Math.ceil(MAX_BYTE * 1.4) * 3;
    const client = clientFinto([{ uid: 1, size: soglia + 1 }], () => null) as unknown as ImapFlow;
    const [m] = await raccogli(leggiMessaggi(client));
    expect(m.troppoGrande).toBe(soglia + 1);
  });
});

describe('F6-A1 il servizio pianificato', () => {
  it('configurazione incompleta: nessun giro e nessuna anomalia', async () => {
    expect(await servizio.esegui()).toBeNull();
    expect(await db.servizi_esecuzioni.count({ where: { servizio: 'casella' } })).toBe(0);
    expect(await db.registro.count({ where: { codice: { startsWith: 'casella.' } } })).toBe(0);
  });

  it('forse rispetta minuti: un solo giro finché non passa il tempo', async () => {
    await db.impostazioni.create({
      data: { chiave: 'casella', valore: { server: 'imap.x', porta: 993, utente: 'u', password: cifra('pw'), cartella: 'Fornitori', cartella_lette: 'Fornitori/Letti', minuti: 60 } },
    });
    const spia = jest.spyOn(servizio, 'esegui').mockResolvedValue(null);
    await servizio.forse();
    expect(spia).toHaveBeenCalledTimes(1);
    await servizio.forse(); // minuti=60: non ancora passati
    expect(spia).toHaveBeenCalledTimes(1);
    spia.mockRestore();
  });
});
