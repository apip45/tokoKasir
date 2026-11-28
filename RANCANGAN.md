# Rancangan Proyek Akhir Basis Data: Aplikasi Kasir Warung / Toko

Dokumen ini berisi rancangan sederhana untuk proyek akhir mata kuliah **Basis Data**: membangun aplikasi **Kasir Toko** menggunakan **Node.js**, **Express.js**, **EJS**, dan **PostgreSQL** dengan skema database **5 tabel inti yang memenuhi aturan 3NF**, implementasi **CRUD**, serta **Manajemen Transaksi & Prinsip ACID** (`BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT` / *restore*, dan `RELEASE SAVEPOINT`).

---

## 1. Ruang Lingkup Pengguna & Antarmuka

- **Pengguna Tunggal (Kasir / Penjual)**: Aplikasi digunakan langsung oleh kasir atau pemilik warung/toko untuk mengelola barang, mencatat pembelian stok, dan memproses transaksi penjualan.
- **Tanpa Tampilan Pembeli**: Tidak ada halaman katalog publik, keranjang belanja online, maupun akun khusus untuk pembeli.
- **Tanpa Login / Multi-Role**: Seluruh fitur langsung dapat diakses melalui satu antarmuka kasir agar tetap sederhana dan fokus pada pengelolaan basis data.
- **Menu Utama (Navigasi Kasir)**:
  1. **Kasir (Penjualan)** — mencatat transaksi pembelian pelanggan, memilih mode transaksi (Strict / Savepoint), dan melihat struk.
  2. **Riwayat Penjualan** — melihat daftar & detail transaksi penjualan serta membatalkan/menghapus transaksi.
  3. **Pembelian (Restock)** — mencatat pembelian barang dari pemasok untuk menambah stok serta melihat riwayatnya.
  4. **Data Produk** — mengelola master barang (CRUD nama, harga beli, harga jual, dan stok).

---

## 2. Tech Stack & Dependensi

| Komponen | Pilihan | Fungsi |
| :--- | :--- | :--- |
| **Backend** | Node.js + Express.js | Routing dan penanganan request HTTP. |
| **View Engine** | EJS (`ejs`) | Merender halaman HTML dinamis dari server. |
| **Database** | PostgreSQL | RDBMS utama dengan dukungan penuh ACID, constraint, dan `VIEW`. |
| **Driver DB** | `pg` (`node-postgres`) | Menjalankan query SQL langsung serta kendali eksplisit `BEGIN`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT`, `COMMIT`, dan `ROLLBACK`. |
| **Pendukung** | `dotenv`, `method-override` | Konfigurasi `.env` dan dukungan method `PUT` / `DELETE` pada form EJS. |
| **UI** | Bootstrap 5 (CDN) | Styling antarmuka sederhana tanpa perlu proses build CSS. |

---

## 3. Struktur Folder (MVC Sederhana)

```text
kasirToko/
├── database/
│   ├── schema.sql                   # DDL 5 tabel 3NF, constraint, dan VIEW
│   └── seed.sql                     # Data awal produk contoh
├── src/
│   ├── config/
│   │   └── db.js                    # Konfigurasi koneksi pg.Pool
│   ├── controllers/
│   │   ├── produkController.js      # CRUD Produk
│   │   ├── pembelianController.js   # Pembelian stok (ACID + SAVEPOINT), Riwayat, Hapus/Batal
│   │   └── penjualanController.js   # Kasir POS (ACID + SAVEPOINT), Riwayat, Struk, Hapus/Batal
│   ├── routes/
│   │   ├── produkRoutes.js
│   │   ├── pembelianRoutes.js
│   │   └── penjualanRoutes.js
│   ├── views/
│   │   ├── partials/                # header.ejs, navbar.ejs, footer.ejs
│   │   ├── produk/                  # index.ejs, form.ejs
│   │   ├── pembelian/               # create.ejs, index.ejs, detail.ejs
│   │   └── penjualan/               # kasir.ejs, index.ejs, detail.ejs
│   └── public/
│       └── js/
│           └── transaksi.js         # Keranjang dinamis & hitung estimasi total/kembalian
├── .env.example
├── package.json
├── server.js                        # Entry point Express
└── RANCANGAN.md
```

---

## 4. Gambaran Alur Jual Beli & Struktur Database (5 Tabel Inti)

Agar proses pembelian barang dari pemasok dapat diketahui item barangnya dan otomatis menambah stok di tabel `produk`, struktur database menggunakan **5 tabel inti**:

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

### 5.1 Entity Relationship Diagram (ERD)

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
| *(Composite Unique)* | - | `UNIQUE (id_pembelian, id_produk)` | Mencegah produk duplikat pada 1 transaksi pembelian |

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
| *(Composite Unique)* | - | `UNIQUE (id_penjualan, id_produk)` | Mencegah produk duplikat pada 1 struk penjualan |

---

### 5.3 Pembuktian Kepatuhan Normalisasi (1NF -> 2NF -> 3NF)

Agar desain tidak hanya sederhana tetapi juga **kuat secara teori Basis Data**, beberapa penyesuaian khusus dilakukan untuk memastikan seluruh tabel memenuhi **3NF**:

1. **1NF (First Normal Form)**
   - Setiap kolom hanya menyimpan nilai atomik (tunggal) dan tidak ada *repeating groups* (daftar barang per transaksi dipisahkan ke tabel `detail_pembelian` dan `detail_penjualan`).
   - Setiap tabel memiliki Primary Key yang jelas.
2. **2NF (Second Normal Form)**
   - Sudah memenuhi 1NF.
   - Setiap tabel menggunakan *single-column Primary Key* (`id_produk`, `id_pembelian`, `id_detail_pembelian`, `id_penjualan`, `id_detail`), sehingga tidak mungkin ada *partial dependency*.
   - Bahkan jika ditinjau dari *candidate key* komposit `(id_penjualan, id_produk)` pada `detail_penjualan` dan `(id_pembelian, id_produk)` pada `detail_pembelian`, kolom `jumlah` dan `harga` bergantung penuh pada kombinasi kedua FK tersebut.
3. **3NF (Third Normal Form — Bebas Ketergantungan Transitif)**
   - **Penghapusan kolom turunan `subtotal` dari tabel detail**: Pada rancangan awal terdapat kolom `subtotal = jumlah * harga`. Secara formal 3NF, `{jumlah, harga} -> subtotal` merupakan **ketergantungan transitif** (kolom non-key bergantung pada kolom non-key lain di tabel yang sama) yang rawan *update anomaly* bila `jumlah` berubah namun `subtotal` lupa diubah. Oleh karena itu, `subtotal` **tidak disimpan sebagai kolom fisik**, melainkan dihitung otomatis melalui PostgreSQL `VIEW` (`v_detail_penjualan` dan `v_detail_pembelian`).
   - **Tidak menyimpan kolom turunan `kembalian` di `penjualan`**: `kembalian = pembayaran - total` juga merupakan atribut turunan intra-tabel (`{total, pembayaran} -> kembalian`), sehingga dihitung melalui `VIEW` `v_penjualan`.
   - **Kolom `harga` di `detail_penjualan` & `harga_beli` di `detail_pembelian` BUKAN pelanggaran 3NF**: Nilai tersebut adalah **harga historis saat transaksi berlangsung** (*snapshot*), bukan salinan bergantung fungsional pada `produk.harga_jual` / `produk.harga_beli` yang dapat berubah sewaktu-waktu. Menyimpannya wajib agar nilai transaksi lama tetap akurat saat harga barang naik/turun.
   - **Status kolom `total` di `penjualan` dan `pembelian`**: Di dalam tabel masing-masing tidak terjadi ketergantungan transitif (`id_penjualan -> {tanggal, total, pembayaran}` dan `id_pembelian -> {tanggal, total}`). Secara antar-tabel, `total` merupakan ringkasan agregasi (*controlled summary*) yang dipertahankan agar constraint `CHECK (pembayaran >= total)` dapat ditegakkan langsung oleh PostgreSQL, sementara konsistensinya dijaga penuh oleh transaksi ACID.

---

### 5.4 SQL PostgreSQL (`database/schema.sql`)

```sql
-- 1. Tabel Produk
CREATE TABLE produk (
    id_produk BIGSERIAL PRIMARY KEY,
    nama_produk VARCHAR(100) NOT NULL,
    harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
    harga_jual NUMERIC(12,2) NOT NULL CHECK (harga_jual >= 0),
    stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0)
);

-- 2. Tabel Pembelian (Header)
CREATE TABLE pembelian (
    id_pembelian BIGSERIAL PRIMARY KEY,
    tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0)
);

-- 3. Tabel Detail Pembelian (3NF: tanpa kolom fisik subtotal)
CREATE TABLE detail_pembelian (
    id_detail_pembelian BIGSERIAL PRIMARY KEY,
    id_pembelian BIGINT NOT NULL REFERENCES pembelian(id_pembelian) ON DELETE CASCADE,
    id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
    jumlah INTEGER NOT NULL CHECK (jumlah > 0),
    harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
    CONSTRAINT uq_pembelian_produk UNIQUE (id_pembelian, id_produk)
);

-- 4. Tabel Penjualan (Header)
CREATE TABLE penjualan (
    id_penjualan BIGSERIAL PRIMARY KEY,
    tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    pembayaran NUMERIC(12,2) NOT NULL CHECK (pembayaran >= 0),
    CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)
);

-- 5. Tabel Detail Penjualan (3NF: tanpa kolom fisik subtotal)
CREATE TABLE detail_penjualan (
    id_detail BIGSERIAL PRIMARY KEY,
    id_penjualan BIGINT NOT NULL REFERENCES penjualan(id_penjualan) ON DELETE CASCADE,
    id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
    jumlah INTEGER NOT NULL CHECK (jumlah > 0),
    harga NUMERIC(12,2) NOT NULL CHECK (harga >= 0),
    CONSTRAINT uq_penjualan_produk UNIQUE (id_penjualan, id_produk)
);

-- =========================================================
-- VIEW untuk menghitung atribut turunan (subtotal & kembalian)
-- agar tabel inti tetap murni 3NF
-- =========================================================

CREATE VIEW v_detail_penjualan AS
SELECT
    dp.id_detail,
    dp.id_penjualan,
    dp.id_produk,
    p.nama_produk,
    dp.jumlah,
    dp.harga,
    (dp.jumlah * dp.harga) AS subtotal
FROM detail_penjualan dp
JOIN produk p ON p.id_produk = dp.id_produk;

CREATE VIEW v_penjualan AS
SELECT
    id_penjualan,
    tanggal,
    total,
    pembayaran,
    (pembayaran - total) AS kembalian
FROM penjualan;

CREATE VIEW v_detail_pembelian AS
SELECT
    db.id_detail_pembelian,
    db.id_pembelian,
    db.id_produk,
    p.nama_produk,
    db.jumlah,
    db.harga_beli,
    (db.jumlah * db.harga_beli) AS subtotal
FROM detail_pembelian db
JOIN produk p ON p.id_produk = db.id_produk;
```

---

## 6. Penerapan Manajemen Transaksi & Prinsip ACID

Semua operasi transaksi dijalankan pada **satu koneksi `client = await pool.connect()`** yang sama dan selalu dilepas dengan `client.release()` pada blok `finally`.

### 6.1 Detail Lokasi & Cara Implementasi Tiap Prinsip ACID

| Prinsip ACID | Bagian / Lokasi yang Mengimplementasikan | Mekanisme Teknis & Contoh Kasus |
| :--- | :--- | :--- |
| **A — Atomicity** *(Semua berhasil atau semua batal)* | - `POST /penjualan` (`penjualanController.js`)<br>- `POST /pembelian` (`pembelianController.js`)<br>- `DELETE /penjualan/:id` (`penjualanController.js`)<br>- `DELETE /pembelian/:id` (`pembelianController.js`) | - Setiap operasi multi-tabel dibungkus `BEGIN ... COMMIT` dan `ROLLBACK` pada blok `catch`.<br>- Pada **penjualan**: insert `penjualan`, insert `detail_penjualan`, dan pengurangan `produk.stok` menyatu. Jika uang kurang atau item gagal (mode *Strict*), `ROLLBACK` membatalkan seluruhnya.<br>- Pada mode **Savepoint**: kegagalan 1 item dibatalkan secara atomik per-subtransaksi lewat `SAVEPOINT` + `ROLLBACK TO SAVEPOINT` (*restore*), sementara item yang sukses tetap di-`COMMIT`.<br>- Pada **hapus pembelian**: jika pengurangan stok balik gagal karena stok bakal minus, penghapusan header/detail ikut dibatalkan (`ROLLBACK`). |
| **C — Consistency** *(Data selalu valid sesuai aturan)* | - `database/schema.sql` (seluruh 5 tabel & 3 `VIEW`)<br>- Seluruh endpoint tulis (`POST`/`PUT`/`DELETE` di `produk`, `pembelian`, `penjualan`) | - **Domain & Check Constraint**: `stok >= 0`, `harga_beli >= 0`, `harga_jual >= 0`, `jumlah > 0`, `total >= 0`, `pembayaran >= total` mencegah nilai negatif atau pembayaran kurang.<br>- **Referential Integrity (`FOREIGN KEY`)**: `ON DELETE RESTRICT` menolak `DELETE /produk/:id` jika produk pernah masuk transaksi; `ON DELETE CASCADE` memastikan tidak ada baris detail yatim (*orphan rows*) saat header dihapus.<br>- **Uniqueness**: `UNIQUE (id_penjualan, id_produk)` dan `UNIQUE (id_pembelian, id_produk)` mencegah produk ganda dalam satu nota.<br>- **Konsistensi Nilai Turunan**: `VIEW` (`v_detail_penjualan`, `v_penjualan`, `v_detail_pembelian`) menjamin `subtotal` dan `kembalian` selalu sinkron (3NF). |
| **I — Isolation** *(Transaksi paralel tidak saling mengganggu)* | - `POST /penjualan` (`penjualanController.js`)<br>- `POST /pembelian` (`pembelianController.js`)<br>- `DELETE /penjualan/:id` (`penjualanController.js`)<br>- `DELETE /pembelian/:id` (`pembelianController.js`) | - **Row-Level Locking (`FOR UPDATE`)**: Baris `produk` dikunci dengan `SELECT ... FROM produk WHERE id_produk = $1 FOR UPDATE` sebelum stok diubah, sehingga 2 transaksi kasir bersamaan pada produk berstok `1` tidak bisa sama-sama lolos (*mencegah overselling / lost update*).<br>- **Pencegahan Deadlock**: Daftar item diurutkan `id_produk ASC` sebelum dikunci dengan `FOR UPDATE`.<br>- **Cegah Double Delete**: Header `penjualan`/`pembelian` dikunci dengan `FOR UPDATE` sebelum dihapus agar klik ganda tidak mengembalikan/mengurangi stok dua kali.<br>- **Isolation Level PostgreSQL (`READ COMMITTED`)**: Transaksi lain tidak dapat membaca perubahan sementara yang belum di-`COMMIT` (*no dirty read*). |
| **D — Durability** *(Data permanen setelah COMMIT)* | - Seluruh operasi tulis yang sukses (`POST`/`PUT`/`DELETE` pada `produk`, `pembelian`, `penjualan`)<br>- Mesin penyimpanan PostgreSQL (WAL) | - Aplikasi hanya merender halaman struk/sukses **setelah** `await client.query('COMMIT')` selesai tanpa error.<br>- Perubahan yang sudah di-`COMMIT` dicatat ke **WAL (*Write-Ahead Log*)** PostgreSQL di disk sehingga tetap utuh walaupun server Node.js/Express dimatikan atau restart. |

### 6.2 Matriks Pemetaan Fitur terhadap Prinsip ACID

| Fitur / Endpoint | File Controller / DB | A | C | I | D | Mekanisme Utama |
| :--- | :--- | :-: | :-: | :-: | :-: | :--- |
| **Create / Update Produk** (`POST /produk`, `PUT /produk/:id`) | `produkController.js`, `schema.sql` | - | Ya | - | Ya | `CHECK` constraint harga/stok >= 0, simpan permanen di PostgreSQL |
| **Delete Produk** (`DELETE /produk/:id`) | `produkController.js`, `schema.sql` | - | Ya | - | Ya | `FOREIGN KEY (ON DELETE RESTRICT)` cegah hapus produk bertransaksi |
| **Create Pembelian / Restock** (`POST /pembelian`) | `pembelianController.js` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT`, `COMMIT`/`ROLLBACK` |
| **Delete / Batal Pembelian** (`DELETE /pembelian/:id`) | `pembelianController.js` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE`, `CHECK (stok >= 0)`, `ON DELETE CASCADE`, `COMMIT`/`ROLLBACK` |
| **Create Penjualan / Kasir** (`POST /penjualan`) | `penjualanController.js` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE` (urut ID), `SAVEPOINT`, `ROLLBACK TO SAVEPOINT`, `CHECK (pembayaran >= total)`, `COMMIT`/`ROLLBACK` |
| **Delete / Batal Penjualan** (`DELETE /penjualan/:id`) | `penjualanController.js` | Ya | Ya | Ya | Ya | `BEGIN`, `FOR UPDATE`, kembalikan stok + hapus header/detail, `COMMIT`/`ROLLBACK` |
| **Read Riwayat & Detail** (`GET /penjualan*`, `GET /pembelian*`) | `penjualanController.js`, `pembelianController.js` | - | Ya | Ya | - | Membaca data ter-`COMMIT` (*no dirty read*) & hitung `subtotal`/`kembalian` konsisten lewat `VIEW` |

> **Catatan**: Operasi tunggal pada `produk` (`INSERT`/`UPDATE`/`DELETE` satu baris) secara bawaan juga bersifat atomik di PostgreSQL (*implicit single-statement transaction*), sedangkan kolom **A** di atas ditandai **Ya** khusus pada operasi **multi-statement / multi-tabel** yang menerapkan manajemen transaksi eksplisit (`BEGIN ... COMMIT / ROLLBACK`).

### 6.3 Skenario Penggunaan `BEGIN`, `SAVEPOINT`, `ROLLBACK TO SAVEPOINT` (Restore), `RELEASE SAVEPOINT`, `COMMIT`, dan `ROLLBACK`

#### A. Transaksi Penjualan Kasir (`POST /penjualan`)
Halaman kasir menyediakan 2 mode agar mudah mendemonstrasikan `ROLLBACK` penuh vs `SAVEPOINT` + *restore*:
- **Mode Strict (`ROLLBACK` Penuh)**: Jika 1 item saja stoknya tidak mencukupi -> seluruh transaksi dibatalkan (`ROLLBACK`).
- **Mode Savepoint (`ROLLBACK TO SAVEPOINT` / Restore)**: Setiap item memakai `SAVEPOINT sp_item_n`. Jika ada item yang stoknya kurang -> sistem melakukan `ROLLBACK TO SAVEPOINT sp_item_n` (*restore* khusus item gagal), sedangkan item lain yang valid tetap lanjut sampai `COMMIT`.

```mermaid
flowchart TD
    Start(["POST /penjualan"]) --> Begin["BEGIN"]
    Begin --> InsertHeader["INSERT INTO penjualan (total=0, pembayaran)"]
    InsertHeader --> Loop{"Proses setiap item (urut id_produk ASC)"}
    Loop --> SP["SAVEPOINT sp_item_n"]
    SP --> Lock["SELECT stok, harga_jual FROM produk WHERE id_produk=$1 FOR UPDATE"]
    Lock --> Check{"Produk ada & stok >= jumlah?"}

    Check -- Ya --> UpdateStok["UPDATE produk SET stok = stok - jumlah"]
    UpdateStok --> InsertDetail["INSERT INTO detail_penjualan"]
    InsertDetail --> Rel["RELEASE SAVEPOINT sp_item_n"]
    Rel --> Next{"Masih ada item?"}

    Check -- Tidak --> Mode{"Mode Savepoint?"}
    Mode -- "Tidak (Strict)" --> RB1["ROLLBACK penuh"]
    RB1 --> Fail(["Gagal: seluruh transaksi dibatalkan"])

    Mode -- "Ya (Savepoint)" --> Restore["ROLLBACK TO SAVEPOINT sp_item_n (Restore)"]
    Restore --> Skip["Catat item dilewati & lanjut item berikutnya"]
    Skip --> Next

    Next -- Ya --> Loop
    Next -- Tidak --> ValidFinal{"Ada item valid & pembayaran >= total?"}

    ValidFinal -- Tidak --> RB2["ROLLBACK penuh"]
    RB2 --> Fail

    ValidFinal -- Ya --> UpdateTotal["UPDATE penjualan SET total = $1"]
    UpdateTotal --> Commit["COMMIT"]
    Commit --> Ok(["Sukses: tampilkan detail struk + log langkah SQL"])
```

#### B. Transaksi Pembelian Stok (`POST /pembelian`)
Menerapkan pola transaksi yang sama untuk barang masuk dari pemasok:
1. `BEGIN` -> insert header `pembelian` (`total = 0`).
2. Untuk setiap barang yang dibeli:
   - `SAVEPOINT sp_beli_n`
   - Kunci produk (`SELECT id_produk FROM produk WHERE id_produk = $1 FOR UPDATE`).
   - `INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli)`.
   - `UPDATE produk SET stok = stok + $1, harga_beli = $2 WHERE id_produk = $3`.
   - Jika valid: `RELEASE SAVEPOINT sp_beli_n`.
   - Jika ada baris input tidak valid (misal jumlah `<= 0`, harga negatif, atau produk tidak ditemukan): pada mode *Savepoint* lakukan **`ROLLBACK TO SAVEPOINT sp_beli_n`** (*restore*) lalu lanjut item berikutnya; pada mode *Strict* lakukan **`ROLLBACK`** penuh.
3. Update `pembelian.total` lalu **`COMMIT`** (atau **`ROLLBACK`** jika tidak ada item valid).

#### C. Hapus / Pembatalan Transaksi (`DELETE /penjualan/:id` dan `DELETE /pembelian/:id`)
- **Hapus Penjualan**: `BEGIN` -> kunci header `penjualan` (`FOR UPDATE`) -> ambil semua `detail_penjualan` -> kunci & kembalikan stok (`UPDATE produk SET stok = stok + jumlah`) -> `DELETE FROM penjualan` (otomatis menghapus `detail_penjualan` via `ON DELETE CASCADE`) -> `COMMIT`.
- **Hapus Pembelian**: `BEGIN` -> kunci header `pembelian` (`FOR UPDATE`) -> ambil semua `detail_pembelian` -> kunci & kurangi kembali stok (`UPDATE produk SET stok = stok - jumlah`). **Jika sebagian barang sudah terjual sehingga stok akan menjadi negatif**, constraint `CHECK (stok >= 0)` menolak query dan memicu **`ROLLBACK`** penuh agar stok tidak korup! Jika aman -> `DELETE FROM pembelian` -> `COMMIT`.

---

## 7. Daftar Fitur CRUD & Routing Express.js (Khusus Kasir / Penjual)

| Modul | Method & Endpoint | Operasi CRUD / Transaksi | Prinsip ACID | View EJS / Hasil |
| :--- | :--- | :--- | :---: | :--- |
| **Beranda** | `GET /` | Arahkan ke halaman Kasir | - | Redirect `/penjualan/kasir` |
| **Produk** | `GET /produk` | **Read** daftar produk & stok | I | `produk/index.ejs` |
| | `GET /produk/tambah` | Form tambah produk | - | `produk/form.ejs` |
| | `POST /produk` | **Create** produk baru | C, D | Redirect `/produk` |
| | `GET /produk/:id/edit` | Form edit produk | - | `produk/form.ejs` |
| | `PUT /produk/:id` | **Update** nama, harga beli/jual, stok | C, D | Redirect `/produk` |
| | `DELETE /produk/:id` | **Delete** produk (ditolak FK jika pernah masuk transaksi) | C, D | Redirect `/produk` |
| **Pembelian** | `GET /pembelian` | **Read** riwayat pembelian stok | C, I | `pembelian/index.ejs` |
| | `GET /pembelian/tambah` | Form input pembelian multi-barang | - | `pembelian/create.ejs` |
| | `POST /pembelian` | **Create** pembelian + tambah stok (`BEGIN`, `FOR UPDATE`, `SAVEPOINT`, `RESTORE`, `COMMIT`/`ROLLBACK`) | **A, C, I, D** | Detail pembelian + Log SQL |
| | `GET /pembelian/:id` | **Read** detail pembelian (via `v_detail_pembelian`) | C, I | `pembelian/detail.ejs` |
| | `DELETE /pembelian/:id` | **Delete** pembelian & kurangi stok balik (`BEGIN`, `FOR UPDATE`, `COMMIT`/`ROLLBACK`) | **A, C, I, D** | Redirect `/pembelian` |
| **Penjualan (Kasir)** | `GET /penjualan/kasir` | Halaman Kasir POS (keranjang, pilih mode Strict/Savepoint, bayar) | - | `penjualan/kasir.ejs` |
| | `POST /penjualan` | **Create** penjualan + kurangi stok (`BEGIN`, `FOR UPDATE`, `SAVEPOINT`, `RESTORE`, `COMMIT`/`ROLLBACK`) | **A, C, I, D** | Detail struk + Log SQL |
| | `GET /penjualan` | **Read** riwayat penjualan (via `v_penjualan`) | C, I | `penjualan/index.ejs` |
| | `GET /penjualan/:id` | **Read** detail struk (via `v_penjualan` & `v_detail_penjualan`) | C, I | `penjualan/detail.ejs` |
| | `DELETE /penjualan/:id` | **Delete** / batalkan penjualan & kembalikan stok (`BEGIN`, `FOR UPDATE`, `COMMIT`/`ROLLBACK`) | **A, C, I, D** | Redirect `/penjualan` |

---

## 8. Skenario Demo Presentasi

1. **Penjelasan Normalisasi 3NF**: Tunjukkan 5 tabel di `schema.sql` dan jelaskan penghapusan atribut turunan (`subtotal`, `kembalian`) ke dalam `VIEW` (`v_detail_penjualan`, `v_penjualan`, `v_detail_pembelian`).
2. **Demo CRUD Produk**: Tambah, ubah, dan hapus produk, serta tunjukkan proteksi `FOREIGN KEY (ON DELETE RESTRICT)` saat menghapus produk yang sudah pernah terjual.
3. **Demo Alur Pembelian -> Stok Bertambah**: Input transaksi pembelian 2 barang -> stok di tabel `produk` otomatis bertambah. Coba juga hapus pembelian setelah sebagian barang terjual -> `CHECK (stok >= 0)` memicu `ROLLBACK`.
4. **Demo Penjualan Mode Strict (`BEGIN` -> `ROLLBACK`)**: Checkout 2 barang di mana 1 barang stoknya kurang (atau uang bayar kurang dari total) -> seluruh transaksi batal, stok barang pertama tidak berubah.
5. **Demo Penjualan Mode Savepoint (`SAVEPOINT` -> `ROLLBACK TO SAVEPOINT` -> `COMMIT`)**: Checkout 2 barang (barang A stok cukup, barang B stok kurang) -> barang B di-*restore*, barang A tetap tersimpan hingga `COMMIT`, lengkap dengan tampilan **Log Langkah SQL** di halaman detail struk.
6. **Demo Isolation (`SELECT ... FOR UPDATE`)**: Jalankan skrip uji kecil yang mengirim 2 request pembelian kasir bersamaan untuk barang berstok `1` -> hanya 1 transaksi berhasil (`COMMIT`), 1 gagal (`ROLLBACK`), stok akhir tepat `0`.

---

## 9. Tahapan Implementasi

1. **Setup Proyek & Koneksi DB**: Buat `package.json`, install 5 paket (`express`, `ejs`, `pg`, `dotenv`, `method-override`), buat `.env.example` dan `src/config/db.js`.
2. **Database PostgreSQL**: Buat dan jalankan `database/schema.sql` (5 tabel + 3 `VIEW`) dan `database/seed.sql`.
3. **Modul CRUD Produk**: Implementasi routes, controller, dan views EJS untuk `produk`.
4. **Modul Transaksi Pembelian & Penjualan (ACID + Savepoint)**: Implementasi routes, controller, script keranjang `transaksi.js`, serta views EJS lengkap dengan panel **Log SQL Transaksi**.
5. **Pengujian CRUD & Simulasi ACID**: Uji manual melalui browser dan uji *concurrency* dengan skrip Node.js.
