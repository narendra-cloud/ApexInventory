import React, { useState, useEffect } from 'react';
import {
  Database,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  UploadCloud,
  Check,
  X,
  ShieldCheck,
} from 'lucide-react';
import {
  SUPABASE_PROJECT_ID,
  SUPABASE_URL,
  SUPABASE_MASTER_SCHEMA_SQL,
  checkAllTablesHealth,
} from '../../services/supabase';
import { useInventory } from '../../context/InventoryContext';
import { showToast } from './Toast';

interface SupabaseStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SupabaseStatusModal: React.FC<SupabaseStatusModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    syncStatus,
    lastSyncError,
    lastSyncedAt,
    pendingSyncCount,
    retryPendingSync,
    pushAllToSupabase,
  } = useInventory();

  const [health, setHealth] = useState<{
    connected: boolean;
    tables: Record<string, boolean>;
    tableErrors: Record<string, string>;
    allTablesExist: boolean;
    missingTables: string[];
    checking: boolean;
  }>({
    connected: true,
    tables: {},
    tableErrors: {},
    allTablesExist: false,
    missingTables: [],
    checking: false,
  });

  const [isPushing, setIsPushing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const checkHealth = async () => {
    setHealth(prev => ({ ...prev, checking: true }));
    try {
      const res = await checkAllTablesHealth();
      setHealth({
        connected: res.connected,
        tables: res.tables,
        tableErrors: res.tableErrors,
        allTablesExist: res.allTablesExist,
        missingTables: res.missingTables,
        checking: false,
      });
    } catch {
      setHealth(prev => ({ ...prev, checking: false }));
    }
  };

  useEffect(() => {
    if (isOpen) {
      void checkHealth();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_MASTER_SCHEMA_SQL);
    setCopiedSql(true);
    showToast('Hardened schema reference copied to clipboard.', 'success');
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const handleRetryPending = async () => {
    setIsRetrying(true);
    try {
      const res = await retryPendingSync();
      if (res.failed === 0) {
        showToast(
          'Pending Changes Synced',
          'success',
          `${res.synced} queued change(s) synchronized to Supabase.`
        );
        void checkHealth();
      } else {
        showToast(
          'Partial Sync Failure',
          'warning',
          `${res.synced} synced, ${res.failed} still failed. ${lastSyncError || ''}`
        );
      }
    } catch (err: unknown) {
      showToast(
        'Retry Failed',
        'error',
        err instanceof Error ? err.message : 'Unable to retry pending Supabase operations.'
      );
    } finally {
      setIsRetrying(false);
    }
  };

  const handlePushAll = async () => {
    setIsPushing(true);
    try {
      const ok = await pushAllToSupabase();
      if (ok) {
        showToast('Local records synced to Supabase.', 'success');
        void checkHealth();
      } else {
        showToast(
          'Could not push to all tables. Verify that the latest Supabase migration has been applied.',
          'warning'
        );
      }
    } catch (err: unknown) {
      showToast(
        'Push Denied',
        'error',
        err instanceof Error ? err.message : 'Error syncing data with Supabase'
      );
    } finally {
      setIsPushing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#242820]/35 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-modal-title"
    >
      <div className="relative w-full max-w-2xl rounded-2xl bg-white border border-[#E5E9DF] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E9DF] flex items-center justify-between bg-[#EDF0E7]/60">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-sm">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="supabase-modal-title"
                className="text-base font-bold text-[#242820] flex items-center gap-2"
              >
                Supabase Backend Integration
              </h2>
              <p className="text-xs text-[#596054]">
                Project ID:{' '}
                <span className="font-mono text-[#242820] font-semibold">
                  {SUPABASE_PROJECT_ID}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Supabase status modal"
            className="rounded-lg p-1.5 text-[#596054] hover:text-[#242820] hover:bg-[#E8F0DE] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Status summary */}
          <div className="rounded-xl border border-[#E5E9DF] p-4 bg-[#F1F3EB]/70">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`relative flex h-2.5 w-2.5 rounded-full ${
                      syncStatus === 'error' || pendingSyncCount > 0
                        ? 'bg-[#9E3535]'
                        : syncStatus === 'synced'
                        ? 'bg-[#2E5918]'
                        : 'bg-[#596054]'
                    }`}
                  />
                  <span className="text-sm font-bold text-[#242820]">
                    {pendingSyncCount > 0
                      ? `${pendingSyncCount} Local Change(s) Pending Sync`
                      : syncStatus === 'synced'
                      ? 'Supabase Connected & Synced'
                      : syncStatus === 'error'
                      ? 'Supabase Sync Attention Needed'
                      : 'Supabase Connected'}
                  </span>
                </div>
                <p className="text-xs text-[#596054] mt-1">
                  Endpoint: <span className="font-mono text-[#242820]">{SUPABASE_URL}</span>
                </p>
                {lastSyncedAt && (
                  <p className="text-[11px] text-[#596054] mt-0.5">
                    Last successful sync: {new Date(lastSyncedAt).toLocaleString()}
                  </p>
                )}
                {lastSyncError && (
                  <p className="text-[11px] font-semibold text-[#9E3535] mt-1">
                    {lastSyncError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void checkHealth()}
                  disabled={health.checking}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E9DF] bg-[#E8F0DE] text-xs font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${health.checking ? 'animate-spin' : ''}`} />
                  <span>Check Tables</span>
                </button>

                {(pendingSyncCount > 0 || syncStatus === 'error') && (
                  <button
                    type="button"
                    onClick={() => void handleRetryPending()}
                    disabled={isRetrying}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F2B85B]/60 bg-[#F2B85B]/20 hover:bg-[#F2B85B]/35 text-[#8F5808] text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                    <span>{isRetrying ? 'Retrying...' : 'Retry Pending Sync'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handlePushAll()}
                  disabled={isPushing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>{isPushing ? 'Syncing...' : 'Push All Data'}</span>
                </button>
              </div>
            </div>

            {/* Table Health Badges */}
            <div className="mt-4 pt-3 border-t border-[#E5E9DF]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#596054] mb-2">
                Authenticated Access &amp; Table Status
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { key: 'products', label: 'Products (Inventory)' },
                  { key: 'sales', label: 'Sales (POS)' },
                  { key: 'stock_movements', label: 'Stock Movements' },
                  { key: 'categories', label: 'Categories' },
                  { key: 'customers', label: 'Customers' },
                  { key: 'suppliers', label: 'Suppliers' },
                  { key: 'business_settings', label: 'Business Settings' },
                ].map(tbl => {
                  const exists = health.tables[tbl.key];
                  const tableError = health.tableErrors[tbl.key];
                  return (
                    <div
                      key={tbl.key}
                      title={tableError || (exists ? 'Table readable with current session' : undefined)}
                      className={`p-2 rounded-lg border text-xs flex flex-col justify-between ${
                        exists
                          ? 'border-[#80BD55]/40 bg-[#E8F0DE] text-[#242820]'
                          : 'border-[#F2B85B]/50 bg-[#F2B85B]/15 text-[#242820]'
                      }`}
                    >
                      <span className="font-semibold truncate">{tbl.label}</span>
                      <span className="text-[10px] font-bold mt-1 flex items-center gap-1">
                        {exists ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-[#2E5918]" />
                            Accessible
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-3 w-3 text-[#8F5808]" />
                            Restricted / Pending
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Migration Guide Notice */}
          <div className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE]/60 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-[#242820] uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2E5918]" />
                  Unified Authenticated RLS &amp; Schema Setup
                </h3>
                <p className="text-xs text-[#596054] mt-1">
                  Apply{' '}
                  <code className="font-mono text-[#242820] font-semibold">
                    database/migrations/001_security_integrity_and_atomic_sales.sql
                  </code>{' '}
                  (and{' '}
                  <code className="font-mono text-[#242820] font-semibold">
                    database/migrations/003_remove_role_management.sql
                  </code>{' '}
                  if upgrading an existing database) in the Supabase SQL Editor to enforce authenticated-only access and atomic POS checkout.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopySql}
                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] text-xs font-bold shadow-xs cursor-pointer"
              >
                {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedSql ? 'Copied' : 'Copy Reference'}</span>
              </button>
            </div>

            <div className="relative">
              <pre className="p-3 rounded-xl bg-[#F1F3EB] text-[#242820] font-mono text-[11px] overflow-x-auto max-h-40 border border-[#E5E9DF] leading-relaxed">
                {SUPABASE_MASTER_SCHEMA_SQL}
              </pre>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5E9DF] flex items-center justify-between bg-[#EDF0E7]/60">
          <span className="text-xs text-[#596054]">
            Enforces default-deny anonymous access, authenticated-only RLS, and atomic server checkout.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#E8F0DE] hover:bg-[#DCE8CE] border border-[#E5E9DF] text-[#242820] font-semibold text-xs transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
