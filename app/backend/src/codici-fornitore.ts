import { Prisma } from '@prisma/client';
import type { PrismaService } from './prisma.service';
import { logEvent, type Contesto } from './registro';

// Codice del fornitore per soggetto (D-227/D-234 §19, spec anagrafica §4.5). Una sola struttura
// `codici_fornitore` (fornitore × soggetto): ci sta sia il codice del cliente (sul suo soggetto, D-227)
// sia quello proprio di una sede (la sede è un soggetto, D-224/D-234). Senza riga propria la sede eredita
// il codice del cliente padrone. Un solo punto di calcolo del «codice valido» (V12, D-28).
// `interscambio.codice_cliente_fornitore` resta come archivio: ci si cade solo se il soggetto non ha
// ancora un codice proprio (documenti letti o agenzie scritte prima della migrazione D-227).

type Db = Prisma.TransactionClient | PrismaService;

/** Codice del fornitore per un cliente dall'archivio `interscambio`: l'agenzia valida alla data, o
 *  l'ultima (D-157). Fallback finché il codice non sta in `codici_fornitore` (D-227). */
async function codiceClienteInterscambio(db: Db, fornitore_id: bigint, cliente_id: bigint, giorno: Date): Promise<string | null> {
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

/** Codice valido di un soggetto per un fornitore (D-227/D-234): il codice proprio in `codici_fornitore`,
 *  null se non c'è. */
export async function codiceValidoSoggetto(db: Db, fornitore_id: bigint, soggetto_id: bigint): Promise<string | null> {
  const r = await db.codici_fornitore.findUnique({
    where: { fornitore_id_soggetto_id: { fornitore_id, soggetto_id } },
  });
  return r?.codice ?? null;
}

/** Codice valido di un cliente per un fornitore (D-227): quello sul suo soggetto (`codici_fornitore`),
 *  altrimenti l'archivio `interscambio` (D-157). Il livello «cliente → soggetto» della spec è qui un
 *  livello solo: `clienti.soggetto_id` è unico, il cliente non ha un codice separato dal suo soggetto. */
export async function codiceClienteFornitore(db: Db, fornitore_id: bigint, cliente_id: bigint, giorno: Date): Promise<string | null> {
  const c = await db.clienti.findUnique({ where: { id: cliente_id }, select: { soggetto_id: true } });
  if (!c) return null;
  const proprio = await codiceValidoSoggetto(db, fornitore_id, c.soggetto_id);
  if (proprio) return proprio;
  return codiceClienteInterscambio(db, fornitore_id, cliente_id, giorno);
}

/** Codice valido di una sede per un fornitore (D-234/D-227): il suo codice se c'è, altrimenti quello del
 *  cliente padrone. `sede_soggetto_id` è `sedi.sede_soggetto_id`. */
export async function codiceValidoSede(
  db: Db, fornitore_id: bigint, sede_soggetto_id: bigint, giorno: Date = new Date(),
): Promise<{ codice: string | null; proprio: boolean }> {
  const proprio = await codiceValidoSoggetto(db, fornitore_id, sede_soggetto_id);
  if (proprio) return { codice: proprio, proprio: true };
  const riga = await db.sedi.findFirst({ where: { sede_soggetto_id } });
  if (!riga) return { codice: null, proprio: false };
  const cliente = await db.clienti.findUnique({ where: { soggetto_id: riga.soggetto_id } });
  if (!cliente) return { codice: null, proprio: false };
  return { codice: await codiceClienteFornitore(db, fornitore_id, cliente.id, giorno), proprio: false };
}

/** Soggetti (clienti e sedi) il cui codice valido per questo fornitore coincide con `codice`, risolti
 *  al cliente padrone. D-227/D-234: il codice porta al cliente, o alla sede e da lì al cliente padrone.
 *  Più clienti (o sedi di clienti diversi) con lo stesso codice restano ambigui: decide l'indirizzo
 *  di spedizione (D-229) o l'operatore. */
export async function soggettiPerCodice(
  db: Db, fornitore_id: bigint, codice: string,
): Promise<{ cliente_id: bigint; sede_soggetto_id: bigint | null; proprio: boolean }[]> {
  const righe = await db.codici_fornitore.findMany({
    where: { fornitore_id, codice: { equals: codice, mode: 'insensitive' } },
    select: { soggetto_id: true },
  });
  const out: { cliente_id: bigint; sede_soggetto_id: bigint | null; proprio: boolean }[] = [];
  const visti = new Set<string>();
  for (const r of righe) {
    const sede = await db.sedi.findFirst({ where: { sede_soggetto_id: r.soggetto_id }, select: { soggetto_id: true } });
    const soggettoPadrone = sede?.soggetto_id ?? r.soggetto_id;
    const cliente = await db.clienti.findUnique({ where: { soggetto_id: soggettoPadrone }, select: { id: true } });
    if (!cliente) continue;
    const k = `${cliente.id}:${sede ? r.soggetto_id : ''}`;
    if (visti.has(k)) continue;
    visti.add(k);
    out.push({ cliente_id: cliente.id, sede_soggetto_id: sede ? r.soggetto_id : null, proprio: true });
  }
  // archivio interscambio: il codice è sul cliente, senza sede (D-157, D-227)
  const ag = await db.interscambio.findMany({
    where: { fornitore_id, codice_cliente_fornitore: { equals: codice, mode: 'insensitive' } },
    select: { cliente_id: true },
  });
  for (const a of ag) {
    const k = `${a.cliente_id}:`;
    if (visti.has(k)) continue;
    visti.add(k);
    out.push({ cliente_id: a.cliente_id, sede_soggetto_id: null, proprio: false });
  }
  return out;
}

/** Sedi il cui codice (proprio) coincide con `codice` per questo fornitore, risolte al cliente padrone.
 *  D-234: il codice di una sede porta al cliente padrone. Resta per le prove di D-234; il riconoscimento
 *  usa `soggettiPerCodice` (D-227). */
export async function sediPerCodice(
  db: Db, fornitore_id: bigint, codice: string,
): Promise<{ cliente_id: bigint; sede_soggetto_id: bigint; proprio: boolean }[]> {
  return (await soggettiPerCodice(db, fornitore_id, codice))
    .filter((s): s is { cliente_id: bigint; sede_soggetto_id: bigint; proprio: boolean } => s.sede_soggetto_id != null);
}

/** D-227/D-229: l'**unico punto** che scrive il codice del fornitore per un cliente (sul suo soggetto,
 *  in `codici_fornitore`), con storico in `modifiche` (D-230) e registro (D-31), in una transazione
 *  (V13). `codice` vuoto/null annulla: il cliente torna all'archivio `interscambio`. Lo usano la
 *  finestra Agenzia (nuova e modifica), la correzione del documento e l'endpoint dedicato. */
export async function scriviCodiceCliente(
  tx: Db, fornitore_id: bigint, cliente_id: bigint, codice: string | null, ctx: Contesto,
): Promise<{ stato: 'scritto' | 'annullato'; prima: string | null }> {
  const c = await tx.clienti.findUnique({ where: { id: cliente_id }, include: { soggetto: { select: { ragione_sociale: true } } } });
  if (!c) throw new Error('Cliente non trovato');
  const fornitore = await tx.fornitori.findUnique({ where: { id: fornitore_id }, include: { soggetto: { select: { ragione_sociale: true } } } });
  if (!fornitore) throw new Error('Fornitore non trovato');
  const valore = codice?.trim().slice(0, 50) || null; // VARCHAR(50): un codice più lungo si tronca, non si rifiuta
  const esistente = await tx.codici_fornitore.findUnique({
    where: { fornitore_id_soggetto_id: { fornitore_id, soggetto_id: c.soggetto_id } },
  });
  let stato: 'scritto' | 'annullato' = 'scritto';
  if (valore) {
    await tx.codici_fornitore.upsert({
      where: { fornitore_id_soggetto_id: { fornitore_id, soggetto_id: c.soggetto_id } },
      create: { fornitore_id, soggetto_id: c.soggetto_id, codice: valore, creato_da: ctx.utente_id ?? null },
      update: { codice: valore },
    });
  } else if (esistente) {
    await tx.codici_fornitore.delete({ where: { id: esistente.id } });
    stato = 'annullato';
  }
  await tx.modifiche.create({
    data: { entita: 'cliente', entita_id: cliente_id, campo: 'codice_fornitore', valore_prima: esistente?.codice ?? null, valore_dopo: valore, utente_id: ctx.utente_id ?? null },
  });
  await logEvent(tx, {
    tipo: 'crud', azione: stato === 'scritto' ? 'update' : 'delete', entita: 'cliente_codice_fornitore', entita_id: cliente_id, esito: 'successo',
    dettaglio: {
      etichetta: `${c.soggetto.ragione_sociale} · ${fornitore.soggetto?.ragione_sociale ?? ''}`,
      cliente_id: String(cliente_id), fornitore_id: String(fornitore_id),
      prima: { codice: esistente?.codice ?? null }, dopo: { codice: valore },
    },
  }, ctx);
  return { stato, prima: esistente?.codice ?? null };
}
