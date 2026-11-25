// Crea un agente (subagente) di prova con il suo soggetto persona, come dopo la fusione D-225:
// nome e CF stanno sul soggetto, sulla tabella `agenti` restano solo codice e stato.
import { PrismaService } from '../src/prisma.service';

export async function creaSubagente(
  db: PrismaService,
  d: { codice: string; nome: string; cognome: string; email?: string | null; attivo?: boolean },
) {
  const soggetto = await db.soggetti.create({
    data: { natura: 'persona', cognome: d.cognome, nome: d.nome, email: d.email ?? null, sorgente: 'crm' },
  });
  return db.agenti.create({ data: { soggetto_id: soggetto.id, codice: d.codice, attivo: d.attivo ?? true } });
}
