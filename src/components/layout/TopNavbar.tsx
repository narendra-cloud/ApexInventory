import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Bell,
  RotateCw,
  ShoppingCart,
  Database,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';
import { showToast } from '../common/Toast';

interface TopNavbarProps {
  onToggleMobileSidebar: () => void;
  onNavigate: (page: string) => void;
  onSearchFocus?: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  onToggleMobileSidebar,
  onNavigate,
}) => {
  const { user, logout } = useAuth();
  const {
    products,
    syncStatus,
    pendingSyncCount,
    lastSyncError,
    syncFromSupabase,
    retryPendingSync,
    setIsSupabaseModalOpen,
  } = useInventory();

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // Close popovers on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const lowStockProducts = products.filter(p => p.quantity <= p.reorder_level);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (pendingSyncCount > 0) {
        const retryRes = await retryPendingSync();
        const pullOk = await syncFromSupabase();
        if (retryRes.failed === 0 && pullOk) {
          showToast(
            'Cloud Sync Complete',
            'success',
            `${retryRes.synced} queued change(s) synced and inventory refreshed from Supabase.`
          );
        } else {
          showToast(
            'Cloud Sync Incomplete',
            'warning',
            lastSyncError || `${retryRes.failed} change(s) still queued for retry.`
          );
        }
      } else {
        const ok = await syncFromSupabase();
        if (ok) {
          showToast('Data Synced', 'success', 'Inventory and sales records refreshed from Supabase.');
        } else {
          showToast(
            'Cloud Sync Issue',
            'warning',
            lastSyncError || 'Could not refresh all tables from Supabase.'
          );
        }
      }
    } catch (err: unknown) {
      showToast(
        'Refresh Failed',
        'error',
        err instanceof Error ? err.message : 'Unable to refresh data from Supabase.'
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const syncLabel =
    pendingSyncCount > 0
      ? `${pendingSyncCount} Pending`
      : syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'error'
      ? 'Sync Error'
      : syncStatus === 'synced'
      ? 'Synced'
      : 'Supabase';

  const syncDotClass =
    pendingSyncCount > 0
      ? 'bg-[#8F5808]'
      : syncStatus === 'error'
      ? 'bg-[#9E3535]'
      : syncStatus === 'synced'
      ? 'bg-[#2E5918]'
      : 'bg-[#596054]';

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-[#E5E9DF] bg-white/95 px-4 backdrop-blur sm:px-6">
      {/* Left side: Mobile Toggle & Quick Action */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          aria-label="Toggle navigation sidebar"
          className="rounded-xl p-2 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] lg:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('new-sale')}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-3 py-1.5 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#93BE58] transition-colors cursor-pointer"
        >
          <ShoppingCart className="h-3.5 w-3.5 text-[#242820]" />
          <span>New Sale (POS)</span>
        </button>
      </div>

      {/* Right side: Action icons */}
      <div className="flex items-center gap-2">
        {/* Supabase Cloud Database Status & Migration Button */}
        <button
          type="button"
          onClick={() => setIsSupabaseModalOpen(true)}
          title={lastSyncError || 'Supabase Cloud Database Status & Migration'}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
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
          <span className="hidden sm:inline">{syncLabel}</span>
          <span className={`h-2 w-2 rounded-full ${syncDotClass}`} />
        </button>

        {/* Refresh button */}
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={isRefreshing}
          title="Refresh & Sync Data from Supabase"
          aria-label="Refresh inventory data"
          className="rounded-xl p-2 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] transition-colors cursor-pointer disabled:opacity-60"
        >
          <RotateCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#2E5918]' : ''}`} />
        </button>

        {/* Notifications Dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
            aria-label={`Stock alerts (${lowStockProducts.length})`}
            aria-expanded={isNotificationsOpen}
            className="relative rounded-xl p-2 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] transition-colors cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {lowStockProducts.length > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#9E3535] ring-2 ring-white"
              />
            )}
          </button>

          {isNotificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#E5E9DF] bg-white shadow-xl p-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-[#E5E9DF] pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-[#8F5808]" />
                  <h4 className="text-sm font-bold text-[#242820]">
                    Stock Alerts ({lowStockProducts.length})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsNotificationsOpen(false);
                    onNavigate('products');
                  }}
                  className="text-xs font-semibold text-[#242820] hover:underline cursor-pointer"
                >
                  View Inventory
                </button>
              </div>

              <div className="mt-3 max-h-64 overflow-y-auto space-y-2">
                {lowStockProducts.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#596054]">
                    <CheckCircle className="h-6 w-6 text-[#2E5918] mx-auto mb-1.5" />
                    All inventory items are healthy and above reorder levels.
                  </div>
                ) : (
                  lowStockProducts.map(prod => (
                    <button
                      type="button"
                      key={prod.id}
                      onClick={() => {
                        setIsNotificationsOpen(false);
                        onNavigate('products');
                      }}
                      className="w-full text-left cursor-pointer rounded-xl border border-[#E5E9DF] p-2.5 transition-colors hover:bg-[#F1F3EB]"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-[#242820] truncate">
                          {prod.name}
                        </p>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            prod.quantity <= 5
                              ? 'bg-[#E97979]/20 text-[#9E3535]'
                              : 'bg-[#F2B85B]/25 text-[#8F5808]'
                          }`}
                        >
                          {prod.quantity} left
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#596054]">
                        SKU: {prod.sku} &bull; Reorder threshold: {prod.reorder_level}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            aria-label="Open account menu"
            aria-expanded={isProfileOpen}
            className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-[#E8F0DE] transition-colors cursor-pointer"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#A3CC68] text-xs font-bold text-[#242820] shadow-2xs">
              {user?.name?.charAt(0) || 'U'}
            </div>
            <div className="hidden text-left sm:block">
              <p className="text-xs font-bold text-[#242820] leading-tight">
                {user?.name || 'User'}
              </p>
              <p className="text-[10px] font-semibold text-[#4B7A2C]">
                Authenticated
              </p>
            </div>
          </button>

          {isProfileOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#E5E9DF] bg-white py-2 shadow-xl text-xs font-medium animate-in fade-in zoom-in-95">
              <div className="px-4 py-2.5 border-b border-[#E5E9DF] space-y-1">
                <p className="font-bold text-[#242820] truncate">{user?.name}</p>
                <p className="text-[#596054] truncate">{user?.email}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(false);
                  onNavigate('settings');
                }}
                className="flex w-full items-center gap-2 px-4 py-2 text-[#242820] hover:bg-[#E8F0DE] cursor-pointer"
              >
                Settings &amp; Preferences
              </button>

              <div className="my-1 border-t border-[#E5E9DF]" />

              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(false);
                  void logout();
                }}
                className="flex w-full items-center gap-2 px-4 py-2 text-[#9E3535] hover:bg-[#E97979]/15 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
