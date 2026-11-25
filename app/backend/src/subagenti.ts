import { Controller, Get, NotFoundException, Param, ParseIntPipe } from '@nestjs/common';
import { Richiede } from './accesso';
import { nomeAgente } from './motore/dati';
import { PrismaService } from './prisma.service';

// Subagenti (F1-A2, §4.2.5, §7.5, D-225): gli agenti di Integra, in sola lettura dal CRM.
// `agenti` e `subagenti` si fondono (decisione 4): niente più creazione/modifica a mano di nome,
// codice, email (vengono da Integra); restano modificabili solo i campi propri del CRM (eccezioni,
// percentuali), gestiti dalle rotte `eccezioni` e dalle agenzie.

type AgenteConSoggetto = {
  id: bigint; codice: string; agente_padre_id: bigint | null; attivo: boolean;
  soggetto: { id: bigint; codice: string; ragione_sociale: string; cognome: string | null; nome: string | null; email: string | null };
  agente_padre: { codice: string } | null;
};

function mappaSubagente(a: AgenteConSoggetto) {
  return {
    id: String(a.id),
    codice: a.codice,
    agente_padre_id: a.agente_padre_id === null ? null : String(a.agente_padre_id),
    agente_padre_codice: a.agente_padre?.codice ?? null,
    soggetto_id: String(a.soggetto.id),
    soggetto_codice: a.soggetto.codice,
    nome: nomeAgente(a.soggetto), // D-225: il nome sta sul soggetto
    email: a.soggetto.email,
    attivo: a.attivo,
  };
}

@Controller('subagenti')
export class SubagentiController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Richiede('dati.consulta')
  async elenco() {
    const s = await this.db.agenti.findMany({
      include: { soggetto: { select: { id: true, codice: true, ragione_sociale: true, cognome: true, nome: true, email: true } }, agente_padre: { select: { codice: true } } },
      orderBy: { codice: 'asc' },
    });
    return s.map(mappaSubagente);
  }

  @Get(':id')
  @Richiede('dati.consulta')
  async scheda(@Param('id', ParseIntPipe) id: number) {
    const a = await this.db.agenti.findUnique({
      where: { id: BigInt(id) },
      include: { soggetto: { select: { id: true, codice: true, ragione_sociale: true, cognome: true, nome: true, email: true } }, agente_padre: { select: { codice: true } } },
    });
    if (!a) throw new NotFoundException('Subagente non trovato');
    return mappaSubagente(a);
  }
}
