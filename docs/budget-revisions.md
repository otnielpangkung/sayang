# Revisi anggaran

API tabel anggaran dan riwayat penerapan dijelaskan di [budget-tree-history.md](budget-tree-history.md). Pemetaan ID dari apply kini disimpan permanen bersama snapshot historis.

Jalankan `npm run db:migrate` sebelum memakai endpoint baru. Semua endpoint memerlukan autentikasi (Bearer token atau access_token) dan [izin per tindakan](role-permissions.md). Gunakan `budgetRevisions.read` untuk membaca, `budgetRevisions.create`, `budgetRevisions.update`, dan `budgetRevisions.cancel` untuk mengelola draft, serta `budgetRevisions.apply` untuk menerapkan revisi.

Revisi menyimpan snapshot seluruh master Output, SubOutput, Komponen, SubKomponen, dan Item, lintas tahun. Account tetap berupa referensi master. Draft tidak mengubah master. Endpoint pembacaan master tetap tersedia; endpoint tambah/ubah/hapus langsung di `/database` sekarang ditolak (409), termasuk saat masa revisi dibuka. Frontend harus memakai draft lalu apply. Jika master berubah sejak draft dibuat (misalnya lewat revisi lain), penerapan ditolak (409) dan revisi harus dibuat ulang dari master terbaru.

## Masa revisi

Migrasi menyiapkan masa revisi dengan keadaan awal **ditutup**. Berlaku global untuk seluruh tahun, mengikuti cakupan draft saat ini. Pengguna dengan izin `budgetRevisions.manageWindow` membuka dan menutup masa revisi secara manual.

| Method | Path | Kegunaan |
| --- | --- | --- |
| GET | /budget-revisions/window | Melihat status buka/tutup |
| POST | /budget-revisions/window/open | Membuka masa revisi dengan izin `budgetRevisions.manageWindow`, tanpa body |
| POST | /budget-revisions/window/close | Menutup masa revisi dengan izin `budgetRevisions.manageWindow`, tanpa body |

Saat dibuka, pengguna dengan izin terkait dapat membuat draft, menyimpan perubahan, dan menerapkan revisi. Saat ditutup, ketiga tindakan itu ditolak (409). Draft tetap tersimpan, dapat dilihat atau dibatalkan, dan bisa dilanjutkan saat masa revisi dibuka kembali. Pembacaan master serta pencatatan invoice/perjalanan dinas tidak diblokir oleh aturan masa revisi.

Buka masa revisi, buat dan simpan draft, periksa perubahan, terapkan revisi, lalu tutup masa revisi. Menutup masa revisi tidak otomatis menerapkan atau membatalkan draft. Apply tidak otomatis menutup masa revisi.

Pengecekan status dan mutasi draft/apply memakai kunci baris pengaturan dalam transaksi yang sama. Jika penutupan bersamaan dengan penyimpanan/apply, transaksi diselesaikan sesuai urutan penguncian sehingga perubahan yang telah selesai sebelum penutupan tetap sah. Status menyimpan waktu dan pengguna pembuka/penutup terakhir, bukan daftar riwayat seluruh masa revisi.

## Endpoint

| Method | Path | Kegunaan |
| --- | --- | --- |
| POST | /budget-revisions | Membuat draft, body `{"title":"Revisi pagu 2026"}` |
| GET | /budget-revisions | Daftar 100 revisi terbaru tanpa snapshot |
| GET | /budget-revisions/:id | Detail snapshot before/after dan changes |
| PUT | /budget-revisions/:id | Menyimpan operations dalam draft |
| POST | /budget-revisions/:id/apply | Menerapkan ke master, body `{"version":2}` |
| POST | /budget-revisions/:id/cancel | Membatalkan draft, body `{"version":2}` |

Gunakan version terbaru dari respons untuk save/apply/cancel. Versi bertambah setiap perubahan. Status: draft, applied, cancelled. Draft yang ditutup tidak dapat diedit atau diterapkan lagi.

Contoh simpan perubahan:

```json
{
  "version": 1,
  "operations": [
    {"entity":"Item","action":"update","id":5,"data":{"amount":"25000000"}},
    {"entity":"SubKomponen","action":"add","id":-1,"data":{"name":"Subkomponen baru","OutputId":1,"SubOutputId":2,"KomponenId":3}},
    {"entity":"Item","action":"add","id":-2,"data":{"name":"Item baru","OutputId":1,"SubOutputId":2,"KomponenId":3,"SubKomponenId":-1,"AccountId":1,"amount":"5000000","fundType":"RM"}}
  ]
}
```

Entity memakai nama model persis. ID baru berupa integer negatif unik per entity; gunakan ID sementara tersebut pada referensi anak. Kirim amount sebagai string untuk menjaga presisi BIGINT. Referensi induk harus konsisten. Operations dijalankan berurutan, maksimal 500 per permintaan.

Penghapusan `{"entity":"Komponen","action":"delete","id":3}` mencakup seluruh turunannya, termasuk relasi langsung ke Item. Keberadaan SubInvoice atau PersonalCost pada item yang dihapus memblokir penyimpanan dan penerapan (409), termasuk nilai realisasi nol. Pemeriksaan diulang saat apply dalam transaksi SERIALIZABLE. Kegagalan apply membatalkan seluruh perubahan master.

Respons detail/save/apply berisi `changes`: entity, id, action, before, after, changedFields. Snapshot audit tetap memakai ID sementara; respons apply menyediakan `idMapping` untuk memperoleh ID master baru. Daftar perubahan merupakan perubahan bersih terhadap snapshot awal. Penambahan yang kemudian dihapus tidak muncul dalam changes.

Pengujian: `node --test tests/budgetRevision.test.js`. Pengujian unit memakai adapter database tiruan; pengujian migrasi, rollback, dan konkurensi dengan MySQL tetap diperlukan di lingkungan pengujian. Fitur ini belum mencakup persetujuan pejabat, pembatasan total pagu, atau aturan pagu minimum berdasarkan total realisasi.
