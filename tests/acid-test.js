const assert = require('assert');
const { Pool } = require('pg');
const app = require('../server');
const pool = require('../src/config/db');

// Helper untuk mengirim POST form HTML (mendukung banyak field dengan name sama seperti form 3 baris)
async function kirimForm(baseUrl, alamat, daftarField) {
  const params = new URLSearchParams();
  for (let i = 0; i < daftarField.length; i++) {
    params.append(daftarField[i][0], String(daftarField[i][1]));
  }

  const res = await fetch(baseUrl + alamat, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    redirect: 'manual',
  });
  const location = decodeURIComponent(res.headers.get('location') || '');
  return { status: res.status, location };
}

async function ambilStok(idProduk) {
  const res = await pool.query('SELECT stok FROM produk WHERE id_produk = $1', [idProduk]);
  return res.rows[0].stok;
}

async function jalankanTes() {
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = 'http://127.0.0.1:' + port;

  const idPenjualanTes = [];
  const idPembelianTes = [];
  const idProdukTes = [];

  try {
    console.log('=== MULAI PENGUJIAN CRUD & PRINSIP ACID (VERSI SIMPLE) ===\n');

    // 1. Cek redirect beranda & semua halaman EJS
    const resRoot = await fetch(baseUrl + '/', { redirect: 'manual' });
    assert.strictEqual(resRoot.status, 302);
    assert.strictEqual(resRoot.headers.get('location'), '/penjualan');

    const halaman = ['/health', '/produk', '/produk/tambah', '/pembelian', '/penjualan', '/penjualan/riwayat'];
    for (let i = 0; i < halaman.length; i++) {
      const r = await fetch(baseUrl + halaman[i]);
      assert.strictEqual(r.status, 200, 'Halaman ' + halaman[i] + ' harus status 200');
    }
    console.log('[PASS] 1. Seluruh halaman EJS & /health berjalan normal');

    // Buat 3 produk uji sementara
    const pA = await pool.query(
      "INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES ('__TEST_A__', 10000, 15000, 5) RETURNING id_produk"
    );
    const pB = await pool.query(
      "INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES ('__TEST_B__', 5000, 8000, 2) RETURNING id_produk"
    );
    const pRace = await pool.query(
      "INSERT INTO produk (nama_produk, harga_beli, harga_jual, stok) VALUES ('__TEST_RACE__', 10000, 12000, 1) RETURNING id_produk"
    );

    const idA = Number(pA.rows[0].id_produk);
    const idB = Number(pB.rows[0].id_produk);
    const idRace = Number(pRace.rows[0].id_produk);
    idProdukTes.push(idA, idB, idRace);

    // 2. Uji ATOMICITY: 1 item stok kurang -> ROLLBACK penuh
    const jumlahAwal = Number((await pool.query('SELECT COUNT(*) FROM penjualan')).rows[0].count);
    const resStokKurang = await kirimForm(baseUrl, '/penjualan', [
      ['id_produk', idA],
      ['jumlah', 2], // stok cukup (5)
      ['id_produk', idB],
      ['jumlah', 5], // stok kurang (2)
      ['id_produk', ''],
      ['jumlah', 1],
      ['pembayaran', 100000],
    ]);
    assert.strictEqual(resStokKurang.status, 302);
    assert(resStokKurang.location.includes('ROLLBACK'), 'Harus memicu ROLLBACK');
    assert.strictEqual(await ambilStok(idA), 5, 'Stok produk A tidak boleh berubah setelah ROLLBACK');
    assert.strictEqual(await ambilStok(idB), 2, 'Stok produk B tidak boleh berubah setelah ROLLBACK');
    const jumlahSesudah = Number((await pool.query('SELECT COUNT(*) FROM penjualan')).rows[0].count);
    assert.strictEqual(jumlahSesudah, jumlahAwal, 'Header penjualan tidak boleh tersimpan');
    console.log('[PASS] 2. Atomicity: 1 item stok kurang -> ROLLBACK penuh, stok & tabel tetap utuh');

    // 3. Uji CONSISTENCY + ATOMICITY: uang bayar kurang -> ditolak CHECK & ROLLBACK
    const resKurangBayar = await kirimForm(baseUrl, '/penjualan', [
      ['id_produk', idA],
      ['jumlah', 2], // total 30.000
      ['pembayaran', 20000], // kurang bayar
    ]);
    assert(resKurangBayar.location.includes('ROLLBACK'));
    assert(resKurangBayar.location.includes('kurang'));
    assert.strictEqual(await ambilStok(idA), 5, 'Stok produk A harus tetap 5');
    console.log('[PASS] 3. Consistency (CHECK pembayaran >= total): kurang bayar di-ROLLBACK');

    // 4. Uji Penjualan Sukses (COMMIT) + Hitung 3NF (subtotal & kembalian)
    const resSukses = await kirimForm(baseUrl, '/penjualan', [
      ['id_produk', idA],
      ['jumlah', 2],
      ['id_produk', ''],
      ['jumlah', 1],
      ['pembayaran', 50000],
    ]);
    assert(resSukses.location.includes('success='), 'Penjualan valid harus sukses: ' + resSukses.location);
    const idJual1 = Number(resSukses.location.match(/\/penjualan\/(\d+)/)[1]);
    idPenjualanTes.push(idJual1);
    assert.strictEqual(await ambilStok(idA), 3, 'Stok A harus berkurang 5 -> 3');

    const resStruk = await fetch(baseUrl + '/penjualan/' + idJual1);
    assert.strictEqual(resStruk.status, 200);

    const cekNota = await pool.query(
      'SELECT total, pembayaran, (pembayaran - total) AS kembalian FROM penjualan WHERE id_penjualan = $1',
      [idJual1]
    );
    assert.strictEqual(Number(cekNota.rows[0].total), 30000);
    assert.strictEqual(Number(cekNota.rows[0].kembalian), 20000);

    const cekDetail = await pool.query(
      'SELECT (jumlah * harga) AS subtotal FROM detail_penjualan WHERE id_penjualan = $1',
      [idJual1]
    );
    assert.strictEqual(Number(cekDetail.rows[0].subtotal), 30000);
    console.log('[PASS] 4. Penjualan sukses (COMMIT), render struk 200 & perhitungan 3NF akurat');

    // 5. Uji CONSISTENCY (FOREIGN KEY ON DELETE RESTRICT): produk bertransaksi tidak bisa dihapus
    const resHapusProduk = await kirimForm(baseUrl, '/produk/' + idA + '?_method=DELETE', []);
    assert(resHapusProduk.location.includes('error='), 'Produk yang punya transaksi tidak boleh dihapus');
    console.log('[PASS] 5. Consistency (FOREIGN KEY ON DELETE RESTRICT): produk bertransaksi terlindungi');

    // 6. Uji Pembelian (COMMIT) + Hapus Pembelian (ROLLBACK saat stok minus, COMMIT saat aman)
    const resBeli = await kirimForm(baseUrl, '/pembelian', [
      ['id_produk', idB],
      ['jumlah', 3],
      ['harga_beli', 5500],
      ['id_produk', ''],
      ['jumlah', 1],
      ['harga_beli', ''],
    ]);
    assert(resBeli.location.includes('success='), 'Pembelian valid harus sukses: ' + resBeli.location);
    const idBeli1 = Number(resBeli.location.match(/\/pembelian\/(\d+)/)[1]);
    idPembelianTes.push(idBeli1);
    assert.strictEqual(await ambilStok(idB), 5, 'Stok B harus naik 2 -> 5');

    const resDetailBeli = await fetch(baseUrl + '/pembelian/' + idBeli1);
    assert.strictEqual(resDetailBeli.status, 200);

    // Jual produk B sebanyak 4 sehingga stok tinggal 1
    const resJualB = await kirimForm(baseUrl, '/penjualan', [
      ['id_produk', idB],
      ['jumlah', 4],
      ['pembayaran', 40000],
    ]);
    const idJualB = Number(resJualB.location.match(/\/penjualan\/(\d+)/)[1]);
    idPenjualanTes.push(idJualB);
    assert.strictEqual(await ambilStok(idB), 1);

    // Coba hapus pembelian (ingin kurangi stok 3 dari sisa 1) -> harus ROLLBACK!
    const resHapusBeliGagal = await kirimForm(baseUrl, '/pembelian/' + idBeli1 + '?_method=DELETE', []);
    assert(resHapusBeliGagal.location.includes('ROLLBACK'));
    assert.strictEqual(await ambilStok(idB), 1, 'Stok B harus tetap 1 setelah ROLLBACK');

    // Hapus penjualan B dulu (stok kembali 5), lalu hapus pembelian B (stok kembali 2)
    await kirimForm(baseUrl, '/penjualan/' + idJualB + '?_method=DELETE', []);
    assert.strictEqual(await ambilStok(idB), 5);
    idPenjualanTes.splice(idPenjualanTes.indexOf(idJualB), 1);

    const resHapusBeliOk = await kirimForm(baseUrl, '/pembelian/' + idBeli1 + '?_method=DELETE', []);
    assert(resHapusBeliOk.location.includes('success='));
    assert.strictEqual(await ambilStok(idB), 2);
    idPembelianTes.splice(idPembelianTes.indexOf(idBeli1), 1);
    console.log('[PASS] 6. Pembelian & Hapus Pembelian (ROLLBACK saat stok minus, COMMIT saat aman)');

    // 7. Uji ISOLATION (SELECT ... FOR UPDATE): 5 transaksi paralel berebut stok = 1
    const daftarRequest = [];
    for (let i = 0; i < 5; i++) {
      daftarRequest.push(
        kirimForm(baseUrl, '/penjualan', [
          ['id_produk', idRace],
          ['jumlah', 1],
          ['pembayaran', 15000],
        ])
      );
    }
    const hasilParalel = await Promise.all(daftarRequest);
    let jumlahSukses = 0;
    let jumlahGagal = 0;

    for (let i = 0; i < hasilParalel.length; i++) {
      if (hasilParalel[i].location.includes('success=')) {
        jumlahSukses++;
        const idRaceJual = Number(hasilParalel[i].location.match(/\/penjualan\/(\d+)/)[1]);
        idPenjualanTes.push(idRaceJual);
      } else {
        jumlahGagal++;
      }
    }

    assert.strictEqual(jumlahSukses, 1, 'Hanya boleh tepat 1 transaksi yang sukses');
    assert.strictEqual(jumlahGagal, 4, '4 transaksi lainnya harus gagal (ROLLBACK)');
    assert.strictEqual(await ambilStok(idRace), 0, 'Stok akhir harus tepat 0');
    console.log('[PASS] 7. Isolation (FOR UPDATE): 5 request paralel stok=1 -> 1 COMMIT, 4 ROLLBACK, stok akhir = 0');

    // 8. Uji DURABILITY + Pastikan tidak ada VIEW di database
    const poolBaru = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'kasir_toko',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
    });
    try {
      const cekDur = await poolBaru.query('SELECT total FROM penjualan WHERE id_penjualan = $1', [idJual1]);
      assert.strictEqual(cekDur.rows.length, 1);
      assert.strictEqual(Number(cekDur.rows[0].total), 30000);

      const cekView = await poolBaru.query(
        "SELECT table_name FROM information_schema.views WHERE table_schema = 'public'"
      );
      assert.strictEqual(cekView.rows.length, 0, 'Database harus murni 5 tabel tanpa VIEW');
    } finally {
      await poolBaru.end();
    }
    console.log('[PASS] 8. Durability: data ter-COMMIT permanen & database murni 5 tabel tanpa VIEW');

    console.log('\n=== SEMUA 8 SKENARIO PENGUJIAN CRUD & ACID LULUS 100%! ===');
  } finally {
    // Bersihkan semua data uji sementara
    for (let i = 0; i < idPenjualanTes.length; i++) {
      await kirimForm(baseUrl, '/penjualan/' + idPenjualanTes[i] + '?_method=DELETE', []).catch(() => {});
    }
    for (let i = 0; i < idPembelianTes.length; i++) {
      await kirimForm(baseUrl, '/pembelian/' + idPembelianTes[i] + '?_method=DELETE', []).catch(() => {});
    }
    for (let i = 0; i < idProdukTes.length; i++) {
      await pool.query('DELETE FROM produk WHERE id_produk = $1', [idProdukTes[i]]).catch(() => {});
    }
    server.close();
    await pool.end();
  }
}

jalankanTes().catch(function (err) {
  console.error('\nPENGUJIAN GAGAL:', err);
  process.exit(1);
});
