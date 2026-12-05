import React from 'react';
import { Modal } from '../common/Modal';
import { Sale } from '../../types';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import {
  Printer,
  Download,
  CheckCircle,
  Store,
  Mail,
  Phone,
  MapPin,
  AlertTriangle,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { evaluateSettingsReadiness } from '../../utils/analytics';

interface InvoiceModalProps {
  sale: Sale | null;
  isOpen: boolean;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ sale, isOpen, onClose }) => {
  const { settings } = useInventory();

  if (!sale) return null;

  const readiness = evaluateSettingsReadiness(settings);
  const appliedTaxPct =
    typeof sale.tax_percentage_applied === 'number'
      ? sale.tax_percentage_applied
      : settings.tax_percentage;
  const taxRateLabel =
    typeof appliedTaxPct === 'number' && Number.isFinite(appliedTaxPct)
      ? `${appliedTaxPct}%`
      : 'Unconfigured';
  const formattedSaleDate = formatDateTime(sale.sale_date, settings.timezone);

  const handlePrint = () => {
    if (!readiness.isInvoiceReady) return;
    window.print();
  };

  const handleDownloadText = () => {
    if (!readiness.isInvoiceReady) return;
    const textContent = `
============================================================
              ${settings.business_name}
        ${settings.address}
        Phone: ${settings.phone} | Email: ${settings.email}
============================================================
INVOICE: ${sale.invoice_number}
DATE: ${formattedSaleDate}
CUSTOMER: ${sale.customer_name} ${sale.customer_phone ? `(${sale.customer_phone})` : ''}
PAYMENT METHOD: ${sale.payment_method}
STATUS: ${sale.status}
------------------------------------------------------------
ITEMS:
${sale.items
  .map(
    it =>
      `• ${it.product_name.padEnd(35)} x${it.quantity}  @ ${formatCurrency(it.unit_price)} = ${formatCurrency(it.total_price)}`
  )
  .join('\n')}
------------------------------------------------------------
SUBTOTAL:   ${formatCurrency(sale.subtotal)}
DISCOUNT:  -${formatCurrency(sale.discount)}
TAX (${taxRateLabel}):  +${formatCurrency(sale.tax)}
TOTAL AMOUNT: ${formatCurrency(sale.total_amount)}
============================================================
Thank you for your business! Please retain this invoice for your records.
`;
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sale.invoice_number}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Tax Invoice Preview" maxWidth="2xl">
      <div className="printable-invoice font-sans text-[#242820]">
        {!readiness.isInvoiceReady && (
          <div className="mb-4 rounded-xl border border-[#F2B85B]/60 bg-[#F2B85B]/15 p-3 text-xs text-[#242820] flex items-start gap-2 print:hidden">
            <AlertTriangle className="h-4 w-4 text-[#9A6310] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Official Invoice Printing Disabled — Store Setup Incomplete</p>
              <p className="text-[#596054] mt-0.5">
                Configure missing Settings before printing or exporting official tax invoices:{' '}
                {readiness.missingFields.join(', ')}.
              </p>
            </div>
          </div>
        )}

        {/* Printable Header */}
        <div className="border-b border-[#E5E9DF] pb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[#242820] font-bold text-xl">
                <Store className="h-6 w-6 text-[#4B7A2C]" />
                <span>{settings.business_name || 'Business Name Not Configured'}</span>
              </div>
              <div className="mt-1 text-xs text-[#596054] space-y-0.5">
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3 w-3 shrink-0" />{' '}
                  {settings.address || 'Registered address not configured'}
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone className="h-3 w-3 shrink-0" />{' '}
                  {settings.phone || 'Phone not set'} &nbsp;|&nbsp;{' '}
                  <Mail className="h-3 w-3 shrink-0" /> {settings.email || 'Email not set'}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <span className="inline-block rounded-md bg-[#E8F0DE] border border-[#E5E9DF] px-3 py-1 text-xs font-bold tracking-wider text-[#242820] uppercase">
                TAX INVOICE
              </span>
              <h4 className="mt-2 text-lg font-mono font-bold text-[#242820] tabular-nums">
                {sale.invoice_number}
              </h4>
              <p className="text-xs text-[#596054] tabular-nums">{formattedSaleDate}</p>
            </div>
          </div>
        </div>

        {/* Bill To & Payment Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-xs border border-[#E5E9DF] bg-[#F1F3EB]/70 p-4 rounded-xl mt-4">
          <div>
            <p className="font-semibold text-[#596054] uppercase tracking-wider mb-1">
              Billed To:
            </p>
            <p className="font-bold text-sm text-[#242820]">{sale.customer_name}</p>
            {sale.customer_phone && <p className="text-[#596054]">Tel: {sale.customer_phone}</p>}
            {sale.customer_email && <p className="text-[#596054]">Email: {sale.customer_email}</p>}
          </div>

          <div className="sm:text-right">
            <p className="font-semibold text-[#596054] uppercase tracking-wider mb-1">
              Payment Details:
            </p>
            <div className="space-y-0.5">
              <p>
                <span className="text-[#596054]">Method:</span>{' '}
                <strong className="text-[#242820]">{sale.payment_method}</strong>
              </p>
              <p>
                <span className="text-[#596054]">Status:</span>{' '}
                <span className="font-semibold text-[#2E5918]">{sale.status}</span>
              </p>
              <p>
                <span className="text-[#596054]">Served By:</span>{' '}
                <span className="text-[#242820]">{sale.user_name || 'Authenticated User'}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Table of items */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-[#E5E9DF]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#E8F0DE] text-[#242820]">
              <tr className="border-b border-[#E5E9DF] font-semibold">
                <th className="py-3 pl-3">#</th>
                <th className="py-3">Item Description</th>
                <th className="py-3 text-center">Qty</th>
                <th className="py-3 text-right">Unit Price</th>
                <th className="py-3 pr-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF] bg-white">
              {sale.items.map((it, idx) => (
                <tr key={it.id} className="hover:bg-[#F1F3EB]/50">
                  <td className="py-3 pl-3 text-[#596054] tabular-nums">{idx + 1}</td>
                  <td className="py-3 font-medium text-[#242820]">{it.product_name}</td>
                  <td className="py-3 text-center font-mono tabular-nums text-[#242820]">
                    {it.quantity}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-[#596054]">
                    {formatCurrency(it.unit_price)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-[#242820]">
                    {formatCurrency(it.total_price)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Total calculation panel */}
        <div className="mt-6 border-t border-[#E5E9DF] pt-4">
          <div className="flex justify-end">
            <div className="w-full sm:w-64 space-y-2 text-xs">
              <div className="flex justify-between text-[#596054]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-[#242820]">
                  {formatCurrency(sale.subtotal)}
                </span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between text-[#2E5918]">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(sale.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#596054]">
                <span>Tax / GST ({taxRateLabel})</span>
                <span className="font-mono tabular-nums text-[#242820]">
                  +{formatCurrency(sale.tax)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E5E9DF] pt-2 text-sm font-bold text-[#242820]">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums text-[#242820]">
                  {formatCurrency(sale.total_amount)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Note */}
        <div className="mt-8 rounded-xl bg-[#EDF0E7] border border-[#E5E9DF] p-4 text-center text-xs text-[#596054]">
          <p className="flex items-center justify-center gap-1 font-medium text-[#242820]">
            <CheckCircle className="h-3.5 w-3.5 text-[#4B7A2C]" />
            Thank you for your business! Please retain this invoice for your records.
          </p>
          <p className="mt-1">
            For support or order inquiries, quote invoice reference {sale.invoice_number}.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap justify-end gap-3 print:hidden">
          <button
            type="button"
            disabled={!readiness.isInvoiceReady}
            onClick={handleDownloadText}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2.5 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="h-4 w-4" /> Download Summary
          </button>
          <button
            type="button"
            disabled={!readiness.isInvoiceReady}
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-5 py-2.5 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="h-4 w-4" /> Print Tax Invoice
          </button>
        </div>
      </div>
    </Modal>
  );
};
