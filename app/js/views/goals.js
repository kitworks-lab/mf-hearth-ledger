import { formatCurrency as cur, formatPercent as pct, escapeHtml as esc } from '../format.js';
import { renderRunwayGaugeSvg } from '../charts/svg-charts.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function completion(month, monthsToGo) {
  const [year, mon] = month.split('-').map(Number);
  const index = mon - 1 + monthsToGo;
  return `${MON[index % 12]} ${year + Math.floor(index / 12)}`;
}

const monthsToGo = (goal, monthly = goal.monthly) => (goal.current >= goal.target ? 0 : monthly > 0 ? Math.ceil((goal.target - goal.current) / monthly) : Infinity);
const finish = (month, goal, monthly) => {
  const months = monthsToGo(goal, monthly);
  return Number.isFinite(months) ? { months: `${months} mo`, date: months === 0 ? 'Funded' : completion(month, months) } : { months: '\u221E', date: 'Set a contribution' };
};

export function renderGoalsView(container, state, helpers) {
  const { store } = helpers;
  const month = state.activeMonth;
  const runway = store.getEmergencyRunway(state);
  const fund = state.goals.find((goal) => goal.id === 'goal-emergency');
  const fundFinish = finish(month, fund, fund.monthly);
  const sinking = state.goals.filter((goal) => goal.id !== 'goal-emergency');
  const floor1 = (value) => (Math.floor(value * 10) / 10).toFixed(1);

  const cards = sinking
    .map((goal) => {
      const ratio = Math.min(1, goal.current / goal.target);
      const when = finish(month, goal, goal.monthly);
      return `<article class="card goal-card" data-goal="${goal.id}">
<div class="goal-top"><div style="flex:1;min-width:0"><div class="goal-title">${esc(goal.name)}</div><div class="goal-amt"><span data-role="current">${cur(goal.current)}</span> of ${cur(goal.target)} \u00B7 ${pct(ratio)}</div></div></div>
<div class="meter" role="img" aria-label="${pct(ratio)} funded"><span style="width:${(ratio * 100).toFixed(1)}%;background:${goal.color}"></span></div>
<div class="slider-row"><label for="m-${goal.id}">Monthly</label><input type="range" id="m-${goal.id}" min="0" max="500" step="10" value="${goal.monthly}" data-slider="${goal.id}"><output data-role="out">${cur(goal.monthly)}</output></div>
<div class="env-meta" aria-live="polite"><strong data-role="months">${when.months}</strong> to goal \u00B7 target date <strong data-role="date">${when.date}</strong></div>
<button type="button" class="btn btn-sm" data-deposit="${goal.id}">+$100 Deposit</button></article>`;
    })
    .join('');

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">Reserves &amp; sinking funds</div><h1>Goals</h1></div><p>${cur(sinking.reduce((sum, goal) => sum + goal.current, 0))} saved across ${sinking.length} sinking funds</p></div>
<section class="card" style="margin-bottom:16px"><h2>Emergency Fund &amp; Runway</h2>
<p class="sub">Reserve ${cur(fund.current)} \u00B7 target ${cur(fund.target)} (${runway.targetMonths} months) \u00B7 projected completion <strong>${fundFinish.date}</strong> at ${cur(fund.monthly)}/mo</p>
<div class="chart-wrap">${renderRunwayGaugeSvg(runway.currentMonths, runway.targetMonths, runway.bareBonesMonths)}</div>
<div class="meter" style="margin-top:8px"><span style="width:${Math.min(100, (fund.current / fund.target) * 100).toFixed(1)}%"></span></div>
<p class="env-meta" style="margin-top:6px">${floor1(runway.currentMonths)} mo at normal spending \u00B7 ${floor1(runway.bareBonesMonths)} mo bare-bones \u00B7 ${cur(Math.max(0, fund.target - fund.current))} to go</p></section>
<h2 style="margin-bottom:10px">Sinking Funds</h2>
<div class="grid g3">${cards}</div>`;

  container.oninput = (event) => {
    const slider = event.target.closest('[data-slider]');
    if (!slider) return;
    const card = slider.closest('[data-goal]');
    const goal = sinking.find((entry) => entry.id === card.dataset.goal);
    const result = finish(month, goal, Number(slider.value));
    card.querySelector('[data-role=out]').textContent = cur(Number(slider.value));
    card.querySelector('[data-role=months]').textContent = result.months;
    card.querySelector('[data-role=date]').textContent = result.date;
  };
  container.onchange = (event) => {
    const slider = event.target.closest('[data-slider]');
    if (slider) store.updateGoalContribution(slider.dataset.slider, slider.value);
  };
  container.onclick = (event) => {
    const deposit = event.target.closest('[data-deposit]');
    if (deposit) {
      store.addGoalDeposit(deposit.dataset.deposit, 100);
      helpers.toast('Deposited $100');
    }
  };
}