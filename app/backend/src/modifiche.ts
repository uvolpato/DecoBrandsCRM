import { type Prisma, type PrismaClient } from '@prisma/client';

// Storico dei campi cambiati (D-230 §19): lettura condivisa delle righe di `modifiche` per le schede
// *Storico* delle anagrafiche. L'autore è `autore` («Integra» per la sincronizzazione) oppure, per le
// modifiche fatte a mano nel CRM, il nome utente che le ha scritte.

type Db = Prisma.TransactionClient | PrismaClient;

export async function modificheDi(db: Db, dove: { entita: string; entita_id: bigint }[]) {
  const righe = await db.modifiche.findMany({
    where: { OR: dove },
    orderBy: [{ quando: 'desc' }, { id: 'desc' }],
    take: 500,
    include: { utente: { select: { username: true, nome: true } } },
  });
  return righe.map((m) => ({
    id: String(m.id),
    quando: m.quando.toISOString(),
    entita: m.entita,
    campo: m.campo,
    prima: m.valore_prima,
    dopo: m.valore_dopo,
    autore: m.autore ?? m.utente?.username ?? m.utente?.nome ?? null,
    chiave: m.chiave,
  }));
}
