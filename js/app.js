// Hemi's Store — Storefront, Shopping Cart, Checkout & Admin Dashboard (jQuery + Bootstrap 5 + DataTables)
$(function () {
  // The 10 product fields in the exact order of the inventory table columns
  const FIELDS = [
    { name: 'name',        label: 'Name',        type: 'text',   size: 20, max: 150 },
    { name: 'brand',       label: 'Brand',       type: 'text',   size: 15, max: 100 },
    { name: 'code',        label: 'Code',        type: 'text',   size: 12, max: 20 },
    { name: 'category',    label: 'Category',    type: 'text',   size: 12, max: 50 },
    { name: 'supplier',    label: 'Supplier',    type: 'text',   size: 14, max: 100 },
    { name: 'mfg_year',    label: 'Year',        type: 'number', size: 6 },
    { name: 'price',       label: 'Price',       type: 'number', size: 8 },
    { name: 'quantity',    label: 'Qty',         type: 'number', size: 5 },
    { name: 'color',       label: 'Colour',      type: 'text',   size: 10, max: 30 },
    { name: 'description', label: 'Description', type: 'text',   size: 40, max: 500 }
  ];

  const ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
  const FREE_SHIPPING_THRESHOLD = 3000;
  const FLAT_SHIPPING_FEE = 250;
  const CART_STORAGE_KEY = 'hemis_store_cart_v1';

  const COLOR_MAP = {
    black: '#111827', white: '#f8fafc', silver: '#cbd5e1', gray: '#9ca3af', grey: '#9ca3af',
    blue: '#2563eb', navy: '#1e3a8a', red: '#dc2626', crimson: '#b91c1c', green: '#15803d',
    brown: '#7c2d12', tan: '#b45309', pink: '#ec4899', purple: '#7c3aed', yellow: '#eab308',
    gold: '#ca8a04', orange: '#ea580c', beige: '#d6d3d1'
  };

  let products = [];
  let orders = [];
  let cart = loadCartFromStorage();
  let loggedIn = false;
  let activeCategory = '';
  let rowToDelete = null;
  let orderIdToDelete = null;
  let quickViewProduct = null;
  let quickViewQty = 1;

  // Bootstrap instances
  const toastEl = document.getElementById('toast');
  const toast = new bootstrap.Toast(toastEl, { delay: 3200 });
  const deleteModal = new bootstrap.Modal('#deleteModal');
  const deleteOrderModal = new bootstrap.Modal('#deleteOrderModal');
  const productModal = new bootstrap.Modal('#productModal');
  const checkoutModal = new bootstrap.Modal('#checkoutModal');
  const thankYouModal = new bootstrap.Modal('#thankYouModal');
  const orderDetailModal = new bootstrap.Modal('#orderDetailModal');
  const cartOffcanvas = new bootstrap.Offcanvas('#cartOffcanvas');

  // ---------- Helpers ----------
  function escapeHtml(value) {
    return $('<div>').text(value ?? '').html();
  }

  function formatRs(amount) {
    const num = Number(amount) || 0;
    return 'Rs ' + num.toLocaleString('en-PK', { maximumFractionDigits: 2 });
  }

  function notify(message, ok = true) {
    $('#toast').removeClass('text-bg-success text-bg-danger').addClass(ok ? 'text-bg-success' : 'text-bg-danger');
    $('#toastText').text(message);
    toast.show();
  }

  // Use Vercel Node/Supabase API (/api) everywhere on Vercel & Node; fallback to api.php only on local XAMPP subfolder
  const IS_LOCAL_XAMPP =
    (location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
    (!location.port || location.port === '80' || location.port === '8080') &&
    /product[-_]?hub/i.test(location.pathname);
  const API_ENDPOINT = IS_LOCAL_XAMPP ? 'api.php' : '/api';

  function api(action, data) {
    return $.ajax({
      url: API_ENDPOINT + '?action=' + action,
      method: data ? 'POST' : 'GET',
      data: data,
      dataType: 'json',
      xhrFields: { withCredentials: true }
    });
  }

  function showError(xhr) {
    notify(
      (xhr.responseJSON && xhr.responseJSON.message) ||
      'Could not reach the store API. Please check your Supabase connection.',
      false
    );
    if (xhr.status === 401) {
      loggedIn = false;
      route();
    }
  }

  function button(colour, icon, title, cls) {
    return $('<button type="button">').addClass(`btn btn-sm btn-${colour} me-1 ${cls}`)
      .attr({ title: title, 'aria-label': title })
      .append($('<i>').addClass('bi bi-' + icon));
  }

  function input(field, value) {
    const el = $('<input class="form-control form-control-sm w-auto">')
      .attr({ type: field.type, name: field.name, size: field.size, placeholder: field.label, 'aria-label': field.label })
      .val(value);
    if (field.max) el.attr('maxlength', field.max);
    if (field.type === 'number') el.attr({ min: 0, step: field.name === 'price' ? '0.01' : '1' });
    return el;
  }

  function readInputs($row) {
    const data = {};
    $row.find('input').each(function () { data[this.name] = this.value.trim(); });
    return data;
  }

  function picture(product) {
    const words = {
      speaker:    /speaker|bluetooth|boombox|woofer/,
      sunglasses: /sunglass|aviator|eyewear|shades|glasses/,
      headphones: /headphone|earphone|headset|earbud|audio/,
      watch:      /watch|smartwatch|band|clock/,
      shoes:      /shoe|sneaker|jogger|boot|runner|footwear/,
      backpack:   /backpack|school bag|rucksack|laptop bag/,
      handbag:    /handbag|bag|purse|tote|clutch|wallet/,
      coffee:     /coffee|kettle|espresso|maker|brewer|tea/,
      lamp:       /lamp|light|desk|bulb/,
      facewash:   /wash|cream|lotion|shampoo|cleanser|serum|skincare|soap/
    };
    const text = ((product.name || '') + ' ' + (product.category || '')).toLowerCase();
    const match = Object.keys(words).find(key => words[key].test(text)) || 'box';
    return `images/${match}.jpg`;
  }

  function colorSwatchHex(colorName) {
    const key = String(colorName || '').trim().toLowerCase();
    return COLOR_MAP[key] || '#64748b';
  }

  // Deterministic realistic rating per product so it stays consistent across re-renders
  function productRating(product) {
    const seed = Number(product.id) || 1;
    const rating = (4.5 + ((seed * 7) % 5) * 0.1).toFixed(1);
    const reviews = 18 + ((seed * 19) % 74);
    return { rating, reviews };
  }

  function renderStarsHtml(ratingNum) {
    const full = Math.floor(Number(ratingNum));
    const half = (Number(ratingNum) - full) >= 0.4 ? 1 : 0;
    let html = '';
    for (let i = 0; i < full; i++) html += '<i class="bi bi-star-fill"></i>';
    if (half) html += '<i class="bi bi-star-half"></i>';
    return html;
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    const d = new Date(String(ts).replace(' ', 'T'));
    if (isNaN(d.getTime())) return ts;
    return d.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });
  }

  // ---------- Cart Persistence & Calculations ----------
  function loadCartFromStorage() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch { /* ignore storage errors */ }
  }

  function findProductById(id) {
    return products.find(p => Number(p.id) === Number(id));
  }

  function getCartItem(productId) {
    return cart.find(c => Number(c.id) === Number(productId));
  }

  // Keep cart synced with latest product prices & stock
  function syncCartWithProducts() {
    if (!products.length) return;
    let changed = false;
    cart = cart.filter(item => {
      const prod = findProductById(item.id);
      if (!prod || Number(prod.quantity) <= 0) {
        changed = true;
        return false;
      }
      if (item.quantity > Number(prod.quantity)) {
        item.quantity = Number(prod.quantity);
        changed = true;
      }
      item.name = prod.name;
      item.brand = prod.brand;
      item.price = Number(prod.price);
      item.color = prod.color;
      item.image = picture(prod);
      item.maxStock = Number(prod.quantity);
      return true;
    });
    if (changed) saveCart();
    renderCartUI();
  }

  function cartTotals() {
    const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = cart.reduce((sum, item) => sum + (Number(item.price) * item.quantity), 0);
    const shipping = itemCount === 0 ? 0 : (subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE);
    return { itemCount, subtotal, shipping, total: subtotal + shipping };
  }

  function bumpCartBadge() {
    const $badge = $('#navCartCount');
    $badge.addClass('bump');
    setTimeout(() => $badge.removeClass('bump'), 250);
  }

  function addToCart(productId, qtyToAdd = 1) {
    const prod = findProductById(productId);
    if (!prod) return;
    const stock = Number(prod.quantity);
    if (stock <= 0) {
      notify(`${prod.name} is currently out of stock.`, false);
      return;
    }

    const existing = getCartItem(productId);
    const newQty = (existing ? existing.quantity : 0) + qtyToAdd;
    if (newQty > stock) {
      notify(`Only ${stock} unit(s) available in stock for ${prod.name}.`, false);
      return;
    }

    if (existing) {
      existing.quantity = newQty;
      existing.maxStock = stock;
    } else {
      cart.push({
        id: Number(prod.id),
        name: prod.name,
        brand: prod.brand,
        price: Number(prod.price),
        color: prod.color,
        image: picture(prod),
        quantity: qtyToAdd,
        maxStock: stock
      });
    }

    saveCart();
    renderCartUI();
    renderCards();
    bumpCartBadge();
    notify(`Added ${prod.name} to cart.`);
  }

  function updateCartQty(productId, delta) {
    const item = getCartItem(productId);
    if (!item) return;
    const prod = findProductById(productId);
    const maxStock = prod ? Number(prod.quantity) : (item.maxStock || 99);
    const nextQty = item.quantity + delta;

    if (nextQty <= 0) {
      removeFromCart(productId);
      return;
    }
    if (nextQty > maxStock) {
      notify(`Only ${maxStock} left in stock for ${item.name}.`, false);
      return;
    }
    item.quantity = nextQty;
    saveCart();
    renderCartUI();
    renderCards();
  }

  function removeFromCart(productId) {
    cart = cart.filter(item => Number(item.id) !== Number(productId));
    saveCart();
    renderCartUI();
    renderCards();
  }

  function clearCart() {
    cart = [];
    saveCart();
    renderCartUI();
    renderCards();
  }

  function renderCartUI() {
    const { itemCount, subtotal, shipping, total } = cartTotals();

    $('#navCartCount').text(itemCount);
    $('.hero-cart-count').text(itemCount);
    $('#cartDrawerSubtitle').text(`${itemCount} ${itemCount === 1 ? 'item' : 'items'} selected`);

    if (!cart.length) {
      $('#emptyCartState').removeClass('d-none');
      $('#cartItemsList, #cartFooter, #shippingProgressBox').addClass('d-none');
      return;
    }

    $('#emptyCartState').addClass('d-none');
    $('#cartItemsList, #cartFooter, #shippingProgressBox').removeClass('d-none');

    // Free shipping progress bar
    const pct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));
    const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
    $('#shippingProgressBar').css('width', pct + '%');
    $('#shippingProgressPct').text(pct + '%');
    if (remaining === 0) {
      $('#shippingProgressText').html('<i class="bi bi-check-circle-fill text-success me-1"></i>You unlocked FREE delivery!');
    } else {
      $('#shippingProgressText').html(`Add <strong>${formatRs(remaining)}</strong> more for FREE delivery`);
    }

    const $list = $('#cartItemsList').empty();
    cart.forEach(item => {
      const imgSrc = escapeHtml(item.image || 'images/box.jpg');
      $list.append(`
        <div class="cart-item-row" data-id="${item.id}">
          <img src="${imgSrc}" onerror="this.src='images/box.jpg'" class="cart-item-thumb" alt="${escapeHtml(item.name)}">
          <div class="flex-grow-1 min-w-0">
            <div class="d-flex justify-content-between align-items-start gap-2">
              <div class="min-w-0">
                <div class="fw-bold small text-truncate">${escapeHtml(item.name)}</div>
                <div class="text-secondary" style="font-size: 0.76rem;">${escapeHtml(item.brand)} &middot; ${escapeHtml(item.color)}</div>
              </div>
              <button type="button" class="btn btn-link btn-sm text-secondary p-0 remove-cart-item" data-id="${item.id}" title="Remove">
                <i class="bi bi-trash3"></i>
              </button>
            </div>
            <div class="d-flex justify-content-between align-items-center mt-2">
              <div class="qty-stepper">
                <button type="button" class="cart-qty-minus" data-id="${item.id}" aria-label="Decrease">&minus;</button>
                <span>${item.quantity}</span>
                <button type="button" class="cart-qty-plus" data-id="${item.id}" aria-label="Increase">+</button>
              </div>
              <div class="fw-bold small text-dark">${formatRs(item.price * item.quantity)}</div>
            </div>
          </div>
        </div>
      `);
    });

    $('#cartSubtotal').text(formatRs(subtotal));
    $('#cartShipping')
      .text(shipping === 0 ? 'FREE' : formatRs(shipping))
      .toggleClass('text-success', shipping === 0)
      .toggleClass('text-dark', shipping > 0);
    $('#cartTotal').text(formatRs(total));
  }

  // ---------- Quick View Modal ----------
  function openQuickView(productId) {
    const prod = findProductById(productId);
    if (!prod) return;
    quickViewProduct = prod;
    quickViewQty = 1;

    const { rating, reviews } = productRating(prod);
    const stock = Number(prod.quantity);

    $('#qvImage').attr('src', picture(prod)).attr('alt', prod.name).off('error').on('error', function () {
      this.src = 'images/box.jpg';
    });
    $('#qvCategory').text(prod.category);
    $('#qvBrand').text(prod.brand);
    $('#qvName').text(prod.name);
    $('#qvStars').html(renderStarsHtml(rating));
    $('#qvReviews').text(`${rating} (${reviews} reviews)`);
    $('#qvPrice').text(formatRs(prod.price));
    $('#qvDescription').text(prod.description);
    $('#qvColor').text(prod.color);
    $('#qvCode').text(prod.code);
    $('#qvSupplier').text(prod.supplier);
    $('#qvYear').text(prod.mfg_year);
    $('#qvQtyValue').text(1);

    if (stock <= 0) {
      $('#qvStockBadge').html('<span class="badge text-bg-danger rounded-pill">Out of Stock</span>');
      $('#qvQtyWrap').addClass('d-none');
      $('#qvAddToCartBtn').prop('disabled', true).html('<i class="bi bi-x-circle me-1"></i> Out of Stock');
    } else {
      const badgeCls = stock <= 5 ? 'text-bg-warning' : 'text-bg-success';
      const label = stock <= 5 ? `Only ${stock} left!` : `${stock} in stock`;
      $('#qvStockBadge').html(`<span class="badge ${badgeCls} rounded-pill">${label}</span>`);
      $('#qvQtyWrap').removeClass('d-none');
      $('#qvAddToCartBtn').prop('disabled', false).html('<i class="bi bi-bag-plus me-1"></i> Add to Cart');
    }

    productModal.show();
  }

  // ---------- Checkout Flow ----------
  function openCheckoutModal() {
    if (!cart.length) {
      notify('Your cart is empty.', false);
      return;
    }

    const { subtotal, shipping, total } = cartTotals();
    const $list = $('#checkoutItemsList').empty();
    cart.forEach(item => {
      $list.append(`
        <div class="d-flex align-items-center gap-3 py-2 border-bottom">
          <img src="${escapeHtml(item.image || 'images/box.jpg')}" onerror="this.src='images/box.jpg'" class="rounded-3 border object-fit-cover" style="width: 52px; height: 52px;" alt="">
          <div class="flex-grow-1 min-w-0">
            <div class="fw-semibold small text-truncate">${escapeHtml(item.name)}</div>
            <div class="text-secondary" style="font-size: 0.76rem;">Qty: ${item.quantity} &times; ${formatRs(item.price)}</div>
          </div>
          <div class="fw-bold small text-nowrap">${formatRs(item.price * item.quantity)}</div>
        </div>
      `);
    });

    $('#coSubtotal').text(formatRs(subtotal));
    $('#coShipping')
      .text(shipping === 0 ? 'FREE' : formatRs(shipping))
      .toggleClass('text-success', shipping === 0)
      .toggleClass('text-dark', shipping > 0);
    $('#coTotal').text(formatRs(total));
    $('#checkoutError').addClass('d-none').text('');

    cartOffcanvas.hide();
    setTimeout(() => checkoutModal.show(), 180);
  }

  // Payment card visual highlight
  $('#paymentOptions').on('change', 'input[name="payment_method"]', function () {
    $('#paymentOptions .payment-option').removeClass('selected');
    $(this).closest('.payment-option').addClass('selected');
  });

  $('#checkoutForm').on('submit', function (e) {
    e.preventDefault();
    if (!cart.length) {
      notify('Your cart is empty.', false);
      return;
    }

    const name = $('#coName').val().trim();
    const phone = $('#coPhone').val().trim();
    const email = $('#coEmail').val().trim();
    const city = $('#coCity').val().trim();
    const address = $('#coAddress').val().trim();
    const notes = $('#coNotes').val().trim();
    const paymentMethod = $('input[name="payment_method"]:checked').val() || 'Cash on Delivery';

    if (!name || !phone || !city || !address) {
      $('#checkoutError').removeClass('d-none').text('Please fill in your full name, phone number, city, and delivery address.');
      return;
    }
    $('#checkoutError').addClass('d-none').text('');

    const $btn = $('#checkoutProceedBtn');
    const originalHtml = $btn.html();
    $btn.prop('disabled', true).html('<span class="spinner-border spinner-border-sm me-2"></span>Placing Order...');

    const payload = {
      customer_name: name,
      customer_phone: phone,
      customer_email: email,
      city: city,
      shipping_address: address,
      payment_method: paymentMethod,
      notes: notes,
      items: JSON.stringify(cart.map(c => ({ id: c.id, quantity: c.quantity })))
    };

    api('checkout', payload)
      .done(res => {
        const order = res.order || {};
        const totalItems = (order.items || []).reduce((s, it) => s + Number(it.quantity), 0);

        clearCart();
        this.reset();
        $('#paymentOptions .payment-option').removeClass('selected').first().addClass('selected');
        $('#paymentOptions input[type="radio"]').first().prop('checked', true);

        checkoutModal.hide();

        // Populate and display "Thanks for coming!" modal
        $('#tyOrderNumber').text('#' + (order.order_number || 'ORD'));
        $('#tyCustomer').text(order.customer_name || name);
        $('#tyItemCount').text(`${totalItems} ${totalItems === 1 ? 'item' : 'items'}`);
        $('#tyPayment').text(order.payment_method || paymentMethod);
        $('#tyTotal').text(formatRs(order.total_amount));

        setTimeout(() => thankYouModal.show(), 220);

        // Refresh products (updated stock) & orders if logged in
        loadProducts(loggedIn);
        if (loggedIn) loadOrders();
      })
      .fail(xhr => {
        $('#checkoutError')
          .removeClass('d-none')
          .text((xhr.responseJSON && xhr.responseJSON.message) || 'Could not place order. Please check your Supabase connection.');
      })
      .always(() => {
        $btn.prop('disabled', false).html(originalHtml);
      });
  });

  // ---------- Landing Page Catalog Rendering ----------
  function renderCategoryPills(categories) {
    const $pills = $('#categoryPills').empty();
    const allBtn = $('<button type="button" class="cat-pill">').text('All Products').attr('data-cat', '')
      .toggleClass('active', activeCategory === '');
    $pills.append(allBtn);

    categories.forEach(cat => {
      const btn = $('<button type="button" class="cat-pill">').text(cat).attr('data-cat', cat)
        .toggleClass('active', activeCategory === cat);
      $pills.append(btn);
    });
  }

  function renderCards() {
    const term = ($('#searchBox').val() || '').toLowerCase().trim();
    const sortBy = $('#sortFilter').val() || 'newest';

    let shown = products.filter(p => {
      const catOk = !activeCategory || p.category === activeCategory;
      const hay = `${p.name} ${p.brand} ${p.category} ${p.color} ${p.description}`.toLowerCase();
      return catOk && (!term || hay.includes(term));
    });

    if (sortBy === 'price-asc') shown.sort((a, b) => Number(a.price) - Number(b.price));
    else if (sortBy === 'price-desc') shown.sort((a, b) => Number(b.price) - Number(a.price));
    else if (sortBy === 'name-asc') shown.sort((a, b) => a.name.localeCompare(b.name));
    else shown.sort((a, b) => Number(b.id) - Number(a.id));

    $('#catalogCountText').text(
      `Showing ${shown.length} of ${products.length} ${products.length === 1 ? 'product' : 'products'}` +
      (activeCategory ? ` in ${activeCategory}` : '')
    );

    const $grid = $('#productCards').empty();
    if (!shown.length) {
      $grid.append(`
        <div class="col-12 w-100 text-center text-secondary py-5">
          <i class="bi bi-search display-4 d-block mb-2 opacity-50"></i>
          <h5 class="fw-bold text-dark">No matching products found</h5>
          <p class="small mb-3">Try a different keyword or browse another category.</p>
          <button type="button" class="btn btn-outline-dark btn-sm rounded-pill px-3" id="resetFiltersBtn">Reset Filters</button>
        </div>
      `);
      return;
    }

    shown.forEach(p => {
      const stock = Number(p.quantity);
      const { rating, reviews } = productRating(p);
      const inCart = getCartItem(p.id);

      let stockBadge = `<span class="badge rounded-pill text-bg-success">${stock} in stock</span>`;
      if (stock <= 0) stockBadge = '<span class="badge rounded-pill text-bg-danger">Out of Stock</span>';
      else if (stock <= 5) stockBadge = `<span class="badge rounded-pill text-bg-warning">Only ${stock} left</span>`;

      let actionControl = '';
      if (stock <= 0) {
        actionControl = `<button type="button" class="btn btn-light border btn-sm rounded-pill px-3 text-secondary" disabled>Sold Out</button>`;
      } else if (inCart) {
        actionControl = `
          <div class="qty-stepper">
            <button type="button" class="card-qty-minus" data-id="${p.id}" aria-label="Decrease">&minus;</button>
            <span>${inCart.quantity}</span>
            <button type="button" class="card-qty-plus" data-id="${p.id}" aria-label="Increase">+</button>
          </div>
        `;
      } else {
        actionControl = `
          <button type="button" class="btn btn-brand btn-sm rounded-pill px-3 add-to-cart-btn" data-id="${p.id}">
            <i class="bi bi-bag-plus me-1"></i> Add to Cart
          </button>
        `;
      }

      $grid.append(`
        <div class="col">
          <article class="product-card">
            <div class="product-media open-quick-view" data-id="${p.id}">
              <img src="${escapeHtml(picture(p))}" onerror="this.src='images/box.jpg'" alt="${escapeHtml(p.name)}">
              <div class="product-badges">
                <span class="badge-glass">${escapeHtml(p.category)}</span>
                ${stockBadge}
              </div>
              <button type="button" class="quick-view-pill open-quick-view" data-id="${p.id}">
                <i class="bi bi-eye me-1"></i>Quick View
              </button>
            </div>
            <div class="p-3 d-flex flex-column flex-grow-1">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="product-brand">${escapeHtml(p.brand)}</span>
                <span class="small text-secondary"><span class="star-rating">${renderStarsHtml(rating)}</span> ${rating} (${reviews})</span>
              </div>
              <h3 class="product-title mb-1 open-quick-view" data-id="${p.id}">${escapeHtml(p.name)}</h3>
              <p class="product-desc mb-3">${escapeHtml(p.description)}</p>
              <div class="d-flex align-items-center gap-3 small text-secondary mb-3 mt-auto">
                <span><span class="color-dot me-1" style="background:${colorSwatchHex(p.color)}"></span>${escapeHtml(p.color)}</span>
                <span class="ms-auto font-monospace" style="font-size: 0.74rem;">${escapeHtml(p.code)}</span>
              </div>
              <div class="d-flex justify-content-between align-items-center gap-2 pt-2 border-top">
                <span class="price-tag">${formatRs(p.price)}</span>
                ${actionControl}
              </div>
            </div>
          </article>
        </div>
      `);
    });
  }

  function renderLanding() {
    const categories = [...new Set(products.map(p => p.category))].sort();
    if (activeCategory && !categories.includes(activeCategory)) activeCategory = '';

    $('#categoryFilter').empty().append(new Option('All categories', ''));
    categories.forEach(c => $('#categoryFilter').append(new Option(c, c)));
    $('#categoryFilter').val(activeCategory);

    renderCategoryPills(categories);

    $('#statProducts').text(products.length);
    $('#statCopies').text(products.reduce((sum, p) => sum + Number(p.quantity), 0));
    $('#statCategories').text(categories.length);

    syncCartWithProducts();
    renderCards();
    updateDashboardKPIs();
  }

  // ---------- Admin Dashboard KPIs ----------
  function updateDashboardKPIs() {
    const totalOrders = orders.length;
    const pendingOrders = orders.filter(o => o.status === 'Pending').length;
    const revenue = orders
      .filter(o => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
    const totalUnits = products.reduce((sum, p) => sum + Number(p.quantity), 0);
    const lowStockCount = products.filter(p => Number(p.quantity) <= 5).length;

    $('#kpiTotalOrders').text(totalOrders);
    $('#kpiPendingOrders').text(`${pendingOrders} pending`);
    $('#kpiRevenue').text(formatRs(revenue));
    $('#kpiProducts').text(products.length);
    $('#kpiTotalStock').text(`${totalUnits} total units in stock`);
    $('#kpiLowStock').text(lowStockCount);

    $('#tabOrdersBadge').text(totalOrders);
    $('#tabProductsBadge').text(products.length);
  }

  // ---------- Admin DataTable 1: Products Inventory ----------
  // Build top add-row before DataTables initializes
  $('#newRow').append($('<th>').append(button('success', 'plus-lg', 'Add product', 'add-btn')));
  FIELDS.forEach(f => $('#newRow').append($('<th class="fw-normal">').append(input(f, ''))));
  $('#newRow').append('<th></th>'); // hidden ID column

  const productActionButtons =
    button('primary', 'pencil-square', 'Edit', 'edit-btn').prop('outerHTML') +
    button('danger', 'trash', 'Delete', 'delete-btn').prop('outerHTML');

  const table = $('#productsTable').DataTable({
    data: [],
    order: [[FIELDS.length + 1, 'desc']],
    orderCellsTop: true,
    autoWidth: false,
    dom: "<'row mb-2'<'col-sm-6'l><'col-sm-6'f>><'table-responsive't><'row mt-2'<'col-sm-5'i><'col-sm-7'p>>",
    columns: [{ data: null, orderable: false, searchable: false, defaultContent: productActionButtons }]
      .concat(
        FIELDS.map(f => ({
          data: f.name,
          render: (v, type) => type === 'display' ? escapeHtml(v) : v
        })),
        { data: 'id', visible: false, searchable: false }
      )
  });

  // ---------- Admin DataTable 2: Customer Orders ----------
  const ordersTable = $('#ordersTable').DataTable({
    data: [],
    order: [[8, 'desc']], // newest order first (hidden ID column)
    autoWidth: false,
    language: {
      emptyTable: 'No customer orders yet. Orders placed via Checkout will appear here automatically!'
    },
    dom: "<'row mb-2'<'col-sm-6'l><'col-sm-6'f>><'table-responsive't><'row mt-2'<'col-sm-5'i><'col-sm-7'p>>",
    columns: [
      {
        data: 'order_number',
        render: (v, type) => type === 'display' ? `<span class="fw-bold font-monospace text-dark">#${escapeHtml(v)}</span>` : v
      },
      {
        data: 'created_at',
        render: (v, type) => type === 'display' ? `<span class="small text-secondary text-nowrap">${escapeHtml(formatDateTime(v))}</span>` : v
      },
      {
        data: null,
        render: (row, type) => {
          if (type !== 'display') return `${row.customer_name} ${row.customer_phone} ${row.city}`;
          return `
            <div class="fw-semibold text-dark">${escapeHtml(row.customer_name)}</div>
            <div class="small text-secondary">${escapeHtml(row.customer_phone)} &middot; ${escapeHtml(row.city)}</div>
          `;
        }
      },
      {
        data: 'items',
        render: (items, type) => {
          const list = Array.isArray(items) ? items : [];
          if (type !== 'display') return list.map(i => i.product_name).join(', ');
          if (!list.length) return '<span class="text-secondary small">—</span>';
          const totalQty = list.reduce((s, i) => s + Number(i.quantity), 0);
          const first = escapeHtml(list[0].product_name);
          const extra = list.length > 1 ? ` <span class="badge text-bg-light border">+${list.length - 1} more</span>` : '';
          return `
            <div class="small fw-medium text-dark">${first}${extra}</div>
            <div class="text-secondary" style="font-size: 0.76rem;">${totalQty} ${totalQty === 1 ? 'unit' : 'units'}</div>
          `;
        }
      },
      {
        data: 'payment_method',
        render: (v, type) => type === 'display' ? `<span class="badge bg-light text-dark border fw-normal">${escapeHtml(v)}</span>` : v
      },
      {
        data: 'total_amount',
        render: (v, type) => type === 'display' ? `<span class="fw-bold text-success text-nowrap">${formatRs(v)}</span>` : Number(v)
      },
      {
        data: 'status',
        render: (v, type, row) => {
          if (type !== 'display') return v;
          const opts = ORDER_STATUSES.map(st =>
            `<option value="${st}" ${st === v ? 'selected' : ''}>${st}</option>`
          ).join('');
          return `<select class="form-select form-select-sm status-select status-${escapeHtml(v)}" data-id="${row.id}" aria-label="Order status">${opts}</select>`;
        }
      },
      {
        data: null,
        orderable: false,
        searchable: false,
        render: (row) => `
          <div class="text-nowrap">
            <button type="button" class="btn btn-sm btn-outline-primary me-1 view-order-btn" data-id="${row.id}" title="View Receipt"><i class="bi bi-eye"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger delete-order-btn" data-id="${row.id}" data-num="${escapeHtml(row.order_number)}" title="Delete Order"><i class="bi bi-trash"></i></button>
          </div>
        `
      },
      { data: 'id', visible: false, searchable: false }
    ]
  });

  function openOrderDetail(orderId) {
    const order = orders.find(o => Number(o.id) === Number(orderId));
    if (!order) return;

    $('#odNumber').text('#' + order.order_number);
    $('#odDate').text(formatDateTime(order.created_at));
    $('#odCustomerName').text(order.customer_name);
    $('#odCustomerPhone').text(order.customer_phone);
    if (order.customer_email) {
      $('#odEmailRow').removeClass('d-none');
      $('#odCustomerEmail').text(order.customer_email);
    } else {
      $('#odEmailRow').addClass('d-none');
    }
    $('#odAddress').text(order.shipping_address);
    $('#odCity').text(order.city);
    $('#odPayment').text(order.payment_method);

    if (order.notes) {
      $('#odNotesRow').removeClass('d-none');
      $('#odNotes').text(order.notes);
    } else {
      $('#odNotesRow').addClass('d-none');
    }

    const $body = $('#odItemsBody').empty();
    (order.items || []).forEach(it => {
      $body.append(`
        <tr>
          <td class="fw-semibold">${escapeHtml(it.product_name)}</td>
          <td class="font-monospace text-secondary">${escapeHtml(it.product_code || '—')}</td>
          <td class="text-end">${formatRs(it.unit_price)}</td>
          <td class="text-center">${Number(it.quantity)}</td>
          <td class="text-end fw-semibold">${formatRs(it.line_total)}</td>
        </tr>
      `);
    });

    $('#odSubtotal').text(formatRs(order.subtotal));
    $('#odShipping').text(Number(order.shipping_fee) === 0 ? 'FREE' : formatRs(order.shipping_fee));
    $('#odTotal').text(formatRs(order.total_amount));

    $('#odStatusBadge')
      .attr('class', `badge rounded-pill status-${order.status}`)
      .text(order.status);

    orderDetailModal.show();
  }

  // ---------- Data Loading ----------
  function loadProducts(refreshTable, forceRender = false) {
    api('list').done(res => {
      const next = res.data || [];
      const changed = forceRender || !products.length || JSON.stringify(next) !== JSON.stringify(products);
      products = next;
      if (changed) renderLanding();
      if (refreshTable && !$('#productsTable tbody tr.table-warning').length) {
        table.clear().rows.add(products).draw(false);
      }
    }).fail(showError);
  }

  function loadOrders(forceRender = false) {
    if (!loggedIn) return;
    api('orders').done(res => {
      const next = res.data || [];
      const changed = forceRender || JSON.stringify(next) !== JSON.stringify(orders);
      orders = next;
      if (changed) {
        ordersTable.clear().rows.add(orders).draw(false);
        updateDashboardKPIs();
      }
    }).fail(showError);
  }

  // ---------- Page Routing: #home and #admin ----------
  function route() {
    const admin = location.hash === '#admin';
    $('.modal.show').each(function () {
      const inst = bootstrap.Modal.getInstance(this);
      if (inst) inst.hide();
    });
    $('#homeView').toggleClass('d-none', admin);
    $('#loginView').toggleClass('d-none', !(admin && !loggedIn));
    $('#adminView').toggleClass('d-none', !(admin && loggedIn));
    $('#logoutBtn').toggleClass('d-none', !loggedIn);
    $('#adminLinkText').text(loggedIn ? 'Dashboard' : 'Admin');

    loadProducts(admin && loggedIn);
    if (admin && loggedIn) {
      loadOrders(true);
    }
  }
  $(window).on('hashchange', route);

  // Adjust DataTable column widths when switching admin tabs
  $('button[data-bs-toggle="pill"]').on('shown.bs.tab', function () {
    table.columns.adjust();
    ordersTable.columns.adjust();
  });

  // ---------- Storefront Event Listeners ----------
  $('#browseBtn, #navShopLink').on('click', function (e) {
    e.preventDefault();
    if (location.hash === '#admin') {
      location.hash = '#home';
      setTimeout(() => document.getElementById('products').scrollIntoView({ behavior: 'smooth' }), 100);
    } else {
      document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
    }
  });

  $('#heroOpenCartBtn').on('click', () => cartOffcanvas.show());
  $('#searchBox').on('input', renderCards);
  $('#sortFilter').on('change', renderCards);

  $('#categoryPills').on('click', '.cat-pill', function () {
    activeCategory = $(this).attr('data-cat') || '';
    $('#categoryFilter').val(activeCategory);
    $('#categoryPills .cat-pill').removeClass('active');
    $(this).addClass('active');
    renderCards();
  });

  $('#productCards')
    .on('click', '.add-to-cart-btn', function (e) {
      e.stopPropagation();
      addToCart($(this).data('id'), 1);
    })
    .on('click', '.card-qty-plus', function (e) {
      e.stopPropagation();
      updateCartQty($(this).data('id'), 1);
    })
    .on('click', '.card-qty-minus', function (e) {
      e.stopPropagation();
      updateCartQty($(this).data('id'), -1);
    })
    .on('click', '.open-quick-view', function (e) {
      e.stopPropagation();
      openQuickView($(this).data('id'));
    })
    .on('click', '#resetFiltersBtn', function () {
      $('#searchBox').val('');
      $('#sortFilter').val('newest');
      activeCategory = '';
      renderLanding();
    });

  // Quick View controls
  $('#qvQtyMinus').on('click', function () {
    if (quickViewQty > 1) {
      quickViewQty--;
      $('#qvQtyValue').text(quickViewQty);
    }
  });
  $('#qvQtyPlus').on('click', function () {
    const maxStock = quickViewProduct ? Number(quickViewProduct.quantity) : 1;
    if (quickViewQty < maxStock) {
      quickViewQty++;
      $('#qvQtyValue').text(quickViewQty);
    }
  });
  $('#qvAddToCartBtn').on('click', function () {
    if (!quickViewProduct) return;
    addToCart(quickViewProduct.id, quickViewQty);
    productModal.hide();
  });

  // Cart Drawer controls
  $('#cartItemsList')
    .on('click', '.cart-qty-plus', function () { updateCartQty($(this).data('id'), 1); })
    .on('click', '.cart-qty-minus', function () { updateCartQty($(this).data('id'), -1); })
    .on('click', '.remove-cart-item', function () { removeFromCart($(this).data('id')); });

  $('#clearCartBtn').on('click', () => {
    clearCart();
    notify('Cart cleared.');
  });
  $('#proceedToCheckoutBtn').on('click', openCheckoutModal);

  // ---------- Auto Refresh (live sync across tabs) ----------
  setInterval(() => {
    if (location.hash === '#admin' && loggedIn) {
      loadOrders();
      loadProducts(true);
    } else if (location.hash !== '#admin') {
      loadProducts(false);
    }
  }, 10000);

  $('#refreshDashboardBtn').on('click', () => {
    loadOrders();
    loadProducts(true);
    notify('Dashboard refreshed.');
  });

  // ---------- Admin Login / Logout ----------
  $('#loginForm').on('submit', function (e) {
    e.preventDefault();
    api('login', $(this).serialize()).done(() => {
      loggedIn = true;
      this.reset();
      $('#loginError').addClass('d-none');
      route();
    }).fail(xhr => $('#loginError').removeClass('d-none')
      .text((xhr.responseJSON && xhr.responseJSON.message) || 'Login failed. Please check your Supabase connection.'));
  });

  $('#logoutBtn').on('click', () => api('logout', {}).done(() => {
    loggedIn = false;
    orders = [];
    location.hash = '#home';
    route();
  }).fail(showError));

  // ---------- Admin Orders Actions ----------
  $('#ordersTable tbody')
    .on('change', '.status-select', function () {
      const $sel = $(this);
      const id = $sel.data('id');
      const status = $sel.val();
      api('order_status', { id: id, status: status }).done(res => {
        $sel.attr('class', `form-select form-select-sm status-select status-${status}`);
        orders = orders.map(o => Number(o.id) === Number(id) ? res.order : o);
        updateDashboardKPIs();
        notify(`Order status updated to ${status}.`);
      }).fail(showError);
    })
    .on('click', '.view-order-btn', function () {
      openOrderDetail($(this).data('id'));
    })
    .on('click', '.delete-order-btn', function () {
      orderIdToDelete = $(this).data('id');
      $('#deleteOrderTitle').text('#' + $(this).data('num'));
      deleteOrderModal.show();
    });

  $('#confirmDeleteOrder').on('click', function () {
    if (!orderIdToDelete) return;
    api('delete_order', { id: orderIdToDelete }).done(() => {
      orders = orders.filter(o => Number(o.id) !== Number(orderIdToDelete));
      ordersTable.clear().rows.add(orders).draw(false);
      updateDashboardKPIs();
      notify('Order deleted.');
    }).fail(showError).always(() => {
      orderIdToDelete = null;
      deleteOrderModal.hide();
    });
  });

  // ---------- Admin Product CRUD ----------
  function addProduct() {
    api('create', readInputs($('#newRow'))).done(res => {
      $('#newRow input').val('');
      table.row.add(res.product).draw();
      products.unshift(res.product);
      renderLanding();
      notify('Product added.');
    }).fail(showError);
  }
  $('#newRow')
    .on('click', '.add-btn', addProduct)
    .on('keydown', 'input', e => { if (e.key === 'Enter') addProduct(); });

  $('#productsTable tbody')
    .on('click', '.edit-btn', function () {
      const $row = $(this).closest('tr');
      const product = table.row($row).data();
      const $cells = $row.children('td');
      $cells.eq(0).empty().append(
        button('success', 'check-lg', 'Save', 'save-btn'),
        button('secondary', 'x-lg', 'Cancel', 'cancel-btn')
      );
      FIELDS.forEach((f, i) => $cells.eq(i + 1).empty().append(input(f, product[f.name])));
      $row.addClass('table-warning');
    })
    .on('click', '.cancel-btn', function () {
      const $row = $(this).closest('tr').removeClass('table-warning');
      table.row($row).invalidate().draw(false);
    })
    .on('click', '.save-btn', function () {
      const $row = $(this).closest('tr');
      const data = readInputs($row);
      data.id = table.row($row).data().id;
      api('update', data).done(res => {
        $row.removeClass('table-warning');
        table.row($row).data(res.product).draw(false);
        products = products.map(b => Number(b.id) === Number(res.product.id) ? res.product : b);
        renderLanding();
        notify('Product updated.');
      }).fail(showError);
    })
    .on('keydown', 'input', function (e) {
      if (e.key === 'Enter') $(this).closest('tr').find('.save-btn').trigger('click');
      if (e.key === 'Escape') $(this).closest('tr').find('.cancel-btn').trigger('click');
    })
    .on('click', '.delete-btn', function () {
      rowToDelete = table.row($(this).closest('tr'));
      $('#deleteTitle').text(rowToDelete.data().name);
      deleteModal.show();
    });

  $('#confirmDelete').on('click', function () {
    const id = rowToDelete.data().id;
    api('delete', { id: id }).done(() => {
      rowToDelete.remove().draw(false);
      products = products.filter(b => Number(b.id) !== Number(id));
      renderLanding();
      notify('Product deleted.');
    }).fail(showError).always(() => deleteModal.hide());
  });

  // ---------- Start ----------
  renderCartUI();
  api('check').done(res => { loggedIn = !!res.loggedIn; }).fail(showError).always(route);
});
