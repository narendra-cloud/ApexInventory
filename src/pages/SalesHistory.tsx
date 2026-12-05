import React, { useState, useMemo } from 'react';
import { Search, Download, Eye, Receipt, Database } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { Sale } from '../types';
import { formatCurrency, formatDate, exportToCSV } from '../utils/formatters';
import { getZonedCalendarParts } from '../utils/analytics';
import { StatusBadge } from '../components/common/StatusBadge';
import { InvoiceModal } from '../components/sales/InvoiceModal';
import { showToast } from '../components/common/Toast';

export const SalesHistory: React.FC = () => {
  const {
    sales,
    settings,
    setIsSupabaseModalOpen,
    syncStatus,
    pendingSyncCount,
    lastSyncError,
  } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<Sale | null>(null);

  const filteredSales = useMemo(() => {
    return sales.filter(s => {
      const matchSearch =
        s.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.customer_name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchPayment = paymentFilter === 'all' || s.payment_method === paymentFilter;
      return matchSearch && matchPayment;
    });
  }, [sales, searchQuery, paymentFilter]);

  const handleExportCSV = () => {
    const todayKey =
      getZonedCalendarParts(new Date(), settings.timezone)?.dateKey ??
      new Date().toISOString().split('T')[0];
    const exportData = filteredSales.map(s => ({
      InvoiceNumber: s.invoice_number,
      Customer: s.customer_name,
      Date: formatDate(s.sale_date, settings.timezone),
      ItemsCount: s.items.length,
      Subtotal: s.subtotal,
      Discount: s.discount,
      Tax: s.tax,
      TotalAmount: s.total_amount,
      PaymentMethod: s.payment_method,
      Status: s.status,
    }));
    exportToCSV(exportData, `Sales_History_${todayKey}`);
    showToast('Exported', 'success', `${exportData.length} sales exported to CSV.`);
  };

  const syncLabel =
    pendingSyncCount > 0
      ? `${pendingSyncCount} Pending Sync`
      : syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'error'
      ? 'Sync Issue'
      : 'Supabase Synced';

  const syncDotClass =
    pendingSyncCount > 0
      ? 'bg-[#8F5808]'
      : syncStatus === 'error'
      ? 'bg-[#9E3535]'
      : syncStatus === 'synced'
      ? 'bg-[#2E5918]'
      : 'bg-[#596054]';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Sales History &amp; Invoices
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Total {sales.length} transactions recorded &bull; Audit history and invoice preview
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsSupabaseModalOpen(true)}
            title={lastSyncError || 'Inspect Supabase Cloud Sync & Tables'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
              syncStatus === 'error' || pendingSyncCount > 0
                ? 'border-[#E97979]/50 bg-[#E97979]/10 text-[#9E3535] hover:bg-[#E97979]/20'
                : 'border-[#E5E9DF] bg-[#E8F0DE] text-[#242820] hover:bg-[#DCE8CE]'
            }`}
          >
            <Database
              className={`h-3.5 w-3.5 ${
                syncStatus === 'error' || pendingSyncCount > 0 ? 'text-[#9E3535]' : 'text-[#2E5918]'
              }`}
            />
            <span>{syncLabel}</span>
            <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} />
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Sales CSV</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 rounded-2xl bg-white p-4 shadow-sm border border-[#E5E9DF]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
          <input
            type="text"
            aria-label="Search sales by invoice number or customer name"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by invoice number or customer name..."
            className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by payment method"
          value={paymentFilter}
          onChange={e => setPaymentFilter(e.target.value)}
          className="rounded-xl border border-[#E5E9DF] bg-white px-3 py-2 text-xs text-[#242820] focus:border-[#A3CC68] focus:outline-none"
        >
          <option value="all">All Payment Methods</option>
          <option value="UPI">UPI</option>
          <option value="Card">Card</option>
          <option value="Cash">Cash</option>
          <option value="Other">Other</option>
        </select>
      </div>

      {/* Sales Table */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm border border-[#E5E9DF]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E9DF] bg-[#E8F0DE] text-[#242820]">
                <th className="py-3.5 pl-6 font-semibold">Invoice ID</th>
                <th className="py-3.5 font-semibold">Customer</th>
                <th className="py-3.5 font-semibold">Date</th>
                <th className="py-3.5 font-semibold">Items</th>
                <th className="py-3.5 text-right font-semibold">Amount</th>
                <th className="py-3.5 text-center font-semibold">Payment</th>
                <th className="py-3.5 text-center font-semibold">Status</th>
                <th className="py-3.5 pr-6 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF] bg-white">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-[#596054]">
                    <Receipt className="mx-auto h-8 w-8 text-[#596054]/50 mb-2" />
                    No sales recorded yet.
                  </td>
                </tr>
              ) : (
                filteredSales.map(sale => (
                  <tr key={sale.id} className="hover:bg-[#F1F3EB]/60 transition-colors">
                    <td className="py-3 pl-6 font-mono tabular-nums font-bold text-[#464F82]">
                      {sale.invoice_number}
                    </td>
                    <td className="py-3 font-semibold text-[#242820]">
                      {sale.customer_name}
                    </td>
                    <td className="py-3 text-[#596054] tabular-nums">
                      {formatDate(sale.sale_date, settings.timezone)}
                    </td>
                    <td className="py-3 text-[#596054] tabular-nums">
                      {sale.items.length} {sale.items.length === 1 ? 'item' : 'items'}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-bold text-[#242820]">
                      {formatCurrency(sale.total_amount)}
                    </td>
                    <td className="py-3 text-center">
                      <span className="rounded-md bg-[#E8F0DE] border border-[#E5E9DF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#242820]">
                        {sale.payment_method}
                      </span>
                    </td>
                    <td className="py-3 text-center">
                      <StatusBadge status={sale.status} size="sm" />
                    </td>
                    <td className="py-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(sale)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#242820] bg-[#E8F0DE] hover:bg-[#A3CC68] transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View / Print</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InvoiceModal
        sale={selectedInvoice}
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
      />
    </div>
  );
};
