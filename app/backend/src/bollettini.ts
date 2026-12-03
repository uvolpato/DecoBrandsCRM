import { Body, ConflictException, Controller, Get, NotFoundException, Post, Query, Req } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import type { Request } from 'express';
import { Richiede, contesto } from './accesso';
import { importaRigheDalPdf } from './bollettino';
import { type Linea, LINEE, LINEA_RAPPRESENTANZA, giornoRoma } from './motore/dati';
import { PrismaService } from './prisma.service';
import { logEvent } from './registro';

// Matrice dei bollettini (F3-A1, §7.7, §8.1): fornitori × 6 mesi. Stato, totale riconosciuto e id del
// bollettino vengono dal database in SQL (D-52): niente caricaDati, niente calcoli nel browser (V12).
// Un bollettino senza righe arriva "da verificare": qui conta come arrivato, le righe sono F3-A2/F6.

const MESE = /^\d{4}-(0[1-9]|1[0-2])$/;
const ELENCO_ID = /^\d{1,18}(,\d{1,18})*$/;
const VISTE = ['tutti', 'dafare'] as const;
const MESI = 6;

/** 'aaaa-mm' spostato di n mesi. */
function mese(chiave: string, n: number) {
  const t = Number(chiave.slice(0, 4)) * 12 + Number(chiave.slice(5, 7)) - 1 + n;
  return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
}

class FiltroBollettini {
  @IsOptional() @Matches(MESE) al?: string; // ultimo mese del periodo, compreso
  @IsOptional() @Matches(ELENCO_ID) fornitori?: string; // selezione multipla (D-22)
  @IsOptional() @IsIn(VISTE) vista?: (typeof VISTE)[number];
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19
}

class CaricaBollettino {
  @IsInt() @Min(1) mandante_id!: number;
  @IsInt() @Min(2000) @Max(2100) anno!: number;
  @IsInt() @Min(1) @Max(12) mese!: number;
  @IsOptional() @IsInt() @Min(1) arrivo_id?: number; // PDF già passato da POST /api/documenti/carica
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19: predefinito Rappresentanza
}

type CellaDb = {
  mandante_id: bigint; fornitore: string; tipo_provvigione: string;
  chiave: string; anno: number; mese: number; fine: string;
  bollettino_id: bigint | null; stato: string | null;
  importo: Prisma.Decimal | null; documenti: boolean; entro: string;
};

const DA_FARE = ['arrivato', 'ritardo', 'contestato'];

@Controller('bollettini')
export class BollettiniController {
  constructor(private readonly db: PrismaService) {}

  /** Matrice (§7.7): una riga per fornitore e i 6 mesi che finiscono in `al` (iniziale: mese in corso).
   *  I conteggi dei segmenti si fanno sui fornitori filtrati, senza il segmento stesso (D-23). */
  @Get()
  @Richiede('provvigioni.consulta')
  async matrice(@Query() q: FiltroBollettini) {
    const oggi = giornoRoma(new Date());
    const linea: Linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const ultimo = oggi.slice(0, 7);
    // Si torna indietro fino al primo bollettino o al primo documento: un mese con fatture e senza
    // bollettino va raggiunto, è proprio quello da caricare.
    const [{ primo, ultimo: fine }] = await this.db.$queryRaw<{ primo: string; ultimo: string }[]>`
      SELECT coalesce(to_char(min(m), 'YYYY-MM'), ${ultimo}::text) AS primo,
             ${ultimo}::text AS ultimo
      FROM (SELECT make_date(anno, mese, 1) AS m FROM bollettini_testata WHERE linea = ${linea}
            UNION ALL SELECT min(d.data) FROM ordini_fornitore_documenti d
            JOIN ordini_fornitore_testata t ON t.id = d.testata_id WHERE t.linea = ${linea}) t`;
    const al = q.al ?? fine;
    const da = mese(al, -(MESI - 1));
    const fornitori = q.fornitori ? q.fornitori.split(',').map((x) => BigInt(x)) : [];
    const filtro = fornitori.length ? Prisma.sql`AND m.id IN (${Prisma.join(fornitori)})` : Prisma.empty;

    const righe = await this.db.$queryRaw<CellaDb[]>`
      WITH periodi AS (
        SELECT to_char(g, 'YYYY-MM') AS chiave, g::date AS inizio,
               (g + interval '1 month' - interval '1 day')::date AS fine,
               extract(year FROM g)::int AS anno, extract(month FROM g)::int AS mese
        FROM generate_series(${da + '-01'}::date, ${al + '-01'}::date, interval '1 month') g
      )
      SELECT m.id AS mandante_id, coalesce(s.ragione_sociale, '') AS fornitore, m.tipo_provvigione,
             p.chiave, p.anno, p.mese, to_char(p.fine, 'YYYY-MM-DD') AS fine,
             b.id AS bollettino_id, b.stato,
             (SELECT coalesce(sum(r.importo_riconosciuto), 0) FROM bollettini_righe r WHERE r.testata_id = b.id) AS importo,
             EXISTS (SELECT 1 FROM ordini_fornitore_documenti d
                     JOIN ordini_fornitore_testata t ON t.id = d.testata_id
                     WHERE t.mandante_id = m.id AND t.linea = ${linea} AND d.tipo IN ('fattura', 'nota_credito')
                       AND d.data BETWEEN p.inizio AND p.fine) AS documenti,
             to_char(p.inizio + interval '1 month'
                     + (least(28, greatest(1, m.giorno_bollettino)) - 1) * interval '1 day', 'YYYY-MM-DD') AS entro
      FROM mandanti m
      JOIN clienti c ON c.id = m.cliente_id
      JOIN soggetti s ON s.id = c.soggetto_id
      CROSS JOIN periodi p
      LEFT JOIN bollettini_testata b ON b.mandante_id = m.id AND b.linea = ${linea} AND b.anno = p.anno AND b.mese = p.mese
      WHERE m.attivo ${filtro}
      ORDER BY s.ragione_sociale, p.chiave`;

    // stato della cella (§5.6, D-03): bollettino arrivato, mese in corso, nessun documento, atteso o in ritardo
    const stato = (r: CellaDb) => r.bollettino_id
      ? r.stato === 'verificato' ? 'verificato' : r.stato === 'contestato' ? 'contestato' : 'arrivato'
      : r.fine >= oggi ? 'in_corso' : !r.documenti ? 'nessuno' : oggi <= r.entro ? 'atteso' : 'ritardo';

    const perFornitore = new Map<string, { id: string; fornitore: string; maturazione: string; celle: unknown[]; dafare: boolean }>();
    for (const r of righe) {
      const id = String(r.mandante_id);
      let f = perFornitore.get(id);
      if (!f) {
        f = { id, fornitore: r.fornitore, maturazione: r.tipo_provvigione, celle: [], dafare: false };
        perFornitore.set(id, f);
      }
      const s = stato(r);
      if (DA_FARE.includes(s)) f.dafare = true;
      f.celle.push({
        mese: r.chiave, stato: s,
        bollettino_id: r.bollettino_id == null ? null : String(r.bollettino_id),
        importo: r.bollettino_id == null ? null : Number(r.importo ?? 0),
        entro: s === 'atteso' ? r.entro : null,
      });
    }

    // D-23: i numeri dei segmenti contano tutti i fornitori filtrati; il segmento sceglie solo le righe
    const tutti = [...perFornitore.values()];
    const conteggi = { tutti: tutti.length, dafare: tutti.filter((f) => f.dafare).length };
    const scelti = q.vista === 'dafare' ? tutti.filter((f) => f.dafare) : tutti;
    return {
      da, al, primo, ultimo: fine,
      colonne: Array.from({ length: MESI }, (_, i) => mese(da, i)),
      fornitori: scelti.map((f) => ({ id: f.id, fornitore: f.fornitore, maturazione: f.maturazione, celle: f.celle })),
      conteggi,
    };
  }

  /** Caricamento di un bollettino (§7.7, §15.2.5): un solo bollettino per fornitore e mese. Il PDF è già
   *  nel canale comune (`arrivo_id`); qui si blocca il fornitore, si crea la testata e si lega il file. */
  @Post()
  @Richiede('provvigioni.modifica')
  async carica(@Req() req: Request, @Body() b: CaricaBollettino) {
    const ctx = contesto(req);
    const mandante_id = BigInt(b.mandante_id);
    const arrivo_id = b.arrivo_id == null ? null : BigInt(b.arrivo_id);
    let id: bigint;
    try {
      id = await this.db.$transaction(async (tx) => {
        // blocchi in ordine fisso (D-51, D-54): prima il fornitore, poi il documento in arrivo
        const [f] = await tx.$queryRaw<{ id: bigint; fornitore: string }[]>`
          SELECT m.id, coalesce(s.ragione_sociale, '') AS fornitore
          FROM mandanti m
          JOIN clienti c ON c.id = m.cliente_id
          JOIN soggetti s ON s.id = c.soggetto_id
          WHERE m.id = ${mandante_id}
          FOR UPDATE OF m`;
        if (!f) throw new NotFoundException('Mandante non trovato');

        let file_nome: string | null = null;
        let letto = false; // D-262 §19: un PDF non ancora letto resta in coda e si legge dopo
        if (arrivo_id) {
          await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${arrivo_id} FOR UPDATE`;
          const d = await tx.documenti_in_arrivo.findUnique({ where: { id: arrivo_id }, select: { file_nome: true, stato: true, abbinato_bollettino_id: true } });
          if (!d) throw new NotFoundException('Documento non trovato');
          if (d.stato === 'scartato') throw new ConflictException('Il documento è stato scartato: ricaricalo');
          if (d.abbinato_bollettino_id) throw new ConflictException('Il documento è già legato a un altro bollettino');
          file_nome = d.file_nome;
          // D-262 §19: già letto (o lettura fallita) si abbina subito; in coda o in lettura resta com'è,
          // la lettura finisce dopo e le righe entrano da sole (lettura.ts salva)
          letto = d.stato === 'da_controllare' || d.stato === 'errore';
        }

        const gia = await tx.bollettini_testata.findUnique({
          where: { mandante_id_linea_mese_anno: { mandante_id, linea: b.linea ?? LINEA_RAPPRESENTANZA, mese: b.mese, anno: b.anno } }, select: { id: true },
        });
        if (gia) throw new ConflictException(`Il bollettino di ${b.mese}/${b.anno} di ${f.fornitore} c'è già: aprilo per verificarlo`);

        const t = await tx.bollettini_testata.create({
          data: { mandante_id, linea: b.linea ?? LINEA_RAPPRESENTANZA, mese: b.mese, anno: b.anno }, // D-226 §19: predefinito Rappresentanza
        });
        // D-140: il PDF legato al bollettino del suo fornitore e mese è «abbinato», come quello di una pratica:
        // «da controllare» si conta con lo stato, senza filtri a parte. D-262 §19: un PDF non ancora letto non si
        // abbina in silenzio: resta in coda (stato invariato), la lettura finisce dopo e le righe entrano da sole
        // (lettura.ts salva). Un PDF già letto si abbina subito e le righe si importano nella stessa transazione.
        if (arrivo_id) {
          await tx.documenti_in_arrivo.update({ where: { id: arrivo_id }, data: { abbinato_bollettino_id: t.id, ...(letto ? { stato: 'abbinato', controllato_il: new Date() } : {}) } });
          // F7-A7: se il PDF è già stato letto, le sue righe entrano nel bollettino nella stessa transazione
          if (letto) await importaRigheDalPdf(tx, t.id, arrivo_id);
        }
        await logEvent(tx, {
          tipo: 'crud', azione: 'create', entita: 'bollettino', entita_id: t.id, esito: 'successo',
          dettaglio: { etichetta: `${b.mese}/${b.anno} · ${f.fornitore}`, mandante_id: String(mandante_id), mese: b.mese, anno: b.anno, file_nome },
        }, ctx);
        return t.id;
      });
    } catch (e) {
      // due invii insieme: il vincolo unico decide, la risposta è la stessa del controllo sopra
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException(`Il bollettino di ${b.mese}/${b.anno} c'è già`);
      throw e;
    }
    return { id: String(id) };
  }
}
