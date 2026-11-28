-- =========================================================
-- Data Awal (Seed) untuk Aplikasi Kasir Warung / Toko
-- =========================================================

BEGIN;

-- 1. Data Master Produk (8 produk warung)
INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES
('Beras Premium 5kg', 65000.00, 72000.00, 10),
('Minyak Goreng 1L', 15000.00, 18000.00, 10),
('Gula Pasir 1kg', 14500.00, 17500.00, 13),
('Indomie Goreng', 2800.00, 3500.00, 42),
('Telur Ayam 1kg', 26000.00, 30000.00, 10),
('Kopi Kapal Api Sachet', 1500.00, 2000.00, 30),
('Air Mineral 600ml', 2500.00, 4000.00, 2),
('Susu Kental Manis Kaleng', 10500.00, 13000.00, 1);

-- 2. Contoh 1 Transaksi Pembelian (Restock Beras +5 dan Minyak +10)
INSERT INTO pembelian (total) VALUES (475000.00);

INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli) VALUES
(1, 1, 5, 65000.00),
(1, 2, 10, 15000.00);

UPDATE produk SET stok = stok + 5 WHERE id_produk = 1;
UPDATE produk SET stok = stok + 10 WHERE id_produk = 2;

-- 3. Contoh 1 Transaksi Penjualan (Gula 1kg x1 + Indomie Goreng x2 = Rp 24.500, bayar Rp 30.000)
INSERT INTO penjualan (total, pembayaran) VALUES (24500.00, 30000.00);

INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga) VALUES
(1, 3, 1, 17500.00),
(1, 4, 2, 3500.00);

UPDATE produk SET stok = stok - 1 WHERE id_produk = 3;
UPDATE produk SET stok = stok - 2 WHERE id_produk = 4;

COMMIT;
