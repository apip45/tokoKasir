const pool = require('../config/db');

// GET /produk - Menampilkan daftar produk & pencarian
async function daftarProduk(req, res) {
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
      produkList: hasil.rows,
      q: cari,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// GET /produk/tambah - Menampilkan form tambah produk
function formTambah(req, res) {
  res.render('produk/form', {
    mode: 'create',
    produk: {
      nama_produk: '',
      harga_beli: '',
      harga_jual: '',
      stok: 0,
    },
  });
}

// POST /produk - Menyimpan produk baru
async function tambahProduk(req, res) {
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
    // Kode 23514 = pelanggaran CHECK constraint (harga / stok negatif)
    if (err.code === '23514') {
      return res.redirect(
        '/produk?error=' + encodeURIComponent('Harga beli, harga jual, dan stok tidak boleh negatif.')
      );
    }
    console.error(err);
    res.redirect('/produk?error=' + encodeURIComponent('Gagal menambah produk: ' + err.message));
  }
}

// GET /produk/:id/edit - Menampilkan form edit produk
async function formEdit(req, res) {
  try {
    const id = Number(req.params.id);
    const hasil = await pool.query('SELECT * FROM produk WHERE id_produk = $1', [id]);

    if (hasil.rows.length === 0) {
      return res.redirect('/produk?error=' + encodeURIComponent('Produk tidak ditemukan.'));
    }

    res.render('produk/form', {
      mode: 'edit',
      produk: hasil.rows[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// PUT /produk/:id - Menyimpan perubahan data produk
async function editProduk(req, res) {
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
    console.error(err);
    res.redirect('/produk?error=' + encodeURIComponent('Gagal memperbarui produk: ' + err.message));
  }
}

// DELETE /produk/:id - Menghapus produk
async function hapusProduk(req, res) {
  const id = Number(req.params.id);

  try {
    await pool.query('DELETE FROM produk WHERE id_produk = $1', [id]);
    res.redirect('/produk?success=' + encodeURIComponent('Produk berhasil dihapus.'));
  } catch (err) {
    // Kode 23001 / 23503 = produk masih dipakai di transaksi (FOREIGN KEY ON DELETE RESTRICT)
    if (err.code === '23001' || err.code === '23503') {
      return res.redirect(
        '/produk?error=' +
          encodeURIComponent('Produk tidak bisa dihapus karena sudah pernah masuk transaksi.')
      );
    }
    console.error(err);
    res.redirect('/produk?error=' + encodeURIComponent('Gagal menghapus produk: ' + err.message));
  }
}

module.exports = {
  daftarProduk,
  formTambah,
  tambahProduk,
  formEdit,
  editProduk,
  hapusProduk,
};
