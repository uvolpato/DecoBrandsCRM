import { ServiceUnavailableException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

// Conversione in PDF con LibreOffice (§11): l'esportazione della liquidazione e dell'Analisi la usano
// per il proprio .xlsx; il caricamento dei documenti (D-250) la usa per gli Excel arrivati. Un solo
// punto di verità: soffice si lancia qui, con argomenti separati (mai una stringa di shell col nome
// del file) e in una cartella temporanea dei dati, non in /tmp di sistema.

const execFileAsync = promisify(execFile);

/** `SOFFICE`, poi LibreOffice in Program Files su Windows, poi il comando nel PATH. */
export function percorsoSoffice() {
  if (process.env.SOFFICE) return process.env.SOFFICE;
  if (process.platform === 'win32' && existsSync('C:\\Program Files\\LibreOffice\\program\\soffice.com')) return 'C:\\Program Files\\LibreOffice\\program\\soffice.com';
  return process.platform === 'win32' ? 'soffice.com' : 'soffice';
}

/** Vero se il binario c'è: le prove del PDF si saltano su una macchina senza LibreOffice. */
export function sofficeDisponibile() {
  const p = percorsoSoffice();
  if (p.includes('/') || p.includes('\\')) return existsSync(p);
  return (process.env.PATH ?? '').split(delimiter).some((d) => existsSync(join(d, p)));
}

const radice = () => {
  const r = process.env.DOCUMENTI_DIR;
  if (!r) throw new Error('DOCUMENTI_DIR non definita in .env');
  return r;
};

/** Una cartella temporanea sotto DOCUMENTI_DIR, tolta a fine conversione. */
const conCartella = async <T>(f: (dir: string) => Promise<T>): Promise<T> => {
  await mkdir(radice(), { recursive: true }); // DOCUMENTI_DIR può non esserci ancora al primo file
  const dir = await mkdtemp(join(radice(), '.conv-'));
  try {
    return await f(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** Lancia soffice per convertire `file` in PDF nella stessa cartella `dir`. Il profilo sta **dentro la
 *  cartella** (e sparisce con lei): niente stato condiviso fra due conversioni, che con lo stesso
 *  UserInstallation si bloccano a vicenda e la seconda fallisce (D-248: più utenti caricano insieme,
 *  oppure un Excel e un'esportazione insieme). Costa un profilo nuovo a ogni conversione (qualche
 *  secondo in più), ma ogni conversione è isolata. */
async function soffice(file: string, dir: string): Promise<void> {
  const profilo = pathToFileURL(join(dir, 'profilo')).href;
  try {
    await execFileAsync(percorsoSoffice(), [
      '-env:UserInstallation=' + profilo, '--headless', '--norestore', '--nolockcheck', '--convert-to', 'pdf', '--outdir', dir, file,
    ], { timeout: 120_000, windowsHide: true });
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { killed?: boolean; stderr?: string };
    if (err.code === 'ENOENT') throw new ServiceUnavailableException('Per il PDF serve LibreOffice sul server: installalo o imposta SOFFICE');
    throw new Error('LibreOffice non è riuscito a convertire in PDF'
      + (err.killed ? ' (tempo scaduto)' : '') + (err.stderr ? ': ' + err.stderr.slice(0, 300) : ''));
  }
}

/** Converte un buffer .xlsx già impaginato in PDF (l'esportazione lo costruisce con l'orientamento giusto). */
export function convertiPdf(dati: Buffer): Promise<Buffer> {
  return conCartella(async (dir) => {
    await writeFile(join(dir, 'documento.xlsx'), dati);
    await soffice(join(dir, 'documento.xlsx'), dir);
    return readFile(join(dir, 'documento.pdf'));
  });
}

/** Converte un Excel arrivato (xlsx o xls) in PDF (D-250 §19): prima mette il foglio in orizzontale
 *  «adatta alla larghezza», altrimenti un foglio largo si spacca in decine di pagine verticali.
 *  shortcut: ExcelJS legge solo .xlsx, quindi il .xls si converte com'è (LibreOffice lo legge nativo). */
export function excelInPdf(dati: Buffer, est: string): Promise<Buffer> {
  return conCartella(async (dir) => {
    const nome = est === 'xls' ? 'documento.xls' : 'documento.xlsx';
    let pronto = dati;
    if (est !== 'xls') {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(dati as unknown as ArrayBuffer); // ExcelJS vuole un ArrayBuffer (come nelle prove)
      for (const ws of wb.worksheets) {
        ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
      }
      pronto = Buffer.from(await wb.xlsx.writeBuffer());
    }
    await writeFile(join(dir, nome), pronto);
    await soffice(join(dir, nome), dir);
    return readFile(join(dir, 'documento.pdf'));
  });
}
