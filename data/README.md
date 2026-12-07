# Seed database

Sumber anggaran: PDF DIPA 7 tanggal 23 Oktober 2026 di folder `data`.
`accounts.json` mempertahankan seluruh 200 ID/kode/nama dari `account.csv`.
`budget-2026.json` berisi 17 output (KRO), 23 suboutput (RO), 40 komponen,
211 subkomponen, dan 810 item detail, termasuk baris dengan nominal nol.
Kode hierarki disertakan dalam nama karena tabel belum memiliki kolom kode.
Pagu setiap item diisi pada `amount` dari kolom JUMLAH BIAYA PDF, sebagai string
integer rupiah untuk menjaga presisi BIGINT. `fundType` diisi dari sumber dana
akun pada PDF (RM atau PNP). Volume dan harga satuan belum disimpan.
Total pagu 810 item adalah Rp29.469.394.000, sesuai alokasi PDF.
Output `6384.EBA` yang muncul dua kali dalam PDF digabung berdasarkan kode.

## Menjalankan (PowerShell)

Pastikan MySQL berjalan dan database sesuai `config/config.json` sudah tersedia.

```powershell
npm.cmd run db:migrate
npm.cmd run seed:validate
npm.cmd run db:seed
```

Seed ini untuk database awal: kedelapan tabel tujuan harus kosong agar ID account,
divisi, dan relasi tidak tertukar dengan data lama. Seluruh insert memakai satu
transaksi; kegagalan membatalkan semua insert. Seed tidak menghapus data yang ada.
Jangan menjalankan seed awal bersamaan dengan penulisan data aplikasi.

Perbaikan nominal ini berlaku untuk seed baru. Script tidak memperbarui database
yang sudah terisi. Jangan mengosongkan database atau menjalankan seed:undo pada
data operasional hanya untuk mengisi pagu; pengisian database lama memerlukan
proses terpisah yang memeriksa kecocokan item dan tidak menimpa pagu yang sudah
diubah pengguna.

## Realisasi simulasi 2026

Jalankan `npm.cmd run db:seed:realisasi -- --env development` setelah migrasi
dan setelah data master 2026 tersedia. Pada database lokal yang sudah berisi
data master, cukup jalankan perintah realisasi.

Seed membuat empat surat tugas beserta invoice perjalanan, peserta, dan rincian
biaya, serta empat invoice nonperjalanan. Nomor invoice memakai akhiran
`/INV/SIM-2026` agar mudah ditemukan. Menjalankan ulang seed pada dataset yang
sudah lengkap tidak menggandakan invoice.

## User dan divisi

| Username | Role | DivisionId |
| --- | --- | --- |
| superAdmin | superAdmin | 1 |
| admin | kpa | 1 |
| operator | operator | 1 |
| staff1 | staff | 1 |
| staff2 | staff | 2 |
| staff3 | staff | 3 |
| staff4 | staff | 4 |
| staff5 | staff | 5 |
| staff6 | staff | 6 |
| ppk1 | ppk | 1 |
| ppk2 | ppk | 2 |
| ppk3 | ppk | 3 |

Semua user menggunakan password awal sementara `12345`. Hash bcrypt disimpan
langsung di `data/users.json` dan dimasukkan apa adanya oleh seeder, tanpa
hash ulang atau variabel environment.
NIP, pangkat, dan golongan pada akun di atas adalah data simulasi. NIP memakai
akhiran `000` untuk menandai nomor fiktif.
Divisi: 1 Tata Usaha, 2 Inspeksi, 3 Sertifikasi, 4 Penindakan, 5 Pengujian,
6 Penindakan. Nama divisi 4 dan 6 mengikuti permintaan, dengan ID berbeda.

## Regenerasi data anggaran

Data JSON sudah siap digunakan; seeding tidak membutuhkan Python.
Untuk memperbarui hasil ekstraksi PDF:

```powershell
python -m pip install pypdf
python scripts/extract-budget.py
npm.cmd run seed:validate
```

Ekstraktor memeriksa jumlah item terhadap setiap subtotal akun, subkomponen,
komponen, RO, KRO, dan total alokasi PDF sebelum menulis JSON. Baris nominal
yang terpisah dari uraian dalam PDF juga ditangani. Regenerasi mempertahankan
ID serta urutan item yang digunakan seed awal.

`seed:validate` mengecek kecocokan account terhadap CSV, ID unik, panjang nama,
seluruh foreign key dan konsistensi leluhur, staff setiap divisi, serta perilaku
seeder dan hash password. Pemeriksaan ini tidak membutuhkan MySQL.
