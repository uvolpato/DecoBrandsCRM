import {
  BadGatewayException, BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode,
  NotFoundException, Post, Query, Req,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { Pool, type QueryConfig } from 'pg';
import { Richiede, contesto, permessiDi } from './accesso';
import { IntegraService, VISTE, codiceDi, datiCliente, datiFornitore, type Riga } from './integra';
import { PrismaService } from './prisma.service';
import { logEvent, type Contesto } from './registro';
import { datiFiscali, normalizzaPiva } from './soggetti';

// Anagrafica di Integra su richiesta (F1-A11, D-111, §4.7.1): niente import massivo, solo le righe
// che servono a un documento. `cerca` legge la vista con LIMIT 10; `importa` crea soggetto + ruolo +
// codice (sul ruolo, D-228 §19) in una transazione (V13). Il server rilegge tutto dalla vista per id:
// dal browser arriva solo `tipo` e `id_integra` (V12, D-28). Con `documento_id` collega anche il
// documento, nella stessa transazione (D-133).

type Tipo = 'cliente' | 'fornitore';
type Db = Prisma.TransactionClient | PrismaService;
const VISTA_DI: Record<Tipo, 'clienti' | 'fornitori'> = { cliente: 'clienti', fornitore: 'fornitori' };
const TEMPO_MASSIMO_MS = 3000; // D-111: oltre, «ponte lento» (§4.7.1)
/** Tempo massimo delle ricerche automatiche nella pagina Documenti (candidati da importare): un ponte
 *  lento non deve fermare l'apertura della pagina. La ricerca su richiesta (GET /integra/cerca) tiene il
 *  tempo pieno di D-111. */
export const TEMPO_AUTO_MS = 500;
const LENTO = Symbol('lento');

/** Interruttore del ponte per le ricerche automatiche: se una ricerca fallisce o va oltre il tempo,
 *  per i successivi TEMPO_KO_MS le ricerche automatiche non chiamano il ponte (rispondono subito
 *  «ponte non disponibile»); la ricerca su richiesta prova sempre e, se riesce, richiude l'interruttore.
 *  ponytail: variabile in memoria, un solo processo; al riavvio l'interruttore riparte chiuso. Se i
 *  processi diventano più d'uno serve un interruttore condiviso. */
const TEMPO_KO_MS = 60_000;
let ponteKoFino = 0;
/** Richiude l'interruttore: la ricerca su richiesta riuscita (e le prove, per ripartire pulite). */
export function chiudiInterruttore() { ponteKoFino = 0; }

const testo = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** La query del ponte entro `ms`: oltre, la ricerca risponde «ponte lento» invece di un 500 (D-111).
 *  La query che resta appesa si annulla da sola con il `query_timeout` di `cerca` e `importa` (C2). */
async function conTempo<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(LENTO), ms); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    // la query lasciata indietro può fallire dopo (`query_timeout`): non deve diventare un errore
    // non gestito e fermare il processo
    void p.catch(() => {});
  }
}

/**
 * Sigle societarie e congiunzioni tolte dalla ricerca per parole (D-153): «Arte Wohnaccessoires
 *  GmbH & Co. KG» e «ARTE WOHNACCESSOIRES GMBH & CO.KG» si ritrovano per le parole vere, non per
 *  il testo intero (punti, spazi e maiuscole diverse in Integra). */
const SIGLE_PAROLE = new Set(['srl', 'snc', 'spa', 'sas', 'gmbh', 'co', 'kg', 'sa', 'ltd', 'inc', 'llc', 'ag', 'ohg', 'ug', 'bv', 'nv', 'sarl', 'and', 'und']);

/** Parole significative di una ricerca (D-153): minuscole, senza punteggiatura, almeno 3 lettere,
 *  senza le sigle societarie; al massimo 5. Gli accenti restano (l'ILIKE non li piega, e il testo
 *  letto può averli). */
function paroleDi(q: string): string[] {
  return testo(q).toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 3 && !SIGLE_PAROLE.has(p)).slice(0, 5);
}

/** La SQL della ricerca mirata sulla vista: la usano `cerca` e il controllo del documento (C1). */
function sqlRicerca(schema: string, tipo: Tipo, q: string) {
  const v = VISTE[VISTA_DI[tipo]];
  const codice = testo(q).toUpperCase();
  const piva = normalizzaPiva(testo(q));
  const valori: string[] = [codice, piva, `IT${piva}`];
  // D-153: la ragione sociale si cerca per parole (tutte in AND, parametrizzate), non per il testo
  // intero: il nome letto da «Cerca questo» è per intero ma in Integra è scritto in modo diverso.
  const clausoleNome = paroleDi(q).map((p) => {
    valori.push(`%${p}%`);
    return `ragione_sociale ILIKE $${valori.length}`;
  });
  return {
    // nessun conteggio e nessuna scansione completa: LIMIT 10 e ordine dal più preciso (§4.7.1)
    text: `
    SELECT ${v.colonne.join(', ')}
    FROM ${schema}.${v.vista}
    WHERE upper(COALESCE(codice, '')) = $1
       OR regexp_replace(upper(COALESCE(piva, '')), '[^A-Z0-9]', '', 'g') IN ($2, $3)${clausoleNome.length ? `\n       OR (${clausoleNome.join(' AND ')})` : ''}
    ORDER BY (upper(COALESCE(codice, '')) = $1) DESC,
             (regexp_replace(upper(COALESCE(piva, '')), '[^A-Z0-9]', '', 'g') IN ($2, $3)) DESC,
             ragione_sociale
    LIMIT 10`,
    values: valori,
  };
}

/** Le righe della vista, anche quelle già in anagrafica: il documento deve vederle tutte (C1).
 *  C2: il limite di 5 s vale solo per la ricerca e l'import su richiesta, non per la sincronizzazione. */
async function righeVista(ponte: Pool, schema: string, tipo: Tipo, q: string, ms: number): Promise<Riga[]> {
  const { text, values } = sqlRicerca(schema, tipo, q);
  // @types/pg non dichiara `query_timeout`, che pg legge per query
  return (await conTempo(ponte.query<Riga>({ text, values, query_timeout: 5000 } as unknown as QueryConfig), ms)).rows;
}

/** Ricerca mirata sulla vista: massimo 10 righe, per codice esatto → P.IVA → ragione sociale (D-111).
 *  `ms` è il tempo massimo: le ricerche automatiche della pagina Documenti passano TEMPO_AUTO_MS. */
export async function cerca(db: Db, ponte: Pool, schema: string, tipo: Tipo, q: string, ms: number = TEMPO_MASSIMO_MS, automatica = false) {
  const inizio = Date.now();
  // interruttore aperto: la ricerca automatica non chiama il ponte per 60 s (la su richiesta prova sempre)
  if (automatica && Date.now() < ponteKoFino) {
    return { errore: 'ponte non disponibile' as const, ms: Date.now() - inizio };
  }
  let righe: Riga[];
  try {
    righe = await righeVista(ponte, schema, tipo, q, ms);
  } catch (e) {
    ponteKoFino = Date.now() + TEMPO_KO_MS; // una ricerca fallita apre l'interruttore
    if (e === LENTO) return { errore: 'ponte lento' as const, ms: Date.now() - inizio };
    // C4: la ricerca non apre anomalie (la regola dei tre giri è della sincronizzazione, §7.14.3):
    // ponte giù (VPN, password, vista) → nessun candidato, non un 500
    return { errore: 'ponte non raggiungibile' as const, ms: Date.now() - inizio };
  }
  if (!automatica) chiudiInterruttore(); // la ricerca su richiesta riuscita richiude l'interruttore
  // esclude chi è già in anagrafica: una sola query sui codici trovati, niente cicli (D-111).
  // D-228 §19: il codice di Integra sta sul ruolo (clienti.codice / fornitori.codice), non in codici_esterni.
  const codici = righe.map(codiceDi);
  const ruoli = tipo === 'cliente'
    ? await db.clienti.findMany({ where: { codice: { in: codici } }, select: { codice: true } })
    : await db.fornitori.findMany({ where: { codice: { in: codici } }, select: { codice: true } });
  const importati = new Set(ruoli.map((x) => x.codice).filter((c): c is string => c !== null));
  return {
    righe: righe.filter((r) => !importati.has(codiceDi(r))).map((r) => ({
      id_integra: r.id_integra, codice: testo(r.codice), ragione_sociale: testo(r.ragione_sociale),
      piva: testo(r.piva), attivo: r.attivo ?? true,
    })),
    ms: Date.now() - inizio,
  };
}

/**
 * Import puntuale in una transazione: rilegge la riga dalla vista per id, poi soggetto + ruolo +
 * versione + codici_esterni. Idempotente per codice; la stessa P.IVA aggiunge il ruolo, ma un secondo
 * codice Integra sulla stessa P.IVA è un doppione e dà 409 (C5, D-111, §4.7.1, V13).
 * Con `documentoId` il nome letto si controlla prima della transazione e il documento si collega
 * dentro la stessa transazione (C1, C3, D-133).
 */
export async function importa(
  db: PrismaService, ponte: Pool, schema: string, tipo: Tipo, idIntegra: number,
  ctx: Contesto = {}, documentoId: bigint | null = null,
) {
  const v = VISTE[VISTA_DI[tipo]];
  let rows: Riga[];
  try {
    rows = (await conTempo(ponte.query<Riga>({
      text: `SELECT ${v.colonne.join(', ')} FROM ${schema}.${v.vista} WHERE id_integra = $1`,
      values: [idIntegra],
      query_timeout: 5000, // C2: il limite vale per l'import su richiesta, non per la sincronizzazione
    } as unknown as QueryConfig), TEMPO_MASSIMO_MS)).rows;
  } catch (e) {
    // R1-02: ponte appeso → 502, non una richiesta che non torna
    if (e === LENTO) throw new BadGatewayException('Integra non risponde in tempo: riprova');
    throw e;
  }
  chiudiInterruttore(); // la ricerca su richiesta riuscita richiude l'interruttore
  const r = rows[0];
  if (!r) throw new NotFoundException(`${tipo} ${idIntegra} non trovato in Integra`);
  const ora = new Date();

  // C3: nome letto e ricerca sul ponte **prima** della transazione: un ponte lento non tiene aperti
  // advisory lock, `FOR UPDATE` e il limite di 5 s della transazione di Prisma.
  let documento: { id: bigint; nome_letto: string } | null = null;
  if (documentoId != null) {
    const campo = await db.documenti_campi.findFirst({
      where: { documento_id: documentoId, campo: 'fornitore' }, select: { valore_letto: true, valore_finale: true },
    });
    const letto = testo(campo?.valore_finale ?? campo?.valore_letto);
    if (!letto) throw new ConflictException('Il documento non ha il nome del fornitore letto');
    // V12: il nome letto lo rilegge il server; C1: la ricerca vede anche i soggetti già importati e
    // deve trovare **questa** riga, con la stessa P.IVA normalizzata. D-243 §19: il mandante è un cliente.
    let c: Riga[];
    try {
      c = await righeVista(ponte, schema, tipo, letto, TEMPO_MASSIMO_MS);
    } catch {
      throw new BadGatewayException('Integra non risponde: riprova');
    }
    if (c.length !== 1 || c[0].id_integra !== idIntegra
      || normalizzaPiva(c[0].piva ?? '') !== normalizzaPiva(r.piva ?? '')) {
      throw new ConflictException('Il fornitore del documento non è questo: controlla il nome letto');
    }
    documento = { id: documentoId, nome_letto: letto };
  }

  return db.$transaction(async (tx) => {
    const codice = codiceDi(r);
    const nome = testo(r.ragione_sociale);
    // R1-05: due import dello stesso soggetto insieme si mettono in fila (V13)
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${'integra:' + tipo + ':' + codice}))`;

    // D-133: con `documento_id` si blocca e si ricontrolla il documento prima di qualsiasi scrittura
    let nomeFile = '';
    if (documento) {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${documento.id} FOR UPDATE`;
      const doc = await tx.documenti_in_arrivo.findUnique({
        where: { id: documento.id }, select: { stato: true, mandante_id: true, file_nome: true },
      });
      if (!doc) throw new NotFoundException('Documento non trovato');
      if (doc.stato !== 'da_controllare' || doc.mandante_id != null) {
        throw new ConflictException('Il documento non è più da controllare o ha già il fornitore');
      }
      // C3: se il nome letto è cambiato mentre si cercava sul ponte, il documento è un altro
      const campo = await tx.documenti_campi.findFirst({
        where: { documento_id: documento.id, campo: 'fornitore' }, select: { valore_letto: true, valore_finale: true },
      });
      if (testo(campo?.valore_finale ?? campo?.valore_letto) !== documento.nome_letto) {
        throw new ConflictException('Il documento è cambiato: riprova');
      }
      nomeFile = doc.file_nome;
    }

    /** D-133: del documento si scrive solo il mandante, mai campi o righe. D-243 §19: il documento si collega
     *  al MANDANTE (cliente) sullo stesso soggetto, non al ruolo grezzo: un cliente importato che non è
     *  ancora mandante lascia il documento in attesa. */
    const collegaDocumento = async (soggettoId: bigint): Promise<boolean> => {
      if (!documento) return false;
      const cliente = await tx.clienti.findUnique({ where: { soggetto_id: soggettoId }, select: { id: true } });
      const mandante = cliente ? await tx.mandanti.findUnique({ where: { cliente_id: cliente.id }, select: { id: true } }) : null;
      if (!mandante) return false; // cliente non ancora mandante: il documento resta in attesa
      await tx.documenti_in_arrivo.update({
        where: { id: documento.id },
        data: { mandante_id: mandante.id },
      });
      await logEvent(tx, {
        tipo: 'documento', azione: 'update', entita: 'documento', entita_id: documento.id, esito: 'successo',
        dettaglio: {
          etichetta: nomeFile, documento_id: String(documento.id), pratica_id: null,
          prima: { mandante_id: null }, dopo: { mandante_id: String(mandante.id) }, codice_integra: codice,
        },
      }, ctx);
      return true;
    };

    /** R1-04: il ruolo c'era già ma senza il codice di Integra: si registra sul ruolo (D-228 §19),
     *  così il giro lo aggiorna e la ricerca non lo ripropone più (D-102, D-111). */
    const registraCodice = async (entitaId: bigint) => {
      // C5: un ruolo con un altro codice Integra è un doppione in Integra (stessa P.IVA su due master):
      // registrargli il secondo farebbe alternare il ruolo a ogni giro
      const ruolo = tipo === 'cliente'
        ? await tx.clienti.findUnique({ where: { id: entitaId }, select: { codice: true } })
        : await tx.fornitori.findUnique({ where: { id: entitaId }, select: { codice: true } });
      if (ruolo?.codice && ruolo.codice !== codice) {
        throw new ConflictException(`Il ${tipo} è già legato al codice Integra ${ruolo.codice}: in Integra c'è un doppione con la stessa P.IVA (da correggere in Integra)`);
      }
      await (tipo === 'cliente' ? tx.clienti.update({ where: { id: entitaId }, data: { codice } }) : tx.fornitori.update({ where: { id: entitaId }, data: { codice } }));
      await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: tipo, entita_id: entitaId, esito: 'successo',
        dettaglio: {
          etichetta: nome, codice, id_integra: r.id_integra,
          prima: { codice_integra: null }, dopo: { codice_integra: codice },
        },
      }, ctx);
    };

    // D-228 §19: il codice di Integra sta sul ruolo, non in codici_esterni (svuotato dall'import massivo)
    const esistente = tipo === 'cliente'
      ? await tx.clienti.findFirst({ where: { codice }, select: { id: true, soggetto_id: true } })
      : await tx.fornitori.findFirst({ where: { codice }, select: { id: true, soggetto_id: true } });
    if (esistente) {
      const documentoCollegato = await collegaDocumento(esistente.soggetto_id);
      return { gia_presente: true, codice_registrato: false, documento_collegato: documentoCollegato, id: String(esistente.id) };
    }

    const d = datiFiscali(r.piva, r.codice_fiscale ?? null, testo(r.paese) || 'IT');
    // D-224 §19: il soggetto si abbina solo per id_integra/codice_master, mai per P.IVA (può essere
    // condivisa da più sedi). La P.IVA si usa solo per creare il soggetto, non per ritrovarlo.
    const codiceMaster = testo(r.codice_master) || null;
    const trovato = await tx.soggetti.findFirst({
      where: { OR: [{ id_integra: r.id_integra }, ...(codiceMaster ? [{ codice_master: codiceMaster }] : [])] },
    });
    const soggetto = trovato ?? await tx.soggetti.create({ data: {
      natura: 'azienda',
      id_integra: r.id_integra,
      codice_master: testo(r.codice_master) || null,
      ragione_sociale: testo(r.ragione_sociale),
      indirizzo: testo(r.indirizzo) || null,
      cap: testo(r.cap) || null,
      citta: testo(r.citta) || null,
      provincia: testo(r.provincia) || null,
      piva_paese: d.piva_paese,
      piva_numero: d.piva_numero,
      codice_fiscale: d.codice_fiscale,
      cf_norm: d.cf_norm,
      paese: d.paese,
      email: testo(r.email)?.toLowerCase() || null,
      pec: testo(r.pec) || null,
      sorgente: 'integra',
      attivo: r.attivo ?? true,
      sincronizzato_il: ora,
    } });

    if (tipo === 'cliente') {
      const gia = await tx.clienti.findFirst({ where: { soggetto_id: soggetto.id } });
      if (gia) {
        await registraCodice(gia.id); // idempotente anche per P.IVA
        const documentoCollegato = await collegaDocumento(soggetto.id);
        return { gia_presente: true, codice_registrato: true, documento_collegato: documentoCollegato, id: String(gia.id) };
      }
      const ruolo = await tx.clienti.create({ data: { soggetto_id: soggetto.id, codice, codice_agente: testo(r.codice_agente) || null, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora } });
      const documentoCollegato = await collegaDocumento(soggetto.id);
      await logEvent(tx, { tipo: 'crud', azione: 'create', entita: 'cliente', entita_id: ruolo.id, esito: 'successo', dettaglio: { etichetta: nome, codice, id_integra: r.id_integra } }, ctx);
      return { creato: true, id: String(ruolo.id), soggetto_id: String(soggetto.id), codice, ragione_sociale: nome, documento_collegato: documentoCollegato };
    }

    const gia = await tx.fornitori.findFirst({ where: { soggetto_id: soggetto.id } });
    if (gia) {
      await registraCodice(gia.id);
      const documentoCollegato = await collegaDocumento(soggetto.id);
      return { gia_presente: true, codice_registrato: true, documento_collegato: documentoCollegato, id: String(gia.id) };
    }
    const ruolo = await tx.fornitori.create({ data: { soggetto_id: soggetto.id, codice, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora } });
    const documentoCollegato = await collegaDocumento(soggetto.id);
    await logEvent(tx, { tipo: 'crud', azione: 'create', entita: 'fornitore', entita_id: ruolo.id, esito: 'successo', dettaglio: { etichetta: nome, codice, id_integra: r.id_integra } }, ctx);
    return { creato: true, id: String(ruolo.id), soggetto_id: String(soggetto.id), codice, ragione_sociale: nome, documento_collegato: documentoCollegato };
  });
}

class CercaFiltro {
  @IsIn(['cliente', 'fornitore']) tipo!: string;
  @IsString() @MaxLength(200) q!: string;
}

class ImportaBody {
  @IsIn(['cliente', 'fornitore']) tipo!: 'cliente' | 'fornitore';
  @Type(() => Number) @IsInt() @Min(0) id_integra!: number;
  /** D-133: facoltativo, solo con `tipo: 'fornitore'`: il documento da collegare nella stessa transazione. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) documento_id?: number;
}

@Controller('integra')
export class AnagraficaIntegraController {
  constructor(private readonly integra: IntegraService, private readonly db: PrismaService) {}

  @Get('cerca')
  @Richiede('dati.consulta') // D-152: i risultati di Integra si vedono con la sola consultazione; l'import resta `dati.importa`
  async cerca(@Query() f: CercaFiltro) {
    const c = await this.integra.ponte();
    if (!c) throw new BadGatewayException('Sincronizzazione non configurata');
    const r = await cerca(this.db, c.pool, c.schema, f.tipo as Tipo, f.q);
    // R1-01: il ponte giù o lento è un 502 chiaro, non una lista vuota
    if ('errore' in r) {
      throw new BadGatewayException(r.errore === 'ponte lento'
        ? 'Integra non risponde in tempo: riprova'
        : 'Integra non raggiungibile: riprova più tardi');
    }
    return r;
  }

  @Post('importa')
  @HttpCode(200)
  @Richiede('dati.importa')
  async importa(@Req() req: Request, @Body() b: ImportaBody) {
    const c = await this.integra.ponte();
    if (!c) throw new BadGatewayException('Sincronizzazione non configurata');
    // D-133: collegare il documento richiede anche il permesso di correggerlo (come `PUT documenti/:id`),
    // controllato prima di scrivere qualsiasi cosa
    if (b.documento_id != null && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('provvigioni.modifica')) {
      throw new ForbiddenException('Serve il permesso di correggere i documenti');
    }
    return importa(this.db, c.pool, c.schema, b.tipo, b.id_integra, contesto(req), b.documento_id != null ? BigInt(b.documento_id) : null);
  }
}
