import React, { useState, useMemo } from 'react';
import {
  Package,
  TrendingUp,
  CreditCard,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  ShoppingCart,
  Eye,
  Sparkles,
  Plus,
  Boxes,
  CheckCircle2,
  Clock,
  CheckCheck,
  Receipt,
  FileText,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { storageService } from '../services/storage';
import { StatCard } from '../components/common/StatCard';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import { showToast } from '../components/common/Toast';
import { formatCurrency, formatDate } from '../utils/formatters';
import { getZonedCalendarParts } from '../utils/analytics';
import { InvoiceModal } from '../components/sales/InvoiceModal';
import { Product, Sale } from '../types';

interface DashboardProps {
  onNavigate: (page: string) => void;
}

const CATEGORY_COLORS = ['#A3CC68', '#8B94C8', '#80BD55', '#B4BCDE', '#C6DF9E', '#6D77B0'];

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { products, sales, settings, adjustStock, updateSaleStatus } = useInventory();

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [selectedInvoice, setSelectedInvoice] = useState<Sale | null>(null);
  const [quickRestockProduct, setQuickRestockProduct] = useState<Product | null>(null);
  const [restockAmount, setRestockAmount] = useState<number>(10);
  const [isMutating, setIsMutating] = useState(false);

  const dashboardData = useMemo(() => {
    return storageService.getDashboardMetrics();
  }, [products, sales, settings.timezone]);

  const salesTrendData = useMemo(() => {
    return storageService.getSalesOverview(period, sales);
  }, [period, sales, settings.timezone]);

  const todayDateString = useMemo(
    () => formatDate(new Date().toISOString(), settings.timezone),
    [settings.timezone]
  );

  const hasCategories = dashboardData.categoryDistribution.some(c => c.value > 0);

  const todayKey = useMemo(
    () => getZonedCalendarParts(new Date(), settings.timezone)?.dateKey ?? '',
    [settings.timezone]
  );

  // 1. Low Stock Alerts data
  const lowStockItems = useMemo(
    () => products.filter(p => p.quantity <= p.reorder_level),
    [products]
  );
  const criticalStockItems = useMemo(
    () => products.filter(p => p.quantity <= 5),
    [products]
  );

  // 2. Total Revenue Today data (in configured business timezone)
  const todaysSales = useMemo(
    () =>
      sales.filter(
        s =>
          s.status !== 'Cancelled' &&
          getZonedCalendarParts(s.sale_date, settings.timezone)?.dateKey === todayKey
      ),
    [sales, todayKey, settings.timezone]
  );
  const totalRevenueToday = useMemo(
    () => todaysSales.reduce((acc, s) => acc + s.total_amount, 0),
    [todaysSales]
  );
  const todaysOrdersCount = todaysSales.length;
  const todaysAvgOrder = todaysOrdersCount > 0 ? totalRevenueToday / todaysOrdersCount : 0;
  const todaysSubtotal = useMemo(
    () => todaysSales.reduce((acc, s) => acc + s.subtotal, 0),
    [todaysSales]
  );
  const todaysTax = useMemo(
    () => todaysSales.reduce((acc, s) => acc + s.tax, 0),
    [todaysSales]
  );

  // 3. Pending Invoices data
  const pendingInvoices = useMemo(
    () => sales.filter(s => s.status === 'Pending'),
    [sales]
  );
  const pendingAmount = useMemo(
    () => pendingInvoices.reduce((acc, s) => acc + s.total_amount, 0),
    [pendingInvoices]
  );

  const handleSettleInvoice = async (invoiceId: number, invoiceNum: string) => {
    if (isMutating) return;
    setIsMutating(true);
    try {
      const outcome = await updateSaleStatus(invoiceId, 'Paid');
      if (outcome.synced) {
        showToast(
          'Invoice Settled & Synced',
          'success',
          `Invoice ${invoiceNum} marked as Paid and synced to Supabase.`
        );
      } else {
        showToast(
          'Invoice Updated Locally — Cloud Sync Pending',
          'warning',
          outcome.syncError || `Invoice ${invoiceNum} marked Paid locally and queued for retry.`
        );
      }
    } catch (e: unknown) {
      showToast(
        'Action Failed',
        'error',
        e instanceof Error ? e.message : 'Could not update invoice status.'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmRestock = async () => {
    if (!quickRestockProduct || restockAmount <= 0 || isMutating) return;
    setIsMutating(true);
    try {
      const newQty = quickRestockProduct.quantity + restockAmount;
      const outcome = await adjustStock(quickRestockProduct.id, newQty);
      if (outcome.synced) {
        showToast(
          'Stock Replenished & Synced',
          'success',
          `Restocked +${restockAmount} units for ${quickRestockProduct.name}. New total: ${newQty}`
        );
      } else {
        showToast(
          'Restocked Locally — Cloud Sync Pending',
          'warning',
          outcome.syncError || `Updated locally (${newQty} units) and queued for Supabase retry.`
        );
      }
      setQuickRestockProduct(null);
      setRestockAmount(10);
    } catch (e: unknown) {
      showToast(
        'Action Denied',
        'error',
        e instanceof Error ? e.message : 'Could not restock product.'
      );
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner if empty */}
      {products.length === 0 && (
        <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-xs shrink-0">
                <Boxes className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#242820]">
                  Database is Clean &amp; Ready
                </h3>
                <p className="text-xs text-[#596054] mt-0.5">
                  All mock row data has been cleared. Add products, suppliers, and customers to start recording live transactions.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('categories')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-1.5 text-xs font-semibold text-[#242820] hover:bg-[#DCE8CE] shadow-2xs transition-all cursor-pointer"
              >
                + Add Category
              </button>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-all cursor-pointer"
              >
                + Add Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dashboard Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#242820] sm:text-3xl">
              Good morning, {user?.name?.split(' ')[0] || user?.email?.split('@')[0] || 'Team'}
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#596054]">
            Here's what's happening with your business today. &bull;{' '}
            <span className="font-medium text-[#242820]">{todayDateString}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('forecasting')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#464F82]" />
            <span>AI Demand Forecast</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('new-sale')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            <span>Create New Sale</span>
          </button>
        </div>
      </div>

      {/* Dashboard Four KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Products"
          value={dashboardData.kpis.totalProducts.value}
          change={dashboardData.kpis.totalProducts.change}
          label={dashboardData.kpis.totalProducts.label}
          icon={Package}
          variant="indigo"
        />

        <StatCard
          title="Today's Sales"
          value={formatCurrency(dashboardData.kpis.todaySales.value)}
          change={dashboardData.kpis.todaySales.change}
          label={dashboardData.kpis.todaySales.label}
          icon={CreditCard}
          variant="vibrant-blue"
        />

        <StatCard
          title="Total Revenue"
          value={formatCurrency(dashboardData.kpis.totalRevenue.value)}
          change={dashboardData.kpis.totalRevenue.change}
          label={dashboardData.kpis.totalRevenue.label}
          icon={TrendingUp}
          variant="dark-blue"
        />

        <StatCard
          title="Low Stock Items"
          value={dashboardData.kpis.lowStockItems.value}
          change={dashboardData.kpis.lowStockItems.critical > 0 ? `${dashboardData.kpis.lowStockItems.critical} Critical` : undefined}
          label={dashboardData.kpis.lowStockItems.label}
          icon={AlertOctagon}
          variant="rose"
          isAlert={dashboardData.kpis.lowStockItems.value > 0}
        />
      </div>

      {/* Immediate Insights Summary Cards Section: Low Stock Alerts, Total Revenue Today, Pending Invoices */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F0DE] border border-[#E5E9DF] text-[#2E5918] shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#242820] flex items-center gap-2">
                Immediate Insights &amp; Action Triggers
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F0DE] px-2 py-0.5 text-[10px] font-semibold text-[#242820] border border-[#E5E9DF]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2E5918]" /> Operational Snapshot
                </span>
              </h2>
            </div>
          </div>
          <p className="text-xs text-[#596054]">
            Status indicators and quick-execution triggers for immediate business decisions
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Summary Card 1: Low Stock Alerts */}
          <div
            className={`relative flex flex-col justify-between rounded-2xl p-6 bg-white border shadow-sm hover:shadow-md transition-all ${
              lowStockItems.length > 0 ? 'border-[#E97979]/60' : 'border-[#E5E9DF]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                      criticalStockItems.length > 0
                        ? 'bg-[#E97979]/15 text-[#9E3535] border-[#E97979]/30'
                        : lowStockItems.length > 0
                        ? 'bg-[#F2B85B]/15 text-[#8F5808] border-[#F2B85B]/30'
                        : 'bg-[#E8F0DE] text-[#2E5918] border-[#E5E9DF]'
                    }`}
                  >
                    {criticalStockItems.length > 0 ? (
                      <AlertOctagon className="h-5 w-5" />
                    ) : lowStockItems.length > 0 ? (
                      <AlertTriangle className="h-5 w-5" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#242820]">
                      Low Stock Alerts
                    </h3>
                    <p className="text-[11px] text-[#596054]">Inventory depletion warnings</p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    criticalStockItems.length > 0
                      ? 'bg-[#E97979]/20 text-[#9E3535] border border-[#E97979]/40'
                      : lowStockItems.length > 0
                      ? 'bg-[#F2B85B]/20 text-[#8F5808] border border-[#F2B85B]/40'
                      : 'bg-[#E8F0DE] text-[#2E5918] border border-[#80BD55]/30'
                  }`}
                >
                  {criticalStockItems.length > 0
                    ? 'Critical Risk'
                    : lowStockItems.length > 0
                    ? 'Action Needed'
                    : 'Stock Healthy'}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-[#242820]">
                  {lowStockItems.length}
                </span>
                <span className="text-xs font-semibold text-[#596054]">
                  {lowStockItems.length === 1 ? 'Product needs reorder' : 'Products need reorder'}
                </span>
              </div>

              <p className="mt-1 text-xs text-[#596054]">
                {criticalStockItems.length > 0 ? (
                  <span className="font-semibold text-[#9E3535]">
                    {criticalStockItems.length} critical (&le; 5 units left)
                  </span>
                ) : (
                  <span>0 critically depleted items</span>
                )}
                {' '}&bull;{' '}
                <span>{lowStockItems.length - criticalStockItems.length} near safety buffer</span>
              </p>

              <div className="mt-3.5 space-y-2 rounded-xl bg-[#F1F3EB] border border-[#E5E9DF] p-3 text-xs">
                {lowStockItems.length === 0 ? (
                  <div className="flex items-center gap-2 text-[#2E5918] py-1">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E5918]" />
                    <span className="text-[11px] font-medium">All products have sufficient safety stock buffers.</span>
                  </div>
                ) : (
                  lowStockItems.slice(0, 2).map(prod => (
                    <div key={prod.id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#242820] text-[11px]">
                          {prod.name}
                        </p>
                        <p className="text-[10px] text-[#596054] font-mono">
                          SKU: {prod.sku} &bull; Min: {prod.reorder_level}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                            prod.quantity <= 5
                              ? 'bg-[#E97979]/20 text-[#9E3535]'
                              : 'bg-[#F2B85B]/20 text-[#8F5808]'
                          }`}
                        >
                          {prod.quantity} left
                        </span>
                        <button
                          type="button"
                          title="Quick restock"
                          onClick={() => {
                            setQuickRestockProduct(prod);
                            setRestockAmount(10);
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#242820] bg-[#E8F0DE] hover:bg-[#A3CC68] transition-colors cursor-pointer"
                        >
                          +Restock
                        </button>
                      </div>
                    </div>
                  ))
                )}
                {lowStockItems.length > 2 && (
                  <div className="pt-1 text-right text-[10px] text-[#596054] font-medium">
                    +{lowStockItems.length - 2} more low stock {lowStockItems.length - 2 === 1 ? 'item' : 'items'}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E5E9DF] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('forecasting')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#596054] hover:text-[#242820] transition-colors cursor-pointer"
              >
                <Sparkles className="h-3 w-3 text-[#464F82]" />
                <span>AI Reorder Plan</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  lowStockItems.length > 0
                    ? 'bg-[#E97979]/20 text-[#9E3535] border border-[#E97979]/40 hover:bg-[#E97979]/30'
                    : 'bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] shadow-xs'
                }`}
              >
                <span>Review Inventory</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Summary Card 2: Total Revenue Today */}
          <div className="relative flex flex-col justify-between rounded-2xl p-6 bg-white border border-[#E5E9DF] text-[#242820] shadow-sm hover:shadow-md transition-all">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0DE] text-[#2E5918] border border-[#E5E9DF]">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#242820]">
                      Total Revenue Today
                    </h3>
                    <p className="text-[11px] text-[#596054]">{todayDateString} &bull; POS Intake</p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F0DE] px-2.5 py-0.5 text-[11px] font-bold text-[#2E5918] border border-[#80BD55]/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2E5918]" />
                  {todaysOrdersCount > 0 ? `${todaysOrdersCount} Closed` : 'POS Ready'}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-[#242820] tabular-nums">
                  {formatCurrency(totalRevenueToday)}
                </span>
                <span className="text-xs font-semibold text-[#596054]">
                  {dashboardData.kpis.todaySales.change ?? 'vs yesterday'}
                </span>
              </div>

              <p className="mt-1 text-xs text-[#596054]">
                <span className="font-semibold text-[#242820]">
                  {todaysOrdersCount} completed {todaysOrdersCount === 1 ? 'sale' : 'sales'}
                </span>
                {' '}&bull;{' '}
                <span>Avg {formatCurrency(todaysAvgOrder)} / ticket</span>
              </p>

              <div className="mt-3.5 space-y-1.5 rounded-xl bg-[#F1F3EB] border border-[#E5E9DF] p-3 text-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#596054]">Gross Subtotal:</span>
                  <span className="font-mono font-semibold text-[#242820]">
                    {formatCurrency(todaysSubtotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#596054]">GST Collected:</span>
                  <span className="font-mono font-semibold text-[#2E5918]">
                    +{formatCurrency(todaysTax)}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-[#E5E9DF] text-[10px] text-[#596054]">
                  <span>Payment Channels:</span>
                  <span className="font-medium text-[#242820]">
                    {todaysSales.length === 0
                      ? 'Cash, UPI, Card active'
                      : Array.from(new Set(todaysSales.map(s => s.payment_method))).join(', ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E5E9DF] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('sales-history')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#596054] hover:text-[#242820] transition-colors cursor-pointer"
              >
                <Receipt className="h-3 w-3 text-[#596054]" />
                <span>Audit History</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('new-sale')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#A3CC68] px-3 py-1 text-[11px] font-bold text-[#242820] shadow-xs hover:bg-[#93BE58] transition-colors cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>New POS Sale</span>
              </button>
            </div>
          </div>

          {/* Summary Card 3: Pending Invoices */}
          <div className="relative flex flex-col justify-between rounded-2xl p-6 bg-white border border-[#E5E9DF] text-[#242820] shadow-sm hover:shadow-md transition-all">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                      pendingInvoices.length > 0
                        ? 'bg-[#F2B85B]/15 text-[#8F5808] border-[#F2B85B]/30'
                        : 'bg-[#8B94C8]/15 text-[#464F82] border-[#8B94C8]/30'
                    }`}
                  >
                    {pendingInvoices.length > 0 ? (
                      <Clock className="h-5 w-5" />
                    ) : (
                      <CheckCheck className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#242820]">
                      Pending Invoices
                    </h3>
                    <p className="text-[11px] text-[#596054]">Unsettled accounts receivable</p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    pendingInvoices.length > 0
                      ? 'bg-[#F2B85B]/20 text-[#8F5808] border border-[#F2B85B]/40'
                      : 'bg-[#E8F0DE] text-[#2E5918] border border-[#80BD55]/30'
                  }`}
                >
                  {pendingInvoices.length > 0 ? 'Awaiting Clearance' : 'All Settled'}
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-[#242820]">
                  {pendingInvoices.length}
                </span>
                <span className="text-xs font-semibold text-[#596054]">
                  {pendingInvoices.length === 1 ? 'Invoice pending clearance' : 'Invoices pending clearance'}
                </span>
              </div>

              <p className="mt-1 text-xs text-[#596054]">
                <span className="font-semibold text-[#8F5808]">
                  Receivables: {formatCurrency(pendingAmount)}
                </span>
                {' '}&bull;{' '}
                <span>{pendingInvoices.length > 0 ? 'Follow-up recommended' : 'Zero outstanding dues'}</span>
              </p>

              <div className="mt-3.5 space-y-2 rounded-xl bg-[#F1F3EB] border border-[#E5E9DF] p-3 text-xs">
                {pendingInvoices.length === 0 ? (
                  <div className="flex items-center gap-2 text-[#2E5918] py-1">
                    <CheckCheck className="h-4 w-4 shrink-0 text-[#2E5918]" />
                    <span className="text-[11px] font-medium">No pending invoices. All billing transactions cleared!</span>
                  </div>
                ) : (
                  pendingInvoices.slice(0, 2).map(inv => (
                    <div key={inv.id} className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#464F82] text-[11px]">
                            {inv.invoice_number}
                          </span>
                          <span className="text-[10px] text-[#596054] truncate">
                            &bull; {inv.customer_name}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-[#242820]">
                          Amount: {formatCurrency(inv.total_amount)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="rounded p-1 text-[#596054] hover:text-[#242820] hover:bg-[#E8F0DE] transition-colors cursor-pointer"
                          title="View Invoice"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => void handleSettleInvoice(inv.id, inv.invoice_number)}
                          className="rounded bg-[#A3CC68] px-2 py-0.5 text-[10px] font-bold text-[#242820] hover:bg-[#93BE58] shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Mark this invoice as Paid"
                        >
                          Settle
                        </button>
                      </div>
                    </div>
                  ))
                )}
                {pendingInvoices.length > 2 && (
                  <div className="pt-1 text-right text-[10px] text-[#596054] font-medium">
                    +{pendingInvoices.length - 2} more pending {pendingInvoices.length - 2 === 1 ? 'invoice' : 'invoices'}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E5E9DF] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('sales-history')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#596054] hover:text-[#242820] transition-colors cursor-pointer"
              >
                <FileText className="h-3 w-3 text-[#596054]" />
                <span>Sales Ledger</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#E8F0DE] border border-[#E5E9DF] px-2.5 py-1 text-[11px] font-bold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer"
              >
                <span>Invoices Station</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row: Sales Overview & Revenue by Category */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Sales Overview Area Chart */}
        <div className="lg:col-span-2 rounded-2xl bg-white p-6 border border-[#E5E9DF] shadow-sm hover:shadow-md transition-all">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center mb-6">
            <div>
              <h2 className="text-base font-bold text-[#242820]">Sales Overview</h2>
              <p className="text-xs text-[#596054]">Gross revenue trends across selected timeframes</p>
            </div>

            {/* Period Switcher */}
            <div className="flex rounded-xl bg-[#EDF0E7] p-1 text-xs font-semibold border border-[#E5E9DF]">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(p => (
                <button
                  type="button"
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-lg px-3 py-1.5 capitalize transition-all cursor-pointer ${
                    period === p
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#596054] hover:text-[#242820]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A3CC68" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#8B94C8" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E9DF" />
                <XAxis dataKey="name" stroke="#596054" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#596054"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={val => `₹${val > 1000 ? `${Math.round(val / 1000)}k` : val}`}
                />
                <Tooltip
                  formatter={(val: any) => [formatCurrency(Number(val)), 'Revenue']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E9DF',
                    borderRadius: '12px',
                    color: '#242820',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#80BD55"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#salesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue by Category Donut Chart */}
        <div className="rounded-2xl bg-white p-6 border border-[#E5E9DF] shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-[#242820]">Revenue by Category</h2>
            <p className="text-xs text-[#596054]">Contribution per product department</p>
          </div>

          {hasCategories ? (
            <>
              <div className="h-56 w-full my-auto">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dashboardData.categoryDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {dashboardData.categoryDistribution.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [formatCurrency(Number(val)), 'Sales']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E9DF',
                        borderRadius: '12px',
                        color: '#242820',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E5E9DF] text-xs">
                {dashboardData.categoryDistribution.slice(0, 4).map((cat, idx) => (
                  <div key={cat.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#596054]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                      />
                      <span className="truncate max-w-[140px]">{cat.name}</span>
                    </span>
                    <span className="font-mono font-semibold text-[#242820]">
                      {formatCurrency(cat.value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-[#596054]">
              <Boxes className="h-10 w-10 text-[#596054]/40 mb-2" />
              <p>No category sales data recorded yet.</p>
              <p className="text-[11px] text-[#596054] mt-0.5">Sales will populate department metrics.</p>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Best Selling Products & Low Stock Alert Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Best Selling Products */}
        <div className="rounded-2xl bg-white p-6 border border-[#E5E9DF] shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#242820]">Best Selling Products</h2>
              <p className="text-xs text-[#596054]">Ranked by order volume and total gross revenue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-semibold text-[#2E5918] hover:text-[#242820] hover:underline cursor-pointer"
            >
              All Products
            </button>
          </div>

          <div className="divide-y divide-[#E5E9DF]">
            {dashboardData.bestSelling.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#596054]">
                <ShoppingCart className="mx-auto h-7 w-7 text-[#596054]/40 mb-1.5" />
                No sales recorded yet. Completed POS orders will rank here.
              </div>
            ) : (
              dashboardData.bestSelling.map((prod, index) => (
                <div key={prod.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold ${
                        index === 0
                          ? 'bg-[#A3CC68] text-[#242820]'
                          : index === 1
                          ? 'bg-[#E8F0DE] text-[#242820]'
                          : 'bg-[#F1F3EB] text-[#596054]'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#242820]">
                        {prod.name}
                      </p>
                      <p className="text-[11px] text-[#596054] font-mono">
                        {prod.units} units sold
                      </p>
                    </div>
                  </div>

                  <div className="text-right pl-3 shrink-0">
                    <span className="font-mono text-xs font-bold text-[#242820]">
                      {formatCurrency(prod.revenue)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Low Stock Alert Panel */}
        <div className="rounded-2xl bg-white p-6 border border-[#E5E9DF] shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#242820]">Low Stock Alerts</h2>
                {dashboardData.lowStockList.length > 0 && (
                  <span className="rounded-full bg-[#E97979]/20 px-2 py-0.5 text-[10px] font-bold text-[#9E3535] border border-[#E97979]/40">
                    Action Required
                  </span>
                )}
              </div>
              <p className="text-xs text-[#596054]">Products that have hit or breached minimum reorder levels</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E5918] hover:text-[#242820] hover:underline cursor-pointer"
            >
              View Inventory <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="divide-y divide-[#E5E9DF]">
            {dashboardData.lowStockList.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#596054]">
                <CheckCircle2 className="mx-auto h-7 w-7 text-[#2E5918] mb-1.5" />
                All stock levels are healthy. No items below reorder threshold.
              </div>
            ) : (
              dashboardData.lowStockList.map(prod => (
                <div key={prod.id} className="flex items-center justify-between py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#242820]">
                      {prod.name}
                    </p>
                    <p className="text-[11px] text-[#596054]">
                      SKU: {prod.sku} &bull; Threshold: {prod.reorder_level}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs font-bold text-[#242820]">
                      {prod.quantity} left
                    </span>
                    <StatusBadge status={prod.status || 'Low Stock'} size="sm" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Sales Transaction Table */}
      <div className="rounded-2xl bg-white p-6 border border-[#E5E9DF] shadow-sm hover:shadow-md transition-all">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-[#242820]">Recent Sales</h2>
            <p className="text-xs text-[#596054]">Latest recorded transactions across physical &amp; digital POS</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales-history')}
            className="text-xs font-semibold text-[#2E5918] hover:text-[#242820] hover:underline cursor-pointer"
          >
            View All Sales
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E5E9DF]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#E8F0DE] text-[#242820]">
              <tr className="border-b border-[#E5E9DF]">
                <th className="py-3 pl-4 font-semibold">Invoice ID</th>
                <th className="py-3 font-semibold">Customer</th>
                <th className="py-3 font-semibold">Date</th>
                <th className="py-3 font-semibold">Amount</th>
                <th className="py-3 font-semibold">Payment</th>
                <th className="py-3 font-semibold">Status</th>
                <th className="py-3 pr-4 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF] bg-white">
              {dashboardData.recentSales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-[#596054]">
                    No recent sales records. Click "Create New Sale" above to start selling.
                  </td>
                </tr>
              ) : (
                dashboardData.recentSales.map(sale => (
                  <tr key={sale.id} className="hover:bg-[#F1F3EB]/60 transition-colors">
                    <td className="py-3 pl-4 font-mono font-bold text-[#464F82]">
                      {sale.invoice_number}
                    </td>
                    <td className="py-3 font-medium text-[#242820]">
                      {sale.customer_name}
                    </td>
                    <td className="py-3 text-[#596054]">
                      {formatDate(sale.sale_date, settings.timezone)}
                    </td>
                    <td className="py-3 font-mono font-semibold text-[#242820] tabular-nums">
                      {formatCurrency(sale.total_amount)}
                    </td>
                    <td className="py-3 text-[#242820]">
                      <span className="rounded bg-[#E8F0DE] border border-[#E5E9DF] px-2 py-0.5 text-[10px] font-medium text-[#242820]">
                        {sale.payment_method}
                      </span>
                    </td>
                    <td className="py-3">
                      <StatusBadge status={sale.status} size="sm" />
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(sale)}
                        aria-label={`View invoice ${sale.invoice_number}`}
                        className="inline-flex items-center gap-1 rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] transition-colors cursor-pointer"
                        title="View Invoice"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invoice Viewer Modal */}
      <InvoiceModal
        sale={selectedInvoice}
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
      />

      {/* Quick Restock Modal from Low Stock Alert Card */}
      <Modal
        isOpen={!!quickRestockProduct}
        onClose={() => setQuickRestockProduct(null)}
        title="Quick Restock Inventory"
        subtitle={`Add replenishment stock for ${quickRestockProduct?.name || ''}`}
        maxWidth="md"
      >
        {quickRestockProduct && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#F1F3EB] border border-[#E5E9DF] p-3.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-[#E5E9DF]">
                <span className="font-semibold text-[#596054]">SKU Code</span>
                <span className="font-mono font-bold text-[#242820]">{quickRestockProduct.sku}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#E5E9DF]">
                <span className="font-semibold text-[#596054]">Current Stock</span>
                <span className="font-mono font-bold text-[#9E3535]">{quickRestockProduct.quantity} units</span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="font-semibold text-[#596054]">Reorder Threshold</span>
                <span className="font-mono font-bold text-[#242820]">{quickRestockProduct.reorder_level} units</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#242820] mb-1.5">
                Restock Quantity (Units to Add)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  value={restockAmount}
                  onChange={e => setRestockAmount(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-sm font-bold text-[#242820] focus:border-[#A3CC68] focus:outline-none"
                />
              </div>

              {/* Quick Preset Buttons */}
              <div className="mt-2 flex items-center gap-2">
                {[5, 10, 25, 50, 100].map(qty => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setRestockAmount(qty)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      restockAmount === qty
                        ? 'bg-[#A3CC68] text-[#242820]'
                        : 'bg-[#E8F0DE] text-[#242820] hover:bg-[#DCE8CE]'
                    }`}
                  >
                    +{qty}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE]/70 p-3 text-xs text-[#242820]">
              <p>
                New stock level after replenishment will be:{' '}
                <span className="font-bold font-mono">
                  {quickRestockProduct.quantity + restockAmount} units
                </span>
                {quickRestockProduct.quantity + restockAmount > quickRestockProduct.reorder_level && (
                  <span className="text-[#2E5918] ml-1.5 font-semibold">
                    (Above threshold)
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setQuickRestockProduct(null)}
                className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2 text-xs font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmRestock()}
                className="rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-bold text-[#242820] shadow-sm hover:bg-[#93BE58] cursor-pointer transition-colors disabled:opacity-60"
              >
                {isMutating ? 'Saving...' : `Confirm Restock (+${restockAmount})`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
