import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  ShoppingCart,
  User,
  Plus,
  Minus,
  Trash2,
  CheckCircle,
  CreditCard,
  Banknote,
  QrCode,
  Tag,
  Receipt,
  AlertTriangle,
  X,
  Package,
  Database,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useInventory } from '../context/InventoryContext';
import { Product, PaymentMethod, Sale } from '../types';
import { formatCurrency } from '../utils/formatters';
import { showToast } from '../components/common/Toast';
import { InvoiceModal } from '../components/sales/InvoiceModal';
import { ProductThumbnail } from '../components/common/ProductThumbnail';
import { evaluateSettingsReadiness } from '../utils/analytics';

interface CartItem {
  product: Product;
  quantity: number;
}

interface NewSaleProps {
  onNavigate?: (page: string) => void;
}

function createRequestUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const NewSale: React.FC<NewSaleProps> = ({ onNavigate }) => {
  const { products, customers, createSale, settings, setIsSupabaseModalOpen } = useInventory();

  const [selectedCustomerId, setSelectedCustomerId] = useState<number | 'walkin'>('walkin');
  const [walkinName, setWalkinName] = useState('Walk-in Customer');
  const [walkinPhone, setWalkinPhone] = useState('');

  const [searchProductQuery, setSearchProductQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Idempotency key: preserved across duplicate clicks/retries of the same checkout attempt
  const idempotencyKeyRef = useRef<string>(createRequestUuid());
  const rotateIdempotencyKey = () => {
    idempotencyKeyRef.current = createRequestUuid();
  };

  const readiness = useMemo(() => evaluateSettingsReadiness(settings), [settings]);

  const availableProducts = useMemo(() => {
    const query = searchProductQuery.trim().toLowerCase();
    return products.filter(p => {
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        p.sku.toLowerCase().includes(query)
      );
    });
  }, [products, searchProductQuery]);

  const handleAddToCart = (product: Product) => {
    if (product.quantity <= 0) {
      showToast('Out of Stock', 'error', `${product.name} has zero available stock.`);
      return;
    }

    setCheckoutError(null);
    rotateIdempotencyKey();
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.quantity) {
          showToast('Stock Limit Reached', 'warning', `Cannot add more than ${product.quantity} units.`);
          return prev;
        }
        return prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleUpdateQuantity = (productId: number, delta: number) => {
    setCheckoutError(null);
    rotateIdempotencyKey();
    setCart(prev => {
      return prev
        .map(item => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            if (newQty > item.product.quantity) {
              showToast('Stock Limit Reached', 'warning', `Maximum available is ${item.product.quantity} units.`);
              return item;
            }
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter(Boolean) as CartItem[];
    });
  };

  const handleRemoveFromCart = (productId: number) => {
    setCheckoutError(null);
    rotateIdempotencyKey();
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCheckoutError(null);
    rotateIdempotencyKey();
    setCart([]);
    setDiscountAmount(0);
  };

  const subtotal = useMemo(() => {
    return cart.reduce((acc, it) => acc + it.product.selling_price * it.quantity, 0);
  }, [cart]);

  const discount = Math.min(subtotal, Math.max(0, Number.isFinite(discountAmount) ? discountAmount : 0));
  const taxableAmount = Math.max(0, subtotal - discount);
  const taxPct = readiness.isTaxConfigured ? (settings.tax_percentage as number) : null;
  const tax = taxPct !== null ? Math.round(taxableAmount * (taxPct / 100) * 100) / 100 : 0;
  const grandTotal = Math.round((taxableAmount + tax) * 100) / 100;

  const handleCompleteSale = async () => {
    if (isSubmitting) return;
    setCheckoutError(null);

    if (cart.length === 0) {
      showToast('Cart is Empty', 'warning', 'Please add at least one product to check out.');
      return;
    }

    if (!readiness.isTaxConfigured) {
      const msg = 'Configure a valid tax/GST percentage (including 0% if tax-exempt) in Settings before completing sales.';
      setCheckoutError(msg);
      showToast('Tax Rate Not Configured', 'error', msg);
      return;
    }

    setIsSubmitting(true);

    try {
      const selectedCustomer =
        selectedCustomerId !== 'walkin'
          ? customers.find(c => c.id === selectedCustomerId)
          : null;

      const sale = await createSale({
        client_request_id: idempotencyKeyRef.current,
        customer_id: selectedCustomer ? selectedCustomer.id : null,
        customer_name: selectedCustomer ? selectedCustomer.name : walkinName.trim() || 'Walk-in Customer',
        customer_phone: selectedCustomer ? selectedCustomer.phone : walkinPhone.trim() || undefined,
        customer_email: selectedCustomer ? selectedCustomer.email : undefined,
        items: cart.map(it => ({
          product_id: it.product.id,
          quantity: it.quantity,
        })),
        discount,
        payment_method: paymentMethod,
      });

      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.7 },
      });

      showToast(
        'Sale Completed & Verified',
        'success',
        `Generated ${sale.invoice_number} for ${formatCurrency(sale.total_amount)}.`
      );
      setCompletedSale(sale);
      setCart([]);
      setDiscountAmount(0);
      rotateIdempotencyKey();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sale.';
      setCheckoutError(msg);
      showToast('Transaction Failed', 'error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
              Point of Sale (POS) &bull; Create New Sale
            </h1>
            <button
              type="button"
              onClick={() => setIsSupabaseModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[#E5E9DF] bg-[#E8F0DE] text-[11px] font-semibold text-[#242820] hover:bg-[#DCE8CE] transition cursor-pointer"
            >
              <Database className="h-3 w-3 text-[#4B7A2C]" />
              <span>Supabase Schema</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-[#596054]">
            Server-verified checkout with idempotent protection and configured tax calculation
          </p>
        </div>

        <div className="flex items-center gap-2">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={handleClearCart}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E97979]/50 bg-[#E97979]/15 px-3.5 py-1.5 text-xs font-semibold text-[#9B3333] hover:bg-[#E97979]/25 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Cart</span>
            </button>
          )}
        </div>
      </div>

      {!readiness.isTaxConfigured && (
        <div
          role="alert"
          className="rounded-2xl border border-[#F2B85B]/60 bg-[#F2B85B]/15 p-4 text-xs text-[#242820] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-[#8F5808] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Tax / GST rate is not configured yet</p>
              <p className="text-[#596054] mt-0.5">
                Checkout is blocked until the store tax rate (0% to 30%) is configured in System Settings.
              </p>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="rounded-xl bg-[#A3CC68] hover:bg-[#93BE58] px-3.5 py-1.5 font-bold text-[#242820] shrink-0 cursor-pointer"
            >
              Configure Tax in Settings
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-white p-4 shadow-sm border border-[#E5E9DF]">
            <div className="flex items-center gap-2 mb-3">
              <User className="h-4 w-4 text-[#4B7A2C]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#242820]">
                Step 1: Customer Profile
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="pos-customer-select" className="font-semibold text-[#596054] block mb-1">
                  Customer Type
                </label>
                <select
                  id="pos-customer-select"
                  value={selectedCustomerId}
                  onChange={e =>
                    setSelectedCustomerId(
                      e.target.value === 'walkin' ? 'walkin' : Number(e.target.value)
                    )
                  }
                  className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-xs text-[#242820] focus:border-[#4B7A2C] focus:outline-none"
                >
                  <option value="walkin">Walk-in Customer (Guest)</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              {selectedCustomerId === 'walkin' ? (
                <div>
                  <label htmlFor="pos-walkin-name" className="font-semibold text-[#596054] block mb-1">
                    Customer Name / Mobile
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="pos-walkin-name"
                      type="text"
                      value={walkinName}
                      onChange={e => setWalkinName(e.target.value)}
                      placeholder="Name"
                      className="w-1/2 rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-xs text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:outline-none"
                    />
                    <input
                      aria-label="Customer mobile number"
                      type="text"
                      value={walkinPhone}
                      onChange={e => setWalkinPhone(e.target.value)}
                      placeholder="Phone"
                      className="w-1/2 rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-xs text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-center rounded-xl bg-[#E8F0DE] border border-[#E5E9DF] p-2.5 text-xs text-[#242820]">
                  <span className="font-bold">
                    {customers.find(c => c.id === selectedCustomerId)?.name}
                  </span>
                  <span className="text-[11px] text-[#596054]">
                    {customers.find(c => c.id === selectedCustomerId)?.phone}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-sm border border-[#E5E9DF] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-[#4B7A2C]" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#242820]">
                  Step 2: Select Products ({availableProducts.length})
                </h2>
              </div>

              <div className="relative max-w-xs w-full">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#596054]" />
                <input
                  aria-label="Search products by name or SKU"
                  type="text"
                  value={searchProductQuery}
                  onChange={e => setSearchProductQuery(e.target.value)}
                  placeholder="Scan or search products..."
                  className="w-full rounded-xl border border-[#E5E9DF] bg-white py-1.5 pl-8 pr-3 text-xs text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-[500px] overflow-y-auto pr-1">
              {availableProducts.length === 0 ? (
                <div className="col-span-full py-16 text-center text-xs text-[#596054]">
                  <Package className="mx-auto h-8 w-8 text-[#596054]/50 mb-2" />
                  <p className="font-semibold text-[#242820]">No products available in inventory</p>
                  <p className="text-[11px] text-[#596054] mt-1">
                    Add products under Inventory to start processing sales.
                  </p>
                </div>
              ) : (
                availableProducts.map(prod => {
                  const inCartItem = cart.find(c => c.product.id === prod.id);
                  const isOutOfStock = prod.quantity <= 0;

                  return (
                    <button
                      key={prod.id}
                      type="button"
                      disabled={isOutOfStock}
                      onClick={() => handleAddToCart(prod)}
                      className={`group relative flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                        isOutOfStock
                          ? 'border-[#E5E9DF] bg-[#F1F3EB] opacity-60 cursor-not-allowed'
                          : inCartItem
                          ? 'border-[#4B7A2C] bg-[#E8F0DE] shadow-xs cursor-pointer'
                          : 'border-[#E5E9DF] bg-white hover:border-[#A3CC68] hover:shadow-xs cursor-pointer'
                      }`}
                    >
                      <div className="w-full">
                        <div className="relative mb-2 aspect-video overflow-hidden rounded-lg bg-[#F1F3EB] flex items-center justify-center">
                          <ProductThumbnail
                            src={prod.image_url}
                            alt={prod.name}
                            className="h-full w-full flex items-center justify-center"
                            iconClassName="h-7 w-7 text-[#596054]/50"
                          />
                          <span className="absolute top-1 right-1 rounded-md bg-white/95 border border-[#E5E9DF] px-1.5 py-0.5 text-[10px] font-bold text-[#242820] tabular-nums">
                            {prod.quantity} in stock
                          </span>
                        </div>

                        <h4 className="text-xs font-bold text-[#242820] line-clamp-2 leading-tight">
                          {prod.name}
                        </h4>
                        <p className="mt-0.5 text-[10px] text-[#596054] font-mono">{prod.sku}</p>
                      </div>

                      <div className="mt-3 w-full flex items-center justify-between border-t border-[#E5E9DF] pt-2">
                        <span className="font-mono text-xs font-bold text-[#4B7A2C] tabular-nums">
                          {formatCurrency(prod.selling_price)}
                        </span>

                        {inCartItem ? (
                          <span className="flex h-6 items-center justify-center rounded-lg bg-[#A3CC68] px-2 text-[11px] font-bold text-[#242820] shadow-xs tabular-nums">
                            {inCartItem.quantity} in cart
                          </span>
                        ) : (
                          <span className="rounded-lg bg-[#E8F0DE] p-1.5 text-[#242820] group-hover:bg-[#A3CC68] transition-colors">
                            <Plus className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
            <div className="flex items-center justify-between border-b border-[#E5E9DF] pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-[#4B7A2C]" />
                <h3 className="text-sm font-bold text-[#242820]">Current Cart</h3>
              </div>
              <span className="rounded-full bg-[#E8F0DE] border border-[#E5E9DF] px-2.5 py-0.5 text-xs font-bold text-[#242820] tabular-nums">
                {cart.reduce((a, b) => a + b.quantity, 0)} items
              </span>
            </div>

            <div className="mt-4 max-h-72 overflow-y-auto divide-y divide-[#E5E9DF]">
              {cart.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#596054]">
                  <ShoppingCart className="mx-auto h-8 w-8 text-[#596054]/40 mb-2" />
                  Cart is empty. Select products from the left to start sale.
                </div>
              ) : (
                cart.map(item => (
                  <div key={item.product.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#242820] truncate">
                        {item.product.name}
                      </p>
                      <p className="text-[11px] text-[#596054] font-mono tabular-nums">
                        {formatCurrency(item.product.selling_price)} each
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center rounded-lg border border-[#E5E9DF] bg-[#F1F3EB]">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.product.name}`}
                          onClick={() => handleUpdateQuantity(item.product.id, -1)}
                          className="p-1 text-[#242820] hover:bg-[#E8F0DE] rounded-l-lg transition-colors cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center font-mono font-bold text-[#242820] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.product.name}`}
                          onClick={() => handleUpdateQuantity(item.product.id, 1)}
                          className="p-1 text-[#242820] hover:bg-[#E8F0DE] rounded-r-lg transition-colors cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="w-20 text-right font-mono font-bold text-[#242820] tabular-nums">
                        {formatCurrency(item.product.selling_price * item.quantity)}
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${item.product.name} from cart`}
                        onClick={() => handleRemoveFromCart(item.product.id)}
                        className="p-1 text-[#596054] hover:text-[#9B3333] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 border-t border-[#E5E9DF] pt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-[#596054]">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-[#242820] tabular-nums">
                  {formatCurrency(subtotal)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <label htmlFor="pos-discount" className="text-[#596054] flex items-center gap-1">
                  <Tag className="h-3 w-3" /> Discount (₹)
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  min="0"
                  max={subtotal}
                  step="0.01"
                  value={discountAmount || ''}
                  onChange={e => {
                    const parsed = parseFloat(e.target.value);
                    setDiscountAmount(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                    rotateIdempotencyKey();
                  }}
                  placeholder="0"
                  className="w-24 rounded-lg border border-[#E5E9DF] bg-white px-2 py-1 text-right font-mono text-xs text-[#242820] focus:border-[#4B7A2C] focus:outline-none tabular-nums"
                />
              </div>

              <div className="flex items-center justify-between text-[#596054]">
                <span>
                  {taxPct !== null ? `GST Tax (${taxPct}%)` : 'GST Tax (Not Configured)'}
                </span>
                <span className="font-mono font-semibold text-[#242820] tabular-nums">
                  {taxPct !== null ? `+${formatCurrency(tax)}` : '—'}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[#E5E9DF] pt-2 text-sm font-bold text-[#242820]">
                <span>Grand Total</span>
                <span className="font-mono text-lg text-[#4B7A2C] tabular-nums">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <span className="text-xs font-semibold text-[#242820] block">
                Payment Method
              </span>
              <div className="grid grid-cols-4 gap-2 text-xs font-semibold">
                {(['UPI', 'Card', 'Cash', 'Other'] as PaymentMethod[]).map(pm => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm);
                      rotateIdempotencyKey();
                    }}
                    className={`flex flex-col items-center justify-center rounded-xl border p-2.5 transition-all cursor-pointer ${
                      paymentMethod === pm
                        ? 'border-[#93BE58] bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                        : 'border-[#E5E9DF] bg-white text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820]'
                    }`}
                  >
                    {pm === 'UPI' && <QrCode className="h-4 w-4 mb-1" />}
                    {pm === 'Card' && <CreditCard className="h-4 w-4 mb-1" />}
                    {pm === 'Cash' && <Banknote className="h-4 w-4 mb-1" />}
                    {pm === 'Other' && <Receipt className="h-4 w-4 mb-1" />}
                    <span>{pm}</span>
                  </button>
                ))}
              </div>
            </div>

            {checkoutError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-[#E97979]/50 bg-[#E97979]/15 p-3 text-xs text-[#9B3333]"
              >
                {checkoutError}
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || isSubmitting || !readiness.isTaxConfigured}
              onClick={handleCompleteSale}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A3CC68] py-3 text-sm font-bold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              <CheckCircle className="h-4 w-4" />
              <span>
                {isSubmitting
                  ? 'Processing Sale...'
                  : `Complete Sale (${formatCurrency(grandTotal)})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      <InvoiceModal
        sale={completedSale}
        isOpen={!!completedSale}
        onClose={() => setCompletedSale(null)}
      />
    </div>
  );
};
