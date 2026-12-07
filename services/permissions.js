const managementPermission = 'permissions.manage';

function isTataUsaha(name) {
    return typeof name === 'string' && name.trim().toLowerCase() === 'tata usaha';
}

const catalog = {
    'budget.read': 'Lihat data anggaran dan realisasi',
    'budgetRevisions.read': 'Lihat revisi, riwayat, dan status masa revisi',
    'budgetRevisions.create': 'Buat draft revisi anggaran',
    'budgetRevisions.update': 'Ubah draft revisi anggaran',
    'budgetRevisions.cancel': 'Batalkan draft revisi anggaran',
    'budgetRevisions.apply': 'Terapkan revisi anggaran',
    'budgetRevisions.manageWindow': 'Buka dan tutup masa revisi',
    'invoices.read': 'Lihat invoice dan rinciannya',
    'invoices.create': 'Buat invoice',
    'invoices.update': 'Ubah invoice',
    'invoices.approve': 'Ubah persetujuan invoice',
    'invoices.review': 'Minta perbaikan invoice',
    'invoices.setPayDate': 'Ubah tanggal bayar invoice',
    'assignments.read': 'Lihat surat tugas dan peserta',
    'assignments.create': 'Buat surat tugas',
    'assignments.update': 'Ubah surat tugas',
    'assignments.delete': 'Hapus surat tugas',
    'personals.read': 'Lihat data pelaku perjalanan dan rincian biaya',
    'personals.readAll': 'Lihat semua pelaku perjalanan dalam cakupan bidang',
    'personals.create': 'Tambahkan pelaku perjalanan',
    'personals.update': 'Ubah pelaku perjalanan',
    'personals.delete': 'Hapus pelaku perjalanan',
    'costs.read': 'Lihat tarif biaya perjalanan',
    'costs.create': 'Tambahkan tarif biaya perjalanan',
    'costs.update': 'Ubah tarif biaya perjalanan',
    'costs.delete': 'Hapus tarif biaya perjalanan',
    'users.read': 'Lihat akun pengguna',
    'users.create': 'Buat akun pengguna',
    'divisions.read': 'Lihat divisi',
    'divisions.create': 'Buat divisi',
    'divisions.update': 'Ubah divisi',
    'divisions.delete': 'Hapus divisi'
};

function effectivePermissions(role, storedPermissions) {
    // MariaDB exposes JSON columns as text through the MySQL driver.
    const entries = typeof storedPermissions === 'string' ? JSON.parse(storedPermissions) : storedPermissions;
    if (!Array.isArray(entries)) throw new TypeError('Pengaturan izin role harus berupa array');
    const permissions = entries.filter(key => Object.hasOwn(catalog, key));
    if (['update', 'cancel', 'apply'].some(action => permissions.includes('budgetRevisions.' + action)) &&
        !permissions.includes('budgetRevisions.read')) permissions.push('budgetRevisions.read');
    if (role === 'superAdmin') permissions.push(managementPermission);
    return permissions;
}

module.exports = { catalog, managementPermission, effectivePermissions, isTataUsaha };
