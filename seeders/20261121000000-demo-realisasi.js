'use strict';

const budget = require('../data/budget-2026.json');

const trips = [
  {
    account: '524111', activity: 'Inspeksi sarana distribusi pangan', destination: 'Parepare',
    transport: 'Mobil', date: '2026-08-03', start: '2026-08-05', end: '2026-08-07', paid: '2026-08-14',
    people: ['Dian Pratiwi', 'Rizky Maulana'],
    costs: [[429, 'Uang harian', 430000, 3], [430, 'Penginapan', 570000, 2], [431, 'Transportasi', 380000, 1]]
  },
  {
    account: '524113', activity: 'Pemeriksaan sarana distribusi di Kecamatan Biringkanaya', destination: 'Biringkanaya, Makassar',
    transport: 'Mobil', date: '2026-08-17', start: '2026-08-19', end: '2026-08-19', paid: '2026-08-25',
    people: ['Rizky Maulana', 'Farah Nabila'],
    costs: [[435, 'Transportasi', 170000, 1]]
  },
  {
    account: '524114', activity: 'Pertemuan koordinasi pengawasan pangan dengan pemangku kepentingan', destination: 'Makassar',
    transport: 'Mobil', date: '2026-09-01', start: '2026-09-04', end: '2026-09-04', paid: '2026-09-10',
    people: ['Dian Pratiwi', 'Farah Nabila', 'Rizky Maulana'],
    costs: [[107, 'Transportasi', 150000, 1]]
  },
  {
    account: '524119', activity: 'Rapat koordinasi evaluasi program lintas wilayah', destination: 'Malino, Gowa',
    transport: 'Mobil', date: '2026-09-14', start: '2026-09-17', end: '2026-09-18', paid: '2026-09-25',
    people: ['Dian Pratiwi', 'Farah Nabila'],
    costs: [[693, 'Transportasi', 375000, 1], [694, 'Uang harian', 430000, 2]]
  }
];

const purchases = [
  {
    account: '521211', date: '2026-09-04', paid: '2026-09-11', activity: 'CV Sajian Andalan (fiktif) | Konsumsi rapat koordinasi pengawasan pangan',
    lines: [[99, 3200000, '80 paket makan × Rp40.000'], [100, 800000, '80 paket kudapan × Rp10.000']]
  },
  {
    account: '522141', date: '2026-09-04', paid: '2026-09-11', activity: 'Gedung Pertemuan Balla Rapat (fiktif) | Sewa ruangan rapat koordinasi pengawasan pangan',
    lines: [[104, 3500000, 'Sewa aula dan perlengkapan rapat selama 1 hari']]
  },
  {
    account: '521211', date: '2026-09-21', paid: '2026-09-28', activity: 'Pembelian sampel pangan untuk pengujian rutin',
    lines: [[363, 1612500, '5 sampel pangan olahan × Rp322.500']]
  },
  {
    account: '522111', date: '2026-10-05', paid: '2026-10-09', activity: 'Pembayaran tagihan listrik kantor periode September 2026',
    lines: [[635, 8342700, 'Tagihan listrik periode September 2026']]
  }
];

const records = [...trips, ...purchases].map((record, index) => ({
  ...record, number: `${String(index + 1).padStart(4, '0')}/INV/SIM-2026`
}));
const numbers = records.map(record => record.number);
const costNames = [...new Set(trips.flatMap(trip => trip.costs.map(([, name]) => name)))];
const demoCostName = name => `${name} (simulasi)`;

module.exports = {
  async up(qi, Sequelize) {
    await qi.sequelize.transaction(async transaction => {
      const select = (sql, replacements) => qi.sequelize.query(sql, {
        type: Sequelize.QueryTypes.SELECT, transaction, replacements
      });
      const [operator] = await select("SELECT id, DivisionId FROM Users WHERE username = 'operator' FOR UPDATE");
      if (!operator?.DivisionId) throw new Error('Seed realisasi membutuhkan akun operator dengan bidang.');
      const existing = await select('SELECT number FROM Invoices WHERE number IN (:numbers)', { numbers });
      if (existing.length === numbers.length) return;
      if (existing.length) throw new Error('Data seed realisasi hanya terisi sebagian.');

      let officials = await select(`SELECT u.id FROM Users u JOIN Roles r ON r.id = u.roleId
        WHERE r.code = 'ppk' ORDER BY u.username, u.id`);
      if (!officials.length) {
        officials = await select(`SELECT u.id FROM Users u JOIN Roles r ON r.id = u.roleId
          WHERE r.code = 'kpa' ORDER BY u.id LIMIT 1`);
      }
      if (!officials.length) throw new Error('Seed realisasi membutuhkan pengguna berperan PPK atau KPA.');

      const itemIds = [...new Set(records.flatMap(record => (record.costs || record.lines).map(([id]) => id)))];
      const items = await select(`SELECT i.id, i.name, i.amount, a.code, o.year FROM Items i
        JOIN Accounts a ON a.id = i.AccountId JOIN Outputs o ON o.id = i.OutputId WHERE i.id IN (:itemIds)`, { itemIds });
      const itemsById = new Map(items.map(item => [item.id, item]));
      const budgetById = new Map(budget.Items.map(item => [item.id, item]));
      const planned = new Map();
      for (const record of records) {
        for (const [id, nameOrAmount, rate, quantity] of record.costs || record.lines) {
          const item = itemsById.get(id);
          if (item?.code !== record.account || Number(item.year) !== 2026 || item.name !== budgetById.get(id)?.name) {
            throw new Error(`Item anggaran ${id} tidak cocok dengan seed realisasi.`);
          }
          const amount = record.costs ? rate * quantity * record.people.length : nameOrAmount;
          planned.set(id, (planned.get(id) || 0) + amount);
        }
      }
      const usage = await select(`SELECT ItemId, SUM(total) AS total FROM (
        SELECT ItemId, amount AS total FROM SubInvoices WHERE ItemId IN (:itemIds)
        UNION ALL
        SELECT ItemId, CAST(amount AS SIGNED) * quantity AS total FROM PersonalCosts WHERE ItemId IN (:itemIds)
      ) expenses GROUP BY ItemId`, { itemIds });
      const used = new Map(usage.map(row => [row.ItemId, BigInt(row.total ?? 0)]));
      for (const [id, amount] of planned) {
        if ((used.get(id) ?? 0n) + BigInt(amount) > BigInt(itemsById.get(id).amount ?? 0)) {
          throw new Error(`Pagu item ${id} tidak mencukupi untuk seed realisasi.`);
        }
      }

      const insert = (table, rows, date) => {
        const timestamp = new Date(`${date}T08:00:00+08:00`);
        return qi.bulkInsert(table, rows.map(row => ({ ...row, createdAt: timestamp, updatedAt: timestamp })), { transaction });
      };
      const costIds = new Map();
      for (const name of costNames) {
        const [cost] = await select('SELECT id FROM Costs WHERE name IN (:names) ORDER BY name = :name DESC, id LIMIT 1', {
          name, names: [name, demoCostName(name)]
        });
        costIds.set(name, cost?.id ?? await insert('Costs', [{ name: demoCostName(name) }], trips[0].date));
      }

      for (const [index, record] of records.entries()) {
        const ppk = officials[index % officials.length].id;
        const owner = { UserId: operator.id, DivisionId: operator.DivisionId, ppk, account: record.account, isApproved: true };
        const InvoiceId = await insert('Invoices', [{
          ...owner, status: 'approved', number: record.number, type: record.people ? 2 : 1, date: record.date,
          paymentType: 1, payDate: record.paid, notes: `[SIMULASI] ${record.activity}`
        }], record.date);
        if (record.lines) {
          await insert('SubInvoices', record.lines.map(([ItemId, amount, notes]) => ({ InvoiceId, ItemId, amount, notes })), record.date);
          continue;
        }
        const AssignmentId = await insert('Assignments', [{
          ...owner, InvoiceId, number: `ST-${String(index + 1).padStart(3, '0')}/SIM/2026`,
          kegiatan: record.activity, destination: record.destination, departure: 'Makassar',
          transport: record.transport, date: record.date, startDate: record.start, endDate: record.end
        }], record.date);
        for (const name of record.people) {
          const PersonalId = await insert('Personals', [{
            name, AssignmentId, pangkat: 'Penata Muda Tk. I', golongan: 'III/b',
            startDate: record.start, endDate: record.end, notes: 'Pelaksana perjalanan dinas simulasi'
          }], record.date);
          await insert('PersonalCosts', record.costs.map(([ItemId, cost, amount, quantity]) => ({
            PersonalId, AssignmentId, ItemId, CostId: costIds.get(cost), amount, quantity,
            notes: `${cost} • ${record.destination}`
          })), record.end);
        }
      }
    });
  },

  async down(qi) {
    await qi.sequelize.transaction(async transaction => {
      const replacements = { numbers, names: costNames.map(demoCostName) };
      const statements = [
        'DELETE f FROM PersonalFollowers f JOIN Personals p ON p.id = f.PersonalId JOIN Assignments a ON a.id = p.AssignmentId JOIN Invoices i ON i.id = a.InvoiceId WHERE i.number IN (:numbers)',
        'DELETE c FROM PersonalCosts c LEFT JOIN Personals p ON p.id = c.PersonalId JOIN Assignments a ON a.id = c.AssignmentId OR a.id = p.AssignmentId JOIN Invoices i ON i.id = a.InvoiceId WHERE i.number IN (:numbers)',
        'DELETE p FROM Personals p JOIN Assignments a ON a.id = p.AssignmentId JOIN Invoices i ON i.id = a.InvoiceId WHERE i.number IN (:numbers)',
        'DELETE a FROM Assignments a JOIN Invoices i ON i.id = a.InvoiceId WHERE i.number IN (:numbers)',
        'DELETE s FROM SubInvoices s JOIN Invoices i ON i.id = s.InvoiceId WHERE i.number IN (:numbers)',
        'DELETE FROM Invoices WHERE number IN (:numbers)',
        'DELETE c FROM Costs c LEFT JOIN PersonalCosts p ON p.CostId = c.id WHERE c.name IN (:names) AND p.id IS NULL'
      ];
      for (const sql of statements) await qi.sequelize.query(sql, { replacements, transaction });
    });
  }
};
