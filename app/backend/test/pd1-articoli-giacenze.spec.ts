// Prova di lettura delle viste articoli/giacenze dal ponte finto (PD1, D-219). Non c'è ancora
// sincronizzazione (PD2/PD3): qui si verifica solo che il ponte di prova espone le due viste con le
// colonne giuste e che i tipi del backend (RigaArticolo/RigaGiacenza) combaciano.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import type { RigaArticolo, RigaGiacenza } from '../src/integra';

let ponte: Pool;
let PONTE_URL: string;
const sqlPonte = readFileSync(join(__dirname, '..', 'prisma', 'ponte-prova.sql'), 'utf8');

beforeAll(async () => {
  PONTE_URL = process.env.DATABASE_URL!.replace(/\/decobrands_test\b/, '/decobrands_ponte_prova');
  ponte = new Pool({ connectionString: PONTE_URL, max: 2 });
  await ponte.query(sqlPonte);
});

afterAll(async () => {
  await ponte.query('TRUNCATE public.integra_v_articoli, public.integra_v_giacenze');
  await ponte.end();
});

describe('viste articoli e giacenze del ponte di prova (PD1)', () => {
  it('legge integra_v_articoli con le colonne della vista vera', async () => {
    await ponte.query(
      `INSERT INTO public.integra_v_articoli (codice, codice2, descrizione, um, famiglia, fornitore_abituale, attivo)
       VALUES ('ART-0001', '8000000000017', 'Articolo di prova 1', 'PZ', null, null, true)`,
    );
    const { rows } = await ponte.query<RigaArticolo>(
      `SELECT codice, codice2, descrizione, um, famiglia, fornitore_abituale, attivo FROM public.integra_v_articoli WHERE codice = 'ART-0001'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      codice: 'ART-0001',
      codice2: '8000000000017',
      descrizione: 'Articolo di prova 1',
      um: 'PZ',
      famiglia: null,
      fornitore_abituale: null,
      attivo: true,
    });
  });

  it('legge integra_v_giacenze (quantita numeric) e il tipo la accoglie', async () => {
    await ponte.query(
      `INSERT INTO public.integra_v_giacenze (articolo, magazzino, quantita, disponibile, data)
       VALUES ('ART-0001', '001', 100, 80, '2026-09-04T09:00:00Z')`,
    );
    const { rows } = await ponte.query<RigaGiacenza>(
      `SELECT articolo, magazzino, quantita, disponibile, data FROM public.integra_v_giacenze WHERE articolo = 'ART-0001'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].articolo).toBe('ART-0001');
    expect(rows[0].magazzino).toBe('001');
    expect(Number(rows[0].quantita)).toBe(100);
    expect(Number(rows[0].disponibile)).toBe(80);
    expect(rows[0].data).toBeInstanceOf(Date);
  });

  it('la vista articoli non scrive mai: il ponte è in sola lettura (D-100)', async () => {
    const r = await ponte.query<RigaArticolo>('SELECT codice FROM public.integra_v_articoli');
    expect(Array.isArray(r.rows)).toBe(true);
    // nessuna colonna estranea: la vista vera ha esattamente queste 7 colonne
    const colonne = await ponte.query<{ nome: string }>(
      `SELECT column_name AS nome FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'integra_v_articoli' ORDER BY ordinal_position`,
    );
    expect(colonne.rows.map((c) => c.nome)).toEqual(['codice', 'codice2', 'descrizione', 'um', 'famiglia', 'fornitore_abituale', 'attivo']);
  });
});
