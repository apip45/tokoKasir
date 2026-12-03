const express = require('express');
const router = express.Router();
const {
  daftarProduk,
  formTambah,
  tambahProduk,
  formEdit,
  editProduk,
  hapusProduk,
} = require('../controllers/produkController');

router.get('/', daftarProduk);
router.get('/tambah', formTambah);
router.post('/', tambahProduk);
router.get('/:id/edit', formEdit);
router.put('/:id', editProduk);
router.delete('/:id', hapusProduk);

module.exports = router;
