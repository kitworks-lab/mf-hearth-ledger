import { formatCurrency as cur, formatPercent as pct, escapeHtml as esc } from '../format.js';
import { renderGroupSplitBarSvg } from '../charts/svg-charts.js';

const GROUP_BLURB = { needs: 'Essentials you must cover', wants: 'Lifestyle spending with a cap', savings: 'Reserves, investing and debt paydown' };

export function renderEnvelopesView(container, state, helpers) {
  const { store } = helpers;
  const month = state.activeMonth;
  const summary = store.getMonthSummary(state, month);
  const rollup = store.getEnvelopeRollup(state, month);
  const income = summary.plannedIncome;
  const unassigned = summary.unassigned;
  const tone = unassigned === 0 ? 'pos' : unassigned > 0 ? 'warn' : 'neg';
  const label = unassigned === 0 ? '$0 Ready to Assign' : unassigned > 0 ? `${cur(unassigned)} left to assign` : `${cur(-unassigned)} over-assigned`;

  const groups = state.groups
    .map((group) => {
      const rows = rollup.filter((entry) => entry.group === group.id);
      const total = summary.groups[group.id];
      const spent = summary.groupSpent[group.id];
      const body = rows
        .map((env) => {
          const width = Math.min(100, env.ratio * 100).toFixed(1);
          const cls = env.ratio > 1 ? 'over' : env.ratio >= 0.85 ? 'warn' : '';
          return `<div class="env-row"><div><div class="env-name">${esc(env.name)}</div><div class="env-meta">${income > 0 ? pct(env.limit / income, 1) : '0.0%'} of income</div></div>
<div class="stepper" role="group" aria-label="${esc(env.name)} budget"><button type="button" data-step="-25" data-id="${env.id}" aria-label="Decrease ${esc(env.name)} by 25 dollars">\u2212</button><input type="number" min="0" step="5" inputmode="numeric" value="${env.limit}" data-input="${env.id}" aria-label="${esc(env.name)} budget"><button type="button" data-step="25" data-id="${env.id}" aria-label="Increase ${esc(env.name)} by 25 dollars">+</button></div>
<div><div class="meter"><span class="${cls}" style="width:${width}%"></span></div><div class="env-meta">${cur(env.spent)} spent \u00B7 ${pct(env.ratio)}</div></div>
<div class="n ${env.remaining < 0 ? 'neg' : ''}" style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600">${cur(env.remaining)}<div class="env-meta"><a href="#/ledger?cat=${env.id}">ledger</a></div></div></div>`;
        })
        .join('');
      return `<section class="card env-group" aria-label="${esc(group.name)}"><header><div><h2>${esc(group.name)}</h2><p class="sub" style="margin:0">${GROUP_BLURB[group.id]}</p></div><div class="env-meta"><strong>${cur(total)}</strong> planned \u00B7 ${cur(spent)} spent \u00B7 ${income > 0 ? pct(total / income, 1) : '0%'} (guide ${pct(group.target)})</div></header>${body}</section>`;
    })
    .join('');

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">Zero-based plan \u00B7 ${esc(state.months.find((entry) => entry.id === month).label)}</div><h1>Envelope Planner</h1></div><p>Every dollar of income gets a job.</p></div>
<section class="assign-bar ${unassigned === 0 ? '' : 'unbalanced'}" aria-live="polite">
  <div><div class="kpi-label">Income</div><div class="big-total">${cur(income)}</div></div>
  <div><div class="kpi-label">Assigned</div><div class="big-total">${cur(summary.assigned)}</div></div>
  <div><div class="kpi-label">Unassigned</div><div class="big-total ${tone}">${label}</div></div>
  <div class="toolbar" style="margin:0"><button type="button" class="btn btn-primary" id="apply-503020">Apply 50/30/20 Target</button><button type="button" class="btn" id="toggle-new">+ New Category</button></div>
</section>
<form id="new-env-form" class="card toolbar" hidden style="margin-bottom:16px">
  <label class="field">Name<input type="text" name="name" required maxlength="40" autocomplete="off"></label>
  <label class="field">Group<select name="group"><option value="needs">Needs</option><option value="wants" selected>Wants</option><option value="savings">Savings &amp; Debt</option></select></label>
  <label class="field">Monthly budget<input type="number" name="amount" min="0" step="5" value="0"></label>
  <button type="submit" class="btn btn-primary" style="align-self:flex-end">Create envelope</button>
</form>
<section class="card" style="margin-bottom:16px"><h2>Needs / Wants / Savings Split</h2><p class="sub">Your household ratios against the 50/30/20 guideline</p><div class="chart-wrap">${renderGroupSplitBarSvg(summary.groups.needs, summary.groups.wants, summary.groups.savings)}</div></section>
${groups}`;

  container.querySelector('#apply-503020').onclick = () => store.apply503020Preset();
  const form = container.querySelector('#new-env-form');
  container.querySelector('#toggle-new').onclick = () => {
    form.hidden = !form.hidden;
    if (!form.hidden) form.elements.name.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(form);
    if (!String(data.get('name')).trim()) return;
    store.addEnvelope({ name: data.get('name'), group: data.get('group'), amount: data.get('amount') });
    helpers.toast('Category created');
  };
  container.onclick = (event) => {
    const btn = event.target.closest('[data-step]');
    if (!btn) return;
    const env = rollup.find((entry) => entry.id === btn.dataset.id);
    store.updateEnvelopeLimit(env.id, env.limit + Number(btn.dataset.step));
  };
  container.onchange = (event) => {
    const input = event.target.closest('[data-input]');
    if (input) store.updateEnvelopeLimit(input.dataset.input, input.value);
  };
}