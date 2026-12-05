# Dokumentasi Bedah Per Baris Schema Database (`database/schema.sql`)

Dokumen ini membedah **setiap baris (Baris 1–62)** pada file [database/schema.sql](./database/schema.sql) secara runtut dan mudah dipahami sebagai panduan belajar serta persiapan tanya-jawab presentasi mata kuliah **Basis Data**.

Di dalamnya mencakup:
- Peta lengkap relasi **Primary Key (PK) <-> Foreign Key (FK)** antar 5 tabel
- Alasan pemilihan setiap **tipe data** (`BIGSERIAL`, `BIGINT`, `NUMERIC(12,2)`, `INTEGER`, `TIMESTAMP`)
- Bedah baris demi baris seluruh perintah `DROP TABLE`, `CREATE TABLE`, `CONSTRAINT`, dan `CREATE INDEX`
- Contoh data yang **ditolak** oleh setiap constraint beserta kode error PostgreSQL-nya
- Keterkaitannya dengan **Normalisasi 3NF** dan **Prinsip ACID**

---

## 1. Peta Besar Relasi PK <-> FK (5 Tabel Inti)

```text
pembelian (1) ──< detail_pembelian >── (1) produk (1) ──< detail_penjualan >── (1) penjualan
```

| Tabel Induk (PK) | Direferensikan oleh Tabel Anak (FK) | Kardinalitas | Aturan `ON DELETE` | Arti Nyata di Sistem Kasir |
| :--- | :--- | :---: | :--- | :--- |
| `pembelian.id_pembelian` | `detail_pembelian.id_pembelian` | `1 : M` | `ON DELETE CASCADE` | 1 transaksi pembelian memiliki banyak baris detail; jika header pembelian dihapus, semua baris detailnya ikut terhapus otomatis. |
| `produk.id_produk` | `detail_pembelian.id_produk` | `1 : M` | `ON DELETE RESTRICT` | 1 produk bisa dibeli berkali-kali di berbagai transaksi pembelian; produk tidak boleh dihapus jika masih tercatat di riwayat pembelian. |
| `penjualan.id_penjualan` | `detail_penjualan.id_penjualan` | `1 : M` | `ON DELETE CASCADE` | 1 nota penjualan memiliki banyak baris detail; jika header penjualan dihapus, semua baris detailnya ikut terhapus otomatis. |
| `produk.id_produk` | `detail_penjualan.id_produk` | `1 : M` | `ON DELETE RESTRICT` | 1 produk bisa terjual berkali-kali di berbagai nota penjualan; produk tidak boleh dihapus jika masih tercatat di riwayat penjualan. |

> **Catatan tentang `detail_pembelian` dan `detail_penjualan`**: Keduanya adalah **tabel penghubung (*junction / bridge table*)** yang memecah relasi **Many-to-Many (`M : N`)** antara transaksi (`pembelian`/`penjualan`) dengan `produk` menjadi dua relasi `1 : M`.

---

## 2. Alasan Pemilihan Tipe Data di `schema.sql`

| Tipe Data | Dipakai Pada | Alasan Pemilihan |
| :--- | :--- | :--- |
| `BIGSERIAL` | Semua kolom **PK** (`id_produk`, `id_pembelian`, dll.) | Bilangan bulat 64-bit yang **otomatis bertambah (`1, 2, 3, ...`)** setiap kali `INSERT` baru (auto-increment PostgreSQL). |
| `BIGINT` | Semua kolom **FK** (`id_pembelian`, `id_penjualan`, `id_produk`) | Pasangan tipe data untuk `BIGSERIAL` (sama-sama integer 64-bit), tetapi **tidak** auto-increment karena nilainya menyalin dari PK tabel induk. |
| `VARCHAR(100)` | `produk.nama_produk` | Teks panjang variabel maksimal 100 karakter — hemat ruang dibanding `CHAR(100)` karena tidak menambah spasi kosong. |
| `NUMERIC(12,2)` | Semua kolom uang (`harga_beli`, `harga_jual`, `harga`, `total`, `pembayaran`) | Penyimpanan angka desimal **eksak** hingga 12 digit total dengan 2 digit di belakang koma (maks. `9.999.999.999,99`). Wajib untuk uang daripada `FLOAT`/`DOUBLE` agar tidak ada kesalahan pembulatan pecahan biner. |
| `INTEGER` | `stok`, `jumlah` | Bilangan bulat standar (32-bit, hingga ~2,1 miliar) — cocok karena jumlah barang di warung selalu bilangan bulat. |
| `TIMESTAMP` | `pembelian.tanggal`, `penjualan.tanggal` | Menyimpan tanggal sekaligus jam-menit-detik transaksi secara akurat. |

---

## 3. Bedah Baris Demi Baris `database/schema.sql`

---

### Bagian A — Komentar & Reset Tabel Lama (`Baris 1–11`)

```sql
 1: -- =========================================================
 2: -- Skema Database Kasir Warung / Toko (5 Tabel Inti - 3NF)
 3: -- PostgreSQL DDL + Constraint Integritas (ACID)
 4: -- =========================================================
 5:
 6: -- Hapus tabel lama agar skrip dapat dijalankan ulang dengan bersih
 7: DROP TABLE IF EXISTS detail_penjualan CASCADE;
 8: DROP TABLE IF EXISTS penjualan CASCADE;
 9: DROP TABLE IF EXISTS detail_pembelian CASCADE;
10: DROP TABLE IF EXISTS pembelian CASCADE;
11: DROP TABLE IF EXISTS produk CASCADE;
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `1–4, 6` | `-- ...` | Komentar SQL (diabaikan PostgreSQL saat eksekusi), berfungsi sebagai keterangan dokumen. |
| `7` | `DROP TABLE IF EXISTS detail_penjualan CASCADE;` | Menghapus tabel anak `detail_penjualan` terlebih dahulu. `IF EXISTS` mencegah error jika tabel belum pernah dibuat; `CASCADE` ikut menghapus objek dependen (seperti constraint/index terkait) agar reset bersih. |
| `8` | `DROP TABLE IF EXISTS penjualan CASCADE;` | Menghapus tabel `penjualan` setelah tabel anaknya (`detail_penjualan`) dihapus. |
| `9` | `DROP TABLE IF EXISTS detail_pembelian CASCADE;` | Menghapus tabel anak `detail_pembelian` terlebih dahulu. |
| `10` | `DROP TABLE IF EXISTS pembelian CASCADE;` | Menghapus tabel `pembelian` setelah tabel anaknya dihapus. |
| `11` | `DROP TABLE IF EXISTS produk CASCADE;` | Menghapus tabel master `produk` paling akhir karena menjadi induk dari kedua tabel detail. |

> **Kenapa urutannya dari tabel anak dulu baru tabel induk?**
> Karena tabel anak (`detail_penjualan`, `detail_pembelian`) memegang Foreign Key ke tabel induk (`penjualan`, `pembelian`, `produk`). Menghapus anak lebih dulu adalah praktik bersih agar tidak melanggar ketergantungan relasi.

---

### Bagian B — Tabel 1: `produk` (`Baris 13–20`)

```sql
13: -- 1. Tabel Produk (Master Barang)
14: CREATE TABLE produk (
15:     id_produk BIGSERIAL PRIMARY KEY,
16:     nama_produk VARCHAR(100) NOT NULL,
17:     harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
18:     harga_jual NUMERIC(12,2) NOT NULL CHECK (harga_jual >= 0),
19:     stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0)
20: );
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `14` | `CREATE TABLE produk (` | Membuat tabel master `produk` untuk menyimpan daftar barang warung. |
| `15` | `id_produk BIGSERIAL PRIMARY KEY,` | **Primary Key** bertipe `BIGSERIAL` (auto-increment). Otomatis unik (`UNIQUE`), tidak boleh kosong (`NOT NULL`), dan otomatis diindeks oleh PostgreSQL. |
| `16` | `nama_produk VARCHAR(100) NOT NULL,` | Menyimpan nama barang (maks. 100 karakter). `NOT NULL` melarang produk dibuat tanpa nama. |
| `17` | `harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),` | Harga modal terakhir. Wajib diisi (`NOT NULL`) dan tidak boleh bernilai negatif (`CHECK`). |
| `18` | `harga_jual NUMERIC(12,2) NOT NULL CHECK (harga_jual >= 0),` | Harga jual saat ini di kasir. Wajib diisi dan tidak boleh negatif. |
| `19` | `stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0)` | Jumlah stok tersedia. Jika tidak diisi saat `INSERT`, otomatis bernilai `0` (`DEFAULT 0`). `CHECK (stok >= 0)` adalah **benteng utama pencegah stok minus** saat penjualan atau penghapusan pembelian! |
| `20` | `);` | Menutup definisi tabel `produk`. |

#### Relasi PK / FK Tabel `produk`
- **PK**: `produk.id_produk`
- **Terkait ke mana saja?** Direferensikan oleh **2 tabel anak**:
  1. `detail_pembelian.id_produk` (`ON DELETE RESTRICT`)
  2. `detail_penjualan.id_produk` (`ON DELETE RESTRICT`)
- **FK**: *Tidak memiliki FK* (tabel induk utama).

#### Contoh Data Ditolak Constraint & Kaitan ACID / 3NF
- `INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES ('Gula', -500, 17500, 5);` -> **Ditolak** oleh `CHECK (harga_beli >= 0)` (kode error **`23514`**).
- `UPDATE produk SET stok = stok - 10 WHERE id_produk = 7;` *(saat stok = 2)* -> **Ditolak** oleh `CHECK (stok >= 0)` (kode error **`23514`**) -> memicu `ROLLBACK` di controller.
- `DELETE FROM produk WHERE id_produk = 1;` *(saat sudah ada di `detail_pembelian`/`detail_penjualan`)* -> **Ditolak** oleh `ON DELETE RESTRICT` (kode error **`23001`**).
- **ACID**: Menegakkan **Consistency (C)**.
- **3NF**: Semua atribut (`nama_produk`, `harga_beli`, `harga_jual`, `stok`) bergantung langsung pada `id_produk` tanpa ketergantungan transitif.

---

### Bagian C — Tabel 2: `pembelian` (`Baris 22–27`)

```sql
22: -- 2. Tabel Pembelian (Header Transaksi Restock dari Pemasok)
23: CREATE TABLE pembelian (
24:     id_pembelian BIGSERIAL PRIMARY KEY,
25:     tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
26:     total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0)
27: );
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `23` | `CREATE TABLE pembelian (` | Membuat tabel header untuk mencatat setiap kali warung membeli stok barang dari pemasok. |
| `24` | `id_pembelian BIGSERIAL PRIMARY KEY,` | **Primary Key** unik otomatis untuk nomor transaksi pembelian. |
| `25` | `tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,` | Waktu transaksi pembelian. `DEFAULT CURRENT_TIMESTAMP` otomatis mengisi tanggal & jam server PostgreSQL saat `INSERT` tanpa perlu dikirim dari aplikasi. |
| `26` | `total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0)` | Total nominal pembelian. `DEFAULT 0` memungkinkan controller membuat header sementara (`total = 0`) untuk mendapat `id_pembelian`, lalu memperbaruinya setelah seluruh item dihitung dalam transaksi `BEGIN ... COMMIT`. |
| `27` | `);` | Menutup definisi tabel `pembelian`. |

#### Relasi PK / FK Tabel `pembelian`
- **PK**: `pembelian.id_pembelian`
- **Terkait ke mana saja?** Direferensikan oleh **1 tabel anak**: `detail_pembelian.id_pembelian` (`ON DELETE CASCADE`).
- **FK**: *Tidak memiliki FK*.

#### Contoh Data Ditolak & Kaitan ACID / 3NF
- `UPDATE pembelian SET total = -10000 WHERE id_pembelian = 1;` -> **Ditolak** oleh `CHECK (total >= 0)` (`23514`).
- **ACID**: **Consistency (C)** melalui `CHECK >= 0`; nilai `total` selalu sinkron dengan `detail_pembelian` karena keduanya diikat dalam transaksi **Atomicity (A)** (`BEGIN ... COMMIT`).

---

### Bagian D — Tabel 3: `detail_pembelian` (`Baris 29–37`)

```sql
29: -- 3. Tabel Detail Pembelian (3NF: tanpa kolom fisik subtotal)
30: CREATE TABLE detail_pembelian (
31:     id_detail_pembelian BIGSERIAL PRIMARY KEY,
32:     id_pembelian BIGINT NOT NULL REFERENCES pembelian(id_pembelian) ON DELETE CASCADE,
33:     id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
34:     jumlah INTEGER NOT NULL CHECK (jumlah > 0),
35:     harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
36:     CONSTRAINT uq_pembelian_produk UNIQUE (id_pembelian, id_produk)
37: );
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `30` | `CREATE TABLE detail_pembelian (` | Membuat tabel rincian barang yang dibeli pada setiap transaksi pembelian. |
| `31` | `id_detail_pembelian BIGSERIAL PRIMARY KEY,` | **Primary Key** unik untuk tiap baris detail pembelian. |
| `32` | `id_pembelian BIGINT NOT NULL REFERENCES pembelian(id_pembelian) ON DELETE CASCADE,` | **Foreign Key** mengarah ke `pembelian.id_pembelian`. `ON DELETE CASCADE` artinya jika transaksi pembelian dihapus, semua baris detail miliknya ikut terhapus otomatis (tidak ada baris yatim / *orphan rows*). |
| `33` | `id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,` | **Foreign Key** mengarah ke `produk.id_produk`. `ON DELETE RESTRICT` mencegah produk di tabel `produk` dihapus apabila sudah pernah dibeli di sini. |
| `34` | `jumlah INTEGER NOT NULL CHECK (jumlah > 0),` | Jumlah unit barang dibeli. Wajib **lebih dari 0** (`> 0`, bukan `>= 0`) agar tidak ada transaksi membeli 0 barang. |
| `35` | `harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),` | **Harga beli historis (*snapshot*)** saat transaksi pembelian itu terjadi. Tidak boleh negatif. |
| `36` | `CONSTRAINT uq_pembelian_produk UNIQUE (id_pembelian, id_produk)` | **Composite Unique Constraint** bernama `uq_pembelian_produk`. Melarang pasangan `(id_pembelian, id_produk)` yang sama muncul dua kali — artinya dalam 1 transaksi pembelian, 1 produk hanya boleh masuk 1 baris (jumlahnya digabung, bukan 2 baris terpisah). |
| `37` | `);` | Menutup definisi tabel `detail_pembelian`. |

#### Relasi PK / FK Tabel `detail_pembelian`
- **PK**: `detail_pembelian.id_detail_pembelian` *(tidak direferensikan tabel lain)*.
- **FK 1**: `detail_pembelian.id_pembelian` -> **`pembelian.id_pembelian`** (`M : 1`, `ON DELETE CASCADE`).
- **FK 2**: `detail_pembelian.id_produk` -> **`produk.id_produk`** (`M : 1`, `ON DELETE RESTRICT`).

#### Contoh Data Ditolak & Kaitan ACID / 3NF
- Insert `jumlah = 0` -> **Ditolak** oleh `CHECK (jumlah > 0)` (**`23514`**).
- Insert `(id_pembelian = 2, id_produk = 1)` sebanyak 2 kali -> **Ditolak** oleh `uq_pembelian_produk` (**`23505`**) -> memicu `ROLLBACK`.
- Insert `id_produk = 999` (tidak ada di tabel `produk`) -> **Ditolak** oleh `FOREIGN KEY` (**`23503`**).
- **3NF**:
  - Tidak ada kolom `nama_produk` (cukup referensi lewat `id_produk`).
  - Tidak ada kolom `subtotal` (`jumlah × harga_beli` adalah ketergantungan transitif yang rawan *update anomaly*; dihitung saat dibutuhkan).
  - Menyimpan `harga_beli` **tidak melanggar 3NF** karena merupakan harga historis pada tanggal pembelian tersebut (bisa berbeda dari `produk.harga_beli` di masa depan).

---

### Bagian E — Tabel 4: `penjualan` (`Baris 39–46`)

```sql
39: -- 4. Tabel Penjualan (Header Transaksi Kasir)
40: CREATE TABLE penjualan (
41:     id_penjualan BIGSERIAL PRIMARY KEY,
42:     tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
43:     total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
44:     pembayaran NUMERIC(12,2) NOT NULL CHECK (pembayaran >= 0),
45:     CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)
46: );
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `40` | `CREATE TABLE penjualan (` | Membuat tabel header transaksi penjualan di kasir. |
| `41` | `id_penjualan BIGSERIAL PRIMARY KEY,` | **Primary Key** unik otomatis untuk nomor nota/struk. |
| `42` | `tanggal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,` | Waktu transaksi kasir otomatis diisi oleh PostgreSQL. |
| `43` | `total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total >= 0),` | Total belanja seluruh item pada nota. `DEFAULT 0` saat header dibuat di awal transaksi, lalu di-`UPDATE` ke total akhir sebelum `COMMIT`. |
| `44` | `pembayaran NUMERIC(12,2) NOT NULL CHECK (pembayaran >= 0),` | Jumlah uang yang dibayarkan pembeli. Wajib diisi dan tidak boleh negatif. |
| `45` | `CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)` | **Table-level Check Constraint** yang membandingkan 2 kolom sekaligus: uang `pembayaran` wajib `>= total`. Jika uang kurang saat `UPDATE penjualan SET total = ...`, PostgreSQL langsung menolak & controller melakukan `ROLLBACK`. |
| `46` | `);` | Menutup definisi tabel `penjualan`. |

#### Relasi PK / FK Tabel `penjualan`
- **PK**: `penjualan.id_penjualan`
- **Terkait ke mana saja?** Direferensikan oleh **1 tabel anak**: `detail_penjualan.id_penjualan` (`ON DELETE CASCADE`).
- **FK**: *Tidak memiliki FK*.

#### Contoh Data Ditolak & Kaitan ACID / 3NF
- `UPDATE penjualan SET total = 30000 WHERE id_penjualan = 2;` *(padahal `pembayaran = 20000`)* -> **Ditolak** oleh `chk_pembayaran_cukup` (**`23514`**) -> `tambahPenjualan` menangkap nama constraint `chk_pembayaran_cukup`, melakukan **`ROLLBACK`**, dan menampilkan *"Uang pembayaran kurang dari total belanja."*
- **3NF**: Tidak menyimpan kolom fisik `kembalian` (`pembayaran - total`) karena akan menciptakan ketergantungan transitif `{total, pembayaran} -> kembalian`.

---

### Bagian F — Tabel 5: `detail_penjualan` (`Baris 48–56`)

```sql
48: -- 5. Tabel Detail Penjualan (3NF: tanpa kolom fisik subtotal)
49: CREATE TABLE detail_penjualan (
50:     id_detail BIGSERIAL PRIMARY KEY,
51:     id_penjualan BIGINT NOT NULL REFERENCES penjualan(id_penjualan) ON DELETE CASCADE,
52:     id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,
53:     jumlah INTEGER NOT NULL CHECK (jumlah > 0),
54:     harga NUMERIC(12,2) NOT NULL CHECK (harga >= 0),
55:     CONSTRAINT uq_penjualan_produk UNIQUE (id_penjualan, id_produk)
56: );
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `49` | `CREATE TABLE detail_penjualan (` | Membuat tabel rincian barang yang terjual pada tiap nota penjualan. |
| `50` | `id_detail BIGSERIAL PRIMARY KEY,` | **Primary Key** unik untuk tiap baris detail penjualan. |
| `51` | `id_penjualan BIGINT NOT NULL REFERENCES penjualan(id_penjualan) ON DELETE CASCADE,` | **Foreign Key** ke `penjualan.id_penjualan`. Jika nota penjualan dihapus/dibatalkan, semua baris detailnya ikut terhapus otomatis (`CASCADE`). |
| `52` | `id_produk BIGINT NOT NULL REFERENCES produk(id_produk) ON DELETE RESTRICT,` | **Foreign Key** ke `produk.id_produk`. Melindungi produk yang pernah terjual agar tidak bisa dihapus dari tabel `produk` (`RESTRICT`). |
| `53` | `jumlah INTEGER NOT NULL CHECK (jumlah > 0),` | Banyaknya unit barang yang dibeli pelanggan. Harus `> 0`. |
| `54` | `harga NUMERIC(12,2) NOT NULL CHECK (harga >= 0),` | **Harga jual historis (*snapshot*)** saat barang dijual. Jika besok `produk.harga_jual` naik, harga di nota lama tetap utuh. |
| `55` | `CONSTRAINT uq_penjualan_produk UNIQUE (id_penjualan, id_produk)` | **Composite Unique Constraint** bernama `uq_penjualan_produk`. Mencegah produk yang sama dicatat di 2 baris terpisah pada 1 nota yang sama. |
| `56` | `);` | Menutup definisi tabel `detail_penjualan`. |

#### Relasi PK / FK Tabel `detail_penjualan`
- **PK**: `detail_penjualan.id_detail` *(tidak direferensikan tabel lain)*.
- **FK 1**: `detail_penjualan.id_penjualan` -> **`penjualan.id_penjualan`** (`M : 1`, `ON DELETE CASCADE`).
- **FK 2**: `detail_penjualan.id_produk` -> **`produk.id_produk`** (`M : 1`, `ON DELETE RESTRICT`).

#### Contoh Data Ditolak & Kaitan ACID / 3NF
- Insert produk sama 2x di nota yang sama -> **Ditolak** oleh `uq_penjualan_produk` (**`23505`**) -> `ROLLBACK`.
- Insert `jumlah = -2` atau `0` -> **Ditolak** oleh `CHECK (jumlah > 0)` (**`23514`**) -> `ROLLBACK`.
- **3NF**: Tanpa kolom `subtotal` (`jumlah × harga`) dan tanpa `nama_produk`.

---

### Bagian G — Pembuatan Index (`Baris 58–62`)

```sql
58: -- Index untuk mempercepat JOIN dan pencarian transaksi
59: CREATE INDEX idx_detail_pembelian_pembelian ON detail_pembelian(id_pembelian);
60: CREATE INDEX idx_detail_pembelian_produk ON detail_pembelian(id_produk);
61: CREATE INDEX idx_detail_penjualan_penjualan ON detail_penjualan(id_penjualan);
62: CREATE INDEX idx_detail_penjualan_produk ON detail_penjualan(id_produk);
```

#### Bedah Per Baris
| Baris | Potongan SQL | Fungsi & Penjelasan |
| :-: | :--- | :--- |
| `59` | `CREATE INDEX idx_detail_pembelian_pembelian ON detail_pembelian(id_pembelian);` | Membuat B-Tree index pada FK `detail_pembelian.id_pembelian` untuk mempercepat pencarian `WHERE id_pembelian = $1` (saat buka detail / hapus pembelian). |
| `60` | `CREATE INDEX idx_detail_pembelian_produk ON detail_pembelian(id_produk);` | Membuat B-Tree index pada FK `detail_pembelian.id_produk` untuk mempercepat pengecekan `ON DELETE RESTRICT` saat menghapus produk di tabel `produk`. |
| `61` | `CREATE INDEX idx_detail_penjualan_penjualan ON detail_penjualan(id_penjualan);` | Membuat B-Tree index pada FK `detail_penjualan.id_penjualan` untuk mempercepat pencarian `WHERE id_penjualan = $1` (saat buka struk / hapus penjualan). |
| `62` | `CREATE INDEX idx_detail_penjualan_produk ON detail_penjualan(id_produk);` | Membuat B-Tree index pada FK `detail_penjualan.id_produk` untuk mempercepat pengecekan `ON DELETE RESTRICT` saat menghapus produk di tabel `produk`. |

> **Kenapa di PostgreSQL kita membuat `CREATE INDEX` manual pada kolom FK?**
> PostgreSQL **otomatis** membuat index untuk `PRIMARY KEY` dan `UNIQUE`, tetapi **tidak otomatis** membuat index untuk `FOREIGN KEY`. Tanpa index pada FK, saat tabel membesar PostgreSQL harus melakukan *Sequential Scan* (membaca seluruh baris tabel dari atas ke bawah) setiap kali mencari detail nota atau mengecek apakah produk boleh dihapus.

---

## 4. Contekan Tanya-Jawab Schema (FAQ Dosen)

1. **Kenapa kolom PK memakai `BIGSERIAL`, sedangkan kolom FK-nya memakai `BIGINT`?**
   > Karena `BIGSERIAL` adalah `BIGINT` yang memiliki *auto-increment sequence*. Kolom PK butuh angka otomatis baru, sedangkan kolom FK tidak boleh auto-increment — ia hanya menyimpan salinan angka `BIGINT` yang sudah ada di PK tabel induk.

2. **Kenapa semua kolom uang memakai `NUMERIC(12,2)`, bukan `FLOAT` atau `DOUBLE`?**
   > Karena `FLOAT`/`DOUBLE` memakai representasi biner (*floating-point*) yang bisa menimbulkan selisih pembulatan pada perhitungan uang, sedangkan `NUMERIC(12,2)` menyimpan angka desimal secara eksak hingga 2 angka di belakang koma.

3. **Apa bedanya `ON DELETE CASCADE` dan `ON DELETE RESTRICT` pada tabel detail?**
   > - **`ON DELETE CASCADE`** dipasang pada FK ke header (`pembelian`/`penjualan`): jika nota dihapus, baris rinciannya otomatis ikut terhapus agar tidak jadi data yatim.
   > - **`ON DELETE RESTRICT`** dipasang pada FK ke `produk`: melarang barang di master `produk` dihapus jika sudah pernah muncul di nota transaksi, supaya histori penjualan/pembelian tidak rusak.

4. **Sudah ada `id_detail` sebagai Primary Key di `detail_penjualan`, kenapa masih perlu `UNIQUE (id_penjualan, id_produk)`?**
   > `id_detail` hanya menjamin nomor barisnya unik (`1, 2, 3`), tetapi tidak mencegah produk yang sama dimasukkan 2 baris terpisah di nota yang sama. `UNIQUE (id_penjualan, id_produk)` memastikan 1 produk maksimal muncul 1 baris per nota.

5. **Bagaimana bukti skema ini sudah memenuhi 1NF, 2NF, dan 3NF?**
   > - **1NF**: Semua kolom bernilai tunggal (atomik), tidak ada kolom berulang (daftar barang dipisah ke tabel detail), dan setiap tabel punya PK.
   > - **2NF**: Semua tabel memakai PK tunggal sehingga tidak ada ketergantungan parsial (dan pada kombinasi `(id_penjualan, id_produk)`, `jumlah` & `harga` bergantung penuh pada keduanya).
   > - **3NF**: Bebas ketergantungan transitif — atribut turunan `subtotal` (`jumlah × harga`) dan `kembalian` (`pembayaran - total`) tidak disimpan sebagai kolom fisik, dan `nama_produk` tidak diduplikasi ke tabel detail.

6. **Bagaimana `schema.sql` mendukung prinsip ACID?**
   > `schema.sql` secara langsung menegakkan **Consistency (C)** melalui `CHECK` (`stok >= 0`, `jumlah > 0`, `harga >= 0`, `pembayaran >= total`), `UNIQUE`, `NOT NULL`, dan `FOREIGN KEY` (`RESTRICT` & `CASCADE`). Saat dilanggar di tengah transaksi, PostgreSQL otomatis melempar error sehingga controller menjalankan `ROLLBACK` (**Atomicity**).
