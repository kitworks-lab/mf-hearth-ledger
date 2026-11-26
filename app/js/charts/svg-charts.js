import { escapeHtml, formatCurrency, formatPercent } from '../format.js';

const C = { spruce: '#1B5E4B', terra: '#B94A2C', ochre: '#B4781E', slate: '#2E5A78', ink: '#1B2421', muted: '#55625E', grid: '#E6E0D3', ideal: '#8A8478', card: '#FFFDF9' };

const svg = (width, height, label, body) =>
  `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}">${body}</svg>`;
const f1 = (value) => Math.round(value * 10) / 10;
const compact = (value) => (value >= 1000 ? `$${f1(value / 1000)}k`.replace('.0k', 'k') : `$${Math.round(value)}`);

function niceMax(value) {
  const step = value > 4000 ? 1000 : value > 1500 ? 500 : 250;
  return Math.max(step, Math.ceil(value / step) * step);
}

export function renderBurnPaceChartSvg(burnSeries, budgetTotal, todayDay) {
  const width = 600;
  const height = 215;
  const pad = { left: 46, right: 64, top: 34, bottom: 26 };
  const days = burnSeries.length || 30;
  const actual = burnSeries.filter((point) => point.cumulative !== null);
  const last = actual.at(-1);
  const pace = last && todayDay > 0 ? last.cumulative / Math.min(todayDay, days) : 0;
  const projected = pace * days;
  const maxY = niceMax(Math.max(budgetTotal, projected, last?.cumulative ?? 0) * 1.05);
  const x = (day) => pad.left + ((day - 1) / Math.max(1, days - 1)) * (width - pad.left - pad.right);
  const y = (value) => pad.top + (1 - value / maxY) * (height - pad.top - pad.bottom);
  const ticks = 4;
  const over = projected > budgetTotal;
  const projColor = over ? C.terra : C.spruce;
  let body = '';
  const legend = [
    ['Actual Spend', C.spruce, ''],
    ['Ideal Plan', C.ideal, '5 4'],
    ['Projected', projColor, '2 3'],
  ];
  let legendX = pad.left;
  legend.forEach(([label, color, dash]) => {
    body += `<line x1="${legendX}" x2="${legendX + 22}" y1="12" y2="12" stroke="${color}" stroke-width="2.5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
    body += `<text x="${legendX + 28}" y="16" font-size="12" fill="${C.muted}">${label}</text>`;
    legendX += 28 + label.length * 6.6 + 18;
  });
  for (let index = 0; index <= ticks; index += 1) {
    const value = (maxY / ticks) * index;
    body += `<line x1="${pad.left}" x2="${width - pad.right}" y1="${f1(y(value))}" y2="${f1(y(value))}" stroke="${C.grid}"/>`;
    body += `<text x="${pad.left - 8}" y="${f1(y(value) + 4)}" text-anchor="end" font-size="12" fill="${C.muted}">${compact(value)}</text>`;
  }
  [1, 5, 10, 15, 20, 25, days].forEach((day) => {
    body += `<text x="${f1(x(day))}" y="${height - 8}" text-anchor="middle" font-size="12" fill="${C.muted}">${day}</text>`;
  });
  body += `<line x1="${f1(x(1))}" y1="${f1(y(0))}" x2="${f1(x(days))}" y2="${f1(y(budgetTotal))}" stroke="${C.ideal}" stroke-width="2" stroke-dasharray="6 5"/>`;
  let idealLabelY = y(budgetTotal) + 4;
  if (actual.length) {
    const line = actual.map((point) => `${f1(x(point.day))},${f1(y(point.cumulative))}`).join(' ');
    body += `<polygon points="${f1(x(actual[0].day))},${f1(y(0))} ${line} ${f1(x(last.day))},${f1(y(0))}" fill="${C.spruce}" fill-opacity="0.14"/>`;
    body += `<polyline points="${line}" fill="none" stroke="${C.spruce}" stroke-width="3" stroke-linejoin="round"/>`;
    if (last.day < days) {
      let projLabelY = y(projected) + 4;
      if (Math.abs(projLabelY - idealLabelY) < 18) {
        if (projLabelY <= idealLabelY) projLabelY = idealLabelY - 18;
        else idealLabelY = projLabelY - 18;
      }
      body += `<line x1="${f1(x(last.day))}" y1="${f1(y(last.cumulative))}" x2="${f1(x(days))}" y2="${f1(y(projected))}" stroke="${projColor}" stroke-width="2" stroke-dasharray="2 4"/>`;
      body += `<circle cx="${f1(x(days))}" cy="${f1(y(projected))}" r="5" fill="${C.card}" stroke="${projColor}" stroke-width="2.5"/>`;
      body += `<text x="${f1(x(days)) + 10}" y="${f1(projLabelY)}" font-size="12" font-weight="700" fill="${projColor}">${formatCurrency(projected)}</text>`;
    }
    const tx = x(last.day);
    const ty = y(last.cumulative);
    body += `<circle cx="${f1(tx)}" cy="${f1(ty)}" r="6" fill="${C.spruce}" stroke="${C.card}" stroke-width="2"/>`;
    const badgeX = Math.max(pad.left, tx - 44 - 30);
    const badgeY = Math.max(pad.top - 6, ty - 26 - 11);
    body += `<rect x="${f1(badgeX)}" y="${f1(badgeY)}" width="60" height="22" rx="11" fill="${C.ink}"/>`;
    body += `<text x="${f1(badgeX + 30)}" y="${f1(badgeY + 15)}" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFDF9">Day ${todayDay}</text>`;
  }
  body += `<text x="${f1(x(days)) + 10}" y="${f1(idealLabelY)}" font-size="12" fill="${C.muted}">${formatCurrency(budgetTotal)}</text>`;
  return svg(width, height, `Cumulative daily spending versus ideal pace of ${formatCurrency(budgetTotal)}`, body);
}

export function renderGroupSplitBarSvg(needs, wants, savings) {
  const width = 860;
  const height = 88;
  const barX = 4;
  const barW = width - 8;
  const total = needs + wants + savings || 1;
  const parts = [
    ['Needs', needs, C.slate],
    ['Wants', wants, C.ochre],
    ['Savings', savings, C.spruce],
  ];
  let body = '';
  [[0.5, '50% target'], [0.8, '80% target']].forEach(([mark, text]) => {
    const tx = f1(barX + mark * barW);
    body += `<text x="${tx}" y="14" text-anchor="middle" font-size="11" fill="${C.muted}">${text}</text>`;
    body += `<line x1="${tx}" x2="${tx}" y1="17" y2="25" stroke="${C.muted}" stroke-width="1.5"/>`;
  });
  body += `<clipPath id="split-clip"><rect x="${barX}" y="26" width="${barW}" height="30" rx="8"/></clipPath><g clip-path="url(#split-clip)">`;
  let offset = barX;
  parts.forEach(([label, value, color]) => {
    const w = (value / total) * barW;
    body += `<rect x="${f1(offset)}" y="26" width="${f1(w)}" height="30" fill="${color}"/>`;
    body += `<text x="${f1(offset + w / 2)}" y="46" text-anchor="middle" font-size="13" font-weight="700" fill="#FFFDF9">${label} ${formatPercent(value / total, 1)}</text>`;
    offset += w;
  });
  body += '</g>';
  body += `<text x="${barX}" y="78" text-anchor="start" font-size="12" fill="${C.ink}">Needs: ${formatCurrency(needs)}</text>`;
  body += `<text x="${width / 2}" y="78" text-anchor="middle" font-size="12" fill="${C.ink}">Wants: ${formatCurrency(wants)}</text>`;
  body += `<text x="${width - barX}" y="78" text-anchor="end" font-size="12" fill="${C.ink}">Savings &amp; Debt: ${formatCurrency(savings)}</text>`;
  return svg(width, height, 'Needs, wants and savings split of the household budget', body);
}
export function renderCategoryComparisonSvg(envelopes) {
  const rows = [...envelopes].filter((entry) => entry.limit > 0 || entry.spent > 0).sort((left, right) => right.spent - left.spent).slice(0, 7);
  const width = 480;
  const rowH = 34;
  const labelW = 132;
  const barX = labelW + 8;
  const barW = width - barX - 78;
  const height = Math.max(60, rows.length * rowH + 14);
  const maxRatio = Math.max(1.2, ...rows.map((entry) => entry.ratio));
  let body = '';
  rows.forEach((entry, index) => {
    const top = 8 + index * rowH;
    const color = entry.ratio > 1 ? C.terra : entry.ratio >= 0.85 ? C.ochre : C.spruce;
    const capX = barX + (1 / maxRatio) * barW;
    const fill = Math.min(entry.ratio, maxRatio) / maxRatio * barW;
    body += `<text x="0" y="${top + 16}" font-size="13" fill="${C.ink}">${escapeHtml(entry.name.length > 18 ? `${entry.name.slice(0, 17)}…` : entry.name)}</text>`;
    body += `<rect x="${barX}" y="${top + 4}" width="${f1(barW)}" height="16" rx="3" fill="#EFECE3"/>`;
    body += `<rect x="${barX}" y="${top + 4}" width="${f1(fill)}" height="16" rx="3" fill="${color}"/>`;
    body += `<line x1="${f1(capX)}" x2="${f1(capX)}" y1="${top}" y2="${top + 24}" stroke="${C.ink}" stroke-width="2"/>`;
    body += `<text x="${width}" y="${top + 12}" text-anchor="end" font-size="12" font-weight="700" fill="${color}">${formatCurrency(entry.spent)}</text>`;
    body += `<text x="${width}" y="${top + 26}" text-anchor="end" font-size="11" fill="${C.muted}">of ${formatCurrency(entry.limit)}</text>`;
  });
  return svg(width, height, 'Actual spending versus budget cap by envelope', body);
}

export function renderDebtPayoffChartSvg(avalancheCurve, snowballCurve) {
  const width = 640;
  const height = 215;
  const pad = { left: 52, right: 20, top: 34, bottom: 26 };
  const maxMonth = Math.max(avalancheCurve.at(-1)?.month ?? 1, snowballCurve.at(-1)?.month ?? 1);
  const maxBalance = niceMax(Math.max(avalancheCurve[0]?.balance ?? 0, snowballCurve[0]?.balance ?? 0));
  const x = (month) => pad.left + (month / maxMonth) * (width - pad.left - pad.right);
  const y = (value) => pad.top + (1 - value / maxBalance) * (height - pad.top - pad.bottom);
  const path = (curve) => curve.map((point) => `${f1(x(point.month))},${f1(y(point.balance))}`).join(' ');
  let body = '';
  for (let index = 0; index <= 4; index += 1) {
    const value = (maxBalance / 4) * index;
    body += `<line x1="${pad.left}" x2="${width - pad.right}" y1="${f1(y(value))}" y2="${f1(y(value))}" stroke="${C.grid}"/>`;
    body += `<text x="${pad.left - 8}" y="${f1(y(value) + 4)}" text-anchor="end" font-size="12" fill="${C.muted}">${compact(value)}</text>`;
  }
  for (let month = 0; month <= maxMonth; month += Math.max(6, Math.ceil(maxMonth / 6 / 6) * 6)) {
    body += `<text x="${f1(x(month))}" y="${height - 10}" text-anchor="middle" font-size="12" fill="${C.muted}">${month}m</text>`;
  }
  body += `<polyline points="${path(snowballCurve)}" fill="none" stroke="${C.terra}" stroke-width="2.5" stroke-dasharray="7 5"/>`;
  body += `<polyline points="${path(avalancheCurve)}" fill="none" stroke="${C.spruce}" stroke-width="3"/>`;
  const endA = avalancheCurve.at(-1);
  const endS = snowballCurve.at(-1);
  body += `<line x1="${pad.left}" x2="${pad.left + 26}" y1="12" y2="12" stroke="${C.spruce}" stroke-width="3"/><text x="${pad.left + 34}" y="16" font-size="12" font-weight="700" fill="${C.spruce}">Avalanche (${endA?.month ?? 0} mo)</text>`;
  body += `<line x1="${pad.left + 190}" x2="${pad.left + 216}" y1="12" y2="12" stroke="${C.terra}" stroke-width="2.5" stroke-dasharray="7 5"/><text x="${pad.left + 224}" y="16" font-size="12" font-weight="700" fill="${C.terra}">Snowball (${endS?.month ?? 0} mo)</text>`;
  if (endA) body += `<circle cx="${f1(x(endA.month))}" cy="${f1(y(0))}" r="5" fill="${C.spruce}"/>`;
  if (endS) body += `<circle cx="${f1(x(endS.month))}" cy="${f1(y(0))}" r="5" fill="${C.terra}"/>`;
  return svg(width, height, 'Remaining debt balance by month, avalanche versus snowball', body);
}

export function renderRunwayGaugeSvg(currentMonths, targetMonths, bareBonesMonths) {
  const width = 480;
  const height = 120;
  const barX = 8;
  const barW = width - 16;
  const scale = Math.max(targetMonths, currentMonths, bareBonesMonths) * 1.05 || 1;
  const x = (months) => barX + (months / scale) * barW;
  const status = currentMonths >= targetMonths ? C.spruce : currentMonths >= targetMonths / 2 ? C.ochre : C.terra;
  let body = `<rect x="${barX}" y="24" width="${barW}" height="18" rx="4" fill="#EFECE3"/>`;
  body += `<rect x="${barX}" y="24" width="${f1(x(currentMonths) - barX)}" height="18" rx="4" fill="${status}"/>`;
  body += `<rect x="${barX}" y="54" width="${f1(x(bareBonesMonths) - barX)}" height="18" rx="4" fill="${C.slate}"/>`;
  body += `<line x1="${f1(x(targetMonths))}" x2="${f1(x(targetMonths))}" y1="16" y2="80" stroke="${C.ink}" stroke-width="2" stroke-dasharray="4 3"/>`;
  body += `<text x="${f1(x(targetMonths))}" y="12" text-anchor="middle" font-size="12" fill="${C.ink}">Target ${f1(targetMonths)} mo</text>`;
  body += `<text x="${barX + 6}" y="38" font-size="12" font-weight="700" fill="#FFFDF9">Normal ${f1(currentMonths)} mo</text>`;
  body += `<text x="${barX + 6}" y="68" font-size="12" font-weight="700" fill="#FFFDF9">Bare-bones ${f1(bareBonesMonths)} mo</text>`;
  body += `<text x="${width / 2}" y="104" text-anchor="middle" font-size="11" fill="${C.muted}">Months of expenses covered by liquid savings</text>`;
  return svg(width, height, `Emergency runway ${f1(currentMonths)} months normal, ${f1(bareBonesMonths)} months bare-bones`, body);
}