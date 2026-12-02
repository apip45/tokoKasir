const pool = require('../config/db');

// Tampilkan daftar produk (GET /produk)
async function index(req, res, next) {
  try {
    const cari = (req.query.q || '').trim();
    let hasil;

    if (cari !== '') {
      hasil = await pool.query(
        'SELECT * FROM produk WHERE nama_produk ILIKE $1 ORDER BY id_produk ASC',
        ['%' + cari + '%']
      );
    } else {
      hasil = await pool.query('SELECT * FROM produk ORDER BY id_produk ASC');
    }

    res.render('produk/index', {
      title: 'Data Produk',
      produkList: hasil.rows,
      q: cari,
    });
  } catch (err) {
    next(err);
  }
}

// Tampilkan form tambah produk (GET /produk/tambah)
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

// Simpan produk baru (POST /produk)
async function create(req, res, next) {
  const namaProduk = (req.body.nama_produk || '').trim();
  const hargaBeli = Number(req.body.harga_beli);
  const hargaJual = Number(req.body.harga_jual);
  const stok = Number(req.body.stok || 0);

  if (namaProduk === '') {
    return res.redirect('/produk?error=' + encodeURIComponent('Nama produk wajib diisi.'));
  }

  try {
    await pool.query(
      'INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES ($1, $2, $3, $4)',
      [namaProduk, hargaBeli, hargaJual, stok]
    );
    res.redirect('/produk?success=' + encodeURIComponent('Produk berhasil ditambahkan.'));
  } catch (err) {
    // Error 23514 = melanggar CHECK constraint (harga/stok negatif)
    if (err.code === '23514') {
      return res.redirect(
        '/produk?error=' + encodeURIComponent('Harga beli, harga jual, dan stok tidak boleh negatif.')
      );
    }
    next(err);
  }
}

// Tampilkan form edit produk (GET /produk/:id/edit)
async function editForm(req, res, next) {
  try {
    const id = Number(req.params.id);
    const hasil = await pool.query('SELECT * FROM produk WHERE id_produk = $1', [id]);

    if (hasil.rows.length === 0) {
      return res.redirect('/produk?error=' + encodeURIComponent('Produk tidak ditemukan.'));
    }

    res.render('produk/form', {
      title: 'Edit Produk',
      mode: 'edit',
      produk: hasil.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

// Simpan perubahan produk (PUT /produk/:id)
async function update(req, res, next) {
  const id = Number(req.params.id);
  const namaProduk = (req.body.nama_produk || '').trim();
  const hargaBeli = Number(req.body.harga_beli);
  const hargaJual = Number(req.body.harga_jual);
  const stok = Number(req.body.stok);

  if (namaProduk === '') {
    return res.redirect('/produk?error=' + encodeURIComponent('Nama produk wajib diisi.'));
  }

  try {
    await pool.query(
      'UPDATE produk SET nama_produk = $1, harga_beli = $2, harga_jual = $3, stok = $4 WHERE id_produk = $5',
      [namaProduk, hargaBeli, hargaJual, stok, id]
    );
    res.redirect('/produk?success=' + encodeURIComponent('Produk berhasil diperbarui.'));
  } catch (err) {
    if (err.code === '23514') {
      return res.redirect(
        '/produk?error=' + encodeURIComponent('Harga beli, harga jual, dan stok tidak boleh negatif.')
      );
    }
    next(err);
  }
}

// Hapus produk (DELETE /produk/:id)
async function remove(req, res, next) {
  const id = Number(req.params.id);

  try {
    await pool.query('DELETE FROM produk WHERE id_produk = $1', [id]);
    res.redirect('/produk?success=' + encodeURIComponent('Produk berhasil dihapus.'));
  } catch (err) {
    // Error 23001 / 23503 = produk masih dipakai di tabel transaksi (FOREIGN KEY ON DELETE RESTRICT)
    if (err.code === '23001' || err.code === '23503') {
      return res.redirect(
        '/produk?error=' +
          encodeURIComponent('Produk tidak bisa dihapus karena sudah pernah masuk transaksi.')
      );
    }
    next(err);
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
