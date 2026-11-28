const fs = require('fs');
const path = require('path');
const { pool } = require('../src/config/db');

async function runSqlFiles() {
  const files = process.argv.slice(2);

  if (files.length === 0) {
    console.error('Gunakan: node database/run-sql.js <path-file-sql> [path-file-sql-lain...]');
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    for (const relPath of files) {
      const fullPath = path.resolve(process.cwd(), relPath);
      const sql = fs.readFileSync(fullPath, 'utf8');
      console.log(`Menjalankan ${relPath} ...`);
      await client.query(sql);
      console.log(`Selesai: ${relPath}`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runSqlFiles().catch((err) => {
  console.error('Gagal menjalankan SQL:', err.message || err);
  process.exit(1);
});
