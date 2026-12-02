import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import type { Response } from 'express';
import { Richiede, contesto } from './accesso';
import { cella } from './csv';
import { righePagina, statoImprevisti, valoriSezione } from './impostazioni';
import { PrismaService } from './prisma.service';
import { logEvent } from './registro';

// Registro imprevisti (D-254 §19): raccoglie i motivi delle correzioni a mano, in modo leggero e
// facoltativo, per qualche mese; poi si scelgono i casi più frequenti da affidare a un agente (§18).
// Il salvataggio dell'intervento non dipende mai dal motivo: il pannello si apre dopo la risposta
// riuscita della rotta e il motivo si salva con una chiamata a parte (mai un rollback, V12).

export const CATEGORIE: Record<string, string> = {
  lettura: 'Dato letto male',
  abbinamento: 'Abbinamento sbagliato',
  errore_mio: 'Errore mio (digitazione o clic)',
  regola_mandante: 'Regola del mandante (percentuale/scaglione)',
  caso_cliente: 'Caso particolare del cliente',
  documento: 'Documento mancante o doppio',
  integra: 'Dato errato da Integra',
  altro: 'Altro',
};

// Eventi che "correggono ciò che l'app ha letto o proposto" e possono innescare la richiesta del
// motivo. Le operazioni già con un `motivo` obbligatorio (correzione quota, annulla, elimina,
// deroga) non ci sono (D-254 §19). È una rete di sicurezza: il frontend manda solo gli id delle
// rotte agganciate; il server verifica che l'evento sia dell'utente della sessione (V12).
const CODICI_CORREZIONE = new Set([
  'documento.match', 'documento.move', 'documento.update',
  'calcolo.verify', 'crud.create', 'crud.update', 'crud.delete',
]);

const MINUTI_SEQUENZA = 10; // D-254 §19: stessa persona, stesso oggetto, entro 10 minuti

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d{1,18}$/;
const ELENCO_ID = /^\d{1,18}(,\d{1,18})*$/;
const ELENCO_TESTI = /^[a-z_]{1,40}(,[a-z_]{1,40})*$/;

class SalvaMotivo {
  @Matches(ID) registro_id!: string;
  @IsOptional() @IsString() @MaxLength(40) categoria?: string;
  @IsOptional() @IsString() @MaxLength(500) nota?: string;
  @IsOptional() @IsBoolean() saltato?: boolean;
}

class SegnalaImprevisto {
  @IsString() @MaxLength(50) entita!: string;
  @IsOptional() @Matches(ID) entita_id?: string;
  @IsString() @MaxLength(40) categoria!: string;
  @IsOptional() @IsString() @MaxLength(500) nota?: string;
}

class Filtri {
  @IsOptional() @Matches(DATA) dal?: string;
  @IsOptional() @Matches(DATA) al?: string;
  @IsOptional() @Matches(ELENCO_TESTI) categorie?: string; // selezione multipla (D-22)
  @IsOptional() @Matches(ELENCO_ID) utenti?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) pagina?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) perPagina?: number;
}

type RigaDb = {
  id: bigint; ts: Date; ultimo_ts: Date; entita: string; entita_id: bigint | null;
  categoria: string | null; nota: string | null; saltato: boolean; sequenza_id: bigint | null;
  utente_id: bigint; utente_nome: string | null; etichetta: string | null;
  file_nome: string | null; numero_doc: string | null;
};

const quandoCsv = (d: Date) =>
  d.toLocaleString('it-IT', {
    timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).replace(',', '');

const oggiRoma = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });

/** Link alla pagina dell'oggetto; il testo per un documento è il numero (o il nome del file), per gli
 *  altri viene dall'evento (etichetta). Così due correzioni dello stesso documento mostrano lo stesso
 *  testo, anche se il numero non è stato letto. */
function riferimento(entita: string, entitaId: bigint | null, etichetta: string | null, fileNome: string | null = null, numero: string | null = null) {
  const id = entitaId == null ? null : String(entitaId);
  const href = id == null ? null
    : entita === 'pratica' ? '/pratiche/' + id
      : entita === 'bollettino' ? '/bollettini/' + id
        : entita === 'documento' ? '/documenti/' + id
          : entita === 'mandante' ? '/mandanti/' + id
            : entita === 'fornitore' ? '/fornitori/' + id
              : entita === 'cliente' ? '/clienti/' + id
                : entita === 'subagente' ? '/subagenti/' + id : null;
  const testo = entita === 'documento'
    ? (numero || fileNome || etichetta || ('documento' + (id ? ' ' + id : '')))
    : (etichetta ?? (entita + (id ? ' ' + id : '')));
  return { testo, href };
}

/** Filtri comuni a elenco ed esportazione. */
function queryFiltri(q: Filtri) {
  const filtri: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (q.dal) filtri.push(Prisma.sql`i.ts >= (${q.dal}::date::timestamp AT TIME ZONE 'Europe/Rome')`);
  if (q.al) filtri.push(Prisma.sql`i.ts < ((${q.al}::date + 1)::timestamp AT TIME ZONE 'Europe/Rome')`);
  if (q.categorie) filtri.push(Prisma.sql`i.categoria IN (${Prisma.join(q.categorie.split(','))})`);
  if (q.utenti) filtri.push(Prisma.sql`i.utente_id IN (${Prisma.join(q.utenti.split(',').map((x) => BigInt(x)))})`);
  return Prisma.sql`
    WITH base AS (
      SELECT i.id, i.ts, i.ultimo_ts, i.entita, i.entita_id, i.categoria, i.nota, i.saltato,
             i.sequenza_id, i.utente_id, u.nome AS utente_nome, r.dettaglio->>'etichetta' AS etichetta,
             doc.file_nome,
             (SELECT COALESCE(c.valore_finale, c.valore_letto) FROM documenti_campi c
                WHERE c.documento_id = doc.id AND c.campo = 'numero' LIMIT 1) AS numero_doc
      FROM imprevisti i
      LEFT JOIN utenti u ON u.id = i.utente_id
      LEFT JOIN registro r ON r.id = i.registro_id
      LEFT JOIN documenti_in_arrivo doc ON doc.id = i.entita_id AND i.entita = 'documento'
      WHERE ${Prisma.join(filtri, ' AND ')}
    )`;
}

@Controller('imprevisti')
export class ImprevistiController {
  constructor(private readonly db: PrismaService) {}

  /** La raccolta spenta non esiste (404); accesa ma ruolo non abilitato (403). Una sola lettura. */
  private async controlla(ruolo: string) {
    const s = await statoImprevisti(this.db, ruolo);
    if (s === 'off') throw new NotFoundException();
    if (s === 'ruolo') throw new ForbiddenException();
  }

  /** Motivo di una correzione già salvata: dal browser arrivano solo `registro_id`, categoria, nota,
   *  saltato; l'autore, l'oggetto e i timestamp li ricava il server dall'evento (V12). */
  @Post()
  @Richiede('collegato')
  async salva(@Req() req: Request, @Body() b: SalvaMotivo) {
    await this.controlla(req.utente!.ruolo);
    const categoria = b.saltato ? null : (b.categoria?.trim() || null);
    if (!b.saltato && !categoria) throw new BadRequestException('Scegli una categoria o salta');
    if (categoria && !(categoria in CATEGORIE)) throw new BadRequestException('Categoria non valida');
    const nota = (b.nota ?? '').trim() || null;
    const ora = new Date();
    return this.db.$transaction(async (tx) => {
      const evento = await tx.registro.findUnique({ where: { id: BigInt(b.registro_id) } });
      if (!evento || evento.genere !== 'evento') throw new NotFoundException('Evento non trovato');
      // V12: solo un evento dell'utente della sessione, e coperto dalla funzione (una correzione)
      if (evento.utente_id !== req.utente!.id) throw new ForbiddenException('L’evento non è tuo');
      if (!CODICI_CORREZIONE.has(evento.codice)) throw new BadRequestException('L’evento non è una correzione da spiegare');
      const entita = evento.entita ?? 'altro';
      const entitaId = evento.entita_id ?? null;
      // raggruppamento (D-254 §19): il capo aperto entro 10 minuti per la stessa persona e lo stesso
      // oggetto; il nuovo intervento si collega e aggiorna l'ultimo intervento della sequenza.
      const capo = await tx.imprevisti.findFirst({
        where: { utente_id: req.utente!.id, entita, entita_id: entitaId, sequenza_id: null, ultimo_ts: { gte: new Date(ora.getTime() - MINUTI_SEQUENZA * 60_000) } },
        orderBy: { ultimo_ts: 'desc' },
      });
      if (capo) await tx.imprevisti.update({ where: { id: capo.id }, data: { ultimo_ts: ora } });
      const riga = await tx.imprevisti.create({
        data: {
          registro_id: evento.id, utente_id: req.utente!.id, entita, entita_id: entitaId,
          categoria, nota, saltato: b.saltato === true, sequenza_id: capo?.id ?? null, ts: ora, ultimo_ts: ora,
        },
      });
      await logEvent(tx, {
        tipo: 'imprevisto', azione: b.saltato ? 'saltato' : 'registrato', entita, entita_id: entitaId, esito: 'successo',
        dettaglio: b.saltato
          ? { etichetta: 'Saltato', entita }
          : { etichetta: CATEGORIE[categoria!], entita, categoria: categoria! },
      }, contesto(req));
      return { id: String(riga.id), sequenza_id: riga.sequenza_id == null ? null : String(riga.sequenza_id) };
    });
  }

  /** Segnalazione manuale (D-254 §19): un problema che non porta a una modifica. Crea l'evento
   *  `imprevisto.segnalato` e la riga che lo riferisce, nella stessa transazione (V13). */
  @Post('segnala')
  @Richiede('collegato')
  async segnala(@Req() req: Request, @Body() b: SegnalaImprevisto) {
    await this.controlla(req.utente!.ruolo);
    if (!(b.categoria in CATEGORIE)) throw new BadRequestException('Categoria non valida');
    const entita = b.entita.trim();
    const entitaId = b.entita_id ? BigInt(b.entita_id) : null;
    const nota = (b.nota ?? '').trim() || null;
    return this.db.$transaction(async (tx) => {
      const ev = await logEvent(tx, {
        tipo: 'imprevisto', azione: 'segnalato', entita, entita_id: entitaId, esito: 'successo',
        dettaglio: { etichetta: CATEGORIE[b.categoria], entita },
      }, contesto(req));
      const riga = await tx.imprevisti.create({
        data: { registro_id: ev.id, utente_id: req.utente!.id, entita, entita_id: entitaId, categoria: b.categoria, nota, saltato: false },
      });
      return { id: String(riga.id) };
    });
  }

  /** Consultazione (D-254 §19, stesso permesso del registro): elenco, conteggi per categoria e per
   *  settimana, filtri standard (periodo, categoria multipla, utente multiplo), esportazione. */
  @Get()
  @Richiede('sistema.registro')
  async elenco(@Req() req: Request, @Query() q: Filtri) {
    await this.controlla(req.utente!.ruolo);
    const base = queryFiltri(q);
    const [c] = await this.db.$queryRaw<{ n: number }[]>`${base} SELECT count(*)::int AS n FROM base`;
    const totale = c.n;
    const perPagina = q.perPagina ?? await righePagina(this.db);
    const pagine = Math.max(1, Math.ceil(totale / perPagina));
    const pagina = Math.min(Math.max(q.pagina ?? 0, 0), pagine - 1);
    const [righe, categorie, settimane] = await Promise.all([
      this.db.$queryRaw<RigaDb[]>`${base}
        SELECT * FROM base ORDER BY ts DESC, id DESC LIMIT ${perPagina} OFFSET ${pagina * perPagina}`,
      // conteggi per categoria sugli altri filtri (D-23): la categoria scelta non restringe qui
      this.db.$queryRaw<{ categoria: string; n: number }[]>`${queryFiltri({ ...q, categorie: undefined })}
        SELECT categoria, count(*)::int AS n FROM base WHERE categoria IS NOT NULL GROUP BY categoria ORDER BY n DESC`,
      this.db.$queryRaw<{ settimana: Date; n: number }[]>`${queryFiltri({ ...q, categorie: undefined })}
        SELECT date_trunc('week', ts) AS settimana, count(*)::int AS n FROM base GROUP BY 1 ORDER BY 1 DESC`,
    ]);
    return {
      righe: righe.map((r) => ({
        id: String(r.id), ts: r.ts.toISOString(), ultimo_ts: r.ultimo_ts.toISOString(),
        entita: r.entita, entita_id: r.entita_id == null ? null : String(r.entita_id),
        categoria: r.categoria, nota: r.nota, saltato: r.saltato,
        sequenza_id: r.sequenza_id == null ? null : String(r.sequenza_id),
        utente: { id: String(r.utente_id), nome: r.utente_nome ?? '' },
        riferimento: riferimento(r.entita, r.entita_id, r.etichetta, r.file_nome, r.numero_doc),
      })),
      conteggi: {
        per_categoria: categorie.map((x) => ({ categoria: x.categoria, etichetta: CATEGORIE[x.categoria] ?? x.categoria, n: x.n })),
        per_settimana: settimane.map((x) => ({ settimana: x.settimana.toISOString().slice(0, 10), n: x.n })),
      },
      opzioni: { categorie: Object.entries(CATEGORIE).map(([valore, etichetta]) => ({ valore, etichetta })) },
      pagina, pagine, totale, per_pagina: perPagina,
    };
  }

  /** Esportazione CSV come il registro: colonne fisse, `;`, UTF-8 con BOM. */
  @Get('export')
  @Richiede('sistema.registro')
  async esporta(@Req() req: Request, @Query() q: Filtri, @Res({ passthrough: true }) res: Response) {
    await this.controlla(req.utente!.ruolo);
    const base = queryFiltri(q);
    const righe = await this.db.$queryRaw<RigaDb[]>`${base} SELECT * FROM base ORDER BY ts DESC, id DESC`;
    const csv = [
      ['ts', 'ultimo_ts', 'categoria', 'nota', 'saltato', 'utente', 'entita', 'entita_id'],
      ...righe.map((r) => [
        quandoCsv(r.ts), quandoCsv(r.ultimo_ts), r.categoria ? CATEGORIE[r.categoria] ?? r.categoria : '',
        r.nota ?? '', r.saltato ? 'sì' : '', r.utente_nome ?? '', r.entita,
        r.entita_id == null ? '' : String(r.entita_id),
      ]),
    ];
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="Imprevisti_${oggiRoma()}.csv"`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(Buffer.from('\ufeff' + csv.map((r) => r.map(cella).join(';')).join('\r\n'), 'utf8'));
  }
}

const mesiFa = (ora: Date, mesi: number) => {
  const d = new Date(ora);
  d.setMonth(d.getMonth() - mesi);
  return d;
};

/** Pulizia degli imprevisti (D-254 §19): si esegue nella routine notturna, prima del registro, ed è
 *  riusabile da un comando. I mesi vengono da `conservazione.imprevisti_mesi` (12 se assente). */
export async function pulisciImprevisti(db: PrismaService, mesi = 12, ora = new Date()) {
  await db.imprevisti.deleteMany({ where: { ts: { lt: mesiFa(ora, mesi) } } });
}

/** I mesi di conservazione degli imprevisti dalle Impostazioni (12 se assente o non valido). */
export async function imprevistiMesi(db: PrismaService): Promise<number> {
  const v = await valoriSezione(db, 'conservazione');
  const n = Number(v.imprevisti_mesi);
  return Number.isInteger(n) && n >= 12 ? n : 12;
}
