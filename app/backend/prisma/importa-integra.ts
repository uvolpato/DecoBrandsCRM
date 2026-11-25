// Import completo dell'anagrafica da Integra (D-228 §19): soggetti, clienti, fornitori, agenti e
// sedi, su un database vuoto (l'import si fa solo dopo lo svuotamento). Un solo comando, una
// transazione (V13, D-36). Si esegue con ts-node (tsx non c'è):
//   npx ts-node prisma/importa-integra.ts [--prova] [--forza]
// Scrive su DATABASE_URL (in esercizio decobrands_db). Il ponte si legge sempre in sola lettura con
// creaPonte (D-100): la configurazione arriva dalle Impostazioni (sezione Integra) o da PONTE_URL,
// come fa la sincronizzazione. `importaIntegra` è esportata per le prove (test/importa-integra.spec.ts).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { codiceDi, creaPonte, datiAgente, datiCliente, datiFornitore, datiSede, pulisci, VISTE, type Riga, type RigaAgente, type RigaSede } from '../src/integra';
import { integraConfig } from '../src/impostazioni';
import { logEvent } from '../src/registro';

type Tx = Prisma.TransactionClient;

const testo = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');

export interface Controlli {
  soggetti: number;
  clienti: number;
  fornitori: number;
  agenti: number;
  agenti_obsoleti: number;
  sedi: number;
  piva_senza_paese: number;
  clienti_senza_agente: number;
  piva_paese_estero: number;
  sedi_senza_padrone: number;
}

export interface ReportImport {
  clienti: number;
  fornitori: number;
  agenti: number;
  sedi: number;
  sedi_senza_padrone: number;
  controlli: Controlli;
}

class ProvaRollback extends Error {}

// ---------- Lettura del ponte (sola lettura, D-100) ----------

async function leggiTutte<T>(ponte: Pool, schema: string, vista: keyof typeof VISTE): Promise<T[]> {
  const v = VISTE[vista];
  return (await ponte.query(`SELECT ${v.colonne.join(', ')} FROM ${schema}.${v.vista}`)).rows as T[];
}

/** Pool e schema del ponte, come la sincronizzazione: Impostazioni (sezione Integra) o PONTE_URL. */
async function ponteDi(db: PrismaClient): Promise<{ pool: Pool; schema: string }> {
  const cfg = await integraConfig(db);
  if (cfg) {
    const url = `postgresql://${encodeURIComponent(cfg.utente)}:${encodeURIComponent(cfg.password)}@${cfg.server}:5432/${encodeURIComponent(cfg.database)}`;
    return { pool: creaPonte(url), schema: cfg.schema };
  }
  if (process.env.PONTE_URL) return { pool: creaPonte(process.env.PONTE_URL), schema: 'public' };
  throw new Error('Ponte di Integra non configurato: sezione Integra nelle Impostazioni o variabile PONTE_URL');
}

// ---------- Scritture ----------

/** Riga di vista con i dati che servono al soggetto. */
type RigaSoggetto = { id_integra: number; codice_master: string | null; paese: string | null; attivo: boolean | null };

/** Soggetto da una riga di vista: si abbina solo per id_integra/codice_master, mai per P.IVA (D-228 §19:
 *  le sedi condividono la P.IVA del padrone). `mappa` evita la query per codici già visti nello stesso giro. */
async function soggettoDi(
  tx: Tx, r: RigaSoggetto,
  dati: { piva_paese: string | null; [campo: string]: unknown },
  natura: 'azienda' | 'persona', ora: Date, mappa: Map<string, bigint>,
): Promise<bigint> {
  const codiceMaster = testo(r.codice_master) || null;
  if (codiceMaster && mappa.has(codiceMaster)) return mappa.get(codiceMaster)!;
  const trovato = await tx.soggetti.findFirst({
    where: { OR: [{ id_integra: r.id_integra }, ...(codiceMaster ? [{ codice_master: codiceMaster }] : [])] },
  });
  let id: bigint;
  if (trovato) {
    id = trovato.id;
  } else {
    const creato = await tx.soggetti.create({
      data: {
        natura, id_integra: r.id_integra, codice_master: codiceMaster,
        ...dati,
        paese: testo(r.paese) || dati.piva_paese || 'IT',
        sorgente: 'integra', attivo: r.attivo ?? true, sincronizzato_il: ora,
      },
    });
    id = creato.id;
  }
  if (codiceMaster) mappa.set(codiceMaster, id);
  return id;
}

async function importa(tx: Tx, report: ReportImport, ora: Date, righe: { clienti: Riga[]; fornitori: Riga[]; agenti: RigaAgente[]; sedi: RigaSede[] }) {
  const soggetti = new Map<string, bigint>();
  for (const r of righe.clienti) {
    const id = await soggettoDi(tx, r, datiCliente(r), 'azienda', ora, soggetti);
    await tx.clienti.create({ data: { soggetto_id: id, codice: codiceDi(r), codice_agente: testo(r.codice_agente) || null, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora } });
    report.clienti++;
  }
  for (const r of righe.fornitori) {
    const id = await soggettoDi(tx, r, datiFornitore(r), 'azienda', ora, soggetti);
    await tx.fornitori.create({ data: { soggetto_id: id, codice: codiceDi(r), attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora } });
    report.fornitori++;
  }
  for (const r of righe.agenti) {
    const id = await soggettoDi(tx, r, datiAgente(r), 'persona', ora, soggetti);
    const padre = testo(r.codice_agente_padre) || null;
    const padreId = padre ? (await tx.agenti.findUnique({ where: { codice: padre } }))?.id ?? null : null;
    await tx.agenti.create({ data: { soggetto_id: id, codice: codiceDi(r), agente_padre_id: padreId, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora } });
    report.agenti++;
  }
  for (const r of righe.sedi) {
    const id = await soggettoDi(tx, r, datiSede(r), 'azienda', ora, soggetti);
    const padrone = await tx.soggetti.findFirst({ where: { codice_master: testo(r.padrone_codice_master) || '' } });
    if (!padrone) { report.sedi_senza_padrone++; continue; }
    const tipo = testo(r.tipo) || 'SP';
    await tx.sedi.create({ data: { soggetto_id: padrone.id, sede_soggetto_id: id, tipo, spedizione: tipo === 'SP', attivo: r.attivo ?? true } });
    report.sedi++;
  }
}

/** L'import si fa solo su un'anagrafica vuota (D-228): prima la si svuota, poi si importa da Integra. */
async function controllaVuoto(tx: Tx) {
  const [soggetti, clienti, fornitori, agenti, sedi] = await Promise.all([
    tx.soggetti.count(), tx.clienti.count(), tx.fornitori.count(), tx.agenti.count(), tx.sedi.count(),
  ]);
  if (soggetti || clienti || fornitori || agenti || sedi) {
    throw new Error(`Anagrafica non vuota (soggetti ${soggetti}, clienti ${clienti}, fornitori ${fornitori}, agenti ${agenti}, sedi ${sedi}): l'import si fa solo dopo lo svuotamento (D-228). Con --forza si procede comunque.`);
  }
}

/** I controlli del §5 punto 4, dentro la transazione: riflettono lo stato appena importato (--prova incluso). */
async function controlli(tx: Tx): Promise<Controlli> {
  const righe = await tx.$queryRawUnsafe<[Omit<Controlli, 'sedi_senza_padrone'>]>(`
    SELECT
      (SELECT count(*)::int FROM soggetti) AS soggetti,
      (SELECT count(*)::int FROM clienti) AS clienti,
      (SELECT count(*)::int FROM fornitori) AS fornitori,
      (SELECT count(*)::int FROM agenti) AS agenti,
      (SELECT count(*)::int FROM agenti WHERE NOT attivo) AS agenti_obsoleti,
      (SELECT count(*)::int FROM sedi) AS sedi,
      (SELECT count(*)::int FROM soggetti WHERE piva_numero IS NOT NULL AND piva_numero <> '' AND (piva_paese IS NULL OR piva_paese = '')) AS piva_senza_paese,
      (SELECT count(*)::int FROM clienti WHERE codice_agente IS NULL) AS clienti_senza_agente,
      (SELECT count(*)::int FROM soggetti WHERE piva_paese IS NOT NULL AND piva_paese NOT IN ('IT','DE','NL')) AS piva_paese_estero`);
  return { ...righe[0], sedi_senza_padrone: 0 };
}

/** Importa l'anagrafica e restituisce il report con i controlli. `prova` esegue in una transazione con
 *  rollback (non lascia righe); `forza` salta il controllo di vuotezza. */
export async function importaIntegra(db: PrismaClient, opts: { prova?: boolean; forza?: boolean } = {}): Promise<ReportImport> {
  const report: ReportImport = {
    clienti: 0, fornitori: 0, agenti: 0, sedi: 0, sedi_senza_padrone: 0,
    controlli: { soggetti: 0, clienti: 0, fornitori: 0, agenti: 0, agenti_obsoleti: 0, sedi: 0, piva_senza_paese: 0, clienti_senza_agente: 0, piva_paese_estero: 0, sedi_senza_padrone: 0 },
  };
  const { pool, schema } = await ponteDi(db);
  try {
    // lettura del ponte fuori dalla transazione: non si tiene aperta la transazione su un ponte lento
    const [clienti, fornitori, agenti, sedi] = await Promise.all([
      leggiTutte<Riga>(pool, schema, 'clienti'),
      leggiTutte<Riga>(pool, schema, 'fornitori'),
      leggiTutte<RigaAgente>(pool, schema, 'agenti'),
      leggiTutte<RigaSede>(pool, schema, 'sedi'),
    ]);
    try {
      await db.$transaction(async (tx) => {
        if (!opts.forza) await controllaVuoto(tx);
        await importa(tx, report, new Date(), { clienti, fornitori, agenti, sedi });
        report.controlli = await controlli(tx);
        report.controlli.sedi_senza_padrone = report.sedi_senza_padrone;
        await logEvent(tx, {
          tipo: 'crud', azione: 'create', entita: 'import', esito: 'successo',
          dettaglio: { etichetta: 'Import anagrafica da Integra', soggetti: report.controlli.soggetti, clienti: report.clienti, fornitori: report.fornitori, agenti: report.agenti, sedi: report.sedi, sedi_senza_padrone: report.sedi_senza_padrone },
        });
        if (opts.prova) throw new ProvaRollback();
      }, { timeout: 600_000, maxWait: 10_000 });
    } catch (e) {
      if (!(e instanceof ProvaRollback)) throw e;
    }
  } finally {
    await pool.end();
  }
  return report;
}

// ---------- Esecuzione (CLI) ----------
const args = process.argv.slice(2);
const PROVA = args.includes('--prova');
const FORZA = args.includes('--forza');

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: '-c TimeZone=UTC' }) });
  try {
    const t0 = Date.now();
    const r = await importaIntegra(db, { prova: PROVA, forza: FORZA });
    const secondi = ((Date.now() - t0) / 1000).toFixed(1);
    const c = r.controlli;
    console.log(`${PROVA ? 'PROVA (rollback)' : 'Import completato'} in ${secondi} s`);
    console.log(`soggetti ${c.soggetti}, clienti ${r.clienti}, fornitori ${r.fornitori}, agenti ${r.agenti} (obsoleti ${c.agenti_obsoleti}), sedi ${r.sedi} (senza padrone ${r.sedi_senza_padrone})`);
    console.log(`controlli: P.IVA senza paese ${c.piva_senza_paese}, clienti senza agente ${c.clienti_senza_agente}, P.IVA paese non IT/DE/NL ${c.piva_paese_estero}`);
    // confronto con gli attesi del §5 punto 4: soggetti ≈ 1090, clienti 701, fornitori 116, agenti 21, sedi 255
    const attesi: Record<string, number> = { soggetti: 1090, clienti: 701, fornitori: 116, agenti: 21, sedi: 255 };
    const differenze = Object.entries(attesi)
      .map(([k, atteso]) => [k, atteso, c[k as keyof Controlli] as number] as const)
      .filter(([, atteso, effettivo]) => Math.abs(effettivo - atteso) > 5)
      .map(([k, atteso, effettivo]) => `${k} ${effettivo} (atteso ~${atteso})`);
    if (differenze.length) console.log(`differenze dagli attesi: ${differenze.join(', ')}`);
    else console.log('conteggi coerenti con gli attesi (§5 punto 4)');
  } catch (e) {
    console.error('errore:', pulisci(e));
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main();
