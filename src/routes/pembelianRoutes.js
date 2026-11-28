const express = require('express');
const pembelianController = require('../controllers/pembelianController');

const router = express.Router();

router.get('/', pembelianController.index);
router.get('/tambah', pembelianController.createForm);
router.post('/', pembelianController.create);
router.get('/:id', pembelianController.detail);
router.delete('/:id', pembelianController.remove);

module.exports = router;
