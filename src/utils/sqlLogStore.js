// Penyimpanan sementara (in-memory) untuk menampilkan Log Langkah SQL Transaksi di UI EJS
// tanpa menambah tabel baru pada skema 5 tabel 3NF.
const MAX_ENTRIES = 50;
const store = new Map();

function saveSqlLog(key, payload) {
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    store.delete(oldestKey);
  }
  store.set(key, {
    ...payload,
    recordedAt: new Date(),
  });
}

function getSqlLog(key) {
  if (!key) return null;
  return store.get(key) || null;
}

function makeTempKey(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

module.exports = {
  saveSqlLog,
  getSqlLog,
  makeTempKey,
};
