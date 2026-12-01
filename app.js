window.TokoApp = (() => {
  // Plak hier de "Publish to web" CSV-link van de Google Sheet (leeg = placeholders)
  const SHEET_CSV_URL = '';
  const ORDERS_KEY = 'toko_layang_orders';

  // PLACEHOLDERS: worden gebruikt zolang SHEET_CSV_URL leeg is of de sheet niet laadt.
  // Optioneel veld "img": URL van een foto, bijv. img: 'fotos/nasi.jpg'
  const defaultMenu = [
    { id: 1, name: 'Gerecht naam 1', category: 'Gerechten', price: 0, desc: 'Korte beschrijving van het gerecht komt hier.' },
    { id: 2, name: 'Gerecht naam 2', category: 'Gerechten', price: 0, desc: 'Korte beschrijving van het gerecht komt hier.' },
    { id: 3, name: 'Gerecht naam 3', category: 'Gerechten', price: 0, desc: 'Korte beschrijving van het gerecht komt hier.' },
    { id: 4, name: 'Voordeelmenu naam 1', category: "Voordeelmenu's", price: 0, desc: 'Korte beschrijving van het menu komt hier.' },
    { id: 5, name: 'Voordeelmenu naam 2', category: "Voordeelmenu's", price: 0, desc: 'Korte beschrijving van het menu komt hier.' },
    { id: 6, name: 'Rijsttafel naam 1', category: 'Rijsttafels', price: 0, desc: 'Korte beschrijving van de rijsttafel komt hier.' },
    { id: 7, name: 'Bubble tea naam 1', category: 'Bubble Tea', price: 0, desc: 'Korte beschrijving van de smaak komt hier.' },
    { id: 8, name: 'Bubble tea naam 2', category: 'Bubble Tea', price: 0, desc: 'Korte beschrijving van de smaak komt hier.' }
  ];

  let cart = [];

  let menuCache = [...defaultMenu];

  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Kolommen in de sheet: naam, categorie, prijs, beschrijving, foto, beschikbaar
  async function loadMenu() {
    if (!SHEET_CSV_URL) return;
    try {
      const res = await fetch(SHEET_CSV_URL);
      if (!res.ok) throw new Error(res.status);
      const [head, ...data] = parseCSV(await res.text());
      const names = head.map(h => h.trim().toLowerCase());
      const col = name => names.indexOf(name);
      const menu = data
        .filter(r => (r[col('naam')] || '').trim())
        .filter(r => (r[col('beschikbaar')] || 'ja').trim().toLowerCase() !== 'nee')
        .map((r, i) => ({
          id: i + 1,
          name: r[col('naam')].trim(),
          category: (r[col('categorie')] || '').trim(),
          price: parseFloat((r[col('prijs')] || '0').replace(',', '.')) || 0,
          desc: (r[col('beschrijving')] || '').trim(),
          img: (r[col('foto')] || '').trim()
        }));
      if (menu.length) menuCache = menu;
    } catch (err) {
      console.warn('Menu uit Google Sheet laden mislukt, placeholders gebruikt.', err);
    }
  }

  function getMenu() { return menuCache; }

  // Categorie-filter volgt de categorieën uit de sheet
  function fillCategories() {
    const select = document.getElementById('menu-category');
    if (!select) return;
    const cats = [...new Set(menuCache.map(m => m.category).filter(Boolean))];
    select.innerHTML = '<option value="alle">Alle categorieën</option>' +
      cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }

  function getOrders() {
    return JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
  }

  function saveOrders(orders) {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  }

  function formatPrice(amount) {
    return '€ ' + Number(amount).toFixed(2).replace('.', ',');
  }

  // Voorkomt dat ingevoerde tekst als HTML wordt uitgevoerd
  function esc(text) {
    const d = document.createElement('div');
    d.textContent = text ?? '';
    return d.innerHTML;
  }

  function switchView(viewName) {
    document.querySelectorAll('.view').forEach(section => {
      section.classList.toggle('active', section.id === `view-${viewName}`);
    });
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    window.location.hash = viewName;
    window.scrollTo({ top: 0 });
  }

  function dishCard(item) {
    const imgStyle = item.img ? ` style="background-image:url('${esc(item.img)}')"` : '';
    return `
      <div class="dish-card">
        <div>
          <div class="ph dish-img"${imgStyle}>${item.img ? '' : '<span>Foto</span>'}</div>
          <span class="badge">${esc(item.category)}</span>
          <h3>${esc(item.name)}</h3>
          <p>${esc(item.desc)}</p>
        </div>
        <div class="dish-footer">
          <strong>${formatPrice(item.price)}</strong>
          <button class="btn primary" onclick="TokoApp.addToCart(${item.id})">+ Toevoegen</button>
        </div>
      </div>`;
  }

  function renderMenu() {
    const grid = document.getElementById('menu-grid');
    if (!grid) return;

    const search = (document.getElementById('menu-search')?.value || '').toLowerCase();
    const category = document.getElementById('menu-category')?.value || 'alle';
    const menu = getMenu();

    const items = menu.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(search) || item.desc.toLowerCase().includes(search);
      const matchesCat = category === 'alle' || item.category === category;
      return matchesSearch && matchesCat;
    });
    grid.innerHTML = items.length ? items.map(dishCard).join('') : '<p>Geen gerechten gevonden.</p>';

    // Favorieten op home: eerste 4 gerechten van de menukaart
    const featured = document.getElementById('featured-grid');
    if (featured) featured.innerHTML = menu.slice(0, 4).map(dishCard).join('');
  }

  // 1. Invoer & verwerking: prijs berekenen op basis van grammen (standaard 100g per portie)
  function berekenPrijsPerGram(prijsPer100Gram, aantalGram) {
    return (aantalGram / 100) * prijsPer100Gram;
  }

  function addToCart(id, grams = 100) {
    const dish = getMenu().find(d => d.id === id);
    if (!dish) return;

    const validGrams = Math.max(50, Number(grams) || 100);
    const linePrice = berekenPrijsPerGram(dish.price, validGrams);

    const existing = cart.find(c => c.id === id && c.grams === validGrams);
    if (existing) {
      existing.qty += 1;
      existing.linePrice = berekenPrijsPerGram(dish.price, existing.grams) * existing.qty;
    } else {
      cart.push({
        ...dish,
        qty: 1,
        grams: validGrams,
        linePrice
      });
    }
    renderCart();
  }

  function changeQty(id, delta, grams = null) {
    const item = cart.find(c => c.id === id && (grams === null || c.grams === grams));
    if (!item) return;

    item.qty += delta;
    if (item.qty <= 0) {
      cart = cart.filter(c => !(c.id === id && (grams === null || c.grams === grams)));
    } else {
      item.linePrice = berekenPrijsPerGram(item.price, item.grams) * item.qty;
    }
    renderCart();
  }

  function removeFromCart(id, grams = null) {
    cart = cart.filter(item => !(item.id === id && (grams === null || item.grams === grams)));
    renderCart();
  }

  function renderCart() {
    const container = document.getElementById('cart-items');
    const totalEl = document.getElementById('cart-total');
    const countEl = document.getElementById('cart-count');

    const totalCount = cart.reduce((sum, item) => sum + item.qty, 0);
    const totalPrice = cart.reduce((sum, item) => sum + item.linePrice, 0);

    countEl.textContent = totalCount;
    totalEl.textContent = formatPrice(totalPrice);

    if (cart.length === 0) {
      container.innerHTML = '<p>Je winkelwagen is nog leeg. Kies gerechten uit het menu.</p>';
      return;
    }

    container.innerHTML = cart.map(item => `
      <div class="cart-row">
        <span>${esc(item.name)} (${item.grams}g)</span>
        <div>
          <span class="qty">
            <button aria-label="Minder" onclick="TokoApp.changeQty(${item.id}, -1, ${item.grams})">−</button>
            ${item.qty}
            <button aria-label="Meer" onclick="TokoApp.changeQty(${item.id}, 1, ${item.grams})">+</button>
          </span>
          <strong>${formatPrice(item.linePrice)}</strong>
          <button class="btn danger" aria-label="Verwijderen" onclick="TokoApp.removeFromCart(${item.id}, ${item.grams})">X</button>
        </div>
      </div>
    `).join('');
  }

  async function init() {
    document.querySelectorAll('[data-view]').forEach(el => {
      el.addEventListener('click', () => switchView(el.dataset.view));
    });

    // Categoriekaarten op home: open het menu met die categorie
    document.querySelectorAll('[data-cat]').forEach(el => {
      el.addEventListener('click', () => {
        document.getElementById('menu-category').value = el.dataset.cat;
        renderMenu();
      });
    });

    document.getElementById('menu-search')?.addEventListener('input', renderMenu);
    document.getElementById('menu-category')?.addEventListener('change', renderMenu);

    document.getElementById('order-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const feedback = document.getElementById('order-feedback');
      if (cart.length === 0) {
        feedback.textContent = 'Voeg eerst gerechten toe vanuit het menu.';
        return;
      }

      const orders = getOrders();
      orders.push({
        id: Date.now(),
        customer: document.getElementById('customer-name').value,
        phone: document.getElementById('customer-phone').value,
        pickupTime: document.getElementById('pickup-time').value,
        notes: document.getElementById('order-notes').value,
        items: [...cart],
        total: cart.reduce((sum, i) => sum + i.linePrice, 0),
        status: 'Nieuw'
      });
      saveOrders(orders);

      cart = [];
      renderCart();
      e.target.reset();
      feedback.textContent = 'Bedankt! Je bestelling is ontvangen.';
      document.dispatchEvent(new Event('ordersUpdated'));
    });

    const validViews = ['home', 'menu', 'bestellen', 'security'];
    const hash = window.location.hash.replace('#', '');
    switchView(validViews.includes(hash) ? hash : 'home');
    renderCart();

    const grid = document.getElementById('menu-grid');
    if (SHEET_CSV_URL && grid) grid.innerHTML = '<p>Menu laden…</p>';
    await loadMenu();
    fillCategories();
    render