import { formatCurrency as cur, escapeHtml as esc } from '../format.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function renderBillsView(container, state, helpers) {
  const { store } = helpers;
  const month = state.activeMonth;
  const info = state.months.find((entry) => entry.id === month);
  const today = info.status === 'active' ? state.todayDay : info.status === 'history' ? info.days + 1 : 0;
  const [year, mon] = month.split('-').map(Number);
  const offset = new Date(Date.UTC(year, mon - 1, 1)).getUTCDay();
  const active = state.bills.filter((bill) => !bill.paused);
  const paydays = state.paydays[month] ?? [];
  const names = Object.fromEntries(state.envelopes.map((env) => [env.id, env.name]));
  const dueSoon = (bill) => !bill.paid[month] && bill.dueDay >= today && bill.dueDay <= today + 7;
  const late = (bill) => !bill.paid[month] && bill.dueDay < today;

  const cells = [];
  for (let blank = 0; blank < offset; blank += 1) cells.push('<div class="cal-cell blank"></div>');
  for (let day = 1; day <= info.days; day += 1) {
    const chips = paydays
      .filter((entry) => entry.day === day)
      .map((entry) => `<span class="cal-chip payday" title="${esc(entry.label)}">+${cur(entry.amount)} ${esc(entry.label)}</span>`)
      .concat(
        active
          .filter((bill) => bill.dueDay === day)
          .map((bill) => {
            const cls = bill.paid[month] ? 'paid' : late(bill) || dueSoon(bill) ? 'late' : '';
            return `<span class="cal-chip ${cls}" title="${esc(bill.name)}">${esc(bill.name)} ${cur(bill.amount)}</span>`;
          }),
      );
    cells.push(`<div class="cal-cell ${day === today ? 'today' : ''}"><span class="cal-day">${day}</span>${chips.join('')}</div>`);
  }

  const dueTotal = active.reduce((sum, bill) => sum + bill.amount, 0);
  const paidTotal = active.filter((bill) => bill.paid[month]).reduce((sum, bill) => sum + bill.amount, 0);
  const checklist = [...state.bills]
    .sort((left, right) => left.dueDay - right.dueDay)
    .map((bill) => {
      const paid = Boolean(bill.paid[month]);
      const chip = bill.paused ? '<span class="chip">Paused</span>' : paid ? '<span class="chip ok">Paid</span>' : late(bill) ? '<span class="chip bad">Late</span>' : dueSoon(bill) ? '<span class="chip warn">Due soon</span>' : '<span class="chip">Upcoming</span>';
      return `<tr><td class="date">Day ${bill.dueDay}</td><td><strong>${esc(bill.name)}</strong></td><td>${esc(names[bill.categoryId] ?? bill.categoryId)}</td><td class="n">${cur(bill.amount, { cents: true })}</td><td>${bill.autopay ? '<span class="chip fixed">Autopay</span>' : '<span class="chip">Manual</span>'} ${chip}</td><td><button type="button" class="btn btn-sm ${paid ? '' : 'btn-primary'}" data-bill="${bill.id}" ${bill.paused ? 'disabled' : ''}>${paid ? 'Mark Unpaid' : 'Mark Paid'}</button></td></tr>`;
    })
    .join('');

  const subs = state.bills.filter((bill) => bill.cancelable);
  const savings = subs.filter((bill) => bill.paused).reduce((sum, bill) => sum + bill.amount * 12, 0);
  const subMonthly = subs.filter((bill) => !bill.paused).reduce((sum, bill) => sum + bill.amount, 0);
  const subRows = subs
    .map(
      (bill) => `<li><span style="flex:1;min-width:0"><strong>${esc(bill.name)}</strong><br><span class="env-meta">${cur(bill.amount, { cents: true })}/mo \u00B7 ${cur(bill.amount * 12, { cents: true })}/yr</span></span><span class="chip ${bill.paused ? 'warn' : 'ok'}">${bill.paused ? 'Paused' : 'Active'}</span><button type="button" class="btn btn-sm ${bill.paused ? '' : 'btn-danger'}" data-sub="${bill.id}">${bill.paused ? 'Keep' : 'Pause'}</button></li>`,
    )
    .join('');

  container.innerHTML = `
<div class="view-head"><div><div class="eyebrow">${esc(info.label)}</div><h1>Bills &amp; Cashflow Calendar</h1></div><p>${cur(paidTotal, { cents: true })} paid of ${cur(dueTotal, { cents: true })} in recurring bills</p></div>
<section class="card" style="margin-bottom:16px"><h2>Monthly Cashflow Calendar</h2><p class="sub">Paydays in spruce \u00B7 bills due soon or late in terracotta \u00B7 paid bills struck through</p>
<div class="calendar" role="grid" aria-label="Bills calendar">${DOW.map((name) => `<div class="cal-dow">${name}</div>`).join('')}${cells.join('')}</div></section>
<div class="grid g-flagship">
<section class="card"><h2>Recurring Bills Checklist</h2><p class="sub">Toggle as you pay them</p><div class="table-wrap"><table><thead><tr><th>Due</th><th>Bill</th><th>Envelope</th><th class="n">Amount</th><th>Status</th><th></th></tr></thead><tbody>${checklist}</tbody></table></div></section>
<section class="card"><h2>Subscription Audit &amp; Trimmer</h2><p class="sub">${cur(subMonthly, { cents: true })}/mo active \u00B7 ${cur(subMonthly * 12, { cents: true })}/yr</p>
<ul class="list">${subRows}</ul>
<div class="assign-bar ${savings > 0 ? '' : 'unbalanced'}" style="margin:12px 0 0;border-left-color:var(--${savings > 0 ? 'spruce' : 'ochre'})" aria-live="polite"><div><div class="kpi-label">Annual Savings if Trimmed</div><div class="big-total ${savings > 0 ? 'pos' : ''}">${cur(savings, { cents: true })}</div></div></div></section>
</div>`;

  container.onclick = (event) => {
    const bill = event.target.closest('[data-bill]');
    if (bill) return store.toggleBillPaid(bill.dataset.bill);
    const sub = event.target.closest('[data-sub]');
    if (sub) store.toggleSubscriptionPaused(sub.dataset.sub);
  };
}