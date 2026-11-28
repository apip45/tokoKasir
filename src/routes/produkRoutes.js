const express = require('express');
const produkController = require('../controllers/produkController');

const router = express.Router();

router.get('/', produkController.index);
router.get('/tambah', produkController.createForm);
router.post('/', produkController.create);
router.get('/:id/edit', produkController.editForm);
router.put('/:id', produkController.update);
router.delete('/:id', produkController.remove);

module.exports = router;
