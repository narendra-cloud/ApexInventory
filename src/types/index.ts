export interface User {
  id: string | number;
  name: string;
  email: string;
  created_at: string;
  email_confirmed?: boolean;
  last_sign_in_at?: string | null;
}

export interface Category {
  id: number;
  name: string;
  description: string;
  product_count?: number;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  status: 'active' | 'inactive';
  product_count?: number;
}

export interface Customer {
  id: number;
  name: string;
  email: string;
  phone: string;
  address: string;
  total_purchases: number;
  total_spent: number;
  avg_order_value: number;
  created_at: string;
}

export interface Product {
  id: number;
  name: string;
  sku: string;
  category_id: number;
  category_name?: string;
  supplier_id: number;
  supplier_name?: string;
  cost_price: number;
  selling_price: number;
  quantity: number;
  reorder_level: number;
  description: string;
  image_url: string;
  status?: 'Critical' | 'Low Stock' | 'In Stock';
  created_at: string;
  updated_at?: string;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Other';
export type SaleStatus = 'Paid' | 'Pending' | 'Cancelled';

export interface Sale {
  id: number;
  invoice_number: string;
  client_request_id?: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  user_id: number | null;
  auth_user_id?: string | null;
  user_name?: string;
  sale_date: string;
  subtotal: number;
  discount: number;
  tax: number;
  tax_percentage_applied?: number;
  total_amount: number;
  payment_method: PaymentMethod;
  status: SaleStatus;
  items: SaleItem[];
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_name?: string;
  movement_type: 'sale' | 'restock' | 'adjustment' | 'return';
  quantity: number;
  reference_id: string;
  notes: string;
  user_id?: number | null;
  auth_user_id?: string | null;
  created_at: string;
}

export interface ForecastResult {
  product_id: number;
  product_name: string;
  sku: string;
  horizon_days: number;
  predicted_demand: number;
  current_stock: number;
  expected_shortage: number;
  safety_buffer: number;
  recommended_reorder: number;
  inventory_status: 'Healthy Stock' | 'Forecast Shortage' | 'Critical Risk';
  evaluation_metrics: {
    mae: number;
    rmse: number;
    r2: number;
    sample_points: number;
  };
  historical_points: {
    date: string;
    displayDate: string;
    quantity: number;
  }[];
  forecast_points: {
    date: string;
    displayDate: string;
    predicted_quantity: number;
  }[];
}

export interface BusinessSettings {
  business_name: string;
  email: string;
  phone: string;
  address: string;
  tax_percentage: number | null;
  currency: string;
  timezone: string;
  low_stock_threshold_multiplier: number;
  enable_low_stock_alerts: boolean;
  enable_forecast_warnings: boolean;
}
