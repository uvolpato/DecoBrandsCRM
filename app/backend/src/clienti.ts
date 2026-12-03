import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, Put, Query, Req,
} from '@nestjs/common';
import { Prisma, type clienti, type interscambio, type interscambio_storico } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { Richiede, contesto, permessiDi } from './accesso';
import { ForbiddenException } from '@nestjs/common';
import { modificheDi } from './modifiche';
import { giornoRoma, nomeAgente, type Linea, LINEE, LINEA_RAPPRESENTANZA } from './motore/dati';
import { dopoChiusura, controllaQuotaSubagente, ggmmaaaa } from './mandanti';
import { PrismaService } from './prisma.service';
import { ricalcolaDocumentiAperti } from './pratiche';
import { normalizzaNome } from './proposta';
import { logEvent } from './registro';
import { pivaTesto } from './soggetti';
import { normalizzaPiva, segnaUsata } from './storico';
import { scriviCodiceCliente, codiceClienteFornitore } from './codici-fornitore';

// Clienti (sola lettura, da Integra) e agenzie (interscambio) (F1-A3, §7.6, §8.1, §15.2.3).

// Campo facoltativo che non accetta null: @IsOptional lascerebbe passare null su colonne NOT NULL (500)
const Facoltativo = () => ValidateIf((_o, v) => v !== undefined);

class DatiAgenzia {
  // D-205 §19: null = subagente tolto (si distingue da undefined = campo non mandato)
  @IsOptional() @IsInt() subagente_id?: number | null;
  @Facoltativo() @IsInt() mandante_id?: number;
  @IsOptional() @IsString() @MaxLength(50) codice_cliente_fornitore?: string | null;
  @Facoltativo() @IsNumber() @Min(0) @Max(100) sconto?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) pct_subagente?: number | null;
  @IsOptional() @IsIn(['prima', 'piu_alta']) regola_mensile?: string | null;
  @Facoltativo() @IsISO8601({ strict: true }) valido_dal?: string;
  @IsOptional() @IsISO8601({ strict: true }) valido_al?: string | null;
  @Facoltativo() @IsInt() @Min(1) storico_id?: number; // D-112: riga dello storico da cui nasce l'agenzia
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}

/** D-227/D-234 §19: codice del fornitore per un cliente o una sede; `codice` vuoto/null annulla (torna a ereditare). */
class CodiceFornitore {
  @Type(() => Number) @IsInt() @Min(1) mandante_id!: number;
  @IsOptional() @IsString() @MaxLength(50) codice?: string | null;
}

/** D-112: la riga dello storico deve essere della stessa coppia cliente-fornitore. Ogni lato deve
 *  avere un riscontro positivo: id, P.IVA oppure, in mancanza di entrambi, ragione sociale
 *  normalizzata uguale. Un lato solo non basta: una riga con la P.IVA del fornitore passerebbe
 *  per qualunque cliente di quel fornitore. */
function stessaCoppia(
  r: {
    cliente_id: bigint | null; mandante_id: bigint | null;
    cliente_piva_norm: string; cliente_ragione_sociale: string | null;
    fornitore_piva: string | null; fornitore_ragione_sociale: string | null;
  },
  cliente: { id: bigint; piva: string | null; nome: string | null },
  fornitore: { id: bigint; piva: string | null; nome: string | null },
) {
  const lato = (idRiga: bigint | null, id: bigint, pivaRiga: string | null, piva: string | null, nomeRiga: string | null, nome: string | null) => {
    if (idRiga !== null) return idRiga === id;
    const pr = normalizzaPiva(pivaRiga ?? '');
    const p = normalizzaPiva(piva ?? '');
    if (pr && p) return pr === p;
    return !!nomeRiga && !!nome && normalizzaNome(nomeRiga) === normalizzaNome(nome);
  };
  return lato(r.cliente_id, cliente.id, r.cliente_piva_norm, cliente.piva, r.cliente_ragione_sociale, cliente.nome)
    && lato(r.mandante_id, fornitore.id, r.fornitore_piva, fornitore.piva, r.fornitore_ragione_sociale, fornitore.nome);
}

// D-50 §19: percentuale e regola del subagente cambiano i soldi: solo chi ha dati.condizioni
function soloResponsabile(req: Request, b: DatiAgenzia, attuale: { pct: number | null; regola: string | null }) {
  const cambia = (b.pct_subagente !== undefined && b.pct_subagente !== attuale.pct)
    || (b.regola_mensile !== undefined && b.regola_mensile !== attuale.regola);
  if (cambia && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('dati.condizioni')) {
    throw new ForbiddenException('Percentuale e regola del subagente le cambia un responsabile');
  }
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

// D-114 §19: l'agenzia non si cambia né si elimina nel periodo chiuso del fornitore (D-51 esteso a interscambio)
const agenziaChiusa = (c: string) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: chiudi l'agenzia e aprine una nuova da una data successiva`;
const agenziaFinisce = (c: string) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: l'agenzia può smettere di valere solo dopo il ${ggmmaaaa(c)}`;
// D-114 §19: per una agenzia nuova non c'è niente da chiudere: si sposta «Valido dal» dopo la chiusura
const agenziaNuovaChiusa = (c: string) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: imposta «Valido dal» a una data successiva`;

/** D-114 §19, V13: blocca i fornitori in ordine stabile (evita deadlock fra modifiche incrociate) prima di
 *  leggere la chiusura, così un cambio di agenzia non passa fra le letture di una chiusura in corso. */
async function bloccaFornitori(tx: Prisma.TransactionClient, fids: bigint[]) {
  const unici = [...new Set(fids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const fid of unici) await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${fid} FOR UPDATE`;
}

type SoggettoCliente = {
  id: bigint; codice: string; ragione_sociale: string; piva_paese: string | null; piva_numero: string | null;
  indirizzo: string | null; cap: string | null; citta: string | null; provincia: string | null; email: string | null;
};

function mappaCliente(c: clienti & { soggetto?: SoggettoCliente | null }, codice: string | null) {
  const v = c.soggetto;
  return {
    id: String(c.id),
    ragione_sociale: v?.ragione_sociale ?? null,
    piva: pivaTesto(v?.piva_paese ?? null, v?.piva_numero ?? null),
    piva_paese: v?.piva_paese ?? null,
    piva_numero: v?.piva_numero ?? null,
    indirizzo: v?.indirizzo ?? null,
    cap: v?.cap ?? null,
    citta: v?.citta ?? null,
    provincia: v?.provincia ?? null,
    email: v?.email ?? null,
    codice_integra: codice,
    soggetto_id: c.soggetto ? String(c.soggetto.id) : null, // D-224: il master descrive il ruolo
    soggetto_codice: c.soggetto?.codice ?? null,
    attivo: c.attivo,
  };
}

function mappaAgenzia(a: interscambio & {
  subagente?: { id: bigint; codice: string; soggetto: { ragione_sociale: string; cognome: string | null; nome: string | null } } | null;
  mandante?: { cliente?: { soggetto?: { ragione_sociale: string | null } | null } | null } | null;
}) {
  return {
    id: String(a.id),
    subagente_id: a.subagente_id === null ? null : String(a.subagente_id),
    subagente: a.subagente ? nomeAgente(a.subagente.soggetto) : null, // D-225: nome dal soggetto
    subagente_codice: a.subagente?.codice ?? null,
    mandante_id: String(a.mandante_id),
    fornitore: a.mandante?.cliente?.soggetto?.ragione_sociale ?? null,
    codice_cliente_fornitore: a.codice_cliente_fornitore,
    sconto: Number(a.sconto),
    pct_subagente: a.pct_subagente === null ? null : Number(a.pct_subagente),
    regola_mensile: a.regola_mensile,
    valido_dal: iso(a.valido_dal)!,
    valido_al: iso(a.valido_al),
    da_confermare: a.da_confermare,
    linea: a.linea, // D-226 §19
  };
}

/** D-227 §19: il codice del fornitore mostrato con le agenzie arriva dal punto unico (`codici_mandante`),
 *  non dall'archivio `interscambio`: qui si sovrascrive quello valido quando c'è una riga propria sul
 *  soggetto del cliente. L'archivio resta il fallback per i codici non ancora migrati. */
async function arricchisciCodici(db: Prisma.TransactionClient | PrismaService, clienteId: bigint, agenzie: { mandante_id: string; codice_cliente_fornitore: string | null }[]) {
  const c = await db.clienti.findUnique({ where: { id: clienteId }, select: { soggetto_id: true } });
  if (!c) return agenzie;
  const propri = await db.codici_mandante.findMany({ where: { soggetto_id: c.soggetto_id }, select: { mandante_id: true, codice: true } });
  const perForn = new Map(propri.map((p) => [String(p.mandante_id), p.codice]));
  for (const ag of agenzie) {
    const proprio = perForn.get(ag.mandante_id);
    if (proprio !== undefined) ag.codice_cliente_fornitore = proprio;
  }
  return agenzie;
}

@Controller('clienti')
export class ClientiController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Richiede('dati.consulta')
  async elenco(@Query('mandante_id', new ParseIntPipe({ optional: true })) mandante_id?: number) {
    const clienti = await this.db.clienti.findMany({
      include: {
        soggetto: { select: { id: true, codice: true, ragione_sociale: true, piva_paese: true, piva_numero: true, citta: true } },
      },
      orderBy: { id: 'asc' },
    });
    const righe = await this.db.interscambio.findMany({ select: { cliente_id: true, mandante_id: true, subagente_id: true } });
    const agenziePer = new Map<string, number>();
    const fornPer = new Map<string, Set<string>>();
    const subPer = new Map<string, Set<string>>();
    for (const r of righe) { // D-50: id per i filtri dell'elenco
      const k = String(r.cliente_id);
      agenziePer.set(k, (agenziePer.get(k) ?? 0) + 1);
      (fornPer.get(k) ?? fornPer.set(k, new Set()).get(k)!).add(String(r.mandante_id));
      if (r.subagente_id !== null) (subPer.get(k) ?? subPer.set(k, new Set()).get(k)!).add(String(r.subagente_id));
    }
    const pratiche = await this.db.ordini_fornitore_testata.groupBy({ by: ['cliente_id'], _count: { _all: true }, where: { stato: { not: 'fatturato' } } });
    const pratichePer = new Map(pratiche.map((p) => [String(p.cliente_id), p._count._all]));
    // D-227 §19: con mandante_id la ricerca del cliente porta anche il codice cliente presso quel
    // fornitore: quello sul soggetto (`codici_mandante`, D-227), altrimenti l'agenzia valida oggi o
    // l'ultima dell'archivio (`interscambio`, D-157). Serve a confrontarlo col «Codice cliente» letto.
    let codiceFornitorePer: Map<string, string | null> | null = null;
    if (mandante_id !== undefined) {
      const oggi = giornoRoma(new Date());
      // D-227: il codice sul soggetto vince su quello dell'archivio interscambio
      const propri = await this.db.codici_mandante.findMany({
        where: { mandante_id: BigInt(mandante_id) },
        select: { soggetto_id: true, codice: true },
      });
      const proprioPer = new Map<string, string>();
      for (const p of propri) {
        const c = clienti.find((x) => x.soggetto && String(x.soggetto.id) === String(p.soggetto_id));
        if (c) proprioPer.set(String(c.id), p.codice);
      }
      const ag = await this.db.interscambio.findMany({
        where: { mandante_id: BigInt(mandante_id) },
        select: { cliente_id: true, codice_cliente_fornitore: true, valido_dal: true, valido_al: true },
        orderBy: { valido_dal: 'asc' },
      });
      const perCliente = new Map<string, { codice: string | null; dal: string; al: string | null }[]>();
      for (const a of ag) {
        const v = { codice: a.codice_cliente_fornitore, dal: iso(a.valido_dal)!, al: a.valido_al ? iso(a.valido_al) : null };
        const k = String(a.cliente_id);
        const arr = perCliente.get(k); if (arr) arr.push(v); else perCliente.set(k, [v]);
      }
      codiceFornitorePer = new Map();
      for (const c of clienti) {
        const k = String(c.id);
        if (proprioPer.has(k)) { codiceFornitorePer.set(k, proprioPer.get(k)!); continue; }
        const arr = perCliente.get(k);
        if (!arr) { codiceFornitorePer.set(k, null); continue; }
        const valida = arr.find((a) => a.dal <= oggi && (a.al == null || a.al > oggi));
        const scelta = valida ?? arr.reduce((m, a) => (a.dal > m.dal ? a : m));
        codiceFornitorePer.set(k, scelta.codice);
      }
    }
    return clienti.map((c) => ({
      id: String(c.id),
      ragione_sociale: c.soggetto?.ragione_sociale ?? null,
      piva: pivaTesto(c.soggetto?.piva_paese ?? null, c.soggetto?.piva_numero ?? null),
      citta: c.soggetto?.citta ?? null,
      codice_integra: c.codice ?? null, // D-228 §19: il codice di ruolo di Integra sta sulla tabella clienti
      soggetto_id: c.soggetto ? String(c.soggetto.id) : null, // D-224: il master descrive il ruolo
      soggetto_codice: c.soggetto?.codice ?? null,
      attivo: c.attivo,
      agenzie: agenziePer.get(String(c.id)) ?? 0,
      fornitori_ids: [...(fornPer.get(String(c.id)) ?? [])],
      subagenti_ids: [...(subPer.get(String(c.id)) ?? [])],
      pratiche_aperte: pratichePer.get(String(c.id)) ?? 0,
      ...(codiceFornitorePer ? { codice_fornitore: codiceFornitorePer.get(String(c.id)) ?? null } : {}),
    }));
  }

  /** D-229 §19: ricerca guidata del cliente dal documento. Un solo campo su ragione sociale, P.IVA,
   *  codice cliente, città, CAP e nome della sede; ogni voce è un cliente con le sue sedi (indirizzo)
   *  e l'agente. Il codice del fornitore (D-227) e l'agente aiutano la scelta; la scelta si ricorda. */
  @Get('ricerca')
  @Richiede('dati.consulta')
  async ricerca(@Query('mandante_id', new ParseIntPipe({ optional: true })) mandante_id?: number) {
    const clienti = await this.db.clienti.findMany({
      include: { soggetto: { select: { id: true, ragione_sociale: true, piva_paese: true, piva_numero: true, citta: true, cap: true } } },
      orderBy: { id: 'asc' },
    });
    const soggetti = clienti.map((c) => c.soggetto_id);
    const [sedi, codici, agenzie] = await Promise.all([
      this.db.sedi.findMany({
        where: { soggetto_id: { in: soggetti } },
        include: { sede_soggetto: { select: { ragione_sociale: true, indirizzo: true, cap: true, citta: true } } },
        orderBy: [{ tipo: 'asc' }, { id: 'asc' }],
      }),
      mandante_id !== undefined
        ? this.db.codici_mandante.findMany({ where: { mandante_id: BigInt(mandante_id) }, select: { soggetto_id: true, codice: true } })
        : Promise.resolve([] as { soggetto_id: bigint; codice: string }[]),
      mandante_id !== undefined
        ? this.db.interscambio.findMany({ where: { mandante_id: BigInt(mandante_id) }, select: { cliente_id: true, subagente_id: true } })
        : Promise.resolve([] as { cliente_id: bigint; subagente_id: bigint | null }[]),
    ]);
    const codicePer = new Map(codici.map((x) => [String(x.soggetto_id), x.codice]));
    const subPer = new Map(agenzie.filter((a) => a.subagente_id != null).map((a) => [String(a.cliente_id), String(a.subagente_id)]));
    const agenti = subPer.size
      ? await this.db.agenti.findMany({ where: { id: { in: [...new Set(subPer.values())].map((x) => BigInt(x)) } }, include: { soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } })
      : [];
    const agentePer = new Map(agenti.map((a) => [String(a.id), nomeAgente(a.soggetto)]));
    const sediPer = new Map<string, typeof sedi>();
    for (const s of sedi) {
      const arr = sediPer.get(String(s.soggetto_id)) ?? [];
      arr.push(s);
      sediPer.set(String(s.soggetto_id), arr);
    }
    return clienti.map((c) => ({
      id: String(c.id),
      nome: c.soggetto?.ragione_sociale ?? null,
      piva: pivaTesto(c.soggetto?.piva_paese ?? null, c.soggetto?.piva_numero ?? null),
      citta: c.soggetto?.citta ?? null,
      cap: c.soggetto?.cap ?? null,
      codice_fornitore: codicePer.get(String(c.soggetto_id)) ?? null,
      agente: agentePer.get(subPer.get(String(c.id)) ?? '') ?? null,
      sedi: (sediPer.get(String(c.soggetto_id)) ?? []).map((s) => ({
        id: String(s.sede_soggetto_id),
        nome: s.sede_soggetto.ragione_sociale || null,
        indirizzo: s.sede_soggetto.indirizzo, cap: s.sede_soggetto.cap, citta: s.sede_soggetto.citta,
        codice_fornitore: codicePer.get(String(s.sede_soggetto_id)) ?? null,
      })),
    }));
  }

  @Get(':id')
  @Richiede('dati.consulta')
  async dettaglio(@Param('id', ParseIntPipe) id: number) {
    const c = await this.db.clienti.findUnique({
      where: { id: BigInt(id) },
      include: {
        soggetto: true,
        agenzie: {
          include: {
            subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
            mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!c) throw new NotFoundException('Cliente non trovato');
    return {
      ...mappaCliente(c as never, c.codice ?? null), // D-228 §19: il codice di ruolo di Integra sta sulla tabella clienti
      agenzie: await arricchisciCodici(this.db, c.id, c.agenzie.map((a) => mappaAgenzia(a as never))),
      storico: await modificheDi(this.db, [{ entita: 'cliente', entita_id: c.id }, { entita: 'soggetto', entita_id: c.soggetto_id }]),
    };
  }

  /** D-234 §19: le sedi del cliente con il codice del fornitore per sede (proprio in `codici_mandante`
   *  o «ereditato dal cliente», dal codice dell'agenzia). */
  @Get(':id/sedi')
  @Richiede('dati.consulta')
  async sedi(@Param('id', ParseIntPipe) id: number) {
    const c = await this.db.clienti.findUnique({ where: { id: BigInt(id) } });
    if (!c) throw new NotFoundException('Cliente non trovato');
    const sedi = await this.db.sedi.findMany({
      where: { soggetto_id: c.soggetto_id },
      include: { sede_soggetto: { select: { ragione_sociale: true, indirizzo: true, cap: true, citta: true, provincia: true } } },
      orderBy: [{ tipo: 'asc' }, { id: 'asc' }],
    });
    const [agenzie, propri, propriCliente] = await Promise.all([
      this.db.interscambio.findMany({
        where: { cliente_id: BigInt(id) },
        include: { mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } } },
      }),
      this.db.codici_mandante.findMany({
        where: { soggetto_id: { in: sedi.map((s) => s.sede_soggetto_id) } },
        include: { mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } } },
      }),
      // D-227: il codice del cliente ora sta sul suo soggetto (codici_mandante), non solo nell'archivio
      this.db.codici_mandante.findMany({
        where: { soggetto_id: c.soggetto_id },
        include: { mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } } },
      }),
    ]);
    const propriPer = new Map<string, Map<string, string>>(); // sede_soggetto_id → mandante_id → codice
    const nomiForn = new Map<string, string>(); // mandante_id → ragione sociale
    for (const p of propri) {
      const f = String(p.mandante_id);
      const m = propriPer.get(String(p.soggetto_id)) ?? propriPer.set(String(p.soggetto_id), new Map()).get(String(p.soggetto_id))!;
      m.set(f, p.codice);
      nomiForn.set(f, p.mandante.cliente.soggetto?.ragione_sociale ?? '');
    }
    const ereditati = new Map<string, { codice: string | null; nome: string }>(); // mandante_id → codice del cliente
    // D-227: il codice proprio del soggetto del cliente vince sull'archivio interscambio
    for (const p of propriCliente) {
      ereditati.set(String(p.mandante_id), { codice: p.codice, nome: p.mandante.cliente.soggetto?.ragione_sociale ?? '' });
      nomiForn.set(String(p.mandante_id), p.mandante.cliente.soggetto?.ragione_sociale ?? '');
    }
    for (const a of agenzie) {
      if (!ereditati.has(String(a.mandante_id))) {
        ereditati.set(String(a.mandante_id), { codice: a.codice_cliente_fornitore, nome: a.mandante.cliente.soggetto?.ragione_sociale ?? '' });
      }
      nomiForn.set(String(a.mandante_id), a.mandante.cliente.soggetto?.ragione_sociale ?? '');
    }
    const codiciDi = (sedeSoggettoId: bigint) => {
      const propri = propriPer.get(String(sedeSoggettoId)) ?? new Map<string, string>();
      const fornitori = [...new Set([...ereditati.keys(), ...propri.keys()])];
      return fornitori.map((fid) => {
        const proprio = propri.has(fid);
        return {
          mandante_id: fid,
          fornitore: nomiForn.get(fid) ?? null,
          codice: proprio ? propri.get(fid)! : (ereditati.get(fid)?.codice ?? null),
          proprio,
        };
      });
    };
    return {
      sedi: sedi.map((x) => ({
        id: String(x.id),
        sede_soggetto_id: String(x.sede_soggetto_id),
        tipo: x.tipo,
        ragione_sociale: x.sede_soggetto.ragione_sociale || null,
        indirizzo: x.sede_soggetto.indirizzo, cap: x.sede_soggetto.cap, citta: x.sede_soggetto.citta, provincia: x.sede_soggetto.provincia,
        abituale: x.abituale, spedizione: x.spedizione,
        codici: codiciDi(x.sede_soggetto_id),
      })),
    };
  }

  /** D-234 §19, V13: scrive o annulla il codice del fornitore per una sede (`codice` vuoto = annulla,
   *  la sede torna a ereditare il codice del cliente). Permessi come il codice del cliente. */
  @Put(':id/sedi/:sid/codice-fornitore')
  @Richiede('dati.modifica')
  async codiceFornitoreSede(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('sid', ParseIntPipe) sid: number, @Body() b: CodiceFornitore) {
    return unico(() => this.db.$transaction(async (tx) => {
      const c = await tx.clienti.findUnique({ where: { id: BigInt(id) } });
      if (!c) throw new NotFoundException('Cliente non trovato');
      await tx.$queryRaw`SELECT id FROM sedi WHERE id = ${BigInt(sid)} FOR UPDATE`;
      const sede = await tx.sedi.findUnique({ where: { id: BigInt(sid) }, include: { sede_soggetto: { select: { ragione_sociale: true } } } });
      if (!sede || sede.soggetto_id !== c.soggetto_id) throw new NotFoundException('Sede non trovata');
      const fornitore = await tx.mandanti.findUnique({ where: { id: BigInt(b.mandante_id) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } });
      if (!fornitore) throw new NotFoundException('Fornitore non trovato');
      const codice = b.codice ? b.codice.trim() : null;
      const esistente = await tx.codici_mandante.findUnique({ where: { mandante_id_soggetto_id: { mandante_id: fornitore.id, soggetto_id: sede.sede_soggetto_id } } });
      let stato: 'scritto' | 'annullato' = 'scritto';
      if (codice) {
        await tx.codici_mandante.upsert({
          where: { mandante_id_soggetto_id: { mandante_id: fornitore.id, soggetto_id: sede.sede_soggetto_id } },
          create: { mandante_id: fornitore.id, soggetto_id: sede.sede_soggetto_id, codice, creato_da: req.utente?.id ?? null },
          update: { codice },
        });
      } else if (esistente) {
        await tx.codici_mandante.delete({ where: { id: esistente.id } });
        stato = 'annullato';
      }
      await tx.modifiche.create({ data: { entita: 'sede', entita_id: sede.id, campo: 'codice_fornitore', valore_prima: esistente?.codice ?? null, valore_dopo: codice, utente_id: req.utente?.id ?? null } });
      await logEvent(tx, {
        tipo: 'crud', azione: stato === 'scritto' ? 'update' : 'delete', entita: 'sede_codice_fornitore', entita_id: sede.id, esito: 'successo',
        dettaglio: {
          etichetta: `${sede.sede_soggetto.ragione_sociale ?? 'sede'} · ${fornitore.cliente.soggetto?.ragione_sociale ?? ''}`,
          sede_id: String(sede.id), mandante_id: String(fornitore.id),
          prima: { codice: esistente?.codice ?? null }, dopo: { codice },
        },
      }, contesto(req));
      return { id: String(sede.id), codice, stato };
    }));
  }

  /** D-227 §19, V13: scrive o annulla il codice del fornitore per un cliente (sul suo soggetto, in
   *  `codici_mandante`). Storico in `modifiche` (D-230) e registro (D-31), dal punto unico. */
  @Put(':id/codice-fornitore')
  @Richiede('dati.modifica')
  async codiceFornitoreCliente(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: CodiceFornitore) {
    return unico(() => this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM clienti WHERE id = ${BigInt(id)} FOR UPDATE`;
      const c = await tx.clienti.findUnique({ where: { id: BigInt(id) } });
      if (!c) throw new NotFoundException('Cliente non trovato');
      const fornitore = await tx.mandanti.findUnique({ where: { id: BigInt(b.mandante_id) }, select: { id: true } });
      if (!fornitore) throw new NotFoundException('Fornitore non trovato');
      const codice = b.codice ? b.codice.trim() : null;
      const { stato } = await scriviCodiceCliente(tx, fornitore.id, c.id, codice, contesto(req));
      return { id: String(c.id), codice, stato };
    }));
  }

  @Get(':id/pratiche')
  @Richiede('dati.consulta')
  async pratiche(@Param('id', ParseIntPipe) id: number) {
    const c = await this.db.clienti.findUnique({ where: { id: BigInt(id) } });
    if (!c) throw new NotFoundException('Cliente non trovato');
    // stato come nell'elenco Pratiche (§7.2): il DB tiene la fase (inviato/confermato/fatturato), qui la si
    // traduce in scaduta/attesa/confermata/fatturata con la scadenza del fornitore. Stessa regola di pratiche.ts.
    const oggi = giornoRoma(new Date());
    const ps = await this.db.$queryRaw<{
      id: bigint; numero_ordine: string; data_ordine: Date; mandante_id: bigint;
      fornitore: string; importo_merce: Prisma.Decimal | null; stato: string;
    }[]>`
      SELECT t.id, t.numero_ordine, t.data_ordine, t.mandante_id, fs.ragione_sociale AS fornitore, t.importo_merce,
             CASE t.stato WHEN 'fatturato' THEN 'fatturata' WHEN 'confermato' THEN 'confermata'
               ELSE CASE WHEN m.giorni_attesa_conferma > 0 AND t.data_ordine + m.giorni_attesa_conferma < ${oggi}::date THEN 'scaduta' ELSE 'attesa' END END AS stato
      FROM ordini_fornitore_testata t
      JOIN mandanti m ON m.id = t.mandante_id
      JOIN clienti c ON c.id = m.cliente_id
      JOIN soggetti fs ON fs.id = c.soggetto_id
      WHERE t.cliente_id = ${BigInt(id)}
      ORDER BY t.data_ordine DESC, t.id DESC`;
    return ps.map((p) => ({
      id: String(p.id),
      numero_ordine: p.numero_ordine,
      data_ordine: iso(p.data_ordine)!,
      mandante_id: String(p.mandante_id),
      fornitore: p.fornitore,
      importo_merce: p.importo_merce === null ? null : Number(p.importo_merce),
      stato: p.stato,
    }));
  }

  @Get(':id/agenzie')
  @Richiede('dati.consulta')
  async elencoAgenzie(@Param('id', ParseIntPipe) id: number) {
    const c = await this.db.clienti.findUnique({ where: { id: BigInt(id) } });
    if (!c) throw new NotFoundException('Cliente non trovato');
    const ag = await this.db.interscambio.findMany({
      where: { cliente_id: BigInt(id) },
      include: {
        subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
        mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
      },
      orderBy: { id: 'asc' },
    });
    return arricchisciCodici(this.db, c.id, ag.map((a) => mappaAgenzia(a as never)));
  }

  /** D-158: per il pulsante «Aggiungi l'agenzia» in Apri la pratica restituisce i nomi della coppia
   *  cliente-fornitore da mostrare nel FormAgenzia (i dati veri li rilegge il server alla creazione, V12). */
  @Get(':id/agenzia-nuova')
  @Richiede('dati.consulta')
  async nomiAgenzia(@Param('id', ParseIntPipe) id: number, @Query('mandante_id', new ParseIntPipe()) mandante_id: number) {
    const [c, f] = await Promise.all([
      this.db.clienti.findUnique({ where: { id: BigInt(id) }, include: { soggetto: { select: { ragione_sociale: true } } } }),
      this.db.mandanti.findUnique({ where: { id: BigInt(mandante_id) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } }),
    ]);
    if (!c) throw new NotFoundException('Cliente non trovato');
    if (!f) throw new NotFoundException('Fornitore non trovato');
    return { cliente: c.soggetto?.ragione_sociale ?? null, fornitore: f.cliente.soggetto?.ragione_sociale ?? null };
  }

  @Post(':id/agenzie')
  @Richiede('dati.modifica')
  async creaAgenzia(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: DatiAgenzia) {
    // senza subagente la provvigione è tutta di Decobrands: percentuale e regola del subagente non hanno senso
    if (!b.subagente_id && (b.pct_subagente != null || b.regola_mensile != null)) {
      throw new BadRequestException('Senza subagente la provvigione è tutta di Decobrands: percentuale e regola non si impostano');
    }
    soloResponsabile(req, b, { pct: null, regola: null });
    if (!b.mandante_id) throw new BadRequestException('Fornitore obbligatorio');
    if (!b.valido_dal) throw new BadRequestException('Data di inizio obbligatoria');
    if (b.valido_al && new Date(b.valido_al) <= new Date(b.valido_dal)) throw new BadRequestException('La data di fine deve essere dopo la data di inizio');
    return unico(() => this.db.$transaction(async (tx) => {
      const linea = b.linea ?? LINEA_RAPPRESENTANZA;
      await bloccaFornitori(tx, [BigInt(b.mandante_id!)]);
      const fornitore = await tx.mandanti.findUnique({ where: { id: BigInt(b.mandante_id!) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true, piva_numero: true } } } } } });
      if (!fornitore) throw new NotFoundException('Fornitore non trovato');
      await dopoChiusura(tx, fornitore.id, b.valido_dal!, agenziaNuovaChiusa, linea); // D-114 §19: creazione, niente da chiudere
      const cliente = await tx.clienti.findUnique({ where: { id: BigInt(id) }, include: { soggetto: { select: { ragione_sociale: true, piva_numero: true } } } });
      if (!cliente) throw new NotFoundException('Cliente non trovato');
      const sub = b.subagente_id ? await tx.agenti.findUnique({ where: { id: BigInt(b.subagente_id) } }) : null;
      if (b.subagente_id && !sub) throw new NotFoundException('Subagente non trovato');
      // D-166 §19: la % del subagente non supera la % che il fornitore riconosce a Decobrands
      if (b.pct_subagente != null) await controllaQuotaSubagente(tx, fornitore.id, b.sconto ?? 0, b.valido_dal!, b.pct_subagente, linea);
      // D-112, V13: la riga dello storico si legge bloccata e si consuma una volta sola (409 se già
      // usata): due agenzie con lo stesso storico_id non si sovrascrivono.
      let legame: interscambio_storico | null = null;
      if (b.storico_id) {
        const bloccate = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM interscambio_storico WHERE id = ${BigInt(b.storico_id)} FOR UPDATE`;
        legame = bloccate.length ? await tx.interscambio_storico.findUnique({ where: { id: BigInt(b.storico_id) } }) : null;
        if (!legame) throw new BadRequestException('Riga dello storico non trovata');
        if (legame.stato !== 'da_usare') throw new ConflictException('La riga dello storico è già stata usata per un\'altra agenzia');
      }
      if (legame && !stessaCoppia(
        legame,
        { id: cliente.id, piva: cliente.soggetto?.piva_numero ?? null, nome: cliente.soggetto?.ragione_sociale ?? null },
        { id: fornitore.id, piva: fornitore.cliente.soggetto?.piva_numero ?? null, nome: fornitore.cliente.soggetto?.ragione_sociale ?? null },
      )) {
        throw new BadRequestException('La riga dello storico è di un altro cliente o fornitore');
      }
      // D-35 §19: un solo periodo per cliente × fornitore × linea. L'EXCLUDE resta l'ultimo baluardo;
      // qui si dà un messaggio chiaro con l'agenzia che c'è già (id e date), invece del generico «sovrapposto».
      const esistente = await tx.interscambio.findFirst({
        where: {
          cliente_id: BigInt(id),
          mandante_id: BigInt(b.mandante_id!),
          linea,
          ...(b.valido_al ? { valido_dal: { lt: new Date(b.valido_al) } } : {}),
          OR: [{ valido_al: null }, { valido_al: { gt: new Date(b.valido_dal!) } }],
        },
        select: { id: true, valido_dal: true, valido_al: true },
      });
      if (esistente) {
        const periodo = esistente.valido_al ? `dal ${iso(esistente.valido_dal)} al ${iso(esistente.valido_al)}` : `dal ${iso(esistente.valido_dal)} e vale ancora`;
        throw new ConflictException(`C'è già un'agenzia per questo cliente e fornitore ${periodo}: aprila (id ${esistente.id}) per modificarla o chiudila con «Valido al» prima di crearne una nuova`);
      }
      const creato = await tx.interscambio.create({
        data: {
          cliente_id: BigInt(id),
          subagente_id: b.subagente_id ? BigInt(b.subagente_id) : null,
          mandante_id: BigInt(b.mandante_id!),
          linea, // D-226 §19
          sconto: b.sconto ?? 0,
          pct_subagente: b.pct_subagente === undefined ? null : b.pct_subagente,
          regola_mensile: b.regola_mensile ?? null,
          valido_dal: new Date(b.valido_dal!),
          valido_al: b.valido_al ? new Date(b.valido_al) : null,
        },
        include: {
          subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
        },
      });
      // D-227 §19: il codice del fornitore non sta più sull'interscambio (archivio): si scrive dal punto unico
      if (b.codice_cliente_fornitore) await scriviCodiceCliente(tx, BigInt(b.mandante_id!), BigInt(id), b.codice_cliente_fornitore.trim(), contesto(req));
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'create', entita: 'interscambio', entita_id: creato.id, esito: 'successo',
        dettaglio: {
          etichetta: `${cliente.soggetto?.ragione_sociale ?? ''} · ${fornitore.cliente.soggetto?.ragione_sociale ?? ''}`,
          subagente_id: creato.subagente_id === null ? null : String(creato.subagente_id),
          cliente_id: String(creato.cliente_id),
          mandante_id: String(creato.mandante_id),
          sconto: Number(creato.sconto),
          ...(legame ? { storico_id: String(legame.id) } : {}),
        },
      }, contesto(req));
      if (legame) await segnaUsata(tx, legame.id, creato.id, 'Agenzia creata dal CRM'); // D-112, stessa transazione
      await ricalcolaDocumentiAperti(tx, creato.mandante_id); // D-183: agenzia nuova → ricalcola gli aperti del fornitore
      const agenzia = mappaAgenzia(creato as never);
      await arricchisciCodici(tx, BigInt(id), [agenzia]); // D-227: il codice nella risposta viene dal punto unico
      return { ...agenzia, registro_id: String(ev.id) };
    }));
  }

  @Put(':id/agenzie/:aid')
  @Richiede('dati.modifica')
  async modificaAgenzia(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('aid', ParseIntPipe) aid: number, @Body() b: DatiAgenzia) {
    return unico(() => this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM interscambio WHERE id = ${BigInt(aid)} FOR UPDATE`;
      const prima = await tx.interscambio.findUnique({
        where: { id: BigInt(aid) },
        include: {
          subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
          cliente: { include: { soggetto: { select: { ragione_sociale: true } } } },
        },
      });
      if (!prima || prima.cliente_id !== BigInt(id)) throw new NotFoundException('Agenzia non trovata');
      // D-226 §19: la linea si legge dall'agenzia, mai dal browser
      if (b.linea !== undefined && b.linea !== prima.linea) throw new BadRequestException('La linea non corrisponde a quella dell\'agenzia');
      soloResponsabile(req, b, { pct: prima.pct_subagente === null ? null : Number(prima.pct_subagente), regola: prima.regola_mensile });
      if (b.subagente_id != null) {
        const sub = await tx.agenti.findUnique({ where: { id: BigInt(b.subagente_id) } });
        if (!sub) throw new NotFoundException('Subagente non trovato');
      }
      if (b.mandante_id !== undefined) {
        const fornitore = await tx.mandanti.findUnique({ where: { id: BigInt(b.mandante_id) } });
        if (!fornitore) throw new NotFoundException('Fornitore non trovato');
      }
      const dopoData = {
        subagente_id: b.subagente_id !== undefined ? (b.subagente_id === null ? null : BigInt(b.subagente_id)) : prima.subagente_id,
        mandante_id: b.mandante_id !== undefined ? BigInt(b.mandante_id) : prima.mandante_id,
        sconto: b.sconto !== undefined ? b.sconto : Number(prima.sconto),
        pct_subagente: b.pct_subagente !== undefined ? b.pct_subagente : (prima.pct_subagente === null ? null : Number(prima.pct_subagente)),
        regola_mensile: b.regola_mensile !== undefined ? b.regola_mensile : prima.regola_mensile,
        valido_dal: b.valido_dal !== undefined ? new Date(b.valido_dal) : prima.valido_dal,
        valido_al: b.valido_al !== undefined ? (b.valido_al ? new Date(b.valido_al) : null) : prima.valido_al,
      };
      // D-227 §19: il codice del fornitore si scrive dal punto unico (codici_mandante), non sull'interscambio
      if (b.codice_cliente_fornitore !== undefined) {
        const nuovo = b.codice_cliente_fornitore ? b.codice_cliente_fornitore.trim() : null;
        const attuale = await codiceClienteFornitore(tx, dopoData.mandante_id, prima.cliente_id, new Date());
        if ((attuale ?? null) !== (nuovo ?? null)) {
          await scriviCodiceCliente(tx, dopoData.mandante_id, prima.cliente_id, nuovo, contesto(req));
        }
      }
      if (dopoData.valido_al && dopoData.valido_al <= dopoData.valido_dal) throw new BadRequestException('La data di fine deve essere dopo la data di inizio');
      // senza subagente la provvigione è tutta di Decobrands: percentuale e regola del subagente non hanno senso
      if (dopoData.subagente_id == null && (dopoData.pct_subagente != null || dopoData.regola_mensile != null)) {
        throw new BadRequestException('Senza subagente la provvigione è tutta di Decobrands: percentuale e regola non si impostano');
      }
      // D-166 §19: la % del subagente non supera la % che il fornitore riconosce a Decobrands
      if (dopoData.pct_subagente != null) await controllaQuotaSubagente(tx, dopoData.mandante_id, dopoData.sconto, iso(dopoData.valido_dal)!, dopoData.pct_subagente, prima.linea);
      const campi = ['subagente_id', 'mandante_id', 'sconto', 'pct_subagente', 'regola_mensile', 'valido_dal', 'valido_al'] as const;
      const primaDiff: Record<string, unknown> = {};
      const dopoDiff: Record<string, unknown> = {};
      for (const c of campi) {
        let pv: unknown;
        let dv: unknown;
        if (c === 'subagente_id' || c === 'mandante_id') {
          pv = String((prima as Record<string, unknown>)[c]);
          dv = String(dopoData[c]);
        } else if (c === 'valido_dal' || c === 'valido_al') {
          pv = iso((prima as Record<string, unknown>)[c] as Date | null);
          dv = iso(dopoData[c] as Date | null);
        } else if (c === 'sconto') {
          pv = Number(prima.sconto);
          dv = dopoData.sconto;
        } else if (c === 'pct_subagente') {
          pv = prima.pct_subagente === null ? null : Number(prima.pct_subagente);
          dv = dopoData.pct_subagente;
        } else {
          pv = (prima as Record<string, unknown>)[c];
          dv = (dopoData as Record<string, unknown>)[c];
        }
        if (JSON.stringify(pv) !== JSON.stringify(dv)) {
          primaDiff[c] = pv;
          dopoDiff[c] = dv;
        }
      }
      if (Object.keys(dopoDiff).length === 0 && !prima.da_confermare) {
        const ag = await tx.interscambio.findUnique({
          where: { id: prima.id },
          include: {
            subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
            mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
          },
        });
        const agenzia = mappaAgenzia(ag as never);
        await arricchisciCodici(tx, prima.cliente_id, [agenzia]); // D-227: il codice nella risposta viene dal punto unico
        return agenzia;
      }
      // D-114 §19: nel periodo chiuso del fornitore l'agenzia non cambia i campi che spostano i soldi
      const cambiaFornitore = dopoData.mandante_id !== prima.mandante_id;
      await bloccaFornitori(tx, cambiaFornitore ? [prima.mandante_id, dopoData.mandante_id] : [prima.mandante_id]);
      const sensibile = ['subagente_id', 'mandante_id', 'sconto', 'pct_subagente', 'regola_mensile', 'valido_dal'].some((k) => k in dopoDiff);
      if (sensibile) {
        await dopoChiusura(tx, prima.mandante_id, iso(prima.valido_dal)!, agenziaChiusa, prima.linea);
        if (cambiaFornitore || iso(dopoData.valido_dal) !== iso(prima.valido_dal)) {
          await dopoChiusura(tx, dopoData.mandante_id, iso(dopoData.valido_dal)!, agenziaChiusa, prima.linea);
        }
      } else if ('valido_al' in dopoDiff) {
        // come fornitori.ts termina (D-51): né la vecchia né la nuova fine possono cadere entro la chiusura
        const alPrima = prima.valido_al ? iso(prima.valido_al) : null;
        const alNuovo = dopoData.valido_al ? iso(dopoData.valido_al) : null;
        if (alPrima) await dopoChiusura(tx, prima.mandante_id, alPrima, agenziaFinisce, prima.linea);
        if (alNuovo) await dopoChiusura(tx, dopoData.mandante_id, alNuovo, agenziaFinisce, prima.linea);
      }
      const dopo = await tx.interscambio.update({
        where: { id: prima.id },
        data: {
          subagente_id: dopoData.subagente_id,
          mandante_id: dopoData.mandante_id,
          sconto: dopoData.sconto,
          pct_subagente: dopoData.pct_subagente,
          regola_mensile: dopoData.regola_mensile,
          valido_dal: dopoData.valido_dal,
          valido_al: dopoData.valido_al,
          da_confermare: false, // D-159: modificarla la conferma
        },
        include: {
          subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
        },
      });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'interscambio', entita_id: prima.id, esito: 'successo',
        dettaglio: {
          etichetta: `${prima.cliente?.soggetto?.ragione_sociale ?? ''} · ${prima.mandante?.cliente?.soggetto?.ragione_sociale ?? ''}`,
          prima: primaDiff,
          dopo: dopoDiff,
          ...(prima.da_confermare ? { confermata: true } : {}),
        },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, prima.mandante_id); // D-183: agenzia cambiata → ricalcola gli aperti
      if (cambiaFornitore) await ricalcolaDocumentiAperti(tx, dopoData.mandante_id); // e quelli del fornitore nuovo
      const agenzia = mappaAgenzia(dopo as never);
      await arricchisciCodici(tx, prima.cliente_id, [agenzia]); // D-227: il codice nella risposta viene dal punto unico
      return { ...agenzia, registro_id: String(ev.id) };
    }));
  }

  /** D-159: conferma un'agenzia del vecchio CRM così com'è (diventa un'agenzia normale). */
  @Post(':id/agenzie/:aid/conferma')
  @Richiede('dati.modifica')
  async confermaAgenzia(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('aid', ParseIntPipe) aid: number) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM interscambio WHERE id = ${BigInt(aid)} FOR UPDATE`;
      const prima = await tx.interscambio.findUnique({
        where: { id: BigInt(aid) },
        include: {
          subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
          cliente: { include: { soggetto: { select: { ragione_sociale: true } } } },
        },
      });
      if (!prima || prima.cliente_id !== BigInt(id)) throw new NotFoundException('Agenzia non trovata');
      if (!prima.da_confermare) {
        const agenzia = mappaAgenzia(prima as never);
        await arricchisciCodici(tx, prima.cliente_id, [agenzia]); // D-227
        return agenzia;
      }
      const dopo = await tx.interscambio.update({
        where: { id: prima.id },
        data: { da_confermare: false },
        include: {
          subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
        },
      });
      await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'interscambio', entita_id: prima.id, esito: 'successo',
        dettaglio: {
          etichetta: `${prima.cliente?.soggetto?.ragione_sociale ?? ''} · ${prima.mandante?.cliente?.soggetto?.ragione_sociale ?? ''}`,
          prima: { da_confermare: true },
          dopo: { da_confermare: false },
        },
      }, contesto(req));
      const agenzia = mappaAgenzia(dopo as never);
      await arricchisciCodici(tx, prima.cliente_id, [agenzia]); // D-227
      return agenzia;
    });
  }

  @Delete(':id/agenzie/:aid')
  @HttpCode(204)
  @Richiede('dati.modifica')
  async eliminaAgenzia(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('aid', ParseIntPipe) aid: number) {
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM interscambio WHERE id = ${BigInt(aid)} FOR UPDATE`;
      const a = await tx.interscambio.findUnique({
        where: { id: BigInt(aid) },
        include: {
          cliente: { include: { soggetto: { select: { ragione_sociale: true } } } },
          mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
        },
      });
      if (!a || a.cliente_id !== BigInt(id)) throw new NotFoundException('Agenzia non trovata');
      // D-114 §19: nel periodo chiuso del fornitore l'agenzia non si elimina (D-51 esteso a interscambio)
      await bloccaFornitori(tx, [a.mandante_id]);
      await dopoChiusura(tx, a.mandante_id, iso(a.valido_dal)!, agenziaChiusa, a.linea);
      // D-139: la FK degli sconti è RESTRICT; senza questo controllo la delete darebbe 500
      if (await tx.sconti.count({ where: { interscambio_id: a.id } })) {
        throw new ConflictException('L\'agenzia ha sconti storici: si chiude, non si elimina');
      }
      await tx.interscambio.delete({ where: { id: a.id } });
      await logEvent(tx, {
        tipo: 'crud', azione: 'delete', entita: 'interscambio', entita_id: a.id, esito: 'successo',
        dettaglio: {
          etichetta: `${a.cliente?.soggetto?.ragione_sociale ?? ''} · ${a.mandante?.cliente?.soggetto?.ragione_sociale ?? ''}`,
          interscambio_id: String(a.id),
          subagente_id: a.subagente_id === null ? null : String(a.subagente_id),
          cliente_id: String(a.cliente_id),
          mandante_id: String(a.mandante_id),
          codice_cliente_fornitore: a.codice_cliente_fornitore,
          sconto: Number(a.sconto),
        },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, a.mandante_id); // D-183: agenzia eliminata → ricalcola gli aperti
    });
  }
}

/** Errori del database come risposte: periodo sovrapposto (EXCLUDE) 409, CHECK 400, riferimento 409. */
export async function unico<T>(fn: () => Promise<T>, sovrapposto = 'Periodo sovrapposto per questo cliente/fornitore') {
  try {
    return await fn();
  } catch (e) {
    const anyErr = e as { code?: string; cause?: { originalCode?: string; originalMessage?: string } } & Error;
    const code = anyErr.code ?? anyErr.cause?.originalCode;
    if (code === '23P01') throw new ConflictException(sovrapposto);
    if (code === '23514') throw new BadRequestException('Valore non ammesso');
    if (code === 'P2003') throw new ConflictException('Riferimento non valido');
    throw e;
  }
}