const { pool, query } = require('../config/db');
const { saveSqlLog, getSqlLog, makeTempKey } = require('../utils/sqlLogStore');

function wantsJson(req) {
  return (req.headers.accept || '').includes('application/json');
}

function parseItems(body) {
  if (Array.isArray(body.items)) return body.items;
  if (typeof body.items === 'string' && body.items.trim()) {
    try {
      const parsed = JSON.parse(body.items);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function formatPgItemError(err) {
  if (err.code === '23505') {
    return 'Produk yang sama tidak boleh duplikat dalam satu transaksi pembelian (UNIQUE constraint)';
  }
  if (err.code === '23514') {
    return 'Jumlah harus > 0 dan harga beli tidak boleh negatif (CHECK constraint)';
  }
  return err.message;
}

// GET /pembelian - Daftar riwayat pembelian
async function index(req, res, next) {
  try {
    const result = await query(
      `SELECT
         p.id_pembelian,
         p.tanggal,
         p.total,
         COUNT(dp.id_detail_pembelian)::int AS jumlah_item
       FROM pembelian p
       LEFT JOIN detail_pembelian dp ON dp.id_pembelian = p.id_pembelian
       GROUP BY p.id_pembelian
       ORDER BY p.id_pembelian DESC`
    );

    res.render('pembelian/index', {
      title: 'Riwayat Pembelian (Restock)',
      pembelianList: result.rows,
      sqlLog: getSqlLog(req.query.logKey),
    });
  } catch (err) {
    next(err);
  }
}

// GET /pembelian/tambah - Form tambah pembelian stok
async function createForm(req, res, next) {
  try {
    const produkResult = await query(
      `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
       FROM produk
       ORDER BY nama_produk ASC`
    );

    res.render('pembelian/create', {
      title: 'Tambah Pembelian (Restock)',
      produkList: produkResult.rows,
      sqlLog: getSqlLog(req.query.logKey),
    });
  } catch (err) {
    next(err);
  }
}

// POST /pembelian - Simpan transaksi pembelian (A, C, I, D + SAVEPOINT/RESTORE)
async function create(req, res) {
  const rawItems = parseItems(req.body);
  const mode = req.body.mode === 'savepoint' ? 'savepoint' : 'strict';
  const sqlSteps = [];
  const skippedItems = [];
  const validItems = [];

  if (rawItems.length === 0) {
    const msg = 'Daftar barang pembelian tidak boleh kosong.';
    if (wantsJson(req)) return res.status(400).json({ ok: false, message: msg });
    return res.redirect(`/pembelian/tambah?error=${encodeURIComponent(msg)}`);
  }

  // Urutkan berdasarkan id_produk ASC agar urutan lock FOR UPDATE konsisten (mencegah deadlock)
  const items = [...rawItems].sort((a, b) => Number(a.id_produk) - Number(b.id_produk));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    sqlSteps.push('BEGIN; -- Memulai transaksi pembelian (Isolation: READ COMMITTED)');

    const headerRes = await client.query(
      'INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian'
    );
    const idPembelian = Number(headerRes.rows[0].id_pembelian);
    sqlSteps.push(`INSERT INTO pembelian (total) VALUES (0) RETURNING id_pembelian; -- ID = ${idPembelian}`);

    let totalPembelian = 0;

    for (let i = 0; i < items.length; i += 1) {
      const spName = `sp_beli_${i + 1}`;
      const idProduk = Number(items[i].id_produk);
      const jumlah = Number(items[i].jumlah);
      const hargaBeli = Number(items[i].harga_beli);

      await client.query(`SAVEPOINT ${spName}`);
      sqlSteps.push(`SAVEPOINT ${spName};`);

      try {
        if (!Number.isInteger(idProduk) || idProduk <= 0) {
          throw new Error('ID produk tidak valid');
        }
        if (!Number.isInteger(jumlah)) {
          throw new Error('Jumlah beli harus berupa bilangan bulat');
        }
        if (!Number.isFinite(hargaBeli)) {
          throw new Error('Harga beli tidak valid');
        }

        const lockRes = await client.query(
          'SELECT id_produk, nama_produk, stok FROM produk WHERE id_produk = $1 FOR UPDATE',
          [idProduk]
        );
        sqlSteps.push(
          `SELECT id_produk, nama_produk, stok FROM produk WHERE id_produk = ${idProduk} FOR UPDATE; -- Mengunci baris produk`
        );

        if (lockRes.rowCount === 0) {
          throw new Error(`Produk ID ${idProduk} tidak ditemukan`);
        }

        const produk = lockRes.rows[0];

        // Constraint PostgreSQL menjaga jumlah > 0, harga_beli >= 0, dan UNIQUE (id_pembelian, id_produk)
        await client.query(
          `INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli)
           VALUES ($1, $2, $3, $4)`,
          [idPembelian, idProduk, jumlah, hargaBeli]
        );
        sqlSteps.push(
          `INSERT INTO detail_pembelian (id_pembelian, id_produk, jumlah, harga_beli) VALUES (${idPembelian}, ${idProduk}, ${jumlah}, ${hargaBeli});`
        );

        await client.query(
          `UPDATE produk
           SET stok = stok + $1, harga_beli = $2
           WHERE id_produk = $3`,
          [jumlah, hargaBeli, idProduk]
        );
        sqlSteps.push(
          `UPDATE produk SET stok = stok + ${jumlah}, harga_beli = ${hargaBeli} WHERE id_produk = ${idProduk}; -- Stok "${produk.nama_produk}": ${produk.stok} -> ${produk.stok + jumlah}`
        );

        totalPembelian += jumlah * hargaBeli;
        validItems.push({ id_produk: idProduk, nama_produk: produk.nama_produk, jumlah, harga_beli: hargaBeli });

        await client.query(`RELEASE SAVEPOINT ${spName}`);
        sqlSteps.push(`RELEASE SAVEPOINT ${spName}; -- Baris "${produk.nama_produk}" valid`);
      } catch (itemErr) {
        const alasan = formatPgItemError(itemErr);
        if (mode === 'savepoint') {
          await client.query(`ROLLBACK TO SAVEPOINT ${spName}`);
          sqlSteps.push(`ROLLBACK TO SAVEPOINT ${spName}; -- RESTORE item gagal: ${alasan}`);
          skippedItems.push({ id_produk: idProduk || '-', jumlah, alasan });
        } else {
          sqlSteps.push(`-- GAGAL di ${spName} (Mode Strict): ${alasan}`);
          throw new Error(alasan);
        }
      }
    }

    if (validItems.length === 0) {
      throw new Error('Tidak ada baris barang valid yang berhasil diproses.');
    }

    await client.query(
      'UPDATE pembelian SET total = $1 WHERE id_pembelian = $2',
      [totalPembelian, idPembelian]
    );
    sqlSteps.push(`UPDATE pembelian SET total = ${totalPembelian} WHERE id_pembelian = ${idPembelian};`);

    await client.query('COMMIT');
    sqlSteps.push('COMMIT; -- Transaksi pembelian disimpan permanen (Durability)');

    saveSqlLog(`pembelian:${idPembelian}`, {
      status: 'COMMIT',
      mode,
      steps: sqlSteps,
      skippedItems,
    });

    const successMsg = `Pembelian #${idPembelian} berhasil disimpan (${validItems.length} item, stok diperbarui).`;
    const warningMsg =
      skippedItems.length > 0
        ? `${skippedItems.length} item gagal telah di-restore menggunakan ROLLBACK TO SAVEPOINT.`
        : '';

    if (wantsJson(req)) {
      return res.status(201).json({
        ok: true,
        id_pembelian: idPembelian,
        total: totalPembelian,
        validItems,
        skippedItems,
        sqlSteps,
      });
    }

    const params = new URLSearchParams({ success: successMsg });
    if (warningMsg) params.set('warning', warningMsg);
    return res.redirect(`/pembelian/${idPembelian}?${params.toString()}`);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.error('Error saat ROLLBACK pembelian:', rbErr.message);
    }

    const errorMsg = err.message || 'Gagal memproses transaksi pembelian.';
    sqlSteps.push(`ROLLBACK; -- Seluruh transaksi dibatalkan (Atomicity): ${errorMsg}`);

    const logKey = makeTempKey('pembelian_err');
    saveSqlLog(logKey, {
      status: 'ROLLBACK',
      mode,
      steps: sqlSteps,
      skippedItems,
    });

    if (wantsJson(req)) {
      return res.status(400).json({ ok: false, message: errorMsg, sqlSteps });
    }

    return res.redirect(
      `/pembelian/tambah?logKey=${encodeURIComponent(logKey)}&error=${encodeURIComponent(
        `Transaksi dibatalkan (ROLLBACK): ${errorMsg}`
      )}`
    );
  } finally {
    client.release();
  }
}

// GET /pembelian/:id - Detail pembelian (subtotal dihitung di query SELECT agar tabel tetap 3NF)
async function detail(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.redirect('/pembelian?error=' + encodeURIComponent('ID pembelian tidak valid.'));
    }

    const headerRes = await query(
      'SELECT id_pembelian, tanggal, total FROM pembelian WHERE id_pembelian = $1',
      [id]
    );
    if (headerRes.rowCount === 0) {
      return res.redirect('/pembelian?error=' + encodeURIComponent('Transaksi pembelian tidak ditemukan.'));
    }

    const itemsRes = await query(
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

    return res.render('pembelian/detail', {
      title: `Detail Pembelian #${id}`,
      pembelian: headerRes.rows[0],
      items: itemsRes.rows,
      sqlLog: getSqlLog(`pembelian:${id}`),
    });
  } catch (err) {
    return next(err);
  }
}

// DELETE /pembelian/:id - Hapus pembelian & kurangi kembali stok (A, C, I, D)
async function remove(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    const msg = 'ID pembelian tidak valid.';
    if (wantsJson(req)) return res.status(400).json({ ok: false, message: msg });
    return res.redirect(`/pembelian?error=${encodeURIComponent(msg)}`);
  }

  const sqlSteps = [];
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    sqlSteps.push('BEGIN; -- Memulai transaksi pembatalan pembelian');

    const headerRes = await client.query(
      'SELECT id_pembelian, total FROM pembelian WHERE id_pembelian = $1 FOR UPDATE',
      [id]
    );
    sqlSteps.push(`SELECT id_pembelian, total FROM pembelian WHERE id_pembelian = ${id} FOR UPDATE; -- Mengunci transaksi pembelian`);

    if (headerRes.rowCount === 0) {
      throw new Error(`Pembelian #${id} tidak ditemukan atau sudah dihapus.`);
    }

    const detailRes = await client.query(
      `SELECT dp.id_produk, p.nama_produk, dp.jumlah
       FROM detail_pembelian dp
       JOIN produk p ON p.id_produk = dp.id_produk
       WHERE dp.id_pembelian = $1
       ORDER BY dp.id_produk ASC`,
      [id]
    );

    for (const item of detailRes.rows) {
      const prodRes = await client.query(
        'SELECT id_produk, nama_produk, stok FROM produk WHERE id_produk = $1 FOR UPDATE',
        [item.id_produk]
      );
      const stokSaatIni = prodRes.rows[0].stok;
      sqlSteps.push(
        `SELECT id_produk, stok FROM produk WHERE id_produk = ${item.id_produk} FOR UPDATE; -- Stok "${item.nama_produk}" saat ini: ${stokSaatIni}`
      );

      // Jika stok tidak cukup untuk dikurangi (sebagian barang sudah terjual), CHECK (stok >= 0) akan menolak & memicu ROLLBACK
      await client.query(
        'UPDATE produk SET stok = stok - $1 WHERE id_produk = $2',
        [item.jumlah, item.id_produk]
      );
      sqlSteps.push(
        `UPDATE produk SET stok = stok - ${item.jumlah} WHERE id_produk = ${item.id_produk}; -- Stok "${item.nama_produk}": ${stokSaatIni} -> ${stokSaatIni - item.jumlah}`
      );
    }

    await client.query('DELETE FROM pembelian WHERE id_pembelian = $1', [id]);
    sqlSteps.push(`DELETE FROM pembelian WHERE id_pembelian = ${id}; -- Detail ikut terhapus (ON DELETE CASCADE)`);

    await client.query('COMMIT');
    sqlSteps.push('COMMIT; -- Pembelian dihapus & stok berhasil disesuaikan kembali');

    const logKey = makeTempKey('pembelian_del');
    saveSqlLog(logKey, { status: 'COMMIT', mode: 'strict', steps: sqlSteps });

    if (wantsJson(req)) {
      return res.json({ ok: true, message: `Pembelian #${id} berhasil dihapus.`, sqlSteps });
    }

    return res.redirect(
      `/pembelian?logKey=${encodeURIComponent(logKey)}&success=${encodeURIComponent(
        `Pembelian #${id} berhasil dihapus dan stok dikembalikan.`
      )}`
    );
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.error('Error saat ROLLBACK hapus pembelian:', rbErr.message);
    }

    const errorMsg =
      err.code === '23514'
        ? 'Pembelian tidak dapat dihapus karena sebagian stok barang sudah terjual sehingga stok akan menjadi negatif (CHECK stok >= 0).'
        : err.message;

    sqlSteps.push(`ROLLBACK; -- Pembatalan gagal & seluruh perubahan dikembalikan (Atomicity & Consistency): ${errorMsg}`);

    const logKey = makeTempKey('pembelian_del_err');
    saveSqlLog(logKey, { status: 'ROLLBACK', mode: 'strict', steps: sqlSteps });

    if (wantsJson(req)) {
      return res.status(400).json({ ok: false, message: errorMsg, sqlSteps });
    }

    return res.redirect(
      `/pembelian?logKey=${encodeURIComponent(logKey)}&error=${encodeURIComponent(
        `Gagal menghapus pembelian (ROLLBACK): ${errorMsg}`
      )}`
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
