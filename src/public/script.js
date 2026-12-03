// Format angka ke Rupiah (contoh: 15000 -> "Rp 15.000")
function keRupiah(angka) {
  return 'Rp ' + (Number(angka) || 0).toLocaleString('id-ID');
}

// =========================================================
// 1. BAGIAN PENJUALAN / KASIR
// =========================================================

// Filter daftar produk di sebelah kiri tanpa reload halaman
function cariProduk(kataKunci) {
  const cari = kataKunci.toLowerCase();
  const daftarBaris = document.querySelectorAll('.baris-produk');
  for (let i = 0; i < daftarBaris.length; i++) {
    const nama = daftarBaris[i].dataset.nama;
    daftarBaris[i].style.display = nama.includes(cari) ? '' : 'none';
  }
}

// Tambah produk ke tabel keranjang sebelah kanan
function tambahKeKeranjang(tombol) {
  const id = tombol.dataset.id;
  const nama = tombol.dataset.nama;
  const harga = Number(tombol.dataset.harga);
  const stok = Number(tombol.dataset.stok);

  const isiKeranjang = document.getElementById('isiKeranjang');

  // Jika produk sudah ada di keranjang, cukup tambah qty (+1)
  const barisLama = document.getElementById('item-' + id);
  if (barisLama) {
    const inputQty = barisLama.querySelector('input[name="jumlah"]');
    inputQty.value = Number(inputQty.value) + 1;
    hitungTotal();
    return;
  }

  // Hapus tulisan "Belum ada barang" jika masih tampil
  const barisKosong = document.getElementById('barisKosong');
  if (barisKosong) {
    barisKosong.remove();
  }

  // Buat baris baru dengan input HTML name="id_produk" dan name="jumlah"
  const tr = document.createElement('tr');
  tr.id = 'item-' + id;
  tr.className = 'baris-item';
  tr.dataset.harga = harga;
  tr.dataset.stok = stok;
  tr.innerHTML =
    '<td>' +
    '  <div class="fw-semibold nama-item"></div>' +
    '  <small class="text-muted info-stok">Stok tersedia: ' + stok + '</small>' +
    '  <input type="hidden" name="id_produk" value="' + id + '" />' +
    '</td>' +
    '<td class="text-end">' + keRupiah(harga) + '</td>' +
    '<td>' +
    '  <input type="number" name="jumlah" class="form-control form-control-sm text-center" value="1" min="1" step="1" oninput="hitungTotal()" />' +
    '</td>' +
    '<td class="text-end subtotal-baris">' + keRupiah(harga) + '</td>' +
    '<td class="text-center">' +
    '  <button type="button" class="btn btn-sm btn-outline-danger" onclick="hapusBaris(this)">&times;</button>' +
    '</td>';

  tr.querySelector('.nama-item').textContent = nama;
  isiKeranjang.appendChild(tr);

  hitungTotal();
}

// Hapus 1 barang dari keranjang
function hapusBaris(tombol) {
  tombol.closest('tr').remove();

  const isiKeranjang = document.getElementById('isiKeranjang');
  if (isiKeranjang.querySelectorAll('.baris-item').length === 0) {
    isiKeranjang.innerHTML =
      '<tr id="barisKosong"><td colspan="5" class="text-center text-muted py-3">Belum ada barang di keranjang.</td></tr>';
  }

  hitungTotal();
}

// Hitung ulang subtotal tiap baris, total belanja, dan kembalian
function hitungTotal() {
  const daftarItem = document.querySelectorAll('#isiKeranjang .baris-item');
  let total = 0;

  for (let i = 0; i < daftarItem.length; i++) {
    const baris = daftarItem[i];
    const harga = Number(baris.dataset.harga);
    const stok = Number(baris.dataset.stok);
    const jumlah = Number(baris.querySelector('input[name="jumlah"]').value) || 0;
    const subtotal = harga * jumlah;

    baris.querySelector('.subtotal-baris').textContent = keRupiah(subtotal);

    const infoStok = baris.querySelector('.info-stok');
    if (jumlah > stok) {
      infoStok.className = 'text-danger fw-semibold info-stok';
      infoStok.textContent = 'Stok tersedia: ' + stok + ' (Melebihi stok)';
    } else {
      infoStok.className = 'text-muted info-stok';
      infoStok.textContent = 'Stok tersedia: ' + stok;
    }

    total = total + subtotal;
  }

  document.getElementById('totalBelanja').textContent = keRupiah(total);

  const bayar = Number(document.getElementById('inputPembayaran').value) || 0;
  const selisih = bayar - total;
  const tampilKembalian = document.getElementById('tampilKembalian');

  if (bayar === 0 && total > 0) {
    tampilKembalian.textContent = '-';
    tampilKembalian.className = 'fw-bold text-muted';
  } else if (selisih < 0) {
    tampilKembalian.textContent = 'Kurang ' + keRupiah(Math.abs(selisih));
    tampilKembalian.className = 'fw-bold text-danger';
  } else {
    tampilKembalian.textContent = keRupiah(selisih);
    tampilKembalian.className = 'fw-bold text-success';
  }

  return total;
}

// Isi otomatis nominal pembayaran sesuai total belanja
function isiUangPas() {
  const total = hitungTotal();
  document.getElementById('inputPembayaran').value = total;
  hitungTotal();
}

// Cek keranjang tidak kosong sebelum form dikirim
function cekKeranjang() {
  const jumlahBaris = document.querySelectorAll('#isiKeranjang .baris-item').length;
  if (jumlahBaris === 0) {
    alert('Pilih minimal 1 barang ke keranjang terlebih dahulu.');
    return false;
  }
  return true;
}

// =========================================================
// 2. BAGIAN PEMBELIAN / RESTOCK
// =========================================================

// Tambah 1 baris input produk baru dari template
function tambahBarisBeli() {
  const template = document.getElementById('templateBarisBeli');
  const barisBaru = template.content.cloneNode(true);
  document.getElementById('daftarBarisBeli').appendChild(barisBaru);
  hitungTotalPembelian();
}

// Otomatis isi harga beli sesuai produk yang dipilih
function saatPilihProduk(select) {
  const opsi = select.options[select.selectedIndex];
  const baris = select.closest('tr');
  const inputHarga = baris.querySelector('input[name="harga_beli"]');
  inputHarga.value = opsi.dataset.hargaBeli || 0;
  hitungTotalPembelian();
}

// Hapus baris pembelian (sisakan minimal 1 baris)
function hapusBarisBeli(tombol) {
  const daftarBaris = document.querySelectorAll('#daftarBarisBeli .baris-beli');
  if (daftarBaris.length > 1) {
    tombol.closest('tr').remove();
    hitungTotalPembelian();
  }
}

// Hitung ulang subtotal tiap baris dan total pembelian
function hitungTotalPembelian() {
  const daftarBaris = document.querySelectorAll('#daftarBarisBeli .baris-beli');
  let total = 0;

  for (let i = 0; i < daftarBaris.length; i++) {
    const baris = daftarBaris[i];
    const jumlah = Number(baris.querySelector('input[name="jumlah"]').value) || 0;
    const harga = Number(baris.querySelector('input[name="harga_beli"]').value) || 0;
    const subtotal = jumlah * harga;

    baris.querySelector('.subtotal-baris').textContent = keRupiah(subtotal);
    total = total + subtotal;
  }

  document.getElementById('totalPembelian').textContent = keRupiah(total);
}

// Cek minimal ada 1 produk dipilih sebelum kirim form
function cekFormPembelian() {
  const daftarSelect = document.querySelectorAll('#daftarBarisBeli select[name="id_produk"]');
  for (let i = 0; i < daftarSelect.length; i++) {
    if (daftarSelect[i].value !== '') {
      return true;
    }
  }
  alert('Pilih minimal 1 produk yang dibeli terlebih dahulu.');
  return false;
}

// Jika sedang berada di halaman Pembelian, tampilkan 1 baris pertama secara otomatis
if (document.getElementById('daftarBarisBeli')) {
  tambahBarisBeli();
}
