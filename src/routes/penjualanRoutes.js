const express = require('express');
const router = express.Router();
const {
  halamanKasir,
  riwayatPenjualan,
  tambahPenjualan,
  detailPenjualan,
  hapusPenjualan,
} = require('../controllers/penjualanController');

router.get('/', halamanKasir);
router.get('/riwayat', riwayatPenjualan);
router.post('/', tambahPenjualan);
router.get('/:id', detailPenjualan);
router.delete('/:id', hapusPenjualan);

module.exports = router;
