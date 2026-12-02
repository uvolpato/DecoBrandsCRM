import { Prisma } from '@prisma/client';
import { type Dati, type Linea, LINEA_RAPPRESENTANZA, caricaDati, giornoRoma } from './motore/dati';

// D-253 §19: cache dei dati del motore per revisione. `caricaDati` carica tutto il database (pratiche,
// bollettini, liquidazioni, anagrafiche) e con i volumi dell'import ogni scheda aperta lo ricaricava a
// ogni richiesta (polling 10 s), saturando il processo. Qui si ricalcola solo quando una scrittura che
// `caricaDati` legge cambia i dati (revisione), più una scadenza di sicurezza di 60 s. Chiave `linea|oggi`:
// a mezzanotte la chiave cambia e si ricalcola. Le operazioni che scrivono (chiusure, verifiche,
// abbinamenti: V13, FOR UPDATE) non passano da qui: leggono dentro la loro transazione con caricaDati.

type Db = Prisma.TransactionClient;

const SCADENZA_MS = 60_000; // scadenza di sicurezza: mai più di 60 s di dato vecchio
const MAX_CHIAVI = 4; // poche chiavi in memoria: le due linee e i confini di mezzanotte

// La revisione cambia a ogni scrittura che `caricaDati` legge. Le scritture dei servizi passano dal
// registro (`max(id)`, indice primario: cresce a ogni evento nella stessa transazione, V13). Sfuggono
// l'anagrafica manuale (`soggetti.ts`) e la sincronizzazione di Integra (`integra.ts`), che scrivono
// `soggetti`/`agenti` senza eventi: per ogni tabella letta si guarda `max(xmin)` (l'id di transazione,
// cresce a ogni INSERT/UPDATE della riga, anche senza registro). È un po' più caro di `max(id)` ma
// corretto anche per le scritture dirette (prove) e per chi sfugge al registro.
// shortcut: `xmin` non cambia per una DELETE (e avvolge dopo ~4 mld di transazioni): le cancellazioni
// vere passano dal registro, il resto copre la scadenza; se crescerà il carico, indicizzare `modificato_il`.
interface Revisione {
  registro: bigint;
  mandanti: bigint | null;
  clienti: bigint | null;
  agenti: bigint | null;
  soggetti: bigint | null;
  interscambio: bigint | null;
  scaglioni: bigint | null;
  eccezioni: bigint | null;
  testate: bigint | null;
  righe: bigint | null;
  documenti: bigint | null;
  correzioni: bigint | null;
  b_testate: bigint | null;
  b_righe: bigint | null;
  b_attese: bigint | null;
  liquidazioni: bigint | null;
}

async function revisione(db: Db): Promise<string> {
  const [r] = await db.$queryRaw<Revisione[]>`
    SELECT (SELECT max(id) FROM registro) AS registro,
           (SELECT max(xmin::text::bigint) FROM mandanti) AS mandanti,
           (SELECT max(xmin::text::bigint) FROM clienti) AS clienti,
           (SELECT max(xmin::text::bigint) FROM agenti) AS agenti,
           (SELECT max(xmin::text::bigint) FROM soggetti) AS soggetti,
           (SELECT max(xmin::text::bigint) FROM interscambio) AS interscambio,
           (SELECT max(xmin::text::bigint) FROM provvigioni_scaglioni) AS scaglioni,
           (SELECT max(xmin::text::bigint) FROM provvigioni_eccezioni) AS eccezioni,
           (SELECT max(xmin::text::bigint) FROM ordini_fornitore_testata) AS testate,
           (SELECT max(xmin::text::bigint) FROM ordini_fornitore_righe) AS righe,
           (SELECT max(xmin::text::bigint) FROM ordini_fornitore_documenti) AS documenti,
           (SELECT max(xmin::text::bigint) FROM provvigioni_correzioni) AS correzioni,
           (SELECT max(xmin::text::bigint) FROM bollettini_testata) AS b_testate,
           (SELECT max(xmin::text::bigint) FROM bollettini_righe) AS b_righe,
           (SELECT max(xmin::text::bigint) FROM bollettini_attese) AS b_attese,
           (SELECT max(xmin::text::bigint) FROM liquidazioni) AS liquidazioni`;
  return [r.registro, r.mandanti, r.clienti, r.agenti, r.soggetti, r.interscambio, r.scaglioni, r.eccezioni,
    r.testate, r.righe, r.documenti, r.correzioni, r.b_testate, r.b_righe, r.b_attese, r.liquidazioni]
    .map((v) => v ?? '').join('|');
}

type Voce = { dati: Dati; rev: string; salvato: number };
const cache = new Map<string, Voce>();
const inCorso = new Map<string, Promise<Dati>>(); // una sola caricaDati per chiave

const chiave = (linea: Linea, oggi: string) => `${linea}|${oggi}`;

export async function datiInCache(db: Db, oggi = giornoRoma(new Date()), linea: Linea = LINEA_RAPPRESENTANZA): Promise<Dati> {
  const k = chiave(linea, oggi);
  const rev = await revisione(db);
  const v = cache.get(k);
  if (v && v.rev === rev && Date.now() - v.salvato < SCADENZA_MS) return v.dati;
  // Richieste insieme con la stessa chiave condividono una sola caricaDati. La chiave di `inCorso`
  // comprende anche la revisione: se una scrittura cambia i dati mentre una lettura è in volo, la
  // richiesta nuova (revisione nuova) non riusa la Promise vecchia, che caricherebbe dati pre-scrittura.
  const ik = k + '|' + rev;
  let p = inCorso.get(ik);
  if (!p) {
    p = caricaDati(db, oggi, linea).finally(() => inCorso.delete(ik));
    inCorso.set(ik, p);
  }
  const dati = await p;
  cache.set(k, { dati, rev, salvato: Date.now() });
  while (cache.size > MAX_CHIAVI) cache.delete(cache.keys().next().value!); // le più vecchie
  return dati;
}

/** Solo per le prove: svuota la cache (ogni reset del database ricomincia pulito). */
export function svuotaCache() {
  cache.clear();
  inCorso.clear();
}
