import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from 'react';
import {
  Product,
  Category,
  Supplier,
  Customer,
  Sale,
  SaleStatus,
  StockMovement,
  BusinessSettings,
  PaymentMethod,
} from '../types';
import { firebaseService } from '../services/firebaseService';
import { storageService } from '../services/storage';
import { useAuth } from './AuthContext';
import { sanitizeImageUrl, validateAuthoritativeSale } from '../utils/saleValidation';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudMutationOutcome<T> {
  data: T;
  synced: boolean;
  syncError?: string;
}

interface CreateSaleParams {
  client_request_id: string;
  customer_id: number | null;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  items: { product_id: number; quantity: number }[];
  discount: number;
  payment_method: PaymentMethod;
}

interface InventoryContextType {
  products: Product[];
  categories: Category[];
  suppliers: Supplier[];
  customers: Customer[];
  sales: Sale[];
  stockMovements: StockMovement[];
  settings: BusinessSettings;
  syncStatus: CloudSyncStatus;
  lastSyncError: string | null;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  refreshAll: () => void;
  isSupabaseModalOpen: boolean;
  setIsSupabaseModalOpen: (open: boolean) => void;
  syncFromSupabase: () => Promise<boolean>;
  retryPendingSync: () => Promise<{ synced: number; failed: number }>;
  pushAllToSupabase: () => Promise<boolean>;
  createProduct: (
    data: Omit<Product, 'id' | 'created_at' | 'status'>
  ) => Promise<CloudMutationOutcome<Product>>;
  updateProduct: (
    id: number,
    data: Partial<Product>
  ) => Promise<CloudMutationOutcome<Product>>;
  deleteProduct: (id: number) => Promise<CloudMutationOutcome<boolean>>;
  adjustStock: (
    id: number,
    newQty: number
  ) => Promise<CloudMutationOutcome<Product>>;
  createCategory: (data: {
    name: string;
    description: string;
  }) => Promise<CloudMutationOutcome<Category>>;
  updateCategory: (
    id: number,
    data: Partial<Category>
  ) => Promise<CloudMutationOutcome<Category>>;
  deleteCategory: (id: number) => Promise<CloudMutationOutcome<boolean>>;
  createSupplier: (
    data: Omit<Supplier, 'id'>
  ) => Promise<CloudMutationOutcome<Supplier>>;
  updateSupplier: (
    id: number,
    data: Partial<Supplier>
  ) => Promise<CloudMutationOutcome<Supplier>>;
  deleteSupplier: (id: number) => Promise<CloudMutationOutcome<boolean>>;
  createCustomer: (
    data: Omit<
      Customer,
      'id' | 'total_purchases' | 'total_spent' | 'avg_order_value' | 'created_at'
    >
  ) => Promise<CloudMutationOutcome<Customer>>;
  updateCustomer: (
    id: number,
    data: Partial<Customer>
  ) => Promise<CloudMutationOutcome<Customer>>;
  deleteCustomer: (id: number) => Promise<CloudMutationOutcome<boolean>>;
  createSale: (params: CreateSaleParams) => Promise<Sale>;
  updateSaleStatus: (
    id: number,
    status: SaleStatus
  ) => Promise<CloudMutationOutcome<Sale>>;
  updateSettings: (
    data: Partial<BusinessSettings>
  ) => Promise<CloudMutationOutcome<BusinessSettings>>;
  clearAllRowData: () => void;
  clearLocalCache: () => void;
}

const InventoryContext = createContext<InventoryContextType | undefined>(
  undefined
);

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { isAuthenticated, accessToken, user } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>({
    business_name: 'My Business',
    email: '',
    phone: '',
    address: '',
    currency: '₹',
    tax_percentage: 18.00,
    timezone: 'Asia/Kolkata',
    low_stock_threshold_multiplier: 1,
    enable_low_stock_alerts: true,
    enable_forecast_warnings: true,
  });
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);

  const refreshAll = useCallback(async () => {
    if (!isAuthenticated || !accessToken) {
      setProducts([]);
      setCategories([]);
      setSuppliers([]);
      setCustomers([]);
      setSales([]);
      setStockMovements([]);
      return;
    }

    setSyncStatus('syncing');
    try {
      const data = await firebaseService.fetchAll();
      storageService.hydrateFromSupabase({
        categories: data.categories,
        suppliers: data.suppliers,
        customers: data.customers,
        products: data.products,
        sales: data.sales,
        stockMovements: data.stockMovements,
        settings: data.settings,
      });

      setProducts(data.products);
      setCategories(data.categories);
      setSuppliers(data.suppliers);
      setCustomers(data.customers);
      setSales(data.sales);
      setStockMovements(data.stockMovements);
      setSettings(data.settings);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      setLastSyncError(null);
    } catch (err: unknown) {
      setSyncStatus('error');
      setLastSyncError(err instanceof Error ? err.message : 'Failed to fetch from Firebase.');
    }
  }, [accessToken, isAuthenticated]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const syncFromSupabase = useCallback(async () => {
    await refreshAll();
    return true;
  }, [refreshAll]);

  const retryPendingSync = useCallback(async () => {
    await refreshAll();
    return { synced: 0, failed: 0 };
  }, [refreshAll]);

  const pushAllToSupabase = useCallback(async () => {
    await refreshAll();
    return true;
  }, [refreshAll]);

  const createProduct = async (
    data: Omit<Product, 'id' | 'created_at' | 'status'>
  ): Promise<CloudMutationOutcome<Product>> => {
    const sanitized = {
      ...data,
      image_url: sanitizeImageUrl(data.image_url) || '',
    };
    const created = await firebaseService.createProduct(sanitized);
    await refreshAll();
    return { data: created, synced: true };
  };

  const updateProduct = async (
    id: number,
    data: Partial<Product>
  ): Promise<CloudMutationOutcome<Product>> => {
    const updated = await firebaseService.updateProduct(id, data);
    await refreshAll();
    return { data: updated, synced: true };
  };

  const deleteProduct = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    await firebaseService.deleteProduct(id);
    await refreshAll();
    return { data: true, synced: true };
  };

  const adjustStock = async (
    id: number,
    newQty: number
  ): Promise<CloudMutationOutcome<Product>> => {
    const prod = products.find(p => Number(p.id) === id);
    const reorder = prod ? prod.reorder_level : 5;
    const status: 'Critical' | 'Low Stock' | 'In Stock' = newQty <= 5 ? 'Critical' : newQty <= reorder ? 'Low Stock' : 'In Stock';
    const updated = await firebaseService.updateProduct(id, { quantity: newQty, status });
    await refreshAll();
    return { data: updated, synced: true };
  };

  const createCategory = async (data: {
    name: string;
    description: string;
  }): Promise<CloudMutationOutcome<Category>> => {
    const created = await firebaseService.createCategory(data);
    await refreshAll();
    return { data: created, synced: true };
  };

  const updateCategory = async (
    id: number,
    data: Partial<Category>
  ): Promise<CloudMutationOutcome<Category>> => {
    const updated = await firebaseService.updateCategory(id, data);
    await refreshAll();
    return { data: updated, synced: true };
  };

  const deleteCategory = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    await firebaseService.deleteCategory(id);
    await refreshAll();
    return { data: true, synced: true };
  };

  const createSupplier = async (
    data: Omit<Supplier, 'id'>
  ): Promise<CloudMutationOutcome<Supplier>> => {
    const created = await firebaseService.createSupplier(data);
    await refreshAll();
    return { data: created, synced: true };
  };

  const updateSupplier = async (
    id: number,
    data: Partial<Supplier>
  ): Promise<CloudMutationOutcome<Supplier>> => {
    const updated = await firebaseService.updateSupplier(id, data);
    await refreshAll();
    return { data: updated, synced: true };
  };

  const deleteSupplier = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    await firebaseService.deleteSupplier(id);
    await refreshAll();
    return { data: true, synced: true };
  };

  const createCustomer = async (
    data: Omit<
      Customer,
      'id' | 'total_purchases' | 'total_spent' | 'avg_order_value' | 'created_at'
    >
  ): Promise<CloudMutationOutcome<Customer>> => {
    const created = await firebaseService.createCustomer(data);
    await refreshAll();
    return { data: created, synced: true };
  };

  const updateCustomer = async (
    id: number,
    data: Partial<Customer>
  ): Promise<CloudMutationOutcome<Customer>> => {
    const updated = await firebaseService.updateCustomer(id, data);
    await refreshAll();
    return { data: updated, synced: true };
  };

  const deleteCustomer = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    await firebaseService.deleteCustomer(id);
    await refreshAll();
    return { data: true, synced: true };
  };

  const createSale = async (params: CreateSaleParams): Promise<Sale> => {
    const customer = customers.find(c => Number(c.id) === params.customer_id);
    const sale = await firebaseService.processSale({
      client_request_id: params.client_request_id,
      customer_id: params.customer_id,
      customer_name: customer?.name || params.customer_name,
      customer_phone: customer?.phone || params.customer_phone,
      customer_email: customer?.email || params.customer_email,
      items: params.items.map(i => ({ product_id: i.product_id, quantity: i.quantity })),
      discount: params.discount,
      payment_method: params.payment_method,
      userName: user?.name || 'User',
      userId: String(user?.id || 'system'),
      taxPercentage: settings.tax_percentage ?? 18.00,
    });
    await refreshAll();
    return sale;
  };

  const updateSaleStatus = async (
    id: number,
    status: SaleStatus
  ): Promise<CloudMutationOutcome<Sale>> => {
    await refreshAll();
    const sale = sales.find(s => Number(s.id) === id) || sales[0];
    return { data: sale, synced: true };
  };

  const updateSettings = async (
    data: Partial<BusinessSettings>
  ): Promise<CloudMutationOutcome<BusinessSettings>> => {
    const updated = await firebaseService.updateSettings(data);
    setSettings(updated);
    await refreshAll();
    return { data: updated, synced: true };
  };

  const clearAllRowData = () => {
    refreshAll();
  };

  const clearLocalCache = () => {
    refreshAll();
  };

  return (
    <InventoryContext.Provider
      value={{
        products,
        categories,
        suppliers,
        customers,
        sales,
        stockMovements,
        settings,
        syncStatus,
        lastSyncError,
        lastSyncedAt,
        pendingSyncCount: 0,
        refreshAll,
        isSupabaseModalOpen,
        setIsSupabaseModalOpen,
        syncFromSupabase,
        retryPendingSync,
        pushAllToSupabase,
        createProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        createCategory,
        updateCategory,
        deleteCategory,
        createSupplier,
        updateSupplier,
        deleteSupplier,
        createCustomer,
        updateCustomer,
        deleteCustomer,
        createSale,
        updateSaleStatus,
        updateSettings,
        clearAllRowData,
        clearLocalCache,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
};

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return context;
};
