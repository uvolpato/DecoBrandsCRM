// Misura dei tempi di GET /api/oggi (pagina Oggi) con ~10.000 pratiche (diagnosi d3: backend fermo
// 3–4 s). Non è una prova jest. Solo su decobrands_test (test/ambiente.ts): copia le pratiche del seed
// con righe e documenti, misura caricaDati, liquidazione (con e senza i dati già caricati) e la pagina
// completa, più il ritardo del ciclo degli eventi. Poi ripulisce.
//   DATABASE_URL_TEST=... npx ts-node test/carico-d3.ts
import './ambiente';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { seed } from '../prisma/seed';
import { caricaDati, giornoRoma } from '../src/motore/dati';
import { trimestre } from '../src/motore/motore';
import { calcolaOggi } from '../src/oggi';
import { liquidazione } from '../src/liquidazioni';
import { datiInCache } from '../src/cache-dati';
import { PrismaService } from '../src/prisma.service';
import { svuota } from './svuota';

const COPIE = 185; // 54 pratiche del seed × 185 ≈ 10.000

async function tempo(f: () => Promise<unknown>) {
  await f(); // riscaldamento
  const ms: number[] = [];
  for (let i = 0; i < 3; i++) { const t = performance.now(); await f(); ms.push(performance.now() - t); }
  return Math.round(Math.min(...ms));
}

async function main() {
  const db = new PrismaService();
  const seminato = await seed(db);
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE copie ON COMMIT DROP AS
        SELECT t.id AS vecchio, n, nextval(pg_get_serial_sequence('ordini_fornitore_testata', 'id')) AS nuovo
        FROM ordini_fornitore_testata t, generate_series(1, ${COPIE}) n`;
      await tx.$executeRaw`INSERT INTO ordini_fornitore_testata (id, mandante_id, numero_ordine, data_ordine, cliente_id,
          importo_merce, stato, importo, variazioni, variazione, mandante_ragione_sociale, cliente_ragione_sociale)
        SELECT c.nuovo, t.mandante_id, t.numero_ordine || '#' || c.n, t.data_ordine, t.cliente_id,
          t.importo_merce, t.stato, t.importo, t.variazioni, t.variazione, t.mandante_ragione_sociale, t.cliente_ragione_sociale
        FROM copie c JOIN ordini_fornitore_testata t ON t.id = c.vecchio`;
      await tx.$executeRaw`INSERT INTO ordini_fornitore_righe (testata_id, fase, numero_riga, codice, descrizione, um, quantita, prezzo_unitario, importo)
        SELECT c.nuovo, r.fase, r.numero_riga, r.codice, r.descrizione, r.um, r.quantita, r.prezzo_unitario, r.importo
        FROM copie c JOIN ordini_fornitore_righe r ON r.testata_id = c.vecchio`;
      await tx.$executeRaw`INSERT INTO ordini_fornitore_documenti (testata_id, tipo, numero, data, importo)
        SELECT c.nuovo, d.tipo, d.numero || '#' || c.n, d.data, d.importo
        FROM copie c JOIN ordini_fornitore_documenti d ON d.testata_id = c.vecchio`;
    }, { timeout: 120_000 });
    await db.$executeRaw`ANALYZE ordini_fornitore_testata`;

    const n = await db.ordini_fornitore_testata.count();
    const oggi = giornoRoma(new Date());
    const a = Number(oggi.slice(0, 4)), t = trimestre(oggi);

    const S = await caricaDati(db, oggi);
    const liquidConDati = async () => liquidazione(db, a, t, oggi, 'rappresentanza', S);

    console.log(`Pratiche: ${n}  (oggi ${oggi}, trimestre ${t}/${a})`);
    console.log(`caricaDati                              ${String(await tempo(() => caricaDati(db, oggi))).padStart(6)} ms`);
    console.log(`liquidazione (datiInCache, non ricarica)  ${String(await tempo(() => liquidazione(db, a, t, oggi))).padStart(6)} ms`);
    console.log(`liquidazione (con i dati già caricati)    ${String(await tempo(liquidConDati)).padStart(6)} ms`);
    console.log(`GET /api/oggi (calcolaOggi, dopo il fix)  ${String(await tempo(() => calcolaOggi(db, S, false))).padStart(6)} ms`);

    // D-253 §19: con la cache il caricaDati sparisce dalle richieste ripetute (resta la sola revisione)
    const caldo = async () => datiInCache(db, oggi); // prima chiamata: carica; poi solo la revisione
    await caldo();
    console.log(`datiInCache (caldo, solo revisione)       ${String(await tempo(caldo)).padStart(6)} ms`);
    console.log(`GET /api/oggi con cache (revisione+calcola) ${String(await tempo(async () => calcolaOggi(db, await datiInCache(db, oggi), false))).padStart(6)} ms`);

    // ritardo del ciclo degli eventi durante una raffica: 6 chiamate = ~1 minuto di una scheda aperta
    const ev = monitorEventLoopDelay({ resolution: 1 });
    ev.enable();
    await Promise.all(Array.from({ length: 6 }, () => calcolaOggi(db, S, false)));
    ev.disable();
    console.log(`event loop: max ${String(ev.max / 1e6).padStart(6)} ms   mean ${String(Math.round(ev.mean / 1e6 * 10) / 10).padStart(6)} ms  (raffica di 6 calcolaOggi)`);
  } finally {
    await db.ordini_fornitore_testata.deleteMany({ where: { numero_ordine: { contains: '#' } } }); // righe e documenti a cascata
    if (seminato) await svuota(db);
    await db.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
