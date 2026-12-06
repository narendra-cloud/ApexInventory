import {
  db,
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction
} from './firebase';
import {
  Product,
  Category,
  Supplier,
  Customer,
  Sale,
  SaleItem,
  StockMovement,
  BusinessSettings
} from '../types';

function toNumberId(val: any): number {
  if (typeof val === 'number') return val;
  const parsed = Number(val);
  if (!isNaN(parsed)) return parsed;
  let hash = 0;
  const str = String(val);
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) + 1;
}

export const firebaseService = {
  async fetchAll() {
    const [
      prodSnap,
      catSnap,
      supSnap,
      custSnap,
      saleSnap,
      movSnap,
      setSnap
    ] = await Promise.all([
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'categories')),
      getDocs(collection(db, 'suppliers')),
      getDocs(collection(db, 'customers')),
      getDocs(collection(db, 'sales')),
      getDocs(collection(db, 'stock_movements')),
      getDocs(collection(db, 'business_settings'))
    ]);

    const products: Product[] = prodSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        category_id: toNumberId(data.category_id),
        supplier_id: toNumberId(data.supplier_id),
        quantity: Number(data.quantity || 0),
        cost_price: Number(data.cost_price || 0),
        selling_price: Number(data.selling_price || 0),
        reorder_level: Number(data.reorder_level || 5),
        image_url: data.image_url || '',
        created_at: data.created_at || new Date().toISOString(),
      } as unknown as Product;
    });

    const categories: Category[] = catSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        name: data.name || '',
        description: data.description || '',
      } as unknown as Category;
    });

    const suppliers: Supplier[] = supSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        name: data.name || '',
        status: data.status || 'active',
      } as unknown as Supplier;
    });

    const customers: Customer[] = custSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        name: data.name || '',
        phone: data.phone || '',
        total_purchases: Number(data.total_purchases || 0),
        total_spent: Number(data.total_spent || 0),
        avg_order_value: Number(data.avg_order_value || 0),
        created_at: data.created_at || new Date().toISOString(),
      } as unknown as Customer;
    });

    const sales: Sale[] = saleSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        customer_id: data.customer_id != null ? toNumberId(data.customer_id) : null,
        subtotal: Number(data.subtotal || 0),
        discount: Number(data.discount || 0),
        tax: Number(data.tax || 0),
        total_amount: Number(data.total_amount || 0),
        items: (data.items || []).map((item: any) => ({
          ...item,
          id: toNumberId(item.id || Math.random()),
          sale_id: toNumberId(data.id || d.id),
          product_id: toNumberId(item.product_id),
          quantity: Number(item.quantity || 1),
          unit_price: Number(item.unit_price || 0),
          total_price: Number(item.total_price || 0),
        })),
      } as unknown as Sale;
    });

    const stockMovements: StockMovement[] = movSnap.docs.map(d => {
      const data = d.data();
      return {
        ...data,
        id: toNumberId(data.id || d.id),
        product_id: toNumberId(data.product_id),
        quantity: Number(data.quantity || 0),
        created_at: data.created_at || new Date().toISOString(),
      } as unknown as StockMovement;
    });

    let settings: BusinessSettings = {
      business_name: 'My Business',
      email: '',
      phone: '',
      address: '',
      tax_percentage: 18.00,
      currency: '₹',
      timezone: 'Asia/Kolkata',
      low_stock_threshold_multiplier: 1,
      enable_low_stock_alerts: true,
      enable_forecast_warnings: true,
    };

    if (!setSnap.empty) {
      const sData = setSnap.docs[0].data();
      settings = {
        ...settings,
        ...sData,
        tax_percentage: sData.tax_percentage != null ? Number(sData.tax_percentage) : 18.00,
      } as unknown as BusinessSettings;
    }

    return {
      products,
      categories,
      suppliers,
      customers,
      sales,
      stockMovements,
      settings
    };
  },

  async createProduct(data: Omit<Product, 'id' | 'created_at' | 'status'>) {
    const now = new Date().toISOString();
    const numericId = Date.now();
    const qty = data.quantity ?? 0;
    const reorder = data.reorder_level ?? 5;
    const status: 'Critical' | 'Low Stock' | 'In Stock' = qty <= 5 ? 'Critical' : qty <= reorder ? 'Low Stock' : 'In Stock';

    const payload = {
      ...data,
      id: numericId,
      image_url: data.image_url || '',
      status,
      created_at: now,
      updated_at: now,
    };

    await setDoc(doc(db, 'products', String(numericId)), payload);
    return payload as unknown as Product;
  },

  async updateProduct(id: number, data: Partial<Product>) {
    const ref = doc(db, 'products', String(id));
    const now = new Date().toISOString();
    const payload = { ...data, updated_at: now };
    await updateDoc(ref, payload);
    return { id, ...payload } as unknown as Product;
  },

  async deleteProduct(id: number) {
    await deleteDoc(doc(db, 'products', String(id)));
    return true;
  },

  async createCategory(data: { name: string; description: string }) {
    const numericId = Date.now();
    const payload = {
      ...data,
      id: numericId,
    };
    await setDoc(doc(db, 'categories', String(numericId)), payload);
    return payload as unknown as Category;
  },

  async updateCategory(id: number, data: Partial<Category>) {
    const ref = doc(db, 'categories', String(id));
    await updateDoc(ref, data);
    return { id, ...data } as unknown as Category;
  },

  async deleteCategory(id: number) {
    await deleteDoc(doc(db, 'categories', String(id)));
    return true;
  },

  async createSupplier(data: Omit<Supplier, 'id'>) {
    const numericId = Date.now();
    const payload = {
      ...data,
      id: numericId,
    };
    await setDoc(doc(db, 'suppliers', String(numericId)), payload);
    return payload as unknown as Supplier;
  },

  async updateSupplier(id: number, data: Partial<Supplier>) {
    const ref = doc(db, 'suppliers', String(id));
    await updateDoc(ref, data);
    return { id, ...data } as unknown as Supplier;
  },

  async deleteSupplier(id: number) {
    await deleteDoc(doc(db, 'suppliers', String(id)));
    return true;
  },

  async createCustomer(data: Omit<Customer, 'id' | 'total_purchases' | 'total_spent' | 'avg_order_value' | 'created_at'>) {
    const numericId = Date.now();
    const now = new Date().toISOString();
    const payload = {
      ...data,
      id: numericId,
      total_purchases: 0,
      total_spent: 0,
      avg_order_value: 0,
      created_at: now,
    };
    await setDoc(doc(db, 'customers', String(numericId)), payload);
    return payload as unknown as Customer;
  },

  async updateCustomer(id: number, data: Partial<Customer>) {
    const ref = doc(db, 'customers', String(id));
    await updateDoc(ref, data);
    return { id, ...data } as unknown as Customer;
  },

  async deleteCustomer(id: number) {
    await deleteDoc(doc(db, 'customers', String(id)));
    return true;
  },

  async updateSettings(data: Partial<BusinessSettings>) {
    const ref = doc(db, 'business_settings', 'settings_singleton');
    const now = new Date().toISOString();
    const payload = { ...data, updated_at: now };
    await setDoc(ref, payload, { merge: true });
    return payload as unknown as BusinessSettings;
  },

  async processSale(params: {
    client_request_id: string;
    customer_id: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_email?: string;
    items: { product_id: number; quantity: number }[];
    discount: number;
    payment_method: string;
    userName: string;
    userId: string;
    taxPercentage: number;
  }): Promise<Sale> {
    const now = new Date().toISOString();
    const year = new Date().getFullYear();
    const numericSaleId = Date.now();

    return await runTransaction(db, async transaction => {
      let subtotal = 0;
      const itemsOut: SaleItem[] = [];

      for (const item of params.items) {
        const prodRef = doc(db, 'products', String(item.product_id));
        const prodSnap = await transaction.get(prodRef);
        if (!prodSnap.exists()) {
          throw new Error(`Product ID ${item.product_id} not found.`);
        }
        const prodData = prodSnap.data() as Product;
        if (prodData.quantity < item.quantity) {
          throw new Error(`Insufficient stock for ${prodData.name}. Available: ${prodData.quantity}, Requested: ${item.quantity}`);
        }

        const lineTotal = Number((prodData.selling_price * item.quantity).toFixed(2));
        subtotal += lineTotal;

        itemsOut.push({
          id: Date.now() + Math.floor(Math.random() * 1000),
          sale_id: numericSaleId,
          product_id: item.product_id,
          product_name: prodData.name,
          quantity: item.quantity,
          unit_price: prodData.selling_price,
          total_price: lineTotal,
        });

        const newQty = prodData.quantity - item.quantity;
        const newStatus: 'Critical' | 'Low Stock' | 'In Stock' = newQty <= 5 ? 'Critical' : newQty <= prodData.reorder_level ? 'Low Stock' : 'In Stock';

        transaction.update(prodRef, {
          quantity: newQty,
          status: newStatus,
          updated_at: now,
        });
      }

      const discount = Number(params.discount.toFixed(2));
      const taxable = Math.max(0, subtotal - discount);
      const tax = Number((taxable * (params.taxPercentage / 100)).toFixed(2));
      const totalAmount = Number((taxable + tax).toFixed(2));

      const saleRef = doc(db, 'sales', String(numericSaleId));
      const invoiceNumber = `INV-${year}-${String(numericSaleId).slice(-6)}`;

      const saleRecord: Sale = {
        id: numericSaleId,
        invoice_number: invoiceNumber,
        client_request_id: params.client_request_id,
        customer_id: params.customer_id,
        customer_name: params.customer_name || 'Walk-in Customer',
        customer_phone: params.customer_phone || '',
        customer_email: params.customer_email || '',
        user_id: null,
        auth_user_id: params.userId,
        user_name: params.userName,
        sale_date: now,
        subtotal,
        discount,
        tax,
        tax_percentage_applied: params.taxPercentage,
        total_amount: totalAmount,
        payment_method: params.payment_method as any,
        status: 'Paid',
        items: itemsOut,
      };

      transaction.set(saleRef, saleRecord);

      for (const item of itemsOut) {
        const movId = Date.now() + Math.floor(Math.random() * 1000);
        const movRef = doc(db, 'stock_movements', String(movId));
        transaction.set(movRef, {
          id: movId,
          product_id: item.product_id,
          product_name: item.product_name,
          movement_type: 'sale',
          quantity: -item.quantity,
          reference_id: invoiceNumber,
          notes: `Sold via ${params.payment_method}`,
          auth_user_id: params.userId,
          created_at: now,
        });
      }

      if (params.customer_id != null) {
        const custRef = doc(db, 'customers', String(params.customer_id));
        const custSnap = await transaction.get(custRef);
        if (custSnap.exists()) {
          const custData = custSnap.data() as Customer;
          const totalPurchases = (custData.total_purchases || 0) + 1;
          const totalSpent = Number(((custData.total_spent || 0) + totalAmount).toFixed(2));
          const avgOrderValue = Number((totalSpent / totalPurchases).toFixed(2));
          transaction.update(custRef, {
            total_purchases: totalPurchases,
            total_spent: totalSpent,
            avg_order_value: avgOrderValue,
          });
        }
      }

      return saleRecord;
    });
  }
};
