const express = require('express');
const produkController = require('../controllers/produkController');

const router = express.Router();

// Daftar produk
router.get('/', function (req, res, next) {
  produkController.index(req, res, next);
});

// Form tambah produk
router.get('/tambah', function (req, res) {
  produkController.createForm(req, res);
});

// Simpan produk baru
router.post('/', function (req, res, next) {
  produkController.create(req, res, next);
});

// Form edit produk
router.get('/:id/edit', function (req, res, next) {
  produkController.editForm(req, res, next);
});

// Update produk
router.put('/:id', function (req, res, next) {
  produkController.update(req, res, next);
});

// Hapus produk
router.delete('/:id', function (req, res, next) {
  produkController.remove(req, res, next);
});

module.exports = router;
