const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

async function jalankanSql() {
  const daftarFile = process.argv.slice(2);

  if (daftarFile.length === 0) {
    console.log('Cara pakai: node database/run-sql.js database/schema.sql');
    process.exit(1);
  }

  try {
    for (let i = 0; i < daftarFile.length; i++) {
      const lokasiFile = path.resolve(process.cwd(), daftarFile[i]);
      const isiSql = fs.readFileSync(lokasiFile, 'utf8');
      console.log('Menjalankan ' + daftarFile[i] + ' ...');
      await pool.query(isiSql);
      console.log('Selesai: ' + daftarFile[i]);
    }
  } catch (err) {
    console.error('Gagal menjalankan SQL:', err.message || err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

jalankanSql();
