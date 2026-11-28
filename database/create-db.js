const { Client } = require('pg');
require('dotenv').config();

async function createDatabase() {
  const dbName = process.env.DB_NAME || 'kasir_toko_tes';

  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(dbName)) {
    throw new Error(`Nama database tidak valid: ${dbName}`);
  }

  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  });

  await client.connect();
  try {
    const check = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );

    if (check.rowCount > 0) {
      console.log(`Database "${dbName}" sudah tersedia.`);
    } else {
      await client.query(`CREATE DATABASE "${dbName}"`);
      console.log(`Database "${dbName}" berhasil dibuat!`);
    }
  } finally {
    await client.end();
  }
}

createDatabase().catch((err) => {
  console.error('Gagal membuat database:', err.message || err);
  process.exit(1);
});
