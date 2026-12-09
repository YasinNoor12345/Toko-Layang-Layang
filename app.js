window.TokoApp = (() => {
  // Config
  const ORIGINAL_MENU_URL = 'https://docs.google.com/spreadsheets/d/1KjdAtelA08z6f8zrVu1GZxKzV8GqkKmj4UMFK_GupA0/edit?gid=0#gid=0';
  const LOCAL_CSV_FALLBACK = './Database_Toko_Layang_Layang_-_Menu.csv';
  const WHATSAPP_NUMBER = '06 82371056';
  const LOW_STOCK = 5;

  // Categories Mapping
  const GROUPS = {
    'Vlees, vis & saté': ['Vlees', 'Vis', "Gamba's", 'Saté (Kip)', 'Saté (Geit)'],
    'Vegetarisch & groente': ['Tempé', 'Tahu', 'Groente', 'Groente (Luxe)', 'Ei'],
    'Rijst & noedels': ['Basis', 'Satésaus'],
    'Snacks & zoet': ['Snacks', 'Krupuk', 'Zoete snacks', 'Spekkoek'],
    'Drinken': ['Drinken']
  };

  // State
  let menu = [];
  let cart = JSON.parse(localStorage.getItem('toko_cart_v1')) || [];
  let customerInfo = JSON.parse(localStorage.getItem('toko_customer_v1')) || { name: '', phone: '' };
  
  let filterState = {
    search: '',
    categories: new Set(),
    maxPrice: 30,
    inStockOnly: false,
    unit: 'all', // 'all', 'stuk', '100g'
    sortBy: 'recommended'
  };

  // 1. Data Normalization & Fetching
  function normalizeGoogleSheetUrl(url) {
    if (url.includes('/edit')) {
      try {
        const urlObj = new URL(url);
        const docId = urlObj.pathname.split('/')[3];
        const gid = urlObj.searchParams.get('gid') || urlObj.hash.replace('#gid=', '') || '0';
        return `https://docs.google.com/spreadsheets/d/${docId}/export?format=csv&gid=${gid}`;
      } catch (e) { return url; }
    }
    return url;
  }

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

  async function loadMenu() {
    let text = '';
    try {
      const fetchUrl = normalizeGoogleSheetUrl(ORIGINAL_MENU_URL);
      const res = await fetch(fetchUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error('Remote fetch failed');
      text = await res.text();
      if (/^\s*</.test(text)) throw new Error('Returned HTML instead of CSV');
    } catch (err) {
      console.warn('Google Sheets ophalen mislukt, terugvallen op lokaal CSV-bestand...', err);
      try {
        const localRes = await fetch(LOCAL_CSV_FALLBACK);
        if (!localRes.ok) throw new Error('Local fallback failed');
        text = await localRes.text();
      } catch (localErr) {
        console.error('Menu laden volledig mislukt', localErr);
        document.getElementById('menu-grid').innerHTML = '<p>Fout bij laden van menu. Probeer later opnieuw.</p>';
        return;
      }
    }

    text = text.replace(/^\uFEFF/, '');
    const [head, ...data] = parseCSV(text);
    const names = head.map(h => h?.trim().toLowerCase());
    const get = (r, k) => (r[names.indexOf(k)] || '').trim();
    
    const counts = {};
    data.forEach(r => { const n = get(r, 'naam van gerecht'); counts[n] = (counts[n] || 0) + 1; });

    menu = data
      .filter(r => get(r, 'naam van gerecht') && get(r, 'beschikbaar').toLowerCase() !== 'nee')
      .map(r => {
        const base = get(r, 'naam van gerecht');
        const unit = get(r, 'eenheid');
        const perGram = /100\s*gram/i.test(unit);
        const stockStr = get(r, 'voorraad').replace(',', '.');
        const n = parseFloat(stockStr);
        return {
          key: base + '|' + unit,
          name: counts[base] > 1 ? `${base} (${unit})` : base,
          desc: get(r, 'beschrijving'),
          category: get(r, 'soort gerecht'),
          price: parseFloat(get(r, 'prijs').replace(',', '.')) || 0,
          unit, perGram,
          img: get(r, 'image'),
          stock: isNaN(n) || stockStr === '' ? null : Math.max(0, Math.floor(perGram ? n / 100 : n))
        };
      });
      
    // Valideer de cart tegen de zojuist ingeladen voorraad
    syncCartToStock(); 
    initUI();
  }

  // 2. State & Utilities
  const groupOf = cat => Object.keys(GROUPS).find(g => GROUPS[g].includes(cat)) || 'Overig';
  const getMenu = () => menu;
  const findDish = key => menu.find(d => d.key === key);
  const inCart = key => cart.find(c => c.key === key)?.qty || 0;
  const stockLeft = d => (d.stock === null ? Infinity : d.stock - inCart(d.key));
  const amountStr = (d, n) => (d.perGram ? `${n * 100} g` : `${n}×`);
  const formatPrice = v => '€ ' + Number(v).toFixed(2).replace('.', ',');
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function saveState() {
    localStorage.setItem('toko_cart_v1', JSON.stringify(cart));
    localStorage.setItem('toko_customer_v1', JSON.stringify(customerInfo));
  }

  function switchView(name) {
    document.querySelectorAll('.view').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    
    const targetView = document.getElementById(`view-${name}`);
    if(targetView) targetView.classList.add('active');
    
    const targetNav = document.querySelector(`.nav-btn[data-view="${name}"]`);
    if(targetNav) targetNav.classList.add('active');
    
    window.location.hash = name;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // 3. UI Rendering
  function buildDishCard(d) {
    const qty = inCart(d.key);
    const out = d.stock === 0;
    const low = d.stock !== null && d.stock > 0 && d.stock <= LOW_STOCK;
    
    let badges = `<span class="dish-badge">${esc(groupOf(d.category))}</span>`;
    if (out) badges += `<span class="dish-badge alert">Uitverkocht</span>`;
    else if (low) badges += `<span class="dish-badge alert">Nog ${amountStr(d, d.stock).replace('×', '')}</span>`;

    const imgStyle = d.img ? `background-image:url('${esc(d.img)}')` : '';
    const imgHtml = d.img 
      ? `<div class="dish-img-bg" style="${imgStyle}"></div>` 
      : `<div class="ph ph-img" style="height:100%"><span>${esc(d.name.substring(0,1))}</span></div>`;

    const actionHtml = qty > 0 
      ? `<div class="qty-stepper">
           <button onclick="TokoApp.changeQty('${esc(d.key)}', -1)">−</button>
           <span>${qty}</span>
           <button onclick="TokoApp.changeQty('${esc(d.key)}', 1)" ${stockLeft(d) <= 0 ? 'disabled' : ''}>+</button>
         </div>`
      : `<button class="btn-add" onclick="TokoApp.addToCart('${esc(d.key)}')"${out ? ' disabled' : ''} aria-label="Toevoegen">+</button>`;

    return `
      <article class="dish-card ${out ? 'soldout' : ''}">
        <div class="dish-img">
          ${imgHtml}
          <div class="dish-badges">${badges}</div>
        </div>
        <div class="dish-info">
          <h3>${esc(d.name)}</h3>
          ${d.desc ? `<p>${esc(d.desc)}</p>` : ''}
        </div>
        <div class="dish-footer">
          <div class="dish-price">
            ${formatPrice(d.price)} <span class="unit">/ ${esc(d.unit)}</span>
          </div>
          ${actionHtml}
        </div>
      </article>`;
  }

  function renderMenuGrid() {
    let items = menu.filter(d => {
      // Search
      if (filterState.search && !(d.name + ' ' + d.desc + ' ' + d.category).toLowerCase().includes(filterState.search)) return false;
      // Category
      if (filterState.categories.size > 0 && !filterState.categories.has(groupOf(d.category))) return false;
      // Price
      if (d.price > filterState.maxPrice) return false;
      // Stock
      if (filterState.inStockOnly && d.stock === 0) return false;
      // Unit
      if (filterState.unit === 'stuk' && d.perGram) return false;
      if (filterState.unit === '100g' && !d.perGram) return false;
      return true;
    });

    // Sort
    items.sort((a, b) => {
      if (filterState.sortBy === 'price-asc') return a.price - b.price;
      if (filterState.sortBy === 'price-desc') return b.price - a.price;
      if (filterState.sortBy === 'name-asc') return a.name.localeCompare(b.name);
      return 0; // recommended (original order)
    });

    document.getElementById('menu-counter').textContent = `${menu.filter(d=>d.stock!==0).length} gerechten beschikbaar`;
    document.getElementById('result-count').textContent = `${items.length} resultaten`;
    document.getElementById('menu-grid').innerHTML = items.length ? items.map(buildDishCard).join('') : '<p>Geen gerechten gevonden met deze filters.</p>';
  }

  function renderHomeCategories() {
    const groups = Object.keys(GROUPS);
    document.getElementById('cat-grid').innerHTML = groups.map(g => {
      const count = menu.filter(d => groupOf(d.category) === g).length;
      return `
      <button class="cat-card" onclick="TokoApp.searchCategory('${esc(g)}')">
        <strong>${esc(g)}</strong>
        <span>${count} gerechten</span>
      </button>`;
    }).join('');

    const favorites = menu.filter(d => d.stock !== 0).slice(0, 4);
    document.getElementById('featured-grid').innerHTML = favorites.map(buildDishCard).join('');
  }

  function renderSidebarFilters() {
    const groups = Object.keys(GROUPS);
    document.getElementById('filter-categories').innerHTML = groups.map(g => `
      <label class="toggle-label">
        <input type="checkbox" value="${esc(g)}" onchange="TokoApp.toggleCategory(this.value, this.checked)" ${filterState.categories.has(g) ? 'checked' : ''}>
        ${esc(g)}
      </label>
    `).join('');
  }

  function renderCart() {
    saveState();
    
    // Cleanup invalid items
    cart = cart.filter(c => findDish(c.key));
    const totalQty = cart.reduce((s, c) => s + c.qty, 0);
    const totalPrice = cart.reduce((s, c) => s + (findDish(c.key)?.price || 0) * c.qty, 0);
    const totalStr = formatPrice(totalPrice);

    // Update Badges & Totals
    document.getElementById('cart-badge').textContent = totalQty;
    document.getElementById('mini-cart-count').textContent = totalQty;
    document.getElementById('cart-total').textContent = totalStr;
    document.getElementById('mini-cart-total').textContent = totalStr;

    // Render HTML
    const cartHtml = cart.length ? cart.map(c => {
      const d = findDish(c.key);
      return `
        <div class="cart-row">
          <div class="cart-item-info">
            <h4>${esc(d.name)}</h4>
            <span class="unit">${amountStr(d, c.qty)} ${d.perGram ? '' : esc(d.unit)}</span>
          </div>
          <div class="cart-item-price">
            <span>${formatPrice(d.price * c.qty)}</span>
            <div class="qty-stepper">
              <button type="button" aria-label="Minder" onclick="TokoApp.changeQty('${esc(c.key)}', -1)">−</button>
              <button type="button" aria-label="Meer" onclick="TokoApp.changeQty('${esc(c.key)}', 1)" ${stockLeft(d) <= 0 ? 'disabled' : ''}>+</button>
            </div>
          </div>
        </div>`;
    }).join('') : '<p>Je winkelwagen is nog leeg.</p>';

    document.getElementById('cart-items').innerHTML = cartHtml;
    document.getElementById('mini-cart-items').innerHTML = cartHtml;
    
    // Sync buttons in menu grids
    if(window.location.hash === '#menu' || window.location.hash === '#home') {
      renderMenuGrid();
      renderHomeCategories();
    }
  }

  // 4. Cart Logic
  function addToCart(key) {
    const d = findDish(key);
    if (!d || stockLeft(d) <= 0) return;
    const line = cart.find(c => c.key === key);
    if (line) line.qty += 1; else cart.push({ key, qty: 1 });
    renderCart();
    document.getElementById('mini-cart').classList.add('open');
  }

  function changeQty(key, delta) {
    const d = findDish(key);
    const line = cart.find(c => c.key === key);
    if (!d || !line || (delta > 0 && stockLeft(d) <= 0)) return;
    line.qty += delta;
    if (line.qty <= 0) cart = cart.filter(c => c.key !== key);
    renderCart();
  }

  function syncCartToStock() {
    const issues = [];
    cart = cart.filter(c => {
      const d = findDish(c.key);
      if (!d) { issues.push('Een gerecht is uit het menu verwijderd.'); return false; }
      if (d.stock !== null && c.qty > d.stock) {
        issues.push(`${d.name}: nog maar ${amountStr(d, d.stock).replace('×', '')} beschikbaar.`);
        c.qty = d.stock;
      }
      return c.qty > 0;
    });
    renderCart();
    return issues;
  }

  // 5. Filter Actions
  function applyFilters() {
    filterState.search = document.getElementById('menu-search').value.toLowerCase();
    filterState.maxPrice = parseFloat(document.getElementById('price-max').value);
    filterState.inStockOnly = document.getElementById('filter-instock').checked;
    filterState.unit = document.getElementById('filter-unit').value;
    filterState.sortBy = document.getElementById('sort-select').value;
    
    document.getElementById('price-max-label').textContent = `€ ${filterState.maxPrice.toFixed(0)}`;
    renderMenuGrid();
  }

  function resetFilters() {
    filterState = { search: '', categories: new Set(), maxPrice: 30, inStockOnly: false, unit: 'all', sortBy: 'recommended' };
    document.getElementById('menu-search').value = '';
    document.getElementById('price-max').value = 30;
    document.getElementById('filter-instock').checked = false;
    document.getElementById('filter-unit').value = 'all';
    document.getElementById('sort-select').value = 'recommended';
    renderSidebarFilters();
    applyFilters();
  }

  function searchCategory(catName) {
    resetFilters();
    filterState.categories.add(catName);
    renderSidebarFilters();
    switchView('menu');
    applyFilters();
  }

  function searchFromHero() {
    const val = document.getElementById('hero-search-input').value;
    resetFilters();
    document.getElementById('menu-search').value = val;
    switchView('menu');
    applyFilters();
  }

  function toggleCategory(cat, isChecked) {
    if (isChecked) filterState.categories.add(cat);
    else filterState.categories.delete(cat);
    applyFilters();
  }

  // 6. Checkout & Validation
  function normalizePhone(raw) {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('06') && digits.length === 10) return '31' + digits.substring(1);
    if (digits.startsWith('316')) return digits;
    return digits; 
  }

  function validatePickupTime(timeStr) {
    const errEl = document.getElementById('time-error');
    errEl.classList.add('hidden');
    
    const date = new Date();
    const isToday = true; // Simplified: assuming same-day order logic
    
    if (date.getDay() === 1) { // Monday
      errEl.textContent = "We zijn op maandag gesloten. Kies a.u.b. een andere dag (via WhatsApp overleg).";
      errEl.classList.remove('hidden');
      return false;
    }

    const [hours, mins] = timeStr.split(':').map(Number);
    if (hours < 12 || (hours === 20 && mins > 30) || hours > 20) {
      errEl.textContent = "Afhalen kan alleen tussen 12:00 en 20:30.";
      errEl.classList.remove('hidden');
      return false;
    }

    if (isToday) {
      const nowHours = date.getHours();
      const nowMins = date.getMinutes();
      if (hours < nowHours || (hours === nowHours && mins < nowMins)) {
        errEl.textContent = "De gekozen tijd is al gepasseerd.";
        errEl.classList.remove('hidden');
        return false;
      }
    }
    return true;
  }

  function buildOrderText(orderId) {
    const v = id => document.getElementById(id).value.trim();
    const lines = cart.map(c => {
      const d = findDish(c.key);
      return `- ${amountStr(d, c.qty)} ${d.name}${d.perGram ? '' : ' (' + d.unit + ')'} – ${formatPrice(d.price * c.qty)}`;
    });
    const totalPrice = formatPrice(cart.reduce((s, c) => s + (findDish(c.key)?.price || 0) * c.qty, 0));
    
    return [
      `*Bestelling ${orderId} via Website*`,
      `Naam: ${v('customer-name')}`,
      `Telefoon: ${v('customer-phone')}`,
      `Afhalen om: ${v('pickup-time')}`,
      '',
      ...lines,
      '',
      `*Totaal: ${totalPrice}*`,
      v('order-notes') ? `Opmerking: ${v('order-notes')}` : ''
    ].join('\n').trim();
  }

  async function submitOrder(e) {
    e.preventDefault();
    const fb = document.getElementById('order-feedback');
    const timeVal = document.getElementById('pickup-time').value;
    
    if (!cart.length) { fb.textContent = 'Je winkelwagen is leeg.'; return; }
    if (!validatePickupTime(timeVal)) return;

    fb.textContent = 'Voorraad verifiëren...';
    
    // Sync pre-checkout
    await loadMenu(); 
    const issues = syncCartToStock();
    if (issues.length) {
      fb.textContent = 'Let op: De voorraad is veranderd (' + issues.join(' ') + '). Controleer je mandje.';
      return;
    }

    // Update Customer info
    customerInfo.name = document.getElementById('customer-name').value;
    customerInfo.phone = document.getElementById('customer-phone').value;
    saveState();

    const orderId = '#LL-' + Math.floor(1000 + Math.random() * 9000);
    const orderText = buildOrderText(orderId);
    const phone = normalizePhone(WHATSAPP_NUMBER);
    const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(orderText)}`;

    // Optional: Log to webhook if implemented later
    // if(ORDER_WEBHOOK_URL) fetch(ORDER_WEBHOOK_URL, { method: 'POST', body: JSON.stringify({id: orderId, cart, customerInfo}) });

    // Show fallback copy button
    const copyBtn = document.getElementById('btn-copy-order');
    copyBtn.classList.remove('hidden');
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(orderText);
      copyBtn.textContent = 'Gekopieerd!';
      setTimeout(() => copyBtn.textContent = 'Kopieer besteltekst', 2000);
    };

    // Clear cart & Redirect
    cart = [];
    saveState();
    renderCart();
    
    fb.textContent = 'Bestelling aangemaakt! WhatsApp wordt geopend...';
    setTimeout(() => window.open(waUrl, '_blank'), 500);
  }

  // 7. Initialization
  function initUI() {
    renderSidebarFilters();
    renderHomeCategories();
    renderMenuGrid();
    renderCart();
    
    // Fill customer defaults
    if (customerInfo.name) document.getElementById('customer-name').value = customerInfo.name;
    if (customerInfo.phone) document.getElementById('customer-phone').value = customerInfo.phone;

    document.dispatchEvent(new Event('menuUpdated'));
  }

  document.addEventListener('DOMContentLoaded', async () => {
    // Navigation routing
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-view]');
      if (t) switchView(t.dataset.view);
    });

    // Filter Bindings
    ['menu-search', 'price-max', 'filter-instock', 'filter-unit', 'sort-select'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', applyFilters);
    });
    
    // Enter on Hero Search
    document.getElementById('hero-search-input')?.addEventListener('keypress', e => {
      if (e.key === 'Enter') searchFromHero();
    });

    // Form
    document.getElementById('order-form')?.addEventListener('submit', submitOrder);

    // Initial Routing based on Hash
    const hash = window.location.hash.replace('#', '');
    switchView(['home', 'menu', 'bestellen', 'voorraad'].includes(hash) ? hash : 'home');

    // Start
    await loadMenu();
  });

  // Export internal functions for HTML triggers
  return {
    getMenu,
    LOW_STOCK,
    addToCart,
    changeQty,
    searchCategory,
    searchFromHero,
    applyFilters,
    resetFilters,
    toggleCategory,
    esc,
    refresh: loadMenu
  };
})();