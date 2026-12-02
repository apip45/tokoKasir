require('dotenv').config();
const path = require('path');
const express = require('express');
const methodOverride = require('method-override');
const pool = require('./src/config/db');

const produkRoutes = require('./src/routes/produkRoutes');
const pembelianRoutes = require('./src/routes/pembelianRoutes');
const penjualanRoutes = require('./src/routes/penjualanRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// Pengaturan view engine EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src', 'views'));

// Middleware untuk membaca data form, JSON, file static, dan PUT/DELETE
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'src', 'public')));

// Helper agar bisa dipakai langsung di semua halaman EJS
app.use(function (req, res, next) {
  res.locals.currentPath = req.path;
  res.locals.success = req.query.success || '';
  res.locals.error = req.query.error || '';

  res.locals.formatRupiah = function (angka) {
    const nilai = Number(angka) || 0;
    return 'Rp ' + nilai.toLocaleString('id-ID');
  };

  res.locals.formatTanggal = function (tanggal) {
    if (!tanggal) return '-';
    return new Date(tanggal).toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  next();
});

// Cek apakah server & database aktif
app.get('/health', async function (req, res) {
  try {
    const hasil = await pool.query('SELECT current_database() AS database, NOW() AS waktu');
    res.json({ status: 'ok', data: hasil.rows[0] });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Daftar halaman utama (khusus kasir / penjual)
app.use('/produk', produkRoutes);
app.use('/pembelian', pembelianRoutes);
app.use('/penjualan', penjualanRoutes);

// Halaman awal langsung ke Kasir Penjualan
app.get('/', function (req, res) {
  res.redirect('/penjualan/kasir');
});

// Jika halaman tidak ditemukan
app.use(function (req, res) {
  res.status(404).send('Halaman tidak ditemukan. <a href="/penjualan/kasir">Kembali ke Kasir</a>');
});

// Jika terjadi error pada server
app.use(function (err, req, res, next) {
  console.error('Error Server:', err);
  res.status(500).send('Terjadi kesalahan server: ' + err.message);
});

// Jalankan server hanya jika file ini dijalankan langsung (node server.js)
if (require.main === module) {
  app.listen(PORT, function () {
    console.log('Server Kasir Toko berjalan di http://localhost:' + PORT);
  });
}

module.exports = app;
