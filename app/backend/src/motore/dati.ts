import { Prisma } from '@prisma/client';

// Lettore del motore (§10, F0-A5): carica dal database quello che serve ai calcoli e lo mette nella
// forma dei dati del prototipo (M.S), così le funzioni di motore.ts restano quelle di motore.js.
// Importi sempre Prisma.Decimal, date come 'aaaa-mm-gg', id come stringhe.
// ponytail: caricaDati carica tutto (bollettini, liquidazioni, analisi); il dettaglio della pratica usa
// caricaDatiPratica, quello del bollettino caricaDatiBollettino. Filtrare per periodo o fornitore anche gli altri quando i dati cresceranno.

type Db = Prisma.TransactionClient;
const Dec = Prisma.Decimal;
const ZERO = new Dec(0);
const id = (x: bigint) => String(x);

/** D-225 §19: `030` DIREZIONALE = Decobrands stessa, non un subagente da pagare. Un solo punto di
 *  verità, usato dal motore (componi) e da chi elenca i subagenti: nei calcoli vale «nessun subagente». */
export const CODICE_DIREZIONE = '030';
/** D-226 §19: le due linee (Rappresentanza = agenzia di oggi, Distribuzione = vendita diretta). Un solo
 *  punto di verità per il tipo; la colonna `linea` sulle tabelle dei fatti ha lo stesso CHECK. */
export type Linea = 'rappresentanza' | 'distribuzione';
export const LINEA_RAPPRESENTANZA: Linea = 'rappresentanza';
/** D-226 §19: i valori ammessi, per la validazione class-validator (`IsIn`) e per il CHECK del database. */
export const LINEE = ['rappresentanza', 'distribuzione'] as const;
/** D-236 §19: nome della linea per i messaggi rivolti a chi usa l'app. */
export const nomeLinea = (linea: Linea) => linea === LINEA_RAPPRESENTANZA ? 'Rappresentanza' : 'Distribuzione';
/** D-243 §19: un mandante è abilitato alla Rappresentanza se esiste (e non è disattivato). Un solo punto
 *  che dice «questo mandante è attivo» (dato nostro, non di Integra). */
export async function mandanteAbilitato(db: Db, mandante_id: bigint): Promise<boolean> {
  const m = await db.mandanti.findUnique({ where: { id: mandante_id }, select: { attivo: true } });
  return !!m && m.attivo;
}
/** Nome di un agente/subagente dal suo soggetto (D-225): persona = nome cognome, altrimenti ragione sociale. */
export const nomeAgente = (s: { ragione_sociale: string; cognome: string | null; nome: string | null }) =>
  (s.cognome || s.nome) ? [s.nome, s.cognome].filter(Boolean).join(' ') : s.ragione_sociale;
/** Riga della fotografia di una liquidazione chiusa (liquidazioni.totali.documenti): importi come testo, pct come numero. */
type FotoDoc = { documento_id: string; subagente_id: string; provvigione: string; pct: number; importo: string; voce?: string | null };
/** Giorno 'aaaa-mm-gg' di una colonna DATE (mezzanotte UTC). */
export const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Giorno a Roma di un TIMESTAMPTZ. */
export const giornoRoma = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });

/** Testata con righe e documenti: quello che serve al motore per una pratica. */
export const CON_PRATICA = {
  righe: { orderBy: { numero_riga: 'asc' } },
  documenti: { orderBy: { id: 'asc' }, include: { correzione: true, arrivo: { select: { file_nome: true } } } },
} satisfies Prisma.ordini_fornitore_testataInclude;
export type Testata = Prisma.ordini_fornitore_testataGetPayload<{ include: typeof CON_PRATICA }>;

const riga = (r: Testata['righe'][number]) => {
  const qta = r.quantita ?? ZERO, prezzo = r.prezzo_unitario ?? ZERO;
  // D-49 §19: il mezzo si allontana dallo zero (HALF_UP), anche sui negativi (resi): −0,005 → −0,01.
  // D-183 §19: spesa = riga non merce (trasporto, imballo, «Fracht»): fuori da lordo/netto dello sconto medio e dalla base.
  return { codice: r.codice, descrizione: r.descrizione, qta, prezzo, importo: r.importo ?? qta.times(prezzo).toDecimalPlaces(2, Dec.ROUND_HALF_UP), spesa: r.spesa };
};

/** Tipi di documento della pratica (D-60 §19); solo i fiscali toccano le provvigioni. */
export const TIPI_DOCUMENTO = ['ordine', 'conferma', 'proforma', 'fattura', 'nota_credito', 'pagamento', 'altro'] as const;
export type TipoDocumento = (typeof TIPI_DOCUMENTO)[number];
export const fiscale = (tipo: string) => tipo === 'fattura' || tipo === 'nota_credito';

/** Valori calcolati e congelati di un documento fiscale (D-183 §19): importi come testo al centesimo,
 *  mai virgola mobile. `regola` = versione della regola con cui sono stati calcolati. */
export type CalcoloDocumento = {
  base: string; // base della provvigione = netto − spese escluse
  spese: string; // spese escluse dalla base (0 se il fornitore le include)
  netto: string; // importo del documento (netto)
  sconto_medio: string | null; // % sul lordo di merce; null se riserva (sconto dell'agenzia)
  scaglione: string | null; // soglia dello scaglione; null se sotto la prima soglia (anomalia) o in modalità riga
  pct_agente: string | null; // % che il fornitore riconosce a Decobrands (in modalità riga: effettiva = provvigione ÷ base)
  pct_subagente: string | null; // % al subagente (la regola applicata; in modalità riga: effettiva)
  provvigione_agente: string | null; // base × pct_agente; per la nota su fattura congelata è la differenza (D-197)
  provvigione_subagente: string | null; // quota del subagente sulla base; per la nota su fattura congelata la differenza (D-197)
  regola: string;
  // D-199 §19: come si raggruppano le righe per lo scaglione (documento | riga) e chi lo decide
  // (assenti nei valori salvati prima di D-199: si leggono come «documento»)
  raggruppamento?: string;
  raggruppamento_da?: string; // fornitore | pratica
  // D-200 §19: come si sceglie la soglia (a fascia o solo sconti esatti); assente nei valori salvati prima di D-200: si legge come false
  scaglioni_esatti?: boolean;
  // D-199 §19: solo in modalità riga, i gruppi per sconto di riga
  gruppi?: GruppoRiga[];
  // D-197 §19: come è calcolata la provvigione di una nota su fattura congelata (differenza della coppia)
  differenza_nota?: { base_coppia: string; agente_coppia: string; subagente_coppia: string; agente_fissata: string; subagente_fissata: string } | null;
};

/** Gruppo di righe con lo stesso sconto in modalità riga (D-199 §19): importi come testo al centesimo. */
export type GruppoRiga = {
  sconto: string; // % sconto di riga
  base: string; // somma degli importi del gruppo
  scaglione: string | null; // soglia dello scaglione; null se sotto la prima soglia (anomalia)
  pct_agente: string | null; // % dal fornitore sullo scaglione
  pct_sub: string | null; // % al subagente (eccezione personale o standard)
  provvigione_agente: string | null; // base × pct_agente
  provvigione_sub: string | null; // base × pct_sub
};

/** Una pratica nella forma del motore (M.S.pratiche). */
export const praticaDaDb = (t: Testata) => {
  // documenti solo tracciati (D-60): ordini, conferme, proforma, pagamenti, altri; nessun effetto sulle provvigioni.
  // D-174 §19: una conferma/proforma sostituita (superato_da non null) resta in archivio ma non conta.
  const tracciati = (tipo: TipoDocumento) => t.documenti.filter((d) => d.tipo === tipo).map((d) => ({ id: id(d.id), numero: d.numero, data: iso(d.data), importo: d.importo, superato: d.superato_da != null, primo_documento_conferma: d.primo_documento_conferma ?? null }));
  return {
    id: id(t.id), numero: t.numero_ordine, mandante_id: id(t.mandante_id), cliente_id: id(t.cliente_id), data: iso(t.data_ordine),
    raggruppamento: t.raggruppamento ?? null, // D-199: deroga della pratica (null = come il fornitore)
    annullata: t.annullata_il != null, // D-207: davanti a ogni stato ricavato dai documenti
    ordini: tracciati('ordine'), conferme: tracciati('conferma'), proforma: tracciati('proforma'), pagamenti: tracciati('pagamento'),
    // tre fotografie delle righe (§4.2.8): più ordini e più fatture della stessa fase si sommano (confronto)
    righe: {
      ordine: t.righe.filter((r) => r.fase === 'ordine').map(riga),
      conferma: t.righe.filter((r) => r.fase === 'conferma').map(riga),
      fattura: t.righe.filter((r) => r.fase === 'fattura').map(riga),
    },
    // documenti fiscali: fatture e note di credito (§4.2.7.1), importo negativo per le note
    documenti: t.documenti.filter((d) => fiscale(d.tipo)).map((d) => ({
      id: id(d.id), tipo: d.tipo, numero: d.numero, data: iso(d.data), importo: d.importo,
      fattura_id: d.fattura_id ? id(d.fattura_id) : null, // nota di credito → fattura stornata, per id (D-34)
      liquidazione_id: d.liquidazione_id ? id(d.liquidazione_id) : null,
      // segnalazione a mano del fornitore (§5.14): vince sui bollettini se non è più vecchia
      incasso: d.fonte_incasso === 'manuale' ? { stato: d.stato_incasso, dal: iso((d.stato_incasso === 'insoluta' ? d.insoluta_dal : d.pagata_il) ?? d.data), nota: d.nota_incasso } : null,
      solleciti: d.solleciti, sollecitata_il: d.sollecitata_il ? iso(d.sollecitata_il) : null,
      correzione: d.correzione ? { tipo: d.correzione.tipo, valore: d.correzione.valore, motivo: d.correzione.motivo } : null,
      // D-265: sconto per pagamento anticipato a mano (€); null = automatico
      sconto_anticipato: d.sconto_anticipato != null ? d.sconto_anticipato.toFixed(2) : null,
      sconto_anticipato_motivo: d.sconto_anticipato_motivo,
      // D-183 §19: valori calcolati salvati e congelamento (JSON) + le righe del documento (per le spese)
      calcolo: (d.calcolo as CalcoloDocumento | null) ?? null,
      congelato_il: d.congelato_il ? iso(d.congelato_il) : null,
      righe: t.righe.filter((r) => r.documento_id === d.id).map(riga),
    })),
  };
};

export type Pratica = ReturnType<typeof praticaDaDb>;
export type Documento = Pratica['documenti'][number];

const CON_RIGHE = { righe: { orderBy: { id: 'asc' } }, attese: { orderBy: { id: 'asc' } } } satisfies Prisma.bollettini_testataInclude;
type Mandante = Prisma.mandantiGetPayload<{ include: { cliente: { include: { soggetto: true } } } }>;
type Righe = {
  mandanti: Mandante[];
  clienti: Prisma.clientiGetPayload<{ include: { soggetto: true } }>[];
  agenti: Prisma.agentiGetPayload<{ include: { soggetto: true } }>[];
  scaglioni: Prisma.provvigioni_scaglioniGetPayload<object>[];
  eccezioni: Prisma.provvigioni_eccezioniGetPayload<object>[];
  interscambio: Prisma.interscambioGetPayload<object>[];
  testate: Testata[];
  bollettini: Prisma.bollettini_testataGetPayload<{ include: typeof CON_RIGHE }>[];
  liquidazioni: Prisma.liquidazioniGetPayload<object>[];
};

/** `oggi` come nel prototipo (M.oggi): le prove lo fissano al 04/09/2026. D-226 §19: `linea` carica
 *  solo i fatti (pratiche, bollettini, liquidazioni, percentuali, agenzie) di quella linea; default
 *  Rappresentanza, così nulla cambia per chi non la passa. D-243 §19: la Rappresentanza carica i
 *  **mandanti** (il loro nome viene dal cliente → soggetto) e i loro fatti. */
export async function caricaDati(db: Db, oggi = giornoRoma(new Date()), linea: Linea = LINEA_RAPPRESENTANZA) {
  // D-243 §19: solo i mandanti attivi (e i loro fatti) entrano nelle viste di periodo; il dettaglio
  // di una pratica o di un bollettino usa caricaDatiPratica/caricaDatiBollettino, che non filtrano.
  const mandanti = await db.mandanti.findMany({ where: { attivo: true }, include: { cliente: { include: { soggetto: true } } }, orderBy: { id: 'asc' } });
  const mids = mandanti.map((m) => m.id);
  const [clienti, agenti, scaglioni, eccezioni, interscambio, testate, bollettini, liquidazioni] = await Promise.all([
    db.clienti.findMany({ include: { soggetto: true } }),
    db.agenti.findMany({ where: { agenzie: { some: { linea, mandante_id: { in: mids } } } }, include: { soggetto: true } }),
    db.provvigioni_scaglioni.findMany({ where: { linea, mandante_id: { in: mids } }, orderBy: { id: 'asc' } }),
    db.provvigioni_eccezioni.findMany({ where: { linea, mandante_id: { in: mids } } }),
    db.interscambio.findMany({ where: { linea, mandante_id: { in: mids } }, orderBy: { id: 'asc' } }),
    db.ordini_fornitore_testata.findMany({ where: { linea, mandante_id: { in: mids } }, orderBy: { id: 'asc' }, include: CON_PRATICA }),
    db.bollettini_testata.findMany({ where: { linea, mandante_id: { in: mids } }, orderBy: { id: 'asc' }, include: CON_RIGHE }),
    db.liquidazioni.findMany({ where: { linea }, orderBy: [{ anno: 'asc' }, { trimestre: 'asc' }] }),
  ]);
  return componi(oggi, { mandanti, clienti, agenti, scaglioni, eccezioni, interscambio, testate, bollettini, liquidazioni });
}

/** Solo i dati che il dettaglio di una pratica legge (D-52 §19, §7.3): la pratica, il suo cliente e
 *  fornitore, scaglioni ed eccezioni del fornitore, le agenzie cliente × fornitore con i loro subagenti,
 *  e per "una fattura al mese" (D-27) le pratiche dello stesso abbinamento con fatture negli stessi mesi
 *  (più quelle delle fatture stornate dalle sue note). I bollettini del fornitore servono allo stato
 *  d'incasso delle fatture (§5.14); le liquidazioni no. Stessa forma di caricaDati; null se la pratica non c'è. */
export async function caricaDatiPratica(db: Db, pratica: bigint, oggi = giornoRoma(new Date())) {
  const t = await db.ordini_fornitore_testata.findUnique({ where: { id: pratica }, include: CON_PRATICA });
  if (!t) return null;
  const { cliente_id, mandante_id, linea } = t;
  const rif = await db.ordini_fornitore_documenti.findMany({
    where: { id: { in: t.documenti.flatMap((d) => d.fattura_id ?? []) } }, select: { testata_id: true, data: true },
  });
  const mesi = [...new Set([...t.documenti.filter((d) => fiscale(d.tipo)), ...rif].map((d) => iso(d.data).slice(0, 7)))].map((m) => {
    const dal = new Date(`${m}-01`), al = new Date(dal);
    al.setUTCMonth(al.getUTCMonth() + 1);
    return { data: { gte: dal, lt: al } };
  });
  const [mandanti, clienti, agenti, scaglioni, eccezioni, interscambio, testate, bollettini] = await Promise.all([
    db.mandanti.findMany({ where: { id: mandante_id }, include: { cliente: { include: { soggetto: true } } } }),
    db.clienti.findMany({ where: { id: cliente_id }, include: { soggetto: true } }),
    db.agenti.findMany({ where: { agenzie: { some: { cliente_id, mandante_id, linea } } }, include: { soggetto: true } }),
    db.provvigioni_scaglioni.findMany({ where: { mandante_id, linea }, orderBy: { id: 'asc' } }),
    db.provvigioni_eccezioni.findMany({ where: { mandante_id, linea } }),
    db.interscambio.findMany({ where: { cliente_id, mandante_id, linea }, orderBy: { id: 'asc' } }),
    db.ordini_fornitore_testata.findMany({
      where: { OR: [
        { id: { in: [pratica, ...rif.map((r) => r.testata_id)] } },
        ...(mesi.length ? [{ cliente_id, mandante_id, linea, documenti: { some: { tipo: 'fattura', OR: mesi } } }] : []),
      ] },
      orderBy: { id: 'asc' }, include: CON_PRATICA,
    }),
    db.bollettini_testata.findMany({ where: { mandante_id, linea }, orderBy: { id: 'asc' }, include: CON_RIGHE }), // stato d'incasso (§5.14)
  ]);
  return componi(oggi, { mandanti, clienti, agenti, scaglioni, eccezioni, interscambio, testate, bollettini, liquidazioni: [] });
}

/** Solo i dati che la riconciliazione di un bollettino legge (§7.7, come caricaDatiPratica): il bollettino con
 *  righe e attese, il fornitore con scaglioni ed eccezioni, le pratiche del fornitore con documenti del mese o
 *  toccati dalle righe (per id o per numero), i loro clienti e agenzie; sul maturato anche gli altri bollettini
 *  con righe sui documenti del mese ("pagata dopo", §5.14). Stessa forma di caricaDati; null se non c'è. */
export async function caricaDatiBollettino(db: Db, bollettino: bigint, oggi = giornoRoma(new Date())) {
  const b = await db.bollettini_testata.findUnique({ where: { id: bollettino }, include: CON_RIGHE });
  if (!b) return null;
  const { mandante_id, linea } = b;
  const dal = new Date(Date.UTC(b.anno, b.mese - 1, 1)), al = new Date(Date.UTC(b.anno, b.mese, 1));
  const [mandanti, testate, scaglioni, eccezioni] = await Promise.all([
    db.mandanti.findMany({ where: { id: mandante_id }, include: { cliente: { include: { soggetto: true } } } }),
    db.ordini_fornitore_testata.findMany({
      where: { mandante_id, linea, documenti: { some: { tipo: { in: ['fattura', 'nota_credito'] }, OR: [
        { data: { gte: dal, lt: al } },
        { id: { in: b.righe.flatMap((r) => r.documento_id ?? []) } },
        { numero: { in: b.righe.filter((r) => !r.documento_id).map((r) => r.fattura_numero) } },
      ] } } },
      orderBy: { id: 'asc' }, include: CON_PRATICA,
    }),
    db.provvigioni_scaglioni.findMany({ where: { mandante_id, linea }, orderBy: { id: 'asc' } }),
    db.provvigioni_eccezioni.findMany({ where: { mandante_id, linea } }),
  ]);
  const clienti = [...new Set(testate.map((t) => t.cliente_id))];
  const delMese = testate.flatMap((t) => t.documenti).filter((d) => fiscale(d.tipo) && d.data >= dal && d.data < al);
  const [cl, interscambio, altri] = await Promise.all([
    db.clienti.findMany({ where: { id: { in: clienti } }, include: { soggetto: true } }),
    db.interscambio.findMany({ where: { mandante_id, linea, cliente_id: { in: clienti } }, orderBy: { id: 'asc' } }),
    mandanti[0]?.tipo_provvigione === 'maturato' && delMese.length
      ? db.bollettini_testata.findMany({
        where: { mandante_id, linea, id: { not: b.id }, righe: { some: { OR: [
          { documento_id: { in: delMese.map((d) => d.id) } },
          { documento_id: null, fattura_numero: { in: delMese.map((d) => d.numero) } },
        ] } } },
        include: CON_RIGHE,
      })
      : [],
  ]);
  const bollettini = [b, ...altri].sort((x, y) => (x.id < y.id ? -1 : 1));
  return componi(oggi, { mandanti, clienti: cl, agenti: [], scaglioni, eccezioni, interscambio, testate, bollettini, liquidazioni: [] });
}

/** Decisione di una riga o di un'attesa (D-49, D-56); il giorno come le altre date del motore (Roma). */
const decisione = (r: { decisione: string | null; decisione_motivo: string | null; deciso_da: bigint | null; deciso_il: Date | null }) =>
  r.decisione ? { esito: r.decisione, motivo: r.decisione_motivo, da: r.deciso_da ? id(r.deciso_da) : null, il: r.deciso_il ? giornoRoma(r.deciso_il) : null } : null;

/** Un bollettino nella forma del motore (M.S.bollettini). */
const bollettinoDaDb = (b: Righe['bollettini'][number]) => ({
  id: id(b.id), mandante_id: id(b.mandante_id), anno: b.anno, mese: b.mese, stato: b.stato, linea: b.linea, // D-226 §19
  ricevuto: giornoRoma(b.creato_il), chiuso_il: b.chiuso_il ? giornoRoma(b.chiuso_il) : null,
  righe: b.righe.map((r) => ({
    id: id(r.id), documento_id: r.documento_id ? id(r.documento_id) : null, liquidazione_id: r.liquidazione_id ? id(r.liquidazione_id) : null, // D-34, D-11
    numero: r.fattura_numero, data: r.fattura_data ? iso(r.fattura_data) : null, imponibile: r.importo_merce, pct: r.pct_riconosciuta, importo: r.importo_riconosciuto,
    quota_pagata: r.quota_pagata, // % pagata della fattura (D-201 §19); null = 100 %
    tipo: r.tipo_riga === 'provvigione' ? null : r.tipo_riga, // storno | riaccredito (§5.14)
    pct_calcolata: r.pct_calcolata, importo_calcolato: r.importo_calcolato, // congelati alla verifica (§5.11)
    decisione: decisione(r), // riga che non quadra (D-49)
  })),
  // decisioni sui documenti che mancano nel bollettino (D-56): nostre, non righe del fornitore
  attese: b.attese.map((a) => ({ documento_id: id(a.documento_id), decisione: decisione(a)! })),
});
export type Bollettino = ReturnType<typeof bollettinoDaDb>;

const fineMese = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);

/** Scelta di un documento fra i candidati (A7-21), stessa semantica di trovaDocumento: con `data` vince il
 *  documento dello stesso giorno, con `entro` il più recente entro la fine del mese, altrimenti il primo. */
export const scegliDocumento = <T extends { doc: { data: string } }>(candidati: T[], data?: string | null, entro?: string): T | null => {
  if (!candidati.length) return null;
  if (data) { const esatto = candidati.find((c) => c.doc.data === data); if (esatto) return esatto; }
  if (entro) { const nelMese = candidati.filter((c) => c.doc.data <= entro); if (nelMese.length) return nelMese.reduce((a, c) => (c.doc.data > a.doc.data ? c : a)); }
  return candidati[0];
};

/** Indici del motore (A7-21): costruiti una volta per caricaDati e riusati dalle funzioni di motore.ts, così
 *  niente scansioni quadratiche sui documenti. Stessa semantica e stesso ordine di prima (`suDocumento` resta
 *  il criterio d'uguaglianza). */
export function costruisciIndici(pratiche: Pratica[], bollettini: Bollettino[]) {
  const perDocumento = new Map<string, { pratica: Pratica; doc: Documento }>();
  const perNumero = new Map<string, { pratica: Pratica; doc: Documento }[]>();
  const fattureDi = new Map<string, Documento[]>();
  for (const p of pratiche) {
    const visti = new Set<string>();
    for (const d of p.documenti) {
      if (!perDocumento.has(d.id)) perDocumento.set(d.id, { pratica: p, doc: d });
      if (!visti.has(d.numero)) { // trovaDocumento prende il primo documento col numero, per pratica
        visti.add(d.numero);
        const a = perNumero.get(d.numero); if (a) a.push({ pratica: p, doc: d }); else perNumero.set(d.numero, [{ pratica: p, doc: d }]);
      }
      if (d.tipo === 'fattura') {
        const k = `${p.cliente_id}|${p.mandante_id}|${d.data.slice(0, 7)}`;
        const a = fattureDi.get(k); if (a) a.push(d); else fattureDi.set(k, [d]);
      }
    }
  }
  const bollettiniDi = new Map<string, Bollettino[]>();
  for (const b of bollettini) { const a = bollettiniDi.get(b.mandante_id); if (a) a.push(b); else bollettiniDi.set(b.mandante_id, [b]); }
  const righeSuDocumento = new Map<string, { b: Bollettino; r: Bollettino['righe'][number] }[]>();
  for (const b of bollettini) {
    const entro = fineMese(b.anno, b.mese);
    for (const r of b.righe) {
      const n = r.documento_id ? (perDocumento.get(r.documento_id) ?? null)
        : scegliDocumento((perNumero.get(r.numero) ?? []).filter((c) => c.pratica.mandante_id === b.mandante_id), r.data, entro);
      if (!n) continue;
      const a = righeSuDocumento.get(n.doc.id); if (a) a.push({ b, r }); else righeSuDocumento.set(n.doc.id, [{ b, r }]);
    }
  }
  return { perDocumento, perNumero, bollettiniDi, righeSuDocumento, fattureDi, praticaPerId: new Map(pratiche.map((p) => [p.id, p])) };
}

/** Dalle righe del database alla forma del motore: una sola copia delle conversioni. */
function componi(oggi: string, { mandanti, clienti, agenti, scaglioni, eccezioni, interscambio, testate, bollettini, liquidazioni }: Righe) {
  const pratiche = testate.map(praticaDaDb);
  const bol = bollettini.map(bollettinoDaDb);
  // D-225 §19: `030` DIREZIONALE = Decobrands: non è un subagente pagabile (vale «nessun subagente»)
  const direzione = new Set(agenti.filter((a) => a.codice === CODICE_DIREZIONE).map((a) => id(a.id)));
  return {
    oggi,
    // D-243 §19: il «fornitore» del motore per la Rappresentanza è il mandante (nome dal cliente → soggetto).
    fornitori: new Map(mandanti.map((m) => [id(m.id), {
      id: id(m.id), nome: m.cliente.soggetto?.ragione_sociale ?? '', maturazione: m.tipo_provvigione,
      giorni_conferma: m.giorni_attesa_conferma, giorno_bollettino: m.giorno_bollettino, giorni_incasso: m.giorni_incasso,
      spese_base_provvigione: m.spese_base_provvigione, // D-183: le spese entrano nella base?
      raggruppamento: m.raggruppamento, // D-199: documento | riga
      scaglioni_esatti: m.scaglioni_esatti, // D-200: solo sconti esatti (±0,05)
      primo_documento_conferma: m.primo_documento_conferma, // D-223: il primo documento è già la conferma
    }])),
    clienti: new Map(clienti.map((c) => [id(c.id), { id: id(c.id), piva: c.soggetto?.piva_numero ?? null, nome: c.soggetto?.ragione_sociale ?? '' }])),
    // D-225 §19: nome dal soggetto; il `030` direzione esce (non compare nei report né nelle liquidazioni)
    subagenti: new Map(agenti.filter((a) => !direzione.has(id(a.id))).map((a) => [id(a.id), { id: id(a.id), nome: nomeAgente(a.soggetto), attivo: a.attivo }])),
    scaglioni: scaglioni.map((s) => ({
      id: id(s.id), mandante_id: id(s.mandante_id), sconto: s.sconto_min, pct_agente: s.pct_agente, pct_sub: s.pct_subagente, valido_dal: iso(s.valido_dal),
    })),
    eccezioni: eccezioni.map((e) => ({ // D-51 §19: per mandante × sconto, con periodo (valido_al escluso)
      mandante_id: id(e.mandante_id), subagente_id: id(e.subagente_id), sconto: e.sconto_min, pct: e.pct_personale,
      valido_dal: iso(e.valido_dal), valido_al: e.valido_al ? iso(e.valido_al) : null,
    })),
    // D-225 §19: l'agenzia con agente `030` vale «nessun subagente» (tutta la provvigione a Decobrands)
    interscambio: interscambio.map((a) => ({
      id: id(a.id), subagente_id: a.subagente_id === null || direzione.has(id(a.subagente_id)) ? null : id(a.subagente_id), cliente_id: id(a.cliente_id), mandante_id: id(a.mandante_id),
      codice: a.codice_cliente_fornitore, sconto: a.sconto, pct_subagente: a.pct_subagente, regola_mensile: a.regola_mensile,
      valido_dal: iso(a.valido_dal), valido_al: a.valido_al ? iso(a.valido_al) : null,
    })),
    pratiche,
    bollettini: bol,
    liquidazioni_chiuse: liquidazioni.map((l) => ({ id: id(l.id), anno: l.anno, trimestre: l.trimestre, chiusa_il: giornoRoma(l.chiusa_il) })),
    // Fotografia delle liquidazioni chiuse (D-33, A2-01): per documento liquidato, subagente e provvigione pagati
    // alla chiusura. Gli storni e i riaccrediti la rileggono, così un cambio d'agenzia non sposta le provvigioni passate.
    fotografie: new Map(liquidazioni.flatMap((l) => ((l.totali as { documenti?: FotoDoc[] } | null)?.documenti ?? [])
      .filter((r) => !r.voce)
      .map((r) => [r.documento_id, { subagente_id: r.subagente_id, provvigione: new Dec(r.provvigione), pct: new Dec(r.pct), importo: new Dec(r.importo) }]))),
    ...costruisciIndici(pratiche, bol),
    // riferimenti ai quali gli indici sono stati costruiti: indici() in motore.ts li usa per capire se rigenerarli
    _pratiche: pratiche, _bollettini: bol,
  };
}

/** Ultima chiusura per data del fornitore (D-263 §19), 'aaaa-mm-gg' o null: la fine dell'ultimo trimestre
 *  liquidato (le liquidazioni valgono per tutti i fornitori, una per linea). Fino a questa data i soldi sono
 *  chiusi e non cambiano. D-263: i bollettini non chiudono più per data — un bollettino verificato congela
 *  solo i documenti delle sue righe (D-183); i documenti pregressi non chiusi restano aperti.
 *  D-226 §19: `linea` null legge la chiusura più recente di tutte le linee (tipo_provvigione è del fornitore).
 *  `mandante_id` resta nel contratto per uniformità dei chiamanti, ma la chiusura non dipende più da lui. */
export async function ultimaChiusura(db: Db, mandante_id: bigint, linea: string | null = LINEA_RAPPRESENTANZA): Promise<string | null> {
  void mandante_id;
  const [r] = await db.$queryRaw<{ d: string | null }[]>`
    SELECT to_char(
      (SELECT max(make_date(anno, trimestre * 3, 1)) FROM liquidazioni ${linea === null ? Prisma.empty : Prisma.sql`WHERE linea = ${linea}`})
      + interval '1 month' - interval '1 day', 'YYYY-MM-DD') AS d`;
  return r.d;
}

export type Dati = Awaited<ReturnType<typeof caricaDati>>;
