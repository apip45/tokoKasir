const pool = require('../config/db');

// Tampilkan riwayat pembelian (GET /pembelian)
async function index(req, res, next) {
  try {
    const hasil = await pool.query(`
      SELECT
        p.id_pembelian,
        p.tanggal,
        p.total,
        COUNT(dp.id_detail_pembelian)::int AS jumlah_item
      FROM pembelian p
      LEFT JOIN detail_pembelian dp ON dp.id_pembelian = p.id_pembelian
      GROUP BY p.id_pembelian
      ORDER BY p.id_pembelian DESC
    `);

    res.render('pembelian/index', {
      title: 'Riwayat Pembelian (Restock)',
      pembelianList: hasil.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Tampilkan form tambah pembelian (GET /pembelian/tambah)
async function createForm(req, res, next) {
  try {
    const produk = await pool.query('SELECT * FROM produk ORDER BY nama_produk ASC');
    res.render('pembelian/create', {
      title: 'Tambah Pembelian (Restock)',
      produkList: produk.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Simpan pembelian baru menggunakan transaksi ACID (BEGIN - COMMIT / ROLLBACK)
async function create(req, res) {
  // Ambil daftar barang yang dikirim dari form (format JSON string)
  let items = [];
  try {
    items = JSON.parse(req.body.items || '[]');
  } catch (e) {
    items = [];
  }

  if (items.length === 0) {
    return res.redirect(
      '/pembelian/tambah?error=' + encodeURIComponent('Pilih minimal 1 produk yang dibeli.')
    );
  }

  // Urutkan berdasarkan id_produk agar urutan penguncian FOR UPDATE selalu sama (cegah deadlock)
  items.sort(function (a, b) {
    return Number(a.id_produk) - Number(b.id_produk);
  });

  const client = await pool.connect();

  try {
    // 1. Mulai transaksi
    await client.query('BEGIN');

    // 2. Simpan header pembelian dengan total awal 0
    const hasilHeader = await client.query(
      'INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian'
    );
    const idPembelian = hasilHeader.rows[0].id_pembelian;

    let totalPembelian = 0;

    // 3. Proses setiap barang yang dibeli
    for (let i = 0; i < items.length; i++) {
      const idProduk = Number(items[i].id_produk);
      const jumlah = Number(items[i].jumlah);
      const hargaBeli = Number(items[i].harga_beli);

      if (!idProduk || jumlah <= 0 || hargaBeli < 0) {
        throw new Error('Data produk, jumlah (> 0), atau harga beli tidak valid.');
      }

      // Kunci baris produk selama transaksi berlangsung (Isolation)
      const cekProduk = await client.query(
        'SELECT id_produk, nama_produk FROM produk WHERE id_produk = $1 FOR UPDATE',
        [idProduk]
      );
      if (cekProduk.rows.length === 0) {
        throw new Error('Produk tidak ditemukan.');
      }

      // Simpan rincian pembelian (tanpa kolom subtotal agar memenuhi 3NF)
      await client.query(
        'INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli) VALUES ($1, $2, $3, $4)',
        [idPembelian, idProduk, jumlah, hargaBeli]
      );

      // Tambah stok produk dan perbarui harga beli terakhir
      await client.query(
        'UPDATE produk SET stok = stok + $1, harga_beli = $2 WHERE id_produk = $3',
        [jumlah, hargaBeli, idProduk]
      );

      totalPembelian = totalPembelian + jumlah * hargaBeli;
    }

    // 4. Update total pembelian yang sebenarnya
    await client.query('UPDATE pembelian SET total = $1 WHERE id_pembelian = $2', [
      totalPembelian,
      idPembelian,
    ]);

    // 5. Simpan permanen semua perubahan (Durability)
    await client.query('COMMIT');

    res.redirect(
      '/pembelian/' +
        idPembelian +
        '?success=' +
        encodeURIComponent('Pembelian berhasil disimpan dan stok bertambah.')
    );
  } catch (err) {
    // Jika ada error di langkah mana pun, batalkan semua perubahan (Atomicity)
    await client.query('ROLLBACK');

    let pesan = err.message;
    if (err.code === '23505') {
      pesan = 'Produk yang sama tidak boleh dimasukkan dua kali dalam satu pembelian.';
    } else if (err.code === '23514') {
      pesan = 'Jumlah harus lebih dari 0 dan harga beli tidak boleh negatif.';
    }

    res.redirect(
      '/pembelian/tambah?error=' + encodeURIComponent('Transaksi dibatalkan (ROLLBACK): ' + pesan)
    );
  } finally {
    // Selalu kembalikan koneksi ke pool
    client.release();
  }
}

// Tampilkan detail pembelian (GET /pembelian/:id)
async function detail(req, res, next) {
  try {
    const id = Number(req.params.id);
    const header = await pool.query('SELECT * FROM pembelian WHERE id_pembelian = $1', [id]);

    if (header.rows.length === 0) {
      return res.redirect('/pembelian?error=' + encodeURIComponent('Pembelian tidak ditemukan.'));
    }

    // Subtotal dihitung langsung di query SELECT (bukan disimpan di tabel, agar tetap 3NF)
    const items = await pool.query(
      `SELECT
         db.id_detail_pembelian,
         db.id_produk,
         p.nama_produk,
         db.jumlah,
         db.harga_beli,
         (db.jumlah * db.harga_beli) AS subtotal
       FROM detail_pembelian db
       JOIN produk p ON p.id_produk = db.id_produk
       WHERE db.id_pembelian = $1
       ORDER BY db.id_detail_pembelian ASC`,
      [id]
    );

    res.render('pembelian/detail', {
      title: 'Detail Pembelian #' + id,
      pembelian: header.rows[0],
      items: items.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Hapus pembelian dan kurangi kembali stoknya (DELETE /pembelian/:id)
async function remove(req, res) {
  const id = Number(req.params.id);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Kunci header pembelian agar tidak terhapus dua kali secara bersamaan
    const header = await client.query(
      'SELECT id_pembelian FROM pembelian WHERE id_pembelian = $1 FOR UPDATE',
      [id]
    );
    if (header.rows.length === 0) {
      throw new Error('Data pembelian tidak ditemukan.');
    }

    const detailItems = await client.query(
      'SELECT id_produk, jumlah FROM detail_pembelian WHERE id_pembelian = $1 ORDER BY id_produk ASC',
      [id]
    );

    // Kurangi kembali stok setiap produk yang dulu dibeli
    for (let i = 0; i < detailItems.rows.length; i++) {
      const item = detailItems.rows[i];
      await client.query('SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE', [
        item.id_produk,
      ]);
      // Jika sebagian barang sudah terjual, CHECK (stok >= 0) akan menolak dan memicu ROLLBACK
      await client.query('UPDATE produk SET stok = stok - $1 WHERE id_produk = $2', [
        item.jumlah,
        item.id_produk,
      ]);
    }

    // Hapus header pembelian (detail_pembelian ikut terhapus otomatis karena ON DELETE CASCADE)
    await client.query('DELETE FROM pembelian WHERE id_pembelian = $1', [id]);

    await client.query('COMMIT');

    res.redirect(
      '/pembelian?success=' + encodeURIComponent('Pembelian berhasil dihapus dan stok disesuaikan.')
    );
  } catch (err) {
    await client.query('ROLLBACK');

    let pesan = err.message;
    if (err.code === '23514') {
      pesan = 'Pembelian tidak bisa dihapus karena sebagian stok sudah terjual (stok tidak boleh minus).';
    }

    res.redirect(
      '/pembelian?error=' + encodeURIComponent('Gagal menghapus (ROLLBACK): ' + pesan)
    );
  } finally {
    client.release();
  }
}

module.exports = {
  index,
  createForm,
  create,
  detail,
  remove,
};
