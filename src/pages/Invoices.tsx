import React, { useState } from 'react';
import { useInventory } from '../context/InventoryContext';
import { Sale } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { InvoiceModal } from '../components/sales/InvoiceModal';
import { Eye, Search, FileText } from 'lucide-react';

export const Invoices: React.FC = () => {
  const { sales, settings } = useInventory();
  const [search, setSearch] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<Sale | null>(null);

  const filtered = sales.filter(
    s =>
      s.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
      s.customer_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Tax Invoices Station
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Official tax invoices, receipt previews, and order billing records
          </p>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
        <input
          type="text"
          aria-label="Search invoices by invoice number or customer name"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by invoice number or customer name..."
          className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
        />
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm border border-[#E5E9DF]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E9DF] bg-[#E8F0DE] text-[#242820]">
                <th className="py-3.5 pl-6 font-semibold">Invoice No.</th>
                <th className="py-3.5 font-semibold">Billed Customer</th>
                <th className="py-3.5 font-semibold">Timestamp</th>
                <th className="py-3.5 text-right font-semibold">Subtotal</th>
                <th className="py-3.5 text-right font-semibold">Tax / GST</th>
                <th className="py-3.5 text-right font-semibold">Grand Total</th>
                <th className="py-3.5 text-center font-semibold">Payment</th>
                <th className="py-3.5 pr-6 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-[#596054]">
                    <FileText className="mx-auto h-8 w-8 text-[#596054]/50 mb-2" />
                    No invoices found.
                  </td>
                </tr>
              ) : (
                filtered.map(s => (
                  <tr key={s.id} className="hover:bg-[#F1F3EB]/60">
                    <td className="py-3 pl-6 font-mono tabular-nums font-bold text-[#464F82]">
                      {s.invoice_number}
                    </td>
                    <td className="py-3 font-semibold text-[#242820]">
                      {s.customer_name}
                    </td>
                    <td className="py-3 text-[#596054] tabular-nums">
                      {formatDateTime(s.sale_date, settings.timezone)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-[#596054]">
                      {formatCurrency(s.subtotal)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-[#596054]">
                      +{formatCurrency(s.tax)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-bold text-[#242820]">
                      {formatCurrency(s.total_amount)}
                    </td>
                    <td className="py-3 text-center">
                      <span className="rounded bg-[#E8F0DE] px-2 py-0.5 text-[10px] font-bold text-[#242820]">
                        {s.payment_method}
                      </span>
                    </td>
                    <td className="py-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(s)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E8F0DE]/60 px-2.5 py-1 text-xs font-semibold text-[#242820] hover:bg-[#A3CC68] transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" /> View / Print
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
