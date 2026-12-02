// Fungsi bantu format angka menjadi Rupiah
function formatRupiah(angka) {
  const nilai = Number(angka) || 0;
  return 'Rp ' + nilai.toLocaleString('id-ID');
}

// =========================================================
// 1. LOGIKA KERANJANG HALAMAN KASIR (PENJUALAN)
// =========================================================
const formKasir = document.getElementById('formKasir');

if (formKasir) {
  const keranjang = [];
  const cartBody = document.getElementById('cartBody');
  const totalDisplay = document.getElementById('totalDisplay');
  const kembalianDisplay = document.getElementById('kembalianDisplay');
  const pembayaranInput = document.getElementById('pembayaran');
  const itemsInput = document.getElementById('itemsJson');
  const btnUangPas = document.getElementById('btnUangPas');

  function hitungTotalKeranjang() {
    let total = 0;
    for (let i = 0; i < keranjang.length; i++) {
      total = total + keranjang[i].harga_jual * keranjang[i].jumlah;
    }
    return total;
  }

  function updateRingkasan() {
    const total = hitungTotalKeranjang();
    const bayar = Number(pembayaranInput.value) || 0;
    const selisih = bayar - total;

    totalDisplay.textContent = formatRupiah(total);

    if (bayar === 0 && total > 0) {
      kembalianDisplay.textContent = '-';
      kembalianDisplay.className = 'fw-bold text-muted';
    } else if (selisih < 0) {
      kembalianDisplay.textContent = 'Kurang ' + formatRupiah(Math.abs(selisih));
      kembalianDisplay.className = 'fw-bold text-danger';
    } else {
      kembalianDisplay.textContent = formatRupiah(selisih);
      kembalianDisplay.className = 'fw-bold text-success';
    }

    // Simpan isi keranjang ke input hidden untuk dikirim ke server
    const dataKirim = [];
    for (let i = 0; i < keranjang.length; i++) {
      dataKirim.push({
        id_produk: keranjang[i].id_produk,
        jumlah: keranjang[i].jumlah,
      });
    }
    itemsInput.value = JSON.stringify(dataKirim);
  }

  function tampilkanKeranjang() {
    if (keranjang.length === 0) {
      cartBody.innerHTML =
        '<tr><td colspan="5" class="text-center text-muted py-3">Belum ada barang di keranjang.</td></tr>';
      updateRingkasan();
      return;
    }

    let html = '';
    for (let i = 0; i < keranjang.length; i++) {
      const item = keranjang[i];
      const melebihiStok = item.jumlah > item.stok;
      const subtotal = item.harga_jual * item.jumlah;
      const warnaStok = melebihiStok ? 'text-danger fw-semibold' : 'text-muted';
      const ketStok = melebihiStok ? ' (Melebihi stok)' : '';

      html +=
        '<tr>' +
        '  <td>' +
        '    <div class="fw-semibold">' + item.nama_produk + '</div>' +
        '    <small class="cart-stock-hint ' + warnaStok + '">Stok tersedia: ' + item.stok + ketStok + '</small>' +
        '  </td>' +
        '  <td class="text-end">' + formatRupiah(item.harga_jual) + '</td>' +
        '  <td style="width: 95px;">' +
        '    <input type="number" class="form-control form-control-sm text-center cart-qty" data-index="' + i + '" value="' + item.jumlah + '" min="1" step="1" />' +
        '  </td>' +
        '  <td class="text-end cart-subtotal">' + formatRupiah(subtotal) + '</td>' +
        '  <td class="text-center" style="width: 55px;">' +
        '    <button type="button" class="btn btn-sm btn-outline-danger cart-remove" data-index="' + i + '">&times;</button>' +
        '  </td>' +
        '</tr>';
    }

    cartBody.innerHTML = html;
    updateRingkasan();
  }

  // Tombol "+ Tambah" pada setiap baris produk
  const tombolTambah = document.querySelectorAll('.btn-add-produk');
  for (let i = 0; i < tombolTambah.length; i++) {
    tombolTambah[i].addEventListener('click', function () {
      const id = Number(this.dataset.id);
      const nama = this.dataset.nama;
      const harga = Number(this.dataset.harga);
      const stok = Number(this.dataset.stok);

      // Cek apakah barang sudah ada di keranjang
      let sudahAda = false;
      for (let j = 0; j < keranjang.length; j++) {
        if (keranjang[j].id_produk === id) {
          keranjang[j].jumlah = keranjang[j].jumlah + 1;
          sudahAda = true;
          break;
        }
      }

      if (!sudahAda) {
        keranjang.push({
          id_produk: id,
          nama_produk: nama,
          harga_jual: harga,
          stok: stok,
          jumlah: 1,
        });
      }

      tampilkanKeranjang();
    });
  }

  // Saat kasir mengubah jumlah (qty)
  cartBody.addEventListener('input', function (e) {
    if (e.target.classList.contains('cart-qty')) {
      const idx = Number(e.target.dataset.index);
      const item = keranjang[idx];
      item.jumlah = Number(e.target.value) || 0;

      const baris = e.target.closest('tr');
      const melebihiStok = item.jumlah > item.stok;
      const hint = baris.querySelector('.cart-stock-hint');
      const sub = baris.querySelector('.cart-subtotal');

      hint.className = 'cart-stock-hint ' + (melebihiStok ? 'text-danger fw-semibold' : 'text-muted');
      hint.textContent = 'Stok tersedia: ' + item.stok + (melebihiStok ? ' (Melebihi stok)' : '');
      sub.textContent = formatRupiah(item.harga_jual * item.jumlah);

      updateRingkasan();
    }
  });

  // Saat kasir klik tombol hapus item (x)
  cartBody.addEventListener('click', function (e) {
    if (e.target.classList.contains('cart-remove')) {
      const idx = Number(e.target.dataset.index);
      keranjang.splice(idx, 1);
      tampilkanKeranjang();
    }
  });

  pembayaranInput.addEventListener('input', updateRingkasan);

  if (btnUangPas) {
    btnUangPas.addEventListener('click', function () {
      pembayaranInput.value = hitungTotalKeranjang();
      updateRingkasan();
    });
  }

  formKasir.addEventListener('submit', function (e) {
    if (keranjang.length === 0) {
      e.preventDefault();
      alert('Pilih minimal 1 barang terlebih dahulu.');
      return;
    }
    updateRingkasan();
  });

  tampilkanKeranjang();
}

// =========================================================
// 2. LOGIKA FORM TAMBAH PEMBELIAN (RESTOCK)
// =========================================================
const formPembelian = document.getElementById('formPembelian');

if (formPembelian) {
  const tbody = document.getElementById('pembelianRows');
  const templateBaris = document.getElementById('pembelianRowTemplate');
  const btnTambahBaris = document.getElementById('btnTambahBaris');
  const totalDisplay = document.getElementById('totalPembelianDisplay');
  const itemsInput = document.getElementById('pembelianItemsJson');

  function hitungTotalPembelian() {
    let total = 0;
    const daftarBarang = [];
    const semuaBaris = tbody.querySelectorAll('tr');

    for (let i = 0; i < semuaBaris.length; i++) {
      const tr = semuaBaris[i];
      const selectProduk = tr.querySelector('.beli-produk');
      const inputQty = tr.querySelector('.beli-qty');
      const inputHarga = tr.querySelector('.beli-harga');
      const teksSubtotal = tr.querySelector('.beli-subtotal');

      const idProduk = Number(selectProduk.value);
      const jumlah = Number(inputQty.value) || 0;
      const hargaBeli = Number(inputHarga.value) || 0;
      const subtotal = jumlah * hargaBeli;

      teksSubtotal.textContent = formatRupiah(subtotal > 0 ? subtotal : 0);
      if (subtotal > 0) {
        total = total + subtotal;
      }

      if (selectProduk.value !== '') {
        daftarBarang.push({
          id_produk: idProduk,
          jumlah: jumlah,
          harga_beli: hargaBeli,
        });
      }
    }

    totalDisplay.textContent = formatRupiah(total);
    itemsInput.value = JSON.stringify(daftarBarang);
  }

  function tambahBaris() {
    const barisBaru = templateBaris.content.cloneNode(true);
    tbody.appendChild(barisBaru);
    hitungTotalPembelian();
  }

  // Isi otomatis harga beli saat memilih produk
  tbody.addEventListener('change', function (e) {
    if (e.target.classList.contains('beli-produk')) {
      const opsiDipilih = e.target.options[e.target.selectedIndex];
      const hargaDefault = opsiDipilih ? opsiDipilih.dataset.hargaBeli : '';
      const tr = e.target.closest('tr');
      const inputHarga = tr.querySelector('.beli-harga');

      if (hargaDefault !== undefined && hargaDefault !== '') {
        inputHarga.value = hargaDefault;
      }
      hitungTotalPembelian();
    }
  });

  tbody.addEventListener('input', hitungTotalPembelian);

  tbody.addEventListener('click', function (e) {
    if (e.target.classList.contains('btn-hapus-baris')) {
      if (tbody.querySelectorAll('tr').length > 1) {
        e.target.closest('tr').remove();
        hitungTotalPembelian();
      }
    }
  });

  btnTambahBaris.addEventListener('click', tambahBaris);

  formPembelian.addEventListener('submit', function (e) {
    hitungTotalPembelian();
    const daftar = JSON.parse(itemsInput.value || '[]');
    if (daftar.length === 0) {
      e.preventDefault();
      alert('Pilih minimal 1 produk yang dibeli.');
    }
  });

  // Tampilkan 1 baris kosong saat halaman pertama dibuka
  tambahBaris();
}
