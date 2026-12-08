window.TokoApp = (() => {
  // Bron van het menu: het CSV-bestand in de repo, of later de "Publish to web" CSV-link van Google Sheets.
  const MENU_URL = 'https://docs.google.com/spreadsheets/d/1KjdAtelA08z6f8zrVu1GZxKzV8GqkKmj4UMFK_GupA0/edit?gid=0#gid=0';
  // WhatsApp-nummer van de toko, internationaal en zonder + of spaties (bijv. 31612345678)
  const WHATSAPP_NUMBER = '06 82371056';
  // Vanaf zoveel eenheden (stuks, of porties van 100 g) tonen we "bijna op"
  const LOW_STOCK = 5;

  // Hoofdgroepen voor de filter en de kaarten op home. Onbekende categorieën komen automatisch onder "Overig".
  const GROUPS = {
    'Vlees, vis & saté': ['Vlees', 'Vis', "Gamba's", 'Saté (Kip)', 'Saté (Geit)'],
    'Vegetarisch & groente': ['Tempé', 'Tahu', 'Groente', 'Groente (Luxe)', 'Ei'],
    'Rijst & noedels': ['Basis', 'Satésaus'],
    'Snacks & zoet': ['Snacks', 'Krupuk', 'Zoete snacks', 'Spekkoek'],
    'Drinken': ['Drinken']
  };

  let menu = [];
  let cart = []; // { key, qty }
  let loadError = false;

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

  // Kolommen: Naam van gerecht, Beschrijving, Soort gerecht, Prijs, Eenheid, Image, Beschikbaar, Voorraad
  // Voorraad leeg = niet bijgehouden. Bij "per 100 gram" vul je de voorraad in gram in, anders in aantallen.
  async function loadMenu() {
    try {
      const res = await fetch(MENU_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' bij ophalen van het menubestand');
      const text = (await res.text()).replace(/^\uFEFF/, '');
      if (/^\s*</.test(text)) throw new Error('dit is een webpagina, geen CSV. Controleer MENU_URL (gebruik de publicatielink die op output=csv eindigt)');
      const [head, ...data] = parseCSV(text);
      const names = head.map(h => h.trim().toLowerCase());
      const get = (r, k) => (r[names.indexOf(k)] || '').trim();
      const counts = {};
      data.forEach(r => { const n = get(r, 'naam van gerecht'); counts[n] = (counts[n] || 0) + 1; });

      menu = data
        .filter(r => get(r, 'naam van gerecht') && get(r, 'beschikbaar').toLowerCase() !== 'nee')
        .map(r => {
          const base = get(r, 'naam van gerecht');
          const unit = get(r, 'eenheid');
          const perGram = /100\s*gram/i.test(unit);
          const n = parseFloat(get(r, 'voorraad').replace(',', '.'));
          return {
            key: base + '|' + unit,
            name: counts[base] > 1 ? `${base} (${unit})` : base,
            desc: get(r, 'beschrijving'),
            category: get(r, 'soort gerecht'),
            price: parseFloat(get(r, 'prijs').replace(',', '.')) || 0,
            unit, perGram,
            img: get(r, 'image'),
            stock: isNaN(n) ? null : Math.max(0, Math.floor(perGram ? n / 100 : n))
          };
        });
      loadError = false;
    } catch (err) {
      console.warn('Menu laden mislukt', err);
      loadError = String(err.message || err);
    }
  }

  const getMenu = () => menu;
  const find = key => menu.find(d => d.key === key);
  const inCart = key => cart.find(c => c.key === key)?.qty || 0;
  const stockLeft = d => (d.stock === null ? Infinity : d.stock - inCart(d.key));
  const amount = (d, n) => (d.perGram ? `${n * 100} g` : `${n}×`);
  const groupOf = cat => Object.keys(GROUPS).find(g => GROUPS[g].includes(cat)) || 'Overig';

  function formatPrice(v) { return '€ ' + Number(v).toFixed(2).replace('.', ','); }

  function esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function switchView(name) {
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === `view-${name}`));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    window.location.hash = name;
    window.scrollTo({ top: 0 });
  }

  function dishCard(d) {
    const out = d.stock === 0;
    const note = out ? 'Uitverkocht' : (d.stock !== null && d.stock <= LOW_STOCK ? `Nog ${amount(d, d.stock).replace('×', '')} beschikbaar` : '');
    const imgStyle = d.img ? ` style="background-image:url('${esc(d.img)}')"` : '';
    return `
      <div class="dish-card${out ? ' soldout' : ''}">
        <div>
          <div class="ph dish-img"${imgStyle}>${d.img ? '' : '<span>Foto</span>'}</div>
          <span class="badge">${esc(d.category)}</span>
          <h3>${esc(d.name)}</h3>
          ${d.desc ? `<p>${esc(d.desc)}</p>` : ''}
          ${note ? `<p class="stock-note">${note}</p>` : ''}
        </div>
        <div class="dish-footer">
          <span><strong>${formatPrice(d.price)}</strong> <small class="unit">${esc(d.unit)}</small></span>
          <button class="btn primary" data-add="${esc(d.key)}" ${stockLeft(d) <= 0 ? 'disabled' : ''}>${out ? 'Uitverkocht' : '+ Toevoegen'}</button>
        </div>
      </div>`;
  }

  function fillFilters() {
    const groups = [...new Set(menu.map(d => groupOf(d.category)))]
      .sort((a, b) => Object.keys(GROUPS).indexOf(a) - Object.keys(GROUPS).indexOf(b));
    const select = document.getElementById('menu-category');
    const current = select.value;
    select.innerHTML = '<option value="alle">Alle categorieën</option>' +
      groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
    if (groups.includes(current)) select.value = current;

    document.getElementById('cat-grid').innerHTML = groups.map(g => `
      <button class="cat-card" data-view="menu" data-cat="${esc(g)}">
        <strong>${esc(g)}</strong><span>${menu.filter(d => groupOf(d.category) === g).length} gerechten</span>
      </button>`).join('');
  }

  function renderMenu() {
    const grid = document.getElementById('menu-grid');
    if (loadError && !menu.length) {
      grid.innerHTML = `<p>Het menu kon niet worden geladen.</p><p><small>Reden: ${esc(loadError)}<br>Gezocht naar: ${esc(MENU_URL)}</small></p>`;
      return;
    }
    const search = document.getElementById('menu-search').value.toLowerCase();
    const group = document.getElementById('menu-category').value;
    const items = menu.filter(d =>
      (d.name + ' ' + d.desc).toLowerCase().includes(search) && (group === 'alle' || groupOf(d.category) === group));
    grid.innerHTML = items.length ? items.map(dishCard).join('') : '<p>Geen gerechten gevonden.</p>';
    document.getElementById('featured-grid').innerHTML = menu.filter(d => d.stock !== 0).slice(0, 4).map(dishCard).join('');
  }

  let toastTimer = null;

  function showToast(message) {
    let el = document.getElementById('cart-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cart-toast';
      el.setAttribute('role', 'status');
      el.style.cssText = [
        'position:fixed',
        'bottom:1.25rem',
        'right:1.25rem',
        'z-index:50',
        'background:#271b4d',
        'color:#fff',
        'padding:0.75rem 1.1rem',
        'border-radius:999px',
        'box-shadow:0 6px 20px rgba(0,0,0,0.2)',
        'font-weight:600'
      ].join(';');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 2500);
  }

  function addToCart(key) {
    const d = find(key);
    if (!d || stockLeft(d) <= 0) return;
    const line = cart.find(c => c.key === key);
    if (line) line.qty += 1; else cart.push({ key, qty: 1 });
    renderCart(); renderMenu();
    showToast(`${d.name} toegevoegd aan winkelwagen`);
  }

  function changeQty(key, delta) {
    const d = find(key), line = cart.find(c => c.key === key);
    if (!d || !line || (delta > 0 && stockLeft(d) <= 0)) return;
    line.qty += delta;
    if (line.qty <= 0) cart = cart.filter(c => c.key !== key);
    renderCart(); renderMenu();
  }

  function removeFromCart(key) {
    cart = cart.filter(c => c.key !== key);
    renderCart(); renderMenu();
  }

  const cartTotal = () => cart.reduce((s, c) => s + (find(c.key)?.price || 0) * c.qty, 0);

  function renderCart() {
    cart = cart.filter(c => find(c.key));
    const box = document.getElementById('cart-items');
    document.getElementById('cart-count').textContent = cart.reduce((s, c) => s + c.qty, 0);
    document.getElementById('cart-total').textContent = formatPrice(cartTotal());
    if (!cart.length) { box.innerHTML = '<p>Je winkelwagen is nog leeg. Kies gerechten uit het menu.</p>'; return; }
    box.innerHTML = cart.map(c => {
      const d = find(c.key);
      return `
        <div class="cart-row">
          <span>${esc(d.name)}<br><small class="unit">${amount(d, c.qty)}${d.perGram ? '' : ' ' + esc(d.unit)}</small></span>
          <div>
            <span class="qty">
              <button aria-label="Minder" data-qty="-1" data-key="${esc(c.key)}">−</button>
              <button aria-label="Meer" data-qty="1" data-key="${esc(c.key)}" ${stockLeft(d) <= 0 ? 'disabled' : ''}>+</button>
            </span>
            <strong>${formatPrice(d.price * c.qty)}</strong>
            <button class="btn danger" aria-label="Verwijderen" data-remove="${esc(c.key)}">X</button>
          </div>
        </div>`;
    }).join('');
  }

  // Na het verversen van de voorraad: pas het winkelmandje aan en geef terug wat er veranderd is
  function syncCartToStock() {
    const issues = [];
    cart = cart.filter(c => {
      const d = find(c.key);
      if (!d) { issues.push('een gerecht is niet meer beschikbaar'); return false; }
      if (d.stock !== null && c.qty > d.stock) {
        issues.push(`${d.name}: nog maar ${amount(d, d.stock).replace('×', '')} beschikbaar`);
        c.qty = d.stock;
      }
      return c.qty > 0;
    });
    return issues;
  }

  function buildMessage() {
    const v = id => document.getElementById(id).value.trim();
    const lines = cart.map(c => {
      const d = find(c.key);
      return `- ${amount(d, c.qty)} ${d.name}${d.perGram ? '' : ' (' + d.unit + ')'} – ${formatPrice(d.price * c.qty)}`;
    });
    return [
      'Nieuwe bestelling via de website',
      `Naam: ${v('customer-name')}`,
      `Telefoon: ${v('customer-phone')}`,
      `Afhalen om: ${v('pickup-time')}`,
      '', ...lines, '',
      `Totaal: ${formatPrice(cartTotal())}`,
      v('order-notes') ? `Opmerking: ${v('order-notes')}` : ''
    ].join('\n').trim();
  }

  async function refresh() {
    await loadMenu();
    fillFilters();
    renderMenu();
    renderCart();
    document.dispatchEvent(new Event('menuUpdated'));
  }

  async function submitOrder(e) {
    e.preventDefault();
    const fb = document.getElementById('order-feedback');
    if (!cart.length) { fb.textContent = 'Voeg eerst gerechten toe vanuit het menu.'; return; }
    fb.textContent = 'Voorraad controleren…';
    await refresh(); // altijd met de laatste voorraad bestellen
    const issues = syncCartToStock();
    if (issues.length) {
      renderCart(); renderMenu();
      fb.textContent = 'De voorraad is aangepast (' + issues.join('; ') + '). Controleer je bestelling en probeer opnieuw.';
      return;
    }
    if (!WHATSAPP_NUMBER) { fb.textContent = 'Bestellen is nog niet gekoppeld: vul WHATSAPP_NUMBER in app.js in.'; return; }
    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(buildMessage())}`;
    cart = [];
    e.target.reset();
    renderCart(); renderMenu();
    fb.textContent = 'WhatsApp wordt geopend. Verstuur het bericht om je bestelling te bevestigen.';
    window.location.href = url;
  }

  async function init() {
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-view],[data-cat],[data-add],[data-qty],[data-remove]');
      if (!t) return;
      const d = t.dataset;
      if (d.cat) { document.getElementById('menu-category').value = d.cat; renderMenu(); }
      if (d.view) switchView(d.view);
      if (d.add) addToCart(d.add);
      if (d.qty) changeQty(d.key, Number(d.qty));
      if (d.remove) removeFromCart(d.remove);
    });
    document.getElementById('menu-search').addEventListener('input', renderMenu);
    document.getElementById('menu-category').addEventListener('change', renderMenu);
    document.getElementById('order-form').addEventListener('submit', submitOrder);

    const hash = window.location.hash.replace('#', '');
    switchView(['home', 'menu', 'bestellen', 'voorraad'].includes(hash) ? hash : 'home');
    document.getElementById('menu-grid').innerHTML = '<p>Menu laden…</p>';
    renderCart();
    await refresh();
  }

  document.addEventListener('DOMContentLoaded', init);

  return { getMenu, refresh, formatPrice, esc, amount, switchView, LOW_STOCK };
})();