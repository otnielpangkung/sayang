# Tabel anggaran dan riwayat

Jalankan `npm run db:migrate` sebelum memakai fitur ini saat tidak ada proses apply. Semua endpoint berikut memerlukan Bearer token atau access_token. Pembacaan anggaran aktif memerlukan izin `budget.read`. Pembacaan riwayat dan anggaran historis memerlukan izin `budgetRevisions.read`.

## Anggaran aktif

`GET /database/budget-tree?year=2026`

Respons data: totalAmount, itemCount, missingAmountCount, outputs. outputs berisi susunan Output → SubOutput → Komponen → SubKomponen → Account → Item melalui children. Setiap node memiliki type, id, name, totalAmount, itemCount, missingAmountCount. Akun juga memiliki code. Item tetap memiliki field master, termasuk amount dan fundType.

Frontend dapat meratakan children menjadi baris dengan indentasi. Akun yang sama di subkomponen berbeda tetap menjadi kelompok terpisah. Total setiap tingkat menjumlahkan item tepat sekali. Relasi induk antara yang null pada data lama dilewati ke induk terdekat yang tersedia.

Nominal dikirim sebagai string integer rupiah untuk menjaga presisi BIGINT. Amount yang belum terisi menghasilkan totalAmount null pada induk terkait, disertai missingAmountCount; tampilkan “—”. Nilai nol adalah nilai sah. Year opsional dan memfilter tahun anggaran pada Output.

Endpoint ini menyediakan pagu. Realisasi, persentase, dan sisa belum digabung karena aturan penghitungannya perlu ditetapkan.

## Riwayat

| Request | Kegunaan |
| --- | --- |
| GET /budget-revisions/history | Daftar revisi applied, terbaru dahulu |
| GET /budget-revisions/history?year=2026&month=3 | Penerapan selama Maret 2026 |
| GET /budget-revisions/history?applicationNumber=3 | Metadata penerapan ketiga |
| GET /budget-revisions/history/3/budget?year=2026 | Anggaran tahun 2026 setelah penerapan ketiga |

Daftar mengembalikan rows, total, page, limit. Pagination: page default 1, limit default 20 maksimum 100. Year/month pada daftar memfilter **tanggal penerapan** dalam UTC+08:00. Month membutuhkan year. Year pada endpoint budget memfilter **tahun anggaran**.

applicationNumber adalah urutan global penerapan berhasil, lintas tahun, bukan ID draft. Pembatalan tidak menggunakan nomor. Penentuan nomor menggunakan transaksi apply dan kunci pengaturan masa revisi yang sama untuk mencegah nomor ganda.

Saat apply, sistem menyimpan:

- idMapping: pemetaan ID sementara ke ID master, juga tersedia saat mengambil detail revisi.
- appliedSnapshot: kondisi anggaran setelah apply dengan ID master yang telah diselesaikan.
- accountSnapshot: kode/nama akun pada saat apply, agar perubahan nama akun kemudian tidak mengubah tampilan riwayat.

Snapshot before/after draft tetap dipertahankan untuk perbandingan perubahan. Endpoint budget historis mengembalikan revisionId, applicationNumber, appliedAt, accountNamesAvailable, budget. Struktur budget sama seperti endpoint anggaran aktif. Pembacaan riwayat tetap tersedia ketika masa revisi ditutup. Riwayat ini merekam pagu, bukan realisasi masa lalu.

Migrasi memberikan nomor pada revisi applied lama berdasarkan appliedAt lalu ID. Pemetaan ID lama tidak dapat ditebak: jika snapshot lama mengandung ID negatif tanpa idMapping, endpoint historis menolak dengan 409. Snapshot lama tanpa accountSnapshot memakai label “Akun {id}” dan accountNamesAvailable false. Data master saat ini tidak dipakai untuk mengarang nama historis.

Pengujian: `node --test tests/*.test.js`. Pengujian unit meliputi total seed 810 item, akun per subkomponen, presisi BIGINT, ID sementara, snapshot nama akun, filter tanggal dan pagination. Migrasi dan konkurensi MySQL tetap perlu diuji pada database pengujian.
