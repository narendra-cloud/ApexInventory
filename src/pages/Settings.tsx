import React, { useEffect, useState } from 'react';
import {
  Building2,
  DollarSign,
  Bell,
  RotateCcw,
  Save,
  Database,
  UploadCloud,
  Globe,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';
import { SUPABASE_PROJECT_ID, SUPABASE_URL } from '../services/supabase';
import { DEFAULT_BUSINESS_TIMEZONE } from '../utils/formatters';
import { evaluateSettingsReadiness } from '../utils/analytics';

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'India Standard Time (Asia/Kolkata, UTC+05:30)' },
  { value: 'UTC', label: 'Coordinated Universal Time (UTC)' },
  { value: 'America/New_York', label: 'US Eastern Time (America/New_York)' },
  { value: 'America/Chicago', label: 'US Central Time (America/Chicago)' },
  { value: 'America/Los_Angeles', label: 'US Pacific Time (America/Los_Angeles)' },
  { value: 'Europe/London', label: 'UK Time (Europe/London)' },
  { value: 'Europe/Berlin', label: 'Central European Time (Europe/Berlin)' },
  { value: 'Asia/Dubai', label: 'Gulf Standard Time (Asia/Dubai, UTC+04:00)' },
  { value: 'Asia/Singapore', label: 'Singapore Time (Asia/Singapore, UTC+08:00)' },
  { value: 'Asia/Tokyo', label: 'Japan Standard Time (Asia/Tokyo, UTC+09:00)' },
  { value: 'Australia/Sydney', label: 'Australian Eastern Time (Australia/Sydney)' },
];

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    clearLocalCache,
    setIsSupabaseModalOpen,
    pushAllToSupabase,
    syncStatus,
    pendingSyncCount,
  } = useInventory();

  const [formData, setFormData] = useState({ ...settings });
  const [taxInput, setTaxInput] = useState<string>(
    settings.tax_percentage !== null && settings.tax_percentage !== undefined
      ? String(settings.tax_percentage)
      : ''
  );
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPushing, setIsPushing] = useState(false);

  useEffect(() => {
    setFormData({ ...settings });
    setTaxInput(
      settings.tax_percentage !== null && settings.tax_percentage !== undefined
        ? String(settings.tax_percentage)
        : ''
    );
  }, [settings]);

  const parsedTaxDraft =
    taxInput.trim() === ''
      ? null
      : Number.isFinite(Number(taxInput.trim()))
      ? Number(taxInput.trim())
      : null;

  const readiness = evaluateSettingsReadiness({
    ...formData,
    tax_percentage: parsedTaxDraft,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedTax = taxInput.trim();
    if (trimmedTax === '') {
      showToast(
        'Tax Rate Required',
        'error',
        'Enter a valid Tax / GST percentage between 0 and 30 (use 0 for tax-exempt items).'
      );
      return;
    }

    const numericTax = Number(trimmedTax);
    if (!Number.isFinite(numericTax) || numericTax < 0 || numericTax > 30) {
      showToast(
        'Invalid Tax Rate',
        'error',
        'Tax / GST percentage must be a number between 0% and 30%.'
      );
      return;
    }

    setIsSaving(true);
    try {
      const outcome = await updateSettings({
        business_name: formData.business_name.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        address: formData.address.trim(),
        tax_percentage: Math.round(numericTax * 100) / 100,
        currency: formData.currency || 'INR',
        timezone: formData.timezone || DEFAULT_BUSINESS_TIMEZONE,
        enable_low_stock_alerts: formData.enable_low_stock_alerts,
        enable_forecast_warnings: formData.enable_forecast_warnings,
      });
      if (outcome.synced) {
        showToast(
          'Settings Saved & Synced',
          'success',
          'Business metadata, tax rate, and timezone preferences synced to Supabase.'
        );
      } else {
        showToast(
          'Saved Locally — Cloud Sync Pending',
          'warning',
          outcome.syncError || 'Saved in this browser and queued for Supabase retry.'
        );
      }
    } catch (err: unknown) {
      showToast(
        'Could Not Save Settings',
        'error',
        err instanceof Error ? err.message : 'Database policy denied settings update.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearData = () => {
    try {
      clearLocalCache();
      showToast(
        'Local Browser Cache Cleared',
        'info',
        'Locally cached products, sales, customers, suppliers, and categories have been cleared.'
      );
    } catch (err: unknown) {
      showToast(
        'Action Denied',
        'error',
        err instanceof Error ? err.message : 'Could not clear local cache.'
      );
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
          System &amp; Business Settings
        </h1>
        <p className="mt-1 text-xs text-[#596054]">
          Configure billing metadata, tax rate, business timezone, and alert preferences
        </p>
      </div>

      {/* Readiness Banner */}
      {readiness.isInvoiceReady ? (
        <div className="rounded-xl border border-[#80BD55]/40 bg-[#E8F0DE]/70 px-4 py-3 text-xs text-[#242820] flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 text-[#2E5918] shrink-0" />
          <span>
            <strong>POS &amp; Invoicing Ready:</strong> Store identity and tax configuration ({parsedTaxDraft}%) are valid for checkout and tax invoices.
          </span>
        </div>
      ) : (
        <div className="rounded-xl border border-[#F2B85B]/60 bg-[#F2B85B]/15 px-4 py-3 text-xs text-[#242820] flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-[#8F5808] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              Business Profile &amp; Tax Required for Invoices
            </p>
            <p className="text-[#596054] mt-0.5">
              Required before issuing POS invoices: {readiness.missingFields.join(', ')}. Fill in these fields and click Save System Settings.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 text-xs">
        {/* Business Information Card */}
        <div className="rounded-2xl border border-[#E5E9DF] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5E9DF] pb-3">
            <Building2 className="h-4 w-4 text-[#464F82]" />
            <h2 className="text-sm font-bold text-[#242820]">
              Business Information (Appears on Tax Invoices)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-business-name" className="font-semibold text-[#242820] block mb-1">
                Company / Store Name *
              </label>
              <input
                id="settings-business-name"
                type="text"
                required
                placeholder="Enter your registered store or company name"
                value={formData.business_name}
                onChange={e => setFormData({ ...formData, business_name: e.target.value })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="settings-phone" className="font-semibold text-[#242820] block mb-1">
                Customer Support Phone *
              </label>
              <input
                id="settings-phone"
                type="text"
                required
                placeholder="Enter business phone number"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="settings-email" className="font-semibold text-[#242820] block mb-1">
                Official Billing Email *
              </label>
              <input
                id="settings-email"
                type="email"
                required
                placeholder="billing@yourcompany.com"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="settings-currency" className="font-semibold text-[#242820] block mb-1">
                Currency Format
              </label>
              <input
                id="settings-currency"
                type="text"
                disabled
                value="₹ INR (Indian Rupee)"
                className="w-full rounded-xl border border-[#E5E9DF] bg-[#F1F3EB] p-2.5 text-[#596054]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="settings-address" className="font-semibold text-[#242820] block mb-1">
                Registered Business Address *
              </label>
              <textarea
                id="settings-address"
                rows={2}
                required
                placeholder="Enter street address, city, state, and postal code"
                value={formData.address}
                onChange={e => setFormData({ ...formData, address: e.target.value })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Taxation & Timezone Settings */}
        <div className="rounded-2xl border border-[#E5E9DF] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5E9DF] pb-3">
            <DollarSign className="h-4 w-4 text-[#2E5918]" />
            <h2 className="text-sm font-bold text-[#242820]">
              Taxation &amp; Store Calendar Timezone
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-tax" className="font-semibold text-[#242820] block mb-1">
                Tax / GST Rate (%) *
              </label>
              <input
                id="settings-tax"
                type="number"
                min="0"
                max="30"
                step="0.01"
                placeholder="e.g. 0, 5, 12, or 18"
                value={taxInput}
                onChange={e => setTaxInput(e.target.value)}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono tabular-nums text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#596054]">
                Enter an explicit rate from 0% to 30% (enter 0 for tax-exempt billing). Required before completing POS sales.
              </p>
            </div>

            <div>
              <label htmlFor="settings-timezone" className="font-semibold text-[#242820] block mb-1 flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-[#464F82]" />
                <span>Business Timezone</span>
              </label>
              <select
                id="settings-timezone"
                value={formData.timezone || DEFAULT_BUSINESS_TIMEZONE}
                onChange={e => setFormData({ ...formData, timezone: e.target.value })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] focus:border-[#A3CC68] focus:outline-none"
              >
                {TIMEZONE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#596054]">
                Controls Today/Yesterday metrics, monthly rollups, invoice dates, and CSV export timestamps.
              </p>
            </div>
          </div>
        </div>

        {/* Notifications & Warnings */}
        <div className="rounded-2xl border border-[#E5E9DF] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E5E9DF] pb-3">
            <Bell className="h-4 w-4 text-[#464F82]" />
            <h2 className="text-sm font-bold text-[#242820]">Alert Preferences</h2>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.enable_low_stock_alerts}
                onChange={e =>
                  setFormData({ ...formData, enable_low_stock_alerts: e.target.checked })
                }
                className="h-4 w-4 rounded border-[#E5E9DF] accent-[#80BD55]"
              />
              <div>
                <p className="font-bold text-[#242820]">Enable Low-Stock Navbar Notifications</p>
                <p className="text-[11px] text-[#596054]">
                  Trigger banner warnings when quantities drop below minimum reorder levels
                </p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.enable_forecast_warnings}
                onChange={e =>
                  setFormData({ ...formData, enable_forecast_warnings: e.target.checked })
                }
                className="h-4 w-4 rounded border-[#E5E9DF] accent-[#80BD55]"
              />
              <div>
                <p className="font-bold text-[#242820]">Enable Demand Shortage Warnings</p>
                <p className="text-[11px] text-[#596054]">
                  Flag inventory when 7-day projected sales velocity exceeds warehouse stock
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Supabase Cloud Database Integration Settings Card */}
        <div className="rounded-2xl border border-[#E5E9DF] bg-[#EDF0E7] p-6 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-xs">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#242820] flex flex-wrap items-center gap-2">
                  Supabase Backend Integration
                  <span
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                      syncStatus === 'error' || pendingSyncCount > 0
                        ? 'bg-[#E97979]/15 text-[#9E3535] border-[#E97979]/40'
                        : syncStatus === 'synced'
                        ? 'bg-[#80BD55]/20 text-[#2E5918] border-[#80BD55]/40'
                        : 'bg-[#E8F0DE] text-[#596054] border-[#E5E9DF]'
                    }`}
                  >
                    {pendingSyncCount > 0
                      ? `${pendingSyncCount} Pending`
                      : syncStatus === 'synced'
                      ? 'Synced'
                      : syncStatus === 'syncing'
                      ? 'Syncing...'
                      : syncStatus === 'error'
                      ? 'Sync Issue'
                      : 'Ready'}
                  </span>
                </h2>
                <p className="text-xs text-[#596054]">
                  Project: <span className="font-mono text-[#464F82] font-semibold">{SUPABASE_PROJECT_ID}</span> &bull; URL:{' '}
                  <span className="font-mono text-[#242820] text-[11px]">{SUPABASE_URL}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSupabaseModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-3.5 py-2 text-xs font-bold text-[#242820] shadow-xs hover:bg-[#93BE58] transition cursor-pointer"
              >
                <Database className="h-3.5 w-3.5" />
                <span>Manage Schema &amp; Tables</span>
              </button>

              <button
                type="button"
                disabled={isPushing}
                onClick={async () => {
                  setIsPushing(true);
                  try {
                    showToast('Syncing with Supabase...', 'info');
                    const ok = await pushAllToSupabase();
                    if (ok) {
                      showToast('Local data pushed to Supabase.', 'success');
                    } else {
                      showToast(
                        'Ensure the hardened SQL migration has been tested and applied in Supabase first.',
                        'warning'
                      );
                    }
                  } catch (err: unknown) {
                    showToast(
                      'Cloud Push Denied',
                      'error',
                      err instanceof Error ? err.message : 'Unable to push local records to Supabase.'
                    );
                  } finally {
                    setIsPushing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-2 text-xs font-bold text-[#242820] hover:bg-[#DCE8CE] shadow-xs transition cursor-pointer disabled:opacity-60"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>{isPushing ? 'Pushing...' : 'Push All to Cloud'}</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-[#596054] leading-relaxed">
            Authenticated modifications to <strong className="text-[#242820]">Products</strong>,{' '}
            <strong className="text-[#242820]">Sales (POS)</strong>,{' '}
            <strong className="text-[#242820]">Stock Movements</strong>, and{' '}
            <strong className="text-[#242820]">Customers</strong> sync to Supabase PostgreSQL under Row Level Security. Click &ldquo;Manage Schema &amp; Tables&rdquo; to inspect table readiness or review the hardened SQL migration.
          </p>
        </div>

        {/* Submit Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <button
            type="button"
            onClick={() => setIsResetConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E97979]/50 bg-[#E97979]/10 px-3.5 py-2 font-semibold text-[#9E3535] hover:bg-[#E97979]/20 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Clear Local Cache Data</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#A3CC68] px-6 py-2.5 text-xs font-bold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Saving...' : 'Save System Settings'}</span>
          </button>
        </div>
      </form>

      <ConfirmDialog
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        onConfirm={handleClearData}
        title="Clear Local Browser Cache"
        message="This removes locally cached products, categories, suppliers, customers, and sales from this browser without deleting Supabase database rows."
        confirmLabel="Clear Local Cache"
      />
    </div>
  );
};
