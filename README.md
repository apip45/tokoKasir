# Aplikasi Kasir Warung / Toko (Proyek Akhir Basis Data)

Aplikasi kasir sederhana (khusus pengguna **kasir / penjual**) yang dibangun dengan **Node.js**, **Express.js**, **EJS**, dan **PostgreSQL** (`pg`). Proyek ini menerapkan desain database **5 tabel inti (3NF)** beserta `VIEW`, fitur **CRUD**, serta **Manajemen Transaksi & Prinsip ACID** (`BEGIN`, `SELECT ... FOR UPDATE`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT` / *restore*, `RELEASE SAVEPOINT`, `COMMIT`, `ROLLBACK`).

Dokumentasi rancangan lengkap tersedia di [RANCANGAN.md](./RANCANGAN.md).

## Struktur Database (5 Tabel 3NF + 3 VIEW)

- **Tabel**: `produk`, `pembelian`, `detail_pembelian`, `penjualan`, `detail_penjualan`.
- **VIEW** (menghitung atribut turunan agar tabel inti bebas ketergantungan transitif): `v_penjualan` (`kembalian`), `v_detail_penjualan` (`subtotal`), `v_detail_pembelian` (`subtotal`).

## Cara Menjalankan Proyek

1. **Install dependensi**
   ```bash
   npm install
   ```

2. **Atur konfigurasi `.env`**
   Salin `.env.example` menjadi `.env`, lalu sesuaikan kredensial PostgreSQL (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`).

3. **Buat database, tabel, dan data awal**
   ```bash
   npm run db:create
   npm run db:setup
   npm run db:test
   ```

4. **Jalankan server aplikasi**
   ```bash
   npm run dev
   ```
   Buka di browser: `http://localhost:3000` (otomatis mengarah ke halaman **Kasir Penjualan**).

## Menjalankan Pengujian Otomatis CRUD & ACID

Jalankan perintah berikut untuk memverifikasi Atomicity, Consistency, Savepoint/Restore, Isolation/Concurrency (`FOR UPDATE`), dan Durability secara otomatis:

```bash
npm run test:acid
```

## Fitur Utama (Khusus Kasir / Penjual)

- **Kasir Penjualan (`/penjualan/kasir`)**: Checkout multi-barang dengan pilihan mode **Strict (`ROLLBACK` penuh)** atau **Savepoint (`ROLLBACK TO SAVEPOINT` / restore per item gagal)** serta tampilan **Log Langkah SQL**.
- **Riwayat & Struk Penjualan (`/penjualan`)**: Lihat daftar & cetak struk penjualan (via `v_penjualan` & `v_detail_penjualan`) serta hapus/batal penjualan yang mengembalikan stok secara atomik.
- **Pembelian / Restock (`/pembelian`)**: Input pembelian stok dari pemasok (mendukung mode Strict & Savepoint), lihat detail pembelian, dan hapus pembelian dengan proteksi `CHECK (stok >= 0)`.
- **Data Produk (`/produk`)**: CRUD master produk (cari, tambah, edit, hapus dengan proteksi `FOREIGN KEY ON DELETE RESTRICT`).
