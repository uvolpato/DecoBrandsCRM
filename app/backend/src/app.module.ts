import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessoController, AccessoGuard, Pubblica } from './accesso';
import { ErroriFilter } from './errori.filter';
import { PrismaModule, PrismaService } from './prisma.service';
import { UtentiController } from './utenti';
import { EccezioniController, MandantiController } from './mandanti';
import { SubagentiController } from './subagenti';
import { ClientiController } from './clienti';
import { IntegraController, IntegraService } from './integra';
import { AnagraficaIntegraController } from './anagrafica-integra';
import { CasellaService } from './casella';
import { LetturaService } from './lettura';
import { PraticheController } from './pratiche';
import { DocumentiAbbinaController, DocumentiController, DocumentiFiscaliController, DocumentiPraticaController } from './documenti';
import { BollettiniController } from './bollettini';
import { BollettinoController } from './bollettino';
import { LiquidazioniController, LiquidazioneReportController } from './liquidazioni';
import { LiquidazioneExportController } from './esporta-liquidazione';
import { AnalisiController } from './analisi';
import { IncassiController } from './incassi';
import { OggiController } from './oggi';
import { SollecitiController } from './solleciti';
import { EventiController, EventiService } from './eventi';
import { ImpostazioniController } from './impostazioni-api';
import { PuliziaRegistro, RegistroController } from './registro-api';
import { ImprevistiController } from './imprevisti';
import { ScartatiController } from './scartati';
import { PersoneController, SoggettiController } from './soggetti';
import { StoricoController } from './storico';
import { SistemaController, SistemaService } from './sistema';
import { VersioneController } from './versione';

@Controller('salute')
class SaluteController {
  constructor(private readonly db: PrismaService) {}

  // Per Caddy e per l'avvio: risponde senza sessione e non dice altro che "su" (§3.4).
  @Get()
  @Pubblica()
  async salute() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }
}

/** Limite ai tentativi, solo dove c'è TentativiGuard (D-41): per persona e, più largo, per IP;
 *  ogni operazione (entra, dimenticata, …) ha i suoi contatori, così chi riempie una pagina non
 *  blocca le altre. `caricamenti` è il tetto dedicato di POST /documenti/carica, per utente.
 *  Finestra in minuti; finita la finestra il contatore riparte da zero. */
export function limiti(env = process.env) {
  const n = (v: string | undefined, d: number) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : d);
  const ttl = n(env.TENTATIVI_MINUTI, 15) * 60_000;
  return [
    { name: 'persona', ttl, limit: n(env.TENTATIVI, 10) },
    { name: 'ip', ttl, limit: n(env.TENTATIVI_IP, 100), getTracker: (req: Record<string, unknown>) => String(req.ip) },
    { name: 'caricamenti', ttl, limit: n(env.TENTATIVI_CARICAMENTI, 100), getTracker: (req: { session?: { utente_id?: string }; ip?: string }) => String(req.session?.utente_id ?? req.ip) },
  ];
}

@Module({
  imports: [PrismaModule, ScheduleModule.forRoot(), ThrottlerModule.forRootAsync({ useFactory: () => limiti() })],
  controllers: [SaluteController, AccessoController, UtentiController, MandantiController, EccezioniController, SubagentiController, ClientiController, SoggettiController, PersoneController, PraticheController, DocumentiController, DocumentiAbbinaController, DocumentiPraticaController, DocumentiFiscaliController, IntegraController,
    BollettiniController, // F3-A1: matrice e caricamento (rotte fisse) prima di GET /bollettini/:id
    BollettinoController, LiquidazioniController, LiquidazioneReportController, LiquidazioneExportController, AnalisiController, IncassiController, OggiController, SollecitiController, EventiController, RegistroController, ImpostazioniController,
    ScartatiController, SistemaController, StoricoController, AnagraficaIntegraController, VersioneController, ImprevistiController],
  providers: [
    IntegraService,
    CasellaService,
    LetturaService,
    EventiService,
    PuliziaRegistro,
    SistemaService,
    { provide: APP_FILTER, useClass: ErroriFilter }, // con Prisma iniettato: scrive nel registro
    { provide: APP_GUARD, useClass: AccessoGuard }, // su tutte le rotte: permesso dichiarato o negata
  ],
})
export class AppModule {}
