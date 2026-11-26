import { BadGatewayException, ConflictException, Controller, HttpCode, Injectable, Logger, OnModuleDestroy, OnModuleInit, Post, Req } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { type Prisma, type PrismaClient } from '@prisma/client';
import type { Request } from 'express';
import { Pool } from 'pg';
import { Richiede, contesto } from './accesso';
import { integraConfig } from './impostazioni';
import { PrismaService } from './prisma.service';
import { apriAnomalia, chiudiAnomalia } from './registro';
import { pivaDivisa, pivaNumeroValida } from './soggetti';

// Sincronizzazione delle anagrafiche dal database ponte di Integra (F1-A4, §4.5, D-32, D-46, D-230).
// Il CRM non si collega mai a Integra: legge solo le viste dello schema `public`, in sola lettura,
// con SELECT parametriche. Tutto si calcola e si scrive qui, mai dai dati del frontend (V12, D-28).
// D-230 §19: ogni minuto si leggono le righe modificate dopo l'ultimo giro (date *_dtvar), ogni notte
// un confronto completo (righe sparite o modificate senza data). Ogni campo cambiato scrive una riga in
// `modifiche` (autore «Integra»); P.IVA, agente e codice cambiati aprono una segnalazione; una riga
// sparita da Integra non si cancella: si segna «non più in Integra». Un giro = una transazione per
// soggetto; le viste si leggono tutte prima di scrivere, così un ponte che cade non tocca i dati.

type Db = Prisma.TransactionClient | PrismaClient;
type Tipo = 'cliente' | 'fornitore';
type Vista = 'clienti' | 'fornitori' | 'agenti' | 'sedi';

export const OGNI_MS = 60_000; // un giro ogni minuto (§4.5)
const SCHEMA = 'public'; // schema di riserva: con le Impostazioni arriva da integraConfig (D-65)
const GIORNO_MS = 24 * 60 * 60 * 1000; // margine: Integra non ha i secondi (§4.5)
const SECONDI_LENTI = 30; // oltre il giro è "lento" (§7.14.3)

export interface ConteggioVista { letti: number; nuovi: number; versioni: number; disattivati: number; scartati: number }
export interface Conteggi { clienti: ConteggioVista; fornitori: ConteggioVista; agenti: ConteggioVista; sedi: ConteggioVista }

export interface Riga {
  id_integra: number;
  codice: string | null;
  codice_master: string | null;
  ragione_sociale: string | null;
  piva: string | null;
  codice_fiscale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  paese: string | null;
  email: string | null;
  pec: string | null;
  codice_agente: string | null;
  attivo: boolean | null;
  modificato_il: Date | null;
}

/** Riga della vista `integra_v_agenti` (D-225): l'agente di Integra, subagente del CRM. Niente pec né indirizzo. */
export interface RigaAgente {
  id_integra: number;
  codice: string | null;
  codice_master: string | null;
  ragione_sociale: string | null;
  cognome: string | null;
  nome: string | null;
  piva: string | null;
  codice_fiscale: string | null;
  paese: string | null;
  email: string | null;
  codice_agente_padre: string | null;
  attivo: boolean | null;
  modificato_il: Date | null;
}

/** Riga della vista `integra_v_destinazioni` (D-228 §19): la sede è un master a sé, collegato al padrone. */
export interface RigaSede {
  id_integra: number;
  codice_master: string | null;
  padrone_codice_master: string | null;
  tipo: string | null;
  ragione_sociale: string | null;
  piva: string | null;
  codice_fiscale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  paese: string | null;
  email: string | null;
  attivo: boolean | null;
  modificato_il: Date | null;
}

/** Riga della vista `integra_v_articoli` (Distribuzione, PD1, D-219): sola lettura, nessuna tabella nel CRM. */
export interface RigaArticolo {
  codice: string | null;
  codice2: string | null;
  descrizione: string | null;
  um: string | null;
  famiglia: string | null;
  fornitore_abituale: string | null;
  attivo: boolean | null;
}

/** Riga della vista `integra_v_giacenze` (Distribuzione, PD1, D-219, D-233): sola lettura, nessuna tabella nel CRM. */
export interface RigaGiacenza {
  articolo: string | null;
  magazzino: string | null;
  quantita: string | null;    // numeric dal ponte, arriva come stringa (esistenza viva)
  disponibile: string | null; // numeric dal ponte, arriva come stringa (esistenza − impegnato)
  data: Date | null;
}

// Colonne in un punto solo: col ponte vero si cambia solo qui.
// ponytail: colonne da confermare col ponte vero, F0-A8
export const VISTE: Record<Vista, { vista: string; colonne: string[] }> = {
  clienti: {
    vista: 'integra_v_clienti',
    colonne: ['id_integra', 'codice', 'codice_master', 'ragione_sociale', 'piva', 'codice_fiscale', 'indirizzo', 'cap', 'citta',
      'provincia', 'paese', 'email', 'pec', 'codice_agente', 'attivo', 'modificato_il'],
  },
  fornitori: {
    vista: 'integra_v_fornitori',
    colonne: ['id_integra', 'codice', 'codice_master', 'ragione_sociale', 'piva', 'codice_fiscale', 'indirizzo', 'cap', 'citta',
      'provincia', 'paese', 'email', 'pec', 'attivo', 'modificato_il'],
  },
  agenti: {
    vista: 'integra_v_agenti',
    colonne: ['id_integra', 'codice', 'codice_master', 'ragione_sociale', 'cognome', 'nome', 'piva', 'codice_fiscale', 'paese',
      'email', 'codice_agente_padre', 'attivo', 'modificato_il'],
  },
  sedi: {
    vista: 'integra_v_destinazioni',
    colonne: ['id_integra', 'codice_master', 'padrone_codice_master', 'tipo', 'ragione_sociale', 'piva', 'codice_fiscale', 'indirizzo',
      'cap', 'citta', 'provincia', 'paese', 'email', 'attivo', 'modificato_il'],
  },
};

const log = new Logger('Integra');

// ---------- Testi fissi delle anomalie (§7.14.3): nessun messaggio tecnico grezzo ----------

const TESTO = {
  connessione: 'Integra non risponde da 3 giri di fila: controllare server, utente e password in Impostazioni → Sincronizzazione e avvisare chi gestisce Integra.',
  vista: (vista: string) => `La vista ${vista} manca o ha colonne diverse: chiedere a chi gestisce Integra di ripristinarla.`,
  pivaMancante: (tipo: Tipo, codice: string) => `Il ${tipo} ${codice} non ha una P.IVA valida: correggerla in Integra, entra da sola al giro successivo.`,
  pivaDoppia: (tipo: Tipo, piva: string) => `La P.IVA ${piva} è su più di un ${tipo}: unire o correggere in Integra.`,
  sedeSenzaPadrone: (codice: string) => `La sede ${codice} non ha un cliente principale in Integra: collegarla o correggerla in Integra.`,
  lenta: (secondi: number) => `La sincronizzazione è durata ${secondi} secondi: segnalare a chi gestisce Integra il carico del database.`,
  riga: (tipo: string, codice: string, errore: string) => `Il ${tipo} ${codice} non è stato copiato: ${errore}`,
  // D-230 §19: segnalazioni per i cambi che possono rompere i riferimenti (indirizzo e ragione sociale restano solo nello storico)
  pivaCambiata: (tipo: string, codice: string) => `La P.IVA del ${tipo} ${codice} è cambiata in Integra: verificare pratiche e agenzie.`,
  agenteCambiato: (codice: string) => `L'agente del cliente ${codice} è cambiato in Integra: verificare le agenzie.`,
  codiceCambiato: (tipo: string, prima: string, dopo: string) => `Il codice del ${tipo} è cambiato in Integra (da ${prima} a ${dopo}): verificare i riferimenti.`,
  sparita: (chiave: string) => `Il soggetto ${chiave} non è più in Integra: resta in anagrafica come «non più in Integra».`,
};

// ---------- Valori normalizzati (§4.5) ----------

const testo = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');
const mail = (v: unknown) => testo(v).toLowerCase();

/** P.IVA in maiuscolo, senza spazi né punti; `IT` tolto solo se restano 11 cifre. */
function piva(v: unknown): string {
  const s = testo(v).replace(/[\s.]/g, '').toUpperCase();
  return /^IT\d{11}$/.test(s) ? s.slice(2) : s;
}

function norm(campo: string, valore: unknown): string {
  if (campo === 'piva') return piva(valore);
  if (campo === 'email') return mail(valore);
  return testo(valore);
}

/** Un campo per cambiato, con prima e dopo normalizzati (D-230 §19: una riga per campo nello storico). */
function campiCambiati(nuovi: Record<string, string | null>, vecchia: Record<string, unknown>): { campo: string; prima: string | null; dopo: string | null }[] {
  return Object.entries(nuovi)
    .filter(([campo, v]) => norm(campo, v) !== norm(campo, vecchia[campo]))
    .map(([campo, v]) => ({ campo, prima: vecchia[campo] == null ? null : testo(vecchia[campo]), dopo: v }));
}

/** Una riga per campo in `modifiche`, autore «Integra» (D-230 §19): entità, chiave, campo, prima, dopo, quando. */
async function scriviStorico(tx: Db, entita: string, entita_id: bigint, chiave: string | null, cambi: { campo: string; prima: string | null; dopo: string | null }[], ora: Date) {
  if (!cambi.length) return;
  await tx.modifiche.createMany({
    data: cambi.map((c) => ({ entita, entita_id, chiave, campo: c.campo, valore_prima: c.prima, valore_dopo: c.dopo, autore: 'Integra', quando: ora })),
  });
}

/** Dati descrittivi del soggetto da scrivere sul master (D-224 §19): la P.IVA è divisa. */
export function datiCliente(r: Riga) {
  return datiDescrittivi(r);
}

export function datiFornitore(r: Riga) {
  const { piva_paese, piva_numero } = pivaDivisa(r.piva, r.paese);
  return {
    ragione_sociale: testo(r.ragione_sociale),
    piva_paese, piva_numero,
  };
}

/** Dati descrittivi del soggetto di un agente (D-225 §19): persona = cognome+nome, ma si scrivono entrambi. */
export function datiAgente(r: RigaAgente) {
  const { piva_paese, piva_numero } = pivaDivisa(r.piva, r.paese);
  return {
    ragione_sociale: testo(r.ragione_sociale),
    cognome: testo(r.cognome) || null,
    nome: testo(r.nome) || null,
    piva_paese, piva_numero,
    codice_fiscale: testo(r.codice_fiscale) || null,
    email: mail(r.email) || null,
  };
}

/** Dati descrittivi del soggetto di una sede (D-228 §19): la sede è un master a sé, l'indirizzo è il suo. */
export function datiSede(r: RigaSede) {
  return datiDescrittivi(r);
}

/** Campi descrittivi comuni a cliente e sede (D-224/D-228 §19). */
function datiDescrittivi(r: {
  ragione_sociale: string | null; piva: string | null; paese: string | null; indirizzo: string | null;
  cap: string | null; citta: string | null; provincia: string | null; email: string | null; codice_fiscale: string | null;
}) {
  const { piva_paese, piva_numero } = pivaDivisa(r.piva, r.paese);
  return {
    ragione_sociale: testo(r.ragione_sociale),
    piva_paese, piva_numero,
    indirizzo: testo(r.indirizzo) || null,
    cap: testo(r.cap) || null,
    citta: testo(r.citta) || null,
    provincia: testo(r.provincia) || null,
    email: mail(r.email) || null,
    codice_fiscale: testo(r.codice_fiscale) || null,
  };
}

export const codiceDi = (r: { codice: string | null; id_integra: number }) => testo(r.codice) || String(r.id_integra);

/** Mai indirizzo o password nei testi, nei log, nelle risposte, nel registro. */
export function pulisci(errore: unknown): string {
  const messaggio = errore instanceof Error ? errore.message : String(errore);
  return messaggio
    .replace(/postgres(?:ql)?:\/\/\S+/gi, '[indirizzo rimosso]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[indirizzo rimosso]')
    .replace(/\b(ENOTFOUND|EAI_AGAIN)\s+\S+/gi, '$1 [indirizzo rimosso]')
    .replace(/password\s*=\s*\S+/gi, 'password=[rimossa]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

const vuoto = (): ConteggioVista => ({ letti: 0, nuovi: 0, versioni: 0, disattivati: 0, scartati: 0 });

// ---------- Un giro ----------

/**
 * Dal = inizio dell'ultimo giro riuscito − 1 giorno; se ci sono righe in errore, si torna alla più
 * vecchia anomalia aperta, così la riga si rilegge finché non passa. Al primo giro si legge tutto.
 */
async function daQuando(db: Db): Promise<Date> {
  const ultimo = await db.servizi_esecuzioni.findFirst({
    where: { servizio: 'integra', tipo: 'lavoro', esito: { in: ['ok', 'attenzione'] } },
    orderBy: [{ inizio: 'desc' }, { id: 'desc' }],
  });
  const base = ultimo ? new Date(ultimo.inizio.getTime() - GIORNO_MS) : new Date(0);
  const righe = await db.registro.findFirst({
    where: { genere: 'anomalia', codice: 'integra.riga', stato: 'aperta' },
    orderBy: { ts: 'asc' }, select: { ts: true },
  });
  return righe ? new Date(Math.min(base.getTime(), righe.ts.getTime() - GIORNO_MS)) : base;
}

/** `dal` null = legge tutto (confronto completo notturno, D-230). */
async function leggi<T = Riga>(ponte: Pool, vista: Vista, dal: Date | null, schema = SCHEMA): Promise<T[]> {
  const v = VISTE[vista];
  const colonne = v.colonne.join(', ');
  const sql = dal
    ? `SELECT ${colonne} FROM ${schema}.${v.vista} WHERE modificato_il > $1 ORDER BY modificato_il`
    : `SELECT ${colonne} FROM ${schema}.${v.vista} ORDER BY modificato_il`;
  const ris = dal ? await ponte.query(sql, [dal]) : await ponte.query(sql);
  return ris.rows as T[];
}

const erroreVista = (e: unknown) => ['42P01', '42703'].includes(String((e as { code?: string }).code));

/** Identità nel ruolo (D-228 §19, D-230 §19): il codice di Integra può cambiare, quindi si cerca il
 *  soggetto per `id_integra` (stabile, unico) e il ruolo dal suo `soggetto_id`, non per codice. */
async function identita(db: Db, tipo: Tipo, r: Riga) {
  const soggetto = await db.soggetti.findUnique({ where: { id_integra: r.id_integra } });
  if (!soggetto) return null;
  const ruolo = tipo === 'cliente'
    ? await db.clienti.findUnique({ where: { soggetto_id: soggetto.id } })
    : await db.fornitori.findUnique({ where: { soggetto_id: soggetto.id } });
  return ruolo ? { entita_id: ruolo.id } : null;
}

/** Una riga della vista aggiorna il cliente se già in anagrafica; altrimenti si ignora (D-111, §4.7.1).
 *  D-224 §19: i dati descrittivi si scrivono sul soggetto, il codice di ruolo e l'agente sul cliente.
 *  D-230 §19: ogni campo cambiato scrive una riga nello storico; P.IVA, agente e codice aprono una segnalazione. */
async function applicaCliente(db: PrismaService, r: Riga, ora: Date, c: ConteggioVista) {
  const codice = codiceDi(r);
  const trovato = await identita(db, 'cliente', r);
  if (!trovato) return; // D-111: chi non è in anagrafica lo importa chi ha il documento
  const { piva_paese, piva_numero } = pivaDivisa(r.piva, r.paese);
  if (!piva_numero || !pivaNumeroValida(piva_numero, piva_paese)) {
    c.scartati++;
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.piva_mancante', chiave: codice,
      messaggio: TESTO.pivaMancante('cliente', codice), dettaglio: { codice, piva: testo(r.piva) || '' },
    }, ora);
    return;
  }
  const dati = datiCliente(r);
  const agente = testo(r.codice_agente) || null;
  await db.$transaction(async (tx) => {
    const attuale = await tx.clienti.findUnique({ where: { id: trovato.entita_id }, include: { soggetto: true } });
    if (!attuale) throw new Error(`codice ${codice} punta a un cliente che non c'è`);
    const soggetto = attuale.soggetto;
    const cambiSog = campiCambiati(dati, soggetto);
    if (cambiSog.length) {
      await tx.soggetti.update({ where: { id: soggetto.id }, data: { ...dati, sincronizzato_il: ora } });
      c.versioni++;
      await scriviStorico(tx, 'soggetto', soggetto.id, soggetto.codice_master ?? soggetto.codice, cambiSog, ora);
      if (cambiSog.some((x) => x.campo === 'piva_paese' || x.campo === 'piva_numero')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.piva_cambiata', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.pivaCambiata('cliente', codice),
          dettaglio: { codice, prima: cambiSog.find((x) => x.campo.startsWith('piva'))?.prima ?? '', dopo: dati.piva_numero ?? '' },
        }, ora);
      }
    }
    const tecnici = { codice, codice_agente: agente, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora };
    const cambiRuolo = [
      { campo: 'codice', prima: attuale.codice ?? null, dopo: codice, tocca: (attuale.codice ?? null) !== codice },
      { campo: 'codice_agente', prima: attuale.codice_agente ?? null, dopo: agente, tocca: (attuale.codice_agente ?? null) !== agente },
      { campo: 'attivo', prima: String(attuale.attivo), dopo: String(r.attivo ?? true), tocca: attuale.attivo !== (r.attivo ?? true) },
    ].filter((x) => x.tocca);
    await tx.clienti.update({ where: { id: attuale.id }, data: tecnici }); // mai i campi del CRM
    if (cambiRuolo.length) {
      await scriviStorico(tx, 'cliente', attuale.id, codice, cambiRuolo.map((x) => ({ campo: x.campo, prima: x.prima, dopo: x.dopo })), ora);
      if (cambiRuolo.some((x) => x.campo === 'codice')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.codice_cambiato', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.codiceCambiato('cliente', cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', codice),
          dettaglio: { codice, prima: cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', dopo: codice },
        }, ora);
      }
      if (cambiRuolo.some((x) => x.campo === 'codice_agente')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.agente_cambiato', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.agenteCambiato(codice),
          dettaglio: { codice, prima: cambiRuolo.find((x) => x.campo === 'codice_agente')?.prima ?? '', dopo: agente ?? '' },
        }, ora);
      }
    }
  });
  await chiudiAnomalia(db, 'integra', 'integra.piva_mancante', codice, ora);
  if (r.attivo === false) c.disattivati++;
}

async function applicaFornitore(db: PrismaService, r: Riga, ora: Date, c: ConteggioVista) {
  const codice = codiceDi(r);
  const trovato = await identita(db, 'fornitore', r);
  if (!trovato) return; // D-111: chi non è in anagrafica lo importa chi ha il documento
  const { piva_paese, piva_numero } = pivaDivisa(r.piva, r.paese);
  if (!piva_numero || !pivaNumeroValida(piva_numero, piva_paese)) {
    c.scartati++;
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.piva_mancante', chiave: codice,
      messaggio: TESTO.pivaMancante('fornitore', codice), dettaglio: { codice, piva: testo(r.piva) || '' },
    }, ora);
    return;
  }
  const dati = datiFornitore(r);
  await db.$transaction(async (tx) => {
    const attuale = await tx.fornitori.findUnique({ where: { id: trovato.entita_id }, include: { soggetto: true } });
    if (!attuale) throw new Error(`codice ${codice} punta a un fornitore che non c'è`);
    const soggetto = attuale.soggetto;
    const cambiSog = campiCambiati(dati, soggetto);
    if (cambiSog.length) {
      await tx.soggetti.update({ where: { id: soggetto.id }, data: { ...dati, sincronizzato_il: ora } });
      c.versioni++;
      await scriviStorico(tx, 'soggetto', soggetto.id, soggetto.codice_master ?? soggetto.codice, cambiSog, ora);
      if (cambiSog.some((x) => x.campo === 'piva_paese' || x.campo === 'piva_numero')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.piva_cambiata', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.pivaCambiata('fornitore', codice),
          dettaglio: { codice, prima: cambiSog.find((x) => x.campo.startsWith('piva'))?.prima ?? '', dopo: dati.piva_numero ?? '' },
        }, ora);
      }
    }
    const tecnici = { codice, attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora };
    const cambiRuolo = [
      { campo: 'codice', prima: attuale.codice ?? null, dopo: codice, tocca: (attuale.codice ?? null) !== codice },
      { campo: 'attivo', prima: String(attuale.attivo), dopo: String(r.attivo ?? true), tocca: attuale.attivo !== (r.attivo ?? true) },
    ].filter((x) => x.tocca);
    await tx.fornitori.update({ where: { id: attuale.id }, data: tecnici });
    if (cambiRuolo.length) {
      await scriviStorico(tx, 'fornitore', attuale.id, codice, cambiRuolo.map((x) => ({ campo: x.campo, prima: x.prima, dopo: x.dopo })), ora);
      if (cambiRuolo.some((x) => x.campo === 'codice')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.codice_cambiato', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.codiceCambiato('fornitore', cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', codice),
          dettaglio: { codice, prima: cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', dopo: codice },
        }, ora);
      }
    }
  });
  await chiudiAnomalia(db, 'integra', 'integra.piva_mancante', codice, ora);
  if (r.attivo === false) c.disattivati++;
}

/** Una riga di `integra_v_agenti` scrive soggetto + agente (D-225 §19): gli agenti arrivano interi da
 *  Integra, quindi qui si creano (a differenza di clienti/fornitori, che si importano su richiesta, D-111).
 *  Il padre si risolve per codice (age_agecod); in azienda 001 è sempre null. `030` si importa come gli
 *  altri, ma il motore lo tratta come «nessun subagente» (CODICE_DIREZIONE). D-230 §19: storico per campo. */
async function applicaAgente(db: PrismaService, r: RigaAgente, ora: Date, c: ConteggioVista) {
  const codice = codiceDi(r);
  const dati = datiAgente(r);
  await db.$transaction(async (tx) => {
    const codiceMaster = testo(r.codice_master) || null;
    let soggetto = await tx.soggetti.findFirst({
      where: { OR: [{ id_integra: r.id_integra }, ...(codiceMaster ? [{ codice_master: codiceMaster }] : [])] },
    });
    const cambiSog: { campo: string; prima: string | null; dopo: string | null }[] = [];
    if (soggetto) {
      cambiSog.push(...campiCambiati(dati, soggetto));
      if (cambiSog.length) {
        await tx.soggetti.update({ where: { id: soggetto.id }, data: { ...dati, sincronizzato_il: ora } });
        c.versioni++;
      }
    } else {
      soggetto = await tx.soggetti.create({
        data: {
          natura: 'persona', id_integra: r.id_integra, codice_master: codiceMaster,
          ...dati, paese: dati.piva_paese ?? 'IT', sorgente: 'integra', attivo: r.attivo ?? true, sincronizzato_il: ora,
        },
      });
    }
    if (cambiSog.length) {
      await scriviStorico(tx, 'soggetto', soggetto.id, soggetto.codice_master ?? soggetto.codice, cambiSog, ora);
      if (cambiSog.some((x) => x.campo === 'piva_paese' || x.campo === 'piva_numero')) {
        await apriAnomalia(tx, {
          servizio: 'integra', codice: 'integra.piva_cambiata', chiave: codice, livello: 'attenzione',
          messaggio: TESTO.pivaCambiata('agente', codice),
          dettaglio: { codice, prima: cambiSog.find((x) => x.campo.startsWith('piva'))?.prima ?? '', dopo: dati.piva_numero ?? '' },
        }, ora);
      }
    }
    const padre = testo(r.codice_agente_padre) || null;
    const agentePadre = padre ? await tx.agenti.findUnique({ where: { codice: padre } }) : null;
    const tecnici = { attivo: r.attivo ?? true, modificato_il: r.modificato_il ?? ora, sincronizzato_il: ora };
    // D-230 §19: l'agente si ritrova per soggetto (id_integra stabile), non per codice che può cambiare.
    const agente = await tx.agenti.findUnique({ where: { soggetto_id: soggetto.id } });
    if (agente) {
      const cambiRuolo = [
        { campo: 'codice', prima: agente.codice, dopo: codice, tocca: agente.codice !== codice },
        { campo: 'attivo', prima: String(agente.attivo), dopo: String(r.attivo ?? true), tocca: agente.attivo !== (r.attivo ?? true) },
      ].filter((x) => x.tocca);
      await tx.agenti.update({ where: { id: agente.id }, data: { codice, agente_padre_id: agentePadre?.id ?? null, ...tecnici } });
      if (cambiRuolo.length) {
        await scriviStorico(tx, 'agente', agente.id, codice, cambiRuolo.map((x) => ({ campo: x.campo, prima: x.prima, dopo: x.dopo })), ora);
        if (cambiRuolo.some((x) => x.campo === 'codice')) {
          await apriAnomalia(tx, {
            servizio: 'integra', codice: 'integra.codice_cambiato', chiave: codice, livello: 'attenzione',
            messaggio: TESTO.codiceCambiato('agente', cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', codice),
            dettaglio: { codice, prima: cambiRuolo.find((x) => x.campo === 'codice')?.prima ?? '', dopo: codice },
          }, ora);
        }
      }
    } else {
      await tx.agenti.create({ data: { soggetto_id: soggetto.id, codice, agente_padre_id: agentePadre?.id ?? null, ...tecnici } });
      c.nuovi++;
    }
  });
  if (r.attivo === false) c.disattivati++;
}

/** Una riga di `integra_v_destinazioni` scrive il soggetto della sede (per codice_master, mai per P.IVA:
 *  le sedi condividono la P.IVA del padrone, D-228 §19) e la riga `sedi` verso il padrone. Sede senza
 *  padrone → niente riga `sedi`, anomalia integra.sede_senza_padrone. D-230 §19: storico per campo. */
async function applicaSede(db: PrismaService, r: RigaSede, ora: Date, c: ConteggioVista) {
  const codiceMaster = testo(r.codice_master) || null;
  const dati = datiSede(r);
  let senzaPadrone = false;
  await db.$transaction(async (tx) => {
    let sede = await tx.soggetti.findFirst({
      where: { OR: [{ id_integra: r.id_integra }, ...(codiceMaster ? [{ codice_master: codiceMaster }] : [])] },
    });
    const cambiSog: { campo: string; prima: string | null; dopo: string | null }[] = [];
    if (sede) {
      cambiSog.push(...campiCambiati(dati, sede));
      if (cambiSog.length) {
        await tx.soggetti.update({ where: { id: sede.id }, data: { ...dati, sincronizzato_il: ora } });
        c.versioni++;
      }
    } else {
      sede = await tx.soggetti.create({
        data: {
          natura: 'azienda', id_integra: r.id_integra, codice_master: codiceMaster,
          ...dati, paese: testo(r.paese) || dati.piva_paese || 'IT', sorgente: 'integra', attivo: r.attivo ?? true, sincronizzato_il: ora,
        },
      });
    }
    if (cambiSog.length) {
      await scriviStorico(tx, 'soggetto', sede.id, sede.codice_master ?? sede.codice, cambiSog, ora);
    }
    const padrone = await tx.soggetti.findFirst({ where: { codice_master: testo(r.padrone_codice_master) || '' } });
    if (!padrone) { senzaPadrone = true; return; }
    const tipo = testo(r.tipo) || 'SP';
    const tecnici = { tipo, spedizione: tipo === 'SP', attivo: r.attivo ?? true };
    const riga = await tx.sedi.findFirst({ where: { soggetto_id: padrone.id, sede_soggetto_id: sede.id } });
    if (riga) {
      if (riga.tipo !== tipo || riga.spedizione !== tecnici.spedizione || riga.attivo !== tecnici.attivo) {
        const cambiRiga = [
          { campo: 'tipo', prima: riga.tipo, dopo: tipo, tocca: riga.tipo !== tipo },
          { campo: 'spedizione', prima: String(riga.spedizione), dopo: String(tecnici.spedizione), tocca: riga.spedizione !== tecnici.spedizione },
          { campo: 'attivo', prima: String(riga.attivo), dopo: String(tecnici.attivo), tocca: riga.attivo !== tecnici.attivo },
        ].filter((x) => x.tocca);
        await tx.sedi.update({ where: { id: riga.id }, data: tecnici });
        c.versioni++;
        if (cambiRiga.length) await scriviStorico(tx, 'sede', riga.id, codiceMaster, cambiRiga.map((x) => ({ campo: x.campo, prima: x.prima, dopo: x.dopo })), ora);
      }
    } else {
      await tx.sedi.create({ data: { soggetto_id: padrone.id, sede_soggetto_id: sede.id, ...tecnici } });
      c.nuovi++;
    }
  });
  const chiave = codiceMaster ?? String(r.id_integra);
  if (senzaPadrone) {
    c.scartati++;
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.sede_senza_padrone', chiave,
      messaggio: TESTO.sedeSenzaPadrone(chiave), dettaglio: { codice_master: codiceMaster ?? '' },
    }, ora);
  } else {
    await chiudiAnomalia(db, 'integra', 'integra.sede_senza_padrone', chiave, ora);
  }
  if (r.attivo === false) c.disattivati++;
}

/** P.IVA doppia fra i soggetti attivi (§4.2.20, D-35): si copia e si segnala. D-224 §19: la P.IVA
 *  sta sul soggetto, divisa in piva_paese + piva_numero. La sede che condivide la P.IVA col cliente
 *  principale non è un doppione: si esclude dal conteggio (è in sedi.sede_soggetto_id). */
async function pivaDoppie(db: PrismaService, tipo: Tipo, ora: Date) {
  const ruolo = tipo === 'cliente' ? 'clienti' : 'fornitori';
  const righe = await db.$queryRawUnsafe<{ piva_numero: string }[]>(
    `SELECT s.piva_numero FROM soggetti s JOIN ${ruolo} r ON r.soggetto_id = s.id
     WHERE s.piva_numero IS NOT NULL AND s.piva_numero <> '' AND r.attivo
       AND NOT EXISTS (SELECT 1 FROM sedi sd WHERE sd.sede_soggetto_id = s.id)
     GROUP BY s.piva_numero HAVING count(*) > 1`);
  const doppie = new Set(righe.map((r) => r.piva_numero));
  for (const p of doppie) {
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.piva_doppia', chiave: `${tipo}:${p}`,
      messaggio: TESTO.pivaDoppia(tipo, p), dettaglio: { piva: p },
    }, ora);
  }
  const aperte = await db.registro.findMany({
    where: { genere: 'anomalia', servizio: 'integra', codice: 'integra.piva_doppia', stato: 'aperta', chiave: { startsWith: `${tipo}:` } },
    select: { chiave: true },
  });
  for (const a of aperte) {
    if (!doppie.has((a.chiave ?? '').slice(tipo.length + 1))) await chiudiAnomalia(db, 'integra', 'integra.piva_doppia', a.chiave ?? '', ora);
  }
}

/** `integra.connessione` solo al terzo giro fallito di fila, si chiude al primo riuscito (§4.5). */
async function controllaConnessione(db: Db, ora: Date) {
  const ultime = await db.servizi_esecuzioni.findMany({
    where: { servizio: 'integra', tipo: 'lavoro', esito: { not: null }, misure: { path: ['ponte'], equals: false } },
    orderBy: [{ inizio: 'desc' }, { id: 'desc' }],
    take: 3,
    select: { esito: true },
  });
  if (ultime.length === 3) {
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.connessione', messaggio: TESTO.connessione, dettaglio: { errore: 'ponte non raggiungibile' },
    }, ora);
  }
}

interface Lette { vista: Vista; righe: (Riga | RigaAgente | RigaSede)[] }

/** Legge tutte le viste in memoria (delta o completo). Un ponte che cade qui interrompe il giro prima
 *  di ogni scrittura: «giro fallito senza toccare dati» (D-230 §19). Una vista sbagliata apre l'anomalia
 *  e si salta, senza fermare le altre. */
async function leggiViste(db: PrismaService, ponte: Pool, dal: Date | null, ora: Date, schema: string): Promise<{ lette: Lette[]; esito: 'ok' | 'errore' }> {
  const lette: Lette[] = [];
  let esito: 'ok' | 'errore' = 'ok';
  for (const vista of ['clienti', 'fornitori', 'sedi', 'agenti'] as const) {
    let righe: (Riga | RigaAgente | RigaSede)[];
    try {
      if (vista === 'agenti') righe = await leggi<RigaAgente>(ponte, vista, dal, schema);
      else if (vista === 'sedi') righe = await leggi<RigaSede>(ponte, vista, dal, schema);
      else righe = await leggi<Riga>(ponte, vista, dal, schema);
    } catch (e) {
      if (!erroreVista(e)) throw e; // ponte giù: il chiamante segna il giro in errore
      esito = 'errore';
      await apriAnomalia(db, {
        servizio: 'integra', codice: 'integra.vista', chiave: VISTE[vista].vista,
        messaggio: TESTO.vista(VISTE[vista].vista), dettaglio: { vista: VISTE[vista].vista, errore: pulisci(e) },
      }, ora);
      continue;
    }
    await chiudiAnomalia(db, 'integra', 'integra.vista', VISTE[vista].vista, ora);
    lette.push({ vista, righe });
  }
  return { lette, esito };
}

/** Applica le righe già lette (D-230 §19: una transazione per soggetto; una riga sbagliata non ferma le altre). */
async function applicaLette(db: PrismaService, lette: Lette[], ora: Date, conteggi: Conteggi) {
  for (const { vista, righe } of lette) {
    const c = conteggi[vista];
    c.letti = righe.length;
    for (const r of righe) {
      const chiave = `${vista}:${r.id_integra}`;
      try {
        if (vista === 'clienti') await applicaCliente(db, r as Riga, ora, c);
        else if (vista === 'fornitori') await applicaFornitore(db, r as Riga, ora, c);
        else if (vista === 'sedi') await applicaSede(db, r as RigaSede, ora, c);
        else await applicaAgente(db, r as RigaAgente, ora, c);
        await chiudiAnomalia(db, 'integra', 'integra.riga', chiave, ora);
      } catch (e) {
        c.scartati++; // una riga sbagliata non ferma le altre
        const errore = pulisci(e);
        const tipo = vista === 'clienti' ? 'cliente' : vista === 'fornitori' ? 'fornitore' : vista === 'sedi' ? 'sede' : 'agente';
        const codice = vista === 'sedi' ? (testo((r as RigaSede).codice_master) || String(r.id_integra)) : codiceDi(r as Riga);
        await apriAnomalia(db, {
          servizio: 'integra', codice: 'integra.riga', chiave,
          messaggio: TESTO.riga(tipo, codice, errore),
          dettaglio: { vista, id_integra: r.id_integra, errore },
        }, ora);
        log.warn(`riga ${r.id_integra} di ${vista} non copiata: ${errore}`);
      }
    }
    if (vista === 'clienti') await pivaDoppie(db, 'cliente', ora);
    else if (vista === 'fornitori') await pivaDoppie(db, 'fornitore', ora);
  }
}

/** Confronto completo (D-230 §19): i soggetti da Integra spariti da tutte le viste si segnano
 *  «non più in Integra» (mai cancellati) con una segnalazione; chi ricompare si riattiva.
 *  Una transazione per soggetto (V13): marca, storico e segnalazione insieme. */
async function sparisce(db: PrismaService, lette: Lette[], ora: Date) {
  const presenti = new Set<number>();
  for (const { righe } of lette) for (const r of righe) presenti.add(r.id_integra);
  const soggetti = await db.soggetti.findMany({
    where: { sorgente: 'integra', id_integra: { not: null } },
    select: { id: true, id_integra: true, codice_master: true, codice: true, fuori_integra_il: true },
  });
  let sparite = 0;
  for (const s of soggetti) {
    const dentro = s.id_integra != null && presenti.has(s.id_integra);
    const chiave = s.codice_master ?? s.codice;
    if (dentro) {
      if (s.fuori_integra_il) {
        await db.$transaction(async (tx) => {
          await tx.soggetti.update({ where: { id: s.id }, data: { fuori_integra_il: null } });
          await scriviStorico(tx, 'soggetto', s.id, chiave, [{ campo: 'fuori_integra', prima: 'non più in Integra', dopo: 'di nuovo in Integra' }], ora);
        });
      }
      continue;
    }
    if (s.fuori_integra_il) continue; // già segnato
    await db.$transaction(async (tx) => {
      await tx.soggetti.update({ where: { id: s.id }, data: { fuori_integra_il: ora } });
      await scriviStorico(tx, 'soggetto', s.id, chiave, [{ campo: 'fuori_integra', prima: null, dopo: 'non più in Integra' }], ora);
      await apriAnomalia(tx, {
        servizio: 'integra', codice: 'integra.sparita', chiave: String(s.id), livello: 'attenzione',
        messaggio: TESTO.sparita(chiave), dettaglio: { chiave: chiave ?? '' },
      }, ora);
    });
    sparite++;
  }
  return sparite;
}

/** Un giro: legge le viste (tutte prima di scrivere), applica in una transazione per soggetto, registra
 *  l'esecuzione. `completo` = confronto notturno: legge tutto e segna le righe sparite (D-230 §19). */
async function eseguiGiro(db: PrismaService, ponte: Pool, ora: Date, avviatoDa: bigint | undefined, schema: string, completo: boolean): Promise<Conteggi & { sparite: number }> {
  const conteggi: Conteggi = { clienti: vuoto(), fornitori: vuoto(), agenti: vuoto(), sedi: vuoto() };
  const inizioMs = Date.now();
  const esecuzione = await db.servizi_esecuzioni.create({
    data: { servizio: 'integra', tipo: 'lavoro', inizio: ora, avviato_da: avviatoDa ?? null },
  });
  let esito: 'ok' | 'attenzione' | 'errore' = 'ok';
  let nota = '';
  let ponteKo = false;
  let sparite = 0;
  try {
    const dal = completo ? null : await daQuando(db);
    let lette: Lette[];
    let esitoLettura: 'ok' | 'errore' = 'ok';
    try {
      ({ lette, esito: esitoLettura } = await leggiViste(db, ponte, dal, ora, schema));
    } catch (e) {
      ponteKo = true; // solo il ponte giù esce da leggiViste (le viste mancanti sono già gestite)
      throw e;
    }
    if (esitoLettura === 'errore') esito = 'errore';
    await applicaLette(db, lette, ora, conteggi);
    if (completo) sparite = await sparisce(db, lette, ora);
  } catch (e) {
    esito = 'errore';
    nota = pulisci(e);
    if (!ponteKo) log.error(`giro non concluso: ${nota}`); // errore nostro: il ponte non c'entra
  }
  const secondi = Math.round((Date.now() - inizioMs) / 100) / 10;
  if (!ponteKo && esito !== 'errore') await chiudiAnomalia(db, 'integra', 'integra.connessione', '', ora);
  if (secondi > SECONDI_LENTI) {
    if (esito !== 'errore') esito = 'attenzione';
    await apriAnomalia(db, {
      servizio: 'integra', codice: 'integra.lenta', livello: 'attenzione',
      messaggio: TESTO.lenta(secondi), dettaglio: { secondi },
    }, ora);
  } else if (!ponteKo) {
    await chiudiAnomalia(db, 'integra', 'integra.lenta', '', ora);
  }
  const c = conteggi;
  const misure = { clienti: c.clienti, fornitori: c.fornitori, agenti: c.agenti, sedi: c.sedi, secondi, ponte: !ponteKo, ...(completo ? { completo: true, sparite } : {}) };
  const testoGiro = `Clienti: ${c.clienti.letti} letti, ${c.clienti.versioni} versioni; fornitori: ${c.fornitori.letti} letti, ${c.fornitori.versioni} versioni; agenti: ${c.agenti.letti} letti, ${c.agenti.nuovi} nuovi; sedi: ${c.sedi.letti} letti, ${c.sedi.nuovi} nuovi, ${c.sedi.scartati} senza padrone`
    + (completo ? `; sparite: ${sparite}` : '')
    + (nota ? `; errore: ${nota}` : '') + (esito === 'attenzione' ? `; lento: ${secondi} s` : '');
  await db.servizi_esecuzioni.update({
    where: { id: esecuzione.id },
    data: { fine: new Date(), esito, testo: testoGiro.slice(0, 300), misure: misure as unknown as Prisma.InputJsonValue },
  });
  // dopo l'aggiornamento: il conteggio dei 3 giri falliti comprende quello appena chiuso
  if (ponteKo) {
    await controllaConnessione(db, ora);
    throw new Error(nota || 'ponte non raggiungibile');
  }
  return { ...conteggi, sparite };
}

/** Giro ogni minuto: solo le righe modificate dopo l'ultimo giro (date `*_dtvar`, §4.5, D-230). */
export async function sincronizzaGiro(db: PrismaService, ponte: Pool, ora = new Date(), avviatoDa?: bigint, schema = SCHEMA): Promise<Conteggi> {
  return eseguiGiro(db, ponte, ora, avviatoDa, schema, false);
}

/** Confronto completo notturno: legge tutto e segna le righe sparite (D-230 §19). */
export async function confrontoCompleto(db: PrismaService, ponte: Pool, ora = new Date(), avviatoDa?: bigint, schema = SCHEMA): Promise<Conteggi & { sparite: number }> {
  return eseguiGiro(db, ponte, ora, avviatoDa, schema, true);
}

/** Pool del ponte in sola lettura: anche per errore il CRM non scrive su Integra. I tempi massimi
 *  fermano la connessione: un ponte appeso non tiene occupate le due connessioni. Nessun limite alle
 *  query del giro (C2): la sincronizzazione completa può durare più di 5 s. Il limite di 5 s vale solo
 *  per `cerca` e `importa` su richiesta, che passano `query_timeout` a ogni query. */
export function creaPonte(url: string): Pool {
  return new Pool({
    connectionString: url,
    max: 2,
    connectionTimeoutMillis: 3000, // la connessione che non arriva non resta appesa
    options: '-c default_transaction_read_only=on', // sola lettura
  });
}

/** Un pool solo, ricreato quando la configurazione cambia: le prove importano il file senza `PONTE_URL`. */
@Injectable()
export class IntegraService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool | null = null;
  private url: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private inCorso = false;
  private ultimoGiro = 0;

  constructor(private readonly db: PrismaService) {}

  /** Pool e schema dalla configurazione delle Impostazioni (D-65), o dal PONTE_URL (sviluppo/prove). */
  private async connessione(): Promise<{ pool: Pool; schema: string; secondi: number } | null> {
    const cfg = await integraConfig(this.db);
    let url: string | null = null;
    let schema = SCHEMA;
    if (cfg) {
      url = `postgresql://${encodeURIComponent(cfg.utente)}:${encodeURIComponent(cfg.password)}@${cfg.server}:5432/${encodeURIComponent(cfg.database)}`;
      schema = cfg.schema;
    } else if (process.env.PONTE_URL) {
      url = process.env.PONTE_URL;
    }
    if (!url) {
      await this.chiudiPool();
      return null;
    }
    if (url !== this.url) {
      await this.chiudiPool();
      this.pool = creaPonte(url);
      this.url = url;
    }
    return { pool: this.pool!, schema, secondi: cfg?.secondi ?? 60 };
  }

  private async chiudiPool() {
    if (this.pool) { await this.pool.end(); this.pool = null; this.url = null; }
  }

  /** Pool e schema del ponte per la ricerca e l'import su richiesta (D-111); null se non configurato. */
  async ponte(): Promise<{ pool: Pool; schema: string } | null> {
    const c = await this.connessione();
    return c ? { pool: c.pool, schema: c.schema } : null;
  }

  /** Prova la connessione: { ok, ms, clienti, fornitori, agenti } oppure { ok:false, ms, messaggio }. */
  async prova(): Promise<{ ok: boolean; ms: number; clienti?: number; fornitori?: number; agenti?: number; messaggio?: string }> {
    const inizio = Date.now();
    const c = await this.connessione();
    if (!c) return { ok: false, ms: 0, messaggio: 'Sincronizzazione non configurata' };
    try {
      const [clienti, fornitori, agenti] = await Promise.all([
        c.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${c.schema}.integra_v_clienti`),
        c.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${c.schema}.integra_v_fornitori`),
        c.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${c.schema}.integra_v_agenti`),
      ]);
      return { ok: true, ms: Date.now() - inizio, clienti: clienti.rows[0].n, fornitori: fornitori.rows[0].n, agenti: agenti.rows[0].n };
    } catch (e) {
      return { ok: false, ms: Date.now() - inizio, messaggio: pulisci(e) };
    }
  }

  /** Giro a mano (rotta): se il ponte non risponde, messaggio pulito per il chiamante. */
  async sincronizza(avviatoDa?: bigint): Promise<Conteggi> {
    if (this.inCorso) throw new ConflictException('Sincronizzazione già in corso');
    this.inCorso = true; // prima di ogni await: due chiamate insieme non passano entrambe
    try {
      const c = await this.connessione();
      if (!c) throw new BadGatewayException('Sincronizzazione non configurata');
      return await sincronizzaGiro(this.db, c.pool, new Date(), avviatoDa, c.schema);
    } catch (e) {
      if (e instanceof BadGatewayException) throw e;
      throw new BadGatewayException(pulisci(e));
    } finally {
      this.inCorso = false;
    }
  }

  /** Tick di 60 s: esegue il giro solo quando sono passati `secondi` (in memoria; al riavvio un giro subito). */
  avvia(): void {
    if (process.env.NODE_ENV === 'test' || this.timer) return;
    void this.giro();
    this.timer = setInterval(() => void this.giro(), OGNI_MS);
  }

  private async giro() {
    const cfg = await integraConfig(this.db);
    const secondi = cfg?.secondi ?? 60;
    if (Date.now() - this.ultimoGiro < secondi * 1000) return;
    this.ultimoGiro = Date.now();
    try {
      await this.sincronizza();
    } catch (e) {
      if (!(e instanceof ConflictException) && !(e instanceof BadGatewayException)) log.warn(`giro non riuscito: ${pulisci(e)}`);
    }
  }

  /** Confronto completo notturno (D-230 §19): legge tutto e segna le righe sparite. */
  @Cron('30 2 * * *')
  async notte() {
    const c = await this.connessione();
    if (!c) return;
    try {
      await confrontoCompleto(this.db, c.pool, new Date(), undefined, c.schema);
    } catch (e) {
      log.warn(`confronto notturno non riuscito: ${pulisci(e)}`);
    }
  }

  onModuleInit(): void {
    this.avvia();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.chiudiPool();
  }
}

@Controller('integra')
export class IntegraController {
  constructor(private readonly integra: IntegraService) {}

  @Post('prova')
  @HttpCode(200)
  @Richiede('sistema.impostazioni')
  prova() {
    return this.integra.prova();
  }

  @Post('sincronizza')
  @HttpCode(200)
  @Richiede('sistema.impostazioni')
  sincronizza(@Req() req: Request) {
    return this.integra.sincronizza(contesto(req).utente_id ?? undefined);
  }
}
