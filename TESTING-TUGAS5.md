# Panduan Pengujian Tugas 5 (Audit Log)

Siapkan: SQL Server + SSMS, `db/06-audit-tugas5.sql` sudah dijalankan, `npm run seed:passwords` sudah dijalankan,
backend (`npm run dev`) dan frontend (`cd frontend && npm run dev`) hidup. Akun uji (password `Password123`):
admin `admin@kantin.test`, owner `tini@kantin.test`, customer `bagas@student.test`.

## A. Pengujian otomatis
```bash
npm run test:tugas5
```
Skrip memanggil API lalu membaca tabel `AUDIT_LOGS` langsung dari SQL Server. Tempel seluruh keluarannya ke laporan.
Baris audit uji tidak bisa dihapus (append-only), jadi hasilnya akan menambah baris di tabel.

## B. Pengujian manual (untuk screenshot laporan)
| No | Skenario | Langkah | Hasil | Bukti |
| --- | --- | --- | --- | --- |
| 1 | Login/Logout tercatat | Login admin di frontend, klik **Keluar**. Jalankan `db/08-bukti-audit.sql` di SSMS | Baris LOGIN dan LOGOUT dengan `role`, `ip_address`, `user_agent`, `result` | Gambar 7 |
| 2 | GET /:id | Login admin, buka **Audit log**, klik **Detail** | Modal menampilkan metadata, IP, user agent (Network: `GET /api/v1/audit-logs/:id` 200) | Gambar 4, 6 |
| 2b | ID tidak ada | Swagger/Postman: `GET /api/v1/audit-logs/2147483647` | 404 | JSON |
| 3 | Audit logout gagal | Di SSMS (admin): `DENY INSERT ON dbo.AUDIT_LOGS TO verla;` lalu logout dari frontend. Setelah itu `REVOKE INSERT ON dbo.AUDIT_LOGS FROM verla;` | Logout tetap sukses (200), log server menulis `[audit] Gagal menulis audit LOGOUT`, tidak ada baris baru | Log terminal |
| 4 | Filter | Isi User ID / Target ID di halaman Audit log, klik **Terapkan** | Hanya baris yang cocok; total sesuai `COUNT` di SSMS | Gambar 2 |
| 5 | 401 / 403 | Panggil `GET /api/v1/audit-logs` tanpa token, lalu dengan token owner/customer | 401 dan 403 | JSON |
| 6 | Baseline menu | Login admin, ubah/tambah/hapus menu via Swagger (`/menu-items`) | Baris `CREATE_MENU`, `UPDATE_MENU`, `DELETE_MENU` | Hasil kueri 08 |
| 7 | Append-only | Jalankan `db/07-uji-append-only.sql` | UPDATE dan DELETE ditolak (error 50010) | Gambar 8 |
| 8 | Frontend | Filter, pagination (Per halaman 10 lalu Berikutnya), modal detail | Sesuai | Gambar 1-4 |

Catatan: untuk skenario 3 ganti `verla` dengan `DB_USER` Anda bila berbeda. Jangan lupa `REVOKE` setelah selesai.
