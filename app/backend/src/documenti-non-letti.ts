// Comando di servizio: documenti abbinati ma mai letti (03/12/2026, D-262).
//   npm run documenti:non-letti -- [--prova]
// Elenca i documenti abbinati (a un bollettino o a una pratica) con letto_il NULL e tentativi 0 —
// cioè mai passati dalla coda di lettura; senza --prova li rimette in coda (stato in_coda, tentativi
// azzerati), così il lettore li legge e, a lettura finita, le righe del bollettino entrano da sole e la
// fotografia della pratica si completa (lettura.ts salva). Non lanciarlo su decobrands_db senza --prova.
import 'dotenv/config';
import { PrismaService } from './prisma.service';

const pulisci = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/postgres(?:ql)?:\/\/\S+/gi, '[indirizzo rimosso]').replace(/password\s*=\s*\S+/gi, 'password=[rimossa]');

interface Riga {
  id: bigint; file_nome: string; stato: string;
  abbinato_bollettino_id: bigint | null; abbinato_pratica_id: bigint | null; ricevuto_il: Date;
}

/** Documenti abbinati a un bollettino o a una pratica ma mai passati dalla coda (D-262): letto_il NULL
 *  e tentativi 0. Pura lettura, non scrive. */
export async function analizza(db: PrismaService): Promise<Riga[]> {
  return db.documenti_in_arrivo.findMany({
    where: { stato: 'abbinato', letto_il: null, tentativi: 0, OR: [{ abbinato_bollettino_id: { not: null } }, { abbinato_pratica_id: { not: null } }] },
    orderBy: { id: 'asc' },
    select: { id: true, file_nome: true, stato: true, abbinato_bollettino_id: true, abbinato_pratica_id: true, ricevuto_il: true },
  });
}

/** Rimette un documento abbinato mai letto nella coda di lettura (D-262): il lettore lo riprende, salva
 *  i campi e chiude l'abbinamento (stato «abbinato», righe del bollettino o fotografia). */
export async function rimettiInCoda(db: PrismaService, id: bigint): Promise<void> {
  await db.documenti_in_arrivo.update({ where: { id }, data: { stato: 'in_coda', tentativi: 0, errore: null } });
}

async function main(argv: string[]) {
  const PROVA = argv.includes('--prova');
  const db = new PrismaService();
  try {
    const righe = await analizza(db);
    console.log('id  file  stato  abbinato a  ricevuto');
    for (const r of righe) {
      const dove = r.abbinato_bollettino_id != null ? `bollettino ${r.abbinato_bollettino_id}` : `pratica ${r.abbinato_pratica_id}`;
      console.log(`${r.id}  ${r.file_nome}  ${r.stato}  ${dove}  ${r.ricevuto_il.toISOString()}`);
    }
    console.log(`\nDocumenti abbinati mai letti: ${righe.length}`);
    if (PROVA) {
      console.log('Modo: prova (nessuna scrittura). Per rimetterli in coda: npm run documenti:non-letti --');
      return;
    }
    for (const r of righe) {
      try {
        await rimettiInCoda(db, r.id);
        console.log(`documento ${r.id} (${r.file_nome}) rimesso in coda`);
      } catch (e) {
        console.log(`documento ${r.id} NON rimesso in coda: ${pulisci(e)}`);
      }
    }
    console.log('Modo: REALE');
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main(process.argv.slice(2)).catch((e: unknown) => {
  console.error(pulisci(e));
  process.exit(1);
});
