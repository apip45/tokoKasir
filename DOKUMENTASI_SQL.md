# Dokumentasi Alur SQL & Logic Controller — Aplikasi Kasir Toko

Dokumen ini adalah **panduan belajar & persiapan tanya-jawab presentasi** mata kuliah Basis Data. Di dalamnya dibahas secara runtut seluruh **15 fungsi** di 3 controller (`produkController.js`, `pembelianController.js`, dan `penjualanController.js`) pada versi sederhana:
- Semua fungsi controller hanya memakai parameter **`(req, res)`** (tanpa `next` / `next(err)`).
- Tanpa middleware `res.locals` global — data `success` dan `error` dikirim langsung oleh tiap controller saat memanggil `res.render(...)`.
- Tanpa `JSON.parse` — input multi-barang dari keranjang kasir dan form restock dibaca langsung sebagai array dari field HTML biasa (`name="id_produk"`, `name="jumlah"`, `name="harga_beli"`).
- Tanpa query `JOIN`, `GROUP BY`, maupun SQL `VIEW` — setiap tabel di-`SELECT` terpisah, lalu pencocokan `nama_produk` serta perhitungan `jumlah_item`, `subtotal`, dan `kembalian` dilakukan secara manual dengan perulangan `for` di JavaScript.

---

## Ringkasan Konsep Dasar

### 1. Perbedaan `pool.query(...)` dan `pool.connect()`
- **`pool.query(...)`**: Dipakai untuk query tunggal (`SELECT`, `INSERT` 1 produk, `UPDATE` 1 produk, `DELETE` 1 produk). Koneksi diambil & dilepas otomatis.
- **`const client = await pool.connect()`**: **Wajib** dipakai untuk transaksi multi-query (`BEGIN ... COMMIT / ROLLBACK`) agar semua perintah berjalan pada **satu koneksi yang sama**. Di blok `finally`, `client.release()` wajib dipanggil supaya koneksi kembali ke pool.

### 2. Parameterized Query (`$1`, `$2`, ...)
- Nilai input user selalu dikirim terpisah sebagai array parameter agar aman dari **SQL Injection**.

### 3. Kode Error PostgreSQL yang Ditangani di Controller

| Kode Error PG | Arti | Kapan Terjadi di Aplikasi Ini? |
| :--- | :--- | :--- |
| `23514` | `check_violation` | Harga/stok negatif, jumlah `<= 0`, stok menjadi minus saat hapus pembelian, atau `pembayaran < total` (`chk_pembayaran_cukup`). |
| `23505` | `unique_violation` | Memilih produk yang sama dua kali dalam satu pembelian (`uq_pembelian_produk`) atau satu nota penjualan (`uq_penjualan_produk`). |
| `23001` / `23503` | `restrict_violation` / `foreign_key_violation` | Mencoba menghapus produk yang masih direferensikan di `detail_pembelian` atau `detail_penjualan` (`ON DELETE RESTRICT`). |

---

## Daftar Semua 15 Fungsi Controller

| Controller | Fungsi | Router | Transaksi `BEGIN`? |
| :--- | :--- | :--- | :---: |
| **produkController.js** | `daftarProduk` | `GET /produk` | Tidak |
| | `formTambah` | `GET /produk/tambah` | Tidak (render form) |
| | `tambahProduk` | `POST /produk` | Tidak (single query) |
| | `formEdit` | `GET /produk/:id/edit` | Tidak |
| | `editProduk` | `PUT /produk/:id` | Tidak (single query) |
| | `hapusProduk` | `DELETE /produk/:id` | Tidak (single query) |
| **pembelianController.js** | `halamanPembelian` | `GET /pembelian` | Tidak |
| | `tambahPembelian` | `POST /pembelian` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| | `detailPembelian` | `GET /pembelian/:id` | Tidak |
| | `hapusPembelian` | `DELETE /pembelian/:id` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| **penjualanController.js** | `halamanKasir` | `GET /penjualan` | Tidak |
| | `riwayatPenjualan` | `GET /penjualan/riwayat` | Tidak |
| | `tambahPenjualan` | `POST /penjualan` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |
| | `detailPenjualan` | `GET /penjualan/:id` | Tidak |
| | `hapusPenjualan` | `DELETE /penjualan/:id` | **Ya (`BEGIN`..`COMMIT`/`ROLLBACK`)** |

---

# BAGIAN 1: `src/controllers/produkController.js`

Menangani CRUD master tabel `produk`. Semua fungsi memakai `(req, res)` dan `pool.query(...)`.

---

## 1.1 `daftarProduk(req, res)` — `GET /produk`
**Tujuan**: Menampilkan daftar produk (serta filter pencarian berdasarkan nama).

### Blok Kode SQL
Jika ada kata kunci pencarian (`q`):
```sql
SELECT * FROM produk
WHERE nama_produk ILIKE $1
ORDER BY id_produk ASC;
```
Jika tanpa pencarian:
```sql
SELECT * FROM produk
ORDER BY id_produk ASC;
```

### Penjelasan SQL & Logic
1. `ILIKE $1` mencari teks tanpa membedakan huruf besar/kecil dengan pola `'%' + cari + '%'`.
2. **`if (cari !== '')`**: Jalankan query filter `ILIKE`; **`else`**: ambil semua produk urut `id_produk ASC`.
3. Render `produk/index.ejs` sambil mengirim eksplisit `produkList`, `q`, `success: req.query.success || ''`, dan `error: req.query.error || ''`.
4. **`catch (err)`**: Log di console dan kirim status `500`.

### Keterkaitan ACID & 3NF
- **Isolation (I)**: `SELECT` hanya membaca data yang sudah `COMMIT` (*no dirty read*).
- **3NF**: Semua kolom di `produk` bergantung penuh pada Primary Key `id_produk`.

---

## 1.2 `formTambah(req, res)` — `GET /produk/tambah`
**Tujuan**: Menampilkan form kosong untuk menambah produk baru.

- **Query SQL**: *Tidak ada query SQL.*
- **Logic**: Merender `produk/form.ejs` dengan `mode: 'create'` dan nilai awal kosong (`stok: 0`).

---

## 1.3 `tambahProduk(req, res)` — `POST /produk`
**Tujuan**: Menyimpan produk baru ke tabel `produk`.

### Blok Kode SQL
```sql
INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
VALUES ($1, $2, $3, $4);
```

### Penjelasan SQL & Logic
1. Ambil input dari `req.body` dan konversi harga/stok ke `Number` (jika `stok` kosong, default `0`).
2. **`if (namaProduk === '')`**: Langsung redirect `/produk?error=...` jika nama kosong.
3. Jalankan `INSERT` -> redirect `/produk?success=...`.
4. **`catch (err)`**:
   - **`if (err.code === '23514')`**: Pelanggaran `CHECK (>= 0)` (harga/stok negatif) -> redirect dengan pesan error ramah.
   - Error lainnya -> log `console.error(err)` lalu redirect `/produk?error=...`.

### Keterkaitan ACID
- **Consistency (C)**: Constraint `CHECK >= 0` dan `NOT NULL` menjaga validitas data.
- **Durability (D)**: Data produk tersimpan permanen di PostgreSQL.

---

## 1.4 `formEdit(req, res)` — `GET /produk/:id/edit`
**Tujuan**: Mengambil 1 data produk untuk mengisi form edit.

### Blok Kode SQL
```sql
SELECT * FROM produk
WHERE id_produk = $1;
```

### Penjelasan SQL & Logic
1. Ambil `id` dari `req.params.id` dan cari produknya.
2. **`if (hasil.rows.length === 0)`**: Jika tidak ditemukan, redirect `/produk?error=Produk tidak ditemukan.`
3. Jika ditemukan, render `produk/form.ejs` dengan `mode: 'edit'` dan `produk: hasil.rows[0]`.
4. **`catch (err)`**: Log di console dan kirim status `500`.

---

## 1.5 `editProduk(req, res)` — `PUT /produk/:id`
**Tujuan**: Memperbarui nama, harga beli, harga jual, dan stok produk.

### Blok Kode SQL
```sql
UPDATE produk
SET nama_produk = $1, harga_beli = $2, harga_jual = $3, stok = $4
WHERE id_produk = $5;
```

### Penjelasan SQL & Logic
1. **`if (namaProduk === '')`**: Tolak jika nama kosong dan redirect `/produk?error=...`.
2. Jalankan `UPDATE` -> redirect `/produk?success=...`.
3. **`catch (err)`**:
   - **`if (err.code === '23514')`**: Tolak nilai negatif (`CHECK >= 0`) dan redirect `/produk?error=...` dengan pesan error ramah.
   - Error lainnya -> log `console.error(err)` lalu redirect `/produk?error=...`.

### Keterkaitan ACID & 3NF
- **Consistency (C) & Durability (D)**.
- **3NF**: Mengubah `produk.harga_jual` tidak merusak total nota lama karena `detail_penjualan` menyimpan harga historis.

---

## 1.6 `hapusProduk(req, res)` — `DELETE /produk/:id`
**Tujuan**: Menghapus produk yang belum pernah masuk transaksi.

### Blok Kode SQL
```sql
DELETE FROM produk
WHERE id_produk = $1;
```

### Penjelasan SQL & Logic
1. Jalankan `DELETE FROM produk WHERE id_produk = $1` -> jika berhasil, redirect `/produk?success=...`.
2. **`catch (err)`**:
   - **`if (err.code === '23001' || err.code === '23503')`**: PostgreSQL menolak penghapusan karena produk sudah tercatat di `detail_pembelian` / `detail_penjualan` (`FOREIGN KEY ON DELETE RESTRICT`). Redirect dengan pesan *"Produk tidak bisa dihapus karena sudah pernah masuk transaksi."*
   - Error lainnya -> log `console.error(err)` lalu redirect `/produk?error=...`.

### Keterkaitan ACID
- **Consistency (C — Referential Integrity)**: Histori transaksi tidak pernah kehilangan referensi produknya.

---

# BAGIAN 2: `src/controllers/pembelianController.js`

Menangani pembelian stok barang masuk (`pembelian`, `detail_pembelian`, dan `produk`).

---

## 2.1 `halamanPembelian(req, res)` — `GET /pembelian`
**Tujuan**: Menampilkan halaman pembelian yang berisi form restock dinamis (`+ Tambah Baris`) sekaligus tabel riwayat pembelian.

### Blok Kode SQL
```sql
-- Query 1: Daftar produk untuk dropdown <select>
SELECT * FROM produk ORDER BY nama_produk ASC;

-- Query 2: Daftar header pembelian terbaru
SELECT * FROM pembelian ORDER BY id_pembelian DESC;

-- Query 3: Ambil id_pembelian dari detail_pembelian untuk hitung jumlah item
SELECT id_pembelian FROM detail_pembelian;
```

### Penjelasan SQL & Logic
- Tanpa `JOIN` dan tanpa `GROUP BY`: setiap tabel diambil dengan `SELECT` sederhana, lalu jumlah item per pembelian dihitung manual dengan nested loop `for` di JavaScript (`riwayat.rows[i].jumlah_item = jumlahItem`).
- Render `pembelian/index.ejs` sambil meneruskan `produkList`, `pembelianList`, `success`, dan `error`.
- **`catch (err)`**: Log di console dan kirim status `500`.

---

## 2.2 `tambahPembelian(req, res)` — `POST /pembelian` *(Transaksi ACID)*
**Tujuan**: Menyimpan transaksi pembelian baru, mencatat rincian barang, dan menambah stok + memperbarui harga beli produk secara atomik.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;

-- 1. Buat header pembelian sementara untuk mendapat id_pembelian
INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian;

-- 2. Diulang dalam for-loop untuk tiap barang yang dipilih (urut id_produk ASC)
  SELECT id_produk, nama_produk, harga_beli FROM produk WHERE id_produk = $1 FOR UPDATE;
  INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli) VALUES ($1, $2, $3, $4);
  UPDATE produk SET stok = stok + $1, harga_beli = $2 WHERE id_produk = $3;

-- 3. Update total pembelian sebenarnya
UPDATE pembelian SET total = $1 WHERE id_pembelian = $2;

COMMIT;   -- Jika seluruh langkah berhasil
ROLLBACK; -- Jika ada error di langkah mana pun
```

### Alur Logic & Pengkondisian
1. **Baca input form HTML biasa**:
   - Form pembelian bersifat dinamis (`+ Tambah Baris`, dimulai dari 1 baris dan bisa ditambah/dihapus). Jika hanya 1 baris yang dikirim, Express mengisi `req.body.id_produk`, `req.body.jumlah`, dan `req.body.harga_beli` sebagai **1 nilai string**; jika lebih dari 1 baris, Express mengirimnya sebagai **array**.
   - `Array.isArray(...)` menormalkan ketiganya agar selalu diolah sebagai array.
2. **Saring baris yang diisi**: Loop `for` hanya memasukkan baris yang `daftarId[i]`-nya tidak kosong ke array `items`.
3. **`if (items.length === 0)`**: Jika tidak ada produk dipilih, langsung redirect `/pembelian?error=...`.
4. **Urutkan `items.sort(...)` berdasarkan `id_produk ASC`**: Mencegah **deadlock** saat penguncian `FOR UPDATE`.
5. **Buka koneksi `client = await pool.connect()` -> `BEGIN`**:
   - Insert header `pembelian` (`total = 0`) dan ambil `idPembelian`.
   - Loop setiap item:
     - **`if (!idProduk || jumlah <= 0)`**: Lempar error -> `ROLLBACK`.
     - Kunci baris produk dengan `SELECT ... FOR UPDATE`.
     - **`if (cekProduk.rows.length === 0)`**: Produk tidak ada -> lempar error -> `ROLLBACK`.
     - **Pengisian otomatis `hargaBeli`**: Jika kolom `harga_beli` di form `undefined` atau dikosongkan (`''`), otomatis pakai `cekProduk.rows[0].harga_beli` dari database; jika diisi, pakai nilai dari form. Setelah itu divalidasi dengan **`if (Number.isNaN(hargaBeli) || hargaBeli < 0)`** -> lempar error jika tidak valid.
     - Insert `detail_pembelian`, update `produk` (`stok = stok + $1, harga_beli = $2`), dan akumulasi `totalPembelian`.
   - Update `pembelian.total` lalu **`COMMIT`** -> redirect `/pembelian/:id?success=...`.
6. **`catch (err)`**:
   - Jalankan **`ROLLBACK`** (semua perubahan dibatalkan).
   - **`if (err.code === '23505')`**: Produk sama dipilih 2x dalam 1 form (`uq_pembelian_produk`).
   - **`else if (err.code === '23514')`**: Pelanggaran `CHECK` constraint.
   - Redirect `/pembelian?error=...`.
7. **`finally`**: `client.release()`.

### Keterkaitan ACID & 3NF
- **A**: `BEGIN ... COMMIT / ROLLBACK` menjamin semua baris & penambahan stok terjadi sebagai satu kesatuan.
- **C**: `CHECK` (`jumlah > 0`, `harga_beli >= 0`) dan `UNIQUE (id_pembelian, id_produk)`.
- **I**: `SELECT ... FOR UPDATE` urut `id_produk ASC` mencegah *lost update* & *deadlock*.
- **D**: Redirect sukses hanya setelah `COMMIT`.
- **3NF**: Tanpa kolom `subtotal` di `detail_pembelian`.

---

## 2.3 `detailPembelian(req, res)` — `GET /pembelian/:id`
**Tujuan**: Menampilkan rincian 1 transaksi pembelian beserta subtotal tiap item.

### Blok Kode SQL
```sql
-- Query 1: Header pembelian
SELECT * FROM pembelian WHERE id_pembelian = $1;

-- Query 2: Baris detail pembelian
SELECT * FROM detail_pembelian
WHERE id_pembelian = $1
ORDER BY id_detail_pembelian ASC;

-- Query 3: Daftar nama produk untuk dipasangkan secara manual (tanpa JOIN)
SELECT id_produk, nama_produk FROM produk;
```

### Penjelasan Logic & 3NF
- Jika `header.rows.length === 0`, redirect `/pembelian?error=...`.
- Perulangan `for` mencocokkan `id_produk` antara `items.rows` dan `semuaProduk.rows` (dengan nilai awal `namaProduk = '-'` dan `break` begitu cocok) untuk menempelkan `nama_produk`, lalu menghitung `subtotal = Number(jumlah) * Number(harga_beli)` secara manual di JavaScript (tabel `detail_pembelian` tetap 3NF tanpa kolom fisik `subtotal`).
- Render `pembelian/detail.ejs` dengan `pembelian`, `items`, `success`, dan `error`.
- **`catch (err)`**: Log di console dan kirim status `500`.

---

## 2.4 `hapusPembelian(req, res)` — `DELETE /pembelian/:id` *(Transaksi ACID)*
**Tujuan**: Menghapus pembelian dan mengurangi kembali stok produk terkait.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;
SELECT id_pembelian FROM pembelian WHERE id_pembelian = $1 FOR UPDATE;
SELECT id_produk, jumlah FROM detail_pembelian WHERE id_pembelian = $1 ORDER BY id_produk ASC;

-- Untuk setiap item:
  SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE;
  UPDATE produk SET stok = stok - $1 WHERE id_produk = $2;

DELETE FROM pembelian WHERE id_pembelian = $1; -- ON DELETE CASCADE ke detail_pembelian
COMMIT; -- atau ROLLBACK jika gagal
```

### Alur Logic & Pengkondisian
1. Kunci header pembelian (`FOR UPDATE`); jika `header.rows.length === 0`, lempar error (mencegah *double delete*).
2. Ambil `detail_pembelian` urut `ORDER BY id_produk ASC` agar urutan penguncian `produk` konsisten (mencegah deadlock), lalu loop setiap item: kunci `produk` (`FOR UPDATE`) dan kurangi stoknya (`stok = stok - $1`).
3. Jika sebagian barang **sudah terlanjur terjual**, pengurangan stok menghasilkan angka negatif -> PostgreSQL menolak lewat `CHECK (stok >= 0)` (`err.code === '23514'`) -> masuk `catch` -> **`ROLLBACK` penuh** (stok item lain yang sempat dikurangi ikut kembali utuh!) lalu redirect `/pembelian?error=...`.
4. Jika aman, `DELETE FROM pembelian` (`ON DELETE CASCADE` membersihkan `detail_pembelian`), jalankan **`COMMIT`**, lalu redirect `/pembelian?success=...`.
5. **`finally`**: `client.release()`.

---

# BAGIAN 3: `src/controllers/penjualanController.js`

Menangani halaman kasir, checkout penjualan, riwayat, struk, dan pembatalan penjualan.

---

## 3.1 `halamanKasir(req, res)` — `GET /penjualan`
**Tujuan**: Menampilkan halaman utama Kasir (2 kolom: daftar produk + keranjang dinamis).

### Blok Kode SQL
```sql
SELECT * FROM produk
ORDER BY nama_produk ASC;
```

### Penjelasan SQL & Logic
- Mengambil daftar produk urut abjad untuk panel kiri Kasir, lalu merender `penjualan/kasir.ejs` dengan `produkList`, `success`, dan `error`.
- **`catch (err)`**: Log di console dan kirim status `500`.

---

## 3.2 `riwayatPenjualan(req, res)` — `GET /penjualan/riwayat`
**Tujuan**: Menampilkan halaman khusus daftar riwayat transaksi penjualan.

### Blok Kode SQL
```sql
-- Query 1: Daftar header penjualan terbaru
SELECT * FROM penjualan ORDER BY id_penjualan DESC;

-- Query 2: Ambil id_penjualan dari detail_penjualan untuk hitung jumlah item
SELECT id_penjualan FROM detail_penjualan;
```

### Penjelasan SQL & Logic
- Tanpa `JOIN` dan tanpa `GROUP BY`: nested loop `for` menghitung `jumlah_item` setiap penjualan secara manual, dan `kembalian` dihitung dari `Number(pembayaran) - Number(total)` di JavaScript agar tabel `penjualan` tetap bebas ketergantungan transitif (3NF).
- Render `penjualan/riwayat.ejs` dengan `penjualanList`, `success`, dan `error`.
- **`catch (err)`**: Log di console dan kirim status `500`.

---

## 3.3 `tambahPenjualan(req, res)` — `POST /penjualan` *(Transaksi ACID Utama)*
**Tujuan**: Memproses transaksi kasir — mencatat nota, menyimpan detail barang, mengurangi stok produk, dan memvalidasi kecukupan pembayaran secara atomik.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;

-- 1. Buat header penjualan awal (total = 0 untuk mendapatkan id_penjualan)
INSERT INTO penjualan (total, pembayaran) VALUES (0, $1) RETURNING id_penjualan;

-- 2. Diulang untuk setiap barang yang dipilih (urut id_produk ASC)
  SELECT id_produk, nama_produk, harga_jual, stok FROM produk WHERE id_produk = $1 FOR UPDATE;
  UPDATE produk SET stok = stok - $1 WHERE id_produk = $2;
  INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga) VALUES ($1, $2, $3, $4);

-- 3. Update total belanja akhir (PostgreSQL mengecek CHECK pembayaran >= total)
UPDATE penjualan SET total = $1 WHERE id_penjualan = $2;

COMMIT;   -- Jika seluruh langkah valid
ROLLBACK; -- Jika stok kurang, uang kurang, produk duplikat, atau error lain
```

### Alur Logic & Pengkondisian
1. **Baca input form HTML biasa**: Ambil `req.body.id_produk` dan `req.body.jumlah` lalu normalkan dengan `Array.isArray(...)` (karena 1 item dari keranjang dikirim sebagai string, sedangkan lebih dari 1 item sebagai array), serta konversi `req.body.pembayaran` ke `Number`. Kumpulkan hanya baris yang produknya dipilih ke array `items`.
2. **Validasi awal (sebelum `BEGIN`)**:
   - **`if (items.length === 0)`**: Tolak jika belum ada produk dipilih.
   - **`if (Number.isNaN(pembayaran) || pembayaran < 0)`**: Tolak jika uang bayar tidak valid.
3. **Urutkan `items.sort(...)` berdasarkan `id_produk ASC`**: Mencegah **deadlock** saat lock `FOR UPDATE`.
4. **Mulai Transaksi (`client = await pool.connect()` -> `BEGIN`)**:
   - Insert header `penjualan` (`total = 0, pembayaran`) dan simpan `idPenjualan`.
   - Loop setiap item:
     - **`if (!idProduk || jumlah <= 0)`**: Lempar error -> `ROLLBACK`.
     - Kunci dan baca baris produk (`SELECT ... FOR UPDATE`). Harga jual diambil resmi dari database, bukan dari browser.
     - **`if (hasilProduk.rows.length === 0)`**: Produk tidak ada -> lempar error -> `ROLLBACK`.
     - **`if (produk.stok < jumlah)`**: Stok tidak cukup -> lempar error -> **`ROLLBACK`** (stok barang sebelumnya di loop yang sempat berkurang ikut dibatalkan!).
     - Kurangi stok (`UPDATE produk`), insert `detail_penjualan` (harga historis), tambahkan ke `totalBelanja`.
   - Jalankan `UPDATE penjualan SET total = $1 WHERE id_penjualan = $2`:
     - Jika `pembayaran < totalBelanja`, PostgreSQL langsung menolak lewat `CONSTRAINT chk_pembayaran_cukup CHECK (pembayaran >= total)` (`err.code = '23514'`) -> lompat ke `catch`.
   - Jalankan **`COMMIT`** -> redirect `/penjualan/:id?success=...`.
5. **`catch (err)`**:
   - Jalankan **`ROLLBACK`**.
   - Pemetaan error PostgreSQL:
     - **`23505`**: Produk sama dipilih dua kali dalam 1 nota.
     - **`23514` (`chk_pembayaran_cukup`)**: *"Uang pembayaran kurang dari total belanja."*
     - **`23514` (lainnya)**: Pelanggaran batas nilai `CHECK`.
   - Redirect `/penjualan?error=...`.
6. **`finally`**: `client.release()`.

### Keterkaitan ACID & 3NF
- **A**: Semua query terikat `BEGIN ... COMMIT / ROLLBACK`.
- **C**: `CHECK (stok >= 0)`, `CHECK (jumlah > 0)`, `CHECK (pembayaran >= total)`, `UNIQUE (id_penjualan, id_produk)`.
- **I**: `SELECT ... FOR UPDATE` menjamin dari 5 request paralel berebut stok `1`, hanya tepat 1 yang `COMMIT` dan 4 lainnya `ROLLBACK` (stok akhir tepat `0`).
- **D**: Struk hanya tampil setelah `COMMIT`.
- **3NF**: Tanpa kolom `subtotal`/`kembalian`; `harga` adalah snapshot historis.

---

## 3.4 `detailPenjualan(req, res)` — `GET /penjualan/:id`
**Tujuan**: Menampilkan halaman struk penjualan siap cetak.

### Blok Kode SQL
```sql
-- Query 1: Header penjualan
SELECT * FROM penjualan WHERE id_penjualan = $1;

-- Query 2: Baris detail penjualan
SELECT * FROM detail_penjualan
WHERE id_penjualan = $1
ORDER BY id_detail ASC;

-- Query 3: Daftar nama produk untuk dipasangkan secara manual (tanpa JOIN)
SELECT id_produk, nama_produk FROM produk;
```

### Penjelasan Logic & 3NF
- Jika `header.rows.length === 0`, redirect `/penjualan/riwayat?error=...`.
- `kembalian` dihitung manual (`Number(pembayaran) - Number(total)`), lalu perulangan `for` mencocokkan `nama_produk` (nilai awal `'-'`, berhenti dengan `break` saat cocok) dan menghitung `subtotal = Number(jumlah) * Number(harga)` di JavaScript agar kedua tabel tetap murni 3NF tanpa `JOIN`.
- Render `penjualan/detail.ejs` dengan `penjualan: header.rows[0]`, `items: items.rows`, `success`, dan `error`.
- **`catch (err)`**: Log di console dan kirim status `500`.

---

## 3.5 `hapusPenjualan(req, res)` — `DELETE /penjualan/:id` *(Transaksi ACID)*
**Tujuan**: Membatalkan/menghapus nota penjualan dan mengembalikan stok produk secara atomik.

### Urutan Blok Kode SQL (Pada 1 Koneksi `client`)
```sql
BEGIN;
SELECT id_penjualan FROM penjualan WHERE id_penjualan = $1 FOR UPDATE;
SELECT id_produk, jumlah FROM detail_penjualan WHERE id_penjualan = $1 ORDER BY id_produk ASC;

-- Untuk setiap item:
  SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE;
  UPDATE produk SET stok = stok + $1 WHERE id_produk = $2;

DELETE FROM penjualan WHERE id_penjualan = $1; -- ON DELETE CASCADE ke detail_penjualan
COMMIT; -- atau ROLLBACK jika gagal
```

### Alur Logic & Pengkondisian
1. Kunci header penjualan (`FOR UPDATE`); jika sudah terhapus (`header.rows.length === 0`), lempar error -> `ROLLBACK` (cegah stok kembali ganda).
2. Ambil `detail_penjualan` urut `ORDER BY id_produk ASC` (mencegah deadlock), lalu loop semua item: kunci produk (`FOR UPDATE`) dan tambahkan stok kembali (`stok + $1`).
3. Hapus header `penjualan` (`ON DELETE CASCADE` otomatis menghapus `detail_penjualan`), jalankan **`COMMIT`**, lalu redirect `/penjualan/riwayat?success=...`.
4. **`catch (err)`**: Jalankan **`ROLLBACK`** lalu redirect `/penjualan/riwayat?error=...`.
5. **`finally`**: `client.release()`.

---

# BAGIAN 4: Contekan Tanya-Jawab Presentasi (FAQ Dosen)

1. **Kenapa transaksi memakai `client = await pool.connect()`, bukan `pool.query()`?**
   > Karena `BEGIN ... COMMIT / ROLLBACK` harus berjalan di **satu koneksi yang sama**. Jika memakai `pool.query()`, tiap perintah bisa berpindah koneksi sehingga transaksi tidak terikat.
2. **Kenapa `items.sort(...)` urut `id_produk ASC` sebelum `FOR UPDATE`?**
   > Untuk **mencegah deadlock** saat dua transaksi paralel mengunci lebih dari satu produk yang sama.
3. **Kenapa `INSERT INTO penjualan` diisi `total = 0` dulu baru di-`UPDATE` di akhir?**
   > Agar mendapat `id_penjualan` (via `RETURNING`) untuk Foreign Key `detail_penjualan`, sementara total resmi baru diketahui setelah semua item dihitung menggunakan harga dari database.
4. **Apakah menyimpan `harga` di `detail_penjualan` melanggar 3NF?**
   > **Tidak**, karena itu adalah **harga historis saat transaksi terjadi** (*snapshot*), bukan salinan yang bergantung pada harga terkini di tabel `produk`.
5. **Kenapa `subtotal` dan `kembalian` tidak disimpan sebagai kolom tabel?**
   > Keduanya adalah atribut turunan (ketergantungan transitif yang melanggar **3NF** dan rawan *update anomaly*), sehingga tidak disimpan di database melainkan dihitung manual di JavaScript pada controller (`detailPembelian`, `riwayatPenjualan`, dan `detailPenjualan`).
6. **Apa efeknya jika lupa `client.release()` di blok `finally`?**
   > Terjadi *connection leak* — koneksi tidak kembali ke pool sehingga setelah batas pool penuh (default 10), aplikasi akan macet (*hang*).
7. **Kenapa query di controller tidak menggunakan `JOIN` atau SQL `VIEW`?**
   > Agar tiap perintah SQL tetap pendek, sederhana, dan mudah diikuti alurnya. Setiap tabel di-`SELECT` terpisah, lalu pencocokan `nama_produk` serta perhitungan `jumlah_item`, `subtotal`, dan `kembalian` dilakukan dengan perulangan `for` di JavaScript — hasil tampilan dan struktur database **3NF** tetap terjaga sepenuhnya.
