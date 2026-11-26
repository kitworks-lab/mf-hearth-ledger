import { createInitialHouseholdState } from '../data/household-seed.js';

const STORAGE_KEY = 'hearth_ledger_v1';
const listeners = new Set();
let state = load();

function load() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 1 && Array.isArray(parsed.envelopes) && Array.isArray(parsed.transactions)) return parsed;
    }
  } catch {
    /* storage blocked or corrupt: fall back to seed */
  }
  return createInitialHouseholdState();
}

function persist() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage blocked: stay in memory */
  }
}

function commit(mutator) {
  const next = structuredClone(state);
  mutator(next);
  state = next;
  persist();
  listeners.forEach((fn) => fn(state));
}

const round2 = (value) => Math.round(value * 100) / 100;
const monthOf = (date) => String(date).slice(0, 7);

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setActiveMonth(month) {
  if (!state.months.some((entry) => entry.id === month)) return;
  commit((draft) => {
    draft.activeMonth = month;
  });
}

export function addTransaction(tx) {
  const amount = round2(Math.abs(Number(tx.amount)));
  if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(tx.date))) return null;
  const id = `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const kind = tx.kind === 'income' ? 'income' : 'expense';
  commit((draft) => {
    draft.transactions.push({
      id,
      date: tx.date,
      payee: String(tx.payee ?? '').slice(0, 60) || 'Untitled',
      amount,
      categoryId: kind === 'income' ? 'income' : tx.categoryId,
      kind,
      cleared: false,
    });
  });
  return id;
}

export function deleteTransaction(id) {
  commit((draft) => {
    draft.transactions = draft.transactions.filter((entry) => entry.id !== id);
  });
}

export function toggleTransactionCleared(id) {
  commit((draft) => {
    const found = draft.transactions.find((entry) => entry.id === id);
    if (found) found.cleared = !found.cleared;
  });
}

export function updateEnvelopeLimit(categoryId, amount) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  commit((draft) => {
    const found = draft.envelopes.find((entry) => entry.id === categoryId);
    if (found) found.limits[draft.activeMonth] = value;
  });
}

export function addEnvelope(env) {
  const name = String(env.name ?? '').trim();
  if (!name) return;
  commit((draft) => {
    const id = `env-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${draft.envelopes.length}`;
    const limits = {};
    draft.months.forEach((entry) => {
      limits[entry.id] = 0;
    });
    limits[draft.activeMonth] = Math.max(0, Math.round(Number(env.amount) || 0));
    draft.envelopes.push({ id, name, group: env.group ?? 'wants', limits });
  });
}

export function apply503020Preset() {
  commit((draft) => {
    const month = draft.activeMonth;
    const income = draft.income[month] ?? draft.profile.monthlyTakeHome;
    draft.groups.forEach((group) => {
      const members = draft.envelopes.filter((entry) => entry.group === group.id);
      const current = members.reduce((sum, entry) => sum + (entry.limits[month] ?? 0), 0);
      const pot = Math.round(income * group.target);
      let assigned = 0;
      members.forEach((entry, index) => {
        const share = index === members.length - 1 ? pot - assigned : Math.round(current > 0 ? ((entry.limits[month] ?? 0) / current) * pot : pot / members.length);
        entry.limits[month] = share;
        assigned += share;
      });
    });
    const total = draft.envelopes.reduce((sum, entry) => sum + (entry.limits[month] ?? 0), 0);
    const last = draft.envelopes.filter((entry) => entry.group === 'savings').at(-1);
    if (last) last.limits[month] += income - total;
  });
}

export function toggleBillPaid(billId) {
  commit((draft) => {
    const bill = draft.bills.find((entry) => entry.id === billId);
    if (bill) bill.paid[draft.activeMonth] = !bill.paid[draft.activeMonth];
  });
}

export function toggleSubscriptionPaused(billId) {
  commit((draft) => {
    const bill = draft.bills.find((entry) => entry.id === billId && entry.cancelable);
    if (bill) bill.paused = !bill.paused;
  });
}

export function updateGoalContribution(goalId, monthly) {
  commit((draft) => {
    const goal = draft.goals.find((entry) => entry.id === goalId);
    if (goal) goal.monthly = Math.max(0, Math.round(Number(monthly) || 0));
  });
}

export function addGoalDeposit(goalId, amount) {
  const value = round2(Number(amount));
  if (!(value > 0)) return;
  commit((draft) => {
    const goal = draft.goals.find((entry) => entry.id === goalId);
    if (goal) goal.current = round2(Math.min(goal.target, goal.current + value));
  });
}

export function resetDemoData() {
  state = createInitialHouseholdState();
  persist();
  listeners.forEach((fn) => fn(state));
}

function daysIn(state, month) {
  return state.months.find((entry) => entry.id === month)?.days ?? 30;
}

function groupOf(state, categoryId) {
  return state.envelopes.find((entry) => entry.id === categoryId)?.group ?? null;
}

export function getEnvelopeRollup(state, month) {
  return state.envelopes.map((env) => {
    const limit = env.limits[month] ?? 0;
    const spent = round2(
      state.transactions
        .filter((entry) => entry.kind === 'expense' && entry.categoryId === env.id && monthOf(entry.date) === month)
        .reduce((sum, entry) => sum + entry.amount, 0),
    );
    const ratio = limit > 0 ? spent / limit : spent > 0 ? 2 : 0;
    const status = ratio > 1 ? 'over' : ratio >= 0.85 ? 'near' : 'ok';
    return { id: env.id, name: env.name, group: env.group, limit, spent, remaining: round2(limit - spent), ratio, status };
  });
}

export function getMonthSummary(state, month) {
  const rollup = getEnvelopeRollup(state, month);
  const plannedIncome = state.income[month] ?? 0;
  const monthTx = state.transactions.filter((entry) => monthOf(entry.date) === month);
  const receivedIncome = round2(monthTx.filter((entry) => entry.kind === 'income').reduce((sum, entry) => sum + entry.amount, 0));
  const sumGroup = (key, field) => rollup.filter((entry) => entry.group === key).reduce((sum, entry) => sum + entry[field], 0);
  const assigned = rollup.reduce((sum, entry) => sum + entry.limit, 0);
  const spendBudget = sumGroup('needs', 'limit') + sumGroup('wants', 'limit');
  const spent = round2(sumGroup('needs', 'spent') + sumGroup('wants', 'spent'));
  const saved = round2(sumGroup('savings', 'spent'));
  return {
    month,
    plannedIncome,
    receivedIncome,
    assigned,
    unassigned: round2(plannedIncome - assigned),
    groups: {
      needs: sumGroup('needs', 'limit'),
      wants: sumGroup('wants', 'limit'),
      savings: sumGroup('savings', 'limit'),
    },
    groupSpent: { needs: round2(sumGroup('needs', 'spent')), wants: round2(sumGroup('wants', 'spent')), savings: saved },
    spendBudget,
    spent,
    saved,
    remaining: round2(spendBudget - spent),
    net: round2(receivedIncome - spent - saved),
    overCount: rollup.filter((entry) => entry.status === 'over').length,
    savingsRate: receivedIncome > 0 ? saved / receivedIncome : 0,
  };
}

export function getDailyBurnSeries(state, month) {
  const days = daysIn(state, month);
  const status = state.months.find((entry) => entry.id === month)?.status;
  const lastDay = status === 'forecast' ? 0 : status === 'active' ? state.todayDay : days;
  const perDay = new Array(days + 1).fill(0);
  state.transactions.forEach((entry) => {
    if (entry.kind !== 'expense' || monthOf(entry.date) !== month) return;
    const group = groupOf(state, entry.categoryId);
    if (group === 'savings') return;
    perDay[Number(entry.date.slice(8, 10))] += entry.amount;
  });
  const series = [];
  let running = 0;
  for (let day = 1; day <= days; day += 1) {
    running += perDay[day];
    series.push({ day, daily: round2(perDay[day]), cumulative: day <= lastDay ? round2(running) : null });
  }
  return series;
}

export function getEmergencyRunway(state) {
  const { liquidSavings, essentialsMonthly, bareBonesMonthly, targetRunwayMonths } = state.settings;
  return {
    currentMonths: liquidSavings / essentialsMonthly,
    bareBonesMonths: liquidSavings / bareBonesMonthly,
    targetMonths: targetRunwayMonths,
    liquidSavings,
  };
}

export function simulateDebtPayoff(debts, extraMonthly, strategy) {
  const pool = debts.map((debt) => ({ id: debt.id, name: debt.name, balance: debt.balance, rate: debt.apr / 12, min: debt.minPayment }));
  const budget = pool.reduce((sum, debt) => sum + debt.min, 0) + Math.max(0, extraMonthly);
  const order = (list) =>
    [...list].sort((left, right) => (strategy === 'snowball' ? left.balance - right.balance : right.rate - left.rate));
  const curve = [{ month: 0, balance: round2(pool.reduce((sum, debt) => sum + debt.balance, 0)) }];
  const payoffOrder = [];
  let totalInterest = 0;
  let month = 0;
  while (pool.some((debt) => debt.balance > 0.005) && month < 600) {
    month += 1;
    let available = budget;
    pool.forEach((debt) => {
      if (debt.balance <= 0) return;
      const interest = debt.balance * debt.rate;
      debt.balance += interest;
      totalInterest += interest;
    });
    pool.forEach((debt) => {
      if (debt.balance <= 0) return;
      const pay = Math.min(debt.min, debt.balance, available);
      debt.balance -= pay;
      available -= pay;
    });
    for (const debt of order(pool.filter((entry) => entry.balance > 0))) {
      if (available <= 0) break;
      const pay = Math.min(debt.balance, available);
      debt.balance -= pay;
      available -= pay;
    }
    pool.forEach((debt) => {
      if (debt.balance <= 0.005 && !payoffOrder.some((entry) => entry.id === debt.id)) {
        debt.balance = 0;
        payoffOrder.push({ id: debt.id, name: debt.name, month });
      }
    });
    curve.push({ month, balance: round2(pool.reduce((sum, debt) => sum + debt.balance, 0)) });
  }
  return { strategy, months: month, totalInterest: round2(totalInterest), totalPaid: round2(debts.reduce((sum, debt) => sum + debt.balance, 0) + totalInterest), curve, payoffOrder };
}