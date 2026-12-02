// Svuota le tabelle del seed e gli utenti di prova su decobrands_test (seed.spec, motore.spec).
import { PrismaService } from '../src/prisma.service';
import { svuotaCache } from '../src/cache-dati';

export const USERNAME = ['ugo', 'matteo', 'giulia', 'luca', 'servizi'];

// ordine: prima le tabelle che puntano alle altre
export async function svuota(db: PrismaService) {
  // 16/11/2026: uno script lanciato fuori da jest ha svuotato decobrands_db. Il controllo sta qui, non solo in ambiente.ts.
  const [{ db: nome }] = await db.$queryRawUnsafe<{ db: string }[]>('SELECT current_database() AS db');
  if (!nome.startsWith('decobrands_test')) throw new Error(`svuota rifiutato: ${nome} non è un database di prova`);
  // j1 (26/11/2026): DISABLE/TRUNCATE/ENABLE andavano su connessioni diverse del pool e si incrociavano
  // con i lock di un'altra connessione → deadlock 40P01. Tutto in una transazione (una connessione) con
  // lock_timeout: se un lock resta aperto si fallisce subito invece di appendere i beforeEach.
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '5s'`);
    await tx.$executeRawUnsafe(`ALTER TABLE registro DISABLE TRIGGER USER`);
    try {
      await tx.$executeRawUnsafe(`
        TRUNCATE bollettini_righe, bollettini_testata, ordini_fornitore_righe, provvigioni_correzioni, ordini_fornitore_documenti, ordini_fornitore_testata,
          documenti_campi, documenti_in_arrivo, liquidazioni, interscambio, provvigioni_eccezioni, provvigioni_scaglioni, agenti,
          codici_esterni, alias_letti, servizi_esecuzioni, impostazioni, registro, mandanti, clienti, fornitori,
          modifiche, sconti, recapiti, persone_contatti, fatturazione, sedi, codici_mandante, persone, soggetti, gruppi, settori,
          interscambio_storico, soggetti_storico RESTART IDENTITY CASCADE`);
    } finally {
      await tx.$executeRawUnsafe(`ALTER TABLE registro ENABLE TRIGGER USER`);
    }
    // il codice del soggetto usa una sequenza sua (§4.1): TRUNCATE … RESTART IDENTITY non la tocca
    await tx.$executeRawUnsafe(`ALTER SEQUENCE soggetti_codice_seq RESTART WITH 1`);
  });
  svuotaCache(); // D-253 §19: il reset del database riparte anche dalla cache del motore
  // utenti di prova rimasti da altre prove (es. superutente): si tolgono tutti, senza toccare i dati veri
  const prova = (await db.utenti.findMany({ where: { email: { contains: '@prova-' } }, select: { id: true } })).map((u) => u.id);
  if (prova.length) {
    await db.sessioni.deleteMany({ where: { utente_id: { in: prova } } });
    await db.utenti.deleteMany({ where: { id: { in: prova } } });
  }
  await db.utenti.deleteMany({ where: { username: { in: USERNAME } } });
}
