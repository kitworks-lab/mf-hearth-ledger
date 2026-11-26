import * as store from './store/budget-store.js';
import { formatCurrency, escapeHtml } from './format.js';
import { renderOverviewView } from './views/overview.js';

const loaders = {
  '/envelopes': () => import('./views/envelopes.js').then((mod) => mod.renderEnvelopesView),
  '/ledger': () => import('./views/ledger.js').then((mod) => mod.renderLedgerView),
  '/bills': () => import('./views/bills.js').then((mod) => mod.renderBillsView),
  '/goals': () => import('./views/goals.js').then((mod) => mod.renderGoalsView),
  '/tools': () => import('./views/tools.js').then((mod) => mod.renderToolsView),
};

const app = document.getElementById('app');
const nav = document.getElementById('main-nav');
const navToggle = document.getElementById('nav-toggle');
const monthSelect = document.getElementById('month-select');
const dialog = document.getElementById('quick-add-dialog');
const form = document.getElementById('quick-add-form');
const categorySelect = document.getElementById('qa-category');
let toastTimer = 0;
let renderToken = 0;

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  const route = path === '/' || loaders[path] ? path : '/';
  return { route, query: new URLSearchParams(query) };
}

function toast(message) {
  let node = document.getElementById('toast');
  if (!node) {
    node = document.createElement('div');
    node.id = 'toast';
    node.setAttribute('role', 'status');
    node.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1B2421;color:#fff;padding:10px 18px;border-radius:8px;font-weight:600;z-index:60;box-shadow:0 8px 24px rgba(27,36,33,.3);transition:opacity .2s';
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.style.opacity = '0';
  }, 2200);
}

function openQuickAdd() {
  const state = store.getState();
  categorySelect.innerHTML = state.envelopes.map((env) => `<option value="${env.id}">${escapeHtml(env.name)}</option>`).join('');
  form.reset();
  const month = state.activeMonth;
  const day = state.months.find((entry) => entry.id === month)?.status === 'active' ? state.todayDay : 1;
  form.elements.date.value = `${month}-${String(day).padStart(2, '0')}`;
  clearError();
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  form.elements.payee.focus();
}

function clearError() {
  form.querySelector('.qa-error')?.remove();
}

function showError(message) {
  clearError();
  const node = document.createElement('p');
  node.className = 'qa-error neg';
  node.setAttribute('role', 'alert');
  node.textContent = message;
  form.querySelector('.qa-actions').before(node);
}

async function render() {
  const token = (renderToken += 1);
  const { route, query } = parseHash();
  const state = store.getState();
  monthSelect.value = state.activeMonth;
  nav.querySelectorAll('a').forEach((link) => {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const helpers = { store, query, toast, openQuickAdd, formatCurrency };
  try {
    if (route === '/') {
      renderOverviewView(app, state, helpers);
    } else {
      const view = await loaders[route]();
      if (token !== renderToken) return;
      view(app, store.getState(), helpers);
    }
  } catch (error) {
    app.innerHTML = '<p class="empty">This view could not load. Please reload the page.</p>';
    console.error(error);
  }
}

window.addEventListener('hashchange', () => {
  app.onclick = app.onchange = app.oninput = null;
  nav.classList.remove('open');
  navToggle.setAttribute('aria-expanded', 'false');
  render();
  window.scrollTo(0, 0);
});

store.subscribe(() => {
  const active = document.activeElement;
  if (active && app.contains(active) && active.matches('input[type=search],input[type=range]')) return;
  render();
});

monthSelect.addEventListener('change', () => store.setActiveMonth(monthSelect.value));
navToggle.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  navToggle.setAttribute('aria-expanded', String(open));
});
document.getElementById('open-quick-add').addEventListener('click', openQuickAdd);
document.getElementById('qa-cancel').addEventListener('click', () => dialog.close());

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const payee = String(data.get('payee')).trim();
  const amount = Number(data.get('amount'));
  const date = String(data.get('date'));
  if (!payee) return showError('Enter a payee or description.');
  if (!Number.isFinite(amount) || amount <= 0) return showError('Enter an amount greater than zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return showError('Choose a valid date.');
  const id = store.addTransaction({ kind: data.get('kind'), payee, amount, categoryId: data.get('category'), date });
  if (!id) return showError('That entry could not be saved.');
  dialog.close();
  toast(`Saved ${formatCurrency(amount, { cents: true })} \u00B7 ${payee}`);
});

render();