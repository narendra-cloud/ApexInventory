import React, { useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ShoppingCart,
  History,
  Users,
  Building2,
  BarChart3,
  BrainCircuit,
  FileText,
  Settings,
  LogOut,
  ChevronDown,
  X,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';

interface SidebarProps {
  currentPage: string;
  setCurrentPage: (page: string) => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPage,
  setCurrentPage,
  isMobileOpen,
  setIsMobileOpen,
}) => {
  const { user, logout } = useAuth();
  const { products } = useInventory();

  // Sub-accordions for Inventory and Sales
  const [isInventoryOpen, setIsInventoryOpen] = useState(
    currentPage === 'products' || currentPage === 'categories'
  );
  const [isSalesOpen, setIsSalesOpen] = useState(
    currentPage === 'new-sale' || currentPage === 'sales-history'
  );

  const lowStockCount = products.filter(p => p.quantity <= p.reorder_level).length;

  const navigateTo = (page: string) => {
    setCurrentPage(page);
    setIsMobileOpen(false);
  };

  const isLinkActive = (page: string) => currentPage === page;

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#242820]/30 backdrop-blur-xs lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Main Sidebar Panel */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-[#E5E9DF] bg-[#EDF0E7] transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between px-6 border-b border-[#E5E9DF]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-xs ring-1 ring-[#80BD55]/30">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-[#242820] flex items-center gap-1.5">
                ApexInventory
              </span>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#2E5918]">
                Enterprise Suite
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] lg:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1 text-sm font-semibold">
          {/* Dashboard */}
          <button
            onClick={() => navigateTo('dashboard')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('dashboard')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE] hover:text-[#242820]'
            }`}
          >
            <LayoutDashboard className={`h-4 w-4 shrink-0 ${isLinkActive('dashboard') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Dashboard</span>
          </button>

          {/* Inventory Accordion */}
          <div>
            <button
              type="button"
              aria-expanded={isInventoryOpen}
              onClick={() => setIsInventoryOpen(!isInventoryOpen)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
                currentPage === 'products' || currentPage === 'categories'
                  ? 'text-[#242820] font-bold bg-[#E8F0DE]'
                  : 'text-[#242820] hover:bg-[#E8F0DE] hover:text-[#242820]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Package className={`h-4 w-4 shrink-0 ${currentPage === 'products' || currentPage === 'categories' ? 'text-[#242820]' : 'text-[#596054]'}`} />
                <span>Inventory</span>
              </div>
              <div className="flex items-center gap-2">
                {lowStockCount > 0 && (
                  <span className="flex h-5 items-center justify-center rounded-full bg-[#E97979] px-1.5 text-[10px] font-bold text-[#242820] shadow-2xs">
                    {lowStockCount}
                  </span>
                )}
                <ChevronDown
                  className={`h-4 w-4 text-[#596054] transition-transform duration-200 ${
                    isInventoryOpen ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {isInventoryOpen && (
              <div className="mt-1 ml-4 pl-3 border-l-2 border-[#E5E9DF] space-y-1 py-1">
                <button
                  onClick={() => navigateTo('products')}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                    isLinkActive('products')
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#242820] font-medium hover:bg-[#E8F0DE]'
                  }`}
                >
                  <span>Products</span>
                  <span className={`text-[10px] font-bold ${isLinkActive('products') ? 'text-[#242820]' : 'text-[#596054]'}`}>
                    {products.length}
                  </span>
                </button>
                <button
                  onClick={() => navigateTo('categories')}
                  className={`flex w-full items-center rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                    isLinkActive('categories')
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#242820] font-medium hover:bg-[#E8F0DE]'
                  }`}
                >
                  <span>Categories</span>
                </button>
              </div>
            )}
          </div>

          {/* Sales Accordion */}
          <div>
            <button
              type="button"
              aria-expanded={isSalesOpen}
              onClick={() => setIsSalesOpen(!isSalesOpen)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
                currentPage === 'new-sale' || currentPage === 'sales-history'
                  ? 'text-[#242820] font-bold bg-[#E8F0DE]'
                  : 'text-[#242820] hover:bg-[#E8F0DE]'
              }`}
            >
              <div className="flex items-center gap-3">
                <ShoppingCart className={`h-4 w-4 shrink-0 ${currentPage === 'new-sale' || currentPage === 'sales-history' ? 'text-[#242820]' : 'text-[#596054]'}`} />
                <span>Sales</span>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#596054] transition-transform duration-200 ${
                  isSalesOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isSalesOpen && (
              <div className="mt-1 ml-4 pl-3 border-l-2 border-[#E5E9DF] space-y-1 py-1">
                <button
                  onClick={() => navigateTo('new-sale')}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                    isLinkActive('new-sale')
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#242820] font-medium hover:bg-[#E8F0DE]'
                  }`}
                >
                  <span>Create New Sale (POS)</span>
                  <span className="rounded bg-[#E8F0DE] px-1.5 py-0.5 text-[9px] font-bold text-[#242820] border border-[#A3CC68]/50">
                    Live
                  </span>
                </button>
                <button
                  onClick={() => navigateTo('sales-history')}
                  className={`flex w-full items-center rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                    isLinkActive('sales-history')
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#242820] font-medium hover:bg-[#E8F0DE]'
                  }`}
                >
                  <span>Sales History</span>
                </button>
              </div>
            )}
          </div>

          {/* Customers */}
          <button
            onClick={() => navigateTo('customers')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('customers')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <Users className={`h-4 w-4 shrink-0 ${isLinkActive('customers') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Customers</span>
          </button>

          {/* Suppliers */}
          <button
            onClick={() => navigateTo('suppliers')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('suppliers')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <Building2 className={`h-4 w-4 shrink-0 ${isLinkActive('suppliers') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Suppliers</span>
          </button>

          {/* Analytics */}
          <button
            onClick={() => navigateTo('analytics')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('analytics')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <BarChart3 className={`h-4 w-4 shrink-0 ${isLinkActive('analytics') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Analytics</span>
          </button>

          {/* Demand Forecasting (AI/DS ML Highlight) */}
          <button
            onClick={() => navigateTo('forecasting')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('forecasting')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <div className="flex items-center gap-3">
              <BrainCircuit className={`h-4 w-4 shrink-0 ${isLinkActive('forecasting') ? 'text-[#242820]' : 'text-[#80BD55]'}`} />
              <span>Demand Forecasting</span>
            </div>
            <span className="flex items-center gap-0.5 rounded-full bg-[#8B94C8] px-1.5 py-0.5 text-[9px] font-bold text-white shadow-2xs">
              <Sparkles className="h-2.5 w-2.5" /> AI
            </span>
          </button>

          {/* Invoices */}
          <button
            onClick={() => navigateTo('invoices')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('invoices')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <FileText className={`h-4 w-4 shrink-0 ${isLinkActive('invoices') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Invoices</span>
          </button>

          {/* Settings */}
          <button
            onClick={() => navigateTo('settings')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors cursor-pointer ${
              isLinkActive('settings')
                ? 'bg-[#A3CC68] text-[#242820] shadow-xs font-bold'
                : 'text-[#242820] hover:bg-[#E8F0DE]'
            }`}
          >
            <Settings className={`h-4 w-4 shrink-0 ${isLinkActive('settings') ? 'text-[#242820]' : 'text-[#596054]'}`} />
            <span>Settings</span>
          </button>
        </div>

        {/* Bottom Section: User Profile */}
        <div className="border-t border-[#E5E9DF] p-4 space-y-2">
          {/* Current User Card */}
          <div className="flex items-center justify-between rounded-xl bg-white border border-[#E5E9DF] p-2.5 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#A3CC68] font-bold text-[#242820] text-xs shrink-0 shadow-2xs">
                {user?.name?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#242820]">
                  {user?.name || 'Logged User'}
                </p>
                <p className="truncate text-[10px] font-semibold text-[#596054]">
                  {user?.email || 'Authenticated Access'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
