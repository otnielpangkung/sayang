# Hak akses per role

Jalankan `npm run db:migrate` sebelum menjalankan backend versi ini. Tabel `Roles` menyimpan enam role, yaitu `superAdmin`, `kpa`, `ppk`, `operator`, `verifikator`, dan `staff`. Migrasi memindahkan pengaturan izin yang tersimpan dari `RolePermissions` dan menghubungkan setiap akun ke `Roles.id` melalui `Users.roleId`. API tetap mengirim kode role sebagai string.

Operator dapat dibuat di bidang mana pun dengan `DivisionId` yang valid. Verifikator hanya dapat dibuat dan mengakses API jika bidang akunnya bernama Tata Usaha. Role `verifikator` dimulai dengan daftar izin kosong dan dapat dikonfigurasi oleh `superAdmin`.

Izin awal `staff` mencakup pembacaan anggaran, revisi, invoice, dan perjalanan. `operator` dan `ppk` juga dapat mengelola draft revisi, invoice, surat tugas, dan pelaku perjalanan sesuai izin pada katalog. `kpa` mendapat izin awal untuk persetujuan invoice, tanggal bayar, pengelolaan revisi, tarif, dan divisi, serta pembacaan akun. `superAdmin` dimulai dengan seluruh izin.

| Endpoint | Kegunaan |
| --- | --- |
| `GET /me/permissions` | Mengembalikan `{ role, permissions }` untuk pengguna yang sedang login. Gunakan daftar izin ini untuk menampilkan menu dan tombol. |
| `GET /role-permissions` | Mengembalikan `{ catalog, roles }`. Setiap entri katalog memiliki `key`, `label`, dan `editable`. Setiap entri role memiliki `role` dan `permissions`. |
| `PUT /role-permissions/:role` | Mengganti seluruh daftar izin yang dapat diedit untuk satu role dan mengembalikan `{ role, permissions }` setelah penyimpanan. |

Untuk menyimpan pengaturan, kirim JSON seperti `{"permissions":["budget.read","invoices.read"]}`. Array kosong menghapus seluruh izin yang dapat diedit. Frontend hanya perlu mengirim izin dengan `editable: true`. Izin `permissions.manage` selalu dimiliki `superAdmin` dan mengontrol akses ke dua endpoint `/role-permissions`. Akun yang diberi `users.create` dapat membuat akun. Untuk pengguna selain `superAdmin`, role akun baru harus memiliki izin yang tercakup dalam izin pembuatnya.

Pakai `Authorization: Bearer <token>` atau header `access_token`. Backend membaca role akun dan izin terkini pada setiap permintaan. Perubahan berlaku pada permintaan berikutnya dengan token yang sama. Muat ulang `GET /me/permissions` untuk menyegarkan tampilan pengguna.
