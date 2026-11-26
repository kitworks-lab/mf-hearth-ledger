import { formatCurrency as cur, formatSignedCurrency as signed, formatShortDate as shortDate, escapeHtml as esc, toCsv, downloadTextFile } from '../format.js';

const filters = { q: '', type: 'all', sort: 'newest' };
let lastCat = null;
let catFilter = 'all';

export function renderLedgerView(container, state, helpers) {
  const { store } = helpers;
  const urlCat = helpers.query.get('cat');
  if (urlCat !== lastCat) {
    lastCat = urlCat;
    if (urlCat) catFilter = urlCat;
  }
  const month = state.activeMonth;
  const names = Object.fromEntries(state.envelopes.map((env) => [env.id, env.name]));
  names.income = 'Income';

  const rows = state.transactions
    .filter((entry) => entry.date.startsWith(month))
    .filter((entry) => filters.type === 'all' || (filters.type === 'income' ? entry.kind === 'income' : entry.kind === 'expense'))
    .filter((entry) => catFilter === 'all' || entry.categoryId === catFilter)
    .filter((entry) => !filters.q || entry.payee.toLowerCase().includes(filters.q.toLowerCase()) || (names[entry.categoryId] ?? '').toLowerCase().includes(filters.q.toLowerCase()));
  rows.sort((left, right) => {
    if (filters.sort === 'largest') return right.amount - left.amount;
    if (filters.sort === 'category') return (names[left.categoryId] ?? '').localeCompare(names[right.categoryId] ?? '') || right.date.localeCompare(left.date);
    return right.date.localeCompare(left.date) || right.id.localeCompare(left.id);
  });
  const outflow = rows.filter((entry) => entry.kind === 'expense').reduce((sum, entry) => sum + entry.amount, 0);
  const inflow = rows.filter((entry) => entry.kind === 'income').reduce((sum, entry) => sum + entry.amount, 0);

  const options = ['<option value="all">All categories</option>']
    .concat(state.envelopes.map((env) => `<option value="${env.id}" ${catFilter === env.id ? 'selected' : ''}>${esc(env.name)}</option>`))
    .concat(`<option value="income" ${catFilter === 'income' ? 'selected' : ''}>Income</option>`)
    .join('');
  const opt = (value, text, current) => `<option value="${value}" ${current === value ? 'selected' : ''}>${text}</option>`;

  const body = rows
    .map(
      (entry) => `<tr><td class="date">${shortDate(entry.date)}</td><td>${esc(entry.payee)}</td><td><a href="#/ledger?cat=${entry.categoryId}">${esc(names[entry.categoryId] ?? entry.categoryId)}</a></td><td class="n ${entry.kind === 'income' ? 'pos' : ''}">${entry.kind === 'income' ? '+' : '\u2212'}${cur(entry.amount, { cents: true })}</td><td><button type="button" class="btn btn-sm ${entry.cleared ? 'btn-primary' : ''}" data-clear="${entry.id}" aria-pressed="${entry.cleared}" aria-label="Toggle cleared">\u2713</button> <button type="button" class="btn btn-sm btn-danger" data-del="${entry.id}" aria-label="Delete ${esc(entry.payee)}">\u00D7</button></td></tr>`,
    )
    .join('');

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">${esc(state.months.find((entry) => entry.id === month).label)}</div><h1>Household Ledger</h1></div><div class="toolbar" style="margin:0"><button type="button" class="btn btn-primary" id="ledger-add">+ Add Entry</button><button type="button" class="btn" id="export-csv">Export CSV</button><button type="button" class="btn" id="export-json">Export JSON</button><button type="button" class="btn btn-danger" id="reset-demo">Reset Demo Data</button></div></div>
<div class="toolbar">
  <input type="search" id="f-q" placeholder="Search merchant or category" value="${esc(filters.q)}" aria-label="Search transactions">
  <select id="f-cat" aria-label="Category">${options}</select>
  <select id="f-type" aria-label="Type">${opt('all', 'All', filters.type)}${opt('expense', 'Expenses', filters.type)}${opt('income', 'Income', filters.type)}</select>
  <select id="f-sort" aria-label="Sort">${opt('newest', 'Newest', filters.sort)}${opt('largest', 'Largest', filters.sort)}${opt('category', 'Category', filters.sort)}</select>
</div>
<section class="kpi-strip" aria-label="Filtered totals" aria-live="polite">
  <div class="kpi"><div class="kpi-label">Entries</div><div class="kpi-value">${rows.length}</div></div>
  <div class="kpi k-alert"><div class="kpi-label">Outflow</div><div class="kpi-value">${cur(outflow, { cents: true })}</div></div>
  <div class="kpi"><div class="kpi-label">Inflow</div><div class="kpi-value pos">${cur(inflow, { cents: true })}</div></div>
  <div class="kpi k-spent"><div class="kpi-label">Net</div><div class="kpi-value ${inflow - outflow < 0 ? 'neg' : 'pos'}">${signed(inflow - outflow)}</div></div>
</section>
<div class="table-wrap"><table><thead><tr><th>Date</th><th>Payee</th><th>Category</th><th class="n">Amount</th><th>Cleared / Delete</th></tr></thead><tbody>${body || '<tr><td colspan="5" class="empty">No entries match these filters.</td></tr>'}</tbody></table></div>`;

  const keepFocus = (id) => {
    const input = container.querySelector(id);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  };
  container.querySelector('#f-q').oninput = (event) => {
    filters.q = event.target.value;
    renderLedgerView(container, state, helpers);
    keepFocus('#f-q');
  };
  container.querySelector('#f-cat').onchange = (event) => {
    catFilter = event.target.value;
    renderLedgerView(container, state, helpers);
  };
  container.querySelector('#f-type').onchange = (event) => {
    filters.type = event.target.value;
    renderLedgerView(container, state, helpers);
  };
  container.querySelector('#f-sort').onchange = (event) => {
    filters.sort = event.target.value;
    renderLedgerView(container, state, helpers);
  };
  container.querySelector('#ledger-add').onclick = () => helpers.openQuickAdd();
  container.querySelector('#export-csv').onclick = () => {
    const data = rows.map((entry) => [entry.date, entry.payee, names[entry.categoryId] ?? entry.categoryId, entry.kind, entry.amount.toFixed(2), entry.cleared ? 'yes' : 'no']);
    downloadTextFile(`hearth-ledger-${month}.csv`, toCsv(['Date', 'Payee', 'Category', 'Type', 'Amount', 'Cleared'], data), 'text/csv');
  };
  container.querySelector('#export-json').onclick = () => downloadTextFile(`hearth-ledger-${month}.json`, JSON.stringify(rows, null, 2), 'application/json');
  container.querySelector('#reset-demo').onclick = () => {
    if (!globalThis.confirm('Reset all data back to the demo household?')) return;
    filters.q = '';
    filters.type = 'all';
    filters.sort = 'newest';
    catFilter = 'all';
    store.resetDemoData();
    helpers.toast('Demo data restored');
  };
  container.onclick = (event) => {
    const clear = event.target.closest('[data-clear]');
    if (clear) return store.toggleTransactionCleared(clear.dataset.clear);
    const del = event.target.closest('[data-del]');
    if (del) {
      store.deleteTransaction(del.dataset.del);
      helpers.toast('Entry deleted');
    }
  };
}