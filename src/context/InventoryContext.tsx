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
import { storageService } from '../services/storage';
import {
  syncProductToSupabase,
  deleteProductFromSupabase,
  updateProductStockInSupabase,
  updateSaleStatusInSupabase,
  syncStockMovementToSupabase,
  syncCategoryToSupabase,
  deleteCategoryFromSupabase,
  syncSupplierToSupabase,
  deleteSupplierFromSupabase,
  syncCustomerToSupabase,
  deleteCustomerFromSupabase,
  syncBusinessSettingsToSupabase,
  fetchAllInventoryFromSupabase,
  pushAllLocalDataToSupabase,
  type SupabaseMutationResult,
} from '../services/supabase';
import { SupabaseStatusModal } from '../components/common/SupabaseStatusModal';
import { useAuth } from './AuthContext';
import { buildApiUrl } from '../utils/apiConfig';
import { validateProductFormInput } from '../utils/analytics';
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
    data: Omit<Supplier, 'id' | 'product_count'>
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

  const assertAuthenticatedAccess = useCallback(() => {
    if (!isAuthenticated || !accessToken || !user) {
      throw new Error('Authentication required. Please sign in with a verified session.');
    }
  }, [accessToken, isAuthenticated, user]);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(
    storageService.getSettings()
  );
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);

  const refreshAll = useCallback(() => {
    setProducts(storageService.getProducts());
    setCategories(storageService.getCategories());
    setSuppliers(storageService.getSuppliers());
    setCustomers(storageService.getCustomers());
    setSales(storageService.getSales());
    setStockMovements(storageService.getStockMovements());
    setSettings(storageService.getSettings());
    setPendingSyncCount(storageService.getPendingSyncOps().length);
  }, []);

  const recordCloudResult = useCallback(
    (res: SupabaseMutationResult<unknown>, fallbackError: string) => {
      if (res.success) {
        setLastSyncedAt(new Date().toISOString());
        if (storageService.getPendingSyncOps().length === 0) {
          setSyncStatus('synced');
          setLastSyncError(null);
        }
        return true;
      }
      setSyncStatus('error');
      setLastSyncError(res.error || fallbackError);
      return false;
    },
    []
  );

  const syncFromSupabase = useCallback(async (): Promise<boolean> => {
    if (!isAuthenticated || !accessToken) {
      return false;
    }

    setSyncStatus('syncing');
    try {
      const remote = await fetchAllInventoryFromSupabase();

      storageService.hydrateFromSupabase({
        categories: remote.categories,
        suppliers: remote.suppliers,
        customers: remote.customers,
        products: remote.products,
        sales: remote.sales,
        stockMovements: remote.stockMovements,
        settings: remote.settings,
      });

      refreshAll();

      if (remote.errors.length > 0) {
        const msg = remote.permissionDenied
          ? `Database policy denied access: ${remote.errors[0]}`
          : remote.tableMissing
          ? 'Supabase schema migration has not been applied yet.'
          : remote.errors[0];
        setSyncStatus('error');
        setLastSyncError(msg);
        return false;
      }

      const pendingCount = storageService.getPendingSyncOps().length;
      if (pendingCount > 0) {
        setSyncStatus('error');
        setLastSyncError(`${pendingCount} local change(s) pending cloud sync.`);
      } else {
        setSyncStatus('synced');
        setLastSyncError(null);
      }
      setLastSyncedAt(new Date().toISOString());
      return pendingCount === 0;
    } catch (err) {
      setSyncStatus('error');
      setLastSyncError(err instanceof Error ? err.message : 'Unable to reach Supabase.');
      return false;
    }
  }, [accessToken, isAuthenticated, refreshAll]);

  // Scope browser cache cleanly to the active authenticated user ID and wipe in-memory state on sign-out
  useEffect(() => {
    const scopeUserId = isAuthenticated && user?.id ? String(user.id) : null;
    storageService.setActiveUserScope(scopeUserId);
    refreshAll();

    if (!scopeUserId || !accessToken) {
      setSyncStatus('idle');
      setLastSyncError(null);
      setLastSyncedAt(null);
      return;
    }

    void syncFromSupabase();
  }, [accessToken, isAuthenticated, refreshAll, syncFromSupabase, user?.id]);

  const retryPendingSync = useCallback(async () => {
    assertAuthenticatedAccess();
    const ops = storageService.getPendingSyncOps();
    if (ops.length === 0) {
      const ok = await syncFromSupabase();
      return { synced: ok ? 0 : 0, failed: ok ? 0 : 1 };
    }

    setSyncStatus('syncing');
    let synced = 0;
    let failed = 0;
    let firstError: string | null = null;

    for (const op of ops) {
      let res: SupabaseMutationResult<unknown> = { success: false, error: 'Unsupported operation' };

      if (op.entityType === 'category') {
        if (op.action === 'delete') {
          res = await deleteCategoryFromSupabase(op.localId);
        } else {
          const catRes = await syncCategoryToSupabase(
            op.payload as unknown as Category,
            op.action === 'create' ? 'insert' : 'update'
          );
          if (catRes.success && catRes.data) {
            storageService.replaceSyncedCategoryId(op.localId, catRes.data);
          }
          res = catRes;
        }
      } else if (op.entityType === 'supplier') {
        if (op.action === 'delete') {
          res = await deleteSupplierFromSupabase(op.localId);
        } else {
          const supRes = await syncSupplierToSupabase(
            op.payload as unknown as Supplier,
            op.action === 'create' ? 'insert' : 'update'
          );
          if (supRes.success && supRes.data) {
            storageService.replaceSyncedSupplierId(op.localId, supRes.data);
          }
          res = supRes;
        }
      } else if (op.entityType === 'customer') {
        if (op.action === 'delete') {
          res = await deleteCustomerFromSupabase(op.localId);
        } else {
          const custRes = await syncCustomerToSupabase(
            op.payload as unknown as Customer,
            op.action === 'create' ? 'insert' : 'update'
          );
          if (custRes.success && custRes.data) {
            storageService.replaceSyncedCustomerId(op.localId, custRes.data);
          }
          res = custRes;
        }
      } else if (op.entityType === 'product') {
        if (op.action === 'delete') {
          res = await deleteProductFromSupabase(op.localId);
        } else if (op.action === 'stock') {
          res = await updateProductStockInSupabase(
            op.localId,
            Number(op.payload.quantity),
            typeof op.payload.status === 'string' ? op.payload.status : undefined
          );
        } else {
          const prodRes = await syncProductToSupabase(
            op.payload as unknown as Product,
            op.action === 'create' ? 'insert' : 'update'
          );
          if (prodRes.success && prodRes.data) {
            storageService.replaceSyncedProductId(op.localId, prodRes.data);
          }
          res = prodRes;
        }
      } else if (op.entityType === 'stock_movement') {
        const movRes = await syncStockMovementToSupabase(
          op.payload as unknown as StockMovement
        );
        if (movRes.success && movRes.data) {
          storageService.replaceSyncedStockMovement(op.localId, movRes.data);
        }
        res = movRes;
      } else if (op.entityType === 'sale_status') {
        res = await updateSaleStatusInSupabase(op.localId, String(op.payload.status));
      } else if (op.entityType === 'settings') {
        res = await syncBusinessSettingsToSupabase(
          op.payload as unknown as BusinessSettings
        );
      }

      if (res.success) {
        storageService.removePendingSyncOp(op.operationId);
        synced += 1;
      } else {
        failed += 1;
        if (!firstError) firstError = res.error || 'Cloud sync failed';
      }
    }

    refreshAll();
    if (failed === 0) {
      setSyncStatus('synced');
      setLastSyncError(null);
      setLastSyncedAt(new Date().toISOString());
    } else {
      setSyncStatus('error');
      setLastSyncError(firstError || `${failed} change(s) still pending.`);
    }

    return { synced, failed };
  }, [assertAuthenticatedAccess, refreshAll, syncFromSupabase]);

  const pushAllToSupabase = async () => {
    assertAuthenticatedAccess();
    setSyncStatus('syncing');
    const res = await pushAllLocalDataToSupabase({
      categories: storageService.getCategories(),
      suppliers: storageService.getSuppliers(),
      customers: storageService.getCustomers(),
      products: storageService.getProducts(),
      sales: storageService.getSales(),
      stockMovements: storageService.getStockMovements(),
    });
    if (res.success) {
      setSyncStatus('synced');
      setLastSyncError(null);
      setLastSyncedAt(new Date().toISOString());
    } else {
      setSyncStatus('error');
      setLastSyncError(res.errors[0] || 'Bulk push encountered database errors.');
    }
    return res.success;
  };

  // 1. Product Actions
  const createProduct = async (
    data: Omit<Product, 'id' | 'created_at' | 'status'>
  ): Promise<CloudMutationOutcome<Product>> => {
    assertAuthenticatedAccess();
    const sanitizedData = {
      ...data,
      image_url: sanitizeImageUrl(data.image_url) || '',
    };

    const validationErrors = validateProductFormInput({
      name: sanitizedData.name,
      sku: sanitizedData.sku,
      category_id: sanitizedData.category_id,
      supplier_id: sanitizedData.supplier_id,
      cost_price: sanitizedData.cost_price,
      selling_price: sanitizedData.selling_price,
      quantity: sanitizedData.quantity,
      reorder_level: sanitizedData.reorder_level,
      categories: storageService.getCategories(),
      suppliers: storageService.getSuppliers(),
      existingProducts: storageService.getProducts(),
    });
    const firstErr = Object.values(validationErrors)[0];
    if (firstErr) {
      throw new Error(firstErr);
    }

    const p = storageService.createProduct(sanitizedData);
    const initialMovement = storageService
      .getStockMovements()
      .find(m => m.product_id === p.id);

    setSyncStatus('syncing');
    const cloudRes = await syncProductToSupabase(p, 'insert');

    if (cloudRes.permissionDenied) {
      storageService.deleteProduct(p.id);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database permission denied.');
      throw new Error(cloudRes.error || 'Database policy denied product creation.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedProductId(p.id, cloudRes.data);
      const savedProd = storageService.getProductById(cloudRes.data.id) || cloudRes.data;

      if (initialMovement) {
        const movRes = await syncStockMovementToSupabase({
          ...initialMovement,
          product_id: savedProd.id,
          auth_user_id: String(user?.id || ''),
        });
        if (movRes.success && movRes.data) {
          storageService.replaceSyncedStockMovement(initialMovement.id, movRes.data);
        } else {
          storageService.enqueuePendingSyncOp({
            entityType: 'stock_movement',
            action: 'create',
            localId: initialMovement.id,
            payload: {
              ...initialMovement,
              product_id: savedProd.id,
              auth_user_id: String(user?.id || ''),
            },
            lastError: movRes.error,
          });
        }
      }

      refreshAll();
      recordCloudResult(cloudRes, 'Product saved.');
      return { data: savedProd, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'product',
      action: 'create',
      localId: p.id,
      payload: p as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    if (initialMovement) {
      storageService.enqueuePendingSyncOp({
        entityType: 'stock_movement',
        action: 'create',
        localId: initialMovement.id,
        payload: {
          ...initialMovement,
          auth_user_id: String(user?.id || ''),
        },
        lastError: cloudRes.error,
      });
    }
    refreshAll();
    recordCloudResult(cloudRes, 'Product could not be synced to Supabase.');
    return { data: p, synced: false, syncError: cloudRes.error };
  };

  const updateProduct = async (
    id: number,
    data: Partial<Product>
  ): Promise<CloudMutationOutcome<Product>> => {
    assertAuthenticatedAccess();
    const existing = storageService.getProductById(id);
    if (!existing) throw new Error('Product not found');

    const sanitizedData: Partial<Product> = {
      ...data,
      ...(data.image_url !== undefined
        ? { image_url: sanitizeImageUrl(data.image_url) || '' }
        : {}),
    };

    const validationErrors = validateProductFormInput({
      name: sanitizedData.name ?? existing.name,
      sku: sanitizedData.sku ?? existing.sku,
      category_id: sanitizedData.category_id ?? existing.category_id,
      supplier_id: sanitizedData.supplier_id ?? existing.supplier_id,
      cost_price: sanitizedData.cost_price ?? existing.cost_price,
      selling_price: sanitizedData.selling_price ?? existing.selling_price,
      quantity: sanitizedData.quantity ?? existing.quantity,
      reorder_level: sanitizedData.reorder_level ?? existing.reorder_level,
      categories: storageService.getCategories(),
      suppliers: storageService.getSuppliers(),
      existingProducts: storageService.getProducts(),
      editingProductId: id,
    });
    const firstErr = Object.values(validationErrors)[0];
    if (firstErr) {
      throw new Error(firstErr);
    }

    const prevQty = existing.quantity;
    const p = storageService.updateProduct(id, sanitizedData);
    const createdMovement =
      sanitizedData.quantity !== undefined && sanitizedData.quantity !== prevQty
        ? storageService.getStockMovements()[0]
        : undefined;

    setSyncStatus('syncing');
    const cloudRes = await syncProductToSupabase(p, 'update');

    if (cloudRes.permissionDenied) {
      storageService.updateProduct(id, existing);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database permission denied.');
      throw new Error(cloudRes.error || 'Database policy denied product update.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedProductId(id, cloudRes.data);
      if (createdMovement && createdMovement.product_id === id) {
        const movRes = await syncStockMovementToSupabase({
          ...createdMovement,
          auth_user_id: String(user?.id || ''),
        });
        if (movRes.success && movRes.data) {
          storageService.replaceSyncedStockMovement(createdMovement.id, movRes.data);
        }
      }
      refreshAll();
      recordCloudResult(cloudRes, 'Product updated.');
      return { data: storageService.getProductById(id) || cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'product',
      action: 'update',
      localId: id,
      payload: p as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Product update saved locally; cloud sync pending.');
    return { data: p, synced: false, syncError: cloudRes.error };
  };

  const deleteProduct = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    assertAuthenticatedAccess();
    const snapshot = storageService.getProductById(id);
    setSyncStatus('syncing');
    const cloudRes = await deleteProductFromSupabase(id);

    if (cloudRes.permissionDenied) {
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied deletion.');
      throw new Error(cloudRes.error || 'Database policy denied product deletion.');
    }

    const deleted = storageService.deleteProduct(id);
    if (!cloudRes.success && snapshot) {
      storageService.enqueuePendingSyncOp({
        entityType: 'product',
        action: 'delete',
        localId: id,
        payload: { id },
        lastError: cloudRes.error,
      });
    }

    refreshAll();
    const synced = recordCloudResult(cloudRes, 'Product deletion could not sync with cloud.');
    return { data: deleted, synced, syncError: cloudRes.error };
  };

  const adjustStock = async (
    id: number,
    newQty: number
  ): Promise<CloudMutationOutcome<Product>> => {
    assertAuthenticatedAccess();
    if (!Number.isInteger(newQty) || newQty < 0) {
      throw new Error('Adjusted stock quantity must be a whole number (0 or greater).');
    }

    const existing = storageService.getProductById(id);
    if (!existing) throw new Error('Product not found.');

    const p = storageService.updateProduct(id, { quantity: newQty });
    const latestMovement = storageService.getStockMovements()[0];

    setSyncStatus('syncing');
    const cloudRes = await updateProductStockInSupabase(id, newQty, p.status);

    if (cloudRes.permissionDenied) {
      storageService.updateProduct(id, { quantity: existing.quantity });
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied stock adjustment.');
      throw new Error(cloudRes.error || 'Database policy denied stock adjustment.');
    }

    if (cloudRes.success) {
      if (latestMovement && latestMovement.product_id === id) {
        const movRes = await syncStockMovementToSupabase({
          ...latestMovement,
          auth_user_id: String(user?.id || ''),
        });
        if (movRes.success && movRes.data) {
          storageService.replaceSyncedStockMovement(latestMovement.id, movRes.data);
        }
      }
      refreshAll();
      recordCloudResult(cloudRes, 'Stock updated.');
      return { data: p, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'product',
      action: 'stock',
      localId: id,
      payload: { quantity: newQty, status: p.status },
      lastError: cloudRes.error,
    });
    if (latestMovement && latestMovement.product_id === id) {
      storageService.enqueuePendingSyncOp({
        entityType: 'stock_movement',
        action: 'create',
        localId: latestMovement.id,
        payload: { ...latestMovement, auth_user_id: String(user?.id || '') },
        lastError: cloudRes.error,
      });
    }
    refreshAll();
    recordCloudResult(cloudRes, 'Stock adjusted locally; cloud sync pending.');
    return { data: p, synced: false, syncError: cloudRes.error };
  };

  // 2. Category Actions
  const createCategory = async (data: {
    name: string;
    description: string;
  }): Promise<CloudMutationOutcome<Category>> => {
    assertAuthenticatedAccess();
    const c = storageService.createCategory(data);

    setSyncStatus('syncing');
    const cloudRes = await syncCategoryToSupabase(c, 'insert');

    if (cloudRes.permissionDenied) {
      storageService.deleteCategory(c.id);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied category creation.');
      throw new Error(cloudRes.error || 'Database policy denied category creation.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedCategoryId(c.id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Category created.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'category',
      action: 'create',
      localId: c.id,
      payload: c as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Category saved locally; cloud sync pending.');
    return { data: c, synced: false, syncError: cloudRes.error };
  };

  const updateCategory = async (
    id: number,
    data: Partial<Category>
  ): Promise<CloudMutationOutcome<Category>> => {
    assertAuthenticatedAccess();
    const existing = storageService.getCategories().find(item => item.id === id);
    if (!existing) throw new Error('Category not found');

    const c = storageService.updateCategory(id, data);
    setSyncStatus('syncing');
    const cloudRes = await syncCategoryToSupabase(c, 'update');

    if (cloudRes.permissionDenied) {
      storageService.updateCategory(id, existing);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied category update.');
      throw new Error(cloudRes.error || 'Database policy denied category update.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedCategoryId(id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Category updated.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'category',
      action: 'update',
      localId: id,
      payload: c as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Category updated locally; cloud sync pending.');
    return { data: c, synced: false, syncError: cloudRes.error };
  };

  const deleteCategory = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    assertAuthenticatedAccess();
    const inUse = storageService.getProducts().some(p => p.category_id === id);
    if (inUse) {
      throw new Error('Cannot delete category containing active products.');
    }

    setSyncStatus('syncing');
    const cloudRes = await deleteCategoryFromSupabase(id);
    if (cloudRes.permissionDenied) {
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied category deletion.');
      throw new Error(cloudRes.error || 'Database policy denied category deletion.');
    }

    const res = storageService.deleteCategory(id);
    if (!cloudRes.success) {
      storageService.enqueuePendingSyncOp({
        entityType: 'category',
        action: 'delete',
        localId: id,
        payload: { id },
        lastError: cloudRes.error,
      });
    }
    refreshAll();
    const synced = recordCloudResult(cloudRes, 'Category deletion queued for sync.');
    return { data: res, synced, syncError: cloudRes.error };
  };

  // 3. Supplier Actions
  const createSupplier = async (
    data: Omit<Supplier, 'id' | 'product_count'>
  ): Promise<CloudMutationOutcome<Supplier>> => {
    assertAuthenticatedAccess();
    const s = storageService.createSupplier(data);

    setSyncStatus('syncing');
    const cloudRes = await syncSupplierToSupabase(s, 'insert');

    if (cloudRes.permissionDenied) {
      storageService.deleteSupplier(s.id);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied supplier creation.');
      throw new Error(cloudRes.error || 'Database policy denied supplier creation.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedSupplierId(s.id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Supplier added.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'supplier',
      action: 'create',
      localId: s.id,
      payload: s as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Supplier saved locally; cloud sync pending.');
    return { data: s, synced: false, syncError: cloudRes.error };
  };

  const updateSupplier = async (
    id: number,
    data: Partial<Supplier>
  ): Promise<CloudMutationOutcome<Supplier>> => {
    assertAuthenticatedAccess();
    const existing = storageService.getSuppliers().find(item => item.id === id);
    if (!existing) throw new Error('Supplier not found');

    const s = storageService.updateSupplier(id, data);
    setSyncStatus('syncing');
    const cloudRes = await syncSupplierToSupabase(s, 'update');

    if (cloudRes.permissionDenied) {
      storageService.updateSupplier(id, existing);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied supplier update.');
      throw new Error(cloudRes.error || 'Database policy denied supplier update.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedSupplierId(id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Supplier updated.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'supplier',
      action: 'update',
      localId: id,
      payload: s as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Supplier updated locally; cloud sync pending.');
    return { data: s, synced: false, syncError: cloudRes.error };
  };

  const deleteSupplier = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    assertAuthenticatedAccess();
    const inUse = storageService.getProducts().some(p => p.supplier_id === id);
    if (inUse) {
      throw new Error('Cannot delete supplier linked to existing products.');
    }

    setSyncStatus('syncing');
    const cloudRes = await deleteSupplierFromSupabase(id);
    if (cloudRes.permissionDenied) {
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied supplier deletion.');
      throw new Error(cloudRes.error || 'Database policy denied supplier deletion.');
    }

    const res = storageService.deleteSupplier(id);
    if (!cloudRes.success) {
      storageService.enqueuePendingSyncOp({
        entityType: 'supplier',
        action: 'delete',
        localId: id,
        payload: { id },
        lastError: cloudRes.error,
      });
    }
    refreshAll();
    const synced = recordCloudResult(cloudRes, 'Supplier deletion queued for sync.');
    return { data: res, synced, syncError: cloudRes.error };
  };

  // 4. Customer Actions
  const createCustomer = async (
    data: Omit<
      Customer,
      'id' | 'total_purchases' | 'total_spent' | 'avg_order_value' | 'created_at'
    >
  ): Promise<CloudMutationOutcome<Customer>> => {
    assertAuthenticatedAccess();
    if (!data.name.trim() || !data.phone.trim()) {
      throw new Error('Customer name and phone number are required.');
    }

    const c = storageService.createCustomer(data);
    setSyncStatus('syncing');
    const cloudRes = await syncCustomerToSupabase(c, 'insert');

    if (cloudRes.permissionDenied) {
      storageService.deleteCustomer(c.id);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied customer creation.');
      throw new Error(cloudRes.error || 'Database policy denied customer creation.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedCustomerId(c.id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Customer added.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'customer',
      action: 'create',
      localId: c.id,
      payload: c as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Customer saved locally; cloud sync pending.');
    return { data: c, synced: false, syncError: cloudRes.error };
  };

  const updateCustomer = async (
    id: number,
    data: Partial<Customer>
  ): Promise<CloudMutationOutcome<Customer>> => {
    assertAuthenticatedAccess();
    const existing = storageService.getCustomers().find(item => item.id === id);
    if (!existing) throw new Error('Customer not found');

    const nextName = (data.name ?? existing.name).trim();
    const nextPhone = (data.phone ?? existing.phone).trim();
    if (!nextName || !nextPhone) {
      throw new Error('Customer name and phone number are required.');
    }

    const c = storageService.updateCustomer(id, data);
    setSyncStatus('syncing');
    const cloudRes = await syncCustomerToSupabase(c, 'update');

    if (cloudRes.permissionDenied) {
      storageService.updateCustomer(id, existing);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied customer update.');
      throw new Error(cloudRes.error || 'Database policy denied customer update.');
    }

    if (cloudRes.success && cloudRes.data) {
      storageService.replaceSyncedCustomerId(id, cloudRes.data);
      refreshAll();
      recordCloudResult(cloudRes, 'Customer updated.');
      return { data: cloudRes.data, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'customer',
      action: 'update',
      localId: id,
      payload: c as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Customer updated locally; cloud sync pending.');
    return { data: c, synced: false, syncError: cloudRes.error };
  };

  const deleteCustomer = async (id: number): Promise<CloudMutationOutcome<boolean>> => {
    assertAuthenticatedAccess();
    setSyncStatus('syncing');
    const cloudRes = await deleteCustomerFromSupabase(id);

    if (cloudRes.permissionDenied) {
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied customer deletion.');
      throw new Error(cloudRes.error || 'Database policy denied customer deletion.');
    }

    const res = storageService.deleteCustomer(id);
    if (!cloudRes.success) {
      storageService.enqueuePendingSyncOp({
        entityType: 'customer',
        action: 'delete',
        localId: id,
        payload: { id },
        lastError: cloudRes.error,
      });
    }
    refreshAll();
    const synced = recordCloudResult(cloudRes, 'Customer deletion queued for sync.');
    return { data: res, synced, syncError: cloudRes.error };
  };

  // 5. Authoritative Server-Side Sale Checkout (Fail-Closed + Runtime Response Validation)
  const createSale = async (params: CreateSaleParams): Promise<Sale> => {
    assertAuthenticatedAccess();

    const res = await fetch(buildApiUrl('/api/sales'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        client_request_id: params.client_request_id,
        customer_id: params.customer_id,
        customer_name: params.customer_name,
        customer_phone: params.customer_phone,
        customer_email: params.customer_email,
        items: params.items,
        discount: params.discount,
        payment_method: params.payment_method,
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      sale?: unknown;
      error?: string;
      code?: string;
    };

    if (!res.ok || !body.sale) {
      throw new Error(
        body.error || `Sale could not be completed (HTTP ${res.status}).`
      );
    }

    const validated = validateAuthoritativeSale(body.sale);
    if (validated.valid === false) {
      throw new Error(`Invalid sale confirmation from server: ${validated.error}`);
    }

    const authorizedSale = storageService.recordAuthorizedSale(validated.sale);
    refreshAll();
    setLastSyncedAt(new Date().toISOString());
    if (storageService.getPendingSyncOps().length === 0) {
      setSyncStatus('synced');
      setLastSyncError(null);
    }
    return authorizedSale;
  };

  const updateSaleStatus = async (
    id: number,
    status: SaleStatus
  ): Promise<CloudMutationOutcome<Sale>> => {
    assertAuthenticatedAccess();
    const existing = storageService.getSaleById(id);
    if (!existing) throw new Error('Sale not found');

    const s = storageService.updateSaleStatus(id, status);
    setSyncStatus('syncing');
    const cloudRes = await updateSaleStatusInSupabase(id, status);

    if (cloudRes.permissionDenied) {
      storageService.updateSaleStatus(id, existing.status);
      refreshAll();
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied sale status update.');
      throw new Error(cloudRes.error || 'Database policy denied sale status update.');
    }

    if (cloudRes.success) {
      refreshAll();
      recordCloudResult(cloudRes, 'Sale status updated.');
      return { data: s, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'sale_status',
      action: 'update',
      localId: id,
      payload: { status },
      lastError: cloudRes.error,
    });
    refreshAll();
    recordCloudResult(cloudRes, 'Sale status updated locally; cloud sync pending.');
    return { data: s, synced: false, syncError: cloudRes.error };
  };

  const updateSettings = async (
    data: Partial<BusinessSettings>
  ): Promise<CloudMutationOutcome<BusinessSettings>> => {
    assertAuthenticatedAccess();
    const previous = storageService.getSettings();
    const s = storageService.updateSettings(data);
    setSettings(s);

    setSyncStatus('syncing');
    const cloudRes = await syncBusinessSettingsToSupabase(s);

    if (cloudRes.permissionDenied) {
      storageService.updateSettings(previous);
      setSettings(previous);
      setSyncStatus('error');
      setLastSyncError(cloudRes.error || 'Database policy denied settings update.');
      throw new Error(cloudRes.error || 'Database policy denied settings update.');
    }

    if (cloudRes.success) {
      recordCloudResult(cloudRes, 'Settings saved.');
      return { data: s, synced: true };
    }

    storageService.enqueuePendingSyncOp({
      entityType: 'settings',
      action: 'update',
      localId: 1,
      payload: s as unknown as Record<string, unknown>,
      lastError: cloudRes.error,
    });
    setPendingSyncCount(storageService.getPendingSyncOps().length);
    recordCloudResult(cloudRes, 'Settings saved locally; cloud sync pending.');
    return { data: s, synced: false, syncError: cloudRes.error };
  };

  const clearLocalCache = useCallback(() => {
    assertAuthenticatedAccess();
    storageService.clearLocalCache();
    refreshAll();
  }, [assertAuthenticatedAccess, refreshAll]);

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
        pendingSyncCount,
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
        clearAllRowData: clearLocalCache,
        clearLocalCache,
      }}
    >
      {children}

      <SupabaseStatusModal
        isOpen={isSupabaseModalOpen}
        onClose={() => setIsSupabaseModalOpen(false)}
      />
    </InventoryContext.Provider>
  );
};

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context)
    throw new Error('useInventory must be used within an InventoryProvider');
  return context;
};
