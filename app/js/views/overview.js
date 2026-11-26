import { formatCurrency as cur, formatPercent as pct, escapeHtml as esc } from '../format.js';
import { renderBurnPaceChartSvg, renderCategoryComparisonSvg } from '../charts/svg-charts.js';

let paceMode = 'cumulative';
const KEY_ENVELOPES = ['dining', 'groceries', 'housing', 'childcare', 'utilities', 'transit', 'home', 'activities', 'subscriptions'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const floor1 = (value) => (Math.floor(value * 10) / 10).toFixed(1);
const meterClass = (ratio) => (ratio > 1 ? 'over' : ratio >= 0.85 ? 'warn' : '');

function upcomingBills(state, month, info, today) {
  const rows = state.bills
    .filter((bill) => !bill.paused)
    .map((bill) => {
      const paid = Boolean(bill.paid[month]);
      const current = !paid || bill.dueDay > today;
      const urgent = !paid && bill.dueDay >= today;
      return { bill, paid, current, urgent, key: (urgent ? 0 : 100) + (current ? bill.dueDay : info.days + bill.dueDay) };
    });
  return rows.sort((left, right) => left.key - right.key).slice(0, 4);
}

export function renderOverviewView(container, state, helpers) {
  const { store } = helpers;
  const month = state.activeMonth;
  const info = state.months.find((entry) => entry.id === month);
  const summary = store.getMonthSummary(state, month);
  const rollup = store.getEnvelopeRollup(state, month);
  const series = store.getDailyBurnSeries(state, month);
  const runway = store.getEmergencyRunway(state);
  const today = info.status === 'active' ? state.todayDay : info.status === 'history' ? info.days : 0;
  const daysLeft = info.days - today;
  const elapsed = today / info.days;
  const used = summary.spendBudget > 0 ? summary.spent / summary.spendBudget : 0;
  const daily = daysLeft > 0 ? Math.max(0, summary.remaining) / daysLeft : 0;
  const paceDelta = (used - elapsed) * 100;
  const projected = today > 0 ? summary.spent + (summary.spent / today) * daysLeft : summary.spendBudget;
  const gap = summary.spendBudget - projected;
  const overCaps = rollup.filter((entry) => entry.group !== 'savings' && entry.status === 'over').sort((left, right) => left.remaining - right.remaining);
  const worst = overCaps[0];
  const insight = `Projected month-end: ${cur(projected)} \u2014 ${cur(Math.abs(gap))} ${gap >= 0 ? 'under' : 'over'} spending plan${worst ? `; ${esc(worst.name.split(' ')[0])} is ${cur(-worst.remaining)} over cap` : '; every envelope is within its cap'}.`;
  const emergency = state.goals.find((goal) => goal.id === 'goal-emergency') ?? { current: runway.liquidSavings, target: runway.targetMonths * state.settings.essentialsMonthly };
  const emergencyRatio = Math.min(1, emergency.current / emergency.target);
  const bills = upcomingBills(state, month, info, today);
  const monthName = MON[Number(month.slice(5)) - 1];
  const nextName = MON[Number(month.slice(5)) % 12];

  const billRows = bills
    .map(({ bill, paid, current, urgent }) => {
      const left = bill.dueDay - today;
      const dueLabel = urgent ? `<span class="chip ${left <= 3 ? 'bad' : 'warn'}">${left <= 0 ? 'Due today' : `Due in ${left}d`}</span>` : current ? `${monthName} ${bill.dueDay}` : `${nextName} ${bill.dueDay}`;
      const note = current ? `${urgent ? `Due ${monthName} ${bill.dueDay} \u00B7 ` : ''}${bill.autopay ? 'Autopay' : 'Manual'}` : 'Paid this month \u00B7 next cycle';
      return `<li><span class="when">${dueLabel}</span><span style="flex:1;min-width:0"><strong>${esc(bill.name)}</strong><br><span class="env-meta">${note}</span></span><span class="amt">${cur(bill.amount, { cents: true })}</span><button type="button" class="btn btn-sm ${paid ? '' : 'btn-danger'}" data-bill="${bill.id}" aria-pressed="${paid}">${paid ? 'Paid \u2713' : 'Mark Paid'}</button></li>`;
    })
    .join('');

  const envRows = KEY_ENVELOPES.map((id) => rollup.find((entry) => entry.id === id))
    .filter(Boolean)
    .map((env) => {
      const width = Math.min(100, env.ratio * 100).toFixed(1);
      return `<tr><td><strong>${esc(env.name)}</strong></td><td><span class="badge ${env.group}">${env.group}</span></td><td class="n">${cur(env.limit)}</td><td class="n">${cur(env.spent)}</td><td style="min-width:120px"><div class="meter" role="img" aria-label="${pct(env.ratio)} used"><span class="${meterClass(env.ratio)}" style="width:${width}%"></span></div></td><td class="n ${env.remaining < 0 ? 'neg' : ''}">${cur(env.remaining)}</td><td><a href="#/ledger?cat=${env.id}">View</a></td></tr>`;
    })
    .join('');

  const chart =
    paceMode === 'cumulative'
      ? renderBurnPaceChartSvg(series, summary.spendBudget, today)
      : renderCategoryComparisonSvg(rollup.filter((entry) => entry.group !== 'savings'));

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">${esc(state.profile.name)} \u00B7 ${esc(info.label)}</div><h1>Command Desk</h1></div><p>${daysLeft > 0 ? `${daysLeft} days left this month` : info.status === 'history' ? 'Month closed' : 'Forecast month'}</p></div>
<section class="kpi-strip" aria-label="Cashflow summary">
  <div class="kpi k-left"><div class="kpi-label">Safe-to-Spend Left</div><div class="kpi-value ${summary.remaining < 0 ? 'neg' : ''}">${cur(summary.remaining)}</div><div class="kpi-note">${daysLeft > 0 ? `${cur(daily)}/day for ${daysLeft} days` : 'No days remaining'}</div></div>
  <div class="kpi"><div class="kpi-label">Take-Home Income</div><div class="kpi-value">${cur(summary.receivedIncome)}</div><div class="kpi-note">of ${cur(summary.plannedIncome)} planned</div></div>
  <div class="kpi k-spent"><div class="kpi-label">Spent vs Budget</div><div class="kpi-value">${cur(summary.spent)}</div><div class="kpi-note">of ${cur(summary.spendBudget)} \u00B7 ${pct(elapsed)} of month vs ${pct(used)} used (${paceDelta >= 0 ? '+' : '\u2212'}${Math.abs(paceDelta).toFixed(1)} pts)</div></div>
  <div class="kpi k-save"><div class="kpi-label">Net Savings &amp; Debt Paydown</div><div class="kpi-value pos">${cur(summary.saved)}</div><div class="kpi-note">${pct(summary.savingsRate, 1)} savings rate \u00B7 Runway ${floor1(runway.currentMonths)} mo</div></div>
</section>
<section class="grid g-flagship" aria-label="Pace and bills">
  <article class="card">
    <div class="view-head" style="margin-bottom:6px"><div><h2>Monthly Spending Pace</h2><p class="sub">${paceMode === 'cumulative' ? 'Cumulative spend against the straight-line plan' : 'Spent vs cap by category'}</p></div>
      <div class="toolbar" style="margin:0" role="group" aria-label="Chart view"><button type="button" class="btn btn-sm ${paceMode === 'cumulative' ? 'btn-primary' : ''}" data-pace="cumulative" aria-pressed="${paceMode === 'cumulative'}">Cumulative Spend</button><button type="button" class="btn btn-sm ${paceMode === 'variance' ? 'btn-primary' : ''}" data-pace="variance" aria-pressed="${paceMode === 'variance'}">Category Variance</button></div></div>
    <div class="chart-wrap">${chart}</div>
    <p class="${gap >= 0 ? 'pos' : 'neg'}" style="font-weight:600;margin-top:6px">${insight}</p>
  </article>
  <article class="card">
    <h2>Upcoming Bills &amp; Runway</h2><p class="sub">Next 4 bills \u00B7 <a href="#/bills">full calendar</a></p>
    <ul class="list">${billRows || '<li class="empty">No active bills.</li>'}</ul>
    <div style="margin-top:14px"><div class="env-meta" style="display:flex;justify-content:space-between"><strong>Emergency Runway</strong><a href="#/goals">Goals</a></div>
      <div class="meter" style="margin:6px 0" role="img" aria-label="${pct(emergencyRatio)} funded"><span style="width:${(emergencyRatio * 100).toFixed(1)}%"></span></div>
      <div class="env-meta">${cur(emergency.current)} / ${cur(emergency.target)} \u00B7 ${floor1(runway.currentMonths)} mo normal / ${floor1(runway.bareBonesMonths)} mo bare-bones</div></div>
  </article>
</section>
<section class="card" style="margin-top:16px" aria-label="Envelope health">
  <div class="view-head" style="margin-bottom:8px"><div><h2>Envelope Health Snapshot</h2><p class="sub">${summary.overCount ? `${summary.overCount} envelope${summary.overCount > 1 ? 's' : ''} over cap` : 'All envelopes within cap'}</p></div><a class="btn btn-sm" href="#/envelopes">Open full planner</a></div>
  <div class="table-wrap"><table><thead><tr><th>Category</th><th>Group</th><th class="n">Budgeted</th><th class="n">Spent</th><th>Progress</th><th class="n">Remaining</th><th></th></tr></thead><tbody>${envRows}</tbody></table></div>
</section>`;

  container.onclick = (event) => {
    const paceBtn = event.target.closest('[data-pace]');
    if (paceBtn) {
      paceMode = paceBtn.dataset.pace;
      renderOverviewView(container, store.getState(), helpers);
      return;
    }
    const billBtn = event.target.closest('[data-bill]');
    if (billBtn) store.toggleBillPaid(billBtn.dataset.bill);
  };
}