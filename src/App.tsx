import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { InventoryProvider } from './context/InventoryContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopNavbar } from './components/layout/TopNavbar';
import { ToastContainer } from './components/common/Toast';

import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Products } from './pages/Products';
import { Categories } from './pages/Categories';
import { NewSale } from './pages/NewSale';
import { SalesHistory } from './pages/SalesHistory';
import { Customers } from './pages/Customers';
import { Suppliers } from './pages/Suppliers';
import { Analytics } from './pages/Analytics';
import { DemandForecasting } from './pages/DemandForecasting';
import { Invoices } from './pages/Invoices';
import { SettingsPage } from './pages/Settings';

const MainAppContent: React.FC = () => {
  const { isAuthenticated, isAuthLoading } = useAuth();
  const [currentPage, setCurrentPage] = useState<string>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [selectedForecastProductId, setSelectedForecastProductId] = useState<number | undefined>(undefined);

  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F3EB] text-[#242820]">
        <div className="flex flex-col items-center gap-3 text-xs">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A3CC68] border-t-transparent" />
          <p className="text-[#596054] font-medium">Verifying authentication session...</p>
        </div>
      </div>
    );
  }

  // If not authenticated, show login page
  if (!isAuthenticated) {
    return <Login onSuccess={() => setCurrentPage('dashboard')} />;
  }

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={setCurrentPage} />;
      case 'products':
        return (
          <Products
            onNavigate={setCurrentPage}
            onNavigateToForecast={productId => {
              setSelectedForecastProductId(productId);
              setCurrentPage('forecasting');
            }}
          />
        );
      case 'categories':
        return <Categories />;
      case 'new-sale':
        return <NewSale onNavigate={setCurrentPage} />;
      case 'sales-history':
        return <SalesHistory />;
      case 'customers':
        return <Customers onNavigate={setCurrentPage} />;
      case 'suppliers':
        return <Suppliers />;
      case 'analytics':
        return <Analytics />;
      case 'forecasting':
        return (
          <DemandForecasting
            initialProductId={selectedForecastProductId}
          />
        );
      case 'invoices':
        return <Invoices />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <Dashboard onNavigate={setCurrentPage} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F1F3EB] text-[#242820] font-sans">
      {/* 6. Responsive Sidebar */}
      <Sidebar
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        isMobileOpen={isMobileSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      {/* Main Container Shell */}
      <div className="flex flex-1 flex-col min-w-0">
        <TopNavbar
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
          onNavigate={setCurrentPage}
        />

        {/* Dynamic Main Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {renderCurrentPage()}
        </main>
      </div>
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <InventoryProvider>
        <MainAppContent />
        <ToastContainer />
      </InventoryProvider>
    </AuthProvider>
  );
}

export default App;
