import { Controller, Get, Query, Req } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsIn, IsOptional } from 'class-validator';
import type { Request } from 'express';
import { permessiDi, Richiede } from './accesso';
import { erroriOggi } from './registro-api';
import { liquidazione } from './liquidazioni';
import { datiInCache } from './cache-dati';
import { type Dati, type Linea, LINEE, LINEA_RAPPRESENTANZA, giornoRoma } from './motore/dati';
import { abbinamento, analisiTrimestre, giorni, importoPratica, pagamentiDaSollecitare, piuGiorni, riconcilia, statoPratica, trimestre } from './motore/motore';
import { letturaConfig } from './impostazioni';
import { PrismaService } from './prisma.service';

// Pagina Oggi (F5-A1, §7.1): tutto quello che chiede un'azione, calcolato dal server (V12, D-28).
// I gruppi sono quelli del prototipo (M.daFare), nell'ordine di urgenza; il gruppo Documenti è acceso
// dall'ingresso dei documenti (F6, D-75). I testi dei solleciti e delle righe sono composti qui:
// il browser mostra e basta.

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const euro = (n: Prisma.Decimal | number) => Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dataIt = (s: string) => s.split('-').reverse().join('/');
const dataLunga = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });

/** Una conferma in ritardo, con quello che serve al gruppo di Oggi e al testo del sollecito. */
export interface Scaduta {
  id: string; numero: string; cliente_id: string; cliente: string; mandante_id: string; fornitore: string;
  data: string; scadenza: string; giorni: number; importo: Prisma.Decimal; codice: string;
}

/** Conferme in ritardo dal motore (`statoPratica`): una sola regola, quella del prototipo (§5.12). */
export function confermeInRitardo(S: Dati): Scaduta[] {
  const out: Scaduta[] = [];
  for (const p of S.pratiche) {
    const s = statoPratica(S, p);
    if (s.chiave !== 'scaduta' || !s.scadenza || s.giorni == null) continue;
    const ab = abbinamento(S, p.cliente_id, p.mandante_id, p.data);
    out.push({
      id: p.id, numero: p.numero, cliente_id: p.cliente_id, cliente: S.clienti.get(p.cliente_id)?.nome ?? '',
      mandante_id: p.mandante_id, fornitore: S.fornitori.get(p.mandante_id)?.nome ?? '', data: p.data,
      scadenza: s.scadenza, giorni: -s.giorni, importo: importoPratica(p), codice: ab?.codice ?? '—',
    });
  }
  return out.sort((a, b) => b.giorni - a.giorni || a.numero.localeCompare(b.numero));
}

type MeseBollettino = {
  mandante_id: bigint; fornitore: string; anno: number; mese: number; bollettino_id: bigint | null; stato: string | null;
  righe: number; documenti: number; entro: string; fine: string;
};

/** Gli ultimi dodici mesi e quello in corso, con il bollettino (o no) di ogni fornitore attivo: la stessa
 *  regola della matrice (§5.6, D-03), in SQL perché il periodo è troppo per il motore. Il periodo non si
 *  ferma all'anno di oggi: il bollettino di dicembre si sollecita a gennaio (A4-02). */
async function mesiBollettini(db: PrismaService, oggi: string, linea: Linea): Promise<MeseBollettino[]> {
  return db.$queryRaw<MeseBollettino[]>`
    WITH periodi AS (
      SELECT extract(month FROM g)::int AS mese, extract(year FROM g)::int AS anno,
             g::date AS inizio, (g + interval '1 month - 1 day')::date AS fine
      FROM generate_series(date_trunc('month', ${oggi}::date) - interval '12 months',
                           date_trunc('month', ${oggi}::date), interval '1 month') g
    )
    SELECT m.id AS mandante_id, coalesce(s.ragione_sociale, '') AS fornitore, p.anno, p.mese,
           b.id AS bollettino_id, b.stato,
           coalesce((SELECT count(*) FROM bollettini_righe r WHERE r.testata_id = b.id), 0)::int AS righe,
           (SELECT count(*) FROM ordini_fornitore_documenti d
              JOIN ordini_fornitore_testata t ON t.id = d.testata_id
             WHERE t.mandante_id = m.id AND t.linea = ${linea} AND d.tipo IN ('fattura', 'nota_credito')
               AND d.data BETWEEN p.inizio AND p.fine)::int AS documenti,
           to_char(p.inizio + interval '1 month'
                   + (least(28, greatest(1, m.giorno_bollettino)) - 1) * interval '1 day', 'YYYY-MM-DD') AS entro,
           to_char(p.fine, 'YYYY-MM-DD') AS fine
    FROM mandanti m
    JOIN clienti c ON c.id = m.cliente_id
    JOIN soggetti s ON s.id = c.soggetto_id
    CROSS JOIN periodi p
    LEFT JOIN bollettini_testata b ON b.mandante_id = m.id AND b.linea = ${linea} AND b.anno = p.anno AND b.mese = p.mese
    WHERE m.attivo
    ORDER BY s.ragione_sociale, p.anno, p.mese`;
}

const aperto = (m: MeseBollettino) => m.bollettino_id != null && m.stato !== 'verificato' && m.stato !== 'contestato';
const mancante = (m: MeseBollettino, oggi: string) => m.bollettino_id == null && m.fine < oggi && m.documenti > 0 && oggi > m.entro;

/** I numeri accanto alle voci del menu (§7.1, come CRM.Barra del prototipo): Oggi è quello che
 *  chiede un'azione, Documenti i file da controllare, Pratiche le conferme scadute, Bollettini
 *  gli aperti e i mancanti. Calcolati qui dal database (V12): il browser mostra e basta. */
export async function conteggiBarra(db: PrismaService, S: Dati, linea: Linea = LINEA_RAPPRESENTANZA) {
  const conferme = confermeInRitardo(S).length;
  const pagamenti = pagamentiDaSollecitare(S).length;
  const pratiche = S.pratiche.filter((p) => statoPratica(S, p).chiave === 'scaduta').length;
  const mesi = await mesiBollettini(db, S.oggi, linea);
  const bollettini = mesi.filter(aperto).length + mesi.filter((m) => mancante(m, S.oggi)).length;
  const documenti = await db.documenti_in_arrivo.count({
    // D-140: una regola sola, lo stato: chiusi sono `scartato` e `abbinato` (pratica o bollettino)
    where: { stato: { notIn: ['scartato', 'abbinato'] }, abbinato_pratica_id: null },
  });
  return { oggi: documenti + conferme + bollettini + pagamenti, documenti, pratiche, bollettini };
}

/** Quello che la pagina Oggi mostra, calcolato una volta sola; esportata per le prove con il giorno del prototipo.
 *  `conErrori`: il contatore *Errori di oggi* (§15.6) solo per chi ha `sistema.registro`. */
export async function calcolaOggi(db: PrismaService, S: Dati, conErrori = false, linea: Linea = LINEA_RAPPRESENTANZA) {
  const oggi = S.oggi;
  const conferme = confermeInRitardo(S);
  const pagamenti = pagamentiDaSollecitare(S);
  const mesi = await mesiBollettini(db, oggi, linea);
  const aperti = mesi.filter(aperto);
  const mancanti = mesi.filter((m) => mancante(m, oggi));
  // aperti: la riconciliazione dice se c'è qualcosa da decidere o solo da chiudere (come il prototipo)
  const vociBollettini = aperti.map((m) => {
    const b = S.bollettini.find((x) => x.id === String(m.bollettino_id));
    const r = b ? riconcilia(S, b) : null;
    return { anno: m.anno, mese: m.mese, fornitore: m.fornitore, id: String(m.bollettino_id), aperte: r?.aperte ?? null };
  });
  const daDecidere = await db.documenti_in_arrivo.findMany({
    where: { stato: { notIn: ['scartato', 'abbinato'] }, abbinato_pratica_id: null },
    orderBy: { ricevuto_il: 'asc' },
    select: {
      id: true, tipo: true, livello: true, stato: true, file_nome: true, letto_il: true, ricevuto_il: true,
      mandante: { include: { cliente: { include: { soggetto: { select: { ragione_sociale: true } } } } } },
      campi: { where: { campo: { in: ['numero', 'mese', 'data', 'codice_cliente', 'cliente', 'importo_totale', 'fornitore'] } }, select: { campo: true, valore_finale: true, valore_letto: true } },
    },
  });
  const documenti = daDecidere.length;

  const fornitoriConferme = new Set(conferme.map((c) => c.mandante_id)).size;
  const clientiPagamenti = new Set(pagamenti.map((p) => p.cliente_id)).size;
  const piuVecchia = (xs: { giorni: number }[]) => Math.max(0, ...xs.map((x) => x.giorni));
  const a = Number(oggi.slice(0, 4)), t = trimestre(oggi);
  // stessa `S` già caricata: il trimestre di Oggi non ricarica tutto il database a ogni richiesta
  const liquid = await liquidazione(db, a, t, oggi, linea, S);
  const atteso = analisiTrimestre(S, a, t).totale.prese;
  const riconosciuto = S.bollettini
    .filter((b) => b.anno === a && Math.floor((b.mese - 1) / 3) + 1 === t)
    .flatMap((b) => b.righe)
    .reduce((s, r) => s.plus(r.importo), new Prisma.Decimal(0));

  const fare = conferme.length + documenti + aperti.length + mancanti.length + pagamenti.length;
  const fino = piuGiorni(oggi, 15);
  const scadenze: { data: string; testo: string; dettaglio: string; href: string; giorni: number }[] = [];
  for (const p of S.pratiche) {
    const s = statoPratica(S, p);
    if (s.chiave === 'attesa' && s.scadenza && s.scadenza <= fino) {
      scadenze.push({
        data: s.scadenza, testo: `Conferma attesa di ${p.numero}`,
        dettaglio: `${S.fornitori.get(p.mandante_id)?.nome ?? ''} · ${S.clienti.get(p.cliente_id)?.nome ?? ''}`,
        href: '/pratiche/' + p.id, giorni: giorni(oggi, s.scadenza),
      });
    }
  }
  // il mese scorso, anno compreso: a gennaio è dicembre dell'anno prima (A4-02)
  const scorso = new Date(oggi + 'T12:00:00Z');
  scorso.setUTCDate(1);
  scorso.setUTCMonth(scorso.getUTCMonth() - 1);
  const scorsoAnno = scorso.getUTCFullYear(), scorsoMese = scorso.getUTCMonth() + 1;
  for (const m of mesi) {
    if (m.anno !== scorsoAnno || m.mese !== scorsoMese) continue;
    if (m.bollettino_id == null && m.fine < oggi && m.documenti > 0 && oggi <= m.entro && m.entro <= fino) {
      scadenze.push({
        data: m.entro, testo: `Bollettino di ${MESI[m.mese - 1]} ${m.anno} di ${m.fornitore}`,
        dettaglio: `${m.documenti} ${m.documenti === 1 ? 'documento atteso' : 'documenti attesi'}`, href: '/bollettini',
        giorni: giorni(oggi, m.entro),
      });
    }
  }
  const lim = { a: liquid.trimestri[t - 1].a };
  if (lim.a <= piuGiorni(oggi, 31)) {
    scadenze.push({
      data: lim.a, testo: `Fine del ${t}° trimestre`, dettaglio: 'poi si chiude la liquidazione ai subagenti',
      href: `/liquidazioni/${a}/${t}`, giorni: giorni(oggi, lim.a),
    });
  }
  scadenze.sort((x, y) => x.data.localeCompare(y.data));

  const operazioni = await db.registro.findMany({
    where: { genere: 'evento' },
    orderBy: { id: 'desc' }, take: 6,
    select: { codice: true, dettaglio: true, ts: true, utente: { select: { nome: true } } },
  });
  // §15.6: il contatore degli errori di oggi solo per chi apre il registro (sistema.registro)
  const errori = conErrori ? await erroriOggi(db, oggi) : null;

  const riquadri = [
    {
      id: 'conferme', etichetta: 'Conferme in ritardo', valore: String(conferme.length),
      variante: conferme.length ? 'errore' : 'ok',
      dettagli: conferme.length
        ? [{ testo: `la più vecchia da ${piuVecchia(conferme)} giorni` }, { testo: `${fornitoriConferme} ${fornitoriConferme === 1 ? 'fornitore da sollecitare' : 'fornitori da sollecitare'}` }]
        : [{ testo: 'nessuna' }],
    },
    {
      id: 'documenti', etichetta: 'Documenti in coda', valore: String(documenti), variante: documenti ? 'primario' : 'ok',
      dettagli: [{ testo: documenti ? 'da controllare e abbinare' : 'nessun documento in coda' }],
      disponibile: true,
    },
    {
      id: 'bollettini', etichetta: 'Bollettini', valore: String(aperti.length + mancanti.length),
      variante: aperti.length + mancanti.length ? 'attesa' : 'ok',
      dettagli: [{ testo: `${aperti.length} da verificare o chiudere` }, { testo: `${mancanti.length} da sollecitare` }],
    },
    {
      id: 'pagamenti', etichetta: 'Pagamenti dei clienti', valore: String(pagamenti.length),
      variante: pagamenti.length ? 'errore' : 'ok',
      dettagli: pagamenti.length
        ? [{ testo: `${clientiPagamenti} ${clientiPagamenti === 1 ? 'cliente da sollecitare' : 'clienti da sollecitare'}` }, { testo: `il più vecchio da ${piuVecchia(pagamenti.map((p) => ({ giorni: p.stato.giorni })))} giorni` }]
        : [{ testo: 'nessuna fattura non pagata' }],
    },
  ];

  const TIPO_DOC: Record<string, string> = {
    ordine: 'ordine', conferma: 'conferma', proforma: 'proforma', fattura: 'fattura',
    nota_credito: 'nota di credito', pagamento: 'pagamento', bollettino: 'bollettino', altro: 'documento',
  };
  const valore = (d: (typeof daDecidere)[number], campo: string) => {
    const c = d.campi.find((x) => x.campo === campo);
    return c?.valore_finale ?? c?.valore_letto ?? null;
  };
  const vociDocumenti = daDecidere.map((d) => {
    const numero = valore(d, 'numero');
    // il nome letto dal documento (campo `fornitore`) vale finché il fornitore non è abbinato a un'anagrafica
    const fornitore = d.mandante?.cliente?.soggetto?.ragione_sociale ?? valore(d, 'fornitore') ?? 'mandante non riconosciuto';
    const tipoDoc = TIPO_DOC[d.tipo ?? 'altro'] ?? 'documento';
    // bollettino e ordine hanno un'azione propria; gli altri si abbinano. Finché non è letto si dice
    // il file; dopo la lettura tipo e numero, altrimenti tipo e file.
    let titolo: string;
    let azione: string;
    if (d.tipo === 'bollettino') {
      const mese = Number(valore(d, 'mese'));
      const nomeMese = Number.isInteger(mese) && mese >= 1 && mese <= 12 ? MESI[mese - 1] : '';
      titolo = `Registra il bollettino di ${nomeMese} di ${fornitore}`.replace('  ', ' ');
      azione = 'Apri';
    } else if (d.tipo === 'ordine') {
      titolo = `Apri la pratica dell’ordine ${numero ?? d.file_nome}`.trim();
      azione = 'Apri';
    } else {
      titolo = d.letto_il == null ? `Abbina ${d.file_nome}` : `Abbina ${tipoDoc} ${numero ?? d.file_nome}`;
      azione = 'Abbina';
    }
    const motivo = d.stato === 'errore' ? 'errore' : d.livello === 'bassa' ? 'affidabilità bassa' : 'da controllare';
    const pezzi: string[] = [fornitore];
    const cliente = valore(d, 'codice_cliente') ?? valore(d, 'cliente');
    if (cliente) pezzi.push(cliente);
    const importo = valore(d, 'importo_totale');
    if (importo != null && importo !== '' && Number.isFinite(Number(importo))) pezzi.push(euro(Number(importo)));
    const dataDoc = valore(d, 'data');
    if (dataDoc) pezzi.push(dataIt(dataDoc));
    pezzi.push(motivo);
    const inCoda = giorni(giornoRoma(d.ricevuto_il), oggi);
    pezzi.push(inCoda <= 0 ? 'arrivato oggi' : inCoda === 1 ? '1 giorno in coda' : `${inCoda} giorni in coda`);
    return {
      tipo: (d.livello === 'bassa' ? 'errore' : 'primario') as 'errore' | 'primario',
      titolo,
      dettaglio: pezzi.join(' · '),
      href: '/documenti/' + d.id,
      azione,
    };
  });

  const gruppi = [
    {
      id: 'conferme', titolo: 'Conferme in ritardo', variante: 'errore', tipo: 'errore', disponibile: true, conta: conferme.length,
      vuoto: 'Nessuna conferma in ritardo.',
      voci: conferme.map((c) => ({
        tipo: 'errore', titolo: `Sollecita la conferma di ${c.numero}`,
        dettaglio: `${c.fornitore} · ${c.cliente} · in ritardo da ${c.giorni} giorni`,
        href: '/pratiche/' + c.id, azione: 'Apri', extra: `${c.giorni} gg`,
      })),
    },
    {
      id: 'documenti', titolo: 'Documenti da decidere', variante: 'primario', tipo: 'primario', disponibile: true, conta: vociDocumenti.length,
      voci: vociDocumenti, vuoto: 'Nessun documento richiede una decisione.',
    },
    {
      id: 'bollettini', titolo: 'Bollettini', variante: 'attesa', tipo: 'attesa', disponibile: true, conta: aperti.length + mancanti.length,
      vuoto: 'Nessun bollettino da verificare.',
      voci: [
        ...vociBollettini.map((v) => ({
          tipo: 'attesa',
          titolo: v.aperte ? `Verifica il bollettino di ${MESI[v.mese - 1]} ${v.anno} di ${v.fornitore}` : `Chiudi il bollettino di ${MESI[v.mese - 1]} ${v.anno} di ${v.fornitore}`,
          dettaglio: v.aperte == null ? 'da verificare' : v.aperte === 1 ? '1 riga non quadra' : v.aperte > 0 ? `${v.aperte} righe non quadrano` : 'tutte le righe quadrano',
          href: '/bollettini/' + v.id, azione: v.aperte ? 'Verifica' : 'Chiudi',
        })),
        ...mancanti.map((m) => ({
          tipo: 'errore', titolo: `Sollecita il bollettino di ${MESI[m.mese - 1]} ${m.anno} di ${m.fornitore}`,
          dettaglio: `${m.documenti} ${m.documenti === 1 ? 'documento atteso' : 'documenti attesi'}`, href: '/bollettini', azione: 'Vedi',
        })),
      ],
    },
    {
      id: 'pagamenti', titolo: 'Pagamenti da sollecitare', variante: 'errore', tipo: 'errore', disponibile: true, conta: pagamenti.length,
      vuoto: 'Nessuna fattura non pagata.',
      voci: pagamenti.map((p) => ({
        tipo: 'errore',
        titolo: (p.stato.stato === 'insoluta' ? 'Sollecita il pagamento della fattura ' : 'Verifica l’incasso della fattura ') + p.numero,
        dettaglio: `${p.cliente} · ${p.fornitore} · ${euro(p.importo)} · ${p.stato.giorni} giorni` +
          (p.stato.solleciti ? ` · sollecitata ${p.stato.solleciti} ${p.stato.solleciti === 1 ? 'volta' : 'volte'}` : ''),
        href: '/pratiche/' + p.pratica_id, azione: 'Apri', extra: `${p.stato.giorni} gg`,
      })),
    },
  ];

  return {
    oggi, aggiornato_il: new Date().toISOString(),
    // §7.9: il connettore di lettura non scelto (o non utilizzabile) → i file restano in coda (V12)
    lettura_configurata: (await letturaConfig(db))?.connettore === 'llamacloud_eu',
    sottotitolo: dataLunga(oggi) + ' · ' + (fare ? `${fare} ${fare === 1 ? 'cosa da fare' : 'cose da fare'}` : 'niente in sospeso'),
    riquadri, gruppi, scadenze,
    operazioni: operazioni.map((r) => ({
      testo: (r.dettaglio as { etichetta?: string } | null)?.etichetta ?? r.codice,
      quando: r.ts.toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''),
      chi: r.utente?.nome ?? 'Sistema',
    })),
    registro_href: '/registro',
    ...(errori == null ? {} : { errori_oggi: { conteggio: errori, href: '/registro?da=oggi' } }),
    trimestre: {
      anno: a, trimestre: t, nome: liquid.trimestri[t - 1].nome, etichetta: liquid.stato.etichetta,
      avanzamento: liquid.stato.avanzamento, giorni: giorni(oggi, lim.a),
      atteso: Number(atteso), riconosciuto: Number(riconosciuto),
      da_liquidare: liquid.riepilogo?.provvigione ?? 0, bloccato: liquid.riepilogo?.in_attesa ?? 0,
      href: `/liquidazioni/${a}/${t}`,
    },
  };
}

class FiltroOggi {
  @IsOptional() @IsIn(LINEE) linea?: Linea; // D-226 §19: la linea delle viste di periodo
}

@Controller('oggi')
export class OggiController {
  constructor(private readonly db: PrismaService) {}

  /** I numeri del menu (barra laterale): Oggi, Documenti, Pratiche, Bollettini. */
  @Get('conteggi')
  @Richiede('provvigioni.consulta')
  async conteggi(@Query() q: FiltroOggi) {
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const S = await datiInCache(this.db, giornoRoma(new Date()), linea); // D-253 §19
    return conteggiBarra(this.db, S, linea);
  }

  /** La pagina Oggi (§7.1): riquadri, gruppi, scadenze, ultime operazioni e trimestre in corso. */
  @Get()
  @Richiede('provvigioni.consulta')
  async pagina(@Req() req: Request, @Query() q: FiltroOggi) {
    const linea = q.linea ?? LINEA_RAPPRESENTANZA;
    const oggi = giornoRoma(new Date());
    const S = await datiInCache(this.db, oggi, linea); // D-253 §19
    const conErrori = permessiDi(req.utente!.ruolo, req.livelli ?? {}).includes('sistema.registro');
    return calcolaOggi(this.db, S, conErrori, linea);
  }
}
