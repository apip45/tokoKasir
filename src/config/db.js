const { Pool } = require('pg');
require('dotenv').config();

const poolConfig = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'kasir_toko',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('Terjadi error tidak terduga pada koneksi idle PostgreSQL:', err.message);
});

/**
 * Helper untuk menjalankan single query tanpa blok transaksi eksplisit.
 * Catatan: Untuk operasi multi-tabel (ACID), ambil client langsung via `await pool.connect()`.
 */
const query = (text, params) => pool.query(text, params);

/**
 * Mengecek koneksi ke database PostgreSQL.
 */
async function testConnection() {
  const client = await pool.connect();
  try {
    const result = await client.query(
      'SELECT current_database() AS database_name, current_user AS user_name, NOW() AS server_time'
    );
    return result.rows[0];
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  testConnection,
};
