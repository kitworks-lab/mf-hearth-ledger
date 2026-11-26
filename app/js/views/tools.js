import { formatCurrency as cur, escapeHtml as esc } from '../format.js';
import { renderDebtPayoffChartSvg, renderRunwayGaugeSvg } from '../charts/svg-charts.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CUTS = [
  { id: 'dining', label: 'Dining & Coffee' },
  { id: 'subscriptions', label: 'Subscriptions & Media' },
  { id: 'activities', label: 'Activities & Books' },
  { id: 'personal', label: 'Personal Allowance' },
];
const SPLIT = [
  { name: 'Bills Checking', share: 0.52 },
  { name: 'Daily Spending', share: 0.18 },
  { name: 'Emergency Reserve', share: 0.14 },
  { name: 'Investments', share: 0.16 },
];
const PER_MONTH = { biweekly: 26 / 12, semimonthly: 2, monthly: 1 };

const local = { extra: null, cuts: new Set(), pay: 3420, freq: 'semimonthly' };

const floor1 = (value) => (Math.floor(value * 10) / 10).toFixed(1);

function dateAfter(month, months) {
  const [year, mon] = month.split('-').map(Number);
  const index = mon - 1 + months;
  return `${MON[index % 12]} ${year + Math.floor(index / 12)}`;
}

export function renderToolsView(container, state, helpers) {
  const { store } = helpers;
  const month = state.activeMonth;
  if (local.extra === null) local.extra = state.settings.debtExtraMonthly;
  const rollup = store.getEnvelopeRollup(state, month);
  const settings = state.settings;
  const cutAmount = (id) => rollup.find((entry) => entry.id === id)?.limit ?? 0;

  const debtRows = state.debts
    .map((debt) => `<tr><td><strong>${esc(debt.name)}</strong></td><td class="n">${cur(debt.balance)}</td><td class="n">${(debt.apr * 100).toFixed(1)}%</td><td class="n">${cur(debt.minPayment)}</td></tr>`)
    .join('');
  const cutBoxes = CUTS.map((cut) => `<label class="split-row" style="cursor:pointer"><span><input type="checkbox" data-cut="${cut.id}" ${local.cuts.has(cut.id) ? 'checked' : ''}> Cut ${cut.label}</span><span>\u2212${cur(cutAmount(cut.id))}/mo</span></label>`).join('');

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">Interactive workbench</div><h1>Money Tools</h1></div><p>Everything recalculates instantly \u00B7 nothing leaves this device</p></div>
<section class="card debt-lab"><h2>1. Debt Payoff Lab</h2><p class="sub">Avalanche (highest APR first) vs Snowball (smallest balance first)</p>
<div class="lab-grid"><div class="lab-left"><div class="table-wrap" style="margin-bottom:8px"><table><thead><tr><th>Debt</th><th class="n">Balance</th><th class="n">APR</th><th class="n">Minimum</th></tr></thead><tbody>${debtRows}</tbody></table></div>
<div class="slider-row"><label for="extra-slider">Extra monthly payment</label><input type="range" id="extra-slider" min="0" max="1000" step="10" value="${local.extra}"><output id="extra-out">${cur(local.extra)}</output></div>
<div id="payoff-out" aria-live="polite"></div></div><div class="lab-right" id="payoff-chart"></div></div></section>
<div class="tool-grid">
<section class="card"><h2>2. Runway Stress Test</h2><p class="sub">Tick the Wants you would cut in a bare-bones stretch</p>${cutBoxes}<div id="stress-out" aria-live="polite" style="margin-top:10px"></div></section>
<section class="card"><h2>3. Paycheck Split Allocator</h2><p class="sub">Exact transfers per paycheck</p>
<div class="toolbar"><label class="field">Net paycheck<input type="number" id="pay-amt" min="0" step="10" value="${local.pay}"></label>
<label class="field">Frequency<select id="pay-freq"><option value="biweekly">Bi-weekly</option><option value="semimonthly">Semi-monthly</option><option value="monthly">Monthly</option></select></label></div>
<div id="split-out" aria-live="polite"></div></section>
</div>`;
  container.querySelector('#pay-freq').value = local.freq;

  const paint = () => {
    const avalanche = store.simulateDebtPayoff(state.debts, local.extra, 'avalanche');
    const snowball = store.simulateDebtPayoff(state.debts, local.extra, 'snowball');
    const saved = snowball.totalInterest - avalanche.totalInterest;
    const monthDiff = snowball.months - avalanche.months;
    const card = (title, result, cls) => `<article class="card strategy ${cls}"><h3>${title}</h3><dl><dt>Debt-free date</dt><dd>${dateAfter(month, result.months)} (${result.months} mo)</dd><dt>Total interest paid</dt><dd>${cur(result.totalInterest)}</dd><dt>Interest saved vs minimums only</dt><dd class="pos">${cur(base.totalInterest - result.totalInterest)}</dd></dl></article>`;
    const base = store.simulateDebtPayoff(state.debts, 0, 'avalanche');
    container.querySelector('#payoff-out').innerHTML = `<div class="compare">${card('Avalanche', avalanche, '')}${card('Snowball', snowball, 'snowball')}</div>
<p class="env-meta" style="margin:8px 0"><strong>Avalanche saves ${cur(saved)} more interest than Snowball</strong>${avalanche.months < snowball.months ? ` and finishes ${monthDiff} month${monthDiff === 1 ? '' : 's'} sooner` : ''}.</p>`;
    container.querySelector('#payoff-chart').innerHTML = `<div class="chart-wrap">${renderDebtPayoffChartSvg(avalanche.curve, snowball.curve)}</div>`;

    const normal = settings.essentialsMonthly;
    const cut = [...local.cuts].reduce((sum, id) => sum + cutAmount(id), 0);
    const burn = Math.max(settings.bareBonesMonthly, normal - cut);
    const normalMonths = settings.liquidSavings / normal;
    const stressMonths = settings.liquidSavings / burn;
    const bare = settings.liquidSavings / settings.bareBonesMonthly;
    container.querySelector('#stress-out').innerHTML = `<div class="split-row"><span>Monthly survival burn</span><strong>${cur(normal)} \u2192 ${cur(burn)}</strong></div>
<div class="split-row"><span>Runway</span><strong class="pos">${floor1(normalMonths)} mo \u2192 ${floor1(stressMonths)} mo</strong></div>
<div class="chart-wrap">${renderRunwayGaugeSvg(stressMonths, settings.targetRunwayMonths, bare)}</div>`;

    const perMonth = PER_MONTH[local.freq];
    const total = Number(local.pay) || 0;
    const rows = SPLIT.map((part) => `<div class="split-row"><span>${part.name} <span class="env-meta">${Math.round(part.share * 100)}%</span></span><strong>${cur(total * part.share, { cents: true })}</strong></div>`).join('');
    container.querySelector('#split-out').innerHTML = `${rows}<div class="split-row"><span>Monthly equivalent (${perMonth.toFixed(2)} checks)</span><strong>${cur(total * perMonth)}</strong></div>`;
  };

  container.querySelector('#extra-slider').oninput = (event) => {
    local.extra = Number(event.target.value);
    container.querySelector('#extra-out').textContent = cur(local.extra);
    paint();
  };
  container.onchange = (event) => {
    const box = event.target.closest('[data-cut]');
    if (!box) return;
    if (box.checked) local.cuts.add(box.dataset.cut);
    else local.cuts.delete(box.dataset.cut);
    paint();
  };
  container.querySelector('#pay-amt').oninput = (event) => {
    local.pay = Number(event.target.value);
    paint();
  };
  container.querySelector('#pay-freq').onchange = (event) => {
    local.freq = event.target.value;
    paint();
  };
  paint();
}