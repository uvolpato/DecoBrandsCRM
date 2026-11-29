// Elenco delle sedi con descrizione vuota o uguale al nome del cliente padrone, per Matteo.
// Solo SELECT su decobrands_db (copia di Integra), nessuna scrittura.
// Uso: DATABASE_URL=... node strumenti/integra/sedi-da-descrivere.js
const path = require('path');

const base = path.join(__dirname, '..', '..', 'app', 'backend', 'node_modules');
const { Client } = require(path.join(base, 'pg'));
const ExcelJS = require(path.join(base, 'exceljs'));

const SQL = `
with pura as (
  select s.id, s.codice, coalesce(s.codice_master, s.codice) as codice_integra,
         s.ragione_sociale, s.indirizzo, s.cap, s.citta, s.provincia
  from soggetti s
  where exists (select 1 from sedi sd where sd.sede_soggetto_id = s.id)
    and not exists (select 1 from clienti c where c.soggetto_id = s.id)
    and not exists (select 1 from fornitori f where f.soggetto_id = s.id)
    and not exists (select 1 from agenti a where a.soggetto_id = s.id)
)
select distinct
       p.codice_integra            as codice_sede,
       coalesce(pa.codice_master, pa.codice) as codice_cliente,
       pa.ragione_sociale          as cliente,
       coalesce(p.ragione_sociale, '') as descrizione,
       p.indirizzo, p.cap, p.citta, p.provincia
from sedi sd
join pura p on p.id = sd.sede_soggetto_id
join soggetti pa on pa.id = sd.soggetto_id
where btrim(coalesce(p.ragione_sociale, '')) = ''
   or lower(btrim(p.ragione_sociale)) = lower(btrim(pa.ragione_sociale))
order by pa.ragione_sociale, codice_cliente, codice_sede
`;

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL mancante');
    process.exit(1);
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let righe;
  try {
    ({ rows: righe } = await client.query(SQL));
  } finally {
    await client.end();
  }

  const wb = new ExcelJS.Workbook();
  const foglio = wb.addWorksheet('Sedi');
  const colonne = [
    { header: 'Codice sede (Integra)', key: 'codice_sede', width: 22 },
    { header: 'Codice cliente', key: 'codice_cliente', width: 16 },
    { header: 'Ragione sociale cliente', key: 'cliente', width: 42 },
    { header: 'Descrizione attuale', key: 'descrizione', width: 42 },
    { header: 'Indirizzo', key: 'indirizzo', width: 34 },
    { header: 'CAP', key: 'cap', width: 8 },
    { header: 'Località', key: 'citta', width: 26 },
    { header: 'Provincia', key: 'provincia', width: 10 },
  ];
  foglio.columns = colonne;
  foglio.addRows(righe.map((r) => ({ ...r, descrizione: r.descrizione || '' })));
  foglio.getRow(1).font = { bold: true };
  foglio.views = [{ state: 'frozen', ySplit: 1 }];
  foglio.autoFilter = { from: 'A1', to: 'H1' };

  // Le istruzioni stanno in un foglio a parte: nel foglio dei dati le prime righe
  // romperebbero il filtro e l'intestazione bloccata.
  const leggimi = wb.addWorksheet('Leggimi');
  leggimi.columns = [{ width: 110 }];
  [
    'Cosa fare in Integra, su ogni riga: compilare sul MASTER DELLA SEDE la descrizione / ragione sociale con la località o il nome del punto vendita (es. «Filiale di Merano», «Punto vendita Bolzano»).',
    'Non toccare il legame sede → cliente: la sede resta la stessa e il cliente padrone non cambia. Il CRM rilegge la descrizione al giro di allineamento e la mostra nella scheda Sedi.',
    `Sedi da descrivere: ${righe.length} (elenco del 29/11/2026, dal database del CRM che copia Integra).`,
  ].forEach((testo) => leggimi.addRow([testo]));
  leggimi.getRow(1).alignment = { wrapText: true, vertical: 'top' };
  leggimi.getRow(2).alignment = { wrapText: true, vertical: 'top' };

  const uscita = path.join(__dirname, '..', '..', 'sedi-da-descrivere.xlsx');
  await wb.xlsx.writeFile(uscita);
  console.log(`sedi-da-descrivere.xlsx: ${righe.length} righe`);
}

main().catch((e) => {
  console.error('errore:', e.message);
  process.exit(1);
});
