/**
 * Standard formatters according to enterprise and Indian business conventions
 */

export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function resolveValidTimeZone(timeZone?: string | null): string {
  const candidate = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : DEFAULT_BUSINESS_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatDate(
  dateString: string | Date,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE
): string {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return String(dateString);

  const tz = resolveValidTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(d);

  const day = parts.find(p => p.type === 'day')?.value ?? '';
  const month = parts.find(p => p.type === 'month')?.value ?? '';
  const year = parts.find(p => p.type === 'year')?.value ?? '';
  return `${day} ${month} ${year}`.trim();
}

export function formatDateTime(
  dateString: string | Date,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE
): string {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return String(dateString);

  const tz = resolveValidTimeZone(timeZone);
  const datePart = formatDate(d, tz);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);

  return `${datePart}, ${timePart}`;
}

export function generateInvoiceNumber(
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
  now: Date = new Date()
): string {
  const tz = resolveValidTimeZone(timeZone);
  const year = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
  }).format(now);
  const randomSuffix = Math.floor(100000 + Math.random() * 900000);
  return `INV-${year}-${randomSuffix}`;
}

export function exportToCSV(data: Record<string, any>[], filename: string) {
  if (!data || !data.length) return;
  const headers = Object.keys(data[0]);
  const rows = data.map(obj =>
    headers
      .map(header => {
        const val =
          obj[header] === null || obj[header] === undefined
            ? ''
            : String(obj[header]);
        return `"${val.replace(/"/g, '""')}"`;
      })
      .join(',')
  );
  const csvContent =
    'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
