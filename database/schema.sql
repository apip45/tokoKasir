-- =========================================================
-- Skema Database Kasir Warung / Toko (5 Tabel Inti - 3NF)
-- PostgreSQL DDL + Constraint ACID + VIEW Atribut Turunan
-- =========================================================

-- Hapus objek lama agar skrip dapat dijalankan ulang dengan bersih
DROP VIEW IF EXISTS v_detail_penjualan;
DROP VIEW IF EXISTS v_penjualan;
DROP VIEW IF EXISTS v_detail_pembelian;

DROP TABLE IF EXISTS detail_penjualan CASCADE;
DROP TABLE IF EXISTS penjualan CASCADE;
DROP TABLE IF EXISTS detail_pembelian CASCADE;
DROP TABLE IF EXISTS pembelian CASCADE;
DROP TABLE IF EXISTS produk CASCADE;

-- 1. Tabel Produk (Master Barang)
CREATE TABLE produk (
    id_produk BIGSERIAL PRIMARY KEY,
    nama_produk VARCHAR(100) NOT NULL,
    harga_beli NUMERIC(12,2) NOT NULL CHECK (harga_beli >= 0),
    harga_jual NUMERIC(12,2) NOT NULL CHECK (harga_jual >= 0),
    stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0)
);

-- 2. Tabel Pembelian (Header Transaksi Restock dari Pemasok)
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

-- 4. Tabel Penjualan (Header Transaksi Kasir)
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

-- Index untuk mempercepat JOIN dan pencarian transaksi
CREATE INDEX idx_detail_pembelian_pembelian ON detail_pembelian(id_pembelian);
CREATE INDEX idx_detail_pembelian_produk ON detail_pembelian(id_produk);
CREATE INDEX idx_detail_penjualan_penjualan ON detail_penjualan(id_penjualan);
CREATE INDEX idx_detail_penjualan_produk ON detail_penjualan(id_produk);

-- =========================================================
-- VIEW untuk menghitung atribut turunan (subtotal & kembalian)
-- agar tabel inti bebas ketergantungan transitif (3NF)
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
