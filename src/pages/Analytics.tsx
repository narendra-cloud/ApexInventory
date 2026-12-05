import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  Flame,
  Turtle,
  BarChart3,
  PieChart as PieChartIcon,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { formatCurrency } from '../utils/formatters';
import { computeAnalyticsSummary } from '../utils/analytics';

const PALETTE = ['#A3CC68', '#8B94C8', '#80BD55', '#B4BCDE', '#C6DF9E', '#6D77B0'];

export const Analytics: React.FC = () => {
  const { sales, products, categories, customers, settings } = useInventory();

  const summary = useMemo(
    () =>
      computeAnalyticsSummary(
        sales,
        products,
        categories,
        customers,
        settings.timezone
      ),
    [sales, products, categories, customers, settings.timezone]
  );

  const renderComparison = (
    comp: { changePercent: number | null; formattedChange: string | null; comparisonLabel: string }
  ) => {
    if (comp.formattedChange === null || comp.changePercent === null) {
      return (
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#596054]">
          {comp.comparisonLabel}
        </span>
      );
    }

    const positive = comp.changePercent >= 0;
    return (
      <span
        className={`mt-2 inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
          positive ? 'text-[#4B7A2C]' : 'text-[#9B3333]'
        }`}
      >
        {positive ? (
          <ArrowUpRight className="h-3.5 w-3.5" />
        ) : (
          <ArrowDownRight className="h-3.5 w-3.5" />
        )}
        {comp.formattedChange} {comp.comparisonLabel}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
          Sales Analytics &amp; Performance
        </h1>
        <p className="mt-1 text-xs text-[#596054]">
          Real transaction intelligence ({settings.timezone}) &bull; Revenue trends, category share, and inventory turnover
        </p>
      </div>

      {/* Analytics KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
          <p className="text-xs font-semibold text-[#596054]">Gross Lifetime Revenue</p>
          <h3 className="mt-2 text-2xl font-bold font-mono text-[#242820] tabular-nums">
            {formatCurrency(summary.totalRevenue)}
          </h3>
          {renderComparison(summary.revenueComparison)}
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
          <p className="text-xs font-semibold text-[#596054]">Total Units Dispatched</p>
          <h3 className="mt-2 text-2xl font-bold font-mono text-[#242820] tabular-nums">
            {summary.totalUnitsSold} units
          </h3>
          <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#58629B] tabular-nums">
            Across {summary.totalOrders} {summary.totalOrders === 1 ? 'order' : 'orders'}
          </span>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
          <p className="text-xs font-semibold text-[#596054]">Average Order Value (AOV)</p>
          <h3 className="mt-2 text-2xl font-bold font-mono text-[#242820] tabular-nums">
            {formatCurrency(summary.avgOrderValue)}
          </h3>
          {renderComparison(summary.aovComparison)}
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
          <p className="text-xs font-semibold text-[#596054]">Registered Customer Base</p>
          <h3 className="mt-2 text-2xl font-bold font-mono text-[#242820] tabular-nums">
            {customers.length} {customers.length === 1 ? 'Account' : 'Accounts'}
          </h3>
          <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#596054] tabular-nums">
            {summary.repeatCustomerCount} Repeat {summary.repeatCustomerCount === 1 ? 'Buyer' : 'Buyers'}
          </span>
        </div>
      </div>

      {/* Main Charts: Revenue Trend & Category Contribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF]">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#242820]">6-Month Revenue &amp; Order Trajectory</h3>
              <p className="text-xs text-[#596054]">Actual monthly totals ending at current month</p>
            </div>
            {summary.totalOrders === 0 && (
              <span className="rounded-lg bg-[#F1F3EB] border border-[#E5E9DF] px-2.5 py-1 text-[11px] font-medium text-[#596054]">
                No completed sales yet
              </span>
            )}
          </div>

          <div className="h-72 w-full">
            {summary.totalOrders === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E9DF] bg-[#F1F3EB]/40 text-center p-6">
                <BarChart3 className="h-8 w-8 text-[#596054]/50 mb-2" />
                <p className="text-xs font-semibold text-[#242820]">No monthly sales data recorded yet</p>
                <p className="text-[11px] text-[#596054] mt-1">
                  Completed POS transactions will populate the 6-month trajectory automatically.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.monthlyRevenueData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E9DF" />
                  <XAxis dataKey="month" stroke="#596054" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#596054"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={val => `₹${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [formatCurrency(Number(val)), 'Revenue']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E9DF',
                      borderRadius: '12px',
                      color: '#242820',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(36, 40, 32, 0.08)',
                    }}
                  />
                  <Bar dataKey="revenue" fill="#A3CC68" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF] flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-[#242820]">Category Sales Contribution</h3>
            <p className="text-xs text-[#596054]">Gross revenue share</p>
          </div>

          {summary.categoryChartData.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-[#596054]">
              <PieChartIcon className="h-9 w-9 text-[#596054]/40 mb-2" />
              <p className="font-semibold text-[#242820]">No category revenue yet</p>
              <p className="text-[11px] mt-0.5">Category share appears after products are sold.</p>
            </div>
          ) : (
            <>
              <div className="h-56 w-full my-auto">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.categoryChartData}
                      cx="50%"
                      cy="50%"
                      outerRadius={75}
                      dataKey="value"
                    >
                      {summary.categoryChartData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => [formatCurrency(Number(val)), 'Sales']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E9DF',
                        borderRadius: '12px',
                        color: '#242820',
                        fontSize: '12px',
                        boxShadow: '0 4px 12px rgba(36, 40, 32, 0.08)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E5E9DF] text-xs">
                {summary.categoryChartData.slice(0, 4).map((c, i) => (
                  <div key={c.name} className="flex justify-between items-center">
                    <span className="flex items-center gap-2 text-[#596054]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PALETTE[i % PALETTE.length] }} />
                      <span className="truncate max-w-[130px]">{c.name}</span>
                    </span>
                    <span className="font-mono font-semibold text-[#242820] tabular-nums">{formatCurrency(c.value)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Fast-Moving vs Slow-Moving Inventory */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF]">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="h-5 w-5 text-[#A96B11]" />
            <div>
              <h3 className="text-base font-bold text-[#242820]">Fast-Moving Inventory</h3>
              <p className="text-xs text-[#596054]">High stock turnover velocity</p>
            </div>
          </div>

          <div className="divide-y divide-[#E5E9DF]">
            {summary.productVelocity.fast.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596054]">No products recorded in warehouse.</p>
            ) : (
              summary.productVelocity.fast.map(prod => (
                <div key={prod.id} className="py-3 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#242820] truncate">{prod.name}</p>
                    <p className="text-[#596054] font-mono text-[11px]">{prod.sku} &bull; {prod.quantity} remaining</p>
                  </div>
                  <span className="rounded-full bg-[#E8F0DE] px-2.5 py-0.5 font-mono font-bold text-[#4B7A2C] tabular-nums">
                    {prod.sold} units sold
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF]">
          <div className="flex items-center gap-2 mb-4">
            <Turtle className="h-5 w-5 text-[#58629B]" />
            <div>
              <h3 className="text-base font-bold text-[#242820]">Slow-Moving Inventory</h3>
              <p className="text-xs text-[#596054]">Low turnover &bull; Potential capital lock-in</p>
            </div>
          </div>

          <div className="divide-y divide-[#E5E9DF]">
            {summary.productVelocity.slow.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#596054]">No products recorded in warehouse.</p>
            ) : (
              summary.productVelocity.slow.map(prod => (
                <div key={prod.id} className="py-3 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-[#242820] truncate">{prod.name}</p>
                    <p className="text-[#596054] font-mono text-[11px]">{prod.sku} &bull; {prod.quantity} in warehouse</p>
                  </div>
                  <span className="rounded-full bg-[#8B94C8]/15 px-2.5 py-0.5 font-mono font-semibold text-[#58629B] tabular-nums">
                    {prod.sold} units sold
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
