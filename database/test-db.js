const { pool, testConnection } = require('../src/config/db');

async function run() {
  try {
    const info = await testConnection();
    console.log('Koneksi PostgreSQL BERHASIL!');
    console.log(`- Database   : ${info.database_name}`);
    console.log(`- User       : ${info.user_name}`);
    console.log(`- Waktu DB   : ${info.server_time}`);
  } catch (err) {
    const detail =
      err.message ||
      (Array.isArray(err.errors)
        ? err.errors.map((e) => `${e.code || ''} ${e.message || ''}`.trim()).join('; ')
        : String(err));
    console.error('Koneksi PostgreSQL GAGAL!');
    console.error(`- Kode Error : ${err.code || '-'}`);
    console.error(`- Pesan      : ${detail}`);
    console.error('\nPastikan service PostgreSQL berjalan dan kredensial di file .env sudah benar.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
