import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Category, Customer, Product, Sale } from '../src/types/index.ts';
import {
  addCalendarDays,
  buildSalesOverviewSeries,
  calculatePeriodComparison,
  computeAnalyticsSummary,
  getZonedCalendarParts,
} from '../src/utils/analytics.ts';
import {
  formatCurrency,
  formatDate,
  generateInvoiceNumber,
} from '../src/utils/formatters.ts';

function makeSale(overrides: Partial<Sale> & { id: number; sale_date: string; total_amount: number }): Sale {
  return {
    invoice_number: `INV-TEST-${overrides.id}`,
    customer_id: null,
    customer_name: 'Walk-in Customer',
    user_id: null,
    user_name: 'Cashier',
    subtotal: overrides.total_amount,
    discount: 0,
    tax: 0,
    payment_method: 'Cash',
    status: 'Paid',
    items: [
      {
        id: overrides.id * 10,
        sale_id: overrides.id,
        product_id: 1,
        product_name: 'Test Item',
        quantity: 1,
        unit_price: overrides.total_amount,
        total_price: overrides.total_amount,
      },
    ],
    ...overrides,
  };
}

describe('Zero-sales & period-over-period analytics truth', () => {
  const sampleProducts: Product[] = [
    {
      id: 1,
      name: 'Test Item',
      sku: 'TST-1',
      category_id: 1,
      category_name: 'General',
      supplier_id: 1,
      cost_price: 50,
      selling_price: 100,
      quantity: 10,
      reorder_level: 2,
      description: '',
      image_url: '',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];
  const sampleCategories: Category[] = [{ id: 1, name: 'General', description: '' }];
  const sampleCustomers: Customer[] = [];

  it('returns 0 revenue and null comparisons when there are zero sales (no fake positive growth)', () => {
    const summary = computeAnalyticsSummary(
      [],
      sampleProducts,
      sampleCategories,
      sampleCustomers,
      'Asia/Kolkata',
      new Date('2026-06-15T12:00:00Z')
    );

    assert.equal(summary.totalRevenue, 0);
    assert.equal(summary.totalOrders, 0);
    assert.equal(summary.avgOrderValue, 0);
    assert.equal(summary.revenueComparison.changePercent, null);
    assert.equal(summary.revenueComparison.formattedChange, null);
    assert.equal(summary.aovComparison.changePercent, null);
    assert.equal(summary.aovComparison.formattedChange, null);
    assert.equal(summary.monthlyRevenueData.length, 6);
    assert.ok(summary.monthlyRevenueData.every(m => m.revenue === 0 && m.orders === 0));
  });

  it('calculates exact positive, negative, and missing-baseline period comparisons without NaN', () => {
    const up = calculatePeriodComparison(1500, 1000, 'prior 30 days');
    assert.equal(up.changePercent, 50);
    assert.equal(up.formattedChange, '+50.0%');

    const down = calculatePeriodComparison(750, 1000, 'prior 30 days');
    assert.equal(down.changePercent, -25);
    assert.equal(down.formattedChange, '-25.0%');

    const noBaseline = calculatePeriodComparison(500, 0, 'prior 30 days');
    assert.equal(noBaseline.changePercent, null);
    assert.equal(noBaseline.formattedChange, null);

    const nanSafety = calculatePeriodComparison(Number.NaN, 100, 'prior 30 days');
    assert.equal(nanSafety.changePercent, null);
  });

  it('computes rolling 30-day revenue growth from real sales without inventing constants', () => {
    const now = new Date('2026-06-15T10:00:00Z');
    const sales: Sale[] = [
      makeSale({ id: 1, sale_date: '2026-05-01T10:00:00Z', total_amount: 1000 }), // prior 30-day window
      makeSale({ id: 2, sale_date: '2026-06-10T10:00:00Z', total_amount: 1200 }), // current 30-day window
    ];

    const summary = computeAnalyticsSummary(
      sales,
      sampleProducts,
      sampleCategories,
      sampleCustomers,
      'Asia/Kolkata',
      now
    );
    assert.equal(summary.totalRevenue, 2200);
    assert.equal(summary.revenueComparison.changePercent, 20);
    assert.equal(summary.revenueComparison.formattedChange, '+20.0%');
  });
});

describe('Month-end, year-end & timezone calendar accuracy', () => {
  it('generates all 6 rolling months on month-end (2026-03-31) without skipping February', () => {
    const march31 = new Date('2026-03-31T10:00:00Z');
    const summary = computeAnalyticsSummary([], [], [], [], 'Asia/Kolkata', march31);
    const keys = summary.monthlyRevenueData.map(m => m.monthKey);
    assert.deepEqual(keys, ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
    assert.equal(summary.monthlyRevenueData[5].month, 'Mar (MTD)');
    assert.equal(summary.monthlyRevenueData[0].month, "Oct '25");
  });

  it('steps across year-end boundaries (2025-12-31 -> 2026-01-01) accurately', () => {
    const nextDay = addCalendarDays(2025, 12, 31, 1);
    assert.equal(nextDay.dateKey, '2026-01-01');
    const prevDay = addCalendarDays(2026, 1, 1, -1);
    assert.equal(prevDay.dateKey, '2025-12-31');
  });

  it('buckets UTC vs Asia/Kolkata midnight boundaries correctly across charts, dates, and invoices', () => {
    // 2026-10-31T20:00:00Z is 2026-11-01 01:30 IST (+05:30)
    const boundaryTimestamp = '2026-10-31T20:00:00.000Z';
    const istParts = getZonedCalendarParts(boundaryTimestamp, 'Asia/Kolkata');
    const utcParts = getZonedCalendarParts(boundaryTimestamp, 'UTC');

    assert.equal(istParts?.dateKey, '2026-11-01');
    assert.equal(istParts?.monthKey, '2026-11');
    assert.equal(utcParts?.dateKey, '2026-10-31');
    assert.equal(utcParts?.monthKey, '2026-10');

    assert.equal(formatDate(boundaryTimestamp, 'Asia/Kolkata'), '01 Nov 2026');
    assert.equal(formatDate(boundaryTimestamp, 'UTC'), '31 Oct 2026');

    const sales = [makeSale({ id: 9, sale_date: boundaryTimestamp, total_amount: 500 })];
    const nowUtcNov1 = new Date('2026-11-01T06:00:00Z');

    const istDaily = buildSalesOverviewSeries('daily', sales, 'Asia/Kolkata', nowUtcNov1);
    const utcDaily = buildSalesOverviewSeries('daily', sales, 'UTC', nowUtcNov1);
    assert.equal(istDaily[istDaily.length - 1].name, 'Today');
    assert.equal(istDaily[istDaily.length - 1].revenue, 500);
    assert.equal(utcDaily[utcDaily.length - 1].revenue, 0);
    assert.equal(utcDaily[utcDaily.length - 2].revenue, 500);

    // Year-end boundary invoice numbering: 2025-12-31T20:00:00Z is 2026-01-01 01:30 in Asia/Kolkata
    const newYearBoundary = new Date('2025-12-31T20:00:00Z');
    assert.match(generateInvoiceNumber('Asia/Kolkata', newYearBoundary), /^INV-2026-\d{6}$/);
    assert.match(generateInvoiceNumber('UTC', newYearBoundary), /^INV-2025-\d{6}$/);
  });

  it('formats finite and non-finite currency values safely', () => {
    assert.equal(formatCurrency(1250), '₹1,250');
    assert.equal(formatCurrency(Number.NaN), '₹0');
    assert.equal(formatCurrency(Number.POSITIVE_INFINITY), '₹0');
  });
});
