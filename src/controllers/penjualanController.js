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

function formatPgError(err, context = {}) {
  if (err.code === '23505') {
    return 'Produk yang sama tidak boleh duplikat dalam satu nota penjualan (UNIQUE constraint)';
  }
  if (err.code === '23514') {
    if (err.constraint === 'chk_pembayaran_cukup') {
      return `Uang pembayaran (${context.pembayaran}) kurang dari total belanja (${context.totalBelanja}) [CHECK constraint chk_pembayaran_cukup]`;
    }
    if (err.constraint === 'produk_stok_check') {
      return 'Stok produk tidak mencukupi (CHECK constraint stok >= 0)';
    }
    return 'Nilai input melanggar aturan CHECK constraint PostgreSQL';
  }
  return err.message;
}

// GET /penjualan/kasir - Halaman Kasir POS (khusus kasir/penjual)
async function kasir(req, res, next) {
  try {
    const q = (req.query.q || '').trim();
    const produkResult = q
      ? await query(
          `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
           FROM produk
           WHERE nama_produk ILIKE $1
           ORDER BY nama_produk ASC`,
          [`%${q}%`]
        )
      : await query(
          `SELECT id_produk, nama_produk, harga_beli, harga_jual, stok
           FROM produk
           ORDER BY nama_produk ASC`
        );

    res.render('penjualan/kasir', {
      title: 'Kasir (Penjualan)',
      produkList: produkResult.rows,
      q,
      sqlLog: getSqlLog(req.query.logKey),
    });
  } catch (err) {
    next(err);
  }
}

// POST /penjualan - Checkout Kasir (A, C, I, D + SAVEPOINT/RESTORE)
async function create(req, res) {
  const rawItems = parseItems(req.body);
  const pembayaran = Number(req.body.pembayaran);
  const mode = req.body.mode === 'savepoint' ? 'savepoint' : 'strict';
  const sqlSteps = [];
  const skippedItems = [];
  const validItems = [];

  if (rawItems.length === 0) {
    const msg = 'Keranjang belanja tidak boleh kosong.';
    if (wantsJson(req)) return res.status(400).json({ ok: false, message: msg });
    return res.redirect(`/penjualan/kasir?error=${encodeURIComponent(msg)}`);
  }

  if (!Number.isFinite(pembayaran)) {
    const msg = 'Nominal pembayaran tidak valid.';
    if (wantsJson(req)) return res.status(400).json({ ok: false, message: msg });
    return res.redirect(`/penjualan/kasir?error=${encodeURIComponent(msg)}`);
  }

  // Urutkan berdasarkan id_produk ASC agar penguncian FOR UPDATE konsisten (mencegah deadlock)
  const items = [...rawItems].sort((a, b) => Number(a.id_produk) - Number(b.id_produk));

  const client = await pool.connect();
  let totalBelanja = 0;

  try {
    await client.query('BEGIN');
    sqlSteps.push('BEGIN; -- Memulai transaksi penjualan (Isolation: READ COMMITTED)');

    const headerRes = await client.query(
      'INSERT INTO penjualan (total, pembayaran) VALUES (0, $1) RETURNING id_penjualan',
      [pembayaran]
    );
    const idPenjualan = Number(headerRes.rows[0].id_penjualan);
    sqlSteps.push(
      `INSERT INTO penjualan (total, pembayaran) VALUES (0, ${pembayaran}) RETURNING id_penjualan; -- ID = ${idPenjualan}`
    );

    for (let i = 0; i < items.length; i += 1) {
      const spName = `sp_item_${i + 1}`;
      const idProduk = Number(items[i].id_produk);
      const jumlah = Number(items[i].jumlah);

      await client.query(`SAVEPOINT ${spName}`);
      sqlSteps.push(`SAVEPOINT ${spName};`);

      try {
        if (!Number.isInteger(idProduk) || idProduk <= 0) {
          throw new Error('ID produk tidak valid');
        }
        if (!Number.isInteger(jumlah) || jumlah <= 0) {
          throw new Error('Jumlah barang harus lebih dari 0');
        }

        const lockRes = await client.query(
          `SELECT id_produk, nama_produk, harga_jual, stok
           FROM produk
           WHERE id_produk = $1
           FOR UPDATE`,
          [idProduk]
        );
        sqlSteps.push(
          `SELECT id_produk, nama_produk, harga_jual, stok FROM produk WHERE id_produk = ${idProduk} FOR UPDATE; -- Mengunci baris produk`
        );

        if (lockRes.rowCount === 0) {
          throw new Error(`Produk ID ${idProduk} tidak ditemukan`);
        }

        const produk = lockRes.rows[0];
        if (produk.stok < jumlah) {
          throw new Error(
            `Stok "${produk.nama_produk}" tidak mencukupi (tersedia: ${produk.stok}, diminta: ${jumlah})`
          );
        }

        await client.query(
          'UPDATE produk SET stok = stok - $1 WHERE id_produk = $2',
          [jumlah, idProduk]
        );
        sqlSteps.push(
          `UPDATE produk SET stok = stok - ${jumlah} WHERE id_produk = ${idProduk}; -- Stok "${produk.nama_produk}": ${produk.stok} -> ${produk.stok - jumlah}`
        );

        const hargaJual = Number(produk.harga_jual);
        await client.query(
          `INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga)
           VALUES ($1, $2, $3, $4)`,
          [idPenjualan, idProduk, jumlah, hargaJual]
        );
        sqlSteps.push(
          `INSERT INTO detail_penjualan (id_penjualan, id_produk, jumlah, harga) VALUES (${idPenjualan}, ${idProduk}, ${jumlah}, ${hargaJual});`
        );

        totalBelanja += hargaJual * jumlah;
        validItems.push({
          id_produk: idProduk,
          nama_produk: produk.nama_produk,
          jumlah,
          harga: hargaJual,
        });

        await client.query(`RELEASE SAVEPOINT ${spName}`);
        sqlSteps.push(`RELEASE SAVEPOINT ${spName}; -- Item "${produk.nama_produk}" valid`);
      } catch (itemErr) {
        const alasan = formatPgError(itemErr);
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
      throw new Error('Tidak ada item valid yang berhasil diproses.');
    }

    // PostgreSQL juga memvalidasi CHECK (pembayaran >= total) melalui constraint chk_pembayaran_cukup
    await client.query(
      'UPDATE penjualan SET total = $1 WHERE id_penjualan = $2',
      [totalBelanja, idPenjualan]
    );
    sqlSteps.push(`UPDATE penjualan SET total = ${totalBelanja} WHERE id_penjualan = ${idPenjualan};`);

    await client.query('COMMIT');
    sqlSteps.push('COMMIT; -- Transaksi penjualan disimpan permanen (Durability)');

    saveSqlLog(`penjualan:${idPenjualan}`, {
      status: 'COMMIT',
      mode,
      steps: sqlSteps,
      skippedItems,
    });

    const successMsg = `Transaksi penjualan #${idPenjualan} berhasil disimpan (${validItems.length} item).`;
    const warningMsg =
      skippedItems.length > 0
        ? `${skippedItems.length} item gagal telah di-restore lewat ROLLBACK TO SAVEPOINT; item lain tetap COMMIT.`
        : '';

    if (wantsJson(req)) {
      return res.status(201).json({
        ok: true,
        id_penjualan: idPenjualan,
        total: totalBelanja,
        pembayaran,
        kembalian: pembayaran - totalBelanja,
        validItems,
        skippedItems,
        sqlSteps,
      });
    }

    const params = new URLSearchParams({ success: successMsg });
    if (warningMsg) params.set('warning', warningMsg);
    return res.redirect(`/penjualan/${idPenjualan}?${params.toString()}`);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.error('Error saat ROLLBACK penjualan:', rbErr.message);
    }

    const errorMsg = formatPgError(err, { pembayaran, totalBelanja });
    sqlSteps.push(`ROLLBACK; -- Seluruh transaksi dibatalkan (Atomicity): ${errorMsg}`);

    const logKey = makeTempKey('penjualan_err');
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
      `/penjualan/kasir?logKey=${encodeURIComponent(logKey)}&error=${encodeURIComponent(
        `Transaksi dibatalkan (ROLLBACK): ${errorMsg}`
      )}`
    );
  } finally {
    client.release();
  }
}

// GET /penjualan - Riwayat transaksi penjualan (kembalian dihitung di query SELECT agar tabel tetap 3NF)
async function index(req, res, next) {
  try {
    const result = await query(
      `SELECT
         p.id_penjualan,
         p.tanggal,
         p.total,
         p.pembayaran,
         (p.pembayaran - p.total) AS kembalian,
         COUNT(dp.id_detail)::int AS jumlah_item
       FROM penjualan p
       LEFT JOIN detail_penjualan dp ON dp.id_penjualan = p.id_penjualan
       GROUP BY p.id_penjualan, p.tanggal, p.total, p.pembayaran
       ORDER BY p.id_penjualan DESC`
    );

    res.render('penjualan/index', {
      title: 'Riwayat Penjualan',
      penjualanList: result.rows,
      sqlLog: getSqlLog(req.query.logKey),
    });
  } catch (err) {
    next(err);
  }
}

// GET /penjualan/:id - Detail & struk penjualan (kembalian & subtotal dihitung di query SELECT)
async function detail(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.redirect('/penjualan?error=' + encodeURIComponent('ID penjualan tidak valid.'));
    }

    const headerRes = await query(
      `SELECT
         id_penjualan,
         tanggal,
         total,
         pembayaran,
         (pembayaran - total) AS kembalian
       FROM penjualan
       WHERE id_penjualan = $1`,
      [id]
    );
    if (headerRes.rowCount === 0) {
      return res.redirect('/penjualan?error=' + encodeURIComponent('Transaksi penjualan tidak ditemukan.'));
    }

    const itemsRes = await query(
      `SELECT
         dp.id_detail,
         dp.id_produk,
         p.nama_produk,
         dp.jumlah,
         dp.harga,
         (dp.jumlah * dp.harga) AS subtotal
       FROM detail_penjualan dp
       JOIN produk p ON p.id_produk = dp.id_produk
       WHERE dp.id_penjualan = $1
       ORDER BY dp.id_detail ASC`,
      [id]
    );

    return res.render('penjualan/detail', {
      title: `Struk Penjualan #${id}`,
      penjualan: headerRes.rows[0],
      items: itemsRes.rows,
      sqlLog: getSqlLog(`penjualan:${id}`),
    });
  } catch (err) {
    return next(err);
  }
}

// DELETE /penjualan/:id - Batalkan/hapus penjualan & kembalikan stok secara atomik (A, C, I, D)
async function remove(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    const msg = 'ID penjualan tidak valid.';
    if (wantsJson(req)) return res.status(400).json({ ok: false, message: msg });
    return res.redirect(`/penjualan?error=${encodeURIComponent(msg)}`);
  }

  const sqlSteps = [];
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    sqlSteps.push('BEGIN; -- Memulai transaksi pembatalan penjualan');

    const headerRes = await client.query(
      'SELECT id_penjualan, total FROM penjualan WHERE id_penjualan = $1 FOR UPDATE',
      [id]
    );
    sqlSteps.push(`SELECT id_penjualan, total FROM penjualan WHERE id_penjualan = ${id} FOR UPDATE; -- Mengunci transaksi penjualan`);

    if (headerRes.rowCount === 0) {
      throw new Error(`Penjualan #${id} tidak ditemukan atau sudah dihapus.`);
    }

    const detailRes = await client.query(
      `SELECT dp.id_produk, p.nama_produk, dp.jumlah
       FROM detail_penjualan dp
       JOIN produk p ON p.id_produk = dp.id_produk
       WHERE dp.id_penjualan = $1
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

      await client.query(
        'UPDATE produk SET stok = stok + $1 WHERE id_produk = $2',
        [item.jumlah, item.id_produk]
      );
      sqlSteps.push(
        `UPDATE produk SET stok = stok + ${item.jumlah} WHERE id_produk = ${item.id_produk}; -- Stok "${item.nama_produk}": ${stokSaatIni} -> ${stokSaatIni + item.jumlah}`
      );
    }

    await client.query('DELETE FROM penjualan WHERE id_penjualan = $1', [id]);
    sqlSteps.push(`DELETE FROM penjualan WHERE id_penjualan = ${id}; -- Detail ikut terhapus (ON DELETE CASCADE)`);

    await client.query('COMMIT');
    sqlSteps.push('COMMIT; -- Penjualan dibatalkan & seluruh stok telah dikembalikan');

    const logKey = makeTempKey('penjualan_del');
    saveSqlLog(logKey, { status: 'COMMIT', mode: 'strict', steps: sqlSteps });

    if (wantsJson(req)) {
      return res.json({ ok: true, message: `Penjualan #${id} dibatalkan dan stok dikembalikan.`, sqlSteps });
    }

    return res.redirect(
      `/penjualan?logKey=${encodeURIComponent(logKey)}&success=${encodeURIComponent(
        `Penjualan #${id} berhasil dihapus dan stok produk telah dikembalikan.`
      )}`
    );
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      console.error('Error saat ROLLBACK hapus penjualan:', rbErr.message);
    }

    sqlSteps.push(`ROLLBACK; -- Pembatalan gagal: ${err.message}`);
    const logKey = makeTempKey('penjualan_del_err');
    saveSqlLog(logKey, { status: 'ROLLBACK', mode: 'strict', steps: sqlSteps });

    if (wantsJson(req)) {
      return res.status(400).json({ ok: false, message: err.message, sqlSteps });
    }

    return res.redirect(
      `/penjualan?logKey=${encodeURIComponent(logKey)}&error=${encodeURIComponent(
        `Gagal menghapus penjualan (ROLLBACK): ${err.message}`
      )}`
    );
  } finally {
    client.release();
  }
}

module.exports = {
  kasir,
  create,
  index,
  detail,
  remove,
};
