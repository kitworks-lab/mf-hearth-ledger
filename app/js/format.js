const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatCurrency(amount, opts = {}) {
  const { cents = false, currency = 'USD' } = opts;
  const value = Number.isFinite(amount) ? amount : 0;
  const digits = cents ? 2 : 0;
  const text = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.abs(value));
  return value < 0 && Math.round(Math.abs(value) * 10 ** digits) > 0 ? `-${text}` : text;
}

export function formatSignedCurrency(amount) {
  const value = Number.isFinite(amount) ? amount : 0;
  const text = formatCurrency(Math.abs(value), { cents: true });
  if (Math.round(Math.abs(value) * 100) === 0) return text;
  return value < 0 ? `\u2212${text}` : `+${text}`;
}

export function formatPercent(ratio, digits = 0) {
  const value = Number.isFinite(ratio) ? ratio : 0;
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatShortDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  if (!match) return String(iso);
  return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function downloadTextFile(filename, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}