import {
  BadGatewayException, BadRequestException, Body, applyDecorators, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Logger, NotFoundException, Param, ParseIntPipe,
  PayloadTooLargeException, Post, Put, Query, Req, Res, StreamableFile, UnsupportedMediaTypeException, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import { Prisma, type PrismaClient } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import type { Request, Response } from 'express';
import { permessiDi, Richiede, TentativiGuard, contesto } from './accesso';
import { Data, Facoltativo } from './mandanti';
import { letturaConfig, righePagina } from './impostazioni';
import { excelInPdf } from './converti-pdf';
import { CON_PRATICA, TIPI_DOCUMENTO, type CalcoloDocumento, type TipoDocumento, fiscale, mandanteAbilitato, giornoRoma, iso, nomeAgente, nomeLinea, praticaDaDb, type Testata } from './motore/dati';
import { chiaveRiga, netto, perCodice, r2 } from './motore/motore';
import { aggiornaPratica } from './pratiche';
import { cerca, importa, TEMPO_AUTO_MS } from './anagrafica-integra';
import { IntegraService } from './integra';
import { cercaLegame } from './storico';
import { type ClienteConCorrente, annullataPerOrdine, candidatiDoppio, controlliFissi, esitoCodiceCliente, fattoreSconto, filtroDalTipo, importoLetto, lettoDaCampi, mancaAgenziaRighe, mancaRappresentanzaRighe, normalizzaNome, normalizzaPiva, propostaDocumento, ricordaAlias, riconosciClienteDai, risolviMandante, ruoloConferma, soglieLettura, STATI_PRATICHE, superatiConferma, valutaLettura, type Contesto as ContestoProposta, type FiltroPratiche, type Letto, type RigaStorico } from './proposta';
import { PrismaService } from './prisma.service';
import { pivaDivisa } from './soggetti';
import { scriviCodiceCliente } from './codici-fornitore';
import { type Contesto, apriAnomalia, chiudiAnomalia, logEvent } from './registro';

// Documenti fiscali della pratica e canale comune di ingresso dei file (F2-A3, §4.2.7.1, §5.3, §6.5, §8.1).
// Il browser manda solo i valori digitati; netto, totali e stato li calcola il server (V12, D-28).

type Tx = Prisma.TransactionClient;
type Db = Prisma.TransactionClient | PrismaClient;
const Dec = Prisma.Decimal;
const dataIt = (s: string) => s.split('-').reverse().join('/');
const NOME: Record<TipoDocumento, string> = {
  ordine: 'Ordine', conferma: 'Conferma', proforma: 'Proforma', fattura: 'Fattura', nota_credito: 'Nota di credito', pagamento: 'Pagamento', altro: 'Documento',
};
/** Fase della fotografia delle righe (§4.2.8) per tipo di documento: gli altri tipi non hanno righe (come il seed).
 *  D-197 §19: anche la nota di credito salva le sue righe, in una fase propria. */
export const faseDi = (tipo: TipoDocumento): 'ordine' | 'conferma' | 'fattura' | 'nota_credito' | null =>
  tipo === 'ordine' ? 'ordine' : (tipo === 'conferma' || tipo === 'proforma') ? 'conferma' : tipo === 'fattura' ? 'fattura' : tipo === 'nota_credito' ? 'nota_credito' : null;

/* ---------- Canale comune: file → disco → coda (§6.5 punti 1–2, D-34, D-36) ---------- */

const MB = Number(process.env.DOCUMENTI_MAX_MB) || 20;
export const MAX_BYTE = MB * 1024 * 1024;

export interface FileRicevuto {
  nome: string; // nome originale: solo da mostrare, mai usato sul disco
  dati: Buffer;
  origine: 'caricamento' | 'email';
  email_da?: string;
  email_oggetto?: string;
}

/** Formati ammessi, riconosciuti dai primi byte (non dall'estensione né dal Content-Type del browser). D-60: anche le foto. */
const FORMATI = [
  { est: 'pdf', mime: 'application/pdf', firma: Buffer.from('%PDF-') },
  { est: 'jpg', mime: 'image/jpeg', firma: Buffer.from([0xff, 0xd8, 0xff]) },
  { est: 'png', mime: 'image/png', firma: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
];
const ZIP_OLE = [Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from([0xd0, 0xcf, 0x11, 0xe0])]; // xlsx/xlsm; xls e msg

/** Estensione del file dai byte; 415 con un messaggio chiaro per i messaggi di Outlook e per il resto.
 *  D-250 §19: l'Excel (.xlsx, .xlsm, .xls) non si rifiuta più (modifica D-60): si riconosce dai byte
 *  (ZIP o OLE) e dall'estensione, e torna la sua estensione per conservarlo e convertirlo in PDF. */
const EXCEL_EST = /\.(xlsx|xlsm|xls)$/i;
function formato(dati: Buffer, nome: string): string {
  const f = FORMATI.find((x) => dati.subarray(0, x.firma.length).equals(x.firma));
  if (f) return f.est;
  if (/\.msg$/i.test(nome)) throw new UnsupportedMediaTypeException("I messaggi di Outlook (.msg) non si caricano: salva l'allegato e carica quello");
  const excel = EXCEL_EST.exec(nome);
  if (excel && ZIP_OLE.some((z) => dati.subarray(0, z.length).equals(z))) return excel[1].toLowerCase();
  throw new UnsupportedMediaTypeException('Il file non è un PDF, una foto (JPEG, PNG) né un Excel (.xlsx, .xls)');
}

export type EsitoArrivo =
  | { esito: 'in_coda'; id: string; file_nome: string; stato: string; ricevuto_il: string }
  | { esito: 'ignorato'; motivo: 'scartato' };

/** Scrive il file in modo idempotente e atomico (A4-03): prima su un temporaneo, poi `link` sul percorso
 *  finale, che fallisce se c'è già. Se il percorso esiste, ne confronta l'impronta: diversa = un file
 *  scritto a metà o con un contenuto diverso, si sostituisce con `rename`; uguale = il temporaneo si butta.
 *  La stessa scrittura rimette il file anche dopo il commit (A3-05). */
async function scriviFile(radice: string, file_percorso: string, dati: Buffer, hash: string): Promise<void> {
  await mkdir(dirname(join(radice, file_percorso)), { recursive: true });
  const destinazione = join(radice, file_percorso);
  const tmp = `${destinazione}.${randomUUID()}.tmp`;
  await writeFile(tmp, dati, { flag: 'wx' });
  try {
    await link(tmp, destinazione);
    await rm(tmp);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'EEXIST') { await rm(tmp, { force: true }).catch(() => undefined); throw e; }
    const esistente = await readFile(destinazione).catch(() => null);
    if (esistente && createHash('sha256').update(esistente).digest('hex') === hash) await rm(tmp, { force: true });
    else await rename(tmp, destinazione);
  }
}

/** Converte un Excel arrivato in PDF (D-250 §19). Se LibreOffice manca o la conversione fallisce:
 *  rifiuto chiaro, evento nel registro e nessun file orfano (il file si scrive solo dopo). */
async function convertiExcel(db: PrismaService, dati: Buffer, est: string, file_nome: string, ctx: Contesto): Promise<Buffer> {
  try {
    return await excelInPdf(dati, est);
  } catch (e) {
    await logEvent(db, {
      tipo: 'documento', azione: 'upload', entita: 'documento', entita_id: null, esito: 'errore',
      dettaglio: { etichetta: file_nome, errore: (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 300) },
    }, ctx);
    throw new UnsupportedMediaTypeException("Non riesco a convertire l'Excel in PDF: carica il PDF");
  }
}

/** Unico ingresso dei file (caricamento ora, casella email in F6-A1). Il file va su disco **prima** della transazione,
 *  con l'impronta SHA-256 come nome; la riga in coda e l'evento nella stessa transazione (D-36). Se la transazione
 *  fallisce il file resta orfano: stesso contenuto = stesso nome, un nuovo invio lo riusa (ponytail: la pulizia dei
 *  file senza riga arriva con la pulizia notturna, F5-A5). D-250 §19: un Excel si converte in PDF, il PDF diventa il
 *  documento e l'originale si conserva accanto; l'impronta dei doppioni resta quella dell'originale. */
export async function riceviDocumento(db: PrismaService, f: FileRicevuto, ctx: Contesto): Promise<EsitoArrivo> {
  if (f.dati.length > MAX_BYTE) throw new PayloadTooLargeException(`Il file supera ${MB} MB`);
  const est = formato(f.dati, f.nome);
  const excel = est === 'xlsx' || est === 'xlsm' || est === 'xls';
  const hash = createHash('sha256').update(f.dati).digest('hex'); // D-250: sull'originale, anche per gli Excel
  // Il 409 del doppione dice la pratica dell'abbinamento **e** la riga del documento che ha già il file:
  // così la pagina Documenti linka la pratica o, se non c'è, la pagina del documento (id dal database, V12/D-28).
  const doppione = async (client: Db, riga: { id: bigint; abbinato_pratica_id: bigint | null } | null) => {
    const pratica_id = riga?.abbinato_pratica_id ?? null;
    const p = pratica_id == null ? null
      : await client.ordini_fornitore_testata.findUnique({ where: { id: pratica_id }, select: { numero_ordine: true } });
    const documento = riga ? { id: String(riga.id) } : null;
    return p
      ? new ConflictException({
        message: `Documento già caricato: è lo stesso file della pratica ${p.numero_ordine}`,
        pratica: { id: String(pratica_id), numero: p.numero_ordine },
        documento,
      })
      : new ConflictException({ message: 'Documento già caricato: è lo stesso file di uno già arrivato', pratica: null, documento });
  };

  const radice = process.env.DOCUMENTI_DIR;
  if (!radice) throw new Error('DOCUMENTI_DIR non definita in .env');
  // D-60: in coda in_arrivo/AAAA/AAAAMMGG/<impronta>.<est> (giorno di Roma); all'abbinamento va nella cartella della
  // pratica (archivia). Un file scartato ricaricato resta dove era
  const g = giornoRoma(new Date()).replace(/-/g, '');
  const file_nome = basename(f.nome.replace(/\\/g, '/')).replace(/[\x00-\x1f]/g, '').slice(0, 255) || `documento.${est}`;
  // A4-14: se la riga con la stessa impronta sparisce fra la lettura e la transazione, si rifà da capo una volta
  for (let tentativo = 0; ; tentativo++) {
    const gia = await db.documenti_in_arrivo.findUnique({ where: { file_hash: hash }, select: { id: true, stato: true, file_percorso: true, file_originale: true, abbinato_pratica_id: true } });
    if (gia && gia.stato !== 'scartato') throw await doppione(db, gia);
    // U10/D-122: un file scartato non si rianima da solo: dalla casella si ignora (D-54 lo ricarica a mano)
    if (gia && f.origine !== 'caricamento') return { esito: 'ignorato', motivo: 'scartato' };
    // D-250 §19: la conversione avviene qui, dopo il controllo del doppione (un doppione non riconverte)
    const fileDati = excel ? await convertiExcel(db, f.dati, est, file_nome, ctx) : f.dati;
    const fileEst = excel ? 'pdf' : est;
    const hashFile = excel ? createHash('sha256').update(fileDati).digest('hex') : hash;
    const dirBase = `in_arrivo/${g.slice(0, 4)}/${g}`;
    const file_percorso = gia?.file_percorso ?? `${dirBase}/${hash}.${fileEst}`;
    const file_originale = excel ? (gia?.file_originale ?? `${dirBase}/${hash}.${est}`) : null;
    const scrivi = async () => {
      await scriviFile(radice, file_percorso, fileDati, hashFile);
      if (file_originale) await scriviFile(radice, file_originale, f.dati, hash);
    };
    await scrivi();
    try {
      const d = await db.$transaction(async (tx) => {
        // D-248 §19: `caricato_da_id` è chi ha caricato (sessione, mai dal browser) e non si sovrascrive;
        // le email restano NULL. `utente_id` resta «chi ha caricato o controllato» (D-33).
        const dati = { origine: f.origine, email_da: f.email_da ?? null, email_oggetto: f.email_oggetto ?? null, file_nome, utente_id: ctx.utente_id ?? null, caricato_da_id: f.origine === 'caricamento' ? ctx.utente_id ?? null : null };
        let d;
        if (gia) {
          await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${gia.id} FOR UPDATE`;
          const riga = await tx.documenti_in_arrivo.findUnique({ where: { id: gia.id } });
          if (!riga) return null; // A4-14: la riga è stata eliminata fra la lettura e la transazione
          if (riga.stato !== 'scartato') throw await doppione(tx, riga);
          d = await tx.documenti_in_arrivo.update({
            where: { id: gia.id },
            data: { ...dati, stato: 'in_coda', tentativi: 0, errore: null, ricevuto_il: new Date(), scartato_il: null, scartato_da: null, motivo_scarto: null, nota_scarto: null },
          });
        } else {
          d = await tx.documenti_in_arrivo.create({ data: { ...dati, file_hash: hash, file_percorso, file_originale } });
        }
        await logEvent(tx, {
          tipo: 'documento', azione: 'upload', entita: 'documento', entita_id: d.id, esito: 'successo',
          dettaglio: { etichetta: file_nome, documento_id: String(d.id), file_nome, dimensione: f.dati.length, origine: f.origine, recuperato: !!gia },
        }, ctx);
        return d;
      });
      if (!d) {
        if (tentativo === 0) continue; // A4-14: si rifà da capo con una riga e un percorso nuovi
        throw new Error('riga del documento sparita due volte di seguito');
      }
      await scrivi(); // A3-05: rimette il file se un'eliminazione dello stesso file l'ha tolto dopo il commit
      // F6-A2: qui, dopo il commit, si sveglia il lettore (stato in_coda = da leggere, §6.5)
      return { esito: 'in_coda', id: String(d.id), file_nome: d.file_nome, stato: d.stato, ricevuto_il: d.ricevuto_il.toISOString() };
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') { // stesso file arrivato insieme da due parti
        const altra = await db.documenti_in_arrivo.findUnique({ where: { file_hash: hash }, select: { id: true, stato: true, abbinato_pratica_id: true } });
        throw await doppione(db, altra);
      }
      throw e;
    }
  }
}

/* ---------- Coda per il lettore (F6-A1, §6.5 punto 2): la userà F6-A2, senza rotte ---------- */

/** Prende il documento più vecchio in coda e lo porta `in_lettura`: prelievo e cambio di stato nella
 *  stessa transazione (V13). `SKIP LOCKED`: più processi leggono insieme, ognuno un file diverso. */
export async function prelevaDocumento(db: PrismaService): Promise<{ id: bigint; file_nome: string; file_percorso: string; tentativi: number } | null> {
  return db.$transaction(async (tx) => {
    const righe = await tx.$queryRaw<{ id: bigint; file_nome: string; file_percorso: string; tentativi: number }[]>`
      SELECT id, file_nome, file_percorso, tentativi FROM documenti_in_arrivo
      WHERE stato = 'in_coda' ORDER BY ricevuto_il, id FOR UPDATE SKIP LOCKED LIMIT 1`;
    const d = righe[0];
    if (!d) return null;
    const tentativi = d.tentativi + 1;
    await tx.documenti_in_arrivo.update({ where: { id: d.id }, data: { stato: 'in_lettura', tentativi } });
    // D-164 §19: il cambio di stato è un evento, così la pagina Documenti si aggiorna da sola (SSE)
    await logEvent(tx, {
      tipo: 'documento', azione: 'stato', entita: 'documento', entita_id: d.id, esito: 'successo',
      dettaglio: { etichetta: d.file_nome, documento_id: String(d.id), prima: { stato: 'in_coda' }, dopo: { stato: 'in_lettura' } },
    }, {});
    return { id: d.id, file_nome: d.file_nome, file_percorso: d.file_percorso, tentativi };
  });
}

/** Lettura non riuscita (§6.5 punto 2): fino a 3 tentativi torna `in_coda` con l'errore; al terzo
 *  porta `errore`, scrive l'evento e apre `lettura.fallita`. Se la riga non è `in_lettura` non si
 *  tocca (un'altra richiesta l'ha già presa). Ritorna lo stato finale. */
export async function letturaFallita(db: PrismaService, id: bigint, errore: string): Promise<string> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${id} FOR UPDATE`;
    const riga = await tx.documenti_in_arrivo.findUnique({ where: { id } });
    if (!riga || riga.stato !== 'in_lettura') return riga?.stato ?? ''; // non in lettura: non si tocca
    const errorePulito = errore.replace(/\s+/g, ' ').slice(0, 300);
    if (riga.tentativi >= 3) {
      await tx.documenti_in_arrivo.update({ where: { id }, data: { stato: 'errore', errore: errorePulito } });
      await logEvent(tx, {
        tipo: 'documento', azione: 'upload', entita: 'documento', entita_id: id, esito: 'errore',
        dettaglio: { etichetta: riga.file_nome, documento_id: String(id), file_nome: riga.file_nome, tentativi: riga.tentativi, errore: errorePulito },
      }, {});
      await apriAnomalia(tx, {
        servizio: 'lettura', codice: 'lettura.fallita', chiave: String(id),
        messaggio: `Il documento ${riga.file_nome} non si legge dopo 3 tentativi: aprirlo in Documenti e inserire i dati a mano, o scartarlo.`,
        dettaglio: { documento_id: String(id), errore: errorePulito },
      });
      return 'errore';
    }
    await tx.documenti_in_arrivo.update({ where: { id }, data: { stato: 'in_coda', errore: errorePulito } });
    return 'in_coda';
  });
}

/** Il servizio di lettura non risponde (chiave scaduta, crediti finiti: 401/402/403/429): la riga torna
 *  `in_coda` **senza** consumare il tentativo (A4-01), perché non è colpa del documento. Apre
 *  `lettura.non_raggiungibile` con la chiave vuota, come il controllo di Sistema (§7.14.3): un'anomalia
 *  sola di servizio, non una per documento. */
export async function letturaNonRaggiungibile(db: PrismaService, id: bigint, errore: string): Promise<string> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${id} FOR UPDATE`;
    const riga = await tx.documenti_in_arrivo.findUnique({ where: { id } });
    if (!riga || riga.stato !== 'in_lettura') return riga?.stato ?? ''; // non in lettura: non si tocca
    const errorePulito = errore.replace(/\s+/g, ' ').slice(0, 300);
    await tx.documenti_in_arrivo.update({ where: { id }, data: { stato: 'in_coda', tentativi: Math.max(0, riga.tentativi - 1), errore: errorePulito } });
    await apriAnomalia(tx, {
      servizio: 'lettura', codice: 'lettura.non_raggiungibile',
      messaggio: `Il servizio di lettura non è raggiungibile (${errorePulito}): i documenti restano in coda.`,
      dettaglio: { errore: errorePulito },
    });
    return 'in_coda';
  });
}

/** Pezzo di nome leggibile e sicuro per il disco: lettere senza accenti, cifre, . _ - (D-60). */
const pulisci = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);

/** Archivio per pratica (D-60 §19, sostituisce D-55): dopo il commit il file abbinato va in
 *  pratiche/AAAA/AAAAMM/<numero pratica>/<tipo>_<numero o data>.<est> (AAAA/AAAAMM = data della pratica), con _2, _3… se
 *  il nome c'è già. Ordine sicuro: copia (mai sopra un altro file) → percorso nel database solo se nessuno l'ha cambiato →
 *  via il vecchio. Se qualcosa fallisce il file resta dov'era e il percorso salvato è giusto; al più resta una copia orfana. */
export async function archivia(db: PrismaService, arrivo_id: bigint) {
  const radice = process.env.DOCUMENTI_DIR;
  if (!radice) throw new Error('DOCUMENTI_DIR non definita in .env');
  const a = await db.documenti_in_arrivo.findUnique({
    where: { id: arrivo_id },
    select: { file_percorso: true, documenti: { orderBy: { id: 'asc' }, take: 1, include: { testata: { select: { numero_ordine: true, data_ordine: true } } } } },
  });
  const d = a?.documenti[0];
  if (!a || !d) return null;
  // la cartella non segue la data della pratica, che cambia con gli ordini: si riusa quella dei file già archiviati
  const nome = pulisci(d.testata.numero_ordine) || 'pratica';
  const gia = await db.documenti_in_arrivo.findFirst({
    where: { file_percorso: { startsWith: 'pratiche/' }, documenti: { some: { testata_id: d.testata_id } } },
    select: { file_percorso: true },
  });
  const g = iso(d.testata.data_ordine).replace(/-/g, '');
  const cartella = gia?.file_percorso.startsWith('pratiche/') && dirname(gia.file_percorso).endsWith('/' + nome)
    ? dirname(gia.file_percorso) : `pratiche/${g.slice(0, 4)}/${g.slice(0, 6)}/${nome}`;
  if (dirname(a.file_percorso) === cartella) return a.file_percorso; // già nella sua pratica
  const base = `${d.tipo}_${pulisci(d.numero) || iso(d.data)}`;
  await mkdir(join(radice, cartella), { recursive: true });
  for (let n = 1; ; n++) {
    const nuovo = `${cartella}/${base}${n > 1 ? '_' + n : ''}${extname(a.file_percorso)}`;
    try {
      await copyFile(join(radice, a.file_percorso), join(radice, nuovo), constants.COPYFILE_EXCL);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EEXIST' && n < 100) continue;
      if (code === 'ENOENT') { // un'altra richiesta l'ha già spostato: vale il percorso salvato adesso
        const ora = await db.documenti_in_arrivo.findUnique({ where: { id: arrivo_id }, select: { file_percorso: true } });
        if (ora && ora.file_percorso !== a.file_percorso) return ora.file_percorso;
      }
      throw e;
    }
    let fatto = false;
    try {
      fatto = (await db.documenti_in_arrivo.updateMany({ where: { id: arrivo_id, file_percorso: a.file_percorso }, data: { file_percorso: nuovo } })).count > 0;
    } finally {
      await rm(join(radice, fatto ? a.file_percorso : nuovo), { force: true });
    }
    return fatto ? nuovo : null;
  }
}
const log = new Logger('documenti');
/** Dopo il commit: uno spostamento che fallisce non annulla l'abbinamento, già salvato (il file resta dov'era). */
const archiviaDopo = async (db: PrismaService, arrivo_id: bigint | null) => {
  if (arrivo_id) await archivia(db, arrivo_id).catch((e: Error) => log.warn(`file del documento in arrivo ${arrivo_id} non spostato: ${e.message}`));
};

/** Parametri della ricerca dei documenti per l'abbinamento a mano (§7.7, §8.1). */
class CercaDocumenti {
  @Type(() => Number) @IsInt() @Min(1) mandante_id!: number;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}$/) mese?: string; // AAAA-MM del bollettino: i suoi documenti vengono prima
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limite?: number;
}

/* ---------- Pagina Documenti (F6-A4a, §7.9, §8.1, D-72) ---------- */

const STATI_ELENCO = ['da_controllare', 'in_coda', 'in_lettura', 'errore'] as const;
// §7.9: la lista «Da controllare» mostra anche i documenti in coda e in lettura, in cima.
// Anche `errore` (D-208): un documento non letto dopo 3 tentativi si apre e si sistema a mano o
// si scarta, quindi è da decidere come gli altri; fuori da qui non era raggiungibile da nessuna pagina.
const STATI_APERTE = ['in_coda', 'in_lettura', 'da_controllare', 'errore'] as const;
const STATI_FILTRO = [...STATI_ELENCO, 'aperte'] as const;
const TIPI_ARRIVO = [...TIPI_DOCUMENTO, 'bollettino'] as const;
const MOTIVI_SCARTO = ['Doppione', 'Non riguarda Decobrands', 'Documento illeggibile', 'Altro', 'Tolto dalla coda'] as const;

class ElencoDocumenti {
  @IsOptional() @IsIn(STATI_FILTRO) stato?: (typeof STATI_FILTRO)[number];
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(TIPI_ARRIVO) tipo?: (typeof TIPI_ARRIVO)[number];
  @IsOptional() @IsIn(['affidabile', 'da_controllare', 'bassa']) livello?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pagina?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) per_pagina?: number;
  // «Prendi dalla coda» (D-186 §19): filtri sui documenti in coda della pratica (fornitore e cliente riconosciuti)
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) mandante_id?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) cliente_id?: number;
  // D-248 §19: solo i documenti caricati dall'utente della sessione (filtro fatto dal server, V12)
  @IsOptional() @Transform(({ value }) => value === '1' || value === true) @IsBoolean() solo_miei?: boolean;
}

/** Filtro per stato delle pratiche suggerite nel dettaglio del documento (D-178 §19, V12). */
class FiltroDettaglio {
  @IsOptional() @IsIn(STATI_PRATICHE) filtro?: FiltroPratiche;
}

class ScartaDocumento {
  @IsIn(MOTIVI_SCARTO as unknown as string[]) motivo!: string;
  @IsOptional() @IsString() @MaxLength(2000) nota?: string;
}

/** D-255 §19: scarto multiplo da Documenti. Id unici e interi, massimo 200 per richiesta. */
class ScartaMultipli {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ArrayUnique() @IsInt({ each: true }) @Type(() => Number) ids!: number[];
  @IsIn(MOTIVI_SCARTO as unknown as string[]) motivo!: string;
  @IsOptional() @IsString() @MaxLength(2000) nota?: string;
}

/** Scarto di un documento (V13, D-36): controllo dello stato e scrittura dentro la stessa
 *  transazione; motivo e nota valgono per tutti. Riutilizzata dallo scarto singolo e da quello
 *  multiplo (D-255 §19): un documento non più nello stato giusto ferma tutto con 409. */
async function scartaArrivo(tx: Tx, did: bigint, motivo: string, nota: string | null, ctx: Contesto) {
  await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
  const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
  if (!d) throw new NotFoundException('Documento non trovato');
  if (!['da_controllare', 'errore', 'in_coda'].includes(d.stato)) {
    throw new ConflictException(`Il documento ${d.file_nome} è già abbinato, scartato o in lettura`);
  }
  // il PDF di un bollettino non si scarta: la pulizia degli scartati cancellerebbe il suo file (D-74)
  if (d.abbinato_bollettino_id) throw new ConflictException(`Il documento ${d.file_nome} è il PDF di un bollettino`);
  await tx.documenti_in_arrivo.update({
    where: { id: did },
    data: { stato: 'scartato', scartato_il: new Date(), scartato_da: ctx.utente_id ?? null, motivo_scarto: motivo, nota_scarto: nota },
  });
  // il catalogo §15.2.4 non ha un codice per lo scarto: si usa documento/update (D-72)
  const e = await logEvent(tx, {
    tipo: 'documento', azione: 'update', entita: 'documento', entita_id: did, esito: 'successo',
    dettaglio: {
      etichetta: d.file_nome, documento_id: String(did), stato: 'scartato', motivo, nota,
      pratica_id: null, prima: { stato: d.stato }, dopo: { stato: 'scartato' },
    },
  }, ctx);
  // §7.14.3: l'anomalia della lettura si chiude quando il documento è scartato
  await chiudiAnomalia(tx, 'lettura', 'lettura.fallita', String(did));
  return e;
}

/** D-204: sostituzione di un ordine/conferma/proforma già registrato con la versione aggiornata. */
class SostituisciDocumento {
  @IsString() @IsNotEmpty() @MaxLength(2000) motivo!: string;
}

/** D-152: la persona sceglie il fornitore o il cliente fra i candidati del CRM o di Integra. */
class ScegliSoggetto {
  @IsIn(['mandante', 'cliente']) ruolo!: 'mandante' | 'cliente';
  @IsIn(['crm', 'integra']) fonte!: 'crm' | 'integra';
  @IsString() @IsNotEmpty() @MaxLength(30) id!: string;
}

/** D-165: salva nel CRM la P.IVA letta dal documento per il soggetto riconosciuto che non ne ha una. */
class SalvaPiva {
  @IsIn(['mandante', 'cliente']) ruolo!: 'mandante' | 'cliente';
}

/** Correzione dei dati letti: testata e righe arrivano come oggetti, validati qui campo per campo
 *  (le righe con `i` conservano i metadati, quelle senza sono nuove). */
interface CorrezioneLettura {
  testata: Record<string, unknown>;
  righe: Record<string, unknown>[];
  verificati?: string[]; // campi confermati con il ✓ (F6-A4b): restano verificati anche se il valore non cambia
  note?: string; // D-247 §19: nota libera del documento, vuota = NULL
}

type DbLetto = Prisma.TransactionClient | PrismaClient;

/** Tipo del file dall'estensione salvata (D-60): per la pagina, che sceglie PDF o immagine. */
const fileTipo = (percorso: string) => {
  const p = percorso.toLowerCase();
  return p.endsWith('.jpg') || p.endsWith('.jpeg') ? 'jpg' : p.endsWith('.png') ? 'png' : 'pdf';
};

const controlliFalliti = (v: unknown): number => {
  const f = (v as { falliti?: unknown[] } | null)?.falliti;
  return Array.isArray(f) ? f.length : 0;
};

/** D-176: i punti sull'abbinamento (gruppo «confronto») salvati fra i controlli del documento, separati dal livello di lettura. */
const confrontiFalliti = (v: unknown): number => {
  const f = (v as { falliti?: { gruppo?: string }[] } | null)?.falliti;
  return Array.isArray(f) ? f.filter((c) => c.gruppo === 'confronto').length : 0;
};

/** Pool e schema del ponte di Integra (D-111): null se la sincronizzazione non è configurata. */
type Ponte = NonNullable<Awaited<ReturnType<IntegraService['ponte']>>>;

/** Una riga dello storico ridotta ai campi della proposta (D-112). `sconto` = `sconto_1` del vecchio CRM. */
const rigaStorico = (r: { cliente_codice_fornitore: string | null; cliente_ragione_sociale: string | null; cliente_piva: string | null; subagente_nome: string | null; sconto_1: Prisma.Decimal }): RigaStorico => ({
  cliente_codice_fornitore: r.cliente_codice_fornitore,
  cliente_ragione_sociale: r.cliente_ragione_sociale,
  cliente_piva: r.cliente_piva,
  subagente_nome: r.subagente_nome,
  sconto: Number(r.sconto_1),
  rappresentato: !!r.subagente_nome, // D-112: falso = fornitore senza rappresentanza
});

/** Contesto della proposta (D-111/D-112): candidati di Integra e righe dello storico per un documento.
 *  Il ponte si tocca solo se serve (fornitore o cliente non riconosciuti) e una ricerca per tipo; senza
 *  ponte si prosegue senza candidati e l'esito resta quello di oggi. */
async function contestoDocumento(db: DbLetto, ponte: Ponte | null, letto: Letto, fornitoreNome: string | null): Promise<ContestoProposta> {
  const c: ContestoProposta = {};
  if (letto.mandante_id == null) {
    // D-243 §19: il mandante è un cliente di Integra: si cerca fra i clienti prima per P.IVA, poi per nome
    const piva = normalizzaPiva(letto.piva_fornitore ?? '');
    const q = piva.length >= 11 ? piva : fornitoreNome;
    if (ponte && q) {
      const r = await cerca(db as PrismaService, ponte.pool, ponte.schema, 'cliente', q, TEMPO_AUTO_MS, true);
      if (!('errore' in r)) c.mandante_su_integra = r.righe;
      else c.integra_non_raggiungibile = true; // D-152: candidati solo dal CRM, con la nota
    }
    return c;
  }
  // D-112: fornitore riconosciuto → storico della coppia (per codice del fornitore) e candidati cliente
  const storico = await cercaLegame(db, { mandanteId: letto.mandante_id, codice: letto.codice_cliente ?? null });
  c.storico = storico.map(rigaStorico);
  if (ponte) {
    const q = (letto.codice_cliente || letto.piva_cliente || letto.cliente || '').trim();
    if (q) {
      const r = await cerca(db as PrismaService, ponte.pool, ponte.schema, 'cliente', q, TEMPO_AUTO_MS, true);
      if (!('errore' in r)) c.cliente_su_integra = r.righe;
      else c.integra_non_raggiungibile = true; // D-152
    }
  }
  return c;
}

/** D-111/D-112: per la lista, i documenti con fornitore o cliente da importare. Una ricerca di Integra
 *  per chiave distinta e una query di storico, mai per riga (V12). `fornitore` = fornitore non in
 *  anagrafica con una sola riga in Integra; `cliente` = fornitore riconosciuto e cliente non riconosciuto
 *  con la coppia nello storico (con subagente) o una sola riga in Integra. */
async function esitiImportazione(
  db: PrismaService,
  ponte: Ponte | null,
  righe: { id: bigint; mandante_id: bigint | null; fornitore: string | null; fornitore_piva: string | null; fornitore_letto: string | null; codice_cliente: string | null; cliente: string | null; piva_cliente: string | null }[],
  clienti: ClienteConCorrente[],
): Promise<{ fornitore: Set<bigint>; cliente: Set<bigint>; integra: 'non_disponibile' | null }> {
  const fornitore = new Set<bigint>();
  const cliente = new Set<bigint>();
  let ponteGiu = false; // R1-02: dopo il primo errore le ricerche successive aspettano solo il tempo massimo
  let ponteKo = false; // ponte non interrogato o senza risposta: i candidati da importare non sono aggiornati

  if (ponte) {
    // fornitore non riconosciuto → una ricerca per nome distinto (di norma una per pagina)
    const senzaFornitore = righe.filter((r) => r.mandante_id == null && r.fornitore_letto);
    for (const nome of new Set(senzaFornitore.map((r) => r.fornitore_letto!))) {
      const r = await cerca(db, ponte.pool, ponte.schema, 'cliente', nome, TEMPO_AUTO_MS, true);
      if ('errore' in r) { ponteGiu = true; ponteKo = true; break; }
      if (r.righe.length === 1) {
        for (const d of senzaFornitore) if (d.fornitore_letto === nome) fornitore.add(d.id);
      }
    }
  }

  const conFornitore = righe.filter((r) => r.mandante_id != null);
  if (!conFornitore.length) return { fornitore, cliente, integra: ponteKo ? 'non_disponibile' : null };
  const fornitori = [...new Set(conFornitore.map((r) => r.mandante_id!))];
  const interscambi = await db.interscambio.findMany({
    where: { mandante_id: { in: fornitori } },
    select: { cliente_id: true, mandante_id: true, codice_cliente_fornitore: true },
  });
  // D-112: coppia con subagente nello storico → proposta di import (subagente + sconto).
  // R1-11: solo i codici della pagina; R1-06: `mandante_id` nello storico importato è NULL, si confronta il nome.
  // C1 (0b-02 correzioni 1): un documento senza codice si ritrova con la chiave `fornitore|`, quindi
  // contano anche le righe dello storico senza codice. Una query sola per pagina (D-106).
  const codici = [...new Set(conFornitore.map((r) => r.codice_cliente).filter((c): c is string => !!c))];
  const senzaCodice = conFornitore.some((r) => !r.codice_cliente);
  const filtriStorico: Prisma.interscambio_storicoWhereInput[] = [];
  if (codici.length) filtriStorico.push({ cliente_codice_fornitore: { in: codici, mode: 'insensitive' } });
  if (senzaCodice) filtriStorico.push({ cliente_codice_fornitore: null }, { cliente_codice_fornitore: '' });
  const storici = filtriStorico.length
    ? await db.interscambio_storico.findMany({
        where: { subagente_nome: { not: null }, OR: filtriStorico },
        select: { fornitore_ragione_sociale: true, fornitore_piva: true, cliente_codice_fornitore: true },
      })
    : [];
  const chiaveStorico = (fornitore: string | null, codice: string | null) => `${normalizzaNome(fornitore ?? '')}|${(codice ?? '').toLowerCase()}`;
  // C2 (0b-02 correzioni 1): la stessa regola di `cercaLegame` (storico.ts), P.IVA normalizzata o nome,
  // non solo il nome: l'elenco deve proporre quello che propone il dettaglio.
  const chiavePiva = (piva: string | null, codice: string | null) => `${normalizzaPiva(piva ?? '')}|${(codice ?? '').toLowerCase()}`;
  const storicoNome = new Set(storici.filter((s) => s.fornitore_ragione_sociale).map((s) => chiaveStorico(s.fornitore_ragione_sociale, s.cliente_codice_fornitore)));
  const storicoPiva = new Set(storici.filter((s) => s.fornitore_piva).map((s) => chiavePiva(s.fornitore_piva, s.cliente_codice_fornitore)));
  const inStorico = (r: { fornitore: string | null; fornitore_piva: string | null; codice_cliente: string | null }) =>
    storicoNome.has(chiaveStorico(r.fornitore, r.codice_cliente))
    || (!!r.fornitore_piva && storicoPiva.has(chiavePiva(r.fornitore_piva, r.codice_cliente)));
  const daCercare = new Map<string, bigint[]>(); // q Integra → documenti con quella chiave
  for (const r of conFornitore) {
    const f = r.mandante_id!;
    const perCodice = r.codice_cliente
      ? interscambi.some((a) => a.mandante_id === f && (a.codice_cliente_fornitore ?? '').toLowerCase() === r.codice_cliente!.toLowerCase())
      : false;
    if (perCodice || riconosciClienteDai(clienti, r.piva_cliente, r.cliente)) continue; // cliente riconosciuto
    if (inStorico(r)) { cliente.add(r.id); continue; }
    const q = (r.codice_cliente || r.piva_cliente || r.cliente || '').trim();
    if (q) daCercare.set(q, [...(daCercare.get(q) ?? []), r.id]);
  }
  if (ponte && !ponteGiu) {
    for (const [q, ids] of daCercare) {
      const r = await cerca(db, ponte.pool, ponte.schema, 'cliente', q, TEMPO_AUTO_MS, true);
      if ('errore' in r) { ponteKo = true; break; }
      if (r.righe.length === 1) for (const id of ids) cliente.add(id);
    }
  }
  return { fornitore, cliente, integra: ponteKo ? 'non_disponibile' : null };
}

/** D-175: all'apertura del dettaglio, se la ri-risoluzione trova un fornitore certo che il documento
 *  non ha ancora salvato, lo salva (una transazione, evento «riconosciuto all'apertura»): così l'elenco
 *  vede lo stesso fornitore del dettaglio. Il cliente non si salva: l'intestazione e Correggi leggono
 *  lo stesso `proposta.abbinamento`/`cliente_riconosciuto` del server, senza riscrivere il campo a mano.
 *  Mai sovrascrivere una scelta (un `mandante_id` già presente resta). */
export async function salvaFornitoreRiconosciuto(db: PrismaService, did: bigint, ctx: Contesto) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
    const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
    if (!d || d.mandante_id != null) return;
    const letto = await lettoDaCampi(tx, did);
    if (!letto.fornitore) return;
    const f = await risolviMandante(tx, letto.fornitore, letto.piva_fornitore);
    if (!f) return;
    await tx.documenti_in_arrivo.update({ where: { id: did }, data: { mandante_id: f.mandante_id } });
    await logEvent(tx, {
      tipo: 'documento', azione: 'update', entita: 'documento', entita_id: did, esito: 'successo',
      dettaglio: { etichetta: d.file_nome, documento_id: String(did), pratica_id: null, prima: { mandante_id: null }, dopo: { mandante_id: String(f.mandante_id) }, riconosciuto: 'apertura' },
    }, ctx);
  });
}

/** Dettaglio per la pagina (§7.9): testata e righe dai valori finali, campi grezzi per i bordi
 *  di affidabilità, proposta ricalcolata. Una sola lettura dei campi per proposta e testata.
 *  `filtro` è lo stato delle pratiche suggerite (D-178 §19): aperte di default. */
async function dettaglioDocumento(db: DbLetto, id: bigint, ponte: Ponte | null = null, filtro: FiltroPratiche = 'aperte') {
  const d = await db.documenti_in_arrivo.findUnique({
    where: { id }, include: { mandante: { include: { cliente: { include: { soggetto: true } } } }, campi: { orderBy: { id: 'asc' } } },
  });
  if (!d) throw new NotFoundException('Documento non trovato');
  let letto = await lettoDaCampi(db, id);
  // D-164: il fornitore si ri-risolve a ogni apertura (vocabolario + somiglianza): i documenti letti
  // prima del riconoscimento furbo, o con un nome storpiato, si riconoscono senza rileggere il file.
  let fornitoreRisoltoNome: string | null = null;
  if (letto.mandante_id == null && letto.fornitore) {
    const f = await risolviMandante(db, letto.fornitore, letto.piva_fornitore);
    if (f) {
      letto = { ...letto, mandante_id: f.mandante_id };
      fornitoreRisoltoNome = (await db.mandanti.findUnique({ where: { id: f.mandante_id }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } }))?.cliente.soggetto?.ragione_sociale ?? null;
    }
  }
  // il nome letto del fornitore è un campo grezzo (§6.5): serve solo a cercare su Integra (D-111)
  const campoFornitore = d.campi.find((c) => c.campo === 'fornitore');
  const fornitoreNome = (campoFornitore?.valore_finale ?? campoFornitore?.valore_letto ?? null);
  const p = await propostaDocumento(db, letto, await contestoDocumento(db, ponte, letto, fornitoreNome), filtro);
  // D-207: il documento cita un ordine di una pratica annullata → non si abbina da solo, anomalia in coda
  const annullata = await annullataPerOrdine(db, letto);
  if (annullata) {
    await apriAnomalia(db, {
      servizio: 'provvigioni', codice: 'provvigioni.pratica_annullata', chiave: String(id),
      messaggio: `Il documento cita l'ordine ${letto.numero_ordine_fornitore} della pratica ${annullata.numero_ordine}, che è annullata: non si abbina da solo.`,
      dettaglio: { documento_id: String(id), pratica: annullata.numero_ordine },
    });
  } else {
    await chiudiAnomalia(db, 'provvigioni', 'provvigioni.pratica_annullata', String(id));
  }
  // il cliente dell'abbinamento è un BigInt: nella risposta va come stringa (come gli altri id)
  const proposta = {
    ...p,
    abbinamento: p.abbinamento ? { ...p.abbinamento, cliente_id: String(p.abbinamento.cliente_id) } : null,
    cliente_riconosciuto: p.cliente_riconosciuto ? { ...p.cliente_riconosciuto, cliente_id: String(p.cliente_riconosciuto.cliente_id) } : null,
    agenzia_mancante: p.agenzia_mancante ? { ...p.agenzia_mancante, cliente_id: String(p.agenzia_mancante.cliente_id), mandante_id: String(p.agenzia_mancante.mandante_id) } : null,
    pratica_ordine: p.pratica_ordine ? { ...p.pratica_ordine, pratica: { ...p.pratica_ordine.pratica, cliente_id: String(p.pratica_ordine.pratica.cliente_id), mandante_id: String(p.pratica_ordine.pratica.mandante_id) } } : null,
  };
  // D-169/E: i controlli si ricalcolano qui (come la proposta), non dai valori salvati: così le
  // correzioni successive (codice cliente, numero d'ordine) valgono anche sui documenti già letti.
  const controlli = await controlliFissi(db, letto, p);
  // solo il bollettino ha un omonimo da cercare (D-71): «esiste» dice se è già registrato
  const bollettino = letto.tipo === 'bollettino'
    ? {
      esiste: letto.mandante_id != null && letto.mese != null && letto.anno != null
        && !!(await db.bollettini_testata.findFirst({
          where: { mandante_id: letto.mandante_id, mese: letto.mese, anno: letto.anno }, select: { id: true },
        })),
    }
    : null;
  // D-113/R1-12: un fornitore riconosciuto senza scaglioni validi alla data del documento → la card lo dice
  // (la pagina fornitore guarda quelli validi oggi; qui vale la data del documento, che apre la pratica)
  const scaglioni_mancanti = letto.mandante_id != null
    ? !(await db.provvigioni_scaglioni.findFirst({
      where: { mandante_id: letto.mandante_id, valido_dal: { lte: new Date(letto.data ?? giornoRoma(new Date())) } }, select: { id: true },
    }))
    : false;
  // D-165: P.IVA letta valida e soggetto riconosciuto senza P.IVA → suggerimento «Salva la P.IVA»
  const piva_da_salvare = await suggerimentoPiva(db, letto, p.abbinamento?.cliente_id ?? null, p.cliente_riconosciuto?.cliente_id ?? null);
  // D-175: spunta verde/avviso giallo dell'intestazione (il cliente associato è lo stesso del link «Cliente»)
  const codice_cliente_esito = await esitoCodiceCliente(db, letto, p.abbinamento?.cliente_id ?? p.cliente_riconosciuto?.cliente_id ?? null);
  // D-170: la quota pagata può mancare fra i campi (documenti letti prima che lo schema la chiedesse):
  // si riprende dalla risposta grezza del lettore, riga per riga (V12)
  const grezze = (d.lettura_grezza as unknown as { extract_result?: { righe?: { quota_pagata?: unknown }[] } } | null)?.extract_result?.righe;
  const quotaGrezza = (i: number) => {
    const v = Array.isArray(grezze) ? grezze[i]?.quota_pagata : null;
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : NaN;
    return Number.isFinite(n) ? n : null;
  };
  // D-248 §19: chi ha toccato per ultimo il documento (correzione più recente, o chi ha caricato/controllato),
  // per l'avviso «Aggiornato da <nome>» quando un altro utente lo cambia mentre lo guardi.
  let aggiornatoDaId: bigint | null = null;
  let aggiornatoIl: Date | null = null;
  for (const c of d.campi) {
    if (c.corretto_da != null && c.corretto_il != null && (!aggiornatoIl || c.corretto_il > aggiornatoIl)) { aggiornatoIl = c.corretto_il; aggiornatoDaId = c.corretto_da; }
  }
  if (aggiornatoDaId == null) aggiornatoDaId = d.utente_id ?? null;
  const aggiornatore = aggiornatoDaId != null ? await db.utenti.findUnique({ where: { id: aggiornatoDaId }, select: { nome: true } }) : null;
  return {
    id: String(d.id), file_nome: d.file_nome, file_tipo: fileTipo(d.file_percorso), stato: d.stato,
    file_originale: d.file_originale != null, // D-250 §19: il PDF è la conversione di un Excel, l'originale si scarica
    // D-248 §19: nome e momento dell'ultimo che ha corretto o controllato (per l'avviso di conflitto)
    aggiornato_da: aggiornatore ? { id: String(aggiornatoDaId), nome: aggiornatore.nome } : null,
    aggiornato_il: aggiornatoIl?.toISOString() ?? null,
    tipo: d.tipo, livello: d.livello, ricevuto_il: d.ricevuto_il.toISOString(),
    letto_il: d.letto_il?.toISOString() ?? null, errore: d.errore, scaglioni_mancanti,
    note: d.note, // D-247 §19: nota libera del documento
    lettura_grezza: d.lettura_grezza != null,
    fornitore: letto.mandante_id != null ? { id: String(letto.mandante_id), nome: d.mandante?.cliente?.soggetto?.ragione_sociale ?? fornitoreRisoltoNome ?? null } : null,
    campi: d.campi.map((c) => ({
      campo: c.campo, valore_letto: c.valore_letto, valore_finale: c.valore_finale,
      affidabilita: c.affidabilita == null ? null : Number(c.affidabilita),
      posizione: c.posizione, precisione: c.precisione, verificato: c.verificato,
    })),
    testata: {
      tipo: letto.tipo, numero: letto.numero, data: letto.data,
      numero_ordine_fornitore: letto.numero_ordine_fornitore,
      mandante_id: letto.mandante_id != null ? String(letto.mandante_id) : null,
      codice_cliente: letto.codice_cliente, cliente: letto.cliente, cliente_id: letto.cliente_id,
      piva_cliente: letto.piva_cliente,
      piva_fornitore: letto.piva_fornitore,
      indirizzo_spedizione: letto.indirizzo_spedizione,
      indirizzo_fatturazione: letto.indirizzo_fatturazione,
      fornitore: letto.fornitore, importo: letto.importo,
      mese: letto.mese, anno: letto.anno, riferimento_fattura: letto.riferimento_fattura,
      percentuale_provvigione: letto.percentuale_provvigione ?? null, totale_imponibile: letto.totale_imponibile ?? null, totale_provvigione: letto.totale_provvigione ?? null,
      rettifiche: letto.rettifiche ?? [],
    },
    righe: letto.righe.map((r, i) => ({ i, ...r, quota_pagata: r.quota_pagata ?? quotaGrezza(i) })),
    // D-126 §19: i totali del piede della tabella delle righe dal server, non sommati nel browser (V12)
    totali: {
      importo: Number(r2(letto.righe.reduce((s, r) => s + (r.importo ?? 0), 0))),
      provvigione: Number(r2(letto.righe.reduce((s, r) => s + (r.provvigione ?? 0), 0))),
    },
    // D-151 §19: le soglie in vigore viaggiano col documento (V12): il browser non ha soglie fisse
    soglie: await soglieLettura(db),
    controlli, proposta, bollettino, piva_da_salvare, codice_cliente_esito,
    integra: p.integra_non_raggiungibile ? 'non_disponibile' : null,
  };
}

/* ---------- Scelta del fornitore o del cliente (D-152) ---------- */

/** D-152: collega un cliente del CRM al documento scrivendo ragione sociale e P.IVA fra i campi letti
 *  (valore finale, verificato), così il riconoscimento successivo è univoco. Il documento non ha un
 *  campo cliente: è il riconoscimento per P.IVA/ragione sociale a "ricordare" chi è (V12). */
async function collegaClienteDocumento(tx: Tx, did: bigint, ragione: string, piva: string | null, ctx: Contesto, fileNome: string) {
  const ora = new Date();
  const scrivi = async (campo: string, valore: string | null) => {
    const gia = await tx.documenti_campi.findFirst({ where: { documento_id: did, campo } });
    if (valore == null) {
      if (gia) await tx.documenti_campi.delete({ where: { id: gia.id } });
      return;
    }
    if (gia) {
      await tx.documenti_campi.update({ where: { id: gia.id }, data: { valore_finale: valore, verificato: true, corretto_da: ctx.utente_id ?? null, corretto_il: ora } });
    } else {
      await tx.documenti_campi.create({ data: { documento_id: did, campo, valore_letto: null, valore_finale: valore, affidabilita: null, posizione: Prisma.DbNull, precisione: 'assente', verificato: true, corretto_da: ctx.utente_id ?? null, corretto_il: ora } });
    }
  };
  await scrivi('cliente', ragione);
  await scrivi('piva_cliente', piva);
  await logEvent(tx, {
    tipo: 'documento', azione: 'update', entita: 'documento', entita_id: did, esito: 'successo',
    dettaglio: { etichetta: fileNome, documento_id: String(did), pratica_id: null, prima: { cliente: null }, dopo: { cliente: ragione } },
  }, ctx);
}

/* ---------- Vocabolario imparato (D-164) e P.IVA dal documento (D-165) ---------- */

/** P.IVA canonica come la salva il CRM: maiuscola, senza spazi e punti; il prefisso IT cade (D-124). */
const pivaCanonica = (s: string | null): string => {
  if (!s) return '';
  const t = s.replace(/[\s.]/g, '').toUpperCase();
  return /^IT\d{11}$/.test(t) ? t.slice(2) : t;
};
/** P.IVA letta valida (controllo formale, D-165): 11 cifre (IT) oppure prefisso estero + codice. */
const pivaValidaDoc = (s: string | null): boolean => {
  const p = pivaCanonica(s);
  return /^\d{11}$/.test(p) || /^[A-Z]{2}[A-Z0-9]{2,}$/.test(p);
};

/** D-164: impara il nome letto → ruolo scelto, dopo una scelta a mano (Correggi, Apri la pratica, scegli).
 *  Il nome è quello del campo letto (finale se corretto, altrimenti letto). */
async function imparaAlias(tx: Tx, did: bigint, tipo: 'mandante' | 'cliente', ruoloId: bigint | null, creato_da: bigint | null | undefined) {
  if (ruoloId == null) return;
  // D-243 §19: il campo letto del mandante è ancora `fornitore` (nome del soggetto del documento)
  const campo = tipo === 'mandante' ? 'fornitore' : tipo;
  const c = await tx.documenti_campi.findFirst({ where: { documento_id: did, campo } });
  const nome = c?.valore_finale ?? c?.valore_letto ?? null;
  if (nome) await ricordaAlias(tx, tipo, nome, ruoloId, creato_da);
}

/** D-165: fornitore o cliente riconosciuti senza P.IVA nel CRM, e il documento ha una P.IVA valida
 *  → suggerimento «Salva la P.IVA». Mai sovrascrivere una P.IVA già presente. */
async function suggerimentoPiva(db: DbLetto, letto: Letto, abbinamentoCliente: bigint | null, riconosciutoCliente: bigint | null) {
  const out: { ruolo: 'cliente' | 'mandante'; soggetto_id: string; ragione_sociale: string; piva: string }[] = [];
  if (letto.mandante_id != null && pivaValidaDoc(letto.piva_fornitore ?? null)) {
    const f = await db.mandanti.findUnique({ where: { id: letto.mandante_id }, include: { cliente: { include: { soggetto: true } } } });
    if (f?.cliente?.soggetto && !f.cliente.soggetto.piva_numero) out.push({ ruolo: 'mandante', soggetto_id: String(f.id), ragione_sociale: f.cliente.soggetto.ragione_sociale, piva: pivaCanonica(letto.piva_fornitore ?? null) });
  }
  const clienteId = abbinamentoCliente ?? riconosciutoCliente;
  if (clienteId != null && pivaValidaDoc(letto.piva_cliente)) {
    const c = await db.clienti.findUnique({ where: { id: clienteId }, include: { soggetto: true } });
    if (c?.soggetto && !c.soggetto.piva_numero) out.push({ ruolo: 'cliente', soggetto_id: String(c.id), ragione_sociale: c.soggetto.ragione_sociale, piva: pivaCanonica(letto.piva_cliente) });
  }
  return out;
}

/* ---------- Valori della correzione (V12: il server valida e scrive) ---------- */
const testoO = (v: unknown): string | null => {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t : null;
};
const dataBuona = (t: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(t + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t;
};
/** Testo normalizzato di un campo, con il 400 che dice il campo (mai il valore). */
const valoreCampo = (v: unknown, campo: string, tipo: 'testo' | 'data' | 'numero' | 'intero'): string | null => {
  const t = testoO(v);
  if (t == null) return null;
  if (tipo === 'testo') return t;
  if (tipo === 'data') {
    if (!dataBuona(t)) throw new BadRequestException(`Data non valida per ${campo}`);
    return t;
  }
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n) || (tipo === 'intero' && !Number.isInteger(n))) throw new BadRequestException(`Valore non valido per ${campo}`);
  if (campo === 'mese' && (n < 1 || n > 12)) throw new BadRequestException('Mese non valido: da 1 a 12');
  if (campo === 'anno' && (n < 1900 || n > 2200)) throw new BadRequestException('Anno non valido');
  return String(n);
};
const diverso = (tipo: string, letto: string | null, nuovo: string) => {
  if (letto == null) return true;
  // il letto può avere la virgola decimale: si confrontano i numeri, non il testo
  return tipo === 'numero' || tipo === 'intero'
    ? Number(letto.replace(',', '.')) !== Number(nuovo)
    : letto !== nuovo;
};

/** I campi della testata: nome nell'API → nome in documenti_campi (l'importo è `importo_totale`). */
const TESTATA_CAMPI: Record<string, { campo: string; tipo: 'testo' | 'data' | 'numero' | 'intero' }> = {
  numero: { campo: 'numero', tipo: 'testo' },
  numero_ordine_fornitore: { campo: 'numero_ordine_fornitore', tipo: 'testo' },
  data: { campo: 'data', tipo: 'data' },
  codice_cliente: { campo: 'codice_cliente', tipo: 'testo' },
  cliente: { campo: 'cliente', tipo: 'testo' },
  cliente_id: { campo: 'cliente_id', tipo: 'testo' },
  piva_cliente: { campo: 'piva_cliente', tipo: 'testo' },
  piva_fornitore: { campo: 'piva_fornitore', tipo: 'testo' },
  indirizzo_spedizione: { campo: 'indirizzo_spedizione', tipo: 'testo' },
  indirizzo_fatturazione: { campo: 'indirizzo_fatturazione', tipo: 'testo' },
  fornitore: { campo: 'fornitore', tipo: 'testo' },
  importo: { campo: 'importo_totale', tipo: 'numero' },
  mese: { campo: 'mese', tipo: 'intero' },
  anno: { campo: 'anno', tipo: 'intero' },
  riferimento_fattura: { campo: 'riferimento_fattura', tipo: 'testo' },
  // D-264 §19: provvigione del bollettino in testata
  percentuale_provvigione: { campo: 'percentuale_provvigione', tipo: 'numero' },
  totale_imponibile: { campo: 'totale_imponibile', tipo: 'numero' },
  totale_provvigione: { campo: 'totale_provvigione', tipo: 'numero' },
};
const RIGA_CAMPI: Record<string, 'testo' | 'data' | 'numero'> = {
  codice: 'testo', descrizione: 'testo', quantita: 'numero', prezzo: 'numero', importo: 'numero',
  sconto: 'numero', numero_fattura: 'testo', data_fattura: 'data', provvigione: 'numero', quota_pagata: 'numero',
  spesa: 'testo', // D-183: riga di spesa (trasporto, imballo, «Fracht»): true/false, non è merce
};

/** D-170: tutti i testi della risposta grezza del lettore, in un elenco (valori di stringhe, ovunque nel JSON). */
export function testiDaGrezza(grezza: unknown): string[] {
  const out: string[] = [];
  const cammina = (v: unknown) => {
    if (typeof v === 'string') { out.push(v); return; }
    if (Array.isArray(v)) { v.forEach(cammina); return; }
    if (v && typeof v === 'object') { for (const x of Object.values(v as Record<string, unknown>)) cammina(x); }
  };
  cammina(grezza);
  return out;
}

/** D-170: il numero d'ordine del fornitore da una dizione («Auftrag», «Order», «Bestellung»,
 *  «Ordine n.», «Ihre Bestellung», «Rif. ordine») seguita da un codice. Regola semplice, non un
 *  riconoscimento: estrae il codice più probabile; senza dizione → null. */
export function estraiNumeroOrdine(testo: string): string | null {
  const re = /(?:auftrag|order|bestellung|ordine|ihre\s*bestellung|rif\.?\s*ordine)\s*(?:n\.?|nr\.?)?\s*[:#]?\s*([A-Za-z]{0,4}[-/ ]?\d{2,12})/i;
  const m = re.exec(testo);
  return m ? m[1].replace(/\s+/g, '').toUpperCase() : null;
}

/** Riprova la lettura di un documento (A4-01, §7.9, D-170): da `errore` o `da_controllare` torna
 *  `in_coda` (tentativi azzerati), chiude `lettura.fallita` e scrive l'evento come la rotta. È la
 *  stessa funzione della rotta `POST /documenti/:id/rileggi`; la usa anche il comando di servizio
 *  `rileggi:mirata` (nessuna logica nuova). */
export async function rileggiDocumento(db: PrismaClient | Tx, id: bigint, ctx: Contesto = {}): Promise<{ id: bigint }> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${id} FOR UPDATE`;
    const d = await tx.documenti_in_arrivo.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Documento non trovato');
    if (d.stato !== 'errore' && d.stato !== 'da_controllare') throw new ConflictException('Solo un documento in errore o da controllare si può rileggere');
    await tx.documenti_in_arrivo.update({ where: { id }, data: { stato: 'in_coda', tentativi: 0, errore: null } });
    const ev = await logEvent(tx, {
      tipo: 'documento', azione: 'update', entita: 'documento', entita_id: id, esito: 'successo',
      dettaglio: {
        etichetta: d.file_nome, documento_id: String(id), pratica_id: null,
        prima: { stato: 'errore' }, dopo: { stato: 'in_coda' },
      },
    }, ctx);
    await chiudiAnomalia(tx, 'lettura', 'lettura.fallita', String(id));
    return { id: ev.id };
  });
}

@Controller('documenti')
export class DocumentiController {
  constructor(private readonly db: PrismaService, private readonly integra: IntegraService) {}

  /** Elenco dei documenti in ingresso (F6-A4a, §7.9, §8.1): segmenti di stato con i conteggi degli
   *  altri filtri (D-23), ricerca e pagine sul server. Testata e righe stanno in `documenti_campi`
   *  (valori finali quando ci sono); niente proposta qui, è costosa: la pagina mostra tipo, numero,
   *  fornitore, importo e livello. */
  @Get()
  @Richiede('provvigioni.consulta')
  async elenco(@Req() req: Request, @Query() q: ElencoDocumenti) {
    const stato = q.stato ?? 'da_controllare';
    // D-248 §19: «Solo i miei» filtra sul caricatore, preso dalla sessione (mai dal browser, V12)
    const caricatoDa = q.solo_miei === true ? req.utente!.id : null;
    // §7.9: «aperte» = in coda + in lettura + da controllare + errore (D-208), i documenti da decidere
    const stati = stato === 'aperte' ? STATI_APERTE : [stato];
    const perPagina = q.per_pagina ?? await righePagina(this.db);
    const pagina = q.pagina ?? 1;
    const testo = (q.q ?? '').trim();
    const simile = '%' + testo.replace(/[\\%_]/g, '\\$&') + '%'; // % e _ sono lettere, non jolly
    const tipo = q.tipo ?? '';
    const livello = q.livello ?? '';
    const fornitoreId = q.mandante_id != null ? BigInt(q.mandante_id) : null;
    const clienteId = q.cliente_id != null ? String(q.cliente_id) : null;
    // una sola sottoquery dei campi per pagina (niente N+1): finale se c'è, altrimenti letto
    const campi = Prisma.sql`campi AS (
      SELECT documento_id,
        MAX(CASE WHEN campo = 'numero' THEN COALESCE(valore_finale, valore_letto) END) AS numero,
        MAX(CASE WHEN campo = 'numero_ordine_fornitore' THEN COALESCE(valore_finale, valore_letto) END) AS numero_ordine_fornitore,
        MAX(CASE WHEN campo = 'data' THEN COALESCE(valore_finale, valore_letto) END) AS data,
        MAX(CASE WHEN campo = 'codice_cliente' THEN COALESCE(valore_finale, valore_letto) END) AS codice_cliente,
        MAX(CASE WHEN campo = 'cliente' THEN COALESCE(valore_finale, valore_letto) END) AS cliente,
        MAX(CASE WHEN campo = 'cliente_id' THEN COALESCE(valore_finale, valore_letto) END) AS cliente_id,
        MAX(CASE WHEN campo = 'importo_totale' THEN COALESCE(valore_finale, valore_letto) END) AS importo,
        MAX(CASE WHEN campo = 'piva_cliente' THEN COALESCE(valore_finale, valore_letto) END) AS piva_cliente,
        MAX(CASE WHEN campo = 'fornitore' THEN COALESCE(valore_finale, valore_letto) END) AS fornitore_letto
      FROM documenti_campi GROUP BY documento_id
    )`;
    const altro = Prisma.sql`
      (${testo} = '' OR COALESCE(c.numero, '') ILIKE ${simile} OR d.file_nome ILIKE ${simile}
        OR COALESCE(s.ragione_sociale, '') ILIKE ${simile} OR COALESCE(c.cliente, '') ILIKE ${simile})
      AND (${tipo} = '' OR d.tipo = ${tipo})
      AND (${livello} = '' OR d.livello = ${livello})
      ${fornitoreId != null ? Prisma.sql`AND d.mandante_id = ${fornitoreId}` : Prisma.empty}
      ${clienteId != null ? Prisma.sql`AND c.cliente_id = ${clienteId}` : Prisma.empty}
      ${caricatoDa != null ? Prisma.sql`AND d.caricato_da_id = ${caricatoDa}` : Prisma.empty}`;
    const righe = await this.db.$queryRaw<{
      id: bigint; file_nome: string; file_percorso: string; tipo: string | null; mandante_id: bigint | null;
      fornitore: string | null; fornitore_piva: string | null; numero: string | null; numero_ordine_fornitore: string | null; data: string | null; codice_cliente: string | null;
      cliente: string | null; cliente_id: string | null; piva_cliente: string | null; fornitore_letto: string | null; importo: string | null; livello: string | null; stato: string; ricevuto_il: Date;
      letto_il: Date | null; controlli: Prisma.JsonValue | null;
      origine: string; caricato_da_id: bigint | null; caricato_da_nome: string | null;
    }[]>`
      WITH ${campi}
      SELECT d.id, d.file_nome, d.file_percorso, d.tipo, d.mandante_id, s.ragione_sociale AS fornitore, s.piva_numero AS fornitore_piva,
             c.numero, c.numero_ordine_fornitore, c.data, c.codice_cliente, c.cliente, c.cliente_id, c.piva_cliente, c.fornitore_letto, c.importo, d.livello, d.stato, d.ricevuto_il, d.letto_il, d.controlli,
             d.origine, d.caricato_da_id, cu.nome AS caricato_da_nome
      FROM documenti_in_arrivo d
      LEFT JOIN campi c ON c.documento_id = d.id
      LEFT JOIN mandanti m ON m.id = d.mandante_id
      LEFT JOIN clienti mc ON mc.id = m.cliente_id
      LEFT JOIN soggetti s ON s.id = mc.soggetto_id
      LEFT JOIN utenti cu ON cu.id = d.caricato_da_id
      WHERE d.stato IN (${Prisma.join(stati.map((s) => Prisma.sql`${s}`))}) AND ${altro}
      -- D-169 §19: i documenti da lavorare (in coda, in lettura, da controllare, errore) sono una coda
      -- di lavoro, dal più vecchio caricato al più recente; l'elenco non mostra documenti chiusi (abbinati
      -- o scartati), quindi vale un solo ordine crescente per tutti.
      ORDER BY d.ricevuto_il ASC, d.id ASC
      LIMIT ${perPagina} OFFSET ${(pagina - 1) * perPagina}`;
    const conti = await this.db.$queryRaw<{ stato: string; n: bigint }[]>`
      WITH ${campi}
      SELECT d.stato, count(*) AS n
      FROM documenti_in_arrivo d
      LEFT JOIN campi c ON c.documento_id = d.id
      LEFT JOIN mandanti m ON m.id = d.mandante_id
      LEFT JOIN clienti mc ON mc.id = m.cliente_id
      LEFT JOIN soggetti s ON s.id = mc.soggetto_id
      WHERE ${altro}
      GROUP BY d.stato`;
    const conteggi: Record<(typeof STATI_ELENCO)[number], number> = { da_controllare: 0, in_coda: 0, in_lettura: 0, errore: 0 };
    for (const c of conti) if (c.stato in conteggi) conteggi[c.stato as keyof typeof conteggi] = Number(c.n);
    // R1-11: i clienti (col soggetto) si leggono una volta per pagina, non due (D-106, D-111)
    const clienti = righe.some((r) => r.mandante_id != null)
      ? await this.db.clienti.findMany({ include: { soggetto: true } })
      : [];
    // D-106: manca_agenzia con la stessa risoluzione della proposta, una query per pagina (V12)
    const manca = await mancaAgenziaRighe(this.db, righe, clienti);
    // D-112: la coppia senza subagente nello storico → «Non rappresentato» invece di «Manca l'agenzia»
    const nonRappresentata = await mancaRappresentanzaRighe(this.db, righe, manca);
    // D-111: candidati di Integra per fornitore o cliente non riconosciuti, una ricerca per chiave per pagina
    const importa = await esitiImportazione(this.db, await this.integra.ponte(), righe, clienti);
    // §7.9: il connettore di lettura non scelto (o non utilizzabile) → i file restano in coda (V12)
    const lettura = await letturaConfig(this.db);
    const lettura_configurata = !!lettura && lettura.connettore === 'llamacloud_eu';
    const totale = stato === 'aperte'
      ? conteggi.in_coda + conteggi.in_lettura + conteggi.da_controllare + conteggi.errore // D-208: anche i non letti
      : conteggi[stato];
    return {
      documenti: righe.map((r) => ({
        id: String(r.id), file_nome: r.file_nome, file_tipo: fileTipo(r.file_percorso), tipo: r.tipo,
        numero: r.numero, numero_ordine_fornitore: r.numero_ordine_fornitore, data: r.data, mandante_id: r.mandante_id != null ? String(r.mandante_id) : null,
        fornitore: r.fornitore, codice_cliente: r.codice_cliente, cliente: r.cliente,
        cliente_id: r.cliente_id,
        importo: r.importo == null ? null : importoLetto(r.importo), livello: r.livello, stato: r.stato,
        ricevuto_il: r.ricevuto_il.toISOString(), letto_il: r.letto_il?.toISOString() ?? null,
        // D-248 §19: chi ha caricato; «Email» lo mostra il frontend quando origine è email (caricato_da_id NULL)
        origine: r.origine, caricato_da: r.caricato_da_id != null ? { id: String(r.caricato_da_id), nome: r.caricato_da_nome ?? '' } : null,
        controlli_n: controlliFalliti(r.controlli),
        confronto_n: confrontiFalliti(r.controlli),
        manca_agenzia: manca.has(r.id) && !nonRappresentata.has(r.id),
        manca_rappresentanza: nonRappresentata.has(r.id),
        mandante_da_integra: importa.fornitore.has(r.id),
        cliente_da_integra: importa.cliente.has(r.id),
      })),
      conteggi, totale, pagina, per_pagina: perPagina, lettura_configurata,
      integra: importa.integra,
    };
  }

  /** Documenti di un fornitore per l'abbinamento a mano (F3-A2b, §7.7, §8.1): fatture e note di
   *  credito di ogni periodo, cercate per numero o per cliente. Prima quelli del mese del
   *  bollettino, poi gli altri dal più recente; `su_riga` dice se sono già su una riga di un bollettino. */
  @Get('cerca')
  @Richiede('provvigioni.consulta')
  async cerca(@Query() q: CercaDocumenti) {
    const testo = (q.q ?? '').trim();
    const simile = '%' + testo.replace(/[\\%_]/g, '\\$&') + '%'; // % e _ sono lettere, non jolly (come pratiche.ts)
    const mese = q.mese ?? '';
    const righe = await this.db.$queryRaw<{
      id: bigint; numero: string; data: string; tipo: string; cliente: string;
      pratica_id: bigint; pratica: string; importo: Prisma.Decimal;
      bollettino_id: bigint | null; mese: number | null; anno: number | null;
    }[]>`
      WITH bollettino_riga AS (
        SELECT DISTINCT ON (d.id) d.id AS documento_id, bt.id AS testata_id, bt.mese, bt.anno
        FROM ordini_fornitore_documenti d
        JOIN ordini_fornitore_testata t ON t.id = d.testata_id
        -- anche una riga non ancora abbinata con lo stesso numero (il server la tratta come già usata)
        JOIN bollettini_righe br ON br.documento_id = d.id
          OR (br.documento_id IS NULL AND br.fattura_numero = d.numero
            AND ((d.tipo = 'fattura' AND br.tipo_riga = 'provvigione') OR (d.tipo <> 'fattura' AND br.tipo_riga <> 'provvigione')))
        JOIN bollettini_testata bt ON bt.id = br.testata_id AND bt.mandante_id = t.mandante_id
        ORDER BY d.id, bt.anno DESC, bt.mese DESC
      )
      SELECT d.id, d.numero, to_char(d.data, 'YYYY-MM-DD') AS data, d.tipo,
             coalesce(s.ragione_sociale, '') AS cliente, t.id AS pratica_id, t.numero_ordine AS pratica, d.importo,
             rb.testata_id AS bollettino_id, rb.mese, rb.anno
      FROM ordini_fornitore_documenti d
      JOIN ordini_fornitore_testata t ON t.id = d.testata_id
      JOIN clienti c ON c.id = t.cliente_id
      LEFT JOIN soggetti s ON s.id = c.soggetto_id
      LEFT JOIN bollettino_riga rb ON rb.documento_id = d.id
      WHERE t.mandante_id = ${BigInt(q.mandante_id)} AND d.tipo IN ('fattura', 'nota_credito')
        AND (${testo} = '' OR d.numero ILIKE ${simile} OR coalesce(s.ragione_sociale, '') ILIKE ${simile})
      ORDER BY CASE WHEN ${mese} <> '' AND to_char(d.data, 'YYYY-MM') = ${mese} THEN 0 ELSE 1 END,
               d.data DESC, d.numero
      LIMIT ${q.limite ?? 20}`;
    return righe.map((r) => ({
      id: String(r.id), numero: r.numero, data: r.data, tipo: r.tipo, cliente: r.cliente,
      pratica_id: String(r.pratica_id), pratica: r.pratica, importo: Number(r.importo),
      su_riga: r.bollettino_id ? { bollettino_id: String(r.bollettino_id), mese: r.mese, anno: r.anno } : null,
    }));
  }

  /** Caricamento manuale (§8.1): multipart, campo `file`, un PDF, una foto o un Excel (D-60, D-250 §19:
   *  l'Excel si converte in PDF). Va in coda "da leggere". Tetto dedicato per utente
   *  (TENTATIVI_CARICAMENTI): persona e ip qui non valgono (§3.3, D-41). */
  @Post('carica')
  @Richiede('provvigioni.modifica')
  @UseGuards(TentativiGuard)
  @SkipThrottle({ persona: true, ip: true })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTE, files: 1 } }))
  async carica(@Req() req: Request, @UploadedFile() file?: { originalname: string; buffer: Buffer }) {
    if (!file) throw new BadRequestException('Manca il file');
    return riceviDocumento(this.db, { nome: file.originalname, dati: file.buffer, origine: 'caricamento' }, contesto(req));
  }

  /** Il file originale di un documento arrivato (F2-A3, §8.1): PDF o foto. Il percorso viene solo dal database
   *  (D-60), mai dal browser; la risposta è in linea e chiusa in una sandbox. */
  @Get(':id/file')
  @Richiede('provvigioni.consulta')
  async file(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const d = await this.db.documenti_in_arrivo.findUnique({ where: { id: BigInt(id) }, select: { file_percorso: true, file_nome: true, stato: true } });
    if (!d) throw new NotFoundException('Documento non trovato');
    // uno scartato si vede solo con il permesso provvigioni.scartati, non con la sola consulta (§7.16)
    if (d.stato === 'scartato' && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('provvigioni.scartati')) throw new ForbiddenException();
    const radice = resolve(process.env.DOCUMENTI_DIR ?? '');
    if (!process.env.DOCUMENTI_DIR) throw new Error('DOCUMENTI_DIR non definita in .env');
    const percorso = resolve(radice, d.file_percorso);
    if (!percorso.startsWith(radice + sep)) throw new NotFoundException('File non trovato');
    let dati: Buffer;
    try {
      dati = await readFile(percorso);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException('File non trovato');
      throw e;
    }
    // RFC 5987: niente virgolette né a capo nell'intestazione (il nome arriva dal browser)
    const nome = encodeURIComponent(d.file_nome).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    res.set({
      'Content-Type': FORMATI.find((f) => '.' + f.est === extname(d.file_percorso))?.mime ?? 'application/octet-stream',
      'Content-Disposition': `inline; filename*=UTF-8''${nome}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    });
    return new StreamableFile(dati);
  }

  /** L'Excel originale di un documento arrivato come Excel (D-250 §19): solo quando il PDF è la sua
   *  conversione. Stessi permessi del PDF; il percorso viene solo dal database, mai dal browser. */
  @Get(':id/originale')
  @Richiede('provvigioni.consulta')
  async originale(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const d = await this.db.documenti_in_arrivo.findUnique({ where: { id: BigInt(id) }, select: { file_originale: true, file_nome: true, stato: true } });
    if (!d || !d.file_originale) throw new NotFoundException('Excel originale non trovato');
    // uno scartato si vede solo con il permesso provvigioni.scartati, non con la sola consulta (§7.16)
    if (d.stato === 'scartato' && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('provvigioni.scartati')) throw new ForbiddenException();
    const radice = resolve(process.env.DOCUMENTI_DIR ?? '');
    if (!process.env.DOCUMENTI_DIR) throw new Error('DOCUMENTI_DIR non definita in .env');
    const percorso = resolve(radice, d.file_originale);
    if (!percorso.startsWith(radice + sep)) throw new NotFoundException('File non trovato');
    let dati: Buffer;
    try {
      dati = await readFile(percorso);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException('File non trovato');
      throw e;
    }
    // RFC 5987: niente virgolette né a capo nell'intestazione (il nome arriva dal browser)
    const nome = encodeURIComponent(d.file_nome).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    res.set({
      'Content-Type': /\.xls$/i.test(d.file_originale) ? 'application/vnd.ms-excel' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${nome}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(dati);
  }

  /** Dettaglio del documento (F6-A4a, §7.9, §8.1): dati letti con affidabilità e posizioni,
   *  testata e righe dai valori finali, proposta di abbinamento ricalcolata. */
  @Get(':id')
  @Richiede('provvigioni.consulta')
  async dettaglio(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Query() q: FiltroDettaglio) {
    const did = BigInt(id);
    const d = await this.db.documenti_in_arrivo.findUnique({ where: { id: did }, select: { stato: true, tipo: true } });
    if (!d) throw new NotFoundException('Documento non trovato');
    // uno scartato si apre solo con il permesso provvigioni.scartati, non con la sola consulta (§7.16)
    if (d.stato === 'scartato' && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('provvigioni.scartati')) throw new ForbiddenException();
    await salvaFornitoreRiconosciuto(this.db, did, contesto(req)); // D-175: elenco e dettaglio vedono lo stesso fornitore
    // 15/11/2026: senza `filtro` dal browser lo sceglie il server dal tipo (nota di credito e pagamento → fatturata)
    return dettaglioDocumento(this.db, did, await this.integra.ponte(), q.filtro ?? filtroDalTipo(d.tipo));
  }

  /** D-152: la persona sceglie il fornitore o il cliente fra i candidati proposti. Un candidato del
   *  CRM si collega; uno di Integra si importa e collega nella stessa transazione (D-133/D-111, con
   *  `dati.importa`). Una transazione con la riga bloccata (V13), evento nel registro, poi la proposta
   *  ricalcolata. */
  @Post(':id/scegli')
  @HttpCode(200)
  @Richiede('provvigioni.modifica')
  async scegli(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: ScegliSoggetto) {
    const ctx = contesto(req);
    const did = BigInt(id);
    const n = Number(b.id);
    if (!Number.isInteger(n) || n < 1) throw new BadRequestException('Candidato non valido');
    // D-152: una fonte Integra importa, e l'import chiede anche dati.importa (come POST /integra/importa)
    if (b.fonte === 'integra' && !permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('dati.importa')) {
      throw new ForbiddenException('Serve il permesso di importare da Integra');
    }
    if (b.fonte === 'integra') {
      const c = await this.integra.ponte();
      if (!c) throw new BadGatewayException('Sincronizzazione non configurata');
      await importa(this.db, c.pool, c.schema, 'cliente', n, ctx, did);
      return dettaglioDocumento(this.db, did, c);
    }
    // fonte CRM: si collega il soggetto già in anagrafica, nella stessa transazione (V13)
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
      const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
      if (!d) throw new NotFoundException('Documento non trovato');
      if (d.stato !== 'da_controllare' && d.stato !== 'errore') throw new ConflictException('Il documento non è più da controllare');
      if (b.ruolo === 'mandante') {
        const m = await tx.mandanti.findUnique({ where: { id: BigInt(n) }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } });
        if (!m) throw new BadRequestException('Mandante non valido');
        await tx.documenti_in_arrivo.update({ where: { id: did }, data: { mandante_id: BigInt(n) } });
        await imparaAlias(tx, did, 'mandante', BigInt(n), ctx.utente_id); // D-164
        await logEvent(tx, {
          tipo: 'documento', azione: 'update', entita: 'documento', entita_id: did, esito: 'successo',
          dettaglio: { etichetta: d.file_nome, documento_id: String(did), pratica_id: null, prima: { mandante_id: null }, dopo: { mandante_id: String(n), mandante: m.cliente.soggetto?.ragione_sociale ?? null } },
        }, ctx);
      } else {
        const cli = await tx.clienti.findUnique({ where: { id: BigInt(n) }, include: { soggetto: true } });
        if (!cli?.soggetto) throw new BadRequestException('Cliente non valido');
        await imparaAlias(tx, did, 'cliente', BigInt(n), ctx.utente_id); // D-164: prima che il campo venga riscritto
        await collegaClienteDocumento(tx, did, cli.soggetto.ragione_sociale, cli.soggetto.piva_numero, ctx, d.file_nome);
      }
      return dettaglioDocumento(tx, did);
    });
  }

  /** D-165: salva nel CRM la P.IVA letta dal documento (solo se il soggetto riconosciuto non ne ha
   *  una), una transazione (V13), registro. D-224 §19: la P.IVA non è unica, quindi non si rifiuta
   *  se un altro soggetto ha già lo stesso numero. Integra non si tocca (D-100): la nota del frontend
   *  ricorda di aggiornarla anche lì. */
  @Post(':id/piva')
  @HttpCode(200)
  @Richiede('dati.modifica')
  async salvaPiva(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: SalvaPiva) {
    const ctx = contesto(req);
    const did = BigInt(id);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
      const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
      if (!d) throw new NotFoundException('Documento non trovato');
      // V12: si ricalcola tutto dal database, mai fidarsi di ciò che propone il frontend
      const letto = await lettoDaCampi(tx, did);
      const p = await propostaDocumento(tx, letto);
      const suggerimenti = await suggerimentoPiva(tx, letto, p.abbinamento?.cliente_id ?? null, p.cliente_riconosciuto?.cliente_id ?? null);
      const s = suggerimenti.find((x) => x.ruolo === b.ruolo);
      if (!s) throw new ConflictException('P.IVA già presente, soggetto non riconosciuto o documento senza P.IVA valida: niente da salvare');
      const ora = new Date();
      if (b.ruolo === 'cliente') {
        const c = await tx.clienti.findUnique({ where: { id: BigInt(s.soggetto_id) }, include: { soggetto: true } });
        if (!c?.soggetto) throw new NotFoundException('Cliente non trovato');
        if (c.soggetto.piva_numero) throw new ConflictException('Il cliente ha già una P.IVA');
        const d = pivaDivisa(s.piva, c.soggetto.paese);
        await tx.soggetti.update({ where: { id: c.soggetto.id }, data: { piva_paese: d.piva_paese, piva_numero: d.piva_numero } });
        await logEvent(tx, { tipo: 'crud', azione: 'update', entita: 'cliente', entita_id: c.id, esito: 'successo', dettaglio: { etichetta: c.soggetto.ragione_sociale, prima: { piva: null }, dopo: { piva: s.piva }, documento_id: String(did) } }, ctx);
      } else {
        const m = await tx.mandanti.findUnique({ where: { id: BigInt(s.soggetto_id) }, include: { cliente: { include: { soggetto: true } } } });
        const soggetto = m?.cliente.soggetto;
        if (!soggetto) throw new NotFoundException('Mandante non trovato');
        if (soggetto.piva_numero) throw new ConflictException('Il mandante ha già una P.IVA');
        const d = pivaDivisa(s.piva, soggetto.paese);
        await tx.soggetti.update({ where: { id: soggetto.id }, data: { piva_paese: d.piva_paese, piva_numero: d.piva_numero } });
        await logEvent(tx, { tipo: 'crud', azione: 'update', entita: 'mandante', entita_id: m!.id, esito: 'successo', dettaglio: { etichetta: soggetto.ragione_sociale, prima: { piva: null }, dopo: { piva: s.piva }, documento_id: String(did) } }, ctx);
      }
      return dettaglioDocumento(tx, did);
    });
  }

  /** Correzione dei dati letti (F6-A4a, §6.5 punto 7, D-72). Una transazione con la riga bloccata
   *  (V13): testata e righe riscritte nei campi, tutto verificato, livello e controlli ricalcolati
   *  dai valori finali. `i` = riga originale (metadati conservati), `null` = riga nuova. */
  @Put(':id')
  @Richiede('provvigioni.modifica')
  async correggi(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: CorrezioneLettura) {
    const ctx = contesto(req);
    const did = BigInt(id);
    // A4-13: il corpo è un'interfaccia, il ValidationPipe non lo controlla: qui si valida a mano.
    // Senza questo, `testata` stringa o una riga `null` darebbero TypeError → 500.
    const ogg = (v: unknown) => v != null && typeof v === 'object' && !Array.isArray(v);
    if (!ogg(b.testata)) throw new BadRequestException('Corpo non valido: `testata` deve essere un oggetto');
    if (b.righe !== undefined && (!Array.isArray(b.righe) || b.righe.some((r) => !ogg(r)) || b.righe.length > 1000)) {
      throw new BadRequestException('Corpo non valido: `righe` deve essere un elenco di oggetti, al massimo 1000');
    }
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
      const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
      if (!d) throw new NotFoundException('Documento non trovato');
      if (d.stato !== 'da_controllare' && d.stato !== 'errore') throw new ConflictException('Il documento non è più da controllare');

      const testata = b.testata ?? {};
      // D-133: le righe si riscrivono solo se il corpo le porta (l'import del fornitore corregge la sola testata)
      const portaRighe = Array.isArray(b.righe);
      const righeInput = portaRighe ? b.righe : [];
      // campi confermati con il ✓: si segnano verificati anche se il valore resta quello letto
      const confermati = new Set((Array.isArray(b.verificati) ? b.verificati : []).filter((x): x is string => typeof x === 'string'));
      const tipo = valoreCampo(testata.tipo, 'tipo', 'testo');
      if (!tipo || !TIPI_ARRIVO.includes(tipo as (typeof TIPI_ARRIVO)[number])) {
        throw new BadRequestException('Tipo del documento non valido');
      }

      // D-247 §19: nota libera del documento, vuota = NULL, massimo 4000 caratteri (V12: si valida qui)
      const note = b.note === undefined ? d.note : (typeof b.note === 'string' ? (b.note.trim() || null) : null);
      if (note != null && note.length > 4000) throw new BadRequestException('La nota supera 4000 caratteri');

      // fornitore (D-224 §19: niente versione); null svuota il campo
      let mandante_id: bigint | null = d.mandante_id;
      if ('mandante_id' in testata) {
        const f = testoO(testata.mandante_id);
        if (f == null) {
          mandante_id = null;
        } else {
          const n = Number(f);
          if (!Number.isInteger(n) || n < 1) throw new BadRequestException('Fornitore non valido');
          const fornitore = await tx.mandanti.findUnique({ where: { id: BigInt(f) }, select: { id: true } });
          if (!fornitore) throw new BadRequestException('Mandante non valido');
          mandante_id = BigInt(f);
        }
      }

      // cliente scelto a mano (campo `cliente_id`): deve esistere, come il fornitore.
      // Si salva fra i campi letti (TESTATA_CAMPI) perché il documento non ha una colonna cliente (da documentare, §19).
      if ('cliente_id' in testata) {
        const f = testoO(testata.cliente_id);
        if (f != null) {
          const n = Number(f);
          if (!Number.isInteger(n) || n < 1) throw new BadRequestException('Cliente non valido');
          const cliente = await tx.clienti.findUnique({ where: { id: BigInt(f) }, select: { id: true } });
          if (!cliente) throw new BadRequestException('Cliente non valido');
        }
      }

      const campiGia = await tx.documenti_campi.findMany({ where: { documento_id: did } });
      const giaPerCampo = new Map(campiGia.map((c) => [c.campo, c]));
      const ora = new Date();
      let corretti = 0;

      // testata: aggiorna o crea; un valore vuoto toglie il campo
      for (const [chiave, def] of Object.entries(TESTATA_CAMPI)) {
        if (!(chiave in testata)) continue;
        const valore = valoreCampo(testata[chiave], chiave, def.tipo);
        const gia = giaPerCampo.get(def.campo);
        if (valore == null) {
          if (gia) await tx.documenti_campi.delete({ where: { id: gia.id } });
          continue;
        }
        const cambiato = diverso(def.tipo, gia?.valore_letto ?? null, valore);
        if (cambiato) corretti++;
        if (gia) {
          await tx.documenti_campi.update({
            where: { id: gia.id },
            data: {
              valore_finale: valore,
              verificato: cambiato || confermati.has(def.campo) || gia.verificato,
              corretto_da: ctx.utente_id ?? null, corretto_il: ora,
            },
          });
        } else {
          await tx.documenti_campi.create({
            data: {
              documento_id: did, campo: def.campo, valore_letto: null, valore_finale: valore,
              affidabilita: null, posizione: Prisma.DbNull, precisione: 'assente', verificato: true,
              corretto_da: ctx.utente_id ?? null, corretto_il: ora,
            },
          });
        }
      }

      // righe: elimina le vecchie, ricrea nell'ordine ricevuto (numerazione 0..n-1);
      // la riga con lo stesso `i` porta con sé valore letto, affidabilità, posizione e precisione.
      // D-133: senza `righe` nel corpo non si tocca niente — niente deleteMany, `nuove` resta vuoto
      const giaPerRiga = new Map<number, Map<string, (typeof campiGia)[number]>>();
      for (const c of campiGia) {
        const m = /^righe\[(\d+)\]\.(.+)$/.exec(c.campo);
        if (!m) continue;
        const ri = Number(m[1]);
        if (!giaPerRiga.has(ri)) giaPerRiga.set(ri, new Map());
        giaPerRiga.get(ri)!.set(m[2], c);
      }
      if (portaRighe) await tx.documenti_campi.deleteMany({ where: { documento_id: did, campo: { startsWith: 'righe[' } } });
      const nuove: Prisma.documenti_campiCreateManyInput[] = [];
      righeInput.forEach((r, j) => {
        let i: number | null = null;
        if (r.i != null && r.i !== '') {
          const n = Number(r.i);
          if (!Number.isInteger(n) || n < 0) throw new BadRequestException('Indice di riga non valido');
          i = n;
        }
        const origine = i == null ? undefined : giaPerRiga.get(i);
        const rigaNuova = i == null;
        if (rigaNuova) corretti++; // una riga aggiunta conta come una correzione
        for (const [chiave, tipoCampo] of Object.entries(RIGA_CAMPI)) {
          if (!(chiave in r)) continue;
          const valore = valoreCampo(r[chiave], `righe[${j}].${chiave}`, tipoCampo);
          if (valore == null) continue;
          const gia = origine?.get(chiave);
          const cambiato = !rigaNuova && diverso(tipoCampo, gia?.valore_letto ?? null, valore);
          if (cambiato) corretti++;
          const confermato = i != null && confermati.has(`righe[${i}].${chiave}`);
          nuove.push({
            documento_id: did, campo: `righe[${j}].${chiave}`,
            valore_letto: gia?.valore_letto ?? null, valore_finale: valore,
            affidabilita: gia?.affidabilita ?? null,
            posizione: gia?.posizione != null ? (gia.posizione as Prisma.InputJsonValue) : Prisma.DbNull,
            precisione: gia?.precisione ?? 'assente',
            verificato: rigaNuova || cambiato || confermato || !!gia?.verificato,
            corretto_da: ctx.utente_id ?? null, corretto_il: ora,
          });
        }
      });
      if (nuove.length) await tx.documenti_campi.createMany({ data: nuove });

      const livelloPrima = d.livello;
      // A4-01: da `errore` la correzione a mano riporta il documento `da_controllare` e chiude l'anomalia
      const daErrore = d.stato === 'errore';
      await tx.documenti_in_arrivo.update({
        where: { id: did },
        data: { stato: 'da_controllare', tipo, mandante_id, note, errore: null, ...(daErrore ? { tentativi: 0 } : {}) },
      });
      const val = await valutaLettura(tx, did);
      await tx.documenti_in_arrivo.update({
        where: { id: did },
        data: { livello: val.livello, controlli: { falliti: val.controlli } as unknown as Prisma.InputJsonValue },
      });
      if (daErrore) await chiudiAnomalia(tx, 'lettura', 'lettura.fallita', String(did));
      // D-164: il fornitore o il cliente scelti a mano qui si imparano per i documenti successivi
      await imparaAlias(tx, did, 'mandante', mandante_id, ctx.utente_id);
      const cid = 'cliente_id' in testata ? Number(testoO(testata.cliente_id) ?? '') : NaN;
      if (Number.isInteger(cid) && cid > 0) await imparaAlias(tx, did, 'cliente', BigInt(cid), ctx.utente_id);
      // D-227/D-229: la scelta del cliente si ricorda salvando il codice del fornitore letto (se c'è),
      // così i documenti successivi dello stesso fornitore/codice si riconoscono da soli.
      if (Number.isInteger(cid) && cid > 0 && mandante_id != null) {
        const campoCodice = giaPerCampo.get('codice_cliente');
        const codiceLetto = testoO('codice_cliente' in testata ? testata.codice_cliente : (campoCodice?.valore_finale ?? campoCodice?.valore_letto));
        if (codiceLetto) await scriviCodiceCliente(tx, mandante_id, BigInt(cid), codiceLetto, ctx);
      }
      const ev = await logEvent(tx, {
        tipo: 'documento', azione: 'update', entita: 'documento', entita_id: did, esito: 'successo',
        dettaglio: {
          etichetta: d.file_nome, documento_id: String(did), pratica_id: null,
          campi_corretti: corretti, livello_prima: livelloPrima, livello_dopo: val.livello,
          prima: { livello: livelloPrima, note: d.note ?? null }, dopo: { livello: val.livello, note },
        },
      }, ctx);
      return { ...(await dettaglioDocumento(tx, did)), registro_id: String(ev.id) };
    });
  }

  /** Scarto del documento (F6-A4a, §7.9, D-72): il file resta sul disco (la conservazione è F5-A7);
   *  si scarta da `da_controllare`, `errore` o `in_coda`, non se è già abbinato o in lettura. */
  @Post(':id/scarta')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async scarta(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: ScartaDocumento, @Res({ passthrough: true }) res: Response) {
    const ctx = contesto(req);
    const ev = await this.db.$transaction((tx) => scartaArrivo(tx, BigInt(id), b.motivo, b.nota?.trim() || null, ctx));
    res.set('X-Registro-Id', String(ev.id)); // D-254 §19
  }

  /** Scarto multiplo (D-255 §19): tutti o niente, un evento per documento. Dopo lo scarto non c'è il
   *  pannello imprevisti: il motivo dello scarto è già stato chiesto (D-255). */
  @Post('scarta')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async scartaMultipli(@Req() req: Request, @Body() b: ScartaMultipli) {
    const ctx = contesto(req);
    const nota = b.nota?.trim() || null;
    await this.db.$transaction(async (tx) => {
      // D-255 §19: id crescenti prima del FOR UPDATE, così due operazioni multiple non si bloccano a vicenda (deadlock)
      for (const id of [...b.ids].sort((a, b) => a - b)) await scartaArrivo(tx, BigInt(id), b.motivo, nota, ctx);
    });
  }

  /** Riprova la lettura (A4-01, §7.9, D-170): da `errore` (servizio sistemato) o da `da_controllare`
   *  (rileggere un documento già letto per ricavare i campi nuovi). Torna `in_coda`, chiude
   *  `lettura.fallita`; il lettore lo riprende al giro successivo. */
  @Post(':id/rileggi')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async rileggi(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const ev = await rileggiDocumento(this.db, BigInt(id), contesto(req));
    res.set('X-Registro-Id', String(ev.id)); // D-254 §19: il pannello del motivo apre dopo, con l'evento
  }

  /** D-170: ricava il numero d'ordine del fornitore dal testo già letto (`lettura_grezza`), senza
   *  rileggere. Lo propone come campo letto da confermare. Per i documenti letti prima di questa
   *  versione la grezza non c'è: si propone di rileggere. */
  @Post(':id/ricava-ordine')
  @HttpCode(200)
  @Richiede('provvigioni.modifica')
  async ricavaOrdine(@Param('id', ParseIntPipe) id: number) {
    const did = BigInt(id);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
      const d = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
      if (!d) throw new NotFoundException('Documento non trovato');
      if (d.lettura_grezza == null) {
        return { esito: 'rilegere', messaggio: 'Il documento è stato letto prima di questa versione: la lettura grezza non c’è. Usa «Rileggi il documento».' };
      }
      const gia = await tx.documenti_campi.findFirst({ where: { documento_id: did, campo: 'numero_ordine_fornitore' } });
      if (gia?.valore_letto || gia?.valore_finale) {
        return { esito: 'presente', messaggio: 'Il numero d’ordine del fornitore è già stato letto.' };
      }
      const numero = estraiNumeroOrdine(testiDaGrezza(d.lettura_grezza).join('\n'));
      if (!numero) {
        return { esito: 'nessuno', messaggio: 'Nessun numero d’ordine trovato nel testo letto: correggilo a mano.' };
      }
      if (gia) {
        await tx.documenti_campi.update({ where: { id: gia.id }, data: { valore_letto: numero, affidabilita: null, precisione: 'assente' } });
      } else {
        await tx.documenti_campi.create({ data: { documento_id: did, campo: 'numero_ordine_fornitore', valore_letto: numero, valore_finale: null, affidabilita: null, posizione: Prisma.DbNull, precisione: 'assente', verificato: false } });
      }
      const val = await valutaLettura(tx, did);
      await tx.documenti_in_arrivo.update({ where: { id: did }, data: { livello: val.livello, controlli: { falliti: val.controlli } as unknown as Prisma.InputJsonValue } });
      return { esito: 'trovato', numero, messaggio: `Numero d’ordine ${numero} proposto: confermalo in Correggi i dati letti.` };
    });
  }
}

/* ---------- Documenti fiscali della pratica (§4.2.7.1, §5.3) ---------- */

// D-60 §19: non-negativo, non strettamente positivo: lo zero vale per i tipi tracciati (pagamento, conferma,
// proforma, ordine) ed è ammesso dal vincolo del database (>= 0). Il segno della nota di credito lo mette il server.
const Importo = () => applyDecorators(IsNumber({ maxDecimalPlaces: 2 }), Min(0), Max(9_999_999_999.99));
const Testo = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class ModificaDocumento {
  @Facoltativo() @Testo() @IsString() @IsNotEmpty() @MaxLength(50) numero?: string;
  @Facoltativo() @Data() data?: string;
  // valore digitato, sempre positivo: per la nota di credito il server lo salva negativo (§4.2.7.1)
  @Facoltativo() @Importo() importo?: number;
  @Facoltativo() @IsBoolean() storno_totale?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) note?: string | null; // null svuota la nota
  @IsOptional() @IsBoolean() primo_documento_conferma?: boolean | null; // D-223: null = come il fornitore
}
class NuovoDocumento {
  @IsIn(TIPI_DOCUMENTO) tipo!: TipoDocumento; // D-60
  // obbligatorio per ordine, fattura e nota di credito (registra); per il pagamento è il riferimento
  // facoltativo. La lunghezza la limita il server in `registra` (campo DB VarChar 50), qui solo testo (V12).
  @IsOptional() @Testo() @IsString() numero?: string;
  @Facoltativo() @Data() data?: string;
  @Facoltativo() @Importo() importo?: number;
  @Facoltativo() @IsBoolean() storno_totale?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
  @Facoltativo() @IsInt() @Min(1) fattura_id?: number; // nota di credito: la fattura stornata (D-34)
  @Facoltativo() @IsInt() @Min(1) arrivo_id?: number; // file in coda dal canale comune
  @Facoltativo() @IsBoolean() multi_ordine?: boolean; // D-123: la persona conferma la stessa fattura su più ordini
  @IsOptional() @IsIn(['parziale', 'sostituisce']) ruolo?: 'parziale' | 'sostituisce'; // D-174: conferma/proforma in più
  @Facoltativo() @IsBoolean() primo_documento_conferma?: boolean; // D-223: questo documento vale come conferma
}
/** Abbinamento a mano di un file in coda (D-60): pratica esistente, oppure cliente e fornitore per un ordine che apre una pratica nuova. */
class AbbinaDocumento extends NuovoDocumento {
  // «Prendi dalla coda» (D-186 §19): dalla pagina della pratica si manda solo pratica_id; tipo, numero, data
  // e importo li ricava il server dal file letto (V12). Negli altri casi il tipo resta obbligatorio.
  @IsOptional() declare tipo: TipoDocumento;
  @Facoltativo() @IsInt() @Min(1) pratica_id?: number;
  @Facoltativo() @IsInt() @Min(1) cliente_id?: number;
  @Facoltativo() @IsInt() @Min(1) mandante_id?: number;
}
class SpostaDocumento {
  @IsInt() @Min(1) pratica_id!: number;
}

/** Correzione della quota del subagente su un documento (§4.2.7.2, D-27): il browser manda solo tipo,
 *  valore e motivo; il server ricontrolla, ricalcola e scrive (V12). Una correzione per documento. */
class Correzione {
  @IsIn(['pct', 'importo', 'nessuna']) tipo!: 'pct' | 'importo' | 'nessuna';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) valore?: number;
  @Testo() @IsString() @IsNotEmpty() @MaxLength(2000) motivo!: string;
}

/** Sconto per pagamento anticipato a mano su una fattura (D-265): il browser manda tipo (importo da
 *  togliere o base che resta), valore e motivo; il server calcola lo sconto, lo salva e lo registra (V12, V13). */
class ScontoAnticipato {
  @IsIn(['importo', 'base']) tipo!: 'importo' | 'base';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) valore?: number;
  @Testo() @IsString() @IsNotEmpty() @MaxLength(2000) motivo!: string;
}

type Bozza = { tipo: string; importo?: number; storno_totale: boolean; fattura_id: bigint | null };
const nomeDi = (tipo: string) => NOME[tipo as keyof typeof NOME];

/** Blocchi in ordine fisso (D-54, come D-51): prima il fornitore, poi le pratiche per id, poi i documenti in arrivo.
 *  Il fornitore fa passare una alla volta le scritture sui suoi documenti: il numero unico si controlla senza corse. */
async function bloccaFornitore(tx: Tx, pratica_id: number) {
  const p = await tx.ordini_fornitore_testata.findUnique({ where: { id: BigInt(pratica_id) }, select: { mandante_id: true } });
  if (!p) throw new NotFoundException('Pratica non trovata');
  await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${p.mandante_id} FOR UPDATE`;
  return p.mandante_id;
}
async function bloccaPratiche(tx: Tx, ids: bigint[]) {
  await tx.$queryRaw`SELECT id FROM ordini_fornitore_testata WHERE id IN (${Prisma.join([...new Set(ids)])}) ORDER BY id FOR UPDATE`;
}

/** Numero unico per fornitore; la stessa fattura su più pratiche (multi-ordine) ha la stessa data (§4.2.7.1).
 *  `escludi` = il documento e le sue copie sulle altre pratiche. */
async function controllaNumero(tx: Tx, mandante_id: bigint, testata_id: bigint, tipo: string, numero: string, data: string, escludi: bigint[] = []) {
  if (!fiscale(tipo) && tipo !== 'ordine') return; // D-60: conferme, proforma, pagamenti e altri non hanno un numero unico
  const stessi = await tx.ordini_fornitore_documenti.findMany({
    where: { tipo, numero, testata: { mandante_id }, id: { notIn: escludi } }, select: { testata_id: true, data: true },
  });
  if (tipo === 'ordine' && stessi.length) throw new ConflictException(`Il fornitore ha già un ordine ${numero}`); // un ordine sta in una pratica sola
  if (stessi.some((x) => x.testata_id === testata_id)) throw new ConflictException(`${nomeDi(tipo)} ${numero} è già registrata in questa pratica`);
  if (stessi.some((x) => iso(x.data) !== data)) throw new ConflictException(`Il fornitore ha già una ${nomeDi(tipo).toLowerCase()} ${numero} con un'altra data`);
}

/** Importo da salvare, con il segno (§5.3). `id` = il documento corretto. */
async function importoValido(tx: Tx, testata_id: bigint, d: Bozza, id?: bigint) {
  if (!fiscale(d.tipo)) { // D-60: documento solo tracciato, l'importo (facoltativo) non tocca le provvigioni
    if (d.storno_totale) throw new BadRequestException('Lo storno totale vale solo per la nota di credito');
    return r2(d.importo ?? 0);
  }
  if (d.tipo === 'fattura') {
    if (d.storno_totale) throw new BadRequestException('Lo storno totale vale solo per la nota di credito');
    if (d.importo === undefined) throw new BadRequestException("Manca l'importo");
    const imp = r2(d.importo);
    // le note parziali restano; quella con storno totale si ricalcola (ricalcolaStornoTotale)
    const nc = id && (await tx.ordini_fornitore_documenti.aggregate({ where: { fattura_id: id, storno_totale: false }, _sum: { importo: true } }))._sum.importo;
    if (nc && imp.plus(nc).lt(0)) throw new ConflictException(`Le note di credito stornano ${nc.neg().toFixed(2)} € da questa fattura: l'importo non può essere più basso`);
    return imp;
  }
  if (!d.fattura_id) throw new BadRequestException('Indica la fattura che la nota di credito storna');
  const f = await tx.ordini_fornitore_documenti.findUnique({ where: { id: d.fattura_id } });
  if (!f || f.tipo !== 'fattura' || f.testata_id !== testata_id) throw new BadRequestException('La nota di credito deve stornare una fattura di questa pratica');
  const gia = (await tx.ordini_fornitore_documenti.aggregate({ where: { fattura_id: f.id, ...(id ? { id: { not: id } } : {}) }, _sum: { importo: true } }))._sum.importo;
  const residuo = f.importo.plus(gia ?? 0);
  // §5.3: totale = storna tutta la fattura (quello che resta); parziale = non oltre quello che resta
  if (d.storno_totale) {
    if (residuo.lte(0)) throw new ConflictException(`La fattura ${f.numero} è già stornata per intero`);
    return residuo.neg();
  }
  if (d.importo === undefined) throw new BadRequestException("Manca l'importo");
  const imp = r2(d.importo);
  if (imp.gt(residuo)) throw new BadRequestException(`La nota di credito supera la fattura ${f.numero}: si possono stornare al massimo ${residuo.toFixed(2)} €`);
  return imp.neg();
}

/** Documento con i suoi legami; liquidato al subagente = chiuso, si corregge con una nota di credito (D-11, §4.2.7.2). */
async function documentoDi(tx: Tx, testata_id: bigint, did: number | bigint) {
  const d = await tx.ordini_fornitore_documenti.findUnique({
    where: { id: BigInt(did) }, include: { correzione: { select: { id: true } }, _count: { select: { righe_bollettino: true, note_credito: true, attese_bollettino: true } } },
  });
  if (!d || d.testata_id !== testata_id) throw new NotFoundException('Documento non trovato');
  if (d.liquidazione_id) throw new ConflictException(`${nomeDi(d.tipo)} ${d.numero} già liquidata al subagente: non si modifica, registra una nota di credito`);
  if (d.congelato_il) throw new ConflictException(`${nomeDi(d.tipo)} ${d.numero} è in un periodo chiuso (bollettino verificato o liquidazione): non si modifica, si corregge con una nota di credito`); // D-183
  return d;
}
type Doc = Awaited<ReturnType<typeof documentoDi>>;
/** Si può togliere dalla pratica (annullare o spostare)? Stesse regole per i due casi (D-54, D-60). */
async function togliibile(tx: Tx, pid: bigint, d: Doc, quale: string, cosa: string) {
  if (d._count.note_credito) throw new ConflictException(`Una nota di credito storna la ${quale.toLowerCase()}: annulla prima la nota di credito`);
  if (d.correzione) throw new ConflictException(`${quale} ha una correzione della quota del subagente: toglila prima`);
  if (d._count.righe_bollettino) throw new ConflictException(`${quale} è già in un bollettino: ${cosa}`);
  // la decisione su un documento mancante (D-56) sta nel bollettino: cancellarla con il documento la perderebbe (A3-03)
  if (d._count.attese_bollettino) throw new ConflictException(`${quale} ha una decisione in un bollettino: ${cosa}`);
  if (d.tipo === 'ordine' && (await tx.ordini_fornitore_documenti.count({ where: { testata_id: pid, tipo: 'ordine' } })) === 1) {
    throw new ConflictException(`${quale} è l'unico ordine della pratica: ${cosa}`); // la pratica nasce dal primo ordine
  }
}
const inBollettino = (d: Doc) => {
  if (d._count.righe_bollettino) throw new ConflictException(`${nomeDi(d.tipo)} ${d.numero} è già in un bollettino: importo, numero e data non cambiano`);
};

const perEvento = (d: { id: bigint; testata_id: bigint; tipo: string; numero: string; data: Date; importo: Prisma.Decimal; storno_totale: boolean; fattura_id: bigint | null }) => ({
  etichetta: `${d.numero} · ${nomeDi(d.tipo)}`, pratica_id: String(d.testata_id), documento_id: String(d.id),
  tipo: d.tipo, numero: d.numero, data: iso(d.data), importo: Number(d.importo), storno_totale: d.storno_totale, fattura_id: d.fattura_id ? String(d.fattura_id) : null,
});
const eventoModifica = (tx: Tx, d: { id: bigint; testata_id: bigint; numero: string; tipo: string }, prima: object, dopo: object, ctx: Contesto) =>
  logEvent(tx, {
    tipo: 'documento', azione: 'update', entita: 'documento', entita_id: d.id, esito: 'successo',
    dettaglio: { etichetta: `${d.numero} · ${nomeDi(d.tipo)}`, documento_id: String(d.id), pratica_id: String(d.testata_id), prima, dopo },
  }, ctx);

/** La nota con storno totale segue l'importo della fattura: storna quello che le note parziali lasciano (§5.3). */
async function ricalcolaStornoTotale(tx: Tx, fattura: { id: bigint; testata_id: bigint }, importo: Prisma.Decimal, ctx: Contesto) {
  const totali = await tx.ordini_fornitore_documenti.findMany({ where: { fattura_id: fattura.id, storno_totale: true }, select: { id: true } });
  if (!totali.length) return;
  const parziali = (await tx.ordini_fornitore_documenti.aggregate({ where: { fattura_id: fattura.id, storno_totale: false }, _sum: { importo: true } }))._sum.importo;
  const nuovo = importo.plus(parziali ?? 0).neg();
  for (const nc of totali) { // al più una: dopo uno storno totale il residuo è zero
    const d = await documentoDi(tx, fattura.testata_id, nc.id);
    if (d.importo.equals(nuovo)) continue;
    inBollettino(d);
    await tx.ordini_fornitore_documenti.update({ where: { id: d.id }, data: { importo: nuovo } });
    await eventoModifica(tx, d, { importo: Number(d.importo) }, { importo: Number(nuovo) }, ctx);
  }
}

/** Versione precedente di un documento della pratica (D-204 §19): il documento in arrivo di quando era
 *  quello attuale, sostituito in seguito. Solo da consultare, mai nei calcoli (V12). */
export interface VersionePrecedente {
  arrivo_id: string | null; // documento in arrivo vecchio: da qui il PDF (stessi permessi della pratica)
  tipo: string | null;
  numero: string | null;
  data: string | null;
  importo: number | null;
  righe: number; // numero di righe lette di allora
  righe_lette: { codice: string | null; descrizione: string | null; quantita: number | null; prezzo: number | null; importo: number | null }[];
  sostituito_il: string; // quando è stato sostituito (ts dell'evento del registro)
  sostituito_da: string | null; // chi l'ha sostituito
  motivo: string | null;
  file_nome: string | null;
}

/** D-204 §19: le versioni precedenti dei documenti della pratica, dalla più recente. Il collegamento
 *  si ricava dagli eventi `documento.update` con `sostituito: true` del registro (catena
 *  `prima.arrivo_id` → `dopo.arrivo_id`); i valori di allora dai campi letti del documento in arrivo
 *  vecchio (`documenti_campi`, ancora `abbinato` alla pratica). Niente migrazione (D-204). */
async function versioniPrecedenti(db: Db, t: Testata): Promise<Map<string, VersionePrecedente[]>> {
  const out = new Map<string, VersionePrecedente[]>();
  const ids = t.documenti.map((d) => d.id);
  if (!ids.length) return out;
  const eventi = await db.registro.findMany({
    where: { entita: 'documento', entita_id: { in: ids }, codice: 'documento.update', dettaglio: { path: ['sostituito'], equals: true } },
    orderBy: { id: 'asc' },
    select: { entita_id: true, dettaglio: true, ts: true, utente: { select: { nome: true } } },
  });
  const perDoc = new Map<bigint, typeof eventi>();
  for (const e of eventi) {
    if (e.entita_id == null) continue;
    const a = perDoc.get(e.entita_id); if (a) a.push(e); else perDoc.set(e.entita_id, [e]);
  }
  for (const d of t.documenti) {
    const evs = perDoc.get(d.id);
    if (!evs?.length) continue;
    // catena dal documento attuale all'indietro, dall'evento più recente al primo
    let corrente = d.arrivo_id ? String(d.arrivo_id) : null;
    const versioni: VersionePrecedente[] = [];
    for (let i = evs.length - 1; i >= 0; i--) {
      const det = evs[i].dettaglio as { prima?: { arrivo_id?: string | null }; dopo?: { arrivo_id?: string | null }; motivo?: string | null };
      if (corrente == null || (det.dopo?.arrivo_id ?? null) !== corrente) continue;
      versioni.push({
        arrivo_id: det.prima?.arrivo_id ?? null, tipo: null, numero: null, data: null, importo: null,
        righe: 0, righe_lette: [], sostituito_il: iso(evs[i].ts), sostituito_da: evs[i].utente?.nome ?? null,
        motivo: det.motivo ?? null, file_nome: null,
      });
      corrente = det.prima?.arrivo_id ?? null;
    }
    if (!versioni.length) continue;
    for (const v of versioni) {
      if (!v.arrivo_id) continue; // documento registrato a mano, senza file: nessun valore di allora da mostrare
      const l = await lettoDaCampi(db, BigInt(v.arrivo_id));
      v.tipo = l.tipo; v.numero = l.numero; v.data = l.data; v.importo = l.importo; v.righe = l.righe.length;
      v.righe_lette = l.righe.map((r) => ({ codice: r.codice, descrizione: r.descrizione, quantita: r.quantita, prezzo: r.prezzo, importo: r.importo }));
      v.file_nome = (await db.documenti_in_arrivo.findUnique({ where: { id: BigInt(v.arrivo_id) }, select: { file_nome: true } }))?.file_nome ?? null;
    }
    out.set(String(d.id), versioni);
  }
  return out;
}

/** Documenti fiscali della pratica con netto e totali dal motore (§5.3), dalla pratica già caricata. */
async function documentiPratica(t: Testata, db: Db) {
  const somma = (tipo: string) => r2(t.documenti.filter((d) => d.tipo === tipo).reduce((s, d) => s.plus(d.importo), new Dec(0)));
  const stornato = new Map<bigint, Prisma.Decimal>();
  for (const d of t.documenti) if (d.fattura_id) stornato.set(d.fattura_id, (stornato.get(d.fattura_id) ?? new Dec(0)).minus(d.importo));
  // righe per documento: servono al confronto affiancato della pagina pratica (§7.3)
  const righeDi = (d: { id: bigint }) => t.righe.filter((r) => r.documento_id === d.id).map((r) => ({
    codice: r.codice, descrizione: r.descrizione,
    quantita: r.quantita == null ? null : Number(r.quantita),
    prezzo: r.prezzo_unitario == null ? null : Number(r.prezzo_unitario),
    importo: r.importo == null ? null : Number(r.importo),
  }));
  const riferimento = (d: { fattura_id: bigint | null }) =>
    d.fattura_id ? (t.documenti.find((x) => x.id === d.fattura_id)?.numero ?? null) : null;
  // D-174: il documento sostituito mostra il numero di quello che lo sostituisce (per il grigio «superato da …»)
  const superatoDa = (d: { superato_da: bigint | null }) => (d.superato_da ? (t.documenti.find((x) => x.id === d.superato_da)?.numero ?? null) : null);
  // D-204 §19: le versioni precedenti sostituite, sotto il documento attuale (solo per i tracciati)
  const versioni = await versioniPrecedenti(db, t);
  return {
    pratica: { id: String(t.id), numero: t.numero_ordine, stato: t.stato, importo: Number(t.importo) },
    // D-60: ordini, conferme, proforma, pagamenti e altri, solo tracciati
    altri: t.documenti.filter((d) => !fiscale(d.tipo)).map((d) => ({
      id: String(d.id), pratica_id: String(t.id), tipo: d.tipo, numero: d.numero, data: iso(d.data), importo: Number(d.importo),
      arrivo_id: d.arrivo_id ? String(d.arrivo_id) : null, file_nome: d.arrivo?.file_nome ?? null, note: d.note,
      ruolo: d.ruolo, superato: d.superato_da != null, superato_da: superatoDa(d),
      primo_documento_conferma: d.primo_documento_conferma ?? null, // D-223
      righe: righeDi(d), riferimento: riferimento(d),
      versioni: versioni.get(String(d.id)) ?? [],
    })),
    documenti: t.documenti.filter((d) => fiscale(d.tipo)).map((d) => {
      const s = stornato.get(d.id) ?? new Dec(0);
      return {
        id: String(d.id), pratica_id: String(t.id), tipo: d.tipo, numero: d.numero, data: iso(d.data),
        importo: Number(d.importo), // negativo per la nota di credito
        storno_totale: d.storno_totale, fattura_id: d.fattura_id ? String(d.fattura_id) : null,
        // fattura: quanto stornano le sue note di credito e quanto si può ancora stornare
        ...(d.tipo === 'fattura' ? { stornato: Number(s), residuo: Number(d.importo.minus(s)) } : {}),
        arrivo_id: d.arrivo_id ? String(d.arrivo_id) : null, file_nome: d.arrivo?.file_nome ?? null,
        stato_incasso: d.tipo === 'fattura' ? d.stato_incasso : null,
        liquidato: d.liquidazione_id !== null, note: d.note,
        righe: righeDi(d), riferimento: riferimento(d),
        // D-199 §19: in modalità riga il frontend mostra i gruppi per sconto di riga (nessun conto nel browser, V12)
        gruppi: ((d.calcolo as CalcoloDocumento | null)?.gruppi ?? null),
      };
    }),
    totali: { fatture: Number(somma('fattura')), note_credito: Number(somma('nota_credito')), netto: Number(netto(praticaDaDb(t))) },
  };
}

/** Confronto fra due documenti della pratica (D-78, V12): le righe dello stesso codice si sommano
 *  (D-60, come `perCodice` del motore) e si allineano; i delta e la differenza al centesimo. Con una
 *  nota di credito si mostrano solo le righe stornate e la differenza è l'importo stornato (§7.3). */
function confrontoDocumenti(t: Testata, cur: bigint, rif: bigint) {
  const trova = (id: bigint) => t.documenti.find((d) => d.id === id);
  const curD = trova(cur), rifD = trova(rif);
  if (!curD || !rifD) throw new NotFoundException('Documento non trovato');
  // righe del documento sommate per codice (D-60), con la stessa regola di `perCodice` del motore (V12)
  const righe = (id: bigint) => perCodice(
    t.righe.filter((r) => r.documento_id === id).map((r) => {
      const qta = r.quantita ?? new Dec(0), prezzo = r.prezzo_unitario ?? new Dec(0);
      return { codice: r.codice, descrizione: r.descrizione, qta, prezzo, importo: r.importo ?? qta.times(prezzo).toDecimalPlaces(2, Dec.ROUND_HALF_UP), spesa: r.spesa };
    }),
  );
  const CUR = righe(cur), RIF = righe(rif);
  const soloNC = curD.tipo === 'nota_credito' || rifD.tipo === 'nota_credito';
  const nc = soloNC ? [curD, rifD].filter((d) => d.tipo === 'nota_credito') : [curD, rifD];
  const codici = [...new Set(nc.flatMap((d) => righe(d.id).map(chiaveRiga)))];
  const num = (r: { qta: Prisma.Decimal; prezzo: Prisma.Decimal; importo: Prisma.Decimal }) => ({ quantita: Number(r.qta), prezzo: Number(r.prezzo), importo: Number(r.importo) });
  return {
    righe: codici.map((c) => {
      const x = RIF.find((r) => chiaveRiga(r) === c) ?? null; // a: il documento di confronto
      const y = CUR.find((r) => chiaveRiga(r) === c) ?? null; // b: il documento corrente
      let varia: boolean, delta: Prisma.Decimal;
      if (soloNC) { const n = curD.tipo === 'nota_credito' ? y : x; varia = true; delta = n?.importo ?? new Dec(0); }
      else { varia = !x || !y || !x.qta.equals(y.qta) || !x.prezzo.equals(y.prezzo); delta = (y?.importo ?? new Dec(0)).minus(x?.importo ?? new Dec(0)); }
      return { codice: (y ?? x)?.codice ?? null, descrizione: (y ?? x)?.descrizione ?? null, a: x ? num(x) : null, b: y ? num(y) : null, varia, delta: Number(r2(delta)) };
    }),
    differenza: Number(soloNC ? (curD.tipo === 'nota_credito' ? curD.importo : rifD.importo) : r2(curD.importo.minus(rifD.importo))),
  };
}

@Controller('pratiche/:id/documenti')
export class DocumentiPraticaController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Richiede('provvigioni.consulta')
  async elenco(@Param('id', ParseIntPipe) id: number) {
    const t = await this.db.ordini_fornitore_testata.findUnique({ where: { id: BigInt(id) }, include: CON_PRATICA });
    if (!t) throw new NotFoundException('Pratica non trovata');
    return documentiPratica(t, this.db);
  }

  /** Confronto fra due documenti della pratica (D-78, V12): il browser manda solo i due id, le righe
   *  sommate per codice e i delta li calcola il server (D-60, A5-02). */
  @Get(':did/confronto')
  @Richiede('provvigioni.consulta')
  async confronto(@Param('id', ParseIntPipe) id: number, @Param('did', ParseIntPipe) did: number, @Query('rif', ParseIntPipe) rif: number) {
    const t = await this.db.ordini_fornitore_testata.findUnique({ where: { id: BigInt(id) }, include: CON_PRATICA });
    if (!t) throw new NotFoundException('Pratica non trovata');
    return confrontoDocumenti(t, BigInt(did), BigInt(rif));
  }

  /** Registra a mano un documento della pratica (D-60: ogni tipo), con il file facoltativo in coda dal canale. */
  @Post()
  @Richiede('provvigioni.modifica')
  async crea(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: NuovoDocumento) {
    const ctx = contesto(req);
    const r = await this.db.$transaction(async (tx) => {
      const fid = await bloccaFornitore(tx, id);
      const pid = BigInt(id);
      await bloccaPratiche(tx, [pid]);
      const d = await registra(tx, fid, pid, b, ctx);
      return documentiPratica(await aggiornaPratica(tx, pid, ctx, `${nomeDi(d.tipo)} ${d.numero}`.trim()), tx);
    });
    await archiviaDopo(this.db, b.arrivo_id ? BigInt(b.arrivo_id) : null);
    return r;
  }

  /** Sposta un documento in un'altra pratica dello stesso fornitore (correzione, D-60): non se liquidato, in un
   *  bollettino o legato a una nota di credito (come l'annullamento, D-54). Righe e file lo seguono. */
  @Post(':did/sposta')
  @HttpCode(200)
  @Richiede('provvigioni.modifica')
  async sposta(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('did', ParseIntPipe) did: number, @Body() b: SpostaDocumento) {
    const ctx = contesto(req);
    if (b.pratica_id === id) throw new BadRequestException('Il documento è già in questa pratica');
    let arrivo_id: bigint | null = null;
    const r = await this.db.$transaction(async (tx) => {
      const fid = await bloccaFornitore(tx, id);
      const pid = BigInt(id), nid = BigInt(b.pratica_id);
      const nuova = await tx.ordini_fornitore_testata.findUnique({ where: { id: nid }, select: { mandante_id: true, numero_ordine: true, annullata_il: true } });
      if (!nuova) throw new NotFoundException('Pratica di destinazione non trovata');
      if (nuova.mandante_id !== fid) throw new BadRequestException('La pratica di destinazione è di un altro fornitore');
      if (nuova.annullata_il) throw new ConflictException(`La pratica ${nuova.numero_ordine} è annullata: non ci si spostano documenti`); // D-207
      await bloccaPratiche(tx, [pid, nid]);
      const d = await documentoDi(tx, pid, did); // liquidato: 409
      const quale = `${nomeDi(d.tipo)} ${d.numero}`.trim();
      if (d.fattura_id) throw new ConflictException(`${quale} storna una fattura: si sposta con la sua fattura, non da sola`);
      await togliibile(tx, pid, d, quale, 'non si sposta');
      await richiediAgenzia(tx, nid); // D-137: per una pratica già aperta basta l'agenzia alla data del suo ordine
      await controllaNumero(tx, fid, nid, d.tipo, d.numero, iso(d.data), [d.id]);
      await tx.ordini_fornitore_documenti.update({ where: { id: d.id }, data: { testata_id: nid } });
      await tx.ordini_fornitore_righe.updateMany({ where: { documento_id: d.id }, data: { testata_id: nid } });
      if (d.arrivo_id) {
        arrivo_id = d.arrivo_id;
        await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${d.arrivo_id} FOR UPDATE`;
        await tx.documenti_in_arrivo.update({ where: { id: d.arrivo_id }, data: { abbinato_pratica_id: nid } });
      }
      const ev = await logEvent(tx, {
        tipo: 'documento', azione: 'move', entita: 'documento', entita_id: d.id, esito: 'successo',
        dettaglio: { etichetta: quale, documento_id: String(d.id), tipo: d.tipo, prima: { pratica_id: String(pid) }, dopo: { pratica_id: String(nid), numero: nuova.numero_ordine } },
      }, ctx);
      const motivo = `${quale} spostato in ${nuova.numero_ordine}`;
      await aggiornaPratica(tx, pid, ctx, motivo);
      return { ...(await documentiPratica(await aggiornaPratica(tx, nid, ctx, motivo), tx)), registro_id: String(ev.id) };
    });
    await archiviaDopo(this.db, arrivo_id); // il file segue il documento
    return r;
  }

  /** Correzione. Numero e data valgono per tutte le copie della stessa fattura sulle altre pratiche (multi-ordine);
   *  l'importo è la quota di questa pratica. Tipo e fattura stornata non cambiano. */
  @Put(':did')
  @Richiede('provvigioni.modifica')
  async modifica(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('did', ParseIntPipe) did: number, @Body() b: ModificaDocumento) {
    const ctx = contesto(req);
    return this.db.$transaction(async (tx) => {
      const fid = await bloccaFornitore(tx, id);
      const pid = BigInt(id);
      const x = await tx.ordini_fornitore_documenti.findUnique({ where: { id: BigInt(did) }, select: { tipo: true, numero: true } });
      // con il fornitore bloccato le copie non cambiano: si trovano prima, poi si bloccano le pratiche in ordine di id
      const copie = x && fiscale(x.tipo) // D-60: la stessa fattura su più pratiche; i documenti tracciati non hanno copie
        ? await tx.ordini_fornitore_documenti.findMany({ where: { tipo: x.tipo, numero: x.numero, testata: { mandante_id: fid }, id: { not: BigInt(did) } }, select: { id: true, testata_id: true } })
        : [];
      await bloccaPratiche(tx, [pid, ...copie.map((c) => c.testata_id)]);
      const d = await documentoDi(tx, pid, did);

      const numero = b.numero ?? d.numero, data = b.data ?? iso(d.data);
      const cambiaNumero = numero !== d.numero || data !== iso(d.data);
      const cambiaImporto = d.tipo === 'fattura' ? b.importo !== undefined : b.importo !== undefined || b.storno_totale !== undefined;
      if (cambiaNumero || cambiaImporto) inBollettino(d);
      const altre = cambiaNumero ? await Promise.all(copie.map((c) => documentoDi(tx, c.testata_id, c.id))) : [];
      altre.forEach(inBollettino);
      if (cambiaNumero) await controllaNumero(tx, fid, pid, d.tipo, numero, data, [d.id, ...copie.map((c) => c.id)]);
      const storno_totale = b.storno_totale ?? d.storno_totale;
      const importo = cambiaImporto
        ? await importoValido(tx, pid, { tipo: d.tipo, importo: b.importo ?? Math.abs(Number(d.importo)), storno_totale, fattura_id: d.fattura_id }, d.id)
        : d.importo;

      const nuovo = { numero, data, importo: Number(importo), storno_totale, note: b.note !== undefined ? b.note : d.note, primo_documento_conferma: b.primo_documento_conferma !== undefined ? b.primo_documento_conferma : d.primo_documento_conferma };
      const vecchio = { numero: d.numero, data: iso(d.data), importo: Number(d.importo), storno_totale: d.storno_totale, note: d.note, primo_documento_conferma: d.primo_documento_conferma };
      const prima: Record<string, unknown> = {}, dopo: Record<string, unknown> = {};
      for (const k of Object.keys(nuovo) as (keyof typeof nuovo)[]) if (nuovo[k] !== vecchio[k]) { prima[k] = vecchio[k]; dopo[k] = nuovo[k]; }
      const motivo = `${nomeDi(d.tipo)} ${numero} corretta`;
      if (Object.keys(dopo).length) {
        await tx.ordini_fornitore_documenti.update({ where: { id: d.id }, data: { ...nuovo, data: new Date(data), importo } });
        await eventoModifica(tx, d, prima, dopo, ctx);
        for (const c of altre) {
          await tx.ordini_fornitore_documenti.update({ where: { id: c.id }, data: { numero, data: new Date(data) } });
          await eventoModifica(tx, c, { numero: c.numero, data: iso(c.data) }, { numero, data }, ctx);
        }
        if (d.tipo === 'fattura' && cambiaImporto) await ricalcolaStornoTotale(tx, d, importo, ctx);
        for (const c of altre) await aggiornaPratica(tx, c.testata_id, ctx, motivo);
      }
      return documentiPratica(await aggiornaPratica(tx, pid, ctx, motivo), tx);
    });
  }

  /** Annullamento di un documento registrato per errore: non se liquidato, stornato da una nota, corretto per il
   *  subagente o già in un bollettino (niente cancellazioni a cascata silenziose). Il suo file torna in coda
   *  (da_controllare se era già letto, A4-06), se nessun altro documento lo usa. */
  @Delete(':did')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async elimina(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('did', ParseIntPipe) did: number) {
    const ctx = contesto(req);
    await this.db.$transaction(async (tx) => {
      await bloccaFornitore(tx, id);
      const pid = BigInt(id);
      await bloccaPratiche(tx, [pid]);
      const d = await documentoDi(tx, pid, did);
      const quale = `${nomeDi(d.tipo)} ${d.numero}`;
      await togliibile(tx, pid, d, quale, 'non si annulla');
      await tx.ordini_fornitore_documenti.delete({ where: { id: d.id } });
      // il file torna in coda, se nessun altro documento lo usa (A4-06: da_controllare se era già letto,
      // così i campi corretti restano e non si paga una nuova lettura)
      if (d.arrivo_id && !(await tx.ordini_fornitore_documenti.count({ where: { arrivo_id: d.arrivo_id } }))) {
        await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${d.arrivo_id} FOR UPDATE`;
        const a = await tx.documenti_in_arrivo.findUniqueOrThrow({ where: { id: d.arrivo_id }, select: { letto_il: true } });
        await tx.documenti_in_arrivo.update({ where: { id: d.arrivo_id }, data: { stato: a.letto_il ? 'da_controllare' : 'in_coda', abbinato_pratica_id: null } });
      }
      await logEvent(tx, {
        tipo: 'documento', azione: 'delete', entita: 'documento', entita_id: d.id, esito: 'successo',
        dettaglio: { ...perEvento(d), arrivo_id: d.arrivo_id ? String(d.arrivo_id) : null },
      }, ctx);
      await aggiornaPratica(tx, pid, ctx, `${quale} annullata`);
    });
  }
}

/** D-106/D-137: il documento entra in una pratica già aperta solo se il cliente ha un'agenzia valida col
 *  fornitore alla **data dell'ordine** (subagente e percentuali seguono l'ordine, D-35/D-60). L'agenzia alla
 *  data del documento si chiede solo quando il documento apre una pratica nuova (`nuovaPratica`). */
async function richiediAgenzia(tx: Tx, pid: bigint) {
  const t = await tx.ordini_fornitore_testata.findUnique({ where: { id: pid }, select: { cliente_id: true, mandante_id: true, data_ordine: true } });
  if (!t) throw new NotFoundException('Pratica non trovata');
  const ag = await tx.interscambio.findFirst({
    where: { cliente_id: t.cliente_id, mandante_id: t.mandante_id, valido_dal: { lte: t.data_ordine }, OR: [{ valido_al: null }, { valido_al: { gt: t.data_ordine } }] },
    select: { id: true },
  });
  if (!ag) throw new ConflictException("Il cliente non ha un'agenzia con questo fornitore alla data dell'ordine: aggiungila in Clienti o dal documento");
}

/** D-262 §19: completa la fotografia della pratica (§4.2.8, D-176) quando il documento è stato abbinato
 *  prima della lettura e la lettura finisce dopo. Copia le righe lette sul documento della pratica legato al
 *  file (`arrivo_id`); niente se il file non è legato a un documento, il tipo non ha righe, la fotografia
 *  c'è già o non ci sono righe lette. */
export async function copiaRigheFotografia(tx: Tx, arrivoId: bigint): Promise<void> {
  const doc = await tx.ordini_fornitore_documenti.findFirst({ where: { arrivo_id: arrivoId }, select: { id: true, testata_id: true, tipo: true } });
  if (!doc) return;
  const fase = faseDi(doc.tipo as TipoDocumento);
  if (!fase) return;
  if (await tx.ordini_fornitore_righe.count({ where: { documento_id: doc.id } })) return; // già fotografato
  const letto = await lettoDaCampi(tx, arrivoId);
  if (!letto.righe.length) return;
  await tx.ordini_fornitore_righe.createMany({
    data: letto.righe.map((r, i) => ({
      testata_id: doc.testata_id, documento_id: doc.id, fase, numero_riga: i + 1,
      codice: r.codice, descrizione: r.descrizione, quantita: r.quantita, prezzo_unitario: r.prezzo,
      importo: r.importo != null ? r2(r.importo) : (r.quantita != null && r.prezzo != null ? r2(r.quantita * r.prezzo * fattoreSconto(r)) : null),
      spesa: r.spesa ?? false, // D-183: la riga di spesa si copia come spesa
    })),
  });
}

/** Registra un documento nella pratica già bloccata (D-60 §19): un posto solo per la registrazione a mano e
 *  l'abbinamento di un file in coda. Fattura e nota di credito con le regole di F2-A3 (numero unico, importo, storno);
 *  l'ordine con numero unico per fornitore; gli altri tipi solo tracciati. Evento documento.create. */
async function registra(tx: Tx, fid: bigint, pid: bigint, b: NuovoDocumento, ctx: Contesto) {
  if ((fiscale(b.tipo) || b.tipo === 'ordine') && (!b.numero || !b.data)) throw new BadRequestException(`${nomeDi(b.tipo)}: numero e data sono obbligatori`);
  if (b.tipo !== 'nota_credito' && b.fattura_id) throw new BadRequestException('Solo la nota di credito storna una fattura');
  const numero = (b.numero ?? '').slice(0, 50), data = b.data ?? giornoRoma(new Date()); // tronca al campo DB (VarChar 50), V12
  await richiediAgenzia(tx, pid); // D-137: pratica già aperta → agenzia alla data del suo ordine
  const fattura_id = b.fattura_id ? BigInt(b.fattura_id) : null;
  const storno_totale = b.storno_totale ?? false;
  await controllaNumero(tx, fid, pid, b.tipo, numero, data);
  // D-123/U11: la stessa fattura o nota di credito su un'altra pratica solo con la conferma multi-ordine (precisa D-54)
  if (fiscale(b.tipo) && !b.multi_ordine) {
    const altra = await tx.ordini_fornitore_documenti.findFirst({
      where: { tipo: b.tipo, numero, testata: { mandante_id: fid }, testata_id: { not: pid } },
      select: { testata: { select: { numero_ordine: true } } },
    });
    if (altra) throw new ConflictException(`${nomeDi(b.tipo)} ${numero} è già registrata in ${altra.testata.numero_ordine}: se è una ${nomeDi(b.tipo).toLowerCase()} su più ordini conferma`);
  }
  const importo = await importoValido(tx, pid, { tipo: b.tipo, importo: b.importo, storno_totale, fattura_id });
  // D-174: più conferme/proforme sulla stessa pratica. La prima non ha ruolo; le successive sono
  // «parziale» (si sommano) o «sostituisce» (revisione: le precedenti restano superate e non contano).
  // Se il ruolo non è scelto (abbinamento a mano), il server applica la proposta.
  let ruolo: 'parziale' | 'sostituisce' | null = null, supera: bigint[] = [];
  if (b.tipo === 'conferma' || b.tipo === 'proforma') {
    const validi = await tx.ordini_fornitore_documenti.findMany({
      where: { testata_id: pid, tipo: { in: ['conferma', 'proforma'] }, superato_da: null },
      select: { id: true, importo: true },
    });
    const ordine = Number((await tx.ordini_fornitore_documenti.aggregate({ where: { testata_id: pid, tipo: 'ordine' }, _sum: { importo: true } }))._sum.importo ?? 0);
    const v = validi.map((x) => ({ id: x.id, importo: Number(x.importo) }));
    if (b.ruolo) {
      ruolo = b.ruolo;
      supera = b.ruolo === 'sostituisce' ? superatiConferma(Number(importo), ordine, v) : [];
    } else {
      const sugg = ruoloConferma(Number(importo), ordine, v);
      ruolo = sugg.ruolo;
      supera = sugg.supera;
    }
  }
  let arrivo_id: bigint | null = null;
  if (b.arrivo_id) {
    arrivo_id = BigInt(b.arrivo_id);
    await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${arrivo_id} FOR UPDATE`;
    const a = await tx.documenti_in_arrivo.findUnique({ where: { id: arrivo_id } });
    if (!a) throw new NotFoundException('File non trovato');
    // solo un file in coda o letto da controllare: uno già abbinato, scartato o in lettura non si riusa (D-54)
    // A4-01: anche da `errore` si può abbinare a mano (dati inseriti qui, lettura non riuscita)
    if (a.stato !== 'in_coda' && a.stato !== 'da_controllare' && a.stato !== 'errore') throw new ConflictException('Il file non è più in coda: è già abbinato, scartato o in lettura');
    // il PDF di un bollettino resta suo: non diventa anche il documento di una pratica (D-54, D-74)
    if (a.abbinato_bollettino_id) throw new ConflictException('Il file è il PDF di un bollettino');
    // D-262 §19: un file già abbinato a una pratica non si riusa (con lo stato in coda il solo controllo
    // dello stato non basta più: il file resta in coda finché la lettura non finisce)
    if (a.abbinato_pratica_id) throw new ConflictException('Il file è già abbinato a un\'altra pratica');
    // D-262 §19: un file non ancora letto non si abbina in silenzio: resta in coda, la lettura finisce dopo
    // (lettura.ts salva lo chiude «abbinato» e completa la fotografia). Da `da_controllare` o `errore` si abbina.
    await tx.documenti_in_arrivo.update({ where: { id: arrivo_id }, data: { abbinato_pratica_id: pid, tipo: b.tipo, utente_id: ctx.utente_id ?? a.utente_id, ...(a.stato !== 'in_coda' ? { stato: 'abbinato', controllato_il: new Date() } : {}) } });
    if (a.stato === 'errore') await chiudiAnomalia(tx, 'lettura', 'lettura.fallita', String(arrivo_id));
  }
  const d = await tx.ordini_fornitore_documenti.create({
    data: { testata_id: pid, tipo: b.tipo, numero, data: new Date(data), importo, storno_totale, fattura_id, arrivo_id, note: b.note, ruolo, primo_documento_conferma: b.primo_documento_conferma ?? null },
  });
  // D-176: copia le righe lette del file nella fotografia della pratica (§4.2.8). Senza, il confronto
  // della proposta vede la pratica senza righe e segnala ogni articolo come assente (caso PR102813).
  if (arrivo_id) await copiaRigheFotografia(tx, arrivo_id);
  // D-174: «sostituisce» — le conferme/proforme precedenti restano in archivio, superate, e non contano
  if (supera.length) await tx.ordini_fornitore_documenti.updateMany({ where: { id: { in: supera } }, data: { superato_da: d.id } });
  await logEvent(tx, { tipo: 'documento', azione: 'create', entita: 'documento', entita_id: d.id, esito: 'successo', dettaglio: { ...perEvento(d), arrivo_id: arrivo_id ? String(arrivo_id) : null, ...(ruolo ? { ruolo, superati: supera.map(String) } : {}) } }, ctx);
  return d;
}

/** D-159: un'agenzia del vecchio CRM ancora da confermare non vale da sola: l'apertura della pratica
 *  risponde 409 con il codice `agenzia_da_confermare` e i dati dell'agenzia (per il riquadro «Usa questa /
 *  Configura»), così il documento la conferma o la configura prima di usarla. */
function agenziaDaConfermare(ag: {
  id: bigint; subagente_id: bigint | null; mandante_id: bigint; codice_cliente_fornitore: string | null; sconto: Prisma.Decimal;
  pct_subagente: Prisma.Decimal | null; regola_mensile: string | null; valido_dal: Date; valido_al: Date | null;
  subagente: { soggetto: { ragione_sociale: string; cognome: string | null; nome: string | null } } | null;
}) {
  throw new ConflictException({
    code: 'agenzia_da_confermare',
    message: 'Questa agenzia viene dal vecchio CRM: confermala o configurala prima di aprire la pratica.',
    agenzia: {
      id: String(ag.id),
      subagente_id: ag.subagente_id === null ? null : String(ag.subagente_id),
      subagente: ag.subagente ? nomeAgente(ag.subagente.soggetto) : null, // D-225: nome dal soggetto
      subagente_codice: null,
      mandante_id: String(ag.mandante_id),
      fornitore: null,
      codice_cliente_fornitore: ag.codice_cliente_fornitore,
      sconto: Number(ag.sconto),
      pct_subagente: ag.pct_subagente === null ? null : Number(ag.pct_subagente),
      regola_mensile: ag.regola_mensile,
      valido_dal: iso(ag.valido_dal),
      valido_al: ag.valido_al ? iso(ag.valido_al) : null,
      da_confermare: true,
    },
  });
}

/** D-162: il fornitore non ha uno scaglione per lo sconto dell'agenzia alla data dell'ordine: senza, la provvigione
 *  sarebbe zero. 409 con il codice `scaglione_mancante` e i dati per la finestra delle percentuali dentro
 *  «Apri la pratica» (stessa idea dell'agenzia da confermare, D-159). */
function scaglioneMancante(f: { mandante_id: bigint; fornitore: string; sconto: number; data: string; ha_percentuali: boolean }) {
  throw new ConflictException({
    code: 'scaglione_mancante',
    message: `${f.fornitore} non ha ancora le percentuali delle provvigioni valide al ${dataIt(f.data)} (sconto ${f.sconto} %): senza, la provvigione sarebbe zero.`,
    scaglione: {
      mandante_id: String(f.mandante_id),
      fornitore: f.fornitore,
      sconto: f.sconto,
      data: f.data,
      ha_percentuali: f.ha_percentuali,
    },
  });
}

/** Pratica nuova dal primo ordine (D-60): numero OF/AAAA/NNN, AAAA = anno dell'ordine, NNN = il più alto dell'anno + 1.
 *  Il blocco consultivo fa passare una alla volta le pratiche nuove: niente numeri doppi. Cliente e fornitore con la
 *  versione corrente (D-46). Evento crud.create. */
async function nuovaPratica(tx: Tx, b: AbbinaDocumento, ctx: Contesto) {
  if (!b.cliente_id || !b.mandante_id) throw new BadRequestException('Per aprire una pratica servono cliente e fornitore');
  if (!b.numero || !b.data) throw new BadRequestException('Ordine: numero e data sono obbligatori');
  const fid = BigInt(b.mandante_id), cid = BigInt(b.cliente_id);
  await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${fid} FOR UPDATE`;
  const [f, c] = await Promise.all([
    tx.mandanti.findUnique({ where: { id: fid }, include: { cliente: { include: { soggetto: { select: { ragione_sociale: true, piva_paese: true, piva_numero: true, indirizzo: true } } } } } }),
    tx.clienti.findUnique({ where: { id: cid }, select: { soggetto: { select: { ragione_sociale: true, piva_paese: true, piva_numero: true, indirizzo: true } } } }),
  ]);
  if (!f) throw new BadRequestException('Mandante non trovato');
  if (!c) throw new BadRequestException('Cliente non trovato');
  // D-243 §19: mandante non abilitato (non in `mandanti` o disattivato) → non si apre la pratica (V12: ricontrollato qui, mai dal browser)
  if (!(await mandanteAbilitato(tx, fid))) {
    throw new ConflictException(`Cliente non abilitato come mandante: aggiungilo in Mandanti prima di creare la pratica`);
  }
  // l'agenzia cliente × fornitore alla data dell'ordine dà il subagente e l'agente (D-60): senza, la pratica non si apre
  const ag = await tx.interscambio.findFirst({
    where: { cliente_id: cid, mandante_id: fid, valido_dal: { lte: new Date(b.data) }, OR: [{ valido_al: null }, { valido_al: { gt: new Date(b.data) } }] },
    select: {
      id: true, subagente_id: true, mandante_id: true, codice_cliente_fornitore: true, sconto: true,
      pct_subagente: true, regola_mensile: true, valido_dal: true, valido_al: true, da_confermare: true,
      subagente: { select: { soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } },
    },
  });
  if (!ag) throw new ConflictException("Il cliente non ha un'agenzia con questo fornitore alla data dell'ordine");
  if (ag.da_confermare) agenziaDaConfermare(ag); // D-159: dal vecchio CRM, da confermare prima dell'uso
  // D-87: serve anche lo scaglione del fornitore per lo sconto dell'agenzia, altrimenti la provvigione sarebbe 0% in silenzio
  const sc = await tx.provvigioni_scaglioni.findFirst({
    where: { mandante_id: fid, sconto_min: { lte: ag.sconto }, valido_dal: { lte: new Date(b.data) } },
    select: { id: true },
  });
  if (!sc) {
    // D-162: 409 con i dati per configurare le percentuali lì, invece di rimandare in Fornitori
    const haPercentuali = !!(await tx.provvigioni_scaglioni.findFirst({ where: { mandante_id: fid }, select: { id: true } }));
    scaglioneMancante({ mandante_id: fid, fornitore: f.cliente.soggetto?.ragione_sociale ?? 'Il mandante', sconto: Number(ag.sconto), data: b.data, ha_percentuali: haPercentuali });
  }
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ordini_fornitore_testata.numero_ordine'))`;
  const anno = b.data.slice(0, 4);
  const [m] = await tx.$queryRaw<{ n: number | null }[]>`
    SELECT max(substring(numero_ordine FROM ${'^OF/' + anno + '/(\\d+)$'})::int) AS n FROM ordini_fornitore_testata WHERE numero_ordine LIKE ${'OF/' + anno + '/%'}`;
  const numero_ordine = `OF/${anno}/${String((m.n ?? 0) + 1).padStart(3, '0')}`;
  // D-169: la pratica è marchiata col numero d'ordine del fornitore (b.numero, per l'ordine); la coppia
  // fornitore + numero è unica, mai il numero da solo (due fornitori possono avere la stessa numerazione)
  if (b.numero) {
    const gia = await tx.ordini_fornitore_testata.findFirst({ where: { mandante_id: fid, numero_ordine_fornitore: b.numero }, select: { id: true } });
    if (gia) throw new ConflictException(`Il fornitore ha già una pratica per l'ordine ${b.numero}`);
  }
  const t = await tx.ordini_fornitore_testata.create({ data: {
    mandante_id: fid, cliente_id: cid,
    // D-224 §19: fotografia leggera del cliente e del mandante alla creazione della pratica
    mandante_ragione_sociale: f.cliente.soggetto?.ragione_sociale ?? '',
    mandante_piva_paese: f.cliente.soggetto?.piva_paese ?? null,
    mandante_piva_numero: f.cliente.soggetto?.piva_numero ?? null,
    mandante_indirizzo: f.cliente.soggetto?.indirizzo ?? null,
    cliente_ragione_sociale: c.soggetto?.ragione_sociale ?? '',
    cliente_piva_paese: c.soggetto?.piva_paese ?? null,
    cliente_piva_numero: c.soggetto?.piva_numero ?? null,
    cliente_indirizzo: c.soggetto?.indirizzo ?? null,
    numero_ordine, numero_ordine_fornitore: b.numero ?? null, data_ordine: new Date(b.data), importo_merce: b.importo ?? null,
  } });
  await logEvent(tx, {
    tipo: 'crud', azione: 'create', entita: 'pratica', entita_id: t.id, esito: 'successo',
    dettaglio: { etichetta: numero_ordine, cliente_id: String(cid), mandante_id: String(fid), ordine: b.numero, data: b.data },
  }, ctx);
  return { fid, pid: t.id };
}

@Controller('documenti')
export class DocumentiAbbinaController {
  constructor(private readonly db: PrismaService) {}

  /** Abbinamento a mano di un file in coda (D-60 §19, §7.9): tipo e pratica li sceglie la persona, anche contro i
   *  suggerimenti della lettura. Un ordine senza pratica apre la pratica; fattura e nota di credito passano dalle
   *  regole di F2-A3. Una transazione; poi il file va nella cartella della pratica. Blocchi: fornitore → pratica → file. */
  @Post(':id/abbina')
  @Richiede('provvigioni.modifica')
  async abbina(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: AbbinaDocumento) {
    const ctx = contesto(req);
    const r = await this.db.$transaction(async (tx) => {
      let fid: bigint, pid: bigint;
      if (b.pratica_id) {
        fid = await bloccaFornitore(tx, b.pratica_id);
        pid = BigInt(b.pratica_id);
        await bloccaPratiche(tx, [pid]);
      } else if (b.tipo === 'ordine') {
        ({ fid, pid } = await nuovaPratica(tx, b, ctx));
      } else throw new BadRequestException('Scegli la pratica: solo un ordine apre una pratica nuova');
      // «Prendi dalla coda» (D-186 §19): il browser manda solo documento e pratica; il server ricava i dati
      // dal file letto e ricontrolla che fornitore (e cliente, se riconosciuto) coincidano con la pratica (V12).
      let corpo: NuovoDocumento = b;
      if (!b.tipo) {
        // V13: il documento si blocca prima di leggerlo, così fornitore e cliente non cambiano durante la lettura
        await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${BigInt(id)} FOR UPDATE`;
        const letto = await lettoDaCampi(tx, BigInt(id));
        const t = await tx.ordini_fornitore_testata.findUniqueOrThrow({ where: { id: pid }, select: { mandante_id: true, cliente_id: true } });
        if (letto.mandante_id != null && letto.mandante_id !== t.mandante_id) throw new BadRequestException('Il documento è di un altro fornitore');
        if (letto.cliente_id != null && BigInt(letto.cliente_id) !== t.cliente_id) throw new BadRequestException('Il documento è di un altro cliente');
        if (!letto.tipo || !(TIPI_DOCUMENTO as readonly string[]).includes(letto.tipo)) throw new BadRequestException('Il documento non è stato letto: aprilo in Documenti per scegliere tipo e dati a mano');
        corpo = { ...b, tipo: letto.tipo as TipoDocumento, numero: letto.numero ?? '', data: letto.data ?? undefined, importo: letto.importo ?? undefined };
      }
      const d = await registra(tx, fid, pid, { ...corpo, arrivo_id: id }, ctx);
      // D-164: fornitore e cliente scelti a mano si imparano per i documenti successivi
      await imparaAlias(tx, BigInt(id), 'mandante', fid, ctx.utente_id);
      if (b.cliente_id) await imparaAlias(tx, BigInt(id), 'cliente', BigInt(b.cliente_id), ctx.utente_id);
      const ev = await logEvent(tx, {
        tipo: 'documento', azione: 'match', entita: 'documento', entita_id: d.id, esito: 'successo',
        dettaglio: { etichetta: `${nomeDi(d.tipo)} ${d.numero}`.trim(), documento_id: String(d.id), arrivo_id: String(id), pratica_id: String(pid), tipo: d.tipo, pratica_nuova: !b.pratica_id },
      }, ctx);
      return { documento_id: String(d.id), registro_id: String(ev.id), ...(await documentiPratica(await aggiornaPratica(tx, pid, ctx, `${nomeDi(d.tipo)} ${d.numero}`.trim()), tx)) };
    });
    await archiviaDopo(this.db, BigInt(id));
    return r;
  }

  /** D-204: un ordine/conferma/proforma aggiornato sostituisce quello registrato nella pratica (stesso
   *  numero e fornitore). Una transazione (V13) con fornitore e pratica bloccati: il documento prende
   *  dati, righe e file nuovi; il file vecchio resta collegato alla pratica (non si cancella) e il cambio
   *  finisce nel registro con prima/dopo e motivo. Rifiuto se la pratica è in un periodo chiuso (D-183). */
  @Post(':id/sostituisci')
  @HttpCode(200)
  @Richiede('provvigioni.modifica')
  async sostituisci(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: SostituisciDocumento) {
    const ctx = contesto(req);
    const did = BigInt(id);
    const motivo = b.motivo.trim();
    if (!motivo) throw new BadRequestException('Scrivi il motivo della sostituzione');
    const r = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM documenti_in_arrivo WHERE id = ${did} FOR UPDATE`;
      const a = await tx.documenti_in_arrivo.findUnique({ where: { id: did } });
      if (!a) throw new NotFoundException('Documento non trovato');
      if (a.stato !== 'da_controllare' && a.stato !== 'errore') throw new ConflictException('Il documento non è più da controllare');
      const letto = await lettoDaCampi(tx, did);
      const tipo = letto.tipo;
      if (tipo !== 'ordine' && tipo !== 'conferma' && tipo !== 'proforma') throw new BadRequestException('La sostituzione vale solo per ordine, conferma e proforma');
      if (letto.mandante_id == null || !letto.numero) throw new BadRequestException('Servono fornitore e numero letti per sostituire il documento');
      // D-204/D-34: i candidati aperti (pratica non chiusa) col numero e il fornitore, dal più vicino per
      // data. Più di uno = numero riusato e nessuno chiuso: ambiguo, si abbina a mano.
      const candidati = await candidatiDoppio(tx, letto, tipo);
      if (candidati.length === 0) throw new NotFoundException(`Non c'è un ${nomeDi(tipo).toLowerCase()} ${letto.numero} registrato da sostituire`);
      if (candidati.length > 1) throw new ConflictException('Più documenti con questo numero: abbina a mano');
      const esistente = await tx.ordini_fornitore_documenti.findUniqueOrThrow({
        where: { id: BigInt(candidati[0].documento_id) },
        select: { id: true, testata_id: true, data: true, importo: true, arrivo_id: true, numero: true },
      });
      const pid = esistente.testata_id;
      const fid = letto.mandante_id;
      await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${fid} FOR UPDATE`;
      await bloccaPratiche(tx, [pid]);
      // D-183: pratica con un documento congelato o in una liquidazione chiusa: non si sostituisce più
      const chiusa = await tx.ordini_fornitore_documenti.findFirst({
        where: { testata_id: pid, OR: [{ congelato_il: { not: null } }, { liquidazione_id: { not: null } }] },
        select: { id: true },
      });
      if (chiusa) throw new ConflictException('La pratica è in un periodo chiuso: il documento non si sostituisce più');
      const dataNuova = letto.data ?? iso(esistente.data);
      const importoNuovo = letto.importo ?? Number(r2(letto.righe.reduce((s, r) => s + (r.importo ?? 0), 0)));
      const prima = { data: iso(esistente.data), importo: Number(esistente.importo), arrivo_id: esistente.arrivo_id ? String(esistente.arrivo_id) : null };
      await tx.ordini_fornitore_documenti.update({ where: { id: esistente.id }, data: { data: new Date(dataNuova), importo: importoNuovo, arrivo_id: did } });
      const fase = faseDi(tipo as TipoDocumento);
      if (fase) {
        await tx.ordini_fornitore_righe.deleteMany({ where: { documento_id: esistente.id } });
        if (letto.righe.length) {
          await tx.ordini_fornitore_righe.createMany({
            data: letto.righe.map((r, i) => ({
              testata_id: pid, documento_id: esistente.id, fase, numero_riga: i + 1,
              codice: r.codice, descrizione: r.descrizione, quantita: r.quantita, prezzo_unitario: r.prezzo,
              importo: r.importo != null ? r2(r.importo) : (r.quantita != null && r.prezzo != null ? r2(r.quantita * r.prezzo * fattoreSconto(r)) : null),
              spesa: r.spesa ?? false,
            })),
          });
        }
      }
      // il file nuovo si chiude come registrato; quello vecchio resta legato alla pratica (storico, D-204)
      await tx.documenti_in_arrivo.update({ where: { id: did }, data: { stato: 'abbinato', tipo, abbinato_pratica_id: pid, controllato_il: new Date(), utente_id: ctx.utente_id ?? a.utente_id } });
      if (a.stato === 'errore') await chiudiAnomalia(tx, 'lettura', 'lettura.fallita', String(did));
      await logEvent(tx, {
        tipo: 'documento', azione: 'update', entita: 'documento', entita_id: esistente.id, esito: 'successo',
        dettaglio: {
          etichetta: `${esistente.numero} · ${nomeDi(tipo)}`, documento_id: String(esistente.id), pratica_id: String(pid),
          tipo, numero: esistente.numero, sostituito: true, motivo,
          prima, dopo: { data: dataNuova, importo: importoNuovo, arrivo_id: String(did) },
        },
      }, ctx);
      return { documento_id: String(esistente.id), ...(await documentiPratica(await aggiornaPratica(tx, pid, ctx, `${nomeDi(tipo)} ${esistente.numero} aggiornata`), tx)) };
    });
    await archiviaDopo(this.db, did);
    return r;
  }
}

/* ---------- Correzione della quota del subagente (§4.2.7.2, D-27, §8.1) ---------- */

/** Blocca il fornitore (serializza con la chiusura del trimestre, D-51), poi la riga del documento, e
 *  ricontrolla che sia fiscale e non ancora liquidato. Si corregge solo a trimestre aperto (§4.2.7.2). */
async function bloccaDocumento(tx: Tx, id: number) {
  const t = await tx.ordini_fornitore_documenti.findUnique({ where: { id: BigInt(id) }, select: { testata_id: true } });
  if (!t) throw new NotFoundException('Documento non trovato');
  await bloccaFornitore(tx, Number(t.testata_id));
  await tx.$queryRaw`SELECT id FROM ordini_fornitore_documenti WHERE id = ${BigInt(id)} FOR UPDATE`;
  const d = await tx.ordini_fornitore_documenti.findUnique({ where: { id: BigInt(id) }, include: { correzione: true, testata: { select: { cliente_id: true, mandante_id: true, data_ordine: true } } } });
  if (!d) throw new NotFoundException('Documento non trovato');
  if (!fiscale(d.tipo)) throw new BadRequestException(`${nomeDi(d.tipo)} ${d.numero} non dà provvigioni al subagente`);
  // già pagato al subagente: il trimestre è chiuso, si corregge con una nota di credito (D-11)
  if (d.liquidazione_id) throw new ConflictException(`${nomeDi(d.tipo)} ${d.numero} già liquidata al subagente: non si modifica, registra una nota di credito`);
  // D-183: congelato (bollettino verificato o liquidazione chiusa) → non si tocca la quota
  if (d.congelato_il) throw new ConflictException(`${nomeDi(d.tipo)} ${d.numero} è in un periodo chiuso: la quota non si cambia, si corregge con una nota di credito`);
  return d;
}

/** Nome del subagente che segue il cliente alla data del documento, per l'etichetta dell'evento (D-35). */
async function nomeSubagente(tx: Tx, testata: { cliente_id: bigint; mandante_id: bigint }, data: Date) {
  const a = await tx.interscambio.findFirst({
    where: { cliente_id: testata.cliente_id, mandante_id: testata.mandante_id, valido_dal: { lte: data }, OR: [{ valido_al: null }, { valido_al: { gt: data } }] },
    select: { subagente: { select: { soggetto: { select: { ragione_sociale: true, cognome: true, nome: true } } } } },
  });
  return a?.subagente ? nomeAgente(a.subagente.soggetto) : ''; // D-225: nome dal soggetto
}

@Controller('documenti-fiscali')
export class DocumentiFiscaliController {
  constructor(private readonly db: PrismaService) {}

  /** Salva (o aggiorna) la correzione della quota del subagente. Valore: % per pct, € per importo,
   *  zero per nessuna; motivo obbligatorio. Risponde con la correzione salvata (V12). */
  @Put(':id/correzione')
  @Richiede('provvigioni.modifica')
  async correggi(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: Correzione) {
    const ctx = contesto(req);
    const motivo = b.motivo.trim();
    if (!motivo) throw new BadRequestException('Scrivi il motivo della correzione');
    let valore: Prisma.Decimal;
    if (b.tipo === 'nessuna') {
      valore = new Dec(0);
    } else {
      if (b.valore === undefined || Number.isNaN(b.valore)) throw new BadRequestException(b.tipo === 'pct' ? 'Indica una percentuale fra 0 e 100' : 'Indica un importo in euro');
      valore = r2(b.valore);
      if (b.tipo === 'pct' && (valore.lt(0) || valore.gt(100))) throw new BadRequestException('Indica una percentuale fra 0 e 100');
      if (b.tipo === 'importo' && (valore.lte(0) || valore.gt(9_999_999_999.99))) throw new BadRequestException('Indica un importo positivo');
    }
    return this.db.$transaction(async (tx) => {
      const d = await bloccaDocumento(tx, id);
      // senza subagente la provvigione è tutta di Decobrands: non c'è quota del subagente da correggere
      // (D-146: l'agenzia vale alla data dell'ordine della pratica, come nel motore)
      const ag = await tx.interscambio.findFirst({
        where: { cliente_id: d.testata.cliente_id, mandante_id: d.testata.mandante_id, valido_dal: { lte: d.testata.data_ordine }, OR: [{ valido_al: null }, { valido_al: { gt: d.testata.data_ordine } }] },
        select: { subagente_id: true },
      });
      if (ag && ag.subagente_id == null) throw new BadRequestException('Senza subagente la provvigione è tutta di Decobrands: non c\'è una quota da correggere');
      const nomeSub = await nomeSubagente(tx, d.testata, d.data);
      const dopo = { tipo: b.tipo, valore: Number(valore), motivo };
      const c = d.correzione
        ? await tx.provvigioni_correzioni.update({ where: { id: d.correzione.id }, data: { tipo: b.tipo, valore, motivo, creato_da: ctx.utente_id ?? null } })
        : await tx.provvigioni_correzioni.create({ data: { documento_id: d.id, tipo: b.tipo, valore, motivo, creato_da: ctx.utente_id ?? null } });
      await logEvent(tx, {
        tipo: 'crud', azione: d.correzione ? 'update' : 'create', entita: 'correzione', entita_id: c.id, esito: 'successo',
        dettaglio: {
          etichetta: `${d.numero} · ${nomeSub}`, documento_id: String(d.id),
          prima: d.correzione ? { tipo: d.correzione.tipo, valore: Number(d.correzione.valore), motivo: d.correzione.motivo } : null,
          dopo,
        },
      }, ctx);
      return { documento_id: String(d.id), tipo: b.tipo, valore: Number(valore), motivo, creato_da: c.creato_da ? String(c.creato_da) : null, creato_il: c.creato_il.toISOString() };
    });
  }

  /** Toglie la correzione: torna a valere la regola dell'agenzia o la percentuale dello scaglione. */
  @Delete(':id/correzione')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async togli(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    const ctx = contesto(req);
    await this.db.$transaction(async (tx) => {
      const d = await bloccaDocumento(tx, id);
      if (!d.correzione) return; // niente da togliere
      const nomeSub = await nomeSubagente(tx, d.testata, d.data);
      const correzione = d.correzione;
      await tx.provvigioni_correzioni.delete({ where: { id: correzione.id } });
      await logEvent(tx, {
        tipo: 'crud', azione: 'delete', entita: 'correzione', entita_id: correzione.id, esito: 'successo',
        dettaglio: { etichetta: `${d.numero} · ${nomeSub}`, documento_id: String(d.id), tipo: correzione.tipo, valore: Number(correzione.valore), motivo: correzione.motivo },
      }, ctx);
    });
  }

  /** Salva lo sconto per pagamento anticipato a mano (D-265): importo (€ da togliere) o base (€ che resta),
   *  motivo obbligatorio. Solo fatture non congelate né liquidate. Ricalcola (V12) e registra (D-31). */
  @Put(':id/sconto-anticipato')
  @Richiede('provvigioni.modifica')
  async scontoAnticipato(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() b: ScontoAnticipato) {
    const ctx = contesto(req);
    const motivo = b.motivo.trim();
    if (!motivo) throw new BadRequestException('Scrivi il motivo dello sconto');
    return this.db.$transaction(async (tx) => {
      const d = await bloccaDocumento(tx, id);
      if (d.tipo !== 'fattura') throw new BadRequestException('Solo le fatture hanno uno sconto per pagamento anticipato');
      const fattura = new Dec((d.calcolo as CalcoloDocumento | null)?.base ?? d.importo); // baseDoc: netto − spese escluse
      let sconto: Prisma.Decimal;
      if (b.tipo === 'base') {
        if (b.valore === undefined || Number.isNaN(b.valore)) throw new BadRequestException('Indica la base della provvigione');
        const base = r2(b.valore);
        if (base.lte(0) || base.gt(fattura)) throw new BadRequestException('La base deve essere maggiore di zero e non superare la fattura');
        sconto = r2(fattura.minus(base));
      } else {
        if (b.valore === undefined || Number.isNaN(b.valore)) throw new BadRequestException('Indica l\'importo dello sconto');
        sconto = r2(b.valore);
        if (sconto.lt(0) || sconto.gte(fattura)) throw new BadRequestException('Lo sconto deve essere maggiore o uguale a zero e minore della fattura');
      }
      const prima = d.sconto_anticipato != null ? Number(d.sconto_anticipato) : null;
      await tx.ordini_fornitore_documenti.update({ where: { id: d.id }, data: { sconto_anticipato: sconto, sconto_anticipato_motivo: motivo } });
      await logEvent(tx, {
        tipo: 'crud', azione: prima == null ? 'create' : 'update', entita: 'sconto_anticipato', entita_id: d.id, esito: 'successo',
        dettaglio: {
          etichetta: `${d.numero} · Fattura`, documento_id: String(d.id),
          prima: prima == null ? null : { sconto_anticipato: prima, motivo: d.sconto_anticipato_motivo },
          dopo: { sconto_anticipato: Number(sconto), motivo },
        },
      }, ctx);
      return { documento_id: String(d.id), sconto_anticipato: Number(sconto), motivo };
    });
  }
}
