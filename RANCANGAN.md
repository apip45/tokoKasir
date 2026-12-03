# Rancangan Proyek Akhir Basis Data: Aplikasi Kasir Warung / Toko

Dokumen ini berisi rancangan sederhana dan mudah dipahami untuk proyek akhir mata kuliah **Basis Data**: membangun aplikasi **Kasir Toko** menggunakan **Node.js**, **Express.js**, **EJS**, dan **PostgreSQL** dengan skema database **5 tabel inti yang memenuhi aturan 3NF**, implementasi **CRUD** (`GET`, `POST`, `PUT`, `DELETE`), serta **Manajemen Transaksi & Prinsip ACID** (`BEGIN`, `SELECT ... FOR UPDATE`, `COMMIT`, dan `ROLLBACK`).

---

## 1. Ruang Lingkup Pengguna & Prinsip Penyederhanaan

- **Pengguna Tunggal (Kasir / Penjual)**: Aplikasi digunakan langsung oleh kasir atau pemilik warung/toko — tanpa halaman pembeli dan tanpa sistem login/multi-role.
- **Menu Utama (Navigasi Kasir)**:
  1. **Penjualan (Kasir)** (`/penjualan`) — form input penjualan kasir 2 kolom (daftar produk & keranjang).
  2. **Riwayat Penjualan** (`/penjualan/riwayat`) — melihat daftar transaksi penjualan, cetak struk, dan hapus/batalkan penjualan.
  3. **Pembelian (Restock)** (`/pembelian`) — form pembelian barang dari pemasok (stok masuk) dan riwayat pembelian.
  4. **Data Produk** (`/produk`) — mengelola master barang (CRUD nama, harga beli, harga jual, dan stok).
- **Kode Sederhana & Transparan (Ramah Pemula)**:
  - Mempertahankan arsitektur **MVC** (`routes/` + `controllers/` + `views/`) dan HTTP method `GET`, `POST`, `PUT`, `DELETE` (`method-override`).
  - Penulisan router ringkas langsung ke nama fungsi controller (contoh: `router.get('/', daftarProduk)`).
  - Seluruh fungsi controller hanya memakai parameter **`(req, res)`** — tanpa `next(err)` dan tanpa middleware `res.locals` global.
  - **Form barang dinamis tanpa `JSON.parse`**: Halaman Kasir memakai keranjang klik `+ Tambah` (2 kolom) dan halaman Pembelian memakai tombol `+ Tambah Baris` dengan script sederhana di `src/public/script.js`. Setiap baris memakai field HTML biasa (`name="id_produk"`, `name="jumlah"`, `name="harga_beli"`) sehingga controller tetap sederhana.
  - Pesan notifikasi (`success` / `error`) dikirim eksplisit di setiap `res.render(...)`.

---

## 2. Tech Stack & Dependensi

| Komponen | Pilihan | Fungsi |
| :--- | :--- | :--- |
| **Backend** | Node.js + Express.js | Routing dan penanganan request HTTP. |
| **View Engine** | EJS (`ejs`) | Merender halaman HTML dinamis dari server. |
| **Database** | PostgreSQL | RDBMS utama dengan dukungan penuh transaksi ACID dan constraint integritas. |
| **Driver DB** | `pg` (`node-postgres`) | Menjalankan query SQL langsung serta kendali eksplisit `BEGIN`, `FOR UPDATE`, `COMMIT`, dan `ROLLBACK`. |
| **Pendukung** | `dotenv`, `method-override` | Konfigurasi `.env` dan dukungan method `PUT` / `DELETE` pada form HTML EJS. |
| **UI** | Bootstrap 5 (CDN) | Styling antarmuka sederhana tanpa perlu proses build CSS. |

---

## 3. Struktur Folder (MVC Sederhana)

```text
kasirToko/
├── database/
│   ├── schema.sql                   # DDL 5 tabel 3NF, constraint, dan index PostgreSQL
│   ├── seed.sql                     # Data awal produk & contoh transaksi
│   ├── create-db.js                 # Utilitas buat database sesuai .env
│   ├── run-sql.js                   # Utilitas jalankan file SQL
│   ├── test-db.js                   # Cek koneksi PostgreSQL
│   ├── erd-chen.png                 # Diagram ERD Notasi Chen (PNG)
│   └── erd-chen.svg                 # Diagram ERD Notasi Chen (SVG)
├── src/
│   ├── config/
│   │   └── db.js                    # Konfigurasi koneksi pg.Pool
│   ├── controllers/
│   │   ├── produkController.js      # CRUD Produk (req, res)
│   │   ├── pembelianController.js   # Pembelian stok ACID (req, res)
│   │   └── penjualanController.js   # Kasir & Penjualan ACID (req, res)
│   ├── routes/
│   │   ├── produkRoutes.js          # router.get('/', daftarProduk), dst.
│   │   ├── pembelianRoutes.js       # router.get('/', halamanPembelian), dst.
│   │   └── penjualanRoutes.js       # router.get('/', halamanKasir), router.get('/riwayat', riwayatPenjualan), dst.
│   ├── public/
│   │   └── script.js                # Script sederhana keranjang kasir & tambah baris restock
│   └── views/
│       ├── partials/
│       │   └── nav.ejs              # Menu navigasi sederhana
│       ├── produk/                  # index.ejs, form.ejs
│       ├── pembelian/               # index.ejs, detail.ejs
│       └── penjualan/               # kasir.ejs, riwayat.ejs, detail.ejs
├── tests/
│   └── acid-test.js                 # Pengujian otomatis 8 skenario CRUD & ACID
├── .env.example
├── package.json
├── server.js                        # Entry point Express ringkas
├── RANCANGAN.md
├── DOKUMENTASI_SQL.md
└── README.md
```

---

## 4. Gambaran Alur Jual Beli & Struktur Database (5 Tabel Inti)

| No | Nama Tabel | Fungsi |
| :-: | :--- | :--- |
| 1 | `produk` | Menyimpan data master barang, harga modal (`harga_beli`), `harga_jual`, dan `stok` tersedia. |
| 2 | `pembelian` | Mencatat header transaksi pembelian barang dari pemasok. |
| 3 | `detail_pembelian` | Mencatat rincian barang, jumlah, dan harga beli pada tiap transaksi pembelian (menambah stok `produk`). |
| 4 | `penjualan` | Mencatat header transaksi penjualan di kasir. |
| 5 | `detail_penjualan` | Mencatat rincian barang, jumlah, dan harga jual pada tiap transaksi penjualan (mengurangi stok `produk`). |

```mermaid
flowchart LR
    Beli["PEMBELIAN & DETAIL_PEMBELIAN - Warung beli barang dari pemasok"] -->|"Stok bertambah (+)"| Prod["PRODUK - Data barang, harga, stok"]
    Prod -->|"Stok berkurang (-)"| Jual["PENJUALAN & DETAIL_PENJUALAN - Pelanggan membeli barang di kasir"]
```

---

## 5. Perancangan Database & Validasi 3NF

### 5.1 Entity Relationship Diagram (ERD — Notasi Chen)

Diagram ERD lengkap dengan notasi Chen (entitas persegi panjang, relasi belah ketupat, atribut oval dengan penanda `PK`/`FK`, dan kardinalitas `1`/`M`) tersedia di [erd-chen.png](./database/erd-chen.png) dan versi vektor [erd-chen.svg](./database/erd-chen.svg):

![ERD Notasi Chen - Kasir Toko](./database/erd-chen.png)

*(Versi Mermaid untuk ringkasan tipe data kolom)*:

```mermaid
erDiagram
    produk ||--o{ detail_pembelian : "dibeli_dalam"
    pembelian ||--|{ detail_pembelian : "memiliki"
    produk ||--o{ detail_penjualan : "terjual_dalam"
    penjualan ||--|{ detail_penjualan : "memiliki"

    produk {
        bigserial id_produk PK
        varchar nama_produk
        numeric harga_beli
        numeric harga_jual
        int stok
    }

    pembelian {
        bigserial id_pembelian PK
        timestamp tanggal
        numeric total
    }

    detail_pembelian {
        bigserial id_detail_pembelian PK
        bigint id_pembelian FK
        bigint id_produk FK
        int jumlah
        numeric harga_beli
    }

    penjualan {
        bigserial id_penjualan PK
        timestamp tanggal
        numeric total
        numeric pembayaran
    }

    detail_penjualan {
        bigserial id_detail PK
        bigint id_penjualan FK
        bigint id_produk FK
        int jumlah
        numeric harga
    }
```

### 5.2 Struktur Kolom per Tabel

#### A. Tabel `produk`
| Kolom | Tipe Data | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_produk` | `BIGSERIAL` | `PRIMARY KEY` | ID unik produk |
| `nama_produk` | `VARCHAR(100)` | `NOT NULL` | Nama barang |
| `harga_beli` | `NUMERIC(12,2)` | `NOT NULL, CHECK (harga_beli >= 0)` | Harga modal terakhir |
| `harga_jual` | `NUMERIC(12,2)` | `NOT NULL, CHECK (harga_jual >= 0)` | Harga jual saat ini |
| `stok` | `INTEGER` | `NOT NULL, DEFAULT 0, CHECK (stok >= 0)` | Jumlah stok tersedia |

#### B. Tabel `pembelian`
| Kolom | Tipe Data | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_pembelian` | `BIGSERIAL` | `PRIMARY KEY` | ID unik pembelian |
| `tanggal` | `TIMESTAMP` | `NOT NULL, DEFAULT CURRENT_TIMESTAMP` | Waktu pembelian |
| `total` | `NUMERIC(12,2)` | `NOT NULL, DEFAULT 0, CHECK (total >= 0)` | Total nominal pembelian |

#### C. Tabel `detail_pembelian`
| Kolom | Tipe Data | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_detail_pembelian` | `BIGSERIAL` | `PRIMARY KEY` | ID unik baris detail |
| `id_pembelian` | `BIGINT` | `NOT NULL, FK -> pembelian (ON DELETE CASCADE)` | Referensi header pembelian |
| `id_produk` | `BIGINT` | `NOT NULL, FK -> produk (ON DELETE RESTRICT)` | Referensi barang dibeli |
| `jumlah` | `INTEGER` | `NOT NULL, CHECK (jumlah > 0)` | Jumlah unit dibeli |
| `harga_beli` | `NUMERIC(12,2)` | `NOT NULL, CHECK (harga_beli >= 0)` | Harga beli historis saat transaksi |
| *(Composite Unique)* | - | `UNIQUE (id_pembelian, id_produk)` | Mencegah produk duplikat pada 1 pembelian |

#### D. Tabel `penjualan`
| Kolom | Tipe Data | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_penjualan` | `BIGSERIAL` | `PRIMARY KEY` | ID unik penjualan |
| `tanggal` | `TIMESTAMP` | `NOT NULL, DEFAULT CURRENT_TIMESTAMP` | Waktu transaksi kasir |
| `total` | `NUMERIC(12,2)` | `NOT NULL, DEFAULT 0, CHECK (total >= 0)` | Total belanja |
| `pembayaran` | `NUMERIC(12,2)` | `NOT NULL, CHECK (pembayaran >= 0)` | Uang diterima dari pembeli |
| *(Table Check)* | - | `CHECK (pembayaran >= total)` | Menjamin uang bayar tidak kurang dari total |

#### E. Tabel `detail_penjualan`
| Kolom | Tipe Data | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id_detail` | `BIGSERIAL` | `PRIMARY KEY` | ID unik baris detail |
| `id_penjualan` | `BIGINT` | `NOT NULL, FK -> penjualan (ON DELETE CASCADE)` | Referensi header penjualan |
| `id_produk` | `BIGINT` | `NOT NULL, FK -> produk (ON DELETE RESTRICT)` | Referensi barang terjual |
| `jumlah` | `INTEGER` | `NOT NULL, CHECK (jumlah > 0)` | Jumlah unit terjual |
| `harga` | `NUMERIC(12,2)` | `NOT NULL, CHECK (harga >= 0)` | Harga jual historis saat transaksi |
| *(Composite Unique)* | - | `UNIQUE (id_penjualan, id_produk)` | Mencegah produk duplikat pada 1 struk |

---

### 5.3 Pembuktian Kepatuhan Normalisasi (1NF -> 2NF -> 3NF)

1. **1NF (First Normal Form)**
   - Setiap kolom menyimpan nilai atomik (tunggal), tidak ada *repeating groups* (rincian barang dipisah ke `detail_pembelian` dan `detail_penjualan`), dan setiap tabel memiliki Primary Key.
2. **2NF (Second Normal Form)**
   - Sudah 1NF dan semua tabel memakai *single-column Primary Key* sehingga tidak ada *partial dependency*. Ditinjau dari *candidate key* `(id_penjualan, id_produk)` dan `(id_pembelian, id_produk)`, kolom `jumlah` dan `harga` bergantung penuh pada keduanya.
3. **3NF (Third Normal Form — Bebas Ketergantungan Transitif)**
   - **Tanpa kolom fisik `subtotal` pada tabel detail**: `{jumlah, harga} -> subtotal` adalah ketergantungan transitif yang rawan *update anomaly*. `subtotal` dihitung langsung pada query `SELECT` (`(jumlah * harga) AS subtotal`).
   - **Tanpa kolom fisik `kembalian` pada `penjualan`**: `{total, pembayaran} -> kembalian` juga ketergantungan transitif, sehingga dihitung pada query `SELECT` (`(pembayaran - total) AS kembalian`).
   - **Harga historis di tabel detail tetap valid 3NF**: `detail_penjualan.harga` dan `detail_pembelian.harga_beli` adalah *snapshot* harga saat transaksi terjadi, bukan salinan yang bergantung pada harga terkini di `produk`.
   - **Status `total` pada `penjualan` dan `pembelian`**: Tidak ada ketergantungan transitif di dalam tabelnya sendiri; dipertahankan agar constraint `CHECK (pembayaran >= total)` ditegakkan langsung oleh PostgreSQL dan dijaga konsistensinya oleh transaksi ACID.

---

### 5.4 SQL PostgreSQL (`database/schema.sql`)

```sql
CREATE TABLE produk (
    id_produk BIGSERIAL PRIMARY KEY,
    nama_produk VARCHAR(100) NOT NULL,
    harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
    harga_jual NUMERIC(12,2) NOT NULL CHECK (harga_jual >= 0),
    stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0)
);

CREATE TABLE pembelian (
    id_pembelian BIGSERIAL PRIMARY KEY,
    tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0)
);

CREATE TABLE detail_pembelian (
    id_detail_pembelian BIGSERIAL PRIMARY KEY,
    id_pembelian BIGINT NOT NULL REFERENCES pembelian(id_pembelian) ON DELETE CASCADE,
    id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
    jumlah INTEGER NOT NULL CHECK (jumlah > 0),
    harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
    CONSTRAINT uq_pembelian_produk UNIQUE (id_pembelian, id_produk)
);

CREATE TABLE penjualan (
    id_penjualan BIGSERIAL PRIMARY KEY,
    tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    pembayaran NUMERIC(12,2) NOT NULL CHECK (pembayaran >= 0),
    CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)
);

CREATE TABLE detail_penjualan (
    id_detail BIGSERIAL PRIMARY KEY,
    id_penjualan BIGINT NOT NULL REFERENCES penjualan(id_penjualan) ON DELETE CASCADE,
    id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
    jumlah INTEGER NOT NULL CHECK (jumlah > 0),
    harga NUMERIC(12,2) NOT NULL CHECK (harga >= 0),
    CONSTRAINT uq_penjualan_produk UNIQUE (id_penjualan, id_produk)
);
```

---

## 6. Penerapan Manajemen Transaksi & Prinsip ACID

Semua operasi transaksi dijalankan pada **satu koneksi `client = await pool.connect()`** dan selalu dilepas lewat `client.release()` pada blok `finally`.

### 6.1 Pemetaan Fitur terhadap Prinsip ACID

| Fitur / Endpoint | Fungsi Controller | A | C | I | D | Mekanisme Utama |
| :--- | :--- | :-: | :-: | :-: | :-: | :--- |
| **Create / Update Produk** (`POST /produk`, `PUT /produk/:id`) | `tambahProduk`, `editProduk` | - | Ya | - | Ya | `CHECK` constraint harga/stok >= 0 |
| **Delete Produk** (`DELETE /produk/:id`) | `hapusProduk` | - | Ya | - | Ya | `FOREIGN KEY (ON DELETE RESTRICT)` |
| **Create Pembelian** (`POST /pembelian`) | `tambahPembelian` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE` (urut ID), `COMMIT`/`ROLLBACK` |
| **Delete Pembelian** (`DELETE /pembelian/:id`) | `hapusPembelian` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE`, `CHECK (stok >= 0)`, `ON DELETE CASCADE`, `COMMIT`/`ROLLBACK` |
| **Create Penjualan** (`POST /penjualan`) | `tambahPenjualan` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE` (urut ID), `CHECK (pembayaran >= total)`, `COMMIT`/`ROLLBACK` |
| **Delete Penjualan** (`DELETE /penjualan/:id`) | `hapusPenjualan` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE`, kembalikan stok, `ON DELETE CASCADE`, `COMMIT`/`ROLLBACK` |
| **Read Riwayat & Detail** (`GET /penjualan*`, `GET /pembelian*`) | `halaman*`, `detail*` | - | Ya | Ya | - | Membaca data ter-`COMMIT` (*no dirty read*) & hitung `subtotal`/`kembalian` di `SELECT` |

### 6.2 Alur Transaksi Penjualan (`POST /penjualan`)

```mermaid
flowchart TD
    Start(["POST /penjualan"]) --> Begin["BEGIN"]
    Begin --> InsertHeader["INSERT INTO penjualan (total=0, pembayaran)"]
    InsertHeader --> Loop{"Proses setiap barang dipilih (urut id_produk ASC)"}
    Loop --> Lock["SELECT stok, harga_jual FROM produk WHERE id_produk=$1 FOR UPDATE"]
    Lock --> Check{"Produk ada & stok >= jumlah?"}

    Check -- Ya --> UpdateStok["UPDATE produk SET stok = stok - jumlah"]
    UpdateStok --> InsertDetail["INSERT INTO detail_penjualan"]
    InsertDetail --> Next{"Masih ada barang?"}

    Check -- Tidak --> RB1["ROLLBACK"]
    RB1 --> Fail(["Gagal: seluruh transaksi dibatalkan"])

    Next -- Ya --> Loop
    Next -- Tidak --> UpdateTotal["UPDATE penjualan SET total = $1 (CHECK pembayaran >= total)"]
    UpdateTotal --> CheckPay{"Berhasil tanpa error?"}

    CheckPay -- Tidak --> RB2["ROLLBACK"]
    RB2 --> Fail

    CheckPay -- Ya --> Commit["COMMIT"]
    Commit --> Ok(["Sukses: redirect ke struk penjualan"])
```

---

## 7. Daftar Routing Express.js & Controller

| Modul | Method & URL | Fungsi Controller | View EJS / Aksi |
| :--- | :--- | :--- | :--- |
| **Beranda** | `GET /` | *(di `server.js`)* | Redirect `/penjualan` |
| **Produk** | `GET /produk` | `daftarProduk` | `produk/index.ejs` |
| | `GET /produk/tambah` | `formTambah` | `produk/form.ejs` |
| | `POST /produk` | `tambahProduk` | Redirect `/produk` |
| | `GET /produk/:id/edit` | `formEdit` | `produk/form.ejs` |
| | `PUT /produk/:id` | `editProduk` | Redirect `/produk` |
| | `DELETE /produk/:id` | `hapusProduk` | Redirect `/produk` |
| **Pembelian** | `GET /pembelian` | `halamanPembelian` | `pembelian/index.ejs` |
| | `POST /pembelian` | `tambahPembelian` | Redirect `/pembelian/:id` atau `/pembelian` |
| | `GET /pembelian/:id` | `detailPembelian` | `pembelian/detail.ejs` |
| | `DELETE /pembelian/:id` | `hapusPembelian` | Redirect `/pembelian` |
| **Penjualan** | `GET /penjualan` | `halamanKasir` | `penjualan/kasir.ejs` |
| | `GET /penjualan/riwayat` | `riwayatPenjualan` | `penjualan/riwayat.ejs` |
| | `POST /penjualan` | `tambahPenjualan` | Redirect `/penjualan/:id` atau `/penjualan` |
| | `GET /penjualan/:id` | `detailPenjualan` | `penjualan/detail.ejs` |
| | `DELETE /penjualan/:id` | `hapusPenjualan` | Redirect `/penjualan/riwayat` |

---

## 8. Skenario Demo Presentasi

1. **Penjelasan Normalisasi 3NF**: Tunjukkan 5 tabel murni di `database/schema.sql` dan ERD Notasi Chen di `database/erd-chen.png`, lalu jelaskan kenapa `subtotal` dan `kembalian` dihitung di `SELECT`.
2. **Demo CRUD Produk**: Tambah, ubah, dan hapus produk, serta tunjukkan error `FOREIGN KEY (ON DELETE RESTRICT)` saat menghapus produk yang sudah masuk transaksi.
3. **Demo Pembelian (Restock)**: Tambah pembelian barang -> stok otomatis naik; coba hapus pembelian setelah sebagian stok terjual -> `CHECK (stok >= 0)` memicu `ROLLBACK`.
4. **Demo Penjualan Gagal (`BEGIN` -> `ROLLBACK`)**: Input 2 barang di mana barang ke-2 stoknya kurang (atau uang bayar kurang) -> seluruh transaksi batal (`ROLLBACK`), stok barang pertama tidak berubah.
5. **Demo Penjualan Sukses (`BEGIN` -> `COMMIT`)**: Input pembelian valid -> stok berkurang dan halaman struk siap cetak tampil.
6. **Demo Isolation (`SELECT ... FOR UPDATE`)**: Jalankan `npm run test:acid` yang mengirim 5 request paralel berebut produk stok `1` -> tepat 1 `COMMIT`, 4 `ROLLBACK`, stok akhir `0`.
