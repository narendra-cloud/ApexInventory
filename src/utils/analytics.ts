import type {
  BusinessSettings,
  Category,
  Customer,
  Product,
  Sale,
  Supplier,
} from '../types';
import { resolveValidTimeZone } from './formatters.ts';

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export interface ZonedCalendarParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  dateKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
}

/**
 * Extracts exact YYYY-MM-DD calendar fields in the configured business timezone.
 */
export function getZonedCalendarParts(
  dateInput: string | Date,
  timeZone?: string | null
): ZonedCalendarParts | null {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return null;

  const tz = resolveValidTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);

  const yearStr = parts.find(p => p.type === 'year')?.value;
  const monthStr = parts.find(p => p.type === 'month')?.value;
  const dayStr = parts.find(p => p.type === 'day')?.value;

  if (!yearStr || !monthStr || !dayStr) return null;

  return {
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
    dateKey: `${yearStr}-${monthStr}-${dayStr}`,
    monthKey: `${yearStr}-${monthStr}`,
  };
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
): { year: number; month: number; day: number; dateKey: string } {
  const utcDate = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utcDate.getUTCFullYear();
  const m = utcDate.getUTCMonth() + 1;
  const d = utcDate.getUTCDate();
  return {
    year: y,
    month: m,
    day: d,
    dateKey: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  };
}

export function formatCalendarLabel(year: number, month: number, day: number): string {
  return `${day} ${MONTH_ABBR[month - 1] ?? ''}`;
}

export function formatMonthLabel(
  year: number,
  month: number,
  referenceYear: number
): string {
  const abbr = MONTH_ABBR[month - 1] ?? '';
  return year !== referenceYear ? `${abbr} '${String(year).slice(-2)}` : abbr;
}

export interface PeriodComparison {
  changePercent: number | null;
  formattedChange: string | null;
  comparisonLabel: string;
}

/**
 * Computes real period-over-period percentage change without inventing positive
 * percentages when prior-period baseline is zero or missing.
 */
export function calculatePeriodComparison(
  currentValue: number,
  previousValue: number,
  periodName: string
): PeriodComparison {
  if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue)) {
    return {
      changePercent: null,
      formattedChange: null,
      comparisonLabel: `No ${periodName} baseline`,
    };
  }

  if (previousValue <= 0) {
    if (currentValue <= 0) {
      return {
        changePercent: null,
        formattedChange: null,
        comparisonLabel: `No sales in ${periodName} or current period`,
      };
    }
    return {
      changePercent: null,
      formattedChange: null,
      comparisonLabel: `No sales in ${periodName} to compare`,
    };
  }

  const pct = Math.round(((currentValue - previousValue) / previousValue) * 1000) / 10;
  const sign = pct > 0 ? '+' : '';
  return {
    changePercent: pct,
    formattedChange: `${sign}${pct.toFixed(1)}%`,
    comparisonLabel: `vs ${periodName}`,
  };
}

export function buildSalesOverviewSeries(
  period: 'daily' | 'weekly' | 'monthly' | 'yearly',
  sales: Sale[],
  timeZone?: string | null,
  now: Date = new Date()
): { name: string; revenue: number; orders: number }[] {
  const tz = resolveValidTimeZone(timeZone);
  const activeSales = sales.filter(s => s.status !== 'Cancelled');
  const todayParts = getZonedCalendarParts(now, tz);
  if (!todayParts) return [];

  if (period === 'daily') {
    const days: { label: string; dateKey: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const cal = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -i);
      days.push({
        dateKey: cal.dateKey,
        label: i === 0 ? 'Today' : formatCalendarLabel(cal.year, cal.month, cal.day),
      });
    }

    return days.map(({ label, dateKey }) => {
      const daySales = activeSales.filter(s => {
        const parts = getZonedCalendarParts(s.sale_date, tz);
        return parts?.dateKey === dateKey;
      });
      const revenue =
        Math.round(daySales.reduce((acc, s) => acc + (s.total_amount || 0), 0) * 100) / 100;
      return { name: label, revenue, orders: daySales.length };
    });
  }

  if (period === 'weekly') {
    const weeks: { name: string; startKey: string; endKey: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const end = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -(i * 7));
      const start = addCalendarDays(end.year, end.month, end.day, -6);
      const label =
        i === 0
          ? 'This Wk'
          : i === 1
          ? 'Last Wk'
          : start.month === end.month
          ? `${start.day}-${end.day} ${MONTH_ABBR[end.month - 1]}`
          : `${start.day} ${MONTH_ABBR[start.month - 1]}-${end.day} ${MONTH_ABBR[end.month - 1]}`;
      weeks.push({ name: label, startKey: start.dateKey, endKey: end.dateKey });
    }

    return weeks.map(w => {
      const weekSales = activeSales.filter(s => {
        const parts = getZonedCalendarParts(s.sale_date, tz);
        return Boolean(parts && parts.dateKey >= w.startKey && parts.dateKey <= w.endKey);
      });
      const revenue =
        Math.round(weekSales.reduce((acc, s) => acc + (s.total_amount || 0), 0) * 100) / 100;
      return { name: w.name, revenue, orders: weekSales.length };
    });
  }

  if (period === 'monthly') {
    const months: { name: string; monthKey: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(todayParts.year, todayParts.month - 1 - i, 1));
      const yr = d.getUTCFullYear();
      const mo = d.getUTCMonth() + 1;
      months.push({
        name: formatMonthLabel(yr, mo, todayParts.year),
        monthKey: `${yr}-${String(mo).padStart(2, '0')}`,
      });
    }

    return months.map(m => {
      const monthSales = activeSales.filter(s => {
        const parts = getZonedCalendarParts(s.sale_date, tz);
        return parts?.monthKey === m.monthKey;
      });
      const revenue =
        Math.round(monthSales.reduce((acc, s) => acc + (s.total_amount || 0), 0) * 100) / 100;
      return { name: m.name, revenue, orders: monthSales.length };
    });
  }

  // Yearly: past 4 calendar years ending with current year in configured timezone
  const years = [
    todayParts.year - 3,
    todayParts.year - 2,
    todayParts.year - 1,
    todayParts.year,
  ];
  return years.map(yr => {
    const yearSales = activeSales.filter(s => {
      const parts = getZonedCalendarParts(s.sale_date, tz);
      return parts?.year === yr;
    });
    const revenue =
      Math.round(yearSales.reduce((acc, s) => acc + (s.total_amount || 0), 0) * 100) / 100;
    return { name: String(yr), revenue, orders: yearSales.length };
  });
}

export interface AnalyticsSummary {
  totalRevenue: number;
  totalOrders: number;
  totalUnitsSold: number;
  avgOrderValue: number;
  revenueComparison: PeriodComparison;
  aovComparison: PeriodComparison;
  monthlyRevenueData: { month: string; monthKey: string; revenue: number; orders: number }[];
  topProducts: { name: string; units: number; revenue: number }[];
  productVelocity: {
    fast: (Product & { sold: number })[];
    slow: (Product & { sold: number })[];
  };
  categoryChartData: { name: string; value: number }[];
  repeatCustomerCount: number;
}

export function computeAnalyticsSummary(
  sales: Sale[],
  products: Product[],
  categories: Category[],
  customers: Customer[],
  timeZone?: string | null,
  now: Date = new Date()
): AnalyticsSummary {
  const tz = resolveValidTimeZone(timeZone);
  const activeSales = sales.filter(s => s.status !== 'Cancelled');
  const todayParts = getZonedCalendarParts(now, tz) ?? {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
    dateKey: now.toISOString().slice(0, 10),
    monthKey: now.toISOString().slice(0, 7),
  };

  const totalRevenue =
    Math.round(activeSales.reduce((a, s) => a + (s.total_amount || 0), 0) * 100) / 100;
  const totalOrders = activeSales.length;
  const totalUnitsSold = activeSales.reduce(
    (acc, s) =>
      acc + (s.items || []).reduce((iAcc, it) => iAcc + (it.quantity || 0), 0),
    0
  );
  const avgOrderValue = totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0;

  // Real 30-day vs prior 30-day comparisons in configured business timezone
  const current30Start = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -29).dateKey;
  const prior30Start = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -59).dateKey;
  const prior30End = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -30).dateKey;

  const current30Sales = activeSales.filter(s => {
    const p = getZonedCalendarParts(s.sale_date, tz);
    return Boolean(p && p.dateKey >= current30Start && p.dateKey <= todayParts.dateKey);
  });
  const prior30Sales = activeSales.filter(s => {
    const p = getZonedCalendarParts(s.sale_date, tz);
    return Boolean(p && p.dateKey >= prior30Start && p.dateKey <= prior30End);
  });

  const current30Rev = current30Sales.reduce((sum, s) => sum + (s.total_amount || 0), 0);
  const prior30Rev = prior30Sales.reduce((sum, s) => sum + (s.total_amount || 0), 0);
  const current30Aov = current30Sales.length > 0 ? current30Rev / current30Sales.length : 0;
  const prior30Aov = prior30Sales.length > 0 ? prior30Rev / prior30Sales.length : 0;

  const revenueComparison = calculatePeriodComparison(
    current30Rev,
    prior30Rev,
    'prior 30 days'
  );
  const aovComparison = calculatePeriodComparison(
    current30Aov,
    prior30Aov,
    'prior 30 days'
  );

  // Rolling 6 calendar months ending at actual current month in configured timezone
  const monthlyRevenueData: {
    month: string;
    monthKey: string;
    revenue: number;
    orders: number;
  }[] = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(todayParts.year, todayParts.month - 1 - i, 1));
    const yr = d.getUTCFullYear();
    const mo = d.getUTCMonth() + 1;
    const monthKey = `${yr}-${String(mo).padStart(2, '0')}`;
    const baseLabel = formatMonthLabel(yr, mo, todayParts.year);
    const label = i === 0 ? `${baseLabel} (MTD)` : baseLabel;

    const matching = activeSales.filter(s => {
      const p = getZonedCalendarParts(s.sale_date, tz);
      return p?.monthKey === monthKey;
    });
    const rev =
      Math.round(matching.reduce((acc, s) => acc + (s.total_amount || 0), 0) * 100) / 100;

    monthlyRevenueData.push({
      month: label,
      monthKey,
      revenue: rev,
      orders: matching.length,
    });
  }

  // Top products & velocity
  const productMap: Record<number, { name: string; units: number; revenue: number }> = {};
  const soldCounts: Record<number, number> = {};

  activeSales.forEach(s => {
    (s.items || []).forEach(it => {
      if (!productMap[it.product_id]) {
        productMap[it.product_id] = { name: it.product_name, units: 0, revenue: 0 };
      }
      productMap[it.product_id].units += it.quantity;
      productMap[it.product_id].revenue += it.total_price;
      soldCounts[it.product_id] = (soldCounts[it.product_id] || 0) + it.quantity;
    });
  });

  const topProducts = Object.values(productMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const fast = products
    .map(p => ({ ...p, sold: soldCounts[p.id] || 0 }))
    .sort((a, b) => b.sold - a.sold)
    .slice(0, 4);

  const slow = products
    .map(p => ({ ...p, sold: soldCounts[p.id] || 0 }))
    .sort((a, b) => a.sold - b.sold)
    .slice(0, 4);

  const catMap: Record<string, number> = {};
  categories.forEach(c => {
    catMap[c.name] = 0;
  });
  activeSales.forEach(s => {
    (s.items || []).forEach(it => {
      const prod = products.find(p => p.id === it.product_id);
      const cName = prod?.category_name || 'Other';
      catMap[cName] = (catMap[cName] || 0) + it.total_price;
    });
  });

  const categoryChartData = Object.entries(catMap)
    .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
    .filter(item => item.value > 0);

  return {
    totalRevenue,
    totalOrders,
    totalUnitsSold,
    avgOrderValue,
    revenueComparison,
    aovComparison,
    monthlyRevenueData,
    topProducts,
    productVelocity: { fast, slow },
    categoryChartData,
    repeatCustomerCount: customers.filter(c => (c.total_purchases || 0) > 1).length,
  };
}

export interface SettingsReadiness {
  isBusinessConfigured: boolean;
  isTaxConfigured: boolean;
  isInvoiceReady: boolean;
  missingFields: string[];
}

export function evaluateSettingsReadiness(
  settings: Partial<BusinessSettings> | null | undefined
): SettingsReadiness {
  const missingFields: string[] = [];
  if (!settings?.business_name?.trim()) missingFields.push('Company / Store Name');
  if (!settings?.phone?.trim()) missingFields.push('Customer Support Phone');
  if (!settings?.email?.trim()) missingFields.push('Official Billing Email');
  if (!settings?.address?.trim()) missingFields.push('Registered Business Address');

  const isTaxConfigured =
    typeof settings?.tax_percentage === 'number' &&
    Number.isFinite(settings.tax_percentage) &&
    settings.tax_percentage >= 0 &&
    settings.tax_percentage <= 30;
  if (!isTaxConfigured) {
    missingFields.push('Tax / GST Rate (%)');
  }

  const isBusinessConfigured =
    Boolean(settings?.business_name?.trim()) &&
    Boolean(settings?.phone?.trim()) &&
    Boolean(settings?.email?.trim()) &&
    Boolean(settings?.address?.trim());

  return {
    isBusinessConfigured,
    isTaxConfigured,
    isInvoiceReady: isBusinessConfigured && isTaxConfigured,
    missingFields,
  };
}

export function validateProductFormInput(params: {
  name: string;
  sku: string;
  category_id: number;
  supplier_id: number;
  cost_price: number;
  selling_price: number;
  quantity: number;
  reorder_level: number;
  categories: Category[];
  suppliers: Supplier[];
  existingProducts: Product[];
  editingProductId?: number;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!params.name.trim()) errors.name = 'Product name is required';
  if (!params.sku.trim()) errors.sku = 'SKU is required';

  if (params.categories.length === 0) {
    errors.category_id = 'Create at least one category before adding a product';
  } else if (!params.categories.some(c => c.id === params.category_id)) {
    errors.category_id = 'Select a valid category';
  }

  if (params.suppliers.length === 0) {
    errors.supplier_id = 'Add at least one supplier before adding a product';
  } else if (!params.suppliers.some(s => s.id === params.supplier_id)) {
    errors.supplier_id = 'Select a valid supplier';
  }

  const normalizedSku = params.sku.trim().toLowerCase();
  if (
    normalizedSku &&
    params.existingProducts.some(
      p => p.sku.trim().toLowerCase() === normalizedSku && p.id !== params.editingProductId
    )
  ) {
    errors.sku = 'SKU is already in use by another product';
  }

  if (!Number.isFinite(params.cost_price) || params.cost_price < 0) {
    errors.cost_price = 'Cost price must be 0 or greater';
  }
  if (!Number.isFinite(params.selling_price) || params.selling_price <= 0) {
    errors.selling_price = 'Selling price must be greater than zero';
  }
  if (!Number.isInteger(params.quantity) || params.quantity < 0) {
    errors.quantity = 'Quantity must be a whole number (0 or greater)';
  }
  if (!Number.isInteger(params.reorder_level) || params.reorder_level < 0) {
    errors.reorder_level = 'Reorder level must be a whole number (0 or greater)';
  }

  return errors;
}
