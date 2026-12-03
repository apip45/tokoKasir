const express = require('express');
const pembelianController = require('../controllers/pembelianController');

const router = express.Router();

// Riwayat pembelian
router.get('/', function (req, res, next) {
  pembelianController.index(req, res, next);
});

// Form tambah pembelian (restock)
router.get('/tambah', function (req, res, next) {
  pembelianController.createForm(req, res, next);
});

// Simpan pembelian baru (ACID)
router.post('/', function (req, res) {
  pembelianController.create(req, res);
});

// Detail pembelian
router.get('/:id', function (req, res, next) {
  pembelianController.detail(req, res, next);
});

// Hapus pembelian (ACID)
router.delete('/:id', function (req, res) {
  pembelianController.remove(req, res);
});

module.exports = router;
