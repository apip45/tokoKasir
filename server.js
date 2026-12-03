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

// Middleware dasar untuk membaca form, file static, dan method PUT / DELETE
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'src', 'public')));

// Route cek koneksi database
app.get('/health', async function (req, res) {
  try {
    const hasil = await pool.query('SELECT current_database() AS database, NOW() AS waktu');
    res.json({ status: 'ok', data: hasil.rows[0] });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Daftarkan semua router (khusus kasir / penjual)
app.use('/produk', produkRoutes);
app.use('/pembelian', pembelianRoutes);
app.use('/penjualan', penjualanRoutes);

// Halaman awal langsung mengarah ke halaman Penjualan (Kasir)
app.get('/', function (req, res) {
  res.redirect('/penjualan');
});

// Jika URL tidak ditemukan
app.use(function (req, res) {
  res.status(404).send('Halaman tidak ditemukan. <a href="/penjualan">Kembali ke Penjualan</a>');
});

// Jalankan server saat file ini dijalankan langsung (node server.js)
if (require.main === module) {
  app.listen(PORT, function () {
    console.log('Server Kasir Toko berjalan di http://localhost:' + PORT);
  });
}

module.exports = app;
