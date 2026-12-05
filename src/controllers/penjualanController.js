const pool = require('../config/db');

// GET /penjualan - Menampilkan halaman Kasir (daftar produk & keranjang)
async function halamanKasir(req, res) {
  try {
    const produk = await pool.query('SELECT * FROM produk ORDER BY nama_produk ASC');

    res.render('penjualan/kasir', {
      produkList: produk.rows,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// GET /penjualan/riwayat - Menampilkan halaman khusus riwayat penjualan
async function riwayatPenjualan(req, res) {
  try {
    const riwayat = await pool.query('SELECT * FROM penjualan ORDER BY id_penjualan DESC');
    const semuaDetail = await pool.query('SELECT id_penjualan FROM detail_penjualan');

    // Hitung jumlah item dan kembalian (3NF) untuk setiap penjualan secara manual (tanpa JOIN)
    for (let i = 0; i < riwayat.rows.length; i++) {
      let jumlahItem = 0;

      for (let j = 0; j < semuaDetail.rows.length; j++) {
        if (semuaDetail.rows[j].id_penjualan === riwayat.rows[i].id_penjualan) {
          jumlahItem = jumlahItem + 1;
        }
      }

      riwayat.rows[i].jumlah_item = jumlahItem;
      riwayat.rows[i].kembalian =
        Number(riwayat.rows[i].pembayaran) - Number(riwayat.rows[i].total);
    }

    res.render('penjualan/riwayat', {
      penjualanList: riwayat.rows,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// POST /penjualan - Memproses transaksi kasir menggunakan ACID (BEGIN - COMMIT / ROLLBACK)
async function tambahPenjualan(req, res) {
  // Ambil input dari baris-baris form HTML (bisa berupa 1 nilai string atau array)
  const daftarId = Array.isArray(req.body.id_produk) ? req.body.id_produk : [req.body.id_produk];
  const daftarJumlah = Array.isArray(req.body.jumlah) ? req.body.jumlah : [req.body.jumlah];
  const pembayaran = Number(req.body.pembayaran);

  // Kumpulkan hanya baris yang produknya dipilih
  const items = [];
  for (let i = 0; i < daftarId.length; i++) {
    if (daftarId[i] && daftarId[i] !== '') {
      items.push({
        id_produk: Number(daftarId[i]),
        jumlah: Number(daftarJumlah[i]),
      });
    }
  }

  if (items.length === 0) {
    return res.redirect('/penjualan?error=' + encodeURIComponent('Pilih minimal 1 produk yang dijual.'));
  }

  if (Number.isNaN(pembayaran) || pembayaran < 0) {
    return res.redirect('/penjualan?error=' + encodeURIComponent('Nominal pembayaran tidak valid.'));
  }

  // Urutkan berdasarkan id_produk ASC agar penguncian FOR UPDATE konsisten (cegah deadlock)
  items.sort(function (a, b) {
    return a.id_produk - b.id_produk;
  });

  const client = await pool.connect();

  try {
    // 1. Mulai transaksi
    await client.query('BEGIN');

    // 2. Buat header penjualan awal (total sementara 0 untuk mendapatkan id_penjualan)
    const hasilHeader = await client.query(
      'INSERT INTO penjualan (total, pembayaran) VALUES (0, $1) RETURNING id_penjualan',
      [pembayaran]
    );
    const idPenjualan = hasilHeader.rows[0].id_penjualan;

    let totalBelanja = 0;

    // 3. Proses setiap barang yang dijual
    for (let i = 0; i < items.length; i++) {
      const idProduk = items[i].id_produk;
      const jumlah = items[i].jumlah;

      if (!idProduk || jumlah <= 0) {
        throw new Error('Jumlah barang harus lebih dari 0.');
      }

      // Kunci baris produk agar tidak bentrok dengan transaksi paralel (Isolation)
      const hasilProduk = await client.query(
        'SELECT id_produk, nama_produk, harga_jual, stok FROM produk WHERE id_produk = $1 FOR UPDATE',
        [idProduk]
      );

      if (hasilProduk.rows.length === 0) {
        throw new Error('Produk tidak ditemukan.');
      }

      const produk = hasilProduk.rows[0];

      // Cek kecukupan stok
      if (produk.stok < jumlah) {
        throw new Error(
          'Stok "' + produk.nama_produk + '" tidak cukup (sisa: ' + produk.stok + ', diminta: ' + jumlah + ').'
        );
      }

      // Kurangi stok produk
      await client.query('UPDATE produk SET stok = stok - $1 WHERE id_produk = $2', [
        jumlah,
        idProduk,
      ]);

      // Simpan detail penjualan dengan harga historis saat ini (tanpa subtotal -> 3NF)
      const hargaJual = Number(produk.harga_jual);
      await client.query(
        'INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga) VALUES ($1, $2, $3, $4)',
        [idPenjualan, idProduk, jumlah, hargaJual]
      );

      totalBelanja = totalBelanja + hargaJual * jumlah;
    }

    // 4. Update total penjualan (PostgreSQL mengecek CHECK pembayaran >= total)
    await client.query('UPDATE penjualan SET total = $1 WHERE id_penjualan = $2', [
      totalBelanja,
      idPenjualan,
    ]);

    // 5. Simpan seluruh perubahan secara permanen (Durability)
    await client.query('COMMIT');

    res.redirect(
      '/penjualan/' +
        idPenjualan +
        '?success=' +
        encodeURIComponent('Transaksi penjualan berhasil disimpan.')
    );
  } catch (err) {
    // Jika terjadi error (stok kurang, uang kurang, dll), batalkan semua perubahan (Atomicity)
    await client.query('ROLLBACK');

    let pesan = err.message;
    if (err.code === '23505') {
      pesan = 'Produk yang sama tidak boleh dipilih dua kali dalam satu nota.';
    } else if (err.code === '23514' && err.constraint === 'chk_pembayaran_cukup') {
      pesan = 'Uang pembayaran kurang dari total belanja.';
    } else if (err.code === '23514') {
      pesan = 'Data transaksi melanggar aturan batas nilai (CHECK constraint).';
    }

    res.redirect(
      '/penjualan?error=' + encodeURIComponent('Transaksi dibatalkan (ROLLBACK): ' + pesan)
    );
  } finally {
    client.release();
  }
}

// GET /penjualan/:id - Menampilkan detail / struk penjualan
async function detailPenjualan(req, res) {
  try {
    const id = Number(req.params.id);
    const header = await pool.query('SELECT * FROM penjualan WHERE id_penjualan = $1', [id]);

    if (header.rows.length === 0) {
      return res.redirect(
        '/penjualan/riwayat?error=' + encodeURIComponent('Penjualan tidak ditemukan.')
      );
    }

    // Hitung kembalian secara manual agar tabel penjualan tetap 3NF
    header.rows[0].kembalian =
      Number(header.rows[0].pembayaran) - Number(header.rows[0].total);

    // Ambil detail penjualan dan daftar produk secara terpisah (tanpa JOIN)
    const items = await pool.query(
      'SELECT * FROM detail_penjualan WHERE id_penjualan = $1 ORDER BY id_detail ASC',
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
      items.rows[i].subtotal = Number(items.rows[i].jumlah) * Number(items.rows[i].harga);
    }

    res.render('penjualan/detail', {
      penjualan: header.rows[0],
      items: items.rows,
      success: req.query.success || '',
      error: req.query.error || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Terjadi kesalahan: ' + err.message);
  }
}

// DELETE /penjualan/:id - Menghapus penjualan & mengembalikan stok secara atomik
async function hapusPenjualan(req, res) {
  const id = Number(req.params.id);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Kunci header penjualan agar tidak dihapus dua kali secara bersamaan
    const header = await client.query(
      'SELECT id_penjualan FROM penjualan WHERE id_penjualan = $1 FOR UPDATE',
      [id]
    );
    if (header.rows.length === 0) {
      throw new Error('Data penjualan tidak ditemukan.');
    }

    const detailItems = await client.query(
      'SELECT id_produk, jumlah FROM detail_penjualan WHERE id_penjualan = $1 ORDER BY id_produk ASC',
      [id]
    );

    // Kembalikan stok setiap barang yang terjual
    for (let i = 0; i < detailItems.rows.length; i++) {
      const item = detailItems.rows[i];
      await client.query('SELECT stok FROM produk WHERE id_produk = $1 FOR UPDATE', [
        item.id_produk,
      ]);
      await client.query('UPDATE produk SET stok = stok + $1 WHERE id_produk = $2', [
        item.jumlah,
        item.id_produk,
      ]);
    }

    // Hapus penjualan (detail_penjualan otomatis terhapus via ON DELETE CASCADE)
    await client.query('DELETE FROM penjualan WHERE id_penjualan = $1', [id]);

    await client.query('COMMIT');

    res.redirect(
      '/penjualan/riwayat?success=' +
        encodeURIComponent('Penjualan berhasil dihapus dan stok dikembalikan.')
    );
  } catch (err) {
    await client.query('ROLLBACK');
    res.redirect(
      '/penjualan/riwayat?error=' + encodeURIComponent('Gagal menghapus (ROLLBACK): ' + err.message)
    );
  } finally {
    client.release();
  }
}

module.exports = {
  halamanKasir,
  riwayatPenjualan,
  tambahPenjualan,
  detailPenjualan,
  hapusPenjualan,
};
