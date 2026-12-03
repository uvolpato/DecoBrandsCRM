import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post, Put, Req } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { Richiede, contesto } from './accesso';
import { type Dati, type Linea, LINEE, caricaDatiBollettino, fiscale, iso } from './motore/dati';
import { anomaliaProvvigione, descrizioneAnomalia, r2, riconcilia, statoIncasso } from './motore/motore';
import { congelaDocumenti } from './pratiche';
import { PrismaService } from './prisma.service';
import { campoFidato, importoLetto, soglieLettura } from './proposta';
import { type Contesto, apriAnomalia, chiudiAnomalia, logEvent } from './registro';

// Dettaglio del bollettino e riconciliazione "a cerniera" (F3-A2, §6.2, §7.7, §8.1): righe del fornitore
// contro il nostro calcolo (riconcilia del motore), decisioni sulle righe (D-49), abbinamento di una riga a un
// documento, chiusura (verificato | contestato). Tutto dal database, nessun valore calcolato dal browser (V12).

type Tx = Prisma.TransactionClient;
type Riconciliata = ReturnType<typeof riconcilia>['righe'][number];
const DECISIONI = ['accettato', 'contestato', 'attendere'] as const;
// decisioni ammesse per categoria, come i pulsanti del prototipo (viste-periodo.js, §7.7)
const SCELTE: Record<string, readonly string[]> = { differenza: ['accettato', 'contestato'], sconosciuta: ['accettato', 'contestato'], mancante: ['attendere', 'contestato'] };
const num = (x: Prisma.Decimal | null | undefined) => (x == null ? null : Number(x));
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// importi e percentuali come il prototipo (M.euro, M.pct): punto per le migliaia, virgola per i decimali
function numeroIt(n: number, dec: number, min = 0) {
  const [i, d0] = Math.abs(n).toFixed(dec).split('.');
  let d = d0;
  if (d && min < dec) { d = d.replace(/0+$/, ''); while (d.length < min) d += '0'; }
  return (n < 0 && Number(Math.abs(n).toFixed(dec)) !== 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : '');
}
const euroIt = (n: number) => numeroIt(n, 2, 2) + ' €';
const pctIt = (n: number) => numeroIt(n, 2) + ' %';
const dataIt = (s: string) => s.split('-').reverse().join('/');

class Decisione {
  @ValidateIf((_o, v) => v !== null) @IsIn(DECISIONI) decisione!: (typeof DECISIONI)[number] | null; // null = annulla
  @IsOptional() @IsString() @MaxLength(2000) motivo?: string | null;
}
class Abbina {
  @IsInt() @Min(1) documento_id!: number;
}
class Chiusura {
  @IsIn(['verificato', 'contestato']) stato!: 'verificato' | 'contestato';
  @IsOptional() @IsString() @MaxLength(2000) note?: string | null;
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19: si ricontrolla contro la linea del bollettino (mai dal browser)
}
class Cancella {
  @IsString() @MaxLength(2000) motivo!: string; // obbligatorio (D-261 §19): resta nel registro
}

/** Riconciliazione del bollettino nella forma delle pagine; esportata per la prova di coerenza con caricaDati. */
export function riconciliazione(S: Dati, id: string) {
  const b = S.bollettini.find((x) => x.id === id);
  if (!b) return null;
  const f = S.fornitori.get(b.mandante_id)!;
  const r = riconcilia(S, b);
  const aperto = b.stato === 'da_verificare';
  const lato = (l: Riconciliata['loro']) => l && { imponibile: num(l.imponibile), pct: num(l.pct), pct_nominale: num(l.pct_nominale), importo: Number(l.importo) };
  const contestate = r.righe.filter((x) => x.decisione?.esito === 'contestato').length;
  const n = (k: number, uno: string, piu: string) => `${k} ${k === 1 ? uno : piu}`;
  // D-119 §19: le correzioni di un bollettino contestato arrivano nel bollettino del mese dopo
  // (non si riapre né si sostituisce il mese contestato, D-56: uno per fornitore e mese)
  const meseDopo = b.mese === 12 ? { mese: 1, anno: b.anno + 1 } : { mese: b.mese + 1, anno: b.anno };
  // D-258 §19: un bollettino senza righe del fornitore è «righe non lette», non «Quadra» (mai 0 = 0 per dati mancanti)
  const senzaRighe = b.righe.length === 0;
  const azione = !aperto
    ? { tipo: 'chiuso', testo: b.stato === 'verificato' ? 'Bollettino verificato. Le provvigioni riconosciute sono acquisite.' : `Bollettino contestato: le correzioni del fornitore arrivano nel bollettino di ${MESI[meseDopo.mese - 1]} ${meseDopo.anno}.` }
    : senzaRighe ? { tipo: 'importa', testo: 'Nessuna riga letta dal PDF: importa le righe prima di chiudere il bollettino.' }
      : r.aperte ? { tipo: 'decidi', testo: `${n(r.aperte, 'riga da decidere', 'righe da decidere')} prima di chiudere il bollettino.` }
        : contestate ? { tipo: 'contesta', testo: `${n(contestate, 'riga da contestare', 'righe da contestare')} a ${f.nome}.` }
          : { tipo: 'verifica', testo: 'Tutte le righe sono quadrate o decise.' };
  return {
    id: b.id, mandante_id: b.mandante_id, fornitore: f.nome, maturazione: f.maturazione, mese: b.mese, anno: b.anno,
    linea: b.linea, // D-226 §19: in testata in sola lettura (il bollettino è di una linea sola)
    stato: b.stato, // da_verificare | verificato | contestato
    badge: aperto ? ((r.aperte || senzaRighe) ? 'da_verificare' : 'pronto') : b.stato,
    ricevuto: b.ricevuto, chiuso_il: b.chiuso_il, modificabile: aperto,
    // le righe vere del bollettino (dal PDF o inserite), non quelle del confronto: servono a sapere se
    // l'import dal PDF è ancora da fare (F7-A7, V12)
    righe_fornitore: b.righe.length,
    righe: r.righe.map((x) => ({
      id: x.id, documento_id: x.documento_id, numero: x.numero, data: x.data, tipo: x.tipo,
      pratica_id: x.pratica_id, cliente_id: x.cliente_id, cliente: x.cliente_id ? (S.clienti.get(x.cliente_id)?.nome ?? null) : null,
      categoria: x.categoria, // quadra · differenza · mancante · sconosciuta · storno · riaccredito · attesa_incasso · pagata_dopo
      gruppo: x.aperta ? 'da_decidere' : x.decisione ? 'decise' : x.incasso ? 'incassi' : 'quadrano',
      loro: lato(x.loro), noi: lato(x.noi),
      // D-126 §19: la differenza riga per riga arriva dal server; per una riga sconosciuta il motore non la
      // calcola (noi = null) e vale l'importo riconosciuto dal fornitore, come mostrava il prototipo (V12).
      differenza: num(x.differenza ?? (x.loro ? x.loro.importo : null)),
      aperta: x.aperta, incasso: x.incasso, pagamento: x.pagamento, giorni: x.giorni,
      annullata: x.annullata, // D-207: la riga è di una pratica annullata
      pagata_in: x.pagata_in ? (({ id, mese, anno }) => ({ id, mese, anno }))(S.bollettini.find((o) => o.id === x.pagata_in)!) : null,
      decisione: x.decisione, // {esito, motivo, da, il}; il nome di chi ha deciso lo aggiunge la rotta
      scelte: aperto && !x.incasso ? (SCELTE[x.categoria] ?? []) : [],
      // D-201 §19: il dettaglio delle righe del bollettino (gruppo) e la sua quota pagata
      righe: x.righe.map((r) => ({ id: r.id, importo: Number(r.importo), pct: num(r.pct), quota: num(r.quota) })),
      quota: num(x.quota), quote_diverse: x.quote_diverse,
    })),
    totali: { riconosciuto: Number(r.riconosciuto), calcolato: Number(r.atteso), differenza: Number(r.differenza), aperte: r.aperte, contestate },
    azione,
  };
}

const etichetta = (S: Dati, b: Dati['bollettini'][number]) => `${b.mese}/${b.anno} · ${S.fornitori.get(b.mandante_id)!.nome}`;

/** Blocchi in ordine fisso (D-51): prima la riga del fornitore, poi il bollettino; poi rilegge e ricalcola
 *  dal database. Solo un bollettino da verificare si modifica: chiuso = periodo chiuso. */
async function blocca(tx: Tx, id: bigint) {
  // ponytail: il fornitore di un bollettino non cambia, si legge prima del blocco; tutto il resto dopo
  const t = await tx.bollettini_testata.findUnique({ where: { id }, select: { mandante_id: true } });
  if (!t) throw new NotFoundException('Bollettino non trovato');
  await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${t.mandante_id} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM bollettini_testata WHERE id = ${id} FOR UPDATE`;
  const S = (await caricaDatiBollettino(tx, id))!; // una lettura sola del bollettino, dopo i blocchi
  const b = S.bollettini.find((x) => x.id === String(id))!;
  if (b.stato !== 'da_verificare') throw new ConflictException(`Bollettino ${b.stato}: è chiuso e non si modifica`);
  return { S, b, r: riconcilia(S, b) };
}

/** Importa in `bollettini_righe` le righe già lette dal PDF del bollettino (F7-A7): stanno in
 *  `documenti_in_arrivo.lettura_grezza.extract_result.righe`. Se il bollettino ha già righe non tocca
 *  niente; se la lettura non ha righe restituisce 0 (il bollettino resta vuoto, come prima). V12: si legge
 *  dal database. Gira dentro la transazione di chi chiama, con la testata già bloccata (V13).
 *  D-264 §19: la provvigione può stare solo in testata (percentuale unica e/o totale, con rettifiche):
 *  senza provvigione sulla riga si calcola imponibile × percentuale; ogni rettifica diventa una riga a sé;
 *  la somma si riporta al totale dichiarato (differenza di centesimi sulla riga più grande). */
export async function importaRigheDalPdf(tx: Tx, bollettinoId: bigint, arrivoId: bigint): Promise<number> {
  if (await tx.bollettini_righe.count({ where: { testata_id: bollettinoId } })) return 0;
  const t = await tx.bollettini_testata.findUnique({ where: { id: bollettinoId }, select: { mandante_id: true, mese: true, anno: true, stato: true } });
  const d = await tx.documenti_in_arrivo.findUnique({ where: { id: arrivoId }, select: { lettura_grezza: true } });
  if (!t || !d) return 0;
  // D-262 §19: un bollettino chiuso (verificato o contestato) non cambia in silenzio: niente righe, il documento
  // resta abbinato e letto e il bollettino si rifà con «Cancella il bollettino»
  if (t.stato !== 'da_verificare') return 0;
  const ris = (d.lettura_grezza as { extract_result?: Record<string, unknown> } | null)?.extract_result ?? {};
  const lette = ris.righe;
  if (!Array.isArray(lette)) return 0;
  // D-264 §19: la testata (percentuale, totale dichiarato, rettifiche); la percentuale vale solo se fidato
  const percentuale = importoLetto(ris.percentuale_provvigione);
  const totaleDichiarato = importoLetto(ris.totale_provvigione);
  const rettificheLette = Array.isArray(ris.rettifiche) ? (ris.rettifiche as Record<string, unknown>[]) : [];
  const campi = await tx.documenti_campi.findMany({ where: { documento_id: arrivoId }, select: { campo: true, affidabilita: true, posizione: true } });
  const meta = new Map(campi.map((c) => [c.campo, { affidabilita: c.affidabilita == null ? null : Number(c.affidabilita), posizione: c.posizione }]));
  const soglie = await soglieLettura(tx);
  const percentualeUsata = campoFidato(meta.get('percentuale_provvigione'), soglie.soglia_bassa) ? percentuale : null;
  const entro = new Date(Date.UTC(t.anno, t.mese, 0)).toISOString().slice(0, 10); // fine del mese del bollettino
  // D-259 §19: il numero letto dal PDF può differire da quello salvato (spazi, punti, barre, maiuscole):
  // si confronta normalizzato, solo lettere e cifre, su tutte le fatture del mandante.
  const normalizzaNumero = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '');
  const fatture = await tx.ordini_fornitore_documenti.findMany({
    where: { tipo: 'fattura', testata: { mandante_id: t.mandante_id } },
    select: { id: true, data: true, numero: true, importo: true, testata: { select: { cliente_id: true } } },
    orderBy: { data: 'desc' },
  });
  const dati: Prisma.bollettini_righeCreateManyInput[] = [];
  const riconosciuti: Prisma.Decimal[] = []; // per l'arrotondamento a fine import
  const provvigioneDi = (imponibile: number | null, i: number): Prisma.Decimal => {
    const letta = importoLetto(lette[i].provvigione, { conSegno: true });
    // la provvigione della riga conta solo se è scritta e fidato (non inventata); altrimenti la testata
    if (letta != null && campoFidato(meta.get(`righe[${i}].provvigione`), soglie.soglia_bassa)) return r2(letta);
    // D-264 corr. 1: il calcolo in Decimal con r2, i float sbagliano sui «,xx5»
    if (percentualeUsata != null && imponibile != null) return r2(new Prisma.Decimal(imponibile).times(percentualeUsata).div(100));
    return new Prisma.Decimal(0);
  };
  for (let i = 0; i < lette.length; i++) {
    const x = lette[i] as Record<string, unknown>;
    const numero = typeof x.numero_fattura === 'string' ? x.numero_fattura.trim() : '';
    const dataF = typeof x.data_fattura === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.data_fattura.trim()) ? x.data_fattura.trim() : null;
    // D-257 corr. 1: un solo parser; col segno conservato, perché nel bollettino uno storno è negativo
    const imponibile = importoLetto(x.importo, { conSegno: true }), quota = importoLetto(x.quota_pagata);
    const provvigione = provvigioneDi(imponibile, i);
    // documento del fornitore: numero esatto, poi normalizzato (D-259 §19); si disambigua per data, poi
    // importo, poi «il più recente entro il mese» (nessun limite inferiore: la fattura può essere di mesi
    // prima). Se i candidati che restano sono di clienti diversi non si sceglie in silenzio: la riga resta
    // «sconosciuta» (documento_id null, da decidere) invece di atterrare sul cliente sbagliato.
    const esatti = numero ? fatture.filter((c) => c.numero === numero) : [];
    const norm = normalizzaNumero(numero);
    const candidati = esatti.length ? esatti : (numero ? fatture.filter((c) => normalizzaNumero(c.numero) === norm) : []);
    let doc: (typeof candidati)[number] | null = null;
    if (candidati.length === 1) {
      doc = candidati[0];
    } else {
      let restanti = candidati;
      if (dataF) {
        const perData = candidati.filter((c) => iso(c.data) === dataF);
        if (perData.length === 1) doc = perData[0];
        else if (perData.length > 1) restanti = perData;
      }
      if (!doc && imponibile != null) {
        const perImporto = restanti.filter((c) => Math.abs(Number(c.importo) - imponibile) < 0.005);
        if (perImporto.length === 1) doc = perImporto[0];
        else if (perImporto.length > 1) restanti = perImporto;
      }
      if (!doc) {
        const clienti = new Set(restanti.map((c) => (c.testata.cliente_id ? String(c.testata.cliente_id) : '')));
        if (clienti.size <= 1) doc = restanti.find((c) => iso(c.data) <= entro) ?? null;
      }
    }
    dati.push({
      testata_id: bollettinoId, tipo_riga: 'provvigione',
      fattura_numero: numero, fattura_data: dataF ? new Date(dataF) : null,
      importo_merce: imponibile == null ? null : new Prisma.Decimal(imponibile),
      importo_riconosciuto: provvigione,
      // % = provvigione / imponibile × 100 a 2 decimali; null se l'imponibile manca o è 0
      pct_riconosciuta: imponibile ? r2(provvigione.div(imponibile).times(100)) : null,
      quota_pagata: quota == null ? null : new Prisma.Decimal(quota), // null = 100 % (D-201 §19)
      documento_id: doc?.id ?? null,
      cliente_id: doc?.testata.cliente_id ?? null,
    });
    riconosciuti.push(provvigione);
  }
  // D-264 §19: ogni rettifica della testata diventa una riga a sé (provvigione = importo × percentuale)
  for (const x of rettificheLette) {
    const importo = importoLetto(x.importo, { conSegno: true });
    const descrizione = typeof x.descrizione === 'string' && x.descrizione.trim() ? x.descrizione.trim().slice(0, 50) : 'Rettifica';
    const provvigione = importo != null && percentualeUsata != null ? r2(new Prisma.Decimal(importo).times(percentualeUsata).div(100)) : new Prisma.Decimal(0);
    dati.push({
      testata_id: bollettinoId, tipo_riga: 'provvigione',
      fattura_numero: descrizione, fattura_data: null,
      importo_merce: importo == null ? null : new Prisma.Decimal(importo),
      importo_riconosciuto: provvigione,
      pct_riconosciuta: null, quota_pagata: null,
      documento_id: null, cliente_id: null,
    });
    riconosciuti.push(provvigione);
  }
  // D-264 §19: la somma torna esattamente al totale dichiarato (differenza di centesimi sulla riga più grande)
  if (totaleDichiarato != null && riconosciuti.length) {
    const somma = r2(riconosciuti.reduce((s, x) => s.plus(x), new Prisma.Decimal(0)));
    const diff = r2(new Prisma.Decimal(totaleDichiarato).minus(somma));
    if (!diff.isZero() && diff.abs().lte(0.005 * riconosciuti.length + 0.005)) {
      let k = 0;
      riconosciuti.forEach((x, i) => { if (x.abs().gt(riconosciuti[k].abs())) k = i; });
      riconosciuti[k] = r2(riconosciuti[k].plus(diff));
      dati[k].importo_riconosciuto = riconosciuti[k];
      // D-264 §19: il centesimo di arrotondamento va nel registro (dichiarato vs somma calcolata)
      await logEvent(tx, {
        tipo: 'calcolo', azione: 'arrotonda', entita: 'bollettino', entita_id: bollettinoId, esito: 'successo',
        dettaglio: { etichetta: `${t.mese}/${t.anno}`, bollettino_id: String(bollettinoId), totale_dichiarato: totaleDichiarato, somma: Number(somma), differenza: Number(diff), riga: dati[k].fattura_numero },
      }, {});
    }
  }
  if (!dati.length) return 0;
  await tx.bollettini_righe.createMany({ data: dati });
  return dati.length;
}

const eventoRiga = (tx: Tx, S: Dati, b: Dati['bollettini'][number], x: Riconciliata, riga_id: bigint, prima: object, dopo: object, ctx: Contesto) => logEvent(tx, {
  tipo: 'crud', azione: 'update', entita: 'riga_bollettino', entita_id: riga_id, esito: 'successo',
  dettaglio: { etichetta: `${x.numero}${x.cliente_id ? ' · ' + (S.clienti.get(x.cliente_id)?.nome ?? '') : ''}`, riga_bollettino_id: String(riga_id), bollettino_id: b.id, prima, dopo },
}, ctx);

type Pratica = Dati['pratiche'][number];
type Documento = Pratica['documenti'][number];

/** D-207 §19: una riga del bollettino che punta a un documento di una pratica annullata è un'anomalia
 *  «pratica annullata» (una per bollettino): il riconoscimento va rimosso, la pratica non conta più. */
async function anomalieAnnullate(db: Prisma.TransactionClient | PrismaService, S: Dati, b: Dati['bollettini'][number], r: ReturnType<typeof riconcilia>) {
  const annullate = r.righe.filter((x) => x.annullata);
  if (annullate.length) {
    await apriAnomalia(db, {
      servizio: 'provvigioni', codice: 'provvigioni.pratica_annullata', chiave: String(b.id),
      messaggio: `Il bollettino di ${MESI[b.mese - 1]} ${b.anno} ha ${annullate.length === 1 ? 'una riga' : `${annullate.length} righe`} di ${annullate.length === 1 ? 'una pratica annullata' : 'pratiche annullate'}: non si riconosce.`,
      dettaglio: { bollettino_id: b.id, documenti: annullate.map((x) => ({ numero: x.numero, pratica_id: x.pratica_id })) },
    });
  } else {
    await chiudiAnomalia(db, 'provvigioni', 'provvigioni.pratica_annullata', String(b.id));
  }
}

/** Alla chiusura il mese è chiuso: per le fatture con storno, riaccredito o riconoscimento al pagamento
 *  lo stato d'incasso può cambiare. Scrive un evento per ogni documento che cambia (§15.2.5, F3-A3). */
async function eventiIncassi(tx: Tx, S: Dati, b: Dati['bollettini'][number], r: ReturnType<typeof riconcilia>, stato: string, ctx: Contesto) {
  const chiuso: Dati = { ...S, bollettini: S.bollettini.map((x) => (x.id === b.id ? { ...b, stato } : x)) };
  const perDocumento = new Map<string, { p: Pratica; d: Documento }>();
  for (const p of S.pratiche) for (const d of p.documenti) perDocumento.set(d.id, { p, d });
  for (const x of r.righe) {
    const nellaRiga = x.categoria === 'storno' || x.categoria === 'riaccredito' || x.pagamento;
    if (!x.id || !x.documento_id || !nellaRiga || x.tipo !== 'fattura') continue;
    const v = perDocumento.get(x.documento_id);
    if (!v) continue;
    const prima = statoIncasso(S, v.p, v.d), dopo = statoIncasso(chiuso, v.p, v.d);
    if (!prima || !dopo || prima.stato === dopo.stato) continue;
    await logEvent(tx, {
      tipo: 'stato', azione: 'change_state', entita: 'documento', entita_id: BigInt(v.d.id), esito: 'successo',
      dettaglio: {
        etichetta: `${v.d.numero} · Fattura`, prima: { stato_incasso: prima.stato }, dopo: { stato_incasso: dopo.stato },
        bollettino_id: b.id, tipo_riga: x.categoria === 'storno' || x.categoria === 'riaccredito' ? x.categoria : 'provvigione',
      },
    }, ctx);
  }
}

@Controller('bollettini')
export class BollettinoController {
  constructor(private readonly db: PrismaService) {}

  /** Dettaglio (§7.7): testata, righe a cerniera, totali, azione proposta. Carica solo i dati del bollettino. */
  @Get(':id')
  @Richiede('provvigioni.consulta')
  async dettaglio(@Param('id', ParseIntPipe) id: number) {
    const S = await caricaDatiBollettino(this.db, BigInt(id));
    const r = S && riconciliazione(S, String(id));
    if (!r) throw new NotFoundException('Bollettino non trovato');
    const b = S!.bollettini.find((x) => x.id === String(id))!;
    await anomalieAnnullate(this.db, S!, b, riconcilia(S!, b)); // D-207: anomalia «pratica annullata»
    const [t, utenti] = await Promise.all([
      this.db.bollettini_testata.findUniqueOrThrow({ where: { id: BigInt(id) }, select: { note: true, chiusore: { select: { nome: true } }, arrivati: { select: { id: true, file_nome: true }, take: 1 } } }),
      this.db.utenti.findMany({ where: { id: { in: r.righe.flatMap((x) => (x.decisione?.da ? [BigInt(x.decisione.da)] : [])) } }, select: { id: true, nome: true } }),
    ]);
    const nome = new Map(utenti.map((u) => [String(u.id), u.nome]));
    return {
      ...r, note: t.note, chiuso_da: t.chiusore?.nome ?? null,
      file: t.arrivati[0] ? { arrivo_id: String(t.arrivati[0].id), nome: t.arrivati[0].file_nome } : null,
      righe: r.righe.map((x) => ({ ...x, decisione: x.decisione && { ...x.decisione, da_nome: x.decisione.da ? (nome.get(x.decisione.da) ?? null) : null } })),
    };
  }

  /** Righe del PDF per un bollettino già creato e ancora vuoto (F7-A7): le legge dalla lettura salvata nel
   *  documento in arrivo legato al bollettino. Stessi blocchi di `blocca()` (D-51); 409 se ci sono già righe
   *  o se il bollettino non ha un PDF. */
  @Post(':id/righe/importa')
  @HttpCode(200)
  @Richiede('provvigioni.modifica')
  async importaRighe(@Param('id', ParseIntPipe) id: number) {
    await this.db.$transaction(async (tx) => {
      const { b } = await blocca(tx, BigInt(id));
      if (b.righe.length) throw new ConflictException('Il bollettino ha già le righe');
      const file = await tx.documenti_in_arrivo.findFirst({
        where: { abbinato_bollettino_id: BigInt(id) }, select: { id: true }, orderBy: { id: 'asc' },
      });
      if (!file) throw new ConflictException('Questo bollettino non ha un PDF da cui leggere le righe');
      await importaRigheDalPdf(tx, BigInt(id), file.id);
    });
    return this.dettaglio(id);
  }

  /** Testo della contestazione da mandare al fornitore (F3-A2b, §7.7): righe contestate con i due lati,
   *  la differenza e il motivo, calcolato dal server (V12). 409 se nessuna riga è contestata. */
  @Get(':id/contestazione')
  @Richiede('provvigioni.consulta')
  async contestazione(@Param('id', ParseIntPipe) id: number) {
    const S = await caricaDatiBollettino(this.db, BigInt(id));
    const r = S && riconciliazione(S, String(id));
    if (!r) throw new NotFoundException('Bollettino non trovato');
    const righe = r.righe.filter((x) => x.decisione?.esito === 'contestato');
    if (!righe.length) throw new ConflictException('Nessuna riga contestata');
    const mese = MESI[r.mese - 1] + ' ' + r.anno;
    const conDifferenza = righe.filter((x) => x.differenza != null);
    const totale = conDifferenza.reduce((s, x) => s.plus(x.differenza ?? 0), new Prisma.Decimal(0)).toNumber(); // A2-09: Decimal
    const riga = (x: (typeof righe)[number]) => {
      const chi = x.cliente ? ` (${x.cliente})` : '';
      const quando = x.data ? ` del ${dataIt(x.data)}` : '';
      const testo = x.categoria === 'mancante'
        ? `non compare nel bollettino, la provvigione attesa è ${euroIt(x.noi!.importo)} (${pctIt(x.noi!.pct ?? 0)})`
        : x.categoria === 'sconosciuta'
          ? `non ci risulta fra le nostre pratiche; voi riconoscete ${euroIt(x.loro!.importo)} (${pctIt(x.loro!.pct ?? 0)})`
          : `voi riconoscete ${euroIt(x.loro!.importo)} (${pctIt(x.loro!.pct ?? 0)}), noi calcoliamo ${euroIt(x.noi!.importo)} (${pctIt(x.noi!.pct ?? 0)})`;
      const differenza = x.differenza != null && x.categoria !== 'sconosciuta' ? ` Differenza ${euroIt(x.differenza)}.` : '';
      const motivo = x.decisione?.motivo ? ` Motivo: ${x.decisione.motivo}.` : '';
      return `- ${x.numero}${chi}${quando}: ${testo}.${differenza}${motivo}`;
    };
    return {
      oggetto: `Contestazione bollettino provvigioni ${mese} · ${r.fornitore}`,
      testo: [
        `Gentili colleghi di ${r.fornitore},`,
        `abbiamo verificato il bollettino provvigioni di ${mese} e vi segnaliamo:`,
        righe.map(riga).join('\n'),
        ...(conDifferenza.length ? [`Totale della differenza contestata: ${euroIt(totale)}.`] : []),
        'Vi chiediamo di inviarci il bollettino rettificato.',
        'Grazie,\nDecobrands SRL',
      ].join('\n\n'),
    };
  }

  /** Decisione su una riga del fornitore che non quadra (D-49): accettato · contestato (motivo obbligatorio); null annulla. */
  @Put(':id/righe/:rid/decisione')
  @Richiede('provvigioni.modifica')
  async decidiRiga(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('rid', ParseIntPipe) rid: number, @Body() d: Decisione) {
    return this.decidi(req, id, (x) => x.id === String(rid), d);
  }

  /** Decisione su un documento del mese che manca nel bollettino (D-56): attendere · contestato, in bollettini_attese. */
  @Put(':id/documenti/:did/decisione')
  @Richiede('provvigioni.modifica')
  async decidiDocumento(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('did', ParseIntPipe) did: number, @Body() d: Decisione) {
    return this.decidi(req, id, (x) => x.categoria === 'mancante' && x.documento_id === String(did), d);
  }

  private async decidi(req: Request, id: number, quale: (x: Riconciliata) => boolean, d: Decisione) {
    const ctx = contesto(req);
    let registroId: string | undefined;
    await this.db.$transaction(async (tx) => {
      const { S, b, r } = await blocca(tx, BigInt(id));
      const x = r.righe.find(quale);
      if (!x) throw new NotFoundException('Riga non trovata');
      const scelte = x.incasso ? [] : (SCELTE[x.categoria] ?? []);
      if (!scelte.length) throw new ConflictException('Questa riga quadra o è un incasso: non va decisa');
      if (d.decisione && !scelte.includes(d.decisione)) throw new BadRequestException(`Su questa riga si sceglie fra: ${scelte.join(', ')}`);
      const motivo = d.motivo?.trim() || null;
      if (d.decisione === 'contestato' && !motivo) throw new BadRequestException('Scrivi il motivo: comparirà nel testo della contestazione');
      const v = d.decisione && { decisione: d.decisione, decisione_motivo: motivo, deciso_da: ctx.utente_id ?? null, deciso_il: new Date() };
      const di = (y: { esito: string; motivo: string | null } | null) => ({ decisione: y?.esito ?? null, motivo: y?.motivo ?? null });
      const prima = di(x.decisione), dopo = di(d.decisione ? { esito: d.decisione, motivo } : null);
      if (x.categoria !== 'mancante') {
        // D-201 §19: la decisione su una riga del gruppo si applica a tutte le righe dello stesso documento
        const ids = x.righe.map((r) => r.id).filter((i): i is string => i != null).map((i) => BigInt(i));
        await tx.bollettini_righe.updateMany({ where: { id: { in: ids } }, data: v || { decisione: null, decisione_motivo: null, deciso_da: null, deciso_il: null } });
        registroId = String((await eventoRiga(tx, S, b, x, BigInt(x.id!), prima, dopo, ctx)).id);
        return;
      }
      const chiave = { testata_id: BigInt(id), documento_id: BigInt(x.documento_id!) };
      if (!v) {
        if (!(await tx.bollettini_attese.deleteMany({ where: chiave })).count) return; // niente da annullare
      } else {
        await tx.bollettini_attese.upsert({ where: { testata_id_documento_id: chiave }, create: { ...chiave, ...v }, update: v });
      }
      const ev = await logEvent(tx, {
        tipo: 'crud', azione: 'update', entita: 'bollettino', entita_id: BigInt(id), esito: 'successo',
        dettaglio: { etichetta: `${etichetta(S, b)} · ${x.numero} mancante`, bollettino_id: b.id, documento_id: x.documento_id, prima, dopo },
      }, ctx);
      registroId = String(ev.id);
    });
    const dettaglio = await this.dettaglio(id);
    return registroId ? { ...dettaglio, registro_id: registroId } : dettaglio;
  }

  /** Abbinamento a mano di una riga del fornitore a un documento fiscale dello stesso fornitore (§4.2.10 documento_id, D-34).
   *  Toglie la decisione presa prima: il confronto è un altro. */
  @Put(':id/righe/:rid/documento')
  @Richiede('provvigioni.modifica')
  async abbina(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Param('rid', ParseIntPipe) rid: number, @Body() a: Abbina) {
    const ctx = contesto(req);
    let registroId: string | undefined;
    await this.db.$transaction(async (tx) => {
      const { S, b, r } = await blocca(tx, BigInt(id));
      const riga = await tx.bollettini_righe.findUnique({ where: { id: BigInt(rid) } });
      if (!riga || riga.testata_id !== BigInt(id)) throw new NotFoundException('Riga non trovata');
      const doc = await tx.ordini_fornitore_documenti.findUnique({ where: { id: BigInt(a.documento_id) }, include: { testata: { select: { mandante_id: true } } } });
      if (!doc) throw new NotFoundException('Documento non trovato');
      if (!fiscale(doc.tipo)) throw new BadRequestException('Una riga del bollettino va su una fattura o una nota di credito'); // D-60
      if (String(doc.testata.mandante_id) !== b.mandante_id) throw new BadRequestException('Il documento è di un altro fornitore');
      // lo stesso documento sta su una sola riga dello stesso tipo (storno e riaccredito sono righe a parte, §5.14):
      // per id, o per numero se l'altra riga non è ancora abbinata (come suDocumento del motore). D-201 §19: nello
      // stesso bollettino più righe per la stessa fattura sono ammesse (Arte); il doppione resta solo fra bollettini diversi.
      const altra = await tx.bollettini_righe.findFirst({
        where: { id: { not: riga.id }, testata_id: { not: riga.testata_id }, tipo_riga: riga.tipo_riga, OR: [{ documento_id: doc.id }, { documento_id: null, fattura_numero: doc.numero, testata: { mandante_id: doc.testata.mandante_id } }] },
        include: { testata: { select: { mese: true, anno: true } } },
      });
      if (altra) throw new ConflictException(`Il documento ${doc.numero} è già sulla riga ${altra.fattura_numero} del bollettino ${altra.testata.mese}/${altra.testata.anno}`);
      const x = r.righe.find((y) => y.id === String(rid))!;
      // D-56: E (il nuovo) non manca più, la sua attesa si toglie; D (il vecchio) torna mancante e da decidere
      await tx.bollettini_attese.deleteMany({ where: { testata_id: riga.testata_id, documento_id: { in: [doc.id, ...(x.documento_id ? [BigInt(x.documento_id)] : [])] } } });
      await tx.bollettini_righe.update({ where: { id: riga.id }, data: { documento_id: doc.id, decisione: null, decisione_motivo: null, deciso_da: null, deciso_il: null } });
      registroId = String((await eventoRiga(tx, S, b, x, riga.id, { documento_id: x.documento_id }, { documento_id: String(doc.id) }, ctx)).id);
    });
    const dettaglio = await this.dettaglio(id);
    return registroId ? { ...dettaglio, registro_id: registroId } : dettaglio;
  }

  /** Chiusura (§6.2 punto 6, §5.11): verificato se tutte le righe quadrano o sono decise e nessuna è contestata,
   *  contestato se ce n'è almeno una contestata. Congela % e importo calcolati e abbina le righe ai documenti per id
   *  (D-34); da qui i documenti delle sue righe sono congelati (D-183) e la pagina resta in sola lettura.
   *  D-263 §19: il bollettino NON chiude il periodo del mandante (la chiusura per data è solo la liquidazione).
   *  Riapertura: la spec non la prevede. */
  @Put(':id/stato')
  @Richiede('provvigioni.modifica')
  async chiudi(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() c: Chiusura) {
    const ctx = contesto(req);
    let registroId: string | undefined;
    // ponytail: un UPDATE per riga; updateMany per gruppi se i bollettini superano qualche centinaio di righe
    await this.db.$transaction(async (tx) => {
      const { S, b, r } = await blocca(tx, BigInt(id));
      // D-226 §19: la linea si legge dal bollettino, mai dal browser (V12)
      if (c.linea !== undefined && c.linea !== b.linea) throw new BadRequestException('La linea non corrisponde a quella del bollettino');
      // D-258 §19: senza righe del fornitore non si verifica (0 = 0 per dati mancanti): prima si importano le righe dal PDF
      if (!b.righe.length) throw new ConflictException('Il bollettino non ha righe: importa le righe dal PDF prima di verificarlo');
      await anomalieAnnullate(tx, S, b, r); // D-207: chiude o apre l'anomalia «pratica annullata»
      const contestate = r.righe.filter((x) => x.decisione?.esito === 'contestato').length;
      if (r.aperte) throw new ConflictException(`Ci sono ${r.aperte} righe da decidere prima di chiudere il bollettino`);
      if (c.stato === 'verificato' && contestate) throw new ConflictException('Ci sono righe contestate: il bollettino va segnato come contestato');
      if (c.stato === 'contestato' && !contestate) throw new ConflictException('Nessuna riga contestata: il bollettino va segnato come verificato');
      // D-182 §19, D-199 §19, D-202 §19: una pratica con sconto medio (o un gruppo in modalità riga) sotto
      // la prima soglia non si chiude (provvigione da decidere)
      const anomala = S.pratiche.find((p) => anomaliaProvvigione(S, p));
      if (anomala) throw new ConflictException(`La pratica ${anomala.numero} ha ${descrizioneAnomalia(S, anomala)}: aggiungi lo scaglione al fornitore prima di chiudere il bollettino.`);
      for (const x of r.righe) {
        if (!x.id || !x.loro || !x.documento_id) continue; // righe del fornitore abbinate a un nostro documento
        const ids = x.righe.map((r) => r.id).filter((i): i is string => i != null).map((i) => BigInt(i));
        if (!ids.length) continue;
        const congela = !x.incasso && x.noi ? { pct_calcolata: x.noi.pct, importo_calcolato: x.noi.importo } : {};
        // D-201 §19: le righe del gruppo si abbinano tutte allo stesso documento; l'atteso congelato (con la
        // quota) si distribuisce in proporzione all'importo riconosciuto, l'ultima assorbe l'arrotondamento.
        const parti = congela.importo_calcolato != null && ids.length > 1
          ? (() => {
            const totale = x.loro!.importo;
            const quote = ids.slice(0, -1).map((_, i) => r2(x.noi!.importo.times(x.righe[i].importo).div(totale)));
            const ultima = r2(x.noi!.importo.minus(quote.reduce((s, p) => s.plus(p), new Prisma.Decimal(0))));
            return [...quote, ultima];
          })()
          : null;
        for (let i = 0; i < ids.length; i++) {
          const dati = congela.importo_calcolato != null ? { pct_calcolata: congela.pct_calcolata, importo_calcolato: parti ? parti[i] : congela.importo_calcolato } : {};
          await tx.bollettini_righe.update({ where: { id: ids[i] }, data: { documento_id: BigInt(x.documento_id!), ...dati } });
        }
      }
      // D-183: i documenti del bollettino si congelano (valori calcolati fissati con le regole di oggi)
      await congelaDocumenti(tx, S, r.righe.filter((x) => x.id && x.loro && x.documento_id).map((x) => x.documento_id!));
      // attese rimaste su documenti che ora sono su una riga (abbinati per numero): non valgono più (D-56)
      const mancanti = r.righe.filter((x) => x.categoria === 'mancante').map((x) => BigInt(x.documento_id!));
      await tx.bollettini_attese.deleteMany({ where: { testata_id: BigInt(id), documento_id: { notIn: mancanti } } });
      const note = c.note === undefined ? undefined : c.note?.trim() || null;
      await tx.bollettini_testata.update({ where: { id: BigInt(id) }, data: { stato: c.stato, chiuso_il: new Date(), chiuso_da: ctx.utente_id ?? null, note } });
      await eventiIncassi(tx, S, b, r, c.stato, ctx);
      const et = etichetta(S, b);
      const ev = await logEvent(tx, {
        tipo: 'calcolo', azione: 'verify', entita: 'bollettino', entita_id: BigInt(id), esito: 'successo',
        dettaglio: { etichetta: et, bollettino_id: b.id, periodo: { mese: b.mese, anno: b.anno }, importo_riconosciuto: Number(r.riconosciuto), importo_calcolato: Number(r.atteso), differenza_totale: Number(r.differenza) },
      }, ctx);
      registroId = String(ev.id);
      await logEvent(tx, {
        tipo: 'stato', azione: 'change_state', entita: 'bollettino', entita_id: BigInt(id), esito: 'successo',
        dettaglio: { etichetta: et, prima: { stato: b.stato }, dopo: { stato: c.stato }, motivo: note ?? null },
      }, ctx);
    }, { timeout: 30_000 }); // A3-08
    const dettaglio = await this.dettaglio(id);
    return registroId ? { ...dettaglio, registro_id: registroId } : dettaglio;
  }

  /** Cancellazione del bollettino (D-261 §19): in ogni stato, purché nessuna riga sia in una liquidazione
   *  chiusa (il subagente l'ha già incassata). Solo amministratore e superutente. In una transazione (V13):
   *  cancella righe, attese e testata; i documenti arrivati (PDF) tornano «da controllare» (staccati, non
   *  cancellati: si riabbinano o si sostituiscono); un evento nel registro. D-263: la chiusura per data del
   *  mandante (ultimaChiusura, solo liquidazione) non dipende dal bollettino, quindi non cambia cancellandolo. */
  @Delete(':id')
  @HttpCode(204)
  @Richiede('provvigioni.modifica')
  async cancella(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() c: Cancella) {
    const ruolo = req.utente?.ruolo;
    if (ruolo !== 'amministratore' && ruolo !== 'superutente') throw new ForbiddenException('La cancellazione di un bollettino è dell’amministratore');
    const motivo = c.motivo?.trim();
    if (!motivo) throw new BadRequestException('Scrivi il motivo: resterà nel registro');
    const ctx = contesto(req);
    await this.db.$transaction(async (tx) => {
      const t = await tx.bollettini_testata.findUnique({ where: { id: BigInt(id) }, select: { mandante_id: true } });
      if (!t) throw new NotFoundException('Bollettino non trovato');
      // blocchi in ordine fisso come blocca() (D-51): prima il mandante, poi la testata
      await tx.$queryRaw`SELECT id FROM mandanti WHERE id = ${t.mandante_id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM bollettini_testata WHERE id = ${BigInt(id)} FOR UPDATE`;
      const S = (await caricaDatiBollettino(tx, BigInt(id)))!;
      const b = S.bollettini.find((x) => x.id === String(id))!;
      // una riga già liquidata blocca: è stata pagata al subagente nella liquidazione chiusa
      const liquidata = await tx.bollettini_righe.findFirst({
        where: { testata_id: BigInt(id), liquidazione_id: { not: null } },
        select: { liquidazione: { select: { anno: true, trimestre: true, linea: true } } },
      });
      if (liquidata?.liquidazione) {
        const l = liquidata.liquidazione;
        throw new ConflictException(`Il bollettino ha una riga già nella liquidazione del ${l.trimestre}° trimestre ${l.anno} (linea ${l.linea}): gestisci prima quella liquidazione`);
      }
      const r = riconcilia(S, b);
      const et = etichetta(S, b);
      // D-261 §19: i documenti che questo bollettino aveva congelato alla verifica tornano liberi, ma solo se
      // non sono in una liquidazione né congelati anche da un altro bollettino chiuso (D-183). Stesso insieme
      // della verifica (righe del fornitore abbinate a un documento); il legame è univoco: un documento sta su
      // una sola riga dello stesso tipo fra bollettini diversi (controllo in `abbina`), una liquidazione lo
      // marca con liquidazione_id (escluso sotto). Il calcolo si ricalcola alla prossima verifica.
      const congelati = r.righe.filter((x) => x.id && x.loro && x.documento_id).map((x) => BigInt(x.documento_id!));
      let scongelati = 0;
      if (congelati.length) {
        const altrove = await tx.bollettini_righe.findMany({
          where: { documento_id: { in: congelati }, testata_id: { not: BigInt(id) }, testata: { stato: { in: ['verificato', 'contestato'] } } },
          select: { documento_id: true },
        });
        const occupati = new Set(altrove.map((x) => String(x.documento_id)));
        const liberi = congelati.filter((d) => !occupati.has(String(d)));
        if (liberi.length) {
          scongelati = (await tx.ordini_fornitore_documenti.updateMany({
            where: { id: { in: liberi }, congelato_il: { not: null }, liquidazione_id: null },
            data: { congelato_il: null },
          })).count;
        }
      }
      // il PDF (documenti_in_arrivo) non si cancella: torna «da controllare», si può riabbinare o sostituire
      await tx.documenti_in_arrivo.updateMany({ where: { abbinato_bollettino_id: BigInt(id) }, data: { abbinato_bollettino_id: null, stato: 'da_controllare' } });
      // D-207: l'anomalia «pratica annullata» del bollettino (se aperta) si chiude con lui
      await chiudiAnomalia(tx, 'provvigioni', 'provvigioni.pratica_annullata', String(id));
      await logEvent(tx, {
        tipo: 'crud', azione: 'delete', entita: 'bollettino', entita_id: BigInt(id), esito: 'successo',
        dettaglio: {
          etichetta: et, mandante_id: b.mandante_id, mese: b.mese, anno: b.anno, linea: b.linea,
          stato: b.stato, numero_righe: b.righe.length, importo_riconosciuto: Number(r.riconosciuto), documenti_scongelati: scongelati, motivo,
        },
      }, ctx);
      // righe e attese vanno via in cascata con la testata
      await tx.bollettini_testata.delete({ where: { id: BigInt(id) } });
    }, { timeout: 30_000 }); // A3-08
  }
}
