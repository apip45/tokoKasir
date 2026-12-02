const pool = require('../src/config/db');

async function cekKoneksi() {
  try {
    const hasil = await pool.query(
      'SELECT current_database() AS nama_db, current_user AS nama_user, NOW() AS waktu'
    );
    console.log('Koneksi PostgreSQL BERHASIL!');
    console.log('- Database :', hasil.rows[0].nama_db);
    console.log('- User     :', hasil.rows[0].nama_user);
    console.log('- Waktu    :', hasil.rows[0].waktu);
  } catch (err) {
    console.error('Koneksi PostgreSQL GAGAL:', err.message || err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

cekKoneksi();
