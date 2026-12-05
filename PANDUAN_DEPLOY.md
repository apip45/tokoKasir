# Panduan Deploy Aplikasi Kasir Toko di VPS Ubuntu Server (CLI + PostgreSQL + PM2 + Caddy)

Panduan ini disusun langkah demi langkah untuk men-deploy aplikasi **Kasir Toko** (`Node.js + Express + EJS + PostgreSQL`) di **VPS Ubuntu Server (22.04 / 24.04 LTS)** via CLI menggunakan:
- **PostgreSQL** sebagai database lokal di VPS (`127.0.0.1:5432`)
- **PM2** untuk menjalankan aplikasi Node.js di background, auto-restart saat crash, dan auto-start saat VPS reboot
- **Caddy** sebagai *reverse proxy* (`port 80/443 -> 127.0.0.1:3000`) sekaligus **otomatis mengurus sertifikat SSL/HTTPS**

---

## Arsitektur Jaringan di VPS

```text
Browser User
   │
   │  HTTP (80) / HTTPS (443)  [Terbuka di Firewall UFW]
   ▼
Caddy (Reverse Proxy + Auto SSL)
   │
   │  http://127.0.0.1:3000    [Lokal saja, tertutup dari internet]
   ▼
PM2 ──▶ Node.js (server.js)
   │
   │  127.0.0.1:5432           [Lokal saja, tertutup dari internet]
   ▼
PostgreSQL (database: kasir_toko)
```

> **Kenapa port `3000` dan `5432` tidak dibuka ke publik?**
> Demi keamanan. Semua akses dari internet hanya masuk lewat Caddy (`80/443`), sedangkan Express dan PostgreSQL hanya bisa diakses dari dalam server itu sendiri (`127.0.0.1`).

---

## Prasyarat

1. **VPS Ubuntu Server** (22.04 LTS atau 24.04 LTS) dengan akses **SSH** (`root` atau user dengan `sudo`).
2. **Source code project** sudah ada di repository Git (GitHub/GitLab) atau siap dikirim via `scp` dari laptop.
3. *(Opsional, disarankan)* **Domain / Subdomain** (misalnya `kasir.domainanda.com`) yang DNS **A Record**-nya sudah diarahkan ke **IP Publik VPS**.
   - Jika belum punya domain, tetap bisa deploy memakai **IP VPS** lewat HTTP (port `80`) — caranya ada di **Tahap 7 (Opsi B)**.

---

## Tahap 1 — Login SSH, Update Server & Setup Firewall (UFW)

Login ke VPS dari terminal laptop/PC Anda:

```bash
ssh user_vps@IP_VPS_ANDA
```

Update paket sistem Ubuntu terlebih dahulu:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ufw ca-certificates gnupg
```

Aktifkan firewall **UFW** dan hanya buka port SSH, HTTP (`80`), serta HTTPS (`443`):

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo ufw status
```

> **Penting:** Pastikan `OpenSSH` sudah di-`allow` sebelum menjalankan `sudo ufw enable` agar koneksi SSH Anda tidak terputus.

---

## Tahap 2 — Install Node.js (LTS) dan PM2

Install **Node.js 22 LTS** melalui repository resmi NodeSource (disarankan karena proyek ini memakai Express 5 dan `dotenv` terbaru):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Cek versi Node.js dan npm:

```bash
node -v
npm -v
```

Install **PM2** secara global:

```bash
sudo npm install -g pm2
pm2 -v
```

---

## Tahap 3 — Install & Konfigurasi PostgreSQL

Install PostgreSQL dan pastikan servicenya berjalan otomatis saat boot:

```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql
sudo systemctl status postgresql --no-pager
```

Masuk ke shell `psql` sebagai user `postgres`:

```bash
sudo -u postgres psql
```

Di dalam prompt `postgres=#`, buat **user khusus** dan **database** untuk aplikasi (ganti `PasswordKuat123!` dengan password acak buatan Anda sendiri):

```sql
CREATE USER kasir_user WITH PASSWORD 'PasswordKuat123!';
CREATE DATABASE kasir_toko OWNER kasir_user;
\c kasir_toko
GRANT ALL PRIVILEGES ON SCHEMA public TO kasir_user;
\q
```

Uji login ke PostgreSQL memakai user baru melalui TCP lokal (`127.0.0.1`):

```bash
psql -h 127.0.0.1 -U kasir_user -d kasir_toko -c "SELECT current_database(), current_user;"
```

Masukkan password `kasir_user`. Jika muncul nama database `kasir_toko` dan user `kasir_user`, berarti koneksi PostgreSQL siap digunakan.

---

## Tahap 4 — Ambil Source Code Aplikasi ke VPS

Buat folder untuk menaruh aplikasi (misalnya `/var/www/kasir-toko`) dan atur kepemilikannya ke user login Anda saat ini:

```bash
sudo mkdir -p /var/www/kasir-toko
sudo chown -R $USER:$USER /var/www/kasir-toko
```

Pilih salah satu cara berikut untuk memindahkan kode ke VPS:

### Opsi A — Menggunakan Git (Disarankan)

```bash
git clone https://github.com/USERNAME/REPO_ANDA.git /var/www/kasir-toko
cd /var/www/kasir-toko
```

### Opsi B — Upload dari Laptop via `scp` (Jika Tidak Memakai Git)

Jalankan perintah ini di **terminal/PowerShell laptop Anda** (bukan di VPS), pastikan folder `node_modules` dan `.env` lokal tidak ikut disalin:

```powershell
# Di laptop Windows (PowerShell), masuk ke folder project:
cd d:\code\nodejs\full-stack\kasirToko

# Upload file & folder penting ke VPS:
scp -r server.js package.json package-lock.json .env.example src database user_vps@IP_VPS_ANDA:/var/www/kasir-toko/
```

Lalu kembali ke terminal SSH VPS dan masuk ke foldernya:

```bash
cd /var/www/kasir-toko
```

---

## Tahap 5 — Install Dependensi, Buat `.env`, & Setup Database

### 1. Install dependensi Node.js

```bash
cd /var/www/kasir-toko
npm ci --omit=dev
```

*(Jika tidak ada `package-lock.json`, gunakan `npm install --omit=dev`.)*

### 2. Buat file `.env` untuk produksi

Salin dari `.env.example` lalu edit dengan `nano`:

```bash
cp .env.example .env
nano .env
```

Isi file `.env` sesuai konfigurasi PostgreSQL yang dibuat di **Tahap 3** (perhatikan bahwa `src/config/db.js` membaca 5 variabel `DB_*` di bawah ini):

```env
PORT=3000

DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=kasir_toko
DB_USER=kasir_user
DB_PASSWORD=PasswordKuat123!
```

Simpan di `nano`: tekan **`Ctrl + O`**, lalu **`Enter`**, lalu keluar dengan **`Ctrl + X`**.

Amankan izin file `.env` agar hanya bisa dibaca oleh pemiliknya:

```bash
chmod 600 .env
```

### 3. Uji koneksi & buat tabel database

Uji koneksi dari Node.js ke PostgreSQL:

```bash
npm run db:test
```

Buat 5 tabel + constraint + index dari `database/schema.sql` (pilih **Cara A** atau **Cara B**):

#### Cara A — Menggunakan npm script

- **Database KOSONG (siap pakai produksi):**
  ```bash
  npm run db:schema
  ```
- **Database + data contoh produk & transaksi (untuk demo/presentasi):**
  ```bash
  npm run db:setup
  ```

#### Cara B — Manual langsung menggunakan `psql`

Pastikan berada di folder `/var/www/kasir-toko`, lalu jalankan perintah berikut (masukkan password `kasir_user` saat diminta):

1. **Jalankan `schema.sql` (wajib, membuat 5 tabel, constraint, & index):**
   ```bash
   psql -h 127.0.0.1 -U kasir_user -d kasir_toko -v ON_ERROR_STOP=1 -f database/schema.sql
   ```
2. **Jalankan `seed.sql` *(opsional, untuk mengisi 8 produk & contoh transaksi)*:**
   ```bash
   psql -h 127.0.0.1 -U kasir_user -d kasir_toko -v ON_ERROR_STOP=1 -f database/seed.sql
   ```
3. **Verifikasi tabel & data lewat `psql`:**
   ```bash
   psql -h 127.0.0.1 -U kasir_user -d kasir_toko -c "\dt"
   psql -h 127.0.0.1 -U kasir_user -d kasir_toko -c "SELECT id_produk, nama_produk, stok FROM produk ORDER BY id_produk;"
   ```

> **Catatan:** Gunakan `-U kasir_user` (bukan `sudo -u postgres`) saat menjalankan `psql -f` agar seluruh tabel dan sequence otomatis dimiliki oleh `kasir_user` sehingga aplikasi Node.js tidak terkena error `permission denied`.

> **PERINGATAN PENTING:** File `database/schema.sql` (baik lewat `npm run db:schema`, `npm run db:setup`, maupun `psql -f database/schema.sql`) menjalankan `DROP TABLE IF EXISTS ... CASCADE`. **Hanya jalankan sekali saat instalasi awal** — jangan pernah dijalankan lagi jika database sudah berisi data transaksi asli!

---

## Tahap 6 — Jalankan Aplikasi dengan PM2

Jalankan `server.js` menggunakan PM2:

```bash
cd /var/www/kasir-toko
pm2 start server.js --name kasir-toko
```

Cek status proses dan pastikan statusnya `online`:

```bash
pm2 status
pm2 logs kasir-toko --lines 20
```

Uji endpoint health-check secara lokal di dalam VPS:

```bash
curl http://127.0.0.1:3000/health
```

Jika berhasil, akan muncul JSON seperti:

```json
{"status":"ok","data":{"database":"kasir_toko","waktu":"..."}}
```

### Aktifkan Auto-Start PM2 Saat VPS Reboot

1. Jalankan perintah berikut:
   ```bash
   pm2 startup
   ```
2. PM2 akan mencetak 1 baris perintah panjang diawali `sudo env PATH=...`. **Copy-paste dan jalankan baris tersebut** di terminal!
3. Setelah itu, simpan daftar proses PM2 saat ini:
   ```bash
   pm2 save
   ```

Sekarang jika VPS di-restart, aplikasi `kasir-toko` akan menyala kembali secara otomatis.

---

## Tahap 7 — Install & Konfigurasi Caddy

### 1. Install Caddy dari repository resmi

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
```

Pastikan service Caddy aktif:

```bash
sudo systemctl enable --now caddy
```

### 2. Edit `/etc/caddy/Caddyfile`

Buka file konfigurasi Caddy:

```bash
sudo nano /etc/caddy/Caddyfile
```

Hapus konfigurasi contoh di dalamnya, lalu pilih salah satu konfigurasi berikut:

#### Opsi A — Menggunakan Domain (Otomatis HTTPS / SSL Gratis)

Pastikan DNS **A Record** domain Anda sudah mengarah ke IP VPS. Ganti `kasir.domainanda.com` dengan domain Anda:

```caddyfile
kasir.domainanda.com {
    encode gzip zstd
    reverse_proxy 127.0.0.1:3000
}
```

#### Opsi B — Tanpa Domain (Akses Langsung Pakai IP VPS via HTTP)

```caddyfile
:80 {
    encode gzip zstd
    reverse_proxy 127.0.0.1:3000
}
```

#### Bonus Keamanan (Sangat Disarankan): Tambahkan Password Login via Caddy Basic Auth

Karena aplikasi Kasir Toko ini adalah aplikasi single-user **tanpa halaman login bawaan**, siapa pun yang mengetahui URL VPS Anda bisa langsung membuka kasir atau menghapus data. Anda dapat memasang proteksi login cepat langsung di Caddy tanpa mengubah kode Node.js:

1. Buat hash password di CLI VPS:
   ```bash
   caddy hash-password
   ```
   Ketik password yang diinginkan, lalu salin hasil hash yang diawali `$2a$14$...`.

2. Tambahkan blok `basic_auth` di `/etc/caddy/Caddyfile` (contoh dengan domain):
   ```caddyfile
   kasir.domainanda.com {
       encode gzip zstd

       basic_auth {
           kasir $2a$14$PASTE_HASH_PASSWORD_DI_SINI
       }

       reverse_proxy 127.0.0.1:3000
   }
   ```
   *(Jika ingin endpoint `/health` tetap bisa diakses tanpa password untuk monitoring, bungkus `basic_auth` pada matcher tertentu, atau cukup login saat mengakses dari browser.)*

### 3. Validasi & Reload Caddy

Cek sintaks `Caddyfile` terlebih dahulu:

```bash
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
```

Jika muncul `Valid configuration`, reload Caddy:

```bash
sudo systemctl reload caddy
sudo systemctl status caddy --no-pager
```

---

## Tahap 8 — Verifikasi Deploy

1. **Uji dari terminal atau browser**:
   - Dengan domain: buka `https://kasir.domainanda.com` dan cek `https://kasir.domainanda.com/health`
   - Tanpa domain: buka `http://IP_VPS_ANDA` dan cek `http://IP_VPS_ANDA/health`
2. **Uji alur aplikasi di browser**:
   - Buka menu **Produk** -> coba tambah & edit produk.
   - Buka menu **Pembelian** -> coba restock 1 produk dan cek stok bertambah.
   - Buka menu **Kasir (Penjualan)** -> coba checkout dengan uang kurang (harus tampil pesan *ROLLBACK*), lalu coba checkout dengan uang cukup (harus tampil struk dan stok berkurang).
3. **Pastikan port `3000` tidak terbuka ke publik** (coba akses `http://IP_VPS_ANDA:3000` dari browser laptop — seharusnya timeout/ditolak karena firewall UFW).

---

## Perawatan Rutin di VPS

### 1. Cara Update Aplikasi (Redeploy setelah ubah kode)

```bash
cd /var/www/kasir-toko
git pull
npm ci --omit=dev
pm2 restart kasir-toko
```

> Jika Anda mengubah file `.env`, wajib sertakan flag `--update-env`:
> ```bash
> pm2 restart kasir-toko --update-env
> ```

### 2. Perintah PM2 yang Sering Dipakai

| Perintah | Fungsi |
| :--- | :--- |
| `pm2 status` | Melihat daftar aplikasi, status (`online`/`errored`), RAM, dan jumlah restart. |
| `pm2 logs kasir-toko` | Melihat log live (`console.log` dan `console.error`). Tekan `Ctrl + C` untuk keluar. |
| `pm2 restart kasir-toko` | Restart aplikasi. |
| `pm2 stop kasir-toko` | Menghentikan aplikasi sementara. |
| `pm2 monit` | Dashboard monitor CPU & RAM secara real-time di terminal. |

### 3. Backup & Restore Database PostgreSQL

**Backup database ke file `.sql`:**

```bash
mkdir -p ~/backup-db
pg_dump -h 127.0.0.1 -U kasir_user -d kasir_toko > ~/backup-db/kasir_toko_$(date +%F).sql
```

**Restore dari file backup:**

```bash
psql -h 127.0.0.1 -U kasir_user -d kasir_toko < ~/backup-db/kasir_toko_2026-12-05.sql
```

---

## Troubleshooting Umum

| Gejala | Penyebab Umum | Cara Cek & Solusi |
| :--- | :--- | :--- |
| **Browser menampilkan `502 Bad Gateway`** | Aplikasi Node.js di PM2 belum jalan, crash, atau port beda dengan `Caddyfile`. | Jalankan `pm2 status`, `pm2 logs kasir-toko --lines 50`, dan `curl http://127.0.0.1:3000/health`. Pastikan `PORT=3000` di `.env` cocok dengan `reverse_proxy 127.0.0.1:3000`. |
| **SSL / HTTPS di Caddy gagal terbit** | DNS A Record domain belum mengarah ke IP VPS, atau port `80`/`443` terblokir firewall VPS/cloud panel. | Cek DNS dengan `dig +short kasir.domainanda.com`, cek firewall `sudo ufw status`, cek juga *Security Group / Cloud Firewall* di dashboard penyedia VPS, lalu baca log Caddy: `sudo journalctl -u caddy -n 50 --no-pager`. |
| **Error `ECONNREFUSED 127.0.0.1:5432`** | Service PostgreSQL belum aktif. | Jalankan `sudo systemctl restart postgresql` lalu `sudo systemctl status postgresql`. |
| **Error `password authentication failed`** | Password atau `DB_USER` / `DB_NAME` di `.env` salah, atau PM2 belum memuat ulang `.env`. | Cek isi `.env`, pastikan cocok dengan user di Tahap 3, lalu jalankan `pm2 restart kasir-toko --update-env`. |
| **Error `permission denied for schema public`** | User PostgreSQL bukan owner database atau tidak punya izin di schema `public` (PostgreSQL 15+). | Jalankan `sudo -u postgres psql -d kasir_toko -c "ALTER DATABASE kasir_toko OWNER TO kasir_user; GRANT ALL ON SCHEMA public TO kasir_user;"`. |
