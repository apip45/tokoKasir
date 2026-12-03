const express = require('express');
const router = express.Router();
const {
  halamanPembelian,
  tambahPembelian,
  detailPembelian,
  hapusPembelian,
} = require('../controllers/pembelianController');

router.get('/', halamanPembelian);
router.post('/', tambahPembelian);
router.get('/:id', detailPembelian);
router.delete('/:id', hapusPembelian);

module.exports = router;
