(() => {
  const SHEET_EDIT_URL = 'https://docs.google.com/spreadsheets/d/1KjdAtelA08z6f8zrVu1GZxKzV8GqkKmj4UMFK_GupA0/edit?gid=0#gid=0';
  
  const LABELS = { out: 'Uitverkocht', low: 'Bijna op', ok: 'Op voorraad', untracked: 'Niet bijgehouden' };
  
  function getStatus(d) {
    if (d.stock === null) return 'untracked';
    if (d.stock === 0) return 'out';
    if (d.stock <= TokoApp.LOW_STOCK) return 'low';
    return 'ok';
  }

  function renderAdminPanel() {
    const menu = TokoApp.getMenu();
    if (!menu.length) return;

    // Filters
    const searchQuery = document.getElementById('stock-search').value.toLowerCase();
    const filterType = document.getElementById('stock-filter').value;
    
    // Counters
    const count = s => menu.filter(d => getStatus(d) === s).length;
    document.getElementById('stat-total').textContent = menu.length;
    document.getElementById('stat-out').textContent = count('out');
    document.getElementById('stat-low').textContent = count('low');
    document.getElementById('stat-ok').textContent = count('ok');

    // Sort order mapping
    const order = { out: 0, low: 1, ok: 2, untracked: 3 };

    const items = menu
      .filter(d => {
        if (searchQuery && !d.name.toLowerCase().includes(searchQuery)) return false;
        const s = getStatus(d);
        if (filterType === 'actie' && !['out', 'low'].includes(s)) return false;
        if (filterType === 'out' && s !== 'out') return false;
        return true;
      })
      .sort((a, b) => {
        const orderDiff = order[getStatus(a)] - order[getStatus(b)];
        return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name);
      });

    const list = document.getElementById('stock-list');
    list.innerHTML = items.length ? items.map(d => {
      const s = getStatus(d);
      const qtyStr = d.stock === null ? '–' : (d.perGram ? `${d.stock * 100}g` : `${d.stock} stuks`);
      
      return `
        <div class="admin-row">
          <div class="cart-item-info">
            <h4>${TokoApp.esc(d.name)}</h4>
            <span class="unit">${TokoApp.esc(d.category)}</span>
          </div>
          <div class="cart-item-price">
            <span class="chip chip-${s}">${LABELS[s]}</span>
            <span><strong>${qtyStr}</strong></span>
          </div>
        </div>`;
    }).join('') : '<p style="padding: 1rem">Geen gerechten gevonden die aan de filters voldoen.</p>';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const link = document.getElementById('sheet-link');
    if (SHEET_EDIT_URL) link.href = SHEET_EDIT_URL; else link.classList.add('hidden');

    // Bind inputs
    document.getElementById('stock-search').addEventListener('input', renderAdminPanel);
    document.getElementById('stock-filter').addEventListener('change', renderAdminPanel);
    
    // Force refresh app state
    document.getElementById('stock-refresh').addEventListener('click', async () => {
      const btn = document.getElementById('stock-refresh');
      btn.textContent = 'Vernieuwen...';
      await TokoApp.refresh();
      btn.textContent = '↻ Vernieuwen';
    });

    document.addEventListener('menuUpdated', renderAdminPanel);
  });
})();