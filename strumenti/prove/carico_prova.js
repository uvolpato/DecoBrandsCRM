// Utenti e controlli per la prova di carico app_carico.py (pacchetto a5), nel database di prova del
// browser (decobrands_test_e2e_*). Si lancia da app/backend, dopo il build (usa dist/src/password):
//   node ../../strumenti/prove/carico_prova.js crea <s>      → 10 utenti <s>-c01…<s>-c10 (operatore)
//   node ../../strumenti/prove/carico_prova.js togli <s>     → toglie utenti, eventi e sessioni
//   node ../../strumenti/prove/carico_prova.js locks          → attese sui lock in pg_stat_activity
const { createRequire } = require('node:module');
const req = createRequire(process.cwd() + '/'); // moduli e .env del backend
req('dotenv/config');
const { Client } = req('pg');
const { cifra } = req('./dist/src/password');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL.replace(/\?.*$/, '') });
  await c.connect();
  const comando = process.argv[2], s = process.argv[3];
  if (comando === 'crea') {
    if (!/^[a-z0-9]+$/.test(s ?? '')) throw new Error('uso: crea <suffisso> (minuscole e numeri)');
    const h = await cifra('password-di-prova');
    await c.query('BEGIN');
    for (let i = 1; i <= 10; i++) {
      const u = `${s}-c${String(i).padStart(2, '0')}`;
      await c.query(`INSERT INTO utenti (username, email, nome, ruolo, password_hash, deve_cambiare_password)
        VALUES ($1, $2, $3, 'utente', $4, false) ON CONFLICT (username) DO NOTHING`, [u, `${u}@prova-e2e.it`, 'Carico ' + i, h]);
      const { rows: [r] } = await c.query('SELECT id FROM utenti WHERE username = $1', [u]);
      await c.query(`INSERT INTO utenti_aree (utente_id, area, livello)
        VALUES ($1, 'provvigioni', 'operatore') ON CONFLICT (utente_id, area) DO NOTHING`, [r.id]);
    }
    await c.query('COMMIT');
    console.log('creati 10 utenti di carico', s);
  } else if (comando === 'togli') {
    const ids = (await c.query("SELECT id FROM utenti WHERE email LIKE '%@prova-e2e.it' AND username LIKE $1", [s + '-c%'])).rows.map((r) => r.id);
    await c.query('BEGIN');
    await c.query("SET LOCAL decobrands.pulizia_registro = 'si'");
    await c.query('DELETE FROM registro WHERE utente_id = ANY($1) OR dettaglio->>\'etichetta\' LIKE $2', [ids, '%@prova-e2e.it%']);
    await c.query('DELETE FROM sessioni WHERE utente_id = ANY($1)', [ids]);
    const u = await c.query('DELETE FROM utenti WHERE id = ANY($1)', [ids]);
    await c.query('COMMIT');
    console.log('tolti', u.rowCount, 'utenti di carico');
  } else if (comando === 'locks') {
    const r = await c.query(`SELECT count(*)::int AS bloccate, max(extract(epoch from (now() - query_start)))::float AS attesa_max
      FROM pg_stat_activity WHERE datname = current_database() AND state = 'active' AND wait_event_type = 'Lock'`);
    const a = await c.query(`SELECT count(*)::int AS connessioni FROM pg_stat_activity WHERE datname = current_database()`);
    console.log(JSON.stringify({ ...r.rows[0], ...a.rows[0] }));
  } else {
    throw new Error('uso: crea <s> | togli <s> | locks');
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
