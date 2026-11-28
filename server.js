require('dotenv').config();
const path = require('path');
const express = require('express');
const methodOverride = require('method-override');
const { testConnection } = require('./src/config/db');
const produkRoutes = require('./src/routes/produkRoutes');
const pembelianRoutes = require('./src/routes/pembelianRoutes');
const penjualanRoutes = require('./src/routes/penjualanRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Konfigurasi EJS sebagai view engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src', 'views'));

// Middleware bawaan & pendukung form PUT/DELETE
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'src', 'public')));

// Helper global untuk seluruh template EJS
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.success = req.query.success || null;
  res.locals.warning = req.query.warning || null;
  res.locals.error = req.query.error || null;
  res.locals.formatRupiah = (angka) => {
    const num = Number(angka) || 0;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(num);
  };
  res.locals.formatTanggal = (val) => {
    if (!val) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(val));
  };
  next();
});

// Route pengecekan koneksi database
app.get('/health', async (req, res) => {
  try {
    const dbInfo = await testConnection();
    res.json({
      status: 'ok',
      message: 'Server Express & koneksi PostgreSQL siap digunakan.',
      database: dbInfo,
    });
  } catch (err) {
    res.status(500).json({
      status: 'error',
      message: 'Gagal terhubung ke PostgreSQL.',
      error: err.message,
    });
  }
});

// Routes utama (khusus kasir / penjual)
app.use('/produk', produkRoutes);
app.use('/pembelian', pembelianRoutes);
app.use('/penjualan', penjualanRoutes);

app.get('/', (req, res) => {
  res.redirect('/penjualan/kasir');
});

// 404 Handler sederhana
app.use((req, res) => {
  res.status(404).send('Halaman tidak ditemukan. <a href="/penjualan/kasir">Kembali ke Kasir</a>');
});

// Global Error Handler sederhana
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).send(`Terjadi kesalahan server: ${err.message}`);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server KasirToko berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;
