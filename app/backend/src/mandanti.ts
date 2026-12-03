import {
  BadRequestException, Body, applyDecorators, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, Put, Query, Req, Res,
} from '@nestjs/common';
import { Prisma, type mandanti, type provvigioni_scaglioni } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import type { Request, Response } from 'express';
import { Richiede, contesto } from './accesso';
import { unico } from './clienti';
import { modificheDi } from './modifiche';
import { giornoRoma, iso, nomeAgente, ultimaChiusura, type Linea, LINEE, LINEA_RAPPRESENTANZA } from './motore/dati';
import { piuGiorni } from './motore/motore';
import { aggiornaAnomalieFornitore, aggiornaPratica, ricalcolaDocumentiAperti } from './pratiche';
import { PrismaService } from './prisma.service';
import { logEvent } from './registro';
import { pivaTesto } from './soggetti';

// Fornitori e scaglioni (F1-A1, §7.4, §8.1). Le anagrafiche (ragione sociale, P.IVA, paese) vengono da
// Integra e si leggono da fornitori_versioni: qui si modificano solo le regole del CRM.

// Campo facoltativo che non accetta null: @IsOptional lascerebbe passare null su colonne NOT NULL (500)
export const Facoltativo = () => ValidateIf((_o, v) => v !== undefined);

class ModificaFornitore {
  @Facoltativo() @IsInt() @Min(0) giorni_attesa_conferma?: number;
  @Facoltativo() @IsInt() @Min(1) @Max(28) giorno_bollettino?: number;
  @Facoltativo() @IsIn(['maturato', 'fatturato']) tipo_provvigione?: string;
  @Facoltativo() @IsInt() @Min(0) giorni_incasso?: number;
  // D-183 §19: le spese in fattura entrano nella base della provvigione? predefinito no (escluse)
  @Facoltativo() @IsBoolean() spese_base_provvigione?: boolean;
  // D-199 §19: come si raggruppano le righe per lo scaglione (sconto medio o per sconto di riga)
  @Facoltativo() @IsIn(['documento', 'riga']) raggruppamento?: 'documento' | 'riga';
  // D-200 §19: solo sconti esatti (±0,05) per lo scaglione, altrimenti anomalia; false = a fascia
  @Facoltativo() @IsBoolean() scaglioni_esatti?: boolean;
  // D-223 §19: il primo documento che arriva è già la conferma d'ordine
  @Facoltativo() @IsBoolean() primo_documento_conferma?: boolean;
  // D-243 §19: esserci in `mandanti` = abilitato alla Rappresentanza; `attivo` lo disattiva
  @Facoltativo() @IsBoolean() attivo?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

class NuovoMandante {
  @IsInt() @Min(1) cliente_id!: number;
}


// Percentuali come le colonne NUMERIC(5,2) con CHECK 0–100 (§4.2.2, §4.2.3)
const Pct = () => applyDecorators(IsNumber({ maxDecimalPlaces: 2 }), Min(0), Max(100));

class ScaglioneNuovo {
  @Pct() sconto_min!: number;
  @Pct() pct_agente!: number;
  @Pct() pct_subagente!: number;
}

// Data 'aaaa-mm-gg' valida (2026-02-30 no)
export const Data = () => applyDecorators(Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data nel formato aaaa-mm-gg' }), IsISO8601({ strict: true }));

class ScaglioniVersione {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => ScaglioneNuovo) scaglioni!: ScaglioneNuovo[];
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}
class NuovePercentuali extends ScaglioniVersione {
  @Data() valido_dal!: string;
}

class NuovaEccezione {
  @IsInt() subagente_id!: number;
  @IsInt() mandante_id!: number;
  @Pct() sconto_min!: number;
  @Pct() pct_personale!: number;
  @Data() valido_dal!: string;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}
class ModificaEccezione {
  @Pct() pct_personale!: number;
  @Facoltativo() @Data() valido_dal?: string;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}
class CambiaEccezione {
  @Pct() pct_personale!: number;
  @Data() dal!: string;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}
class TerminaEccezione {
  @Data() al!: string;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}
class FiltroEccezioni {
  @IsOptional() @Type(() => Number) @IsInt() subagente_id?: number;
  @IsOptional() @Type(() => Number) @IsInt() mandante_id?: number;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}

type Db = Prisma.TransactionClient | PrismaService;
const nomeSub = (s: { soggetto: { ragione_sociale: string; cognome: string | null; nome: string | null } }) => nomeAgente(s.soggetto); // D-225: nome dal soggetto

/** Versioni delle percentuali del fornitore, dalla più recente; in vigore = la più recente con valido_dal ≤ oggi (D-25).
 *  Per ogni scaglione le eccezioni personali che valgono in qualche giorno della versione (D-51). D-226 §19: tutto per linea. */
async function percentualiFornitore(db: Db, fid: bigint, linea: string = LINEA_RAPPRESENTANZA) {
  const oggi = giornoRoma(new Date());
  const [sc, agenzie, ecc, chiusura] = await Promise.all([
    db.provvigioni_scaglioni.findMany({ where: { mandante_id: fid, linea }, orderBy: [{ valido_dal: 'desc' }, { sconto_min: 'asc' }] }),
    db.interscambio.findMany({ where: { mandante_id: fid, linea }, select: { sconto: true } }),
    db.provvigioni_eccezioni.findMany({
      where: { mandante_id: fid, linea }, include: { agente: { select: { soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } } }, orderBy: [{ valido_dal: 'asc' }, { id: 'asc' }],
    }),
    ultimaChiusura(db, fid, linea),
  ]);
  const date = [...new Set(sc.map((s) => iso(s.valido_dal)))];
  const in_vigore = date.find((d) => d <= oggi) ?? null;
  return {
    in_vigore,
    versioni: date.map((d, i) => {
      const fino = date[i - 1]; // la versione dopo (date in ordine decrescente)
      const righe = sc.filter((s) => iso(s.valido_dal) === d);
      // agenzia sullo scaglione con la soglia più alta ≤ suo sconto, come il motore (§5.1)
      const sogliaDi = (sconto: Prisma.Decimal) => righe.filter((r) => r.sconto_min.lte(sconto)).pop();
      return {
        valido_dal: d,
        in_vigore: d === in_vigore,
        modificabile: !chiusura || d > chiusura, // D-51: correggi/elimina solo fuori dal periodo chiuso (lo ricontrolla la scrittura)
        scaglioni: righe.map((s) => ({
          ...mappaScaglione(s),
          dal_fornitore: Number(s.pct_agente), // D-166: il fornitore paga solo la % di Decobrands
          clienti: agenzie.filter((a) => sogliaDi(a.sconto) === s).length,
          eccezioni: ecc
            .filter((e) => e.sconto_min.equals(s.sconto_min) && (!fino || iso(e.valido_dal) < fino) && (!e.valido_al || iso(e.valido_al) > d))
            .map((e) => ({
              id: String(e.id), subagente_id: String(e.subagente_id), subagente: nomeSub(e.agente), pct_personale: Number(e.pct_personale),
              valido_dal: iso(e.valido_dal), valido_al: e.valido_al ? iso(e.valido_al) : null,
            })),
        })),
      };
    }),
  };
}

/** Giorno 'aaaa-mm-gg' dalla rotta, 400 se non è una data vera. */
function giornoDa(d: string) {
  const t = Date.parse(d);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(t) || iso(new Date(t)) !== d) throw new BadRequestException('Data nel formato aaaa-mm-gg');
  return new Date(t);
}

/** 'aaaa-mm-gg' → 'gg/mm/aaaa' per i messaggi rivolti a chi usa l'app (D-168). */
export const ggmmaaaa = (d: string) => { const [a, m, g] = d.split('-'); return g + '/' + m + '/' + a; };

/** D-51 §19: un cambio vale da una data in poi e la data non cade in un periodo chiuso; 409 altrimenti. */
export async function dopoChiusura(tx: Db, fid: bigint, data: string, testo: (chiusura: string) => string, linea: string = LINEA_RAPPRESENTANZA) {
  const c = await ultimaChiusura(tx, fid, linea);
  if (c && data <= c) throw new ConflictException(testo(c));
}
const usate = (d: string) => (c: string) =>
  `Le percentuali dal ${ggmmaaaa(d)} sono già usate in un periodo chiuso (fino al ${ggmmaaaa(c)}): crea una versione nuova da una data successiva`;

/** Fornitore bloccato per la transazione (V13): una scrittura di percentuali o eccezioni alla volta. */
async function mandanteBloccato(tx: Db, id: number | bigint) {
  await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${BigInt(id)} FOR UPDATE`;
  const f = await tx.mandanti.findUnique({ where: { id: BigInt(id) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true, piva_paese: true, piva_numero: true } } } } } });
  if (!f) throw new NotFoundException('Mandante non trovato');
  return f;
}

/** Soglie della versione che precede e di quella che segue la data (null se non c'è). */
async function versioniVicine(tx: Db, fid: bigint, dal: Date, linea: string = LINEA_RAPPRESENTANZA) {
  const soglie = async (v: { valido_dal: Date } | null) => v && {
    data: iso(v.valido_dal),
    soglie: (await tx.provvigioni_scaglioni.findMany({ where: { mandante_id: fid, linea, valido_dal: v.valido_dal } })).map((x) => Number(x.sconto_min)),
  };
  const [prima, dopo] = await Promise.all([
    tx.provvigioni_scaglioni.findFirst({ where: { mandante_id: fid, linea, valido_dal: { lt: dal } }, orderBy: { valido_dal: 'desc' } }),
    tx.provvigioni_scaglioni.findFirst({ where: { mandante_id: fid, linea, valido_dal: { gt: dal } }, orderBy: { valido_dal: 'asc' } }),
  ]);
  return { prima: await soglie(prima), dopo: await soglie(dopo) };
}

/** Ogni versione ha tutte le soglie di quella che la precede, anche quando se ne infila una fra due: il motore
 *  sceglie la versione per soglia e una soglia omessa resterebbe in vigore con la versione vecchia (D-25, D-51). */
async function controllaSoglie(tx: Db, fid: bigint, dal: Date, scaglioni: ScaglioneNuovo[], linea: string = LINEA_RAPPRESENTANZA) {
  const soglie = scaglioni.map((s) => s.sconto_min);
  if (new Set(soglie).size !== soglie.length) throw new BadRequestException('Uno sconto è ripetuto');
  const { prima, dopo } = await versioniVicine(tx, fid, dal, linea);
  const manca = prima?.soglie.find((x) => !soglie.includes(x));
  if (manca !== undefined) throw new BadRequestException(`Manca lo sconto ${manca} %: la versione comprende tutti gli scaglioni di quella dal ${ggmmaaaa(prima!.data)}`);
  const nuova = dopo && soglie.find((x) => !dopo.soglie.includes(x));
  if (nuova != null) {
    throw new BadRequestException(`La versione dal ${ggmmaaaa(dopo!.data)} non ha lo sconto ${nuova} %: aggiungilo prima a quella versione o toglilo da questa`);
  }
}

/** Un'eccezione valida fra `dal` e la versione dopo deve trovare la sua soglia fra quelle che restano (D-51). */
async function controllaOrfane(tx: Db, fid: bigint, dal: Date, restano: number[], fino: string | undefined, linea: string = LINEA_RAPPRESENTANZA) {
  const orfana = await tx.provvigioni_eccezioni.findFirst({
    where: {
      mandante_id: fid, linea, sconto_min: { notIn: restano },
      ...(fino ? { valido_dal: { lt: new Date(fino) } } : {}),
      OR: [{ valido_al: null }, { valido_al: { gt: dal } }],
    },
  });
  if (orfana) {
    throw new ConflictException(`Ci sono eccezioni personali sullo sconto ${Number(orfana.sconto_min)} % in questo periodo: terminale o lascia lo sconto nella versione`);
  }
}
/** D-166 §19: la % del subagente non supera la % che il fornitore riconosce a Decobrands. */
function controllaPct(scaglioni: ScaglioneNuovo[]) {
  const s = scaglioni.find((x) => x.pct_subagente > x.pct_agente);
  if (s) throw new BadRequestException(`Sullo sconto ${s.sconto_min} % la percentuale del subagente (${s.pct_subagente}) supera quella dal fornitore (${s.pct_agente})`);
}

/** D-166 §19: % che il fornitore riconosce a Decobrands sullo scaglione in vigore alla data (soglia più
 *  alta ≤ sconto, versione più recente ≤ data, come il motore `scaglione`). Null se non c'è. */
export async function pctAgenteAllaData(tx: Db, fid: bigint, sconto: number, dal: string, linea: string = LINEA_RAPPRESENTANZA) {
  const sc = await tx.provvigioni_scaglioni.findFirst({
    where: { mandante_id: fid, linea, sconto_min: { lte: sconto }, valido_dal: { lte: new Date(dal) } },
    orderBy: [{ sconto_min: 'desc' }, { valido_dal: 'desc' }],
  });
  return sc ? Number(sc.pct_agente) : null;
}

/** D-166 §19: la % del subagente (eccezione personale o agenzia) non supera la % dal fornitore. */
export async function controllaQuotaSubagente(tx: Db, fid: bigint, sconto: number, dal: string, pctSubagente: number, linea: string = LINEA_RAPPRESENTANZA) {
  const pctAgente = await pctAgenteAllaData(tx, fid, sconto, dal, linea);
  if (pctAgente != null && pctSubagente > pctAgente) {
    throw new BadRequestException(`La percentuale del subagente (${pctSubagente}) supera quella dal fornitore (${pctAgente} % su questo scaglione)`);
  }
}

const righeScaglioni = (fid: bigint, dal: Date, scaglioni: ScaglioneNuovo[], linea: string) =>
  scaglioni.map((s) => ({ mandante_id: fid, linea, valido_dal: dal, sconto_min: s.sconto_min, pct_agente: s.pct_agente, pct_subagente: s.pct_subagente }));
const perEvento = (scaglioni: { sconto_min: number | Prisma.Decimal; pct_agente: number | Prisma.Decimal; pct_subagente: number | Prisma.Decimal }[]) =>
  scaglioni.map((s) => ({ sconto_min: Number(s.sconto_min), pct_agente: Number(s.pct_agente), pct_subagente: Number(s.pct_subagente) }));

const CAMPI_REGOLE =['giorni_attesa_conferma', 'giorno_bollettino', 'tipo_provvigione', 'giorni_incasso', 'spese_base_provvigione', 'raggruppamento', 'scaglioni_esatti', 'primo_documento_conferma', 'attivo', 'note'] as const;

type MandanteConCliente = mandanti & { cliente: { soggetto: { id: bigint; codice: string; ragione_sociale: string; piva_paese: string | null; piva_numero: string | null; paese: string } } };
function mappaMandante(f: MandanteConCliente, codice: string | null) {
  const s = f.cliente.soggetto;
  return {
    id: String(f.id),
    ragione_sociale: s?.ragione_sociale ?? null,
    piva: pivaTesto(s?.piva_paese ?? null, s?.piva_numero ?? null),
    piva_paese: s?.piva_paese ?? null,
    piva_numero: s?.piva_numero ?? null,
    paese: s?.paese ?? null,
    codice_integra: codice,
    soggetto_id: s ? String(s.id) : null, // D-224: il master descrive il ruolo
    soggetto_codice: s?.codice ?? null,
    cliente_id: String(f.cliente_id),
    giorni_attesa_conferma: f.giorni_attesa_conferma,
    giorno_bollettino: f.giorno_bollettino,
    tipo_provvigione: f.tipo_provvigione,
    giorni_incasso: f.giorni_incasso,
    spese_base_provvigione: f.spese_base_provvigione, // D-183
    raggruppamento: f.raggruppamento, // D-199
    scaglioni_esatti: f.scaglioni_esatti, // D-200
    primo_documento_conferma: f.primo_documento_conferma, // D-223
    note: f.note,
    attivo: f.attivo,
  };
}

function mappaScaglione(s: provvigioni_scaglioni) {
  return {
    id: String(s.id),
    sconto_min: Number(s.sconto_min),
    pct_agente: Number(s.pct_agente),
    pct_subagente: Number(s.pct_subagente),
    valido_dal: s.valido_dal.toISOString().slice(0, 10),
    linea: s.linea, // D-226 §19
  };
}

class LineaQuery {
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
  @IsOptional() @Type(() => Boolean) solo_abilitati?: boolean; // D-236 §19: solo i fornitori abilitati alla linea (ricerca)
}

@Controller('mandanti')
export class MandantiController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Richiede('dati.consulta')
  async elenco(@Query() q: LineaQuery) {
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const [mandanti, conti] = await Promise.all([
      this.db.mandanti.findMany({
        where: q.solo_abilitati ? { attivo: true } : undefined, // D-243 §19: la ricerca vede solo i mandanti attivi
        include: {
          cliente: { include: { soggetto: { select: { id: true, codice: true, ragione_sociale: true, piva_paese: true, piva_numero: true, paese: true } } } },
        },
        orderBy: { id: 'asc' },
      }),
      // scaglioni in vigore oggi: le soglie con valido_dal ≤ oggi, una per sconto (D-25)
      this.db.$queryRaw<{ mandante_id: bigint; n: number }[]>`
        SELECT mandante_id, count(DISTINCT sconto_min)::int AS n FROM provvigioni_scaglioni
        WHERE valido_dal <= ${giornoRoma(new Date())}::date AND linea = ${linea} GROUP BY mandante_id`,
    ]);
    const contoPer = new Map(conti.map((c) => [String(c.mandante_id), c.n]));
    return mandanti.map((f) => ({
      ...mappaMandante(f, f.cliente.codice ?? null), // D-228 §19: il codice di ruolo di Integra sta sulla tabella clienti
      scaglioni: contoPer.get(String(f.id)) ?? 0,
    }));
  }

  /** D-113, V12: gli sconti degli scaglioni in vigore (ultima versione non futura) di ogni fornitore,
   *  per l'aiuto della finestra dell'agenzia. Il calcolo sta qui, non nel browser. */
  @Get('sconti-in-vigore')
  @Richiede('dati.consulta')
  async scontiInVigore(@Query() q: LineaQuery) {
    const righe = await this.db.provvigioni_scaglioni.findMany({
      where: { valido_dal: { lte: new Date(giornoRoma(new Date())) }, linea: q.linea ?? LINEA_RAPPRESENTANZA },
      orderBy: [{ valido_dal: 'asc' }, { sconto_min: 'asc' }],
      select: { mandante_id: true, valido_dal: true, sconto_min: true },
    });
    // ordinate per data: l'ultima riga di ogni fornitore è la versione in vigore
    const ultima = new Map<string, Date>();
    for (const r of righe) ultima.set(String(r.mandante_id), r.valido_dal);
    const perFornitore = new Map<string, number[]>();
    for (const r of righe) {
      const k = String(r.mandante_id);
      if (r.valido_dal.getTime() !== ultima.get(k)!.getTime()) continue;
      const sconti = perFornitore.get(k) ?? [];
      const sconto = Number(r.sconto_min);
      if (!sconti.includes(sconto)) sconti.push(sconto);
      perFornitore.set(k, sconti);
    }
    return [...perFornitore].map(([mandante_id, sconti]) => ({ mandante_id, sconti }));
  }

  @Get(':id')
  @Richiede('dati.consulta')
  async dettaglio(@Param('id', ParseIntPipe) id: number, @Query() q: LineaQuery) {
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const [f, inVigore] = await Promise.all([
      this.db.mandanti.findUnique({
        where: { id: BigInt(id) },
        include: {
          cliente: { include: { soggetto: { select: { id: true, codice: true, ragione_sociale: true, piva_paese: true, piva_numero: true, paese: true } } } },
          scaglioni: { where: { linea }, orderBy: { sconto_min: 'asc' } },
          agenzie: { where: { linea }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true, piva_paese: true, piva_numero: true } } } }, subagente: { select: { id: true, codice: true, soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } } } },
        },
      }),
      // D-113: senza una versione delle percentuali valida oggi la pratica non si apre
      this.db.provvigioni_scaglioni.findFirst({
        where: { mandante_id: BigInt(id), linea, valido_dal: { lte: new Date(giornoRoma(new Date())) } }, select: { id: true },
      }),
    ]);
    if (!f) throw new NotFoundException('Mandante non trovato');
    return {
      ...mappaMandante(f, f.cliente.codice ?? null), // D-228 §19: il codice di ruolo di Integra sta sulla tabella clienti
      mancano_scaglioni: !inVigore, // D-113
      storico: await modificheDi(this.db, [{ entita: 'mandante', entita_id: f.id }, { entita: 'soggetto', entita_id: f.cliente.soggetto_id }]),
      scaglioni: f.scaglioni.map(mappaScaglione),
      clienti_seguiti: f.agenzie.map((a) => ({
        id: String(a.id),
        cliente_id: String(a.cliente_id),
        cliente: a.cliente.soggetto?.ragione_sociale ?? null,
        piva: pivaTesto(a.cliente.soggetto?.piva_paese ?? null, a.cliente.soggetto?.piva_numero ?? null),
        subagente_id: a.subagente_id ? String(a.subagente_id) : null,
        subagente: a.subagente ? nomeAgente(a.subagente.soggetto) : null,
        codice: a.subagente?.codice ?? null,
        codice_cliente_fornitore: a.codice_cliente_fornitore,
        sconto: Number(a.sconto),
        pct_subagente: a.pct_subagente === null ? null : Number(a.pct_subagente),
        regola_mensile: a.regola_mensile,
        valido_dal: a.valido_dal.toISOString().slice(0, 10),
        valido_al: a.valido_al ? a.valido_al.toISOString().slice(0, 10) : null,
      })),
    };
  }

  @Put(':id')
  @Richiede('dati.condizioni')
  async modifica(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: ModificaFornitore) {
    return this.db.$transaction(async (tx) => {
      const prima = await mandanteBloccato(tx, id); // V13
      const aggiornamenti: Record<string, unknown> = {};
      for (const c of CAMPI_REGOLE) {
        const v = (b as Record<string, unknown>)[c];
        if (v !== undefined) aggiornamenti[c] = v;
      }
      const primaDiff: Record<string, unknown> = {};
      const dopoDiff: Record<string, unknown> = {};
      for (const c of CAMPI_REGOLE) {
        if (aggiornamenti[c] !== undefined && aggiornamenti[c] !== (prima as Record<string, unknown>)[c]) {
          primaDiff[c] = (prima as Record<string, unknown>)[c];
          dopoDiff[c] = aggiornamenti[c];
        }
      }
      if (Object.keys(dopoDiff).length === 0) {
        return { ...mappaMandante(prima as never, prima.cliente.codice ?? null) }; // D-228 §19
      }
      // D-121 §19: il tipo di provvigione non cambia dopo la prima chiusura; D-263: la chiusura è solo la liquidazione
      // D-226 §19: tipo_provvigione è del fornitore, vale ogni linea
      if (dopoDiff.tipo_provvigione !== undefined && await ultimaChiusura(tx, prima.id, null)) {
        throw new ConflictException('Il tipo di provvigione non si cambia dopo la prima liquidazione');
      }
      const dopo = await tx.mandanti.update({ where: { id: BigInt(id) }, data: aggiornamenti, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true, piva_paese: true, piva_numero: true, paese: true } } } } } });
      await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'mandante', entita_id: prima.id, esito: 'successo',
        dettaglio: { etichetta: prima.cliente.soggetto?.ragione_sociale ?? '', prima: primaDiff, dopo: dopoDiff },
      }, contesto(req));
      // D-183: il cambio dell'accordo sulle spese ricalcola i documenti aperti del fornitore (i congelati restano)
      if (dopoDiff.spese_base_provvigione !== undefined) await ricalcolaDocumentiAperti(tx, prima.id);
      // D-199: il cambio del raggruppamento ricalcola i documenti aperti (i congelati restano, D-183)
      if (dopoDiff.raggruppamento !== undefined) await ricalcolaDocumentiAperti(tx, prima.id);
      // D-200: il cambio del modo di scelta della soglia ricalcola i documenti aperti (i congelati restano, D-183)
      if (dopoDiff.scaglioni_esatti !== undefined) await ricalcolaDocumentiAperti(tx, prima.id);
      // D-223: il cambio del predefinito «primo documento = conferma» ricalcola lo stato delle pratiche del fornitore
      // (solo quelle il cui stato può cambiare: non fatturate, non annullate)
      if (dopoDiff.primo_documento_conferma !== undefined) {
        const testate = await tx.ordini_fornitore_testata.findMany({ where: { mandante_id: prima.id, stato: { not: 'fatturato' }, annullata_il: null }, select: { id: true } });
        for (const x of testate) await aggiornaPratica(tx, x.id, contesto(req), 'condizioni del fornitore cambiate');
      }
      // D-199/D-200: questi cambi possono aprire o chiudere anomalie di provvigione: aggiornale subito
      if (dopoDiff.raggruppamento !== undefined || dopoDiff.scaglioni_esatti !== undefined) await aggiornaAnomalieFornitore(tx, prima.id);
      return { ...mappaMandante(dopo as never, dopo.cliente.codice ?? null) }; // D-228 §19
    });
  }

  /** D-243 §19: aggiungi un cliente come mandante (con le impostazioni predefinite). Esserci = abilitato. */
  @Post()
  @Richiede('dati.condizioni')
  async aggiungi(@Req() req: Request, @Body() b: NuovoMandante) {
    return this.db.$transaction(async (tx) => {
      const cliente = await tx.clienti.findUnique({ where: { id: BigInt(b.cliente_id) }, include: { soggetto: { select: { ragione_sociale: true } } } });
      if (!cliente) throw new NotFoundException('Cliente non trovato');
      if (await tx.mandanti.findUnique({ where: { cliente_id: cliente.id } })) throw new ConflictException('Questo cliente è già un mandante');
      const m = await tx.mandanti.create({ data: { cliente_id: cliente.id }, include: { cliente: { include: { soggetto: { select: { id: true, codice: true, ragione_sociale: true, piva_paese: true, piva_numero: true, paese: true } } } } } });
      await logEvent(tx, {
        tipo: 'crud', azione: 'create', entita: 'mandante', entita_id: m.id, esito: 'successo',
        dettaglio: { etichetta: cliente.soggetto?.ragione_sociale ?? '', cliente_id: String(cliente.id) },
      }, contesto(req));
      return mappaMandante(m, cliente.codice ?? null);
    });
  }

  /** D-243 §19: togli un mandante. Con fatti (pratiche, bollettini, scaglioni, eccezioni, agenzie, codici)
   *  si disattiva soltanto (`attivo=false`); senza fatti si cancella. */
  @Delete(':id')
  @HttpCode(200)
  @Richiede('dati.condizioni')
  async togli(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      const m = await tx.mandanti.findUnique({ where: { id: BigInt(id) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } });
      if (!m) throw new NotFoundException('Mandante non trovato');
      const fatti = await Promise.all([
        tx.ordini_fornitore_testata.count({ where: { mandante_id: m.id } }),
        tx.bollettini_testata.count({ where: { mandante_id: m.id } }),
        tx.provvigioni_scaglioni.count({ where: { mandante_id: m.id } }),
        tx.provvigioni_eccezioni.count({ where: { mandante_id: m.id } }),
        tx.interscambio.count({ where: { mandante_id: m.id } }),
        tx.documenti_in_arrivo.count({ where: { mandante_id: m.id } }),
        tx.codici_mandante.count({ where: { mandante_id: m.id } }),
      ]);
      const haFatti = fatti.some((n) => n > 0);
      if (haFatti) {
        await tx.mandanti.update({ where: { id: m.id }, data: { attivo: false } });
        await logEvent(tx, { tipo: 'crud', azione: 'update', entita: 'mandante', entita_id: m.id, esito: 'successo', dettaglio: { etichetta: m.cliente.soggetto?.ragione_sociale ?? '', prima: { attivo: true }, dopo: { attivo: false } } }, contesto(req));
        return { ...mappaMandante({ ...m, attivo: false } as never, m.cliente.codice ?? null), disattivato: true };
      }
      await tx.mandanti.delete({ where: { id: m.id } });
      await logEvent(tx, { tipo: 'crud', azione: 'delete', entita: 'mandante', entita_id: m.id, esito: 'successo', dettaglio: { etichetta: m.cliente.soggetto?.ragione_sociale ?? '' } }, contesto(req));
      return { disattivato: false };
    });
  }

  @Get(':id/percentuali')
  @Richiede('dati.consulta')
  async percentuali(@Param('id', ParseIntPipe) id: number, @Query() q: LineaQuery) {
    if (!(await this.db.mandanti.findUnique({ where: { id: BigInt(id) } }))) throw new NotFoundException('Fornitore non trovato');
    return percentualiFornitore(this.db, BigInt(id), q.linea ?? LINEA_RAPPRESENTANZA);
  }

  /** Nuove percentuali da una data (§4.2.2, §5.11, D-25, D-51): una versione di tutti gli scaglioni, anche
   *  fra due esistenti, purché dopo l'ultima chiusura. Le eccezioni personali non si copiano (D-51). */
  @Post(':id/percentuali')
  @Richiede('dati.condizioni')
  async nuovePercentuali(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: NuovePercentuali) {
    return this.db.$transaction(async (tx) => {
      const f = await mandanteBloccato(tx, id);
      const linea = b.linea ?? LINEA_RAPPRESENTANZA;
      await dopoChiusura(tx, f.id, b.valido_dal, (c) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: le nuove percentuali devono valere da una data successiva`, linea);
      const dal = new Date(b.valido_dal);
      if (await tx.provvigioni_scaglioni.findFirst({ where: { mandante_id: f.id, linea, valido_dal: dal } })) {
        throw new BadRequestException(`Ci sono già percentuali dal ${ggmmaaaa(b.valido_dal)}: usa la correzione`);
      }
      await controllaSoglie(tx, f.id, dal, b.scaglioni, linea);
      controllaPct(b.scaglioni); // D-166
      await tx.provvigioni_scaglioni.createMany({ data: righeScaglioni(f.id, dal, b.scaglioni, linea) });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'create', entita: 'scaglione', entita_id: f.id, esito: 'successo', // un evento per versione (§15.2.2)
        dettaglio: { etichetta: `${f.cliente.soggetto?.ragione_sociale ?? ''} · dal ${b.valido_dal}`, mandante_id: String(f.id), linea, valido_dal: b.valido_dal, scaglioni: perEvento(b.scaglioni) },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, f.id); // D-183: scaglioni/percentuali cambiate → ricalcola gli aperti (i congelati restano)
      return { ...(await percentualiFornitore(tx, f.id, linea)), registro_id: String(ev.id) };
    });
  }

  /** Correzione di una versione (D-51): solo se vale dopo l'ultima chiusura; sostituisce le sue righe. */
  @Put(':id/percentuali/:valido_dal')
  @Richiede('dati.condizioni')
  async correggiPercentuali(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('valido_dal') d: string, @Body() b: ScaglioniVersione) {
    const dal = giornoDa(d);
    return this.db.$transaction(async (tx) => {
      const f = await mandanteBloccato(tx, id);
      const linea = b.linea ?? LINEA_RAPPRESENTANZA;
      const prima = await tx.provvigioni_scaglioni.findMany({ where: { mandante_id: f.id, linea, valido_dal: dal }, orderBy: { sconto_min: 'asc' } });
      if (!prima.length) throw new NotFoundException('Versione non trovata');
      await dopoChiusura(tx, f.id, d, usate(d), linea);
      await controllaSoglie(tx, f.id, dal, b.scaglioni, linea);
      controllaPct(b.scaglioni); // D-166
      await controllaOrfane(tx, f.id, dal, b.scaglioni.map((s) => s.sconto_min), (await versioniVicine(tx, f.id, dal, linea)).dopo?.data, linea);
      await tx.provvigioni_scaglioni.deleteMany({ where: { mandante_id: f.id, linea, valido_dal: dal } });
      await tx.provvigioni_scaglioni.createMany({ data: righeScaglioni(f.id, dal, b.scaglioni, linea) });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'scaglione', entita_id: f.id, esito: 'successo',
        dettaglio: {
          etichetta: `${f.cliente.soggetto?.ragione_sociale ?? ''} · dal ${d}`, mandante_id: String(f.id), linea, valido_dal: d,
          prima: { scaglioni: perEvento(prima) }, dopo: { scaglioni: perEvento(b.scaglioni) },
        },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, f.id); // D-183
      return { ...(await percentualiFornitore(tx, f.id, linea)), registro_id: String(ev.id) };
    });
  }

  /** Eliminazione di una versione (D-51): solo dopo l'ultima chiusura e se non è l'unica. */
  @Delete(':id/percentuali/:valido_dal')
  @HttpCode(204)
  @Richiede('dati.condizioni')
  async eliminaPercentuali(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('valido_dal') d: string, @Query() q: LineaQuery, @Res({ passthrough: true }) res: Response) {
    const dal = giornoDa(d);
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const ev = await this.db.$transaction(async (tx) => {
      const f = await mandanteBloccato(tx, id);
      const righe = await tx.provvigioni_scaglioni.findMany({ where: { mandante_id: f.id, linea, valido_dal: dal }, orderBy: { sconto_min: 'asc' } });
      if (!righe.length) throw new NotFoundException('Versione non trovata');
      await dopoChiusura(tx, f.id, d, usate(d), linea);
      if (!(await tx.provvigioni_scaglioni.count({ where: { mandante_id: f.id, linea, valido_dal: { not: dal } } }))) {
        throw new ConflictException('È l\'unica versione delle percentuali: correggila invece di eliminarla');
      }
      const { prima, dopo } = await versioniVicine(tx, f.id, dal, linea);
      await controllaOrfane(tx, f.id, dal, prima?.soglie ?? [], dopo?.data, linea); // dopo l'eliminazione vale la versione prima
      await tx.provvigioni_scaglioni.deleteMany({ where: { mandante_id: f.id, linea, valido_dal: dal } });
      const e = await logEvent(tx, {
        tipo: 'crud', azione: 'delete', entita: 'scaglione', entita_id: f.id, esito: 'successo',
        dettaglio: { etichetta: `${f.cliente.soggetto?.ragione_sociale ?? ''} · dal ${d}`, mandante_id: String(f.id), linea, valido_dal: d, scaglioni: perEvento(righe) },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, f.id); // D-183
      return e;
    });
    res.set('X-Registro-Id', String(ev.id)); // D-254 §19
  }
}

/* ---------- Eccezioni personali (§4.2.3, §5.2, §7.5, D-26, D-51) ---------- */
const conDettagli = {
  agente: { select: { soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
  mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
} as const;
type EccezioneCompleta = Prisma.provvigioni_eccezioniGetPayload<{ include: typeof conDettagli }>;

/** Ritorno per le pagine: % standard dello scaglione alla data di oggi, tenuta dentro il periodo della riga
 *  (valido_dal se futura, valido_al se finita); modificabile = tutto il periodo dopo l'ultima chiusura. */
async function mappaEccezioni(db: Db, ee: EccezioneCompleta[], linea: string = LINEA_RAPPRESENTANZA) {
  const fids = [...new Set(ee.map((e) => e.mandante_id))];
  const [sc, chiusure] = await Promise.all([
    db.provvigioni_scaglioni.findMany({ where: { mandante_id: { in: fids }, linea }, orderBy: { valido_dal: 'desc' } }),
    Promise.all(fids.map((f) => ultimaChiusura(db, f, linea))),
  ]);
  const chiusa = new Map(fids.map((f, i) => [f, chiusure[i]]));
  const oggi = giornoRoma(new Date());
  return ee.map((e) => {
    const dal = iso(e.valido_dal), al = e.valido_al ? iso(e.valido_al) : null;
    const data = oggi < dal ? dal : al && al <= oggi ? piuGiorni(al, -1) : oggi; // valido_al escluso
    const std = sc.find((s) => s.mandante_id === e.mandante_id && s.sconto_min.equals(e.sconto_min) && iso(s.valido_dal) <= data);
    const c = chiusa.get(e.mandante_id) ?? null;
    return {
      id: String(e.id),
      subagente_id: String(e.subagente_id),
      subagente: nomeSub(e.agente),
      mandante_id: String(e.mandante_id),
      fornitore: e.mandante.cliente.soggetto?.ragione_sociale ?? null,
      sconto_min: Number(e.sconto_min),
      pct_personale: Number(e.pct_personale),
      pct_standard: std ? Number(std.pct_subagente) : null,
      valido_dal: dal,
      valido_al: al,
      modificabile: !c || dal > c,
    };
  });
}
const mappaEccezione = async (db: Db, e: EccezioneCompleta, linea: string = LINEA_RAPPRESENTANZA) => (await mappaEccezioni(db, [e], linea))[0];
const etichettaEcc = (e: EccezioneCompleta) => `${nomeSub(e.agente)} · ${e.mandante.cliente.soggetto?.ragione_sociale ?? ''} ${Number(e.sconto_min)} %`;
const perEventoEcc = (e: EccezioneCompleta) => ({
  etichetta: etichettaEcc(e), eccezione_id: String(e.id), mandante_id: String(e.mandante_id), subagente_id: String(e.subagente_id),
  sconto_min: Number(e.sconto_min), pct_personale: Number(e.pct_personale), valido_dal: iso(e.valido_dal), valido_al: e.valido_al ? iso(e.valido_al) : null,
});
const SOVRAPPOSTO = 'Periodo sovrapposto: il subagente ha già un\'eccezione su questo sconto in quei giorni';

/** Lo sconto deve essere una soglia del fornitore in vigore alla data. */
async function controllaSconto(tx: Db, fid: bigint, sconto: number, dal: string, linea: string = LINEA_RAPPRESENTANZA) {
  const sc = await tx.provvigioni_scaglioni.findFirst({ where: { mandante_id: fid, linea, sconto_min: sconto, valido_dal: { lte: new Date(dal) } } });
  if (!sc) throw new BadRequestException(`Il fornitore non ha lo sconto ${sconto} % nelle percentuali in vigore al ${dal}`);
}

/** V13: prima la riga del fornitore (come percentuali e nuove eccezioni), poi l'eccezione: una scrittura alla volta per fornitore. */
async function eccezioneBloccata(tx: Db, id: number) {
  const x = await tx.provvigioni_eccezioni.findUnique({ where: { id: BigInt(id) }, select: { mandante_id: true } });
  if (!x) throw new NotFoundException('Eccezione non trovata');
  await mandanteBloccato(tx, x.mandante_id);
  await tx.$queryRaw`SELECT id FROM provvigioni_eccezioni WHERE id = ${BigInt(id)} FOR UPDATE`;
  const e = await tx.provvigioni_eccezioni.findUnique({ where: { id: BigInt(id) }, include: conDettagli });
  if (!e) throw new NotFoundException('Eccezione non trovata');
  return e;
}

/** Correzione o eliminazione libere solo se tutta la riga vale dopo l'ultima chiusura (D-51). */
async function rigaAperta(tx: Db, e: EccezioneCompleta) {
  await dopoChiusura(tx, e.mandante_id, iso(e.valido_dal), (c) =>
    `L'eccezione dal ${ggmmaaaa(iso(e.valido_dal))} è già usata in un periodo chiuso (fino al ${ggmmaaaa(c)}): cambia la percentuale o termina l'eccezione da una data successiva`, e.linea);
}

/** Eccezioni personali dei subagenti: per fornitore × sconto, con periodo (D-51). Si scrivono dalla scheda del subagente. */
@Controller('eccezioni')
export class EccezioniController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Richiede('dati.consulta')
  async elenco(@Query() q: FiltroEccezioni) {
    if (q.subagente_id === undefined && q.mandante_id === undefined) throw new BadRequestException('Indica subagente_id o mandante_id');
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const ee = await this.db.provvigioni_eccezioni.findMany({
      where: {
        linea,
        ...(q.subagente_id !== undefined ? { subagente_id: BigInt(q.subagente_id) } : {}),
        ...(q.mandante_id !== undefined ? { mandante_id: BigInt(q.mandante_id) } : {}),
      },
      include: conDettagli,
      orderBy: [{ mandante_id: 'asc' }, { sconto_min: 'asc' }, { valido_dal: 'asc' }],
    });
    return mappaEccezioni(this.db, ee, linea);
  }

  @Post()
  @Richiede('dati.condizioni')
  async crea(@Req() req: Request, @Body() b: NuovaEccezione) {
    return unico(() => this.db.$transaction(async (tx) => {
      const f = await mandanteBloccato(tx, b.mandante_id);
      const linea = b.linea ?? LINEA_RAPPRESENTANZA;
      if (!(await tx.agenti.findUnique({ where: { id: BigInt(b.subagente_id) } }))) throw new NotFoundException('Subagente non trovato');
      await dopoChiusura(tx, f.id, b.valido_dal, (c) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: l'eccezione deve valere da una data successiva`, linea);
      await controllaSconto(tx, f.id, b.sconto_min, b.valido_dal, linea);
      await controllaQuotaSubagente(tx, f.id, b.sconto_min, b.valido_dal, b.pct_personale, linea); // D-166
      const e = await tx.provvigioni_eccezioni.create({
        data: { mandante_id: f.id, linea, subagente_id: BigInt(b.subagente_id), sconto_min: b.sconto_min, pct_personale: b.pct_personale, valido_dal: new Date(b.valido_dal) },
        include: conDettagli,
      });
      const ev = await logEvent(tx, { tipo: 'crud', azione: 'create', entita: 'eccezione', entita_id: e.id, esito: 'successo', dettaglio: perEventoEcc(e) }, contesto(req));
      await ricalcolaDocumentiAperti(tx, f.id); // D-183: eccezione cambiata → ricalcola gli aperti del fornitore
      return { ...(await mappaEccezione(tx, e, linea)), registro_id: String(ev.id) };
    }), SOVRAPPOSTO);
  }

  /** Cambio di % da una data: chiude la riga il giorno prima e apre quella nuova (D-51). */
  @Post(':id/cambia')
  @Richiede('dati.condizioni')
  async cambia(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: CambiaEccezione) {
    return unico(() => this.db.$transaction(async (tx) => {
      const e = await eccezioneBloccata(tx, id);
      if (b.linea !== undefined && b.linea !== e.linea) throw new BadRequestException('La linea non corrisponde a quella dell\'eccezione'); // D-226 §19: mai dal browser
      if (b.dal <= iso(e.valido_dal)) throw new BadRequestException(`Il cambio deve valere dopo il ${iso(e.valido_dal)}`);
      if (e.valido_al && b.dal >= iso(e.valido_al)) throw new BadRequestException(`L'eccezione non vale più dal ${iso(e.valido_al)}: il cambio cade fuori dal suo periodo`);
      if (Number(e.pct_personale) === b.pct_personale) throw new BadRequestException('La percentuale è già questa');
      await dopoChiusura(tx, e.mandante_id, b.dal, (c) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: il cambio deve valere da una data successiva`, e.linea);
      await controllaQuotaSubagente(tx, e.mandante_id, Number(e.sconto_min), b.dal, b.pct_personale, e.linea); // D-166
      const chiusa = await tx.provvigioni_eccezioni.update({ where: { id: e.id }, data: { valido_al: new Date(b.dal) }, include: conDettagli }); // valido_al escluso
      const nuova = await tx.provvigioni_eccezioni.create({
        data: { mandante_id: e.mandante_id, linea: e.linea, subagente_id: e.subagente_id, sconto_min: e.sconto_min, pct_personale: b.pct_personale, valido_dal: new Date(b.dal), valido_al: e.valido_al },
        include: conDettagli,
      });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'eccezione', entita_id: e.id, esito: 'successo',
        dettaglio: { etichetta: etichettaEcc(e), prima: { valido_al: e.valido_al ? iso(e.valido_al) : null }, dopo: { valido_al: b.dal }, nuova_id: String(nuova.id) },
      }, contesto(req));
      await logEvent(tx, { tipo: 'crud', azione: 'create', entita: 'eccezione', entita_id: nuova.id, esito: 'successo', dettaglio: perEventoEcc(nuova) }, contesto(req));
      await ricalcolaDocumentiAperti(tx, e.mandante_id); // D-183
      const [c, n] = await mappaEccezioni(tx, [chiusa, nuova], e.linea);
      return { chiusa: c, nuova: n, registro_id: String(ev.id) };
    }), SOVRAPPOSTO);
  }

  /** Fine dell'eccezione: `al` è il primo giorno in cui non vale più (escluso, come interscambio). I giorni fino
   *  all'ultima chiusura non cambiano: né la vecchia né la nuova fine possono cadere entro la chiusura (D-51). */
  @Post(':id/termina')
  @Richiede('dati.condizioni')
  async termina(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: TerminaEccezione) {
    return unico(() => this.db.$transaction(async (tx) => {
      const e = await eccezioneBloccata(tx, id);
      if (b.linea !== undefined && b.linea !== e.linea) throw new BadRequestException('La linea non corrisponde a quella dell\'eccezione'); // D-226 §19
      const prima = e.valido_al ? iso(e.valido_al) : null;
      if (b.al <= iso(e.valido_dal)) throw new BadRequestException(`L'eccezione comincia il ${iso(e.valido_dal)}: la fine viene dopo`);
      const c = await ultimaChiusura(tx, e.mandante_id, e.linea);
      if (c && (b.al <= c || (prima && prima <= c))) throw new ConflictException(`Il periodo fino al ${ggmmaaaa(c)} è chiuso: l'eccezione può smettere di valere solo dopo il ${ggmmaaaa(c)}`);
      if (prima === b.al) return mappaEccezione(tx, e, e.linea);
      const dopo = await tx.provvigioni_eccezioni.update({ where: { id: e.id }, data: { valido_al: new Date(b.al) }, include: conDettagli });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'eccezione', entita_id: e.id, esito: 'successo',
        dettaglio: { etichetta: etichettaEcc(e), prima: { valido_al: prima }, dopo: { valido_al: b.al } },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, e.mandante_id); // D-183
      return { ...(await mappaEccezione(tx, dopo, e.linea)), registro_id: String(ev.id) };
    }), SOVRAPPOSTO);
  }

  /** Correzione libera (% e inizio) solo se tutta la riga vale dopo l'ultima chiusura (D-51). */
  @Put(':id')
  @Richiede('dati.condizioni')
  async modifica(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: ModificaEccezione) {
    return unico(() => this.db.$transaction(async (tx) => {
      const e = await eccezioneBloccata(tx, id);
      if (b.linea !== undefined && b.linea !== e.linea) throw new BadRequestException('La linea non corrisponde a quella dell\'eccezione'); // D-226 §19
      await rigaAperta(tx, e);
      const dal = b.valido_dal ?? iso(e.valido_dal);
      await controllaQuotaSubagente(tx, e.mandante_id, Number(e.sconto_min), dal, b.pct_personale, e.linea); // D-166
      if (b.valido_dal !== undefined) {
        await dopoChiusura(tx, e.mandante_id, dal, (c) => `Il periodo fino al ${ggmmaaaa(c)} è chiuso: l'eccezione deve valere da una data successiva`, e.linea);
        await controllaSconto(tx, e.mandante_id, Number(e.sconto_min), dal, e.linea);
      }
      const prima: Record<string, unknown> = {}, dopoDiff: Record<string, unknown> = {};
      if (Number(e.pct_personale) !== b.pct_personale) { prima.pct_personale = Number(e.pct_personale); dopoDiff.pct_personale = b.pct_personale; }
      if (dal !== iso(e.valido_dal)) { prima.valido_dal = iso(e.valido_dal); dopoDiff.valido_dal = dal; }
      if (!Object.keys(dopoDiff).length) return mappaEccezione(tx, e, e.linea);
      const dopo = await tx.provvigioni_eccezioni.update({ where: { id: e.id }, data: { pct_personale: b.pct_personale, valido_dal: new Date(dal) }, include: conDettagli });
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'eccezione', entita_id: e.id, esito: 'successo', dettaglio: { etichetta: etichettaEcc(e), prima, dopo: dopoDiff },
      }, contesto(req));
      await ricalcolaDocumentiAperti(tx, e.mandante_id); // D-183
      return { ...(await mappaEccezione(tx, dopo, e.linea)), registro_id: String(ev.id) };
    }), SOVRAPPOSTO);
  }

  @Delete(':id')
  @HttpCode(204)
  @Richiede('dati.condizioni')
  async elimina(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const ev = await this.db.$transaction(async (tx) => {
      const e = await eccezioneBloccata(tx, id);
      await rigaAperta(tx, e);
      await tx.provvigioni_eccezioni.delete({ where: { id: e.id } });
      const evento = await logEvent(tx, { tipo: 'crud', azione: 'delete', entita: 'eccezione', entita_id: e.id, esito: 'successo', dettaglio: perEventoEcc(e) }, contesto(req));
      await ricalcolaDocumentiAperti(tx, e.mandante_id); // D-183
      return evento;
    });
    res.set('X-Registro-Id', String(ev.id)); // D-254 §19
  }
}
