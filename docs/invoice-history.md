# Riwayat invoice

Jalankan `npm run db:migrate` sebelum memulai backend. Invoice lama yang telah disetujui mendapat status `approved`. Invoice lama lainnya mendapat status `pending`. Riwayat dimulai sejak fitur ini aktif.

Kirim `PATCH /invoices/:id/status` dengan JSON seperti `{"action":"request_revision","note":"Periksa nominal lampiran."}`.

| Tindakan | Status awal | Status baru | Izin |
| --- | --- | --- | --- |
| `request_revision` | `pending` | `needs_revision` | `invoices.review` |
| `resubmit` | `needs_revision` atau `rejected` | `pending` | `invoices.update` |
| `approve` | `pending` | `approved` | `invoices.approve` |
| `reject` | `pending` | `rejected` | `invoices.approve` |
| `revoke_approval` | `approved` | `pending` | `invoices.approve` |

Isi `note` untuk permintaan perbaikan dan penolakan. Setelah salah satu tindakan itu, simpan perbaikan lewat endpoint edit yang sudah ada, lalu kirim tindakan `resubmit`. Siklus ini dapat diulangi pada invoice yang sama dan setiap tindakan menambah satu entri riwayat. Aktifkan `invoices.review` dan `invoices.read` untuk role verifikator melalui pengaturan izin.

`GET /invoices/:id/history` memerlukan `invoices.read` dan mengembalikan kejadian terbaru terlebih dahulu. Setiap entri menyertakan `action`, `previousStatus`, `status`, `actorId`, `actorName`, `actorRole`, `note`, dan `createdAt`. Parameter `page` dan `limit` bersifat opsional. Pembuatan, perubahan isi invoice, perubahan tanggal bayar, dan penghapusan juga dicatat.

Endpoint lama `PATCH /invoices/:id/approve` tetap menyetujui invoice berstatus `pending` atau membatalkan persetujuan pada invoice berstatus `approved`. Gunakan endpoint status untuk mengirim tindakan tertentu secara eksplisit.
