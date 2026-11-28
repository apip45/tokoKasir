const express = require('express');
const penjualanController = require('../controllers/penjualanController');

const router = express.Router();

router.get('/', penjualanController.index);
router.get('/kasir', penjualanController.kasir);
router.post('/', penjualanController.create);
router.get('/:id', penjualanController.detail);
router.delete('/:id', penjualanController.remove);

module.exports = router;
