// Hemi's Store: all front-end logic (jQuery + DataTables)
$(function () {
  // The 10 fields, in the same order as the table columns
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
  const COLOURS = ['primary', 'success', 'info', 'warning', 'danger'];

  let products = [];
  let loggedIn = false;
  let rowToDelete = null;
  const toast = new bootstrap.Toast('#toast', { delay: 3000 });
  const deleteModal = new bootstrap.Modal('#deleteModal');

  function escapeHtml(value) {
    return $('<div>').text(value).html();
  }
  function notify(message, ok = true) {
    $('#toast').removeClass('text-bg-success text-bg-danger').addClass(ok ? 'text-bg-success' : 'text-bg-danger');
    $('#toastText').text(message);
    toast.show();
  }
  function api(action, data) {
    return $.ajax({ url: 'api.php?action=' + action, method: data ? 'POST' : 'GET', data: data, dataType: 'json' });
  }
  function showError(xhr) {
    notify((xhr.responseJSON && xhr.responseJSON.message) || 'Something went wrong. Is PHP and MySQL running?', false);
    if (xhr.status === 401) { loggedIn = false; route(); }
  }
  function button(colour, icon, title, cls) {
    return $('<button type="button">').addClass(`btn btn-sm btn-${colour} me-1 ${cls}`)
      .attr({ title: title, 'aria-label': title }).append($('<i>').addClass('bi bi-' + icon));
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

  // The blank row inside the table that is used to add a new product (built before DataTables starts)
  $('#newRow').append($('<th>').append(button('success', 'plus-lg', 'Add product', 'add-btn')));
  FIELDS.forEach(f => $('#newRow').append($('<th class="fw-normal">').append(input(f, ''))));
  $('#newRow').append('<th></th>'); // hidden ID column

  // ---------- DataTable ----------
  const actionButtons = button('primary', 'pencil-square', 'Edit', 'edit-btn').prop('outerHTML') +
                        button('danger', 'trash', 'Delete', 'delete-btn').prop('outerHTML');
  const table = $('#productsTable').DataTable({
    data: [],
    order: [[FIELDS.length + 1, 'desc']], // newest product first (hidden ID column)
    orderCellsTop: true,
    autoWidth: false,
    dom: "<'row mb-2'<'col-sm-6'l><'col-sm-6'f>><'table-responsive't><'row mt-2'<'col-sm-5'i><'col-sm-7'p>>",
    columns: [{ data: null, orderable: false, searchable: false, defaultContent: actionButtons }]
      .concat(FIELDS.map(f => ({ data: f.name, render: (v, type) => type === 'display' ? escapeHtml(v) : v })), { data: 'id', visible: false, searchable: false })
  });

  // Chooses a picture from the product name; anything else gets a box
  function picture(product) {
    const words = { headphones: /headphone|earphone|headset/, watch: /watch/, shoes: /shoe|sneaker|jogger/,
                    backpack: /backpack|school bag/, handbag: /bag|purse/, coffee: /coffee|kettle/,
                    lamp: /lamp|light/, facewash: /wash|cream|lotion|shampoo/ };
    const name = product.name.toLowerCase();
    return Object.keys(words).find(key => words[key].test(name)) || 'box';
  }

  // ---------- Landing page ----------
  function renderCards() {
    const term = $('#searchBox').val().toLowerCase();
    const category = $('#categoryFilter').val();
    const shown = products.filter(b =>
      (!category || b.category === category) && (b.name + ' ' + b.brand).toLowerCase().includes(term));

    $('#productCards').empty();
    if (!shown.length) {
      $('#productCards').append('<div class="col-12 w-100 text-center text-secondary py-5"><i class="bi bi-search display-4"></i><p>No products found.</p></div>');
      return;
    }
    shown.forEach(b => {
      const colour = COLOURS[b.id % COLOURS.length];
      const stock = Number(b.quantity) > 0
        ? `<span class="badge text-bg-success">${escapeHtml(b.quantity)} in stock</span>`
        : '<span class="badge text-bg-danger">Out of stock</span>';
      $('#productCards').append(`
        <div class="col">
          <div class="card h-100 border-0 shadow rounded-4 overflow-hidden">
            <div class="bg-${colour}-subtle text-center p-3">
              <img src="images/${picture(b)}.svg" class="img-fluid" alt="${escapeHtml(b.name).replace(/"/g, '&quot;')}">
              <div><span class="badge text-bg-light">${escapeHtml(b.category)}</span></div>
            </div>
            <div class="card-body">
              <h3 class="h5 card-title fw-bold">${escapeHtml(b.name)}</h3>
              <p class="text-secondary mb-2">by ${escapeHtml(b.brand)}</p>
              <p class="card-text small">${escapeHtml(b.description)}</p>
              <ul class="list-unstyled small text-secondary mb-0">
                <li><i class="bi bi-truck"></i> ${escapeHtml(b.supplier)}, ${escapeHtml(b.mfg_year)}</li>
                <li><i class="bi bi-palette"></i> ${escapeHtml(b.color)}</li>
                <li><i class="bi bi-upc"></i> ${escapeHtml(b.code)}</li>
              </ul>
            </div>
            <div class="card-footer bg-transparent d-flex justify-content-between align-items-center">
              <span class="fw-bold fs-5 text-primary">Rs ${Number(b.price).toLocaleString()}</span>${stock}
            </div>
          </div>
        </div>`);
    });
  }

  function renderLanding() {
    const categories = [...new Set(products.map(b => b.category))].sort();
    const selected = $('#categoryFilter').val();
    $('#categoryFilter').empty().append(new Option('All categories', ''));
    categories.forEach(c => $('#categoryFilter').append(new Option(c, c)));
    $('#categoryFilter').val(categories.includes(selected) ? selected : '');
    $('#statProducts').text(products.length);
    $('#statCopies').text(products.reduce((sum, b) => sum + Number(b.quantity), 0));
    $('#statCategories').text(categories.length);
    renderCards();
  }

  function loadProducts(refreshTable) {
    api('list').done(res => {
      products = res.data;
      renderLanding();
      if (refreshTable) table.clear().rows.add(products).draw();
    }).fail(showError);
  }

  // ---------- Page switching: #home and #admin ----------
  function route() {
    const admin = location.hash === '#admin';
    $('#homeView').toggleClass('d-none', admin);
    $('#loginView').toggleClass('d-none', !(admin && !loggedIn));
    $('#adminView').toggleClass('d-none', !(admin && loggedIn));
    $('#logoutBtn').toggleClass('d-none', !loggedIn);
    $('#adminLinkText').text(loggedIn ? 'Dashboard' : 'Admin Login');
    loadProducts(admin && loggedIn);
  }
  $(window).on('hashchange', route);

  $('#browseBtn').on('click', function (e) {
    e.preventDefault();
    document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
  });
  $('#searchBox').on('input', renderCards);
  $('#categoryFilter').on('change', renderCards);

  // Keeps a landing page open in another tab up to date
  setInterval(() => { if (location.hash !== '#admin') loadProducts(false); }, 10000);

  // ---------- Login / logout ----------
  $('#loginForm').on('submit', function (e) {
    e.preventDefault();
    api('login', $(this).serialize()).done(() => {
      loggedIn = true;
      this.reset();
      $('#loginError').addClass('d-none');
      route();
    }).fail(xhr => $('#loginError').removeClass('d-none')
      .text((xhr.responseJSON && xhr.responseJSON.message) || 'Login failed. Is PHP and MySQL running?'));
  });
  $('#logoutBtn').on('click', () => api('logout', {}).done(() => {
    loggedIn = false;
    location.hash = '#home';
    route();
  }).fail(showError));

  // ---------- CREATE ----------
  function addProduct() {
    api('create', readInputs($('#newRow'))).done(res => {
      $('#newRow input').val('');
      table.row.add(res.product).draw();
      products.unshift(res.product);
      renderLanding();
      notify('Product added.');
    }).fail(showError);
  }
  $('#newRow').on('click', '.add-btn', addProduct)
              .on('keydown', 'input', e => { if (e.key === 'Enter') addProduct(); });

  // ---------- UPDATE: the row turns into input boxes ----------
  $('#productsTable tbody')
    .on('click', '.edit-btn', function () {
      const $row = $(this).closest('tr');
      const product = table.row($row).data();
      const $cells = $row.children('td');
      $cells.eq(0).empty().append(button('success', 'check-lg', 'Save', 'save-btn'),
                                  button('secondary', 'x-lg', 'Cancel', 'cancel-btn'));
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
        products = products.map(b => b.id == res.product.id ? res.product : b);
        renderLanding();
        notify('Product updated.');
      }).fail(showError);
    })
    .on('keydown', 'input', function (e) {
      if (e.key === 'Enter') $(this).closest('tr').find('.save-btn').trigger('click');
      if (e.key === 'Escape') $(this).closest('tr').find('.cancel-btn').trigger('click');
    })
    // ---------- DELETE ----------
    .on('click', '.delete-btn', function () {
      rowToDelete = table.row($(this).closest('tr'));
      $('#deleteTitle').text(rowToDelete.data().name);
      deleteModal.show();
    });

  $('#confirmDelete').on('click', function () {
    const id = rowToDelete.data().id;
    api('delete', { id: id }).done(() => {
      rowToDelete.remove().draw(false);
      products = products.filter(b => b.id != id);
      renderLanding();
      notify('Product deleted.');
    }).fail(showError).always(() => deleteModal.hide());
  });

  // ---------- Start ----------
  api('check').done(res => { loggedIn = res.loggedIn; }).fail(showError).always(route);
});
