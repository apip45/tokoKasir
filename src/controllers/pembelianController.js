const pool = require('../config/db');

// GET /pembelian - Menampilkan form restock & riwayat pembelian
async function halamanPembelian(req, res) {
  try {
    const produk = await pool.query('SELECT * FROM produk ORDER BY nama_produk ASC');
    const riwayat = await pool.query('SELECT * FROM pembelian ORDER BY id_pembelian DESC');
    const semuaDetail = await pool.query('SELECT id_pembelian FROM detail_pembelian');

    // Hitung jumlah item untuk setiap pembelian secara manual (tanpa JOIN)
    for (let i = 0; i < riwayat.rows.length; i++) {
      let jumlahItem = 0;

      for (let j = 0; j < semuaDetail.rows.length; j++) {
        if (semuaDetail.rows[j].id_pembelian === riwayat.rows[i].id_pembelian) {
          jumlahItem = jumlahItem + 1;
        }
      }

      riwayat.rows[i].jumlah_item = jumlahItem;
    }

    res.render('pembelian/index', {
      produkList: produk.rows,
      pembelianList: riwayat.rows,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// POST /pembelian - Menyimpan pembelian baru menggunakan transaksi ACID (BEGIN - COMMIT / ROLLBACK)
async function tambahPembelian(req, res) {
  // Ambil input dari baris-baris form HTML (bisa berupa 1 nilai string atau array)
  const daftarId = Array.isArray(req.body.id_produk) ? req.body.id_produk : [req.body.id_produk];
  const daftarJumlah = Array.isArray(req.body.jumlah) ? req.body.jumlah : [req.body.jumlah];
  const daftarHarga = Array.isArray(req.body.harga_beli)
    ? req.body.harga_beli
    : [req.body.harga_beli];

  // Kumpulkan hanya baris yang produknya dipilih
  const items = [];
  for (let i = 0; i < daftarId.length; i++) {
    if (daftarId[i] && daftarId[i] !== '') {
      items.push({
        id_produk: Number(daftarId[i]),
        jumlah: Number(daftarJumlah[i]),
        harga_beli_input: daftarHarga[i],
      });
    }
  }

  if (items.length === 0) {
    return res.redirect('/pembelian?error=' + encodeURIComponent('Pilih minimal 1 produk yang dibeli.'));
  }

  // Urutkan berdasarkan id_produk ASC agar urutan lock FOR UPDATE konsisten (cegah deadlock)
  items.sort(function (a, b) {
    return a.id_produk - b.id_produk;
  });

  const client = await pool.connect();

  try {
    // 1. Mulai transaksi
    await client.query('BEGIN');

    // 2. Buat header pembelian awal (total 0 dulu untuk mendapatkan id_pembelian)
    const hasilHeader = await client.query(
      'INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian'
    );
    const idPembelian = hasilHeader.rows[0].id_pembelian;

    let totalPembelian = 0;

    // 3. Proses setiap barang yang dibeli
    for (let i = 0; i < items.length; i++) {
      const idProduk = items[i].id_produk;
      const jumlah = items[i].jumlah;

      if (!idProduk || jumlah <= 0) {
        throw new Error('Produk tidak valid atau jumlah harus lebih dari 0.');
      }

      // Kunci baris produk selama transaksi berlangsung (Isolation)
      const cekProduk = await client.query(
        'SELECT id_produk, nama_produk, harga_beli FROM produk WHERE id_produk = $1 FOR UPDATE',
        [idProduk]
      );
      if (cekProduk.rows.length === 0) {
        throw new Error('Produk tidak ditemukan.');
      }

      // Jika harga beli tidak diisi di form, otomatis pakai harga beli terakhir dari tabel produk
      let hargaBeli;
      if (items[i].harga_beli_input === undefined || items[i].harga_beli_input === '') {
        hargaBeli = Number(cekProduk.rows[0].harga_beli);
      } else {
        hargaBeli = Number(items[i].harga_beli_input);
      }

      if (Number.isNaN(hargaBeli) || hargaBeli < 0) {
        throw new Error('Harga beli tidak boleh negatif.');
      }

      // Simpan detail pembelian (tanpa kolom subtotal agar memenuhi 3NF)
      await client.query(
        'INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli) VALUES ($1, $2, $3, $4)',
        [idPembelian, idProduk, jumlah, hargaBeli]
      );

      // Tambah stok dan perbarui harga beli terbaru di tabel produk
      await client.query(
        'UPDATE produk SET stok = stok + $1, harga_beli = $2 WHERE id_produk = $3',
        [jumlah, hargaBeli, idProduk]
      );

      totalPembelian = totalPembelian + jumlah * hargaBeli;
    }

    // 4. Perbarui total pembelian sebenarnya
    await client.query('UPDATE pembelian SET total = $1 WHERE id_pembelian = $2', [
      totalPembelian,
      idPembelian,
    ]);

    // 5. Sahkan perubahan secara permanen (Durability)
    await client.query('COMMIT');

    res.redirect(
      '/pembelian/' +
        idPembelian +
        '?success=' +
        encodeURIComponent('Pembelian berhasil disimpan dan stok bertambah.')
    );
  } catch (err) {
    // Jika terjadi error di langkah mana pun, batalkan seluruh transaksi (Atomicity)
    await client.query('ROLLBACK');

    let pesan = err.message;
    if (err.code === '23505') {
      pesan = 'Produk yang sama tidak boleh dipilih dua kali dalam satu pembelian.';
    } else if (err.code === '23514') {
      pesan = 'Jumlah harus lebih dari 0 dan harga beli tidak boleh negatif.';
    }

    res.redirect(
      '/pembelian?error=' + encodeURIComponent('Transaksi dibatalkan (ROLLBACK): ' + pesan)
    );
  } finally {
    client.release();
  }
}

// GET /pembelian/:id - Menampilkan detail 1 transaksi pembelian
async function detailPembelian(req, res) {
  try {
    const id = Number(req.params.id);
    const header = await pool.query('SELECT * FROM pembelian WHERE id_pembelian = $1', [id]);

    if (header.rows.length === 0) {
      return res.redirect('/pembelian?error=' + encodeURIComponent('Pembelian tidak ditemukan.'));
    }

    // Ambil detail pembelian dan daftar produk secara terpisah (tanpa JOIN)
    const items = await pool.query(
      'SELECT * FROM detail_pembelian WHERE id_pembelian = $1 ORDER BY id_detail_pembelian ASC',
      [id]
    );
    const semuaProduk = await pool.query('SELECT id_produk, nama_produk FROM produk');

    // Pasangkan nama_produk dan hitung subtotal secara manual di JavaScript (tetap 3NF)
    for (let i = 0; i < items.rows.length; i++) {
      let namaProduk = '-';

      for (let j = 0; j < semuaProduk.rows.length; j++) {
        if (semuaProduk.rows[j].id_produk === items.rows[i].id_produk) {
          namaProduk = semuaProduk.rows[j].nama_produk;
          break;
        }
      }

      items.rows[i].nama_produk = namaProduk;
      items.rows[i].subtotal = Number(items.rows[i].jumlah) * Number(items.rows[i].harga_beli);
    }

    res.render('pembelian/detail', {
      pembelian: header.rows[0],
      items: items.rows,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// DELETE /pembelian/:id - Menghapus pembelian & mengurangi stok balik secara atomik
async function hapusPembelian(req, res) {
  const id = Number(req.params.id);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Kunci header pembelian agar tidak dihapus dua kali secara bersamaan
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

    // Kurangi kembali stok setiap produk yang pernah dibeli
    for (let i = 0; i < detailItems.rows.length; i++) {
      const item = detailItems.rows[i];
      await client.query('SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE', [
        item.id_produk,
      ]);
      // Jika barang sudah terlanjur terjual, CHECK (stok >= 0) akan menolak & memicu ROLLBACK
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
  halamanPembelian,
  tambahPembelian,
  detailPembelian,
  hapusPembelian,
};
