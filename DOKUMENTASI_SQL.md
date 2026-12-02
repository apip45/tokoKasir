# Dokumentasi Alur SQL & Logic Controller — Aplikasi Kasir Toko

Dokumen ini dibuat sebagai **panduan belajar dan persiapan presentasi / tanya-jawab dosen** untuk mata kuliah Basis Data. Di dalamnya dibahas secara runtut setiap fungsi pada ketiga controller aplikasi (`produkController.js`, `pembelianController.js`, dan `penjualanController.js`):
- Blok query SQL yang dijalankan
- Penjelasan cara kerja query tersebut
- Alur logic & pengkondisian (`if`, `for`, `try / catch / finally`) beserta kode error PostgreSQL
- Keterkaitannya dengan **Prinsip ACID (Atomicity, Consistency, Isolation, Durability)** dan **Normalisasi 3NF**

---

## Ringkasan Konsep Dasar Sebelum Membaca Controller

### 1. Kenapa Ada `pool.query(...)` dan `pool.connect()`?
- **`pool.query(...)`** dipakai untuk query tunggal (seperti `SELECT`, `INSERT` 1 produk, `UPDATE` 1 produk, `DELETE` 1 produk). Koneksi diambil dan dilepas otomatis oleh `pg`.
- **`const client = await pool.connect()`** **wajib** dipakai saat menjalankan transaksi (`BEGIN ... COMMIT / ROLLBACK`) yang terdiri dari banyak query. Tujuannya agar seluruh query dari `BEGIN` sampai `COMMIT`/`ROLLBACK` berjalan di **satu koneksi yang sama**. Di blok `finally`, `client.release()` selalu dipanggil supaya koneksi dikembalikan ke pool (tidak bocor / *connection leak*).

### 2. Kenapa Memakai `$1`, `$2`, `$3` di Query?
- Tanda `$1`, `$2`, dst. adalah **Parameterized Query** di PostgreSQL (`node-postgres`).
- Nilai dari input user tidak digabung langsung ke string SQL, melainkan dikirim terpisah sebagai array parameter — ini mencegah **SQL Injection**.

### 3. Kode Error PostgreSQL yang Ditangani di Controller

| Kode Error PG | Nama Error | Kapan Terjadi di Aplikasi Ini? |
| :--- | :--- | :--- |
| `23514` | `check_violation` | Melanggar `CHECK` constraint: harga/stok negatif, jumlah `<= 0`, stok menjadi minus saat hapus pembelian, atau `pembayaran < total` (`chk_pembayaran_cukup`). |
| `23505` | `unique_violation` | Melanggar `UNIQUE` constraint: memasukkan produk yang sama dua kali dalam satu nota pembelian (`uq_pembelian_produk`) atau penjualan (`uq_penjualan_produk`). |
| `23001` / `23503` | `restrict_violation` / `foreign_key_violation` | Melanggar `FOREIGN KEY ON DELETE RESTRICT`: mencoba menghapus produk yang sudah pernah tercatat di `detail_pembelian` atau `detail_penjualan`. |

---

## Daftar Semua Fungsi Controller

| Controller | Fungsi | Endpoint | Menggunakan Transaksi `BEGIN`? |
| :--- | :--- | :--- | :---: |
| **produkController.js** | `index` | `GET /produk` | Tidak |
| | `createForm` | `GET /produk/tambah` | Tidak (render form) |
| | `create` | `POST /produk` | Tidak (single query) |
| | `editForm` | `GET /produk/:id/edit` | Tidak |
| | `update` | `PUT /produk/:id` | Tidak (single query) |
| | `remove` | `DELETE /produk/:id` | Tidak (single query) |
| **pembelianController.js** | `index` | `GET /pembelian` | Tidak |
| | `createForm` | `GET /pembelian/tambah` | Tidak |
| | `create` | `POST /pembelian` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| | `detail` | `GET /pembelian/:id` | Tidak |
| | `remove` | `DELETE /pembelian/:id` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| **penjualanController.js** | `kasir` | `GET /penjualan/kasir` | Tidak |
| | `create` | `POST /penjualan` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| | `index` | `GET /penjualan` | Tidak |
| | `detail` | `GET /penjualan/:id` | Tidak |
| | `remove` | `DELETE /penjualan/:id` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |

---

# BAGIAN 1: `src/controllers/produkController.js`

File ini menangani CRUD master data pada tabel `produk`. Semua operasinya hanya menyentuh 1 tabel (`produk`) dan dijalankan sebagai query tunggal via `pool.query(...)`.

---

## 1.1 `index(req, res, next)` — `GET /produk`
**Lokasi kode**: `src/controllers/produkController.js` (baris 4–26)
**Tujuan**: Menampilkan seluruh data produk atau mencari produk berdasarkan kata kunci nama.

### Blok Kode SQL
Jika user mengisi kolom pencarian (`q`):
```sql
SELECT * FROM produk
WHERE nama_produk ILIKE $1
ORDER BY id_produk ASC;
```
Jika user tidak mengisi pencarian (`q` kosong):
```sql
SELECT * FROM produk
ORDER BY id_produk ASC;
```

### Penjelasan Query SQL
- `ILIKE $1` adalah operator pencarian PostgreSQL yang **tidak membedakan huruf besar/kecil** (*case-insensitive*). Nilai `$1` diisi `'%' + cari + '%'` agar cocok dengan potongan kata di awal, tengah, maupun akhir nama produk.
- `ORDER BY id_produk ASC` mengurutkan tabel dari produk paling lama hingga terbaru agar posisi baris tidak berpindah-pindah setelah diedit.

### Alur Logic & Pengkondisian
1. Ambil parameter pencarian `req.query.q`, lalu bersihkan spasi di awal/akhir dengan `.trim()`.
2. **`if (cari !== '')`**: Jalankan query `SELECT` dengan `WHERE nama_produk ILIKE $1`.
3. **`else`**: Jalankan query `SELECT` tanpa filter untuk mengambil semua produk.
4. Render halaman `produk/index.ejs` dengan membawa `produkList: hasil.rows` dan nilai `q`.
5. **`catch (err)`**: Teruskan error tak terduga ke global error handler Express lewat `next(err)`.

### Keterkaitan ACID & 3NF
- **Isolation (I)**: Pada level isolasi `READ COMMITTED`, query `SELECT` hanya membaca data produk yang sudah `COMMIT` (*no dirty read*).
- **3NF**: Tabel `produk` hanya menyimpan atribut yang bergantung penuh pada `id_produk` (`nama_produk`, `harga_beli`, `harga_jual`, `stok`).

---

## 1.2 `createForm(req, res)` — `GET /produk/tambah`
**Lokasi kode**: `src/controllers/produkController.js` (baris 29–40)
**Tujuan**: Menampilkan halaman form kosong untuk menambah produk baru.

### Blok Kode SQL
*Tidak ada query SQL yang dijalankan pada fungsi ini.*

### Alur Logic & Pengkondisian
- Langsung memanggil `res.render('produk/form', ...)` dengan `mode: 'create'` dan objek `produk` kosong (`stok: 0`).
- Halaman `produk/form.ejs` dipakai bersama untuk tambah dan edit; nilai `mode` dipakai template untuk menentukan `action` form (`POST /produk` vs `PUT /produk/:id`).

---

## 1.3 `create(req, res, next)` — `POST /produk`
**Lokasi kode**: `src/controllers/produkController.js` (baris 43–68)
**Tujuan**: Menyimpan data produk baru ke tabel `produk`.

### Blok Kode SQL
```sql
INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
VALUES ($1, $2, $3, $4);
```

### Penjelasan Query SQL
- Menambahkan 1 baris baru ke `produk`. Kolom `id_produk` tidak perlu diisi karena bertipe `BIGSERIAL` (auto-increment oleh PostgreSQL).
- PostgreSQL otomatis memeriksa constraint `CHECK (harga_beli >= 0)`, `CHECK (harga_jual >= 0)`, dan `CHECK (stok >= 0)`.

### Alur Logic & Pengkondisian
1. Ambil input form (`nama_produk`, `harga_beli`, `harga_jual`, `stok`) dan konversi angka dengan `Number(...)`. Jika `stok` kosong, default-nya `0`.
2. **`if (namaProduk === '')`**: Validasi awal di server — jika nama kosong, langsung redirect ke `/produk` dengan pesan error tanpa menghubungi database.
3. **`try`**: Jalankan query `INSERT`, lalu redirect ke `/produk?success=...`.
4. **`catch (err)`**:
   - **`if (err.code === '23514')`**: Menangkap pelanggaran `CHECK` constraint dari PostgreSQL (misal user mengirim harga/stok negatif), lalu tampilkan pesan ramah *"Harga beli, harga jual, dan stok tidak boleh negatif."*
   - Selain `23514`, teruskan ke `next(err)`.

### Keterkaitan ACID & 3NF
- **Consistency (C)**: Constraint `CHECK >= 0` dan `NOT NULL` memastikan tidak ada produk berharga/berstok negatif atau tanpa nama.
- **Durability (D)**: Setelah `INSERT` sukses (implicit `COMMIT` untuk single-statement), data tersimpan permanen di PostgreSQL.

---

## 1.4 `editForm(req, res, next)` — `GET /produk/:id/edit`
**Lokasi kode**: `src/controllers/produkController.js` (baris 71–88)
**Tujuan**: Mengambil data 1 produk untuk mengisi form edit.

### Blok Kode SQL
```sql
SELECT * FROM produk
WHERE id_produk = $1;
```

### Penjelasan Query SQL
- Mencari tepat 1 baris berdasarkan Primary Key `id_produk` (`$1`).

### Alur Logic & Pengkondisian
1. Ambil `id` dari parameter URL (`req.params.id`) dan ubah ke angka dengan `Number(...)`.
2. Jalankan `SELECT` ke tabel `produk`.
3. **`if (hasil.rows.length === 0)`**: Jika ID tidak ditemukan (misal URL diketik manual atau produk sudah dihapus), redirect ke `/produk` dengan pesan *"Produk tidak ditemukan."*
4. Jika ada, render `produk/form.ejs` dengan `mode: 'edit'` dan data `hasil.rows[0]`.

---

## 1.5 `update(req, res, next)` — `PUT /produk/:id`
**Lokasi kode**: `src/controllers/produkController.js` (baris 91–116)
**Tujuan**: Memperbarui nama, harga beli, harga jual, dan stok produk yang sudah ada.

### Blok Kode SQL
```sql
UPDATE produk
SET nama_produk = $1, harga_beli = $2, harga_jual = $3, stok = $4
WHERE id_produk = $5;
```

### Penjelasan Query SQL
- Mengubah 4 kolom non-key pada baris yang memiliki `id_produk = $5`.
- PostgreSQL kembali memvalidasi seluruh `CHECK (>= 0)` pada nilai baru yang dikirim.

### Alur Logic & Pengkondisian
1. Baca `id` dari URL dan data baru dari `req.body`.
2. **`if (namaProduk === '')`**: Tolak jika nama produk dikosongkan.
3. **`try`**: Eksekusi `UPDATE`, lalu redirect `/produk?success=...`.
4. **`catch (err)`**:
   - **`if (err.code === '23514')`**: Jika harga atau stok diubah jadi negatif, PostgreSQL menolak dan user dikembalikan ke `/produk` dengan alert error.
   - Error lainnya masuk ke `next(err)`.

### Keterkaitan ACID & 3NF
- **Consistency (C) & Durability (D)**: Perubahan nilai valid tersimpan permanen.
- **3NF (Alasan Harga Historis Tetap Aman)**: Mengubah `produk.harga_jual` di sini **tidak akan merusak histori nota lama**, karena `detail_penjualan` menyimpan harga historis (`harga`) saat transaksi terjadi.

---

## 1.6 `remove(req, res, next)` — `DELETE /produk/:id`
**Lokasi kode**: `src/controllers/produkController.js` (baris 119–135)
**Tujuan**: Menghapus produk dari master barang jika belum pernah terlibat transaksi.

### Blok Kode SQL
```sql
DELETE FROM produk
WHERE id_produk = $1;
```

### Penjelasan Query SQL
- Menghapus baris pada tabel `produk`.
- Karena `detail_pembelian.id_produk` dan `detail_penjualan.id_produk` memakai `REFERENCES produk(id_produk) ON DELETE RESTRICT`, PostgreSQL akan **menolak penghapusan** apabila `id_produk` masih direferensikan di salah satu tabel detail.

### Alur Logic & Pengkondisian
1. Ambil `id` dari `req.params.id`.
2. **`try`**: Jalankan `DELETE`, jika berhasil redirect ke `/produk?success=...`.
3. **`catch (err)`**:
   - **`if (err.code === '23001' || err.code === '23503')`**: Menangkap penolakan `FOREIGN KEY ON DELETE RESTRICT` dari PostgreSQL, lalu redirect ke `/produk` dengan pesan *"Produk tidak bisa dihapus karena sudah pernah masuk transaksi."*

### Keterkaitan ACID
- **Consistency (C — Referential Integrity)**: Menjamin tidak ada data transaksi lama yang kehilangan referensi nama produknya.

---

# BAGIAN 2: `src/controllers/pembelianController.js`

File ini menangani alur **barang masuk / restock dari pemasok** yang melibatkan 3 tabel sekaligus (`pembelian`, `detail_pembelian`, dan `produk`). Oleh karena itu, operasi tulis (`create` dan `remove`) **wajib menggunakan transaksi eksplisit `BEGIN ... COMMIT / ROLLBACK`**.

---

## 2.1 `index(req, res, next)` — `GET /pembelian`
**Lokasi kode**: `src/controllers/pembelianController.js` (baris 4–25)
**Tujuan**: Menampilkan daftar riwayat transaksi pembelian beserta jumlah jenis barang per transaksi.

### Blok Kode SQL
```sql
SELECT
  p.id_pembelian,
  p.tanggal,
  p.total,
  COUNT(dp.id_detail_pembelian)::int AS jumlah_item
FROM pembelian p
LEFT JOIN detail_pembelian dp ON dp.id_pembelian = p.id_pembelian
GROUP BY p.id_pembelian
ORDER BY p.id_pembelian DESC;
```

### Penjelasan Query SQL
- `LEFT JOIN detail_pembelian`: Menggabungkan header pembelian dengan baris detailnya agar bisa dihitung berapa item di tiap pembelian.
- `COUNT(dp.id_detail_pembelian)::int AS jumlah_item`: Menghitung jumlah baris detail dan mengonversi tipe hasil `COUNT` PostgreSQL (default `bigint` / string di JS) menjadi integer (`::int`).
- `GROUP BY p.id_pembelian`: Mengelompokkan hasil per transaksi (valid di PostgreSQL karena `id_pembelian` adalah Primary Key dari tabel `pembelian`).
- `ORDER BY p.id_pembelian DESC`: Menampilkan transaksi terbaru di baris paling atas.

### Alur Logic & Pengkondisian
- Eksekusi query di dalam `try`, render `pembelian/index.ejs` dengan `pembelianList: hasil.rows`. Jika ada error database, kirim ke `next(err)`.

---

## 2.2 `createForm(req, res, next)` — `GET /pembelian/tambah`
**Lokasi kode**: `src/controllers/pembelianController.js` (baris 28–38)
**Tujuan**: Menampilkan form input pembelian dengan dropdown daftar produk.

### Blok Kode SQL
```sql
SELECT * FROM produk
ORDER BY nama_produk ASC;
```

### Penjelasan Query SQL
- Mengambil seluruh produk diurutkan berdasarkan abjad (`nama_produk ASC`) agar kasir mudah mencari barang di dropdown `<select>`.

### Alur Logic & Pengkondisian
- Jalankan query `SELECT` di dalam `try`, lalu render `pembelian/create.ejs` membawa `produkList: produk.rows`.

---

## 2.3 `create(req, res)` — `POST /pembelian` *(Transaksi ACID)*
**Lokasi kode**: `src/controllers/pembelianController.js` (baris 41–142)
**Tujuan**: Menyimpan 1 transaksi pembelian multi-barang sekaligus menambah stok dan memperbarui `harga_beli` produk secara atomik.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)

```sql
-- Langkah 1: Mulai blok transaksi
BEGIN;

-- Langkah 2: Buat header pembelian awal (total sementara 0) agar dapat id_pembelian
INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian;

-- Langkah 3: Diulang dalam for-loop untuk setiap barang (diurutkan id_produk ASC)
  -- 3a. Kunci baris produk selama transaksi berlangsung
  SELECT id_produk, nama_produk FROM produk WHERE id_produk = $1 FOR UPDATE;

  -- 3b. Simpan rincian item pembelian (tanpa kolom subtotal -> 3NF)
  INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli)
  VALUES ($1, $2, $3, $4);

  -- 3c. Tambah stok dan update harga beli terbaru pada master produk
  UPDATE produk SET stok = stok + $1, harga_beli = $2 WHERE id_produk = $3;

-- Langkah 4: Simpan total akhir hasil penjumlahan semua item
UPDATE pembelian SET total = $1 WHERE id_pembelian = $2;

-- Langkah 5a (Jika semua sukses): Sahkan permanen
COMMIT;

-- Langkah 5b (Jika terjadi error di langkah mana pun): Batalkan semua perubahan
ROLLBACK;
```

### Penjelasan Tiap Query SQL
1. **`BEGIN`**: Menandai awal transaksi; semua perubahan setelah ini bersifat sementara sampai `COMMIT`.
2. **`INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian`**: Membuat header lebih dulu agar memperoleh `id_pembelian` (Foreign Key) yang dibutuhkan saat insert ke `detail_pembelian`. Nilai `total` diisi `0` dulu karena total pastinya baru diketahui setelah semua item selesai dihitung.
3. **`SELECT ... FOR UPDATE`**: Mengunci baris produk terkait (*row-level lock*). Jika pada saat bersamaan ada transaksi penjualan kasir untuk produk yang sama, salah satu akan menunggu sampai transaksi ini selesai (`COMMIT`/`ROLLBACK`) agar stok tidak saling timpa.
4. **`INSERT INTO detail_pembelian`**: Menyimpan rincian barang. PostgreSQL otomatis mengecek `CHECK (jumlah > 0)`, `CHECK (harga_beli >= 0)`, dan `UNIQUE (id_pembelian, id_produk)`.
5. **`UPDATE produk SET stok = stok + $1, harga_beli = $2`**: Menambah stok berdasarkan nilai stok terkini di database (`stok + $1`, bukan nilai dari frontend!) dan memperbarui harga modal terakhir.
6. **`UPDATE pembelian SET total = $1`** -> **`COMMIT`**: Mengisi total sebenarnya lalu mengesahkan seluruh transaksi sekaligus.

### Alur Logic & Pengkondisian (Step-by-Step)
1. **Parsing JSON Input (`try / catch`)**:
   - `items = JSON.parse(req.body.items || '[]')`. Jika format JSON rusak, masuk `catch` dan `items` di-set `[]`.
2. **Validasi keranjang kosong (`if (items.length === 0)`)**:
   - Jika kosong, langsung redirect ke `/pembelian/tambah?error=...` sebelum membuka koneksi DB.
3. **Pengurutan `items.sort(...)` berdasarkan `id_produk ASC`**:
   - **Sangat penting untuk presentasi**: Mengurutkan ID sebelum `FOR UPDATE` mencegah **deadlock** (misal Transaksi A kunci produk 1 lalu tunggu produk 2, sementara Transaksi B kunci produk 2 lalu tunggu produk 1). Dengan urutan menaik, keduanya selalu mengunci produk 1 dulu.
4. **Ambil 1 koneksi khusus**: `const client = await pool.connect();`.
5. **Di dalam `try` (`BEGIN` ... `COMMIT`)**:
   - Buat header `pembelian` dan siapkan `totalPembelian = 0`.
   - **`for (let i = 0; i < items.length; i++)`**:
     - **`if (!idProduk || jumlah <= 0 || hargaBeli < 0)`**: Lempar `throw new Error(...)` agar langsung lompat ke `catch` dan memicu `ROLLBACK`.
     - Jalankan `SELECT ... FOR UPDATE`.
     - **`if (cekProduk.rows.length === 0)`**: Jika ID produk tidak ada di tabel `produk`, lempar error -> `ROLLBACK`.
     - Insert `detail_pembelian`, update `produk`, tambahkan `jumlah * hargaBeli` ke `totalPembelian`.
   - Update `pembelian.total`, jalankan `COMMIT`, lalu redirect ke `/pembelian/:id?success=...`.
6. **Di dalam `catch (err)`**:
   - Jalankan `await client.query('ROLLBACK')` untuk membatalkan header, semua detail, dan semua penambahan stok yang sempat terjadi di dalam loop.
   - Cek kode error PostgreSQL:
     - **`if (err.code === '23505')`**: Pesan *"Produk yang sama tidak boleh dimasukkan dua kali dalam satu pembelian."*
     - **`else if (err.code === '23514')`**: Pesan *"Jumlah harus lebih dari 0 dan harga beli tidak boleh negatif."*
     - Selain itu pakai `err.message`.
   - Redirect ke `/pembelian/tambah?error=...`.
7. **Di dalam `finally`**:
   - `client.release()` wajib dijalankan baik saat sukses maupun error agar koneksi kembali ke `pool`.

### Keterkaitan ACID & 3NF
- **Atomicity (A)**: Header `pembelian`, semua `detail_pembelian`, dan update `produk.stok` sukses bersama (`COMMIT`) atau batal bersama (`ROLLBACK`).
- **Consistency (C)**: Terjaga lewat `CHECK` (`jumlah > 0`, `harga_beli >= 0`) dan `UNIQUE (id_pembelian, id_produk)`.
- **Isolation (I)**: `SELECT ... FOR UPDATE` + pengurutan `id_produk ASC` mencegah *lost update* dan *deadlock*.
- **Durability (D)**: Redirect sukses hanya dilakukan setelah `COMMIT` tuntas.
- **3NF**: `detail_pembelian` tidak menyimpan kolom `subtotal`; `harga_beli` disimpan sebagai harga historis saat pembelian terjadi.

---

## 2.4 `detail(req, res, next)` — `GET /pembelian/:id`
**Lokasi kode**: `src/controllers/pembelianController.js` (baris 145–178)
**Tujuan**: Menampilkan rincian satu transaksi pembelian lengkap dengan nama barang dan subtotal.

### Blok Kode SQL
Query 1 — Ambil header pembelian:
```sql
SELECT * FROM pembelian
WHERE id_pembelian = $1;
```
Query 2 — Ambil detail item + nama produk + hitung subtotal:
```sql
SELECT
  db.id_detail_pembelian,
  db.id_produk,
  p.nama_produk,
  db.jumlah,
  db.harga_beli,
  (db.jumlah * db.harga_beli) AS subtotal
FROM detail_pembelian db
JOIN produk p ON p.id_produk = db.id_produk
WHERE db.id_pembelian = $1
ORDER BY db.id_detail_pembelian ASC;
```

### Penjelasan Query SQL
- `JOIN produk p ON p.id_produk = db.id_produk`: Mengambil `nama_produk` terkini dari tabel `produk` (karena `nama_produk` tidak diduplikasi di `detail_pembelian` sesuai 3NF).
- `(db.jumlah * db.harga_beli) AS subtotal`: Menghitung `subtotal` langsung saat `SELECT`.

### Alur Logic & Pengkondisian
1. Ambil `id` dari URL, jalankan Query 1.
2. **`if (header.rows.length === 0)`**: Jika tidak ada, redirect ke `/pembelian?error=...`.
3. Jika ada, jalankan Query 2 dan render `pembelian/detail.ejs`.

### Keterkaitan 3NF
- Membuktikan bahwa menghapus kolom fisik `subtotal` dari tabel `detail_pembelian` tidak mengurangi informasi apa pun di aplikasi, karena nilainya selalu dihitung akurat di query `SELECT` (bebas *update anomaly*).

---

## 2.5 `remove(req, res)` — `DELETE /pembelian/:id` *(Transaksi ACID)*
**Lokasi kode**: `src/controllers/pembelianController.js` (baris 181–237)
**Tujuan**: Menghapus transaksi pembelian dan mengurangi kembali stok yang dulu pernah ditambahkan.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;

-- 1. Kunci header pembelian (cegah double delete paralel)
SELECT id_pembelian FROM pembelian WHERE id_pembelian = $1 FOR UPDATE;

-- 2. Ambil semua item yang pernah dibeli, urutkan id_produk ASC
SELECT id_produk, jumlah FROM detail_pembelian
WHERE id_pembelian = $1
ORDER BY id_produk ASC;

-- 3. Diulang untuk setiap item: kunci produk lalu kurangi kembali stoknya
  SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE;
  UPDATE produk SET stok = stok - $1 WHERE id_produk = $2;

-- 4. Hapus header pembelian (detail_pembelian ikut terhapus karena ON DELETE CASCADE)
DELETE FROM pembelian WHERE id_pembelian = $1;

COMMIT; -- atau ROLLBACK jika gagal (misal stok menjadi negatif)
```

### Penjelasan Query SQL
- **`SELECT id_pembelian ... FOR UPDATE`**: Mencegah klik hapus 2 kali secara bersamaan mengurangi stok dua kali.
- **`UPDATE produk SET stok = stok - $1`**: Menarik balik stok yang dulu masuk. Jika sebagian barang ternyata **sudah terlanjur terjual**, hasil `stok - $1` menjadi negatif dan langsung ditolak PostgreSQL oleh constraint `CHECK (stok >= 0)` (`23514`)!
- **`DELETE FROM pembelian`**: Karena `detail_pembelian` memakai `ON DELETE CASCADE`, seluruh baris detailnya otomatis ikut terhapus oleh PostgreSQL.

### Alur Logic & Pengkondisian
1. Buka koneksi `client = await pool.connect()`, jalankan `BEGIN`.
2. Kunci header dengan `FOR UPDATE`.
3. **`if (header.rows.length === 0)`**: Jika data sudah tidak ada / sudah dihapus request lain, lempar error -> `ROLLBACK`.
4. Ambil semua item detail (`ORDER BY id_produk ASC`), lalu **`for`** loop untuk mengunci dan mengurangi stok tiap produk.
5. Hapus header `pembelian`, lalu **`COMMIT`**, dan redirect `/pembelian?success=...`.
6. **`catch (err)`**:
   - Jalankan **`ROLLBACK`** (jika item ke-1 sempat berkurang stoknya lalu item ke-2 gagal karena minus, stok item ke-1 ikut dikembalikan utuh!).
   - **`if (err.code === '23514')`**: Pesan ramah *"Pembelian tidak bisa dihapus karena sebagian stok sudah terjual (stok tidak boleh minus)."*
   - Redirect `/pembelian?error=...`.
7. **`finally`**: `client.release()`.

### Keterkaitan ACID
- **A, C, I, D lengkap**: Contoh paling jelas dari kombinasi **Atomicity + Consistency (`CHECK stok >= 0`)** saat penghapusan pembelian gagal di tengah loop.

---

# BAGIAN 3: `src/controllers/penjualanController.js`

File ini menangani halaman kasir (POS), proses checkout penjualan, riwayat, cetak struk, serta pembatalan penjualan.

---

## 3.1 `kasir(req, res, next)` — `GET /penjualan/kasir`
**Lokasi kode**: `src/controllers/penjualanController.js` (baris 4–26)
**Tujuan**: Menampilkan halaman Kasir beserta daftar produk (dengan fitur pencarian nama).

### Blok Kode SQL
Jika ada kata kunci pencarian (`q`):
```sql
SELECT * FROM produk
WHERE nama_produk ILIKE $1
ORDER BY nama_produk ASC;
```
Jika tanpa pencarian:
```sql
SELECT * FROM produk
ORDER BY nama_produk ASC;
```

### Penjelasan & Alur Logic
1. Ambil `req.query.q` dan `.trim()`.
2. **`if (cari !== '')`**: Filter dengan `ILIKE`, **`else`**: tampilkan semua produk urut abjad `nama_produk ASC`.
3. Render `penjualan/kasir.ejs` membawa `produkList` dan `q`.

---

## 3.2 `create(req, res)` — `POST /penjualan` *(Transaksi ACID Utama)*
**Lokasi kode**: `src/controllers/penjualanController.js` (baris 29–151)
**Tujuan**: Memproses pembayaran pelanggan di kasir — menyimpan nota penjualan, menyimpan detail barang, dan mengurangi stok produk secara atomik dan aman dari *race condition*.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)

```sql
-- Langkah 1: Mulai transaksi
BEGIN;

-- Langkah 2: Simpan header penjualan (total sementara 0, pembayaran dari input kasir)
INSERT INTO penjualan (total, pembayaran) VALUES (0, $1) RETURNING id_penjualan;

-- Langkah 3: Diulang dalam for-loop untuk setiap item keranjang (urut id_produk ASC)
  -- 3a. Kunci baris produk agar tidak direbut transaksi paralel (Isolation)
  SELECT id_produk, nama_produk, harga_jual, stok
  FROM produk
  WHERE id_produk = $1
  FOR UPDATE;

  -- 3b. Kurangi stok produk
  UPDATE produk SET stok = stok - $1 WHERE id_produk = $2;

  -- 3c. Simpan detail penjualan dengan harga historis saat ini (tanpa subtotal -> 3NF)
  INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga)
  VALUES ($1, $2, $3, $4);

-- Langkah 4: Update total belanja akhir (PostgreSQL cek CHECK pembayaran >= total)
UPDATE penjualan SET total = $1 WHERE id_penjualan = $2;

-- Langkah 5a (Sukses): Simpan permanen
COMMIT;

-- Langkah 5b (Ada error di langkah mana pun): Batalkan seluruhnya
ROLLBACK;
```

### Penjelasan Tiap Query SQL
1. **`INSERT INTO penjualan (total, pembayaran) VALUES (0, $1) RETURNING id_penjualan`**:
   - Membuat header lebih dulu untuk mendapat `id_penjualan`.
   - Karena `total = 0` dan `pembayaran >= 0`, constraint `CHECK (pembayaran >= total)` lolos di awal, lalu akan **diuji secara ketat oleh PostgreSQL** pada Langkah 4 saat `total` di-update ke nilai belanja sebenarnya.
2. **`SELECT id_produk, nama_produk, harga_jual, stok FROM produk WHERE id_produk = $1 FOR UPDATE`**:
   - Mengambil `harga_jual` dan `stok` **langsung dari database** (bukan percaya pada harga dari browser!) sekaligus mengunci baris produk.
   - Jika 2 transaksi bersamaan membeli barang terakhir (`stok = 1`), transaksi kedua akan tertahan di baris ini sampai transaksi pertama selesai `COMMIT`, lalu transaksi kedua melihat `stok = 0` dan langsung `ROLLBACK`!
3. **`UPDATE produk SET stok = stok - $1 WHERE id_produk = $2`**: Mengurangi stok produk secara atomik.
4. **`INSERT INTO detail_penjualan`**: Menyimpan `hargaJual` dari database sebagai **harga historis (*snapshot*)** agar tidak berubah walau harga produk diubah di masa depan.
5. **`UPDATE penjualan SET total = $1 WHERE id_penjualan = $2`**:
   - Mengisi total belanja yang dihitung server.
   - Jika `pembayaran < totalBelanja`, PostgreSQL otomatis menolak query ini karena melanggar `CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)` (`err.code = '23514'`).

### Alur Logic & Pengkondisian (Step-by-Step)
1. **Validasi Pra-Transaksi (Sebelum `BEGIN`)**:
   - Parse JSON `req.body.items` di dalam `try / catch`.
   - **`if (items.length === 0)`**: Tolak jika keranjang kosong.
   - **`if (Number.isNaN(pembayaran) || pembayaran < 0)`**: Tolak jika nominal bayar bukan angka atau negatif.
   - Urutkan `items` berdasarkan `id_produk ASC` untuk mencegah *deadlock*.
2. **Mulai Transaksi (`client = await pool.connect()`, `BEGIN`)**:
   - Insert header `penjualan` -> dapatkan `idPenjualan`, siapkan `totalBelanja = 0`.
3. **Perulangan `for` Setiap Item Keranjang**:
   - **`if (!idProduk || jumlah <= 0)`**: Lempar error -> `ROLLBACK`.
   - Kunci dan baca produk (`SELECT ... FOR UPDATE`).
   - **`if (hasilProduk.rows.length === 0)`**: Produk tidak ada -> lempar error -> `ROLLBACK`.
   - **`if (produk.stok < jumlah)`**: Stok kurang -> lempar error dengan info sisa stok & jumlah diminta -> `ROLLBACK` seluruh transaksi (stok item sebelumnya yang sempat dikurangi ikut batal!).
   - Kurangi stok (`UPDATE produk`), simpan `detail_penjualan`, tambahkan `hargaJual * jumlah` ke `totalBelanja`.
4. **Update Total & `COMMIT`**:
   - Jalankan `UPDATE penjualan SET total = $1`. Jika uang kurang, PostgreSQL langsung melempar error `23514` (`chk_pembayaran_cukup`) -> lompat ke `catch`.
   - Jika valid, jalankan `COMMIT`, lalu redirect ke halaman struk `/penjualan/:id?success=...`.
5. **Blok `catch (err)` (Penanganan Gagal + `ROLLBACK`)**:
   - Jalankan `await client.query('ROLLBACK')`.
   - Cek kode error PostgreSQL untuk menyusun pesan yang jelas:
     - **`if (err.code === '23505')`**: Produk duplikat dalam 1 nota (`uq_penjualan_produk`).
     - **`else if (err.code === '23514' && err.constraint === 'chk_pembayaran_cukup')`**: *"Uang pembayaran kurang dari total belanja."*
     - **`else if (err.code === '23514')`**: Pelanggaran `CHECK` constraint lainnya.
   - Redirect kembali ke `/penjualan/kasir?error=...`.
6. **Blok `finally`**: `client.release()`.

### Keterkaitan ACID & 3NF
- **Atomicity (A)**: Semua langkah (`penjualan`, `detail_penjualan`, `produk.stok`) diikat oleh `BEGIN ... COMMIT / ROLLBACK`.
- **Consistency (C)**: Ditegakkan oleh `CHECK (stok >= 0)`, `CHECK (jumlah > 0)`, `CHECK (pembayaran >= total)`, dan `UNIQUE (id_penjualan, id_produk)`.
- **Isolation (I)**: `SELECT ... FOR UPDATE` berurutan `id_produk ASC` mencegah *overselling* dan *deadlock*.
- **Durability (D)**: Struk baru ditampilkan setelah `COMMIT` selesai dan tercatat di WAL PostgreSQL.
- **3NF**: Tanpa kolom `subtotal` dan `kembalian` di tabel fisik; menyimpan `harga` sebagai snapshot historis.

---

## 3.3 `index(req, res, next)` — `GET /penjualan`
**Lokasi kode**: `src/controllers/penjualanController.js` (baris 154–178)
**Tujuan**: Menampilkan riwayat penjualan beserta kembalian dan jumlah item tiap transaksi.

### Blok Kode SQL
```sql
SELECT
  p.id_penjualan,
  p.tanggal,
  p.total,
  p.pembayaran,
  (p.pembayaran - p.total) AS kembalian,
  COUNT(dp.id_detail)::int AS jumlah_item
FROM penjualan p
LEFT JOIN detail_penjualan dp ON dp.id_penjualan = p.id_penjualan
GROUP BY p.id_penjualan
ORDER BY p.id_penjualan DESC;
```

### Penjelasan Query SQL
- `(p.pembayaran - p.total) AS kembalian`: Menghitung kolom turunan `kembalian` langsung di query agar tabel `penjualan` tetap 3NF.
- `LEFT JOIN detail_penjualan` + `COUNT(dp.id_detail)::int`: Menghitung jumlah baris item pada setiap nota penjualan.
- `ORDER BY p.id_penjualan DESC`: Urutan dari nota terbaru ke terlama.

### Alur Logic & Pengkondisian
- Eksekusi query di dalam `try`, lalu render `penjualan/index.ejs`. Jika gagal, teruskan ke `next(err)`.

---

## 3.4 `detail(req, res, next)` — `GET /penjualan/:id`
**Lokasi kode**: `src/controllers/penjualanController.js` (baris 181–217)
**Tujuan**: Menampilkan detail nota / struk penjualan yang siap dicetak.

### Blok Kode SQL
Query 1 — Header penjualan + hitung kembalian:
```sql
SELECT
  id_penjualan,
  tanggal,
  total,
  pembayaran,
  (pembayaran - total) AS kembalian
FROM penjualan
WHERE id_penjualan = $1;
```
Query 2 — Detail barang + nama produk + hitung subtotal:
```sql
SELECT
  dp.id_detail,
  dp.id_produk,
  p.nama_produk,
  dp.jumlah,
  dp.harga,
  (dp.jumlah * dp.harga) AS subtotal
FROM detail_penjualan dp
JOIN produk p ON p.id_produk = dp.id_produk
WHERE dp.id_penjualan = $1
ORDER BY dp.id_detail ASC;
```

### Alur Logic & Pengkondisian
1. Ambil `id` dari URL, jalankan Query 1.
2. **`if (header.rows.length === 0)`**: Jika nota tidak ditemukan, redirect ke `/penjualan?error=...`.
3. Jika ada, jalankan Query 2 dan render `penjualan/detail.ejs`.

### Keterkaitan 3NF
- Baik `kembalian` maupun `subtotal` dihitung saat dibaca (*on-the-fly*) sehingga tidak ada ketergantungan transitif di dalam tabel `penjualan` maupun `detail_penjualan`.

---

## 3.5 `remove(req, res)` — `DELETE /penjualan/:id` *(Transaksi ACID)*
**Lokasi kode**: `src/controllers/penjualanController.js` (baris 220–270)
**Tujuan**: Membatalkan/menghapus nota penjualan dan mengembalikan stok barang ke tabel `produk` secara atomik.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;

-- 1. Kunci header penjualan agar tidak bisa dihapus 2x bersamaan
SELECT id_penjualan FROM penjualan WHERE id_penjualan = $1 FOR UPDATE;

-- 2. Ambil semua item yang pernah terjual pada nota ini (urut id_produk ASC)
SELECT id_produk, jumlah FROM detail_penjualan
WHERE id_penjualan = $1
ORDER BY id_produk ASC;

-- 3. Diulang untuk tiap item: kunci produk lalu kembalikan stoknya
  SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE;
  UPDATE produk SET stok = stok + $1 WHERE id_produk = $2;

-- 4. Hapus header penjualan (detail_penjualan otomatis ikut terhapus via ON DELETE CASCADE)
DELETE FROM penjualan WHERE id_penjualan = $1;

COMMIT; -- atau ROLLBACK jika terjadi error
```

### Alur Logic & Pengkondisian
1. Ambil `client = await pool.connect()`, jalankan `BEGIN`.
2. Kunci baris `penjualan` dengan `FOR UPDATE`.
3. **`if (header.rows.length === 0)`**: Jika penjualan sudah tidak ada (misal baru saja dihapus oleh request paralel lain), lempar error -> `ROLLBACK` agar stok tidak dikembalikan dua kali!
4. Ambil semua item dari `detail_penjualan` (`ORDER BY id_produk ASC`).
5. **`for` loop**: Kunci tiap baris `produk` (`FOR UPDATE`), lalu tambahkan stok kembali (`stok = stok + $1`).
6. Hapus header `penjualan` (`ON DELETE CASCADE` membersihkan `detail_penjualan`).
7. Jalankan **`COMMIT`** dan redirect ke `/penjualan?success=...`.
8. **`catch (err)`**: Jalankan **`ROLLBACK`** lalu redirect `/penjualan?error=...`.
9. **`finally`**: `client.release()`.

### Keterkaitan ACID
- **Atomicity (A)**: Pengembalian stok semua item dan penghapusan nota terjadi sebagai 1 paket utuh.
- **Isolation (I)**: `FOR UPDATE` pada `penjualan` mencegah *double refund* (stok bertambah ganda), dan `FOR UPDATE` pada `produk` mencegah bentrok dengan kasir yang sedang menjual barang yang sama.
- **Consistency (C) & Durability (D)**: `ON DELETE CASCADE` memastikan tidak ada detail yatim, dan hasil tersimpan permanen setelah `COMMIT`.

---

# BAGIAN 4: Contekan Tanya-Jawab Presentasi (FAQ Dosen)

1. **Kenapa saat transaksi `create` memakai `client = await pool.connect()`, padahal di `produkController` cukup `pool.query()`?**
   > Karena transaksi `BEGIN ... COMMIT / ROLLBACK` harus berjalan pada **satu koneksi database yang sama**. Jika memakai `pool.query()`, tiap perintah bisa dikirim lewat koneksi yang berbeda-beda sehingga `BEGIN` dan `COMMIT`-nya tidak nyambung.

2. **Kenapa `items.sort(...)` berdasarkan `id_produk ASC` sebelum menjalankan `SELECT ... FOR UPDATE`?**
   > Untuk **mencegah deadlock**. Jika dua transaksi paralel sama-sama membeli produk ID 1 dan ID 2, keduanya akan selalu mengunci produk ID 1 lebih dulu lalu ID 2, sehingga tidak pernah saling tunggu-menunggu secara melingkar.

3. **Kenapa `INSERT INTO penjualan` diisi `total = 0` dulu, baru di-`UPDATE` di akhir?**
   > Karena kita butuh `id_penjualan` lebih dulu (via `RETURNING id_penjualan`) untuk menjadi Foreign Key saat menyimpan baris-baris `detail_penjualan`, sementara nilai `total` yang akurat baru diketahui setelah semua item dihitung menggunakan harga resmi dari database.

4. **Kenapa `harga` disimpan lagi di `detail_penjualan` padahal sudah ada `harga_jual` di tabel `produk`? Apakah itu melanggar 3NF?**
   > **Tidak melanggar 3NF.** `produk.harga_jual` adalah harga terkini yang bisa berubah sewaktu-waktu, sedangkan `detail_penjualan.harga` adalah **harga historis saat transaksi terjadi** (*snapshot*). Jika tidak disimpan, mengubah harga produk hari ini akan mengubah total nota minggu lalu.

5. **Kenapa kolom `subtotal` dan `kembalian` tidak disimpan di tabel?**
   > Karena keduanya adalah **atribut turunan** (`subtotal = jumlah × harga` dan `kembalian = pembayaran - total`) yang menimbulkan **ketergantungan transitif** di dalam tabel (melanggar **3NF**) dan rawan *update anomaly*. Keduanya dihitung langsung di query `SELECT`.

6. **Apa yang terjadi jika kita lupa memanggil `client.release()` di blok `finally`?**
   > Koneksi yang dipinjam dari `pg.Pool` tidak pernah dikembalikan (*connection leak*). Setelah beberapa transaksi (default pool 10 koneksi), aplikasi akan macet (*hang*) karena semua koneksi pool habis terpakai.

7. **Apa yang terjadi jika 2 transaksi paralel mencoba membeli barang terakhir yang stoknya tinggal `1`?**
   > Transaksi pertama mengunci baris produk dengan `SELECT ... FOR UPDATE`, mengurangi stok menjadi `0`, lalu `COMMIT`. Transaksi kedua menunggu sampai lock dilepas, lalu membaca stok terbaru (`0`), melihat stok tidak cukup, dan otomatis menjalankan `ROLLBACK`. Stok akhir tepat `0` (tidak pernah minus).
