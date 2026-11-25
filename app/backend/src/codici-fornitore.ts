import { Prisma } from '@prisma/client';
import type { PrismaService } from './prisma.service';

// Codice del fornitore per soggetto (D-234 §19, spec anagrafica §4.5, D-227). La sede è un soggetto
// (D-224): il suo codice proprio sta in `codici_fornitore` (fornitore × soggetto); senza riga, la sede
// eredita il codice del cliente padrone. Un solo punto di calcolo del «codice valido» (V12, D-28).

type Db = Prisma.TransactionClient | PrismaService;

/** Codice del fornitore per un cliente: l'interscambio valida alla data, o l'ultima (D-157). */
export async function codiceClienteFornitore(db: Db, fornitore_id: bigint, cliente_id: bigint, giorno: Date): Promise<string | null> {
  const ag = await db.interscambio.findMany({
    where: { fornitore_id, cliente_id },
    select: { codice_cliente_fornitore: true, valido_dal: true, valido_al: true },
    orderBy: { valido_dal: 'asc' },
  });
  if (!ag.length) return null;
  const valida = ag.find((a) => a.valido_dal <= giorno && (a.valido_al == null || a.valido_al > giorno));
  const scelta = valida ?? ag.reduce((m, a) => (a.valido_dal > m.valido_dal ? a : m));
  return scelta.codice_cliente_fornitore;
}

/** Codice valido di una sede per un fornitore (D-234): il suo codice se c'è, altrimenti quello del
 *  cliente padrone. `sede_soggetto_id` è `sedi.sede_soggetto_id`. */
export async function codiceValidoSede(
  db: Db, fornitore_id: bigint, sede_soggetto_id: bigint, giorno: Date = new Date(),
): Promise<{ codice: string | null; proprio: boolean }> {
  const proprio = await db.codici_fornitore.findUnique({
    where: { fornitore_id_soggetto_id: { fornitore_id, soggetto_id: sede_soggetto_id } },
  });
  if (proprio) return { codice: proprio.codice, proprio: true };
  const riga = await db.sedi.findFirst({ where: { sede_soggetto_id } });
  if (!riga) return { codice: null, proprio: false };
  const cliente = await db.clienti.findUnique({ where: { soggetto_id: riga.soggetto_id } });
  if (!cliente) return { codice: null, proprio: false };
  return { codice: await codiceClienteFornitore(db, fornitore_id, cliente.id, giorno), proprio: false };
}

/** Sedi il cui codice (proprio) coincide con `codice` per questo fornitore, risolte al cliente padrone.
 *  D-234: il codice di una sede porta al cliente padrone. Più sedi di padroni diversi con lo stesso
 *  codice restano ambigue (il confronto dell'indirizzo è D-229). */
export async function sediPerCodice(
  db: Db, fornitore_id: bigint, codice: string,
): Promise<{ cliente_id: bigint; sede_soggetto_id: bigint; proprio: boolean }[]> {
  const proprie = await db.codici_fornitore.findMany({
    where: { fornitore_id, codice: { equals: codice, mode: 'insensitive' } },
  });
  const out: { cliente_id: bigint; sede_soggetto_id: bigint; proprio: boolean }[] = [];
  for (const p of proprie) {
    const riga = await db.sedi.findFirst({ where: { sede_soggetto_id: p.soggetto_id } });
    if (!riga) continue;
    const cliente = await db.clienti.findUnique({ where: { soggetto_id: riga.soggetto_id } });
    if (cliente) out.push({ cliente_id: cliente.id, sede_soggetto_id: p.soggetto_id, proprio: true });
  }
  return out;
}
