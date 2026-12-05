-- ============================================================================
-- Migration 003: Legacy Role Cleanup & Unified Authenticated RLS
-- Target: Supabase PostgreSQL (public schema)
-- Preserves all business data (categories, suppliers, customers, products,
-- sales, sale_items, stock_movements, business_settings) and enforces
-- strict authenticated-only RLS with zero anonymous access.
-- ============================================================================

BEGIN;

-- 1. Drop ALL existing policies on business tables & role tables (clears legacy 001/002 or custom SQL Editor role policies cleanly)
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  FOR v_pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'user_roles',
        'categories',
        'suppliers',
        'customers',
        'products',
        'sales',
        'sale_items',
        'stock_movements',
        'business_settings'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', v_pol.policyname, v_pol.schemaname, v_pol.tablename);
  END LOOP;
END $$;

-- 2. Clean up optional public.profiles table if present (remove role column & owner helper, keep strict self-access)
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    FOR v_pol IN
      SELECT schemaname, tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'profiles'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', v_pol.policyname, v_pol.schemaname, v_pol.tablename);
    END LOOP;

    CREATE POLICY "profiles_select_own" ON public.profiles
      FOR SELECT TO authenticated
      USING (auth.uid() IS NOT NULL AND user_id = auth.uid());

    CREATE POLICY "profiles_update_own" ON public.profiles
      FOR UPDATE TO authenticated
      USING (auth.uid() IS NOT NULL AND user_id = auth.uid())
      WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());

    ALTER TABLE public.profiles DROP COLUMN IF EXISTS role;
  END IF;
END $$;

-- Update signup profile trigger function (if created by Migration 002) so it no longer references role
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    v_full_name := COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
      NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
      'User'
    );

    INSERT INTO public.profiles (user_id, full_name)
    VALUES (NEW.id, v_full_name)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_profile() FROM anon, public, authenticated;

-- 3. Drop role-management helper functions and role table
DROP FUNCTION IF EXISTS public.is_profile_owner();
DROP FUNCTION IF EXISTS public.upsert_my_role(TEXT);
DROP FUNCTION IF EXISTS public.current_app_role();
DROP TABLE IF EXISTS public.user_roles;

-- 4. Maintain strict default-deny for anon/public & least-privilege grants for authenticated
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, public;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, public;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, public;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

GRANT SELECT ON public.categories, public.suppliers, public.products, public.business_settings, public.sale_items, public.stock_movements TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories, public.suppliers, public.products TO authenticated;
GRANT INSERT, UPDATE ON public.business_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT SELECT, UPDATE ON public.sales TO authenticated;
GRANT INSERT ON public.stock_movements TO authenticated;

-- Ensure singleton settings row (id = 1) exists without overwriting existing store configuration
INSERT INTO public.business_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sales FORCE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings FORCE ROW LEVEL SECURITY;

-- 5. Unified Authenticated-Only RLS Policies (Zero anonymous access, no USING (true))

-- Categories
DROP POLICY IF EXISTS "categories_authenticated_read" ON public.categories;
CREATE POLICY "categories_authenticated_read" ON public.categories
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "categories_authenticated_insert" ON public.categories;
CREATE POLICY "categories_authenticated_insert" ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND TRIM(name) <> '');

DROP POLICY IF EXISTS "categories_authenticated_update" ON public.categories;
CREATE POLICY "categories_authenticated_update" ON public.categories
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL AND TRIM(name) <> '');

DROP POLICY IF EXISTS "categories_authenticated_delete" ON public.categories;
CREATE POLICY "categories_authenticated_delete" ON public.categories
  FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Suppliers
DROP POLICY IF EXISTS "suppliers_authenticated_read" ON public.suppliers;
CREATE POLICY "suppliers_authenticated_read" ON public.suppliers
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "suppliers_authenticated_insert" ON public.suppliers;
CREATE POLICY "suppliers_authenticated_insert" ON public.suppliers
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND TRIM(name) <> '');

DROP POLICY IF EXISTS "suppliers_authenticated_update" ON public.suppliers;
CREATE POLICY "suppliers_authenticated_update" ON public.suppliers
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL AND TRIM(name) <> '');

DROP POLICY IF EXISTS "suppliers_authenticated_delete" ON public.suppliers;
CREATE POLICY "suppliers_authenticated_delete" ON public.suppliers
  FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Products
DROP POLICY IF EXISTS "products_authenticated_read" ON public.products;
CREATE POLICY "products_authenticated_read" ON public.products
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "products_authenticated_insert" ON public.products;
CREATE POLICY "products_authenticated_insert" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND TRIM(name) <> ''
    AND TRIM(sku) <> ''
    AND cost_price >= 0
    AND selling_price > 0
    AND quantity >= 0
    AND reorder_level >= 0
  );

DROP POLICY IF EXISTS "products_authenticated_update" ON public.products;
CREATE POLICY "products_authenticated_update" ON public.products
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND TRIM(name) <> ''
    AND TRIM(sku) <> ''
    AND cost_price >= 0
    AND selling_price > 0
    AND quantity >= 0
    AND reorder_level >= 0
  );

DROP POLICY IF EXISTS "products_authenticated_delete" ON public.products;
CREATE POLICY "products_authenticated_delete" ON public.products
  FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Customers
DROP POLICY IF EXISTS "customers_authenticated_read" ON public.customers;
CREATE POLICY "customers_authenticated_read" ON public.customers
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "customers_authenticated_insert" ON public.customers;
CREATE POLICY "customers_authenticated_insert" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND TRIM(name) <> ''
    AND TRIM(phone) <> ''
  );

DROP POLICY IF EXISTS "customers_authenticated_update" ON public.customers;
CREATE POLICY "customers_authenticated_update" ON public.customers
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND TRIM(name) <> ''
    AND TRIM(phone) <> ''
  );

DROP POLICY IF EXISTS "customers_authenticated_delete" ON public.customers;
CREATE POLICY "customers_authenticated_delete" ON public.customers
  FOR DELETE TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Sales (read & status settlement; new sales created atomically via process_sale RPC)
DROP POLICY IF EXISTS "sales_authenticated_read" ON public.sales;
CREATE POLICY "sales_authenticated_read" ON public.sales
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "sales_authenticated_update" ON public.sales;
CREATE POLICY "sales_authenticated_update" ON public.sales
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL AND status IN ('Paid', 'Pending', 'Cancelled'));

-- Sale Items (read-only for authenticated users; written exclusively inside process_sale RPC)
DROP POLICY IF EXISTS "sale_items_authenticated_read" ON public.sale_items;
CREATE POLICY "sale_items_authenticated_read" ON public.sale_items
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Stock Movements (read & manual restock/adjustment/return; sale movements written via process_sale RPC)
DROP POLICY IF EXISTS "stock_movements_authenticated_read" ON public.stock_movements;
CREATE POLICY "stock_movements_authenticated_read" ON public.stock_movements
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "stock_movements_authenticated_insert" ON public.stock_movements;
CREATE POLICY "stock_movements_authenticated_insert" ON public.stock_movements
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND movement_type IN ('restock', 'adjustment', 'return')
    AND quantity <> 0
  );

-- Business Settings (single-row config id = 1)
DROP POLICY IF EXISTS "business_settings_authenticated_read" ON public.business_settings;
CREATE POLICY "business_settings_authenticated_read" ON public.business_settings
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "business_settings_authenticated_insert" ON public.business_settings;
CREATE POLICY "business_settings_authenticated_insert" ON public.business_settings
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND id = 1);

DROP POLICY IF EXISTS "business_settings_authenticated_update" ON public.business_settings;
CREATE POLICY "business_settings_authenticated_update" ON public.business_settings
  FOR UPDATE TO authenticated
  USING (auth.uid() IS NOT NULL AND id = 1)
  WITH CHECK (auth.uid() IS NOT NULL AND id = 1);

-- 6. Update Atomic POS Sale RPC (enforce authenticated actor without role lookup)
CREATE OR REPLACE FUNCTION public.process_sale(
  p_client_request_id TEXT,
  p_customer_id BIGINT,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_customer_email TEXT,
  p_items JSONB,
  p_discount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT 'Cash',
  p_user_name TEXT DEFAULT 'Authenticated User'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_uid UUID := auth.uid();
  v_existing_sale public.sales%ROWTYPE;
  v_tax_pct NUMERIC(5,2);
  v_timezone TEXT;
  v_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := ROUND(COALESCE(p_discount, 0), 2);
  v_taxable NUMERIC(12,2);
  v_tax NUMERIC(12,2);
  v_total NUMERIC(12,2);
  v_sale_id BIGINT;
  v_invoice_number TEXT;
  v_now TIMESTAMP WITH TIME ZONE := TIMEZONE('utc'::text, NOW());
  v_year TEXT;
  v_line RECORD;
  v_prod public.products%ROWTYPE;
  v_new_qty INTEGER;
  v_new_status TEXT;
  v_items_out JSONB := '[]'::jsonb;
  v_line_total NUMERIC(12,2);
  v_item_elem JSONB;
  v_customer_exists BOOLEAN;
BEGIN
  IF v_actor_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to complete a sale.';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = p_customer_id) INTO v_customer_exists;
    IF NOT v_customer_exists THEN
      RAISE EXCEPTION 'Customer ID % was not found.', p_customer_id;
    END IF;
  END IF;

  IF p_client_request_id IS NULL OR LENGTH(TRIM(p_client_request_id)) < 8 THEN
    RAISE EXCEPTION 'A valid client_request_id is required.';
  END IF;

  IF p_payment_method NOT IN ('Cash', 'UPI', 'Card', 'Other') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_payment_method;
  END IF;

  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Discount must be non-negative.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must contain at least one line item.';
  END IF;

  -- Idempotency check: return existing completed sale without double-deducting stock
  SELECT * INTO v_existing_sale
  FROM public.sales
  WHERE client_request_id = TRIM(p_client_request_id)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', v_existing_sale.id,
      'invoice_number', v_existing_sale.invoice_number,
      'client_request_id', v_existing_sale.client_request_id,
      'customer_id', v_existing_sale.customer_id,
      'customer_name', v_existing_sale.customer_name,
      'customer_phone', v_existing_sale.customer_phone,
      'customer_email', v_existing_sale.customer_email,
      'user_id', v_existing_sale.user_id,
      'auth_user_id', v_existing_sale.auth_user_id,
      'user_name', v_existing_sale.user_name,
      'sale_date', v_existing_sale.sale_date,
      'subtotal', v_existing_sale.subtotal,
      'discount', v_existing_sale.discount,
      'tax', v_existing_sale.tax,
      'tax_percentage_applied', v_existing_sale.tax_percentage_applied,
      'total_amount', v_existing_sale.total_amount,
      'payment_method', v_existing_sale.payment_method,
      'status', v_existing_sale.status,
      'items', v_existing_sale.items,
      'idempotent_replay', true
    );
  END IF;

  SELECT tax_percentage, timezone
  INTO v_tax_pct, v_timezone
  FROM public.business_settings
  WHERE id = 1;

  IF v_tax_pct IS NULL THEN
    RAISE EXCEPTION 'Business tax rate is not configured in business_settings.';
  END IF;

  FOR v_item_elem IN
    SELECT elem FROM jsonb_array_elements(p_items) AS elem
  LOOP
    IF jsonb_typeof(v_item_elem) <> 'object'
       OR COALESCE(v_item_elem ->> 'product_id', '') !~ '^[1-9][0-9]*$'
       OR COALESCE(v_item_elem ->> 'quantity', '') !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'Each sale item must be an object with positive integer product_id and quantity.';
    END IF;
  END LOOP;

  FOR v_line IN
    SELECT
      (elem ->> 'product_id')::BIGINT AS product_id,
      SUM((elem ->> 'quantity')::INTEGER)::INTEGER AS qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'product_id')::BIGINT
    ORDER BY (elem ->> 'product_id')::BIGINT ASC
  LOOP
    IF v_line.qty IS NULL OR v_line.qty <= 0 THEN
      RAISE EXCEPTION 'Each sale item quantity must be greater than zero.';
    END IF;

    SELECT * INTO v_prod
    FROM public.products
    WHERE id = v_line.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product ID % was not found.', v_line.product_id;
    END IF;

    IF v_prod.quantity < v_line.qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%". Available: %, Requested: %.',
        v_prod.name, v_prod.quantity, v_line.qty;
    END IF;

    v_line_total := ROUND(v_prod.selling_price * v_line.qty, 2);
    v_subtotal := ROUND(v_subtotal + v_line_total, 2);

    v_items_out := v_items_out || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_prod.id,
        'product_name', v_prod.name,
        'quantity', v_line.qty,
        'unit_price', v_prod.selling_price,
        'total_price', v_line_total
      )
    );
  END LOOP;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount cannot exceed order subtotal.';
  END IF;

  v_taxable := ROUND(GREATEST(0, v_subtotal - v_discount), 2);
  v_tax := ROUND(v_taxable * (v_tax_pct / 100.0), 2);
  v_total := ROUND(v_taxable + v_tax, 2);

  v_year := TO_CHAR(v_now AT TIME ZONE COALESCE(NULLIF(v_timezone, ''), 'Asia/Kolkata'), 'YYYY');

  INSERT INTO public.sales (
    invoice_number,
    client_request_id,
    customer_id,
    customer_name,
    customer_phone,
    customer_email,
    user_id,
    auth_user_id,
    user_name,
    sale_date,
    subtotal,
    discount,
    tax,
    tax_percentage_applied,
    total_amount,
    payment_method,
    status,
    items,
    created_at
  )
  VALUES (
    'PENDING-' || REPLACE(gen_random_uuid()::TEXT, '-', ''),
    TRIM(p_client_request_id),
    p_customer_id,
    COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Walk-in Customer'),
    NULLIF(TRIM(COALESCE(p_customer_phone, '')), ''),
    NULLIF(TRIM(COALESCE(p_customer_email, '')), ''),
    NULL,
    v_actor_uid,
    COALESCE(NULLIF(TRIM(p_user_name), ''), 'Authenticated User'),
    v_now,
    v_subtotal,
    v_discount,
    v_tax,
    v_tax_pct,
    v_total,
    p_payment_method,
    'Paid',
    v_items_out,
    v_now
  )
  RETURNING id INTO v_sale_id;

  v_invoice_number := 'INV-' || v_year || '-' || v_sale_id::TEXT;
  UPDATE public.sales SET invoice_number = v_invoice_number WHERE id = v_sale_id;

  FOR v_line IN
    SELECT
      (elem ->> 'product_id')::BIGINT AS product_id,
      (elem ->> 'product_name')::TEXT AS product_name,
      (elem ->> 'quantity')::INTEGER AS qty,
      (elem ->> 'unit_price')::NUMERIC(12,2) AS unit_price,
      (elem ->> 'total_price')::NUMERIC(12,2) AS total_price
    FROM jsonb_array_elements(v_items_out) AS elem
  LOOP
    SELECT * INTO v_prod FROM public.products WHERE id = v_line.product_id;
    v_new_qty := v_prod.quantity - v_line.qty;
    v_new_status := CASE
      WHEN v_new_qty <= 5 THEN 'Critical'
      WHEN v_new_qty <= v_prod.reorder_level THEN 'Low Stock'
      ELSE 'In Stock'
    END;

    UPDATE public.products
    SET quantity = v_new_qty,
        status = v_new_status,
        updated_at = v_now
    WHERE id = v_prod.id;

    INSERT INTO public.sale_items (
      sale_id, product_id, product_name, quantity, unit_price, total_price, created_at
    ) VALUES (
      v_sale_id, v_prod.id, v_prod.name, v_line.qty, v_line.unit_price, v_line.total_price, v_now
    );

    INSERT INTO public.stock_movements (
      product_id, product_name, movement_type, quantity, reference_id, notes, auth_user_id, created_at
    ) VALUES (
      v_prod.id,
      v_prod.name,
      'sale',
      -v_line.qty,
      v_invoice_number,
      'Sold via ' || p_payment_method || ' to ' || COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Walk-in Customer'),
      v_actor_uid,
      v_now
    );
  END LOOP;

  IF p_customer_id IS NOT NULL THEN
    PERFORM set_config('app.internal_sale_rpc', 'on', true);
    UPDATE public.customers
    SET total_purchases = COALESCE(total_purchases, 0) + 1,
        total_spent = ROUND(COALESCE(total_spent, 0) + v_total, 2),
        avg_order_value = ROUND((COALESCE(total_spent, 0) + v_total) / (COALESCE(total_purchases, 0) + 1), 2)
    WHERE id = p_customer_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_sale_id,
    'invoice_number', v_invoice_number,
    'client_request_id', TRIM(p_client_request_id),
    'customer_id', p_customer_id,
    'customer_name', COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Walk-in Customer'),
    'customer_phone', NULLIF(TRIM(COALESCE(p_customer_phone, '')), ''),
    'customer_email', NULLIF(TRIM(COALESCE(p_customer_email, '')), ''),
    'user_id', NULL,
    'auth_user_id', v_actor_uid,
    'user_name', COALESCE(NULLIF(TRIM(p_user_name), ''), 'Authenticated User'),
    'sale_date', v_now,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'tax', v_tax,
    'tax_percentage_applied', v_tax_pct,
    'total_amount', v_total,
    'payment_method', p_payment_method,
    'status', 'Paid',
    'items', v_items_out,
    'idempotent_replay', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_sale(TEXT, BIGINT, TEXT, TEXT, TEXT, JSONB, NUMERIC, TEXT, TEXT) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.process_sale(TEXT, BIGINT, TEXT, TEXT, TEXT, JSONB, NUMERIC, TEXT, TEXT) TO authenticated;

COMMIT;
