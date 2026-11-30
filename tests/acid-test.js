const assert = require('assert');
const { Pool } = require('pg');
const app = require('../server');
const { pool } = require('../src/config/db');

async function jsonPost(baseUrl, path, payload) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function jsonDelete(baseUrl, path) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function getStok(idProduk) {
  const res = await pool.query('SELECT stok FROM produk WHERE id_produk = $1', [idProduk]);
  return res.rows[0]?.stok;
}

async function run() {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdPenjualanIds = [];
  const createdPembelianIds = [];
  const createdProdukIds = [];

  try {
    console.log('=== MULAI PENGUJIAN CRUD & PRINSIP ACID ===\n');

    // ---------------------------------------------------------
    // 1. Verifikasi Render Halaman EJS & Health Check
    // ---------------------------------------------------------
    const resRoot = await fetch(`${baseUrl}/`, { redirect: 'manual' });
    assert.strictEqual(resRoot.status, 302);
    assert.strictEqual(resRoot.headers.get('location'), '/penjualan/kasir');

    for (const url of [
      '/health',
      '/produk',
      '/produk/tambah',
      '/pembelian',
      '/pembelian/tambah',
      '/penjualan/kasir',
      '/penjualan',
    ]) {
      const r = await fetch(`${baseUrl}${url}`);
      assert.strictEqual(r.status, 200, `Halaman ${url} harus mengembalikan HTTP 200`);
    }
    console.log('[PASS] 1. Seluruh halaman EJS & endpoint /health merender dengan status 200');

    // Buat 3 produk uji sementara agar tidak mengganggu data utama
    const pA = await pool.query(
      `INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
       VALUES ('__TEST_ACID_A__', 10000, 15000, 5) RETURNING id_produk`
    );
    const pB = await pool.query(
      `INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
       VALUES ('__TEST_ACID_B__', 5000, 8000, 2) RETURNING id_produk`
    );
    const pRace = await pool.query(
      `INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok)
       VALUES ('__TEST_ACID_RACE__', 10000, 12000, 1) RETURNING id_produk`
    );

    const idA = Number(pA.rows[0].id_produk);
    const idB = Number(pB.rows[0].id_produk);
    const idRace = Number(pRace.rows[0].id_produk);
    createdProdukIds.push(idA, idB, idRace);

    // ---------------------------------------------------------
    // 2. Uji ATOMICITY (Mode Strict -> ROLLBACK penuh jika 1 item stok kurang)
    // ---------------------------------------------------------
    const countBeforeStrict = Number((await pool.query('SELECT COUNT(*) FROM penjualan')).rows[0].count);
    const resStrict = await jsonPost(baseUrl, '/penjualan', {
      mode: 'strict',
      pembayaran: 100000,
      items: [
        { id_produk: idA, jumlah: 2 }, // stok cukup (5)
        { id_produk: idB, jumlah: 5 }, // stok kurang (2)
      ],
    });
    assert.strictEqual(resStrict.status, 400);
    assert.strictEqual(resStrict.data.ok, false);
    assert(resStrict.data.sqlSteps.some((s) => s.startsWith('ROLLBACK;')));
    assert.strictEqual(await getStok(idA), 5, 'Stok produk A tidak boleh berubah setelah ROLLBACK');
    assert.strictEqual(await getStok(idB), 2, 'Stok produk B tidak boleh berubah setelah ROLLBACK');
    const countAfterStrict = Number((await pool.query('SELECT COUNT(*) FROM penjualan')).rows[0].count);
    assert.strictEqual(countAfterStrict, countBeforeStrict, 'Tidak boleh ada header penjualan tersisa');
    console.log('[PASS] 2. Atomicity (Mode Strict): 1 item stok kurang -> ROLLBACK penuh, stok & tabel utuh');

    // ---------------------------------------------------------
    // 3. Uji CONSISTENCY + ATOMICITY (CHECK pembayaran >= total -> ROLLBACK)
    // ---------------------------------------------------------
    const resUnderpaid = await jsonPost(baseUrl, '/penjualan', {
      mode: 'strict',
      pembayaran: 20000, // kurang dari 2 * 15000 = 30000
      items: [{ id_produk: idA, jumlah: 2 }],
    });
    assert.strictEqual(resUnderpaid.status, 400);
    assert.strictEqual(resUnderpaid.data.ok, false);
    assert(
      resUnderpaid.data.message.includes('chk_pembayaran_cukup'),
      `Harus ditolak oleh chk_pembayaran_cukup, dapat: ${resUnderpaid.data.message}`
    );
    assert.strictEqual(await getStok(idA), 5, 'Stok produk A harus tetap 5 setelah ROLLBACK kurang bayar');
    console.log('[PASS] 3. Consistency (CHECK pembayaran >= total): kurang bayar ditolak DB & di-ROLLBACK');

    // ---------------------------------------------------------
    // 4. Uji SAVEPOINT & ROLLBACK TO SAVEPOINT (Restore) pada Penjualan
    // ---------------------------------------------------------
    const resSavepoint = await jsonPost(baseUrl, '/penjualan', {
      mode: 'savepoint',
      pembayaran: 50000,
      items: [
        { id_produk: idA, jumlah: 2 }, // valid -> 30.000
        { id_produk: idB, jumlah: 5 }, // stok kurang -> harus di-restore via ROLLBACK TO SAVEPOINT
      ],
    });
    assert.strictEqual(resSavepoint.status, 201);
    assert.strictEqual(resSavepoint.data.ok, true);
    assert.strictEqual(resSavepoint.data.validItems.length, 1);
    assert.strictEqual(resSavepoint.data.skippedItems.length, 1);
    assert(resSavepoint.data.sqlSteps.some((s) => s.startsWith('SAVEPOINT ')));
    assert(resSavepoint.data.sqlSteps.some((s) => s.startsWith('ROLLBACK TO SAVEPOINT ')));
    assert(resSavepoint.data.sqlSteps.some((s) => s.startsWith('RELEASE SAVEPOINT ')));
    assert(resSavepoint.data.sqlSteps.some((s) => s.startsWith('COMMIT;')));

    const idJualSp = resSavepoint.data.id_penjualan;
    createdPenjualanIds.push(idJualSp);

    assert.strictEqual(await getStok(idA), 3, 'Stok produk A harus berkurang 5 -> 3');
    assert.strictEqual(await getStok(idB), 2, 'Stok produk B harus tetap 2 (di-restore)');

    // Verifikasi hasil transaksi & kalkulasi turunan 3NF (kembalian & subtotal langsung dari tabel dasar)
    const penjRow = await pool.query(
      'SELECT total, pembayaran, (pembayaran - total) AS kembalian FROM penjualan WHERE id_penjualan = $1',
      [idJualSp]
    );
    assert.strictEqual(Number(penjRow.rows[0].total), 30000);
    assert.strictEqual(Number(penjRow.rows[0].kembalian), 20000);
    const detRow = await pool.query(
      'SELECT jumlah, harga, (jumlah * harga) AS subtotal FROM detail_penjualan WHERE id_penjualan = $1',
      [idJualSp]
    );
    assert.strictEqual(detRow.rowCount, 1);
    assert.strictEqual(Number(detRow.rows[0].subtotal), 30000);
    console.log('[PASS] 4. Savepoint & Restore Penjualan: item gagal di-restore, item valid COMMIT (3NF akurat)');

    // Uji halaman detail struk render 200
    const resStruk = await fetch(`${baseUrl}/penjualan/${idJualSp}`);
    assert.strictEqual(resStruk.status, 200);

    // Uji ON DELETE RESTRICT pada produk A yang sudah masuk transaksi penjualan
    const resDelRestrict = await fetch(`${baseUrl}/produk/${idA}?_method=DELETE`, {
      method: 'POST',
      redirect: 'manual',
    });
    assert.strictEqual(resDelRestrict.status, 302);
    const locRestrict = decodeURIComponent(resDelRestrict.headers.get('location') || '');
    assert(locRestrict.includes('ON DELETE RESTRICT'));
    console.log('[PASS] 5. Consistency (FOREIGN KEY ON DELETE RESTRICT): produk bertransaksi tidak bisa dihapus');

    // ---------------------------------------------------------
    // 6. Uji Pembelian (Savepoint) + Hapus Pembelian (ROLLBACK saat stok bakal negatif)
    // ---------------------------------------------------------
    const resBeli = await jsonPost(baseUrl, '/pembelian', {
      mode: 'savepoint',
      items: [
        { id_produk: idB, jumlah: 3, harga_beli: 5500 }, // valid -> stok B: 2 -> 5
        { id_produk: idA, jumlah: 0, harga_beli: 10000 }, // melanggar CHECK jumlah > 0 -> restore
      ],
    });
    assert.strictEqual(resBeli.status, 201);
    assert.strictEqual(resBeli.data.validItems.length, 1);
    assert.strictEqual(resBeli.data.skippedItems.length, 1);
    assert(resBeli.data.sqlSteps.some((s) => s.startsWith('ROLLBACK TO SAVEPOINT ')));

    const idBeliSp = resBeli.data.id_pembelian;
    createdPembelianIds.push(idBeliSp);
    assert.strictEqual(await getStok(idB), 5, 'Stok produk B harus bertambah 2 -> 5');

    // Jual produk B sebanyak 4 sehingga stok tinggal 1 (< jumlah pembelian 3)
    const resJualB = await jsonPost(baseUrl, '/penjualan', {
      mode: 'strict',
      pembayaran: 40000,
      items: [{ id_produk: idB, jumlah: 4 }],
    });
    assert.strictEqual(resJualB.status, 201);
    const idJualB = resJualB.data.id_penjualan;
    createdPenjualanIds.push(idJualB);
    assert.strictEqual(await getStok(idB), 1);

    // Coba hapus pembelian -> stok 1 - 3 = -2 -> harus ditolak CHECK (stok >= 0) & ROLLBACK!
    const resDelBeliFail = await jsonDelete(baseUrl, `/pembelian/${idBeliSp}`);
    assert.strictEqual(resDelBeliFail.status, 400);
    assert.strictEqual(resDelBeliFail.data.ok, false);
    assert(resDelBeliFail.data.sqlSteps.some((s) => s.startsWith('ROLLBACK;')));
    assert.strictEqual(await getStok(idB), 1, 'Stok B harus tetap 1 setelah ROLLBACK hapus pembelian');

    // Batalkan penjualan B (stok B kembali 1 -> 5), lalu hapus pembelian B (stok B kembali 5 -> 2)
    const resDelJualB = await jsonDelete(baseUrl, `/penjualan/${idJualB}`);
    assert.strictEqual(resDelJualB.status, 200);
    assert.strictEqual(await getStok(idB), 5);
    createdPenjualanIds.splice(createdPenjualanIds.indexOf(idJualB), 1);

    const resDelBeliOk = await jsonDelete(baseUrl, `/pembelian/${idBeliSp}`);
    assert.strictEqual(resDelBeliOk.status, 200);
    assert.strictEqual(await getStok(idB), 2);
    createdPembelianIds.splice(createdPembelianIds.indexOf(idBeliSp), 1);
    console.log('[PASS] 6. Pembelian (Savepoint) & Hapus Pembelian (ROLLBACK saat stok negatif, COMMIT saat aman)');

    // ---------------------------------------------------------
    // 7. Uji ISOLATION / CONCURRENCY (5 request paralel berebut stok = 1 dengan FOR UPDATE)
    // ---------------------------------------------------------
    const concurrentRequests = Array.from({ length: 5 }, () =>
      jsonPost(baseUrl, '/penjualan', {
        mode: 'strict',
        pembayaran: 15000,
        items: [{ id_produk: idRace, jumlah: 1 }],
      })
    );
    const raceResults = await Promise.all(concurrentRequests);
    const succeeded = raceResults.filter((r) => r.status === 201 && r.data.ok);
    const failed = raceResults.filter((r) => r.status === 400 && !r.data.ok);

    assert.strictEqual(succeeded.length, 1, `Harus tepat 1 transaksi sukses, aktual: ${succeeded.length}`);
    assert.strictEqual(failed.length, 4, `Harus tepat 4 transaksi gagal, aktual: ${failed.length}`);
    assert.strictEqual(await getStok(idRace), 0, 'Stok akhir produk race harus tepat 0 (tidak oversell)');
    createdPenjualanIds.push(succeeded[0].data.id_penjualan);
    console.log('[PASS] 7. Isolation / Concurrency (FOR UPDATE): 5 request paralel stok=1 -> tepat 1 COMMIT, 4 ROLLBACK, stok akhir = 0');

    // ---------------------------------------------------------
    // 8. Uji DURABILITY (Verifikasi baca dari koneksi Pool terpisah setelah COMMIT)
    // ---------------------------------------------------------
    const separatePool = new Pool(
      process.env.DATABASE_URL
        ? { connectionString: process.env.DATABASE_URL }
        : {
            host: process.env.DB_HOST || 'localhost',
            port: Number(process.env.DB_PORT) || 5432,
            database: process.env.DB_NAME || 'kasir_toko',
            user: process.env.DB_USER || 'postgres',
            password: process.env.DB_PASSWORD || '',
          }
    );
    try {
      const durRes = await separatePool.query(
        'SELECT id_penjualan, total, (pembayaran - total) AS kembalian FROM penjualan WHERE id_penjualan = $1',
        [idJualSp]
      );
      assert.strictEqual(durRes.rowCount, 1);
      assert.strictEqual(Number(durRes.rows[0].total), 30000);
      assert.strictEqual(Number(durRes.rows[0].kembalian), 20000);

      // Pastikan database murni 5 tabel tanpa VIEW
      const viewCheck = await separatePool.query(
        "SELECT table_name FROM information_schema.views WHERE table_schema = 'public'"
      );
      assert.strictEqual(viewCheck.rowCount, 0, 'Database tidak boleh memiliki VIEW');
    } finally {
      await separatePool.end();
    }
    console.log('[PASS] 8. Durability: data ter-COMMIT terbaca permanen dari koneksi PostgreSQL terpisah');

    console.log('\n=== SEMUA 8 SKENARIO PENGUJIAN CRUD & ACID LULUS 100%! ===');
  } finally {
    // Cleanup seluruh data uji sementara agar database kembali bersih
    for (const idPenj of [...createdPenjualanIds]) {
      await jsonDelete(baseUrl, `/penjualan/${idPenj}`).catch(() => {});
    }
    for (const idBeli of [...createdPembelianIds]) {
      await jsonDelete(baseUrl, `/pembelian/${idBeli}`).catch(() => {});
    }
    for (const idProd of createdProdukIds) {
      await pool.query('DELETE FROM produk WHERE id_produk = $1', [idProd]).catch(() => {});
    }
    server.close();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('\nPENGUJIAN ACID GAGAL:', err);
  process.exit(1);
});
