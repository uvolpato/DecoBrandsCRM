// Documento di prova «pagamento letto negativo» per app_pagamento_negativo.py (D-257 §19, corr. 1): un
// pagamento del cliente letto con importo NEGATIVO (−1.061,87, come lo presenta l'estratto conto), che il
// server normalizza in valore assoluto (1061.87). Si lancia da app/backend, dopo il seed:
//   node ../../strumenti/prove/pagamento_negativo_prova.js crea <suffisso>
//        crea un documento in_arrivo «da controllare» (tipo pagamento, importo_totale −1.061,87) su una
//        pratica del seed già fatturata (stesso cliente e mandante, codice cliente letto) e il PDF in
//        DOCUMENTI_DIR;
//   node ../../strumenti/prove/pagamento_negativo_prova.js togli <suffisso>
//        toglie il documento, i campi, gli eventi e i file.
const { createRequire } = require('node:module');
const req = createRequire(process.cwd() + '/'); // moduli e .env del backend
req('dotenv/config');
const { Client } = req('pg');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Size 4/Root 1 0 R>>\n%%EOF\n');
const IMPORTO = '-1.061,87'; // come l'estratto conto: il meno e il separatore delle migliaia vengono dalla lettura

const fileDi = (percorso) => path.join(process.env.DOCUMENTI_DIR, percorso);

async function togli(c, nome) {
  let tot = 0;
  const { rows } = await c.query('SELECT id, file_percorso FROM documenti_in_arrivo WHERE file_nome = $1', [nome]);
  for (const d of rows) {
    await c.query('DELETE FROM ordini_fornitore_documenti WHERE arrivo_id = $1', [d.id]);
    await c.query("DELETE FROM registro WHERE entita = 'documento' AND entita_id = $1", [d.id]);
    await c.query('DELETE FROM documenti_in_arrivo WHERE id = $1', [d.id]);
    try { fs.unlinkSync(fileDi(d.file_percorso)); } catch { /* già spostato */ }
  }
  return rows.length;
}

(async () => {
  const comando = process.argv[2], s = process.argv[3];
  if ((comando !== 'crea' && comando !== 'togli') || !/^[a-z0-9]+$/.test(s ?? '')) {
    throw new Error('uso: crea <suffisso> | togli <suffisso> (minuscole e numeri)');
  }
  const c = new Client({ connectionString: process.env.DATABASE_URL.replace(/\?.*$/, '') });
  await c.connect();
  await c.query('BEGIN');
  await c.query("SET LOCAL decobrands.pulizia_registro = 'si'");
  const nomeDoc = `Pagamento-negativo_${s}.pdf`;
  await togli(c, nomeDoc);
  if (comando === 'crea') {
    // una pratica del seed con UNA sola fattura e un codice cliente letto (per riconoscere il cliente).
    const { rows: [t] } = await c.query(`
      SELECT t.id AS pratica_id, t.cliente_id, t.mandante_id, t.numero_ordine,
             i.codice_cliente_fornitore AS codice, s.ragione_sociale AS cliente
      FROM ordini_fornitore_testata t
      JOIN interscambio i ON i.cliente_id = t.cliente_id AND i.mandante_id = t.mandante_id
      JOIN clienti cl ON cl.id = t.cliente_id
      JOIN soggetti s ON s.id = cl.soggetto_id
      WHERE i.codice_cliente_fornitore IS NOT NULL AND i.codice_cliente_fornitore <> ''
        AND (SELECT count(*) FROM ordini_fornitore_documenti d WHERE d.testata_id = t.id AND d.tipo = 'fattura') = 1
      ORDER BY t.id LIMIT 1`);
    if (!t) throw new Error('Nessuna pratica del seed con una sola fattura: carica i dati di prova (npm run db:seed)');

    const data = '2026-09-04';
    const contenuto = Buffer.concat([PDF, Buffer.from('% pagamento letto negativo ' + s + ' ' + Date.now() + '\n')]);
    const hash = crypto.createHash('sha256').update(contenuto).digest('hex');
    const giorno = new Date().toISOString().slice(0, 10);
    const percorso = `in_arrivo/${giorno.slice(0, 4)}/${giorno.replace(/-/g, '')}/${hash}.pdf`;
    fs.mkdirSync(path.dirname(fileDi(percorso)), { recursive: true });
    fs.writeFileSync(fileDi(percorso), contenuto);

    const { rows: [doc] } = await c.query(`
      INSERT INTO documenti_in_arrivo
        (origine, file_nome, file_hash, file_percorso, stato, tipo, mandante_id, livello, controlli, ricevuto_il, letto_il)
      VALUES ('caricamento', $1, $2, $3, 'da_controllare', 'pagamento', $4, 'affidabile', $5, now(), now())
      RETURNING id`, [nomeDoc, hash, percorso, t.mandante_id, { falliti: [] }]);
    const campi = {
      data: [data, 0.95], codice_cliente: [t.codice, 0.95], cliente: [t.cliente, 0.95], importo_totale: [IMPORTO, 0.95],
    };
    for (const [campo, [valore, aff]] of Object.entries(campi)) {
      await c.query(`INSERT INTO documenti_campi (documento_id, campo, valore_letto, valore_finale, affidabilita, posizione, precisione, verificato)
        VALUES ($1, $2, $3, NULL, $4, NULL, 'assente', false)`, [doc.id, campo, valore, aff]);
    }
    await c.query('COMMIT');
    console.log('creato pagamento letto negativo', doc.id, 'su pratica', t.numero_ordine, '(', t.cliente, '/', t.mandante_id, ') importo', IMPORTO, '→', percorso);
  } else {
    await c.query('COMMIT');
    console.log('tolti i documenti di prova pagamento letto negativo', s);
  }
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
