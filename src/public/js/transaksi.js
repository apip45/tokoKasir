// Script sederhana untuk mengelola daftar barang di halaman Kasir (Penjualan) dan Pembelian
(function () {
  function formatRupiah(angka) {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Number(angka) || 0);
  }

  // =========================================================
  // 1. Halaman Kasir (Penjualan)
  // =========================================================
  const kasirForm = document.getElementById('formKasir');
  if (kasirForm) {
    const cart = [];
    const cartBody = document.getElementById('cartBody');
    const totalDisplay = document.getElementById('totalDisplay');
    const kembalianDisplay = document.getElementById('kembalianDisplay');
    const pembayaranInput = document.getElementById('pembayaran');
    const itemsInput = document.getElementById('itemsJson');
    const btnBayarUangPas = document.getElementById('btnUangPas');

    function hitungTotal() {
      return cart.reduce((sum, item) => sum + item.harga_jual * item.jumlah, 0);
    }

    function updateRingkasan() {
      const total = hitungTotal();
      const bayar = Number(pembayaranInput.value) || 0;
      const selisih = bayar - total;

      totalDisplay.textContent = formatRupiah(total);
      if (bayar === 0 && total > 0) {
        kembalianDisplay.textContent = '-';
        kembalianDisplay.className = 'fw-bold text-muted';
      } else if (selisih < 0) {
        kembalianDisplay.textContent = `Kurang ${formatRupiah(Math.abs(selisih))}`;
        kembalianDisplay.className = 'fw-bold text-danger';
      } else {
        kembalianDisplay.textContent = formatRupiah(selisih);
        kembalianDisplay.className = 'fw-bold text-success';
      }

      itemsInput.value = JSON.stringify(
        cart.map((item) => ({
          id_produk: item.id_produk,
          jumlah: item.jumlah,
        }))
      );
    }

    function renderCart() {
      if (cart.length === 0) {
        cartBody.innerHTML =
          '<tr><td colspan="5" class="text-center text-muted py-3">Belum ada barang di keranjang.</td></tr>';
        updateRingkasan();
        return;
      }

      cartBody.innerHTML = cart
        .map((item, idx) => {
          const overStock = item.jumlah > item.stok;
          const subtotal = item.harga_jual * item.jumlah;
          return `
            <tr data-row-index="${idx}">
              <td>
                <div class="fw-semibold">${item.nama_produk}</div>
                <small class="cart-stock-hint ${overStock ? 'text-danger fw-semibold' : 'text-muted'}">
                  Stok tersedia: ${item.stok}${overStock ? ' (Melebihi stok - uji Strict/Savepoint)' : ''}
                </small>
              </td>
              <td class="text-end">${formatRupiah(item.harga_jual)}</td>
              <td style="width: 95px;">
                <input
                  type="number"
                  class="form-control form-control-sm text-center cart-qty"
                  data-index="${idx}"
                  value="${item.jumlah}"
                  min="1"
                  step="1"
                />
              </td>
              <td class="text-end cart-subtotal">${formatRupiah(subtotal)}</td>
              <td class="text-center" style="width: 55px;">
                <button
                  type="button"
                  class="btn btn-sm btn-outline-danger cart-remove"
                  data-index="${idx}"
                >&times;</button>
              </td>
            </tr>
          `;
        })
        .join('');

      updateRingkasan();
    }

    document.querySelectorAll('.btn-add-produk').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        const nama = btn.dataset.nama;
        const harga = Number(btn.dataset.harga);
        const stok = Number(btn.dataset.stok);

        const existing = cart.find((item) => item.id_produk === id);
        if (existing) {
          existing.jumlah += 1;
        } else {
          cart.push({
            id_produk: id,
            nama_produk: nama,
            harga_jual: harga,
            stok,
            jumlah: 1,
          });
        }
        renderCart();
      });
    });

    cartBody.addEventListener('input', (e) => {
      if (e.target.classList.contains('cart-qty')) {
        const idx = Number(e.target.dataset.index);
        const item = cart[idx];
        item.jumlah = Number(e.target.value) || 0;

        const tr = e.target.closest('tr');
        const overStock = item.jumlah > item.stok;
        const hintEl = tr.querySelector('.cart-stock-hint');
        const subEl = tr.querySelector('.cart-subtotal');

        hintEl.className = `cart-stock-hint ${overStock ? 'text-danger fw-semibold' : 'text-muted'}`;
        hintEl.textContent = `Stok tersedia: ${item.stok}${
          overStock ? ' (Melebihi stok - uji Strict/Savepoint)' : ''
        }`;
        subEl.textContent = formatRupiah(item.harga_jual * item.jumlah);

        updateRingkasan();
      }
    });

    cartBody.addEventListener('click', (e) => {
      if (e.target.classList.contains('cart-remove')) {
        const idx = Number(e.target.dataset.index);
        cart.splice(idx, 1);
        renderCart();
      }
    });

    pembayaranInput.addEventListener('input', updateRingkasan);

    if (btnBayarUangPas) {
      btnBayarUangPas.addEventListener('click', () => {
        pembayaranInput.value = hitungTotal();
        updateRingkasan();
      });
    }

    kasirForm.addEventListener('submit', (e) => {
      if (cart.length === 0) {
        e.preventDefault();
        alert('Pilih minimal 1 barang ke keranjang terlebih dahulu.');
        return;
      }
      updateRingkasan();
    });

    renderCart();
  }

  // =========================================================
  // 2. Halaman Tambah Pembelian (Restock)
  // =========================================================
  const pembelianForm = document.getElementById('formPembelian');
  if (pembelianForm) {
    const tbody = document.getElementById('pembelianRows');
    const rowTemplate = document.getElementById('pembelianRowTemplate');
    const btnTambahBaris = document.getElementById('btnTambahBaris');
    const totalBeliDisplay = document.getElementById('totalPembelianDisplay');
    const itemsBeliInput = document.getElementById('pembelianItemsJson');

    function recalcPembelian() {
      let total = 0;
      const items = [];

      tbody.querySelectorAll('tr').forEach((tr) => {
        const selectEl = tr.querySelector('.beli-produk');
        const qtyEl = tr.querySelector('.beli-qty');
        const hargaEl = tr.querySelector('.beli-harga');
        const subEl = tr.querySelector('.beli-subtotal');

        const idProduk = Number(selectEl.value);
        const jumlah = Number(qtyEl.value);
        const hargaBeli = Number(hargaEl.value);
        const sub = (Number.isFinite(jumlah) ? jumlah : 0) * (Number.isFinite(hargaBeli) ? hargaBeli : 0);

        subEl.textContent = formatRupiah(sub > 0 ? sub : 0);
        if (sub > 0) total += sub;

        if (selectEl.value !== '') {
          items.push({
            id_produk: idProduk,
            jumlah,
            harga_beli: hargaBeli,
          });
        }
      });

      totalBeliDisplay.textContent = formatRupiah(total);
      itemsBeliInput.value = JSON.stringify(items);
    }

    function tambahBaris() {
      const clone = rowTemplate.content.cloneNode(true);
      tbody.appendChild(clone);
      recalcPembelian();
    }

    tbody.addEventListener('change', (e) => {
      if (e.target.classList.contains('beli-produk')) {
        const selectedOption = e.target.options[e.target.selectedIndex];
        const defaultHarga = selectedOption ? selectedOption.dataset.hargaBeli : '';
        const tr = e.target.closest('tr');
        const hargaEl = tr.querySelector('.beli-harga');
        if (defaultHarga !== undefined && defaultHarga !== '') {
          hargaEl.value = defaultHarga;
        }
        recalcPembelian();
      }
    });

    tbody.addEventListener('input', () => recalcPembelian());

    tbody.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-hapus-baris')) {
        if (tbody.querySelectorAll('tr').length > 1) {
          e.target.closest('tr').remove();
          recalcPembelian();
        }
      }
    });

    btnTambahBaris.addEventListener('click', tambahBaris);

    pembelianForm.addEventListener('submit', (e) => {
      recalcPembelian();
      const parsed = JSON.parse(itemsBeliInput.value || '[]');
      if (parsed.length === 0) {
        e.preventDefault();
        alert('Pilih minimal 1 produk yang dibeli.');
      }
    });

    // Baris awal pertama
    tambahBaris();
  }
})();
