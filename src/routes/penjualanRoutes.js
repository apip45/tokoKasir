const express = require('express');
const penjualanController = require('../controllers/penjualanController');

const router = express.Router();

// Riwayat penjualan
router.get('/', function (req, res, next) {
  penjualanController.index(req, res, next);
});

// Halaman kasir (POS)
router.get('/kasir', function (req, res, next) {
  penjualanController.kasir(req, res, next);
});

// Simpan transaksi penjualan (ACID)
router.post('/', function (req, res) {
  penjualanController.create(req, res);
});

// Detail & struk penjualan
router.get('/:id', function (req, res, next) {
  penjualanController.detail(req, res, next);
});

// Hapus / batalkan penjualan (ACID)
router.delete('/:id', function (req, res) {
  penjualanController.remove(req, res);
});

module.exports = router;
