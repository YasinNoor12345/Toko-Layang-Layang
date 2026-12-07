(() => {
  // Link naar de Google Sheet waar de voorraad wordt aangepast (leeg = knop verborgen)
  const SHEET_EDIT_URL = 'https://docs.google.com/spreadsheets/d/1Kw0f0nWrRohWEpx93LCG4kr3hkgtFECZ7xGRbaDBuB4/edit?gid=2000880436#gid=2000880436';

  const LABELS = { out: 'Uitverkocht', low: 'Bijna op', ok: 'Op voorraad', untracked: 'Niet bijgehouden' };
  const status = d => d.stock === null ? 'untracked' : d.stock === 0 ? 'out' : d.stock <= TokoApp.LOW_STOCK ? 'low' : 'ok';

  function render() {
    const list = document.getElementById('stock-list');
    const onlyLow = document.getElementById('stock-filter').value === 'laag';
    const order = { out: 0, low: 1, ok: 2, untracked: 3 };
    const menu = TokoApp.getMenu();
    const items = menu
      .filter(d => !onlyLow || ['out', 'low'].includes(status(d)))
      .sort((a, b) => order[status(a)] - order[status(b)]);

    const n = s => menu.filter(d => status(d) === s).length;
    document.getElementById('stock-summary').textContent =
      `${menu.length} gerechten · ${n('out')} uitverkocht · ${n('low')} bijna op · ${n('untracked')} niet bijgehouden`;

    list.innerHTML = items.length ? items.map(d => {
      const s = status(d);
      const qty = d.stock === null ? '–' : (d.perGram ? `${d.stock * 100} g` : `${d.stock} ${TokoApp.esc(d.unit)}`);
      return `<div class="cart-row">
        <span><strong>${TokoApp.esc(d.name)}</strong><br><small class="unit">${TokoApp.esc(d.category)}</small></span>
        <span><span class="chip chip-${s}">${LABELS[s]}</span> ${qty}</span>
      </div>`;
    }).join('') : '<p>Niets om te tonen.</p>';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const link = document.getElementById('sheet-link');
    if (SHEET_EDIT_URL) link.href = SHEET_EDIT_URL; else link.classList.add('hidden');
    document.getElementById('stock-filter').addEventListener('change', render);
    document.getElementById('stock-refresh').addEventListener('click', () => TokoApp.refresh());
    document.addEventListener('menuUpdated', render);
  });
})();