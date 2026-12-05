# Aplikasi Kasir Warung / Toko (Proyek Akhir Basis Data)

Aplikasi kasir sederhana (khusus pengguna **kasir / penjual**) yang dibangun dengan **Node.js**, **Express.js**, **EJS**, dan **PostgreSQL** (`pg`). Proyek ini dirancang dengan kode yang sangat mudah dipahami: struktur **MVC** (`routes` + `controllers` + `views`), RESTful `GET`/`POST`/`PUT`/`DELETE`, **tanpa middleware `res.locals`**, **tanpa `next(err)`**, dan **tanpa `JSON.parse`** — fokus penuh pada **5 tabel inti (3NF)**, **CRUD**, serta **Transaksi ACID** (`BEGIN`, `SELECT ... FOR UPDATE`, `COMMIT`, `ROLLBACK`).

- Rancangan lengkap & diagram ERD Notasi Chen: [RANCANGAN.md](./RANCANGAN.md)
- Bedah per baris schema database (`schema.sql`): [DOKUMENTASI_SCHEMA.md](./DOKUMENTASI_SCHEMA.md)
- Penjelasan alur SQL & logic setiap fungsi controller: [DOKUMENTASI_SQL.md](./DOKUMENTASI_SQL.md)

## Struktur Database (5 Tabel Inti - 3NF)

- **Tabel**: `produk`, `pembelian`, `detail_pembelian`, `penjualan`, `detail_penjualan`.
- Atribut turunan seperti `subtotal` (`jumlah × harga`) dan `kembalian` (`pembayaran - total`) tidak disimpan sebagai kolom fisik agar tabel memenuhi **3NF**, melainkan dihitung langsung pada query `SELECT`.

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
   Buka di browser: `http://localhost:3000` (otomatis mengarah ke halaman **Penjualan / Kasir**).

## Menjalankan Pengujian Otomatis CRUD & ACID

```bash
npm run test:acid
```

## Fitur Utama (Khusus Kasir / Penjual)

- **Penjualan / Kasir (`/penjualan`)**: Form kasir 2 kolom (klik `+ Tambah` ke keranjang + hitung total & kembalian otomatis) menggunakan transaksi ACID (`BEGIN`, `FOR UPDATE`, `COMMIT`, `ROLLBACK`).
- **Riwayat & Struk Penjualan (`/penjualan/riwayat`)**: Halaman khusus daftar riwayat penjualan, cetak struk, serta hapus/batal penjualan yang mengembalikan stok secara atomik.
- **Pembelian / Restock (`/pembelian`)**: Form restock dinamis (`+ Tambah Baris`, auto isi harga beli & hitung total) + riwayat & detail pembelian, dengan proteksi `CHECK (stok >= 0)` saat penghapusan.
- **Data Produk (`/produk`)**: CRUD master produk (`GET`, `POST`, `PUT`, `DELETE`) dengan proteksi `CHECK >= 0` dan `FOREIGN KEY ON DELETE RESTRICT`.
