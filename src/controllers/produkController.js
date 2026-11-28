const { query } = require('../config/db');

function redirectWithMsg(res, type, message) {
  return res.redirect(`/produk?${type}=${encodeURIComponent(message)}`);
}

// GET /produk - Read daftar produk (mendukung pencarian nama)
async function index(req, res, next) {
  try {
    const q = (req.query.q || '').trim();
    let result;

    if (q) {
      result = await query(
        `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
         FROM produk
         WHERE nama_produk ILIKE $1
         ORDER BY id_produk ASC`,
        [`%${q}%`]
      );
    } else {
      result = await query(
        `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
         FROM produk
         ORDER BY id_produk ASC`
      );
    }

    res.render('produk/index', {
      title: 'Data Produk',
      produkList: result.rows,
      q,
    });
  } catch (err) {
    next(err);
  }
}

// GET /produk/tambah - Tampilkan form tambah produk
function createForm(req, res) {
  res.render('produk/form', {
    title: 'Tambah Produk',
    mode: 'create',
    produk: {
      nama_produk: '',
      harga_beli: '',
      harga_jual: '',
      stok: 0,
    },
  });
}

// POST /produk - Create produk baru (C, D)
async function create(req, res, next) {
  const namaProduk = (req.body.nama_produk || '').trim();
  const hargaBeli = Number(req.body.harga_beli);
  const hargaJual = Number(req.body.harga_jual);
  const stok = req.body.stok === '' || req.body.stok === undefined ? 0 : Number(req.body.stok);

  if (!namaProduk) {
    return redirectWithMsg(res, 'error', 'Nama produk wajib diisi.');
  }
  if (Number.isNaN(hargaBeli) || Number.isNaN(hargaJual) || !Number.isInteger(stok)) {
    return redirectWithMsg(res, 'error', 'Format harga atau stok tidak valid.');
  }

  try {
    await query(
      `INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
       VALUES ($1, $2, $3, $4)`,
      [namaProduk, hargaBeli, hargaJual, stok]
    );
    return redirectWithMsg(res, 'success', `Produk "${namaProduk}" berhasil ditambahkan.`);
  } catch (err) {
    if (err.code === '23514') {
      return redirectWithMsg(
        res,
        'error',
        'Gagal menyimpan: harga beli, harga jual, dan stok tidak boleh bernilai negatif (CHECK constraint).'
      );
    }
    return next(err);
  }
}

// GET /produk/:id/edit - Tampilkan form edit produk
async function editForm(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return redirectWithMsg(res, 'error', 'ID produk tidak valid.');
    }

    const result = await query(
      `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
       FROM produk
       WHERE id_produk = $1`,
      [id]
    );

    if (result.rowCount === 0) {
      return redirectWithMsg(res, 'error', 'Produk tidak ditemukan.');
    }

    return res.render('produk/form', {
      title: 'Edit Produk',
      mode: 'edit',
      produk: result.rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

// PUT /produk/:id - Update data produk (C, D)
async function update(req, res, next) {
  const id = Number(req.params.id);
  const namaProduk = (req.body.nama_produk || '').trim();
  const hargaBeli = Number(req.body.harga_beli);
  const hargaJual = Number(req.body.harga_jual);
  const stok = Number(req.body.stok);

  if (!Number.isInteger(id)) {
    return redirectWithMsg(res, 'error', 'ID produk tidak valid.');
  }
  if (!namaProduk) {
    return redirectWithMsg(res, 'error', 'Nama produk wajib diisi.');
  }
  if (Number.isNaN(hargaBeli) || Number.isNaN(hargaJual) || !Number.isInteger(stok)) {
    return redirectWithMsg(res, 'error', 'Format harga atau stok tidak valid.');
  }

  try {
    const result = await query(
      `UPDATE produk
       SET nama_produk = $1, harga_beli = $2, harga_jual = $3, stok = $4
       WHERE id_produk = $5
       RETURNING nama_produk`,
      [namaProduk, hargaBeli, hargaJual, stok, id]
    );

    if (result.rowCount === 0) {
      return redirectWithMsg(res, 'error', 'Produk tidak ditemukan.');
    }

    return redirectWithMsg(res, 'success', `Produk "${result.rows[0].nama_produk}" berhasil diperbarui.`);
  } catch (err) {
    if (err.code === '23514') {
      return redirectWithMsg(
        res,
        'error',
        'Gagal memperbarui: harga beli, harga jual, dan stok tidak boleh bernilai negatif (CHECK constraint).'
      );
    }
    return next(err);
  }
}

// DELETE /produk/:id - Hapus produk (terproteksi FOREIGN KEY ON DELETE RESTRICT)
async function remove(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return redirectWithMsg(res, 'error', 'ID produk tidak valid.');
  }

  try {
    const result = await query(
      'DELETE FROM produk WHERE id_produk = $1 RETURNING nama_produk',
      [id]
    );

    if (result.rowCount === 0) {
      return redirectWithMsg(res, 'error', 'Produk tidak ditemukan.');
    }

    return redirectWithMsg(res, 'success', `Produk "${result.rows[0].nama_produk}" berhasil dihapus.`);
  } catch (err) {
    if (err.code === '23001' || err.code === '23503') {
      return redirectWithMsg(
        res,
        'error',
        'Produk tidak dapat dihapus karena sudah tercatat pada transaksi pembelian/penjualan (proteksi FOREIGN KEY ON DELETE RESTRICT).'
      );
    }
    return next(err);
  }
}

module.exports = {
  index,
  createForm,
  create,
  editForm,
  update,
  remove,
};
