# Panduan Deploy Aplikasi Kasir Toko dengan Vercel & Supabase

Panduan ini disusun langkah demi langkah untuk men-deploy aplikasi **Kasir Toko** (`Node.js + Express + EJS + PostgreSQL`) secara **gratis & cepat** menggunakan:
- **Supabase** sebagai database PostgreSQL cloud (lengkap dengan SQL Editor dan Connection Pooler)
- **Vercel** sebagai hosting Node.js/Express (*Serverless Functions*) yang langsung mendapatkan **HTTPS / SSL gratis** dan **auto-deploy dari GitHub**

---

## Arsitektur Deploy

```text
Browser User
   │
   │  HTTPS (Auto SSL dari Vercel)
   ▼
Vercel Serverless Function (api/index.js ──▶ server.js + src/views + src/public)
   │
   │  PostgreSQL over SSL (IPv4 — Transaction Pooler port 6543)
   ▼
Supabase PostgreSQL (database: postgres)
```

---

## Prasyarat

1. Akun **GitHub** (untuk menyimpan kode project dan menghubungkannya ke Vercel).
2. Akun **Supabase** gratis di [https://supabase.com](https://supabase.com).
3. Akun **Vercel** gratis di [https://vercel.com](https://vercel.com) (login pakai GitHub agar integrasi langsung aktif).
4. **Git** sudah terpasang di laptop Anda.

---

## Tahap 1 — Buat Database PostgreSQL di Supabase

1. Login ke dashboard Supabase dan klik **New Project**.
2. Isi konfigurasi project:
   - **Name**: `kasir-toko`
   - **Database Password**: buat password yang kuat (simpan baik-baik!).
     > **Tips:** Gunakan kombinasi huruf dan angka saja (hindari karakter khusus seperti `@`, `#`, `?`, `/`, `%`) agar tidak perlu melakukan *URL-encoding* pada connection string `DATABASE_URL`.
   - **Region**: pilih yang paling dekat dengan Indonesia, yaitu **Southeast Asia (Singapore / `ap-southeast-1`)**.
3. Klik **Create new project** dan tunggu ~1–2 menit sampai database selesai disiapkan.

### Ambil Connection String (`DATABASE_URL`) yang Benar untuk Vercel

1. Di halaman project Supabase, klik tombol **Connect** di bagian atas dashboard.
2. Pilih tab **Connection string** -> ubah **Type** menjadi **URI**.
3. Pilih mode **Transaction pooler** (port **`6543`**, host berformat `aws-0-ap-southeast-1.pooler.supabase.com`).
4. Salin URI-nya, bentuknya kira-kira seperti ini:
   ```text
   postgresql://postgres.abcdefghijklmno:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
   ```
5. Ganti `[YOUR-PASSWORD]` dengan password database yang Anda buat di langkah 2 (tanpa tanda kurung siku `[` `]`).

> **Kenapa wajib memakai Transaction Pooler (`6543`), bukan Direct Connection (`db.xxx.supabase.co:5432`)?**
> - **Direct Connection** di Supabase Free Tier hanya memakai **IPv6**, sedangkan Vercel Serverless berjalan di jaringan **IPv4** — jika memakai Direct Connection, koneksi di Vercel akan gagal (`ENETUNREACH` / `ECONNREFUSED`).
> - **Transaction Pooler (`6543`)** mendukung **IPv4** dan mampu menampung banyak koneksi singkat dari Vercel Serverless (tidak cepat penuh seperti Session Pooler `5432`).
> - Transaksi ACID aplikasi ini (`BEGIN`, `SELECT ... FOR UPDATE`, `COMMIT`, `ROLLBACK` lewat `pg`) **aman berjalan di Transaction Pooler** karena Supavisor menahan koneksi PostgreSQL yang sama selama blok `BEGIN ... COMMIT` berlangsung, dan kode kita tidak menggunakan *named prepared statements*.

---

## Tahap 2 — Buat Tabel (`schema.sql`) & Data Awal (`seed.sql`) di Supabase

Cara paling mudah adalah langsung lewat **SQL Editor** di dashboard Supabase:

1. Di sidebar kiri Supabase, klik **SQL Editor** -> **New query**.
2. Buka file `database/schema.sql` di laptop Anda, copy seluruh isinya, paste ke SQL Editor, lalu klik **Run**.
   - Pastikan muncul pesan **`Success. No rows returned`**.
3. *(Opsional — untuk demo/presentasi)* Jika ingin mengisi 8 produk + contoh pembelian & penjualan:
   - Buka **New query**, copy seluruh isi file `database/seed.sql`, paste, lalu klik **Run**.
4. Cek di menu **Table Editor** (sidebar kiri): pastikan 5 tabel sudah terbentuk (`produk`, `pembelian`, `detail_pembelian`, `penjualan`, `detail_penjualan`).

### Bonus Keamanan Supabase (Aktifkan RLS)

Secara default, Supabase membuka akses REST API publik (`anon` key) untuk tabel di schema `public`. Karena aplikasi Express kita terhubung langsung sebagai user `postgres` lewat library `pg`, sangat disarankan mengaktifkan **Row Level Security (RLS)** agar tabel tidak bisa diakses dari luar lewat REST API Supabase:

Jalankan query ini sekali di **SQL Editor**:

```sql
ALTER TABLE produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE pembelian ENABLE ROW LEVEL SECURITY;
ALTER TABLE detail_pembelian ENABLE ROW LEVEL SECURITY;
ALTER TABLE penjualan ENABLE ROW LEVEL SECURITY;
ALTER TABLE detail_penjualan ENABLE ROW LEVEL SECURITY;
```

> Tenang: user `postgres` yang dipakai Express (`DATABASE_URL`) otomatis melewati RLS sehingga aplikasi Kasir Toko tetap bisa membaca, menambah, mengubah, dan menghapus data seperti biasa.

---

## Tahap 3 — 3 Persiapan Kecil pada Kode Project untuk Vercel

Agar aplikasi yang awalnya berjalan di server lokal/VPS bisa berjalan lancar sebagai **Serverless Function** di Vercel + **SSL PostgreSQL** di Supabase, lakukan 3 penyesuaian kecil berikut:

### 1. Update `src/config/db.js` (Dukung `DATABASE_URL` + SSL)

Ubah isi file `src/config/db.js` agar otomatis memakai `DATABASE_URL` + SSL ketika di-deploy ke Vercel, tetapi tetap kompatibel dengan PostgreSQL lokal (`DB_HOST`, `DB_USER`, dll.):

```js
const { Pool } = require('pg');
require('dotenv').config();

let pool;

if (process.env.DATABASE_URL) {
  // Mode Cloud (Supabase + Vercel): pakai connection string & SSL
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,
  });
} else {
  // Mode Lokal / VPS: pakai PostgreSQL lokal tanpa SSL
  pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'kasir_toko',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  });
}

module.exports = pool;
```

### 2. Buat Entrypoint Vercel di `api/index.js`

Buat folder `api` di root project, lalu buat file `api/index.js`:

```js
const app = require('../server');

module.exports = app;
```

> File `server.js` di project ini **sudah siap untuk Vercel** karena sudah memiliki guard `if (require.main === module) { app.listen(...); }` dan mengekspor `module.exports = app;`. Jadi `npm start` / `npm run dev` di laptop tetap berjalan normal!

### 3. Buat Konfigurasi `vercel.json` di Root Project

Buat file `vercel.json` di root folder `kasirToko`:

```json
{
  "version": 2,
  "functions": {
    "api/index.js": {
      "includeFiles": "src/**"
    }
  },
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/api/index.js"
    }
  ]
}
```

> **Kenapa `"includeFiles": "src/**"` sangat penting?**
> Di Vercel Serverless, file non-JavaScript seperti template **`.ejs`** (`src/views/**`) dan aset statis **`src/public/script.js`** sering tidak ikut terbawa otomatis ke bundle serverless. Baris `includeFiles` memastikan seluruh isi folder `src/` ikut di-package sehingga `res.render(...)` dan `/script.js` tidak mengalami error *not found*.

### 4. *(Opsional)* Uji Koneksi ke Supabase dari Laptop Sebelum Push

Anda bisa mengetes koneksi ke Supabase dari terminal laptop (pastikan tidak menimpa `.env` lokal jika masih dipakai untuk DB lokal, atau sementara isi `DATABASE_URL` di `.env`):

```powershell
# Contoh uji cepat di PowerShell tanpa mengubah file .env lokal:
$env:DATABASE_URL="postgresql://postgres.REF:PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
npm run db:test
```

Jika muncul `Koneksi PostgreSQL BERHASIL!`, berarti `DATABASE_URL` dan `src/config/db.js` sudah benar.

---

## Tahap 4 — Push Kode ke GitHub

Pastikan `.env` dan `node_modules/` sudah tercatat di `.gitignore` (keduanya sudah ada di `.gitignore` proyek ini) agar password database **tidak pernah ter-upload ke GitHub**.

Jalankan di terminal folder project (`d:\code\nodejs\full-stack\kasirToko`):

```bash
git init
git add .
git commit -m "Siapkan konfigurasi deploy Vercel dan Supabase"
git branch -M main
git remote add origin https://github.com/USERNAME/kasir-toko.git
git push -u origin main
```

*(Jika repository sudah ada sebelumnya, cukup `git add .`, `git commit -m "..."`, dan `git push`.)*

---

## Tahap 5 — Deploy ke Vercel

Anda bisa memilih **Cara A (Dashboard Web)** yang paling mudah, atau **Cara B (CLI)**.

### Cara A — Lewat Dashboard Web Vercel (Disarankan)

1. Login ke [https://vercel.com](https://vercel.com) -> klik **Add New...** -> **Project**.
2. Pilih repository GitHub `kasir-toko` lalu klik **Import**.
3. Pada bagian konfigurasi:
   - **Framework Preset**: biarkan `Other`.
   - **Root Directory**: biarkan `./`.
   - **Build Command** & **Output Directory**: biarkan kosong/default.
4. Buka bagian **Environment Variables**, lalu tambahkan 1 variabel berikut:
   - **Key**: `DATABASE_URL`
   - **Value**: paste connection string **Transaction Pooler (port `6543`)** dari Tahap 1
   - **Environments**: centang **Production**, **Preview**, dan **Development**
5. Klik **Deploy** dan tunggu proses selesai (~30–60 detik).

### Cara B — Lewat Vercel CLI

Jika Anda lebih suka dari terminal:

```bash
npm install -g vercel
vercel login
vercel link
vercel env add DATABASE_URL production
```
*(Saat diminta memasukkan value, paste connection string Transaction Pooler port `6543`.)*

Lalu deploy ke produksi:

```bash
vercel --prod
```

---

## Tahap 6 — Verifikasi Deploy

Setelah Vercel menampilkan URL (misalnya `https://kasir-toko.vercel.app`):

1. **Cek koneksi database**: buka `https://kasir-toko.vercel.app/health`.
   - Hasil yang benar:
     ```json
     {"status":"ok","data":{"database":"postgres","waktu":"..."}}
     ```
2. **Cek halaman & JavaScript (`src/public/script.js`)**:
   - Buka `https://kasir-toko.vercel.app` -> harus otomatis redirect ke `/penjualan`.
   - Klik tombol **+ Tambah** pada salah satu produk -> pastikan masuk ke keranjang belanja (membuktikan `/script.js` berhasil termuat).
3. **Cek CRUD & Transaksi ACID**:
   - Coba checkout dengan uang kurang -> harus muncul pesan *Transaksi dibatalkan (ROLLBACK)* dan stok tetap utuh.
   - Coba checkout dengan uang cukup -> harus tampil halaman struk dan stok berkurang.
   - Cek juga menu **Produk**, **Pembelian**, dan **Riwayat**.

---

## Update Kode & Catatan Penting Paket Gratis

### 1. Cara Update Aplikasi
Setiap kali Anda mengubah kode di laptop dan menjalankan:
```bash
git add .
git commit -m "Update fitur"
git push
```
Vercel akan **otomatis men-deploy ulang** versi terbaru dalam hitungan detik.

> Jika Anda mengubah Environment Variable (`DATABASE_URL`) di dashboard Vercel, klik menu **Deployments** -> titik tiga (`...`) pada deployment terbaru -> **Redeploy** agar nilai baru terbaca.

### 2. Hal Penting pada Paket Gratis (Free Tier)
- **Supabase Free Tier Auto-Pause**: Jika project tidak menerima aktivitas database selama **7 hari berturut-turut**, Supabase akan men-pause database sementara. Jika itu terjadi, cukup buka dashboard Supabase dan klik **Restore project**.
- **Keamanan Akses Publik**: Sama seperti di VPS, aplikasi kasir ini belum memiliki fitur login. Jangan sebarkan URL Vercel Anda secara bebas jika berisi data penting — atau aktifkan **Vercel Deployment Protection** (pengaturan project Vercel) untuk membatasi akses hanya untuk akun Anda, maupun tambahkan middleware login sederhana di Express.
- **Kapan pilih Vercel + Supabase vs VPS Ubuntu + Caddy + PM2?**
  - **Vercel + Supabase**: Paling cocok untuk **demo, presentasi tugas kuliah, atau prototipe** karena gratis, tanpa urus server/OS, dan langsung dapat HTTPS.
  - **VPS Ubuntu + Caddy + PM2** (lihat `PANDUAN_DEPLOY.md`): Lebih cocok untuk **pemakaian toko nyata 24/7** karena database tidak pernah auto-pause, tidak ada *cold start*, dan bisa memasang `basic_auth` Caddy langsung.

---

## Troubleshooting Umum

| Gejala / Error | Penyebab Umum | Solusi |
| :--- | :--- | :--- |
| **`Error: Failed to lookup view "penjualan/kasir"`** | Folder `src/views` tidak ikut terbawa ke bundle Serverless Function. | Pastikan `vercel.json` sudah memiliki `"functions": { "api/index.js": { "includeFiles": "src/**" } }` dan sudah di-push ke GitHub. |
| **Keranjang tidak bereaksi / `/script.js` 404** | Folder `src/public` belum ter-bundle di Vercel. | Pastikan `"includeFiles": "src/**"` ada di `vercel.json` (bukan hanya `src/views/**`). |
| **`ENETUNREACH` atau `ECONNREFUSED` ke Supabase** | Memakai **Direct Connection** (`db.xxx.supabase.co:5432`) yang IPv6-only. | Ganti `DATABASE_URL` ke **Transaction Pooler** (`aws-0-...pooler.supabase.com:6543`) lalu **Redeploy** di Vercel. |
| **`self-signed certificate in certificate chain`** | `DATABASE_URL` mengandung `?sslmode=require` atau opsi `ssl` belum diatur di `db.js`. | Hapus `?sslmode=require` dari akhir `DATABASE_URL`, dan pastikan `src/config/db.js` memakai `ssl: { rejectUnauthorized: false }`. |
| **`MaxClientsInSessionMode: max clients reached`** | Memakai Session Pooler (`5432`) dan koneksi habis saat traffic bersamaan. | Pindah ke **Transaction Pooler (port `6543`)** dan pastikan `max: 5` dipasang di `new Pool(...)` pada `src/config/db.js`. |
| **`password authentication failed` / URI invalid** | Password database mengandung simbol khusus (`@`, `#`, `?`, `/`, `%`) atau masih tertulis `[YOUR-PASSWORD]`. | Reset password database di Supabase (**Project Settings -> Database**) menggunakan huruf & angka saja, lalu update `DATABASE_URL` di Vercel dan **Redeploy**. |
| **`500 Internal Server Error` di `/health`** | Cek detail error di log Vercel. | Buka dashboard Vercel -> tab **Logs** (Runtime Logs) untuk melihat pesan error exact dari Express / PostgreSQL. |
