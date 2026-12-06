import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Download,
  Eye,
  Edit,
  Trash2,
  Package,
  History,
  TrendingUp,
  AlertCircle,
  ExternalLink,
  Database,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { Product } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { ProductThumbnail } from '../components/common/ProductThumbnail';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';
import { formatCurrency, formatDate, exportToCSV } from '../utils/formatters';
import { getZonedCalendarParts, validateProductFormInput } from '../utils/analytics';
import { sanitizeImageUrl } from '../utils/saleValidation';
import { uploadFileToFirebaseStorage } from '../services/firebase';

interface ProductsPageProps {
  onNavigate?: (page: string) => void;
  onNavigateToForecast?: (productId: number) => void;
}

export const Products: React.FC<ProductsPageProps> = ({
  onNavigate,
  onNavigateToForecast,
}) => {
  const {
    products,
    categories,
    suppliers,
    settings,
    syncStatus,
    pendingSyncCount,
    createProduct,
    updateProduct,
    deleteProduct,
    adjustStock,
    stockMovements,
    sales,
    setIsSupabaseModalOpen,
  } = useInventory();

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name-asc');

  // Modals
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<number | null>(null);
  const [quickRestockProduct, setQuickRestockProduct] = useState<Product | null>(null);
  const [restockAmount, setRestockAmount] = useState<number>(10);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // Form State for Add / Edit
  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    category_id: 0,
    supplier_id: 0,
    cost_price: '',
    selling_price: '',
    quantity: '',
    reorder_level: '10',
    description: '',
    image_url: '',
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const missingPrerequisites = categories.length === 0 || suppliers.length === 0;

  // Filter & Sort Logic
  const filteredProducts = useMemo(() => {
    return products
      .filter(p => {
        const matchesSearch =
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.sku.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesCategory =
          selectedCategory === 'all' || String(p.category_id) === selectedCategory;
        const matchesStatus =
          selectedStatus === 'all' ||
          (selectedStatus === 'critical' && p.quantity <= 5) ||
          (selectedStatus === 'low' && p.quantity <= p.reorder_level && p.quantity > 5) ||
          (selectedStatus === 'in-stock' && p.quantity > p.reorder_level);

        return matchesSearch && matchesCategory && matchesStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
        if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
        if (sortBy === 'price-asc') return a.selling_price - b.selling_price;
        if (sortBy === 'price-desc') return b.selling_price - a.selling_price;
        if (sortBy === 'stock-asc') return a.quantity - b.quantity;
        if (sortBy === 'stock-desc') return b.quantity - a.quantity;
        return 0;
      });
  }, [products, searchQuery, selectedCategory, selectedStatus, sortBy]);

  // Handle Open Create Modal
  const handleOpenCreate = () => {
    setEditingProduct(null);
    setFormData({
      name: '',
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      category_id: categories[0]?.id || 0,
      supplier_id: suppliers[0]?.id || 0,
      cost_price: '',
      selling_price: '',
      quantity: '',
      reorder_level: '10',
      description: '',
      image_url: '',
    });
    setFormErrors({});
    setIsAddEditModalOpen(true);
  };

  // Handle Open Edit Modal
  const handleOpenEdit = (prod: Product) => {
    setEditingProduct(prod);
    setFormData({
      name: prod.name,
      sku: prod.sku,
      category_id: prod.category_id || categories[0]?.id || 0,
      supplier_id: prod.supplier_id || suppliers[0]?.id || 0,
      cost_price: String(prod.cost_price),
      selling_price: String(prod.selling_price),
      quantity: String(prod.quantity),
      reorder_level: String(prod.reorder_level),
      description: prod.description || '',
      image_url: prod.image_url || '',
    });
    setFormErrors({});
    setIsAddEditModalOpen(true);
  };

  // Form Validation & Submit
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cost = parseFloat(formData.cost_price);
    const selling = parseFloat(formData.selling_price);
    const qty = Number(formData.quantity);
    const reorder = Number(formData.reorder_level);

    const errors = validateProductFormInput({
      name: formData.name,
      sku: formData.sku,
      category_id: Number(formData.category_id),
      supplier_id: Number(formData.supplier_id),
      cost_price: cost,
      selling_price: selling,
      quantity: qty,
      reorder_level: reorder,
      categories,
      suppliers,
      existingProducts: products,
      editingProductId: editingProduct?.id,
    });

    const trimmedImg = formData.image_url.trim();
    if (trimmedImg && !sanitizeImageUrl(trimmedImg)) {
      errors.image_url = 'Image URL must use http:// or https://';
    }

    if (!errors.selling_price && Number.isFinite(cost) && Number.isFinite(selling) && cost > selling) {
      errors.selling_price = 'Selling price should normally be greater than cost price';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingProduct) {
        const res = await updateProduct(editingProduct.id, {
          name: formData.name.trim(),
          sku: formData.sku.trim().toUpperCase(),
          category_id: Number(formData.category_id),
          supplier_id: Number(formData.supplier_id),
          cost_price: cost,
          selling_price: selling,
          quantity: qty,
          reorder_level: reorder,
          description: formData.description.trim(),
          image_url: sanitizeImageUrl(trimmedImg) || '',
        });
        if (res.synced) {
          showToast('Product Updated', 'success', `"${formData.name}" updated & synced to Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; update queued for retry.'
          );
        }
      } else {
        const res = await createProduct({
          name: formData.name.trim(),
          sku: formData.sku.trim().toUpperCase(),
          category_id: Number(formData.category_id),
          supplier_id: Number(formData.supplier_id),
          cost_price: cost,
          selling_price: selling,
          quantity: qty,
          reorder_level: reorder,
          description: formData.description.trim(),
          image_url: sanitizeImageUrl(trimmedImg) || '',
        });
        if (res.synced) {
          showToast('Product Added', 'success', `"${formData.name}" added & synced to Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; new product queued for retry.'
          );
        }
      }

      setIsAddEditModalOpen(false);
    } catch (err: unknown) {
      showToast('Error', 'error', err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!deletingProductId) return;
    const prod = products.find(p => p.id === deletingProductId);
    try {
      const res = await deleteProduct(deletingProductId);
      if (res.synced) {
        showToast('Product Deleted', 'info', `"${prod?.name || 'Product'}" removed from catalog & Supabase.`);
      } else {
        showToast(
          'Removed Locally — Sync Pending',
          'warning',
          res.syncError || 'Cloud delete queued for retry.'
        );
      }
    } catch (err: unknown) {
      showToast('Action Denied', 'error', err instanceof Error ? err.message : 'Could not delete product.');
    } finally {
      setDeletingProductId(null);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    const exportData = filteredProducts.map(p => ({
      ID: p.id,
      Name: p.name,
      SKU: p.sku,
      Category: p.category_name,
      Supplier: p.supplier_name,
      CostPrice: p.cost_price,
      SellingPrice: p.selling_price,
      CurrentStock: p.quantity,
      ReorderLevel: p.reorder_level,
      Status: p.status,
    }));
    const dateKey =
      getZonedCalendarParts(new Date(), settings.timezone)?.dateKey ||
      new Date().toISOString().split('T')[0];
    exportToCSV(exportData, `Apex_Inventory_Export_${dateKey}`);
    showToast('Inventory Exported', 'success', `${exportData.length} products exported to CSV.`);
  };

  // Details Modal Data: Stock Movements & Recent Sales for this product
  const productMovements = useMemo(() => {
    if (!viewingProduct) return [];
    return stockMovements.filter(m => m.product_id === viewingProduct.id).slice(0, 10);
  }, [viewingProduct, stockMovements]);

  const productRecentSales = useMemo(() => {
    if (!viewingProduct) return [];
    const list: { invoice: string; customer: string; date: string; qty: number; total: number }[] = [];
    sales.forEach(s => {
      s.items.forEach(it => {
        if (it.product_id === viewingProduct.id) {
          list.push({
            invoice: s.invoice_number,
            customer: s.customer_name,
            date: s.sale_date,
            qty: it.quantity,
            total: it.total_price,
          });
        }
      });
    });
    return list.slice(0, 8);
  }, [viewingProduct, sales]);

  return (
    <div className="space-y-6">
      {/* 13. Top controls header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Inventory &amp; Products
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Total {products.length} catalog items &bull; Stock monitoring and warehouse intake
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsSupabaseModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer"
          >
            <Database className="h-3.5 w-3.5 text-[#2E5918]" />
            <span>
              {syncStatus === 'error' || pendingSyncCount > 0
                ? `Sync Pending (${pendingSyncCount})`
                : syncStatus === 'syncing'
                ? 'Syncing...'
                : 'Supabase Sync'}
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                syncStatus === 'error' || pendingSyncCount > 0
                  ? 'bg-[#D97706]'
                  : syncStatus === 'synced'
                  ? 'bg-[#4B7A2C]'
                  : 'bg-[#596054]'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-3.5 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#DCE8CE] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            title="Add new product"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {missingPrerequisites && (
        <div className="rounded-2xl border border-[#F2B85B]/60 bg-[#F2B85B]/10 p-4 text-xs text-[#242820] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-[#8F5808] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#242820]">
                Setup required before adding products
              </p>
              <p className="text-[#596054] mt-0.5">
                {categories.length === 0 && suppliers.length === 0
                  ? 'Your catalog has no categories or suppliers yet. Add at least one category and one supplier first.'
                  : categories.length === 0
                  ? 'No product categories exist yet. Create a category before adding products.'
                  : 'No suppliers exist yet. Add a supplier before adding products.'}
              </p>
            </div>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {categories.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('categories')}
                  className="rounded-xl bg-[#A3CC68] hover:bg-[#93BE58] px-3 py-1.5 font-semibold text-[#242820] cursor-pointer"
                >
                  + Add Category
                </button>
              )}
              {suppliers.length === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('suppliers')}
                  className="rounded-xl border border-[#E5E9DF] bg-white hover:bg-[#E8F0DE] px-3 py-1.5 font-semibold text-[#242820] cursor-pointer"
                >
                  + Add Supplier
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm border border-[#E5E9DF] md:flex-row md:items-center md:justify-between">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
          <input
            type="text"
            aria-label="Search products by name or SKU"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search products by name or SKU..."
            className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:ring-2 focus:ring-[#A3CC68]/25 focus:outline-none"
          />
        </div>

        {/* Filter dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filter */}
          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="rounded-xl border border-[#E5E9DF] bg-white px-3 py-2 text-xs text-[#242820] focus:border-[#A3CC68] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Stock Status Filter */}
          <select
            aria-label="Filter by stock status"
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
            className="rounded-xl border border-[#E5E9DF] bg-white px-3 py-2 text-xs text-[#242820] focus:border-[#A3CC68] focus:outline-none"
          >
            <option value="all">All Status</option>
            <option value="in-stock">In Stock</option>
            <option value="low">Low Stock</option>
            <option value="critical">Critical Stock (&le;5)</option>
          </select>

          {/* Sort By */}
          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            className="rounded-xl border border-[#E5E9DF] bg-white px-3 py-2 text-xs text-[#242820] focus:border-[#A3CC68] focus:outline-none"
          >
            <option value="name-asc">Sort: Name (A-Z)</option>
            <option value="name-desc">Sort: Name (Z-A)</option>
            <option value="price-asc">Sort: Price (Low to High)</option>
            <option value="price-desc">Sort: Price (High to Low)</option>
            <option value="stock-asc">Sort: Stock (Low to High)</option>
            <option value="stock-desc">Sort: Stock (High to Low)</option>
          </select>
        </div>
      </div>

      {/* 13. Products Table */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm border border-[#E5E9DF]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E9DF] bg-[#E8F0DE] text-[#242820]">
                <th className="py-3.5 pl-6 font-semibold">Product</th>
                <th className="py-3.5 font-semibold">SKU</th>
                <th className="py-3.5 font-semibold">Category</th>
                <th className="py-3.5 font-semibold">Supplier</th>
                <th className="py-3.5 text-right font-semibold">Cost Price</th>
                <th className="py-3.5 text-right font-semibold">Selling Price</th>
                <th className="py-3.5 text-center font-semibold">Stock</th>
                <th className="py-3.5 text-center font-semibold">Status</th>
                <th className="py-3.5 pr-6 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF] bg-white">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-[#596054]">
                    <Package className="mx-auto h-8 w-8 text-[#596054]/50 mb-2" />
                    No products found matching the criteria.
                  </td>
                </tr>
              ) : (
                filteredProducts.map(prod => (
                  <tr
                    key={prod.id}
                    className="hover:bg-[#F1F3EB]/60 transition-colors"
                  >
                    {/* Product Name & Thumbnail */}
                    <td className="py-3 pl-6">
                      <div className="flex items-center gap-3">
                        <ProductThumbnail
                          src={prod.image_url}
                          alt={prod.name}
                          className="h-10 w-10 rounded-lg bg-[#F1F3EB] border border-[#E5E9DF] flex items-center justify-center overflow-hidden shrink-0"
                        />
                        <div className="min-w-0 max-w-xs">
                          <p className="font-semibold text-[#242820] truncate">
                            {prod.name}
                          </p>
                          <p className="text-[11px] text-[#596054] truncate">{prod.description}</p>
                        </div>
                      </div>
                    </td>

                    {/* SKU */}
                    <td className="py-3 font-mono font-bold text-[#242820]">
                      {prod.sku}
                    </td>

                    {/* Category */}
                    <td className="py-3 text-[#596054]">
                      {prod.category_name}
                    </td>

                    {/* Supplier */}
                    <td className="py-3 text-[#596054] max-w-[140px] truncate">
                      {prod.supplier_name}
                    </td>

                    {/* Cost */}
                    <td className="py-3 text-right font-mono tabular-nums text-[#596054]">
                      {formatCurrency(prod.cost_price)}
                    </td>

                    {/* Selling */}
                    <td className="py-3 text-right font-mono tabular-nums font-bold text-[#242820]">
                      {formatCurrency(prod.selling_price)}
                    </td>

                    {/* Stock */}
                    <td className="py-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickRestockProduct(prod);
                          setRestockAmount(10);
                        }}
                        title="Click to quickly restock"
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono tabular-nums text-xs font-bold text-[#242820] hover:bg-[#E8F0DE] transition-colors cursor-pointer"
                      >
                        {prod.quantity}
                        <span className="text-[10px] text-[#596054] font-normal">
                          / {prod.reorder_level}
                        </span>
                      </button>
                    </td>

                    {/* Status */}
                    <td className="py-3 text-center">
                      <StatusBadge status={prod.status || 'In Stock'} size="sm" />
                    </td>

                    {/* Actions */}
                    <td className="py-3 pr-6 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingProduct(prod)}
                          aria-label={`View details for ${prod.name}`}
                          title="View Details"
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#242820] cursor-pointer"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(prod)}
                          aria-label={`Edit ${prod.name}`}
                          title="Edit Product"
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#2E5918] cursor-pointer"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingProductId(prod.id)}
                          aria-label={`Delete ${prod.name}`}
                          title="Delete Product"
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E97979]/15 hover:text-[#9E3535] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 14. Add / Edit Product Modal */}
      <Modal
        isOpen={isAddEditModalOpen}
        onClose={() => setIsAddEditModalOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle="Ensure SKU is unique and prices are entered correctly in INR"
        maxWidth="2xl"
      >
        <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                Product Name *
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Wireless Mouse"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              {formErrors.name && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.name}</p>
              )}
            </div>

            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                SKU (Stock Keeping Unit) *
              </label>
              <input
                type="text"
                value={formData.sku}
                onChange={e => setFormData({ ...formData, sku: e.target.value })}
                placeholder="e.g. LOG-MXM3S"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none uppercase"
              />
              {formErrors.sku && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.sku}</p>
              )}
            </div>

            <div>
              <label htmlFor="prod-category" className="font-semibold text-[#242820] block mb-1">
                Category *
              </label>
              {categories.length === 0 ? (
                <div className="rounded-xl border border-[#F2B85B]/50 bg-[#F2B85B]/10 p-2.5 text-[11px] text-[#8F5808] flex items-center justify-between gap-2">
                  <span>No categories available.</span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddEditModalOpen(false);
                        onNavigate('categories');
                      }}
                      className="font-bold underline cursor-pointer"
                    >
                      Create Category
                    </button>
                  )}
                </div>
              ) : (
                <select
                  id="prod-category"
                  value={formData.category_id}
                  onChange={e => setFormData({ ...formData, category_id: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] focus:border-[#A3CC68] focus:outline-none"
                >
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              {formErrors.category_id && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.category_id}</p>
              )}
            </div>

            <div>
              <label htmlFor="prod-supplier" className="font-semibold text-[#242820] block mb-1">
                Supplier *
              </label>
              {suppliers.length === 0 ? (
                <div className="rounded-xl border border-[#F2B85B]/50 bg-[#F2B85B]/10 p-2.5 text-[11px] text-[#8F5808] flex items-center justify-between gap-2">
                  <span>No suppliers available.</span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddEditModalOpen(false);
                        onNavigate('suppliers');
                      }}
                      className="font-bold underline cursor-pointer"
                    >
                      Add Supplier
                    </button>
                  )}
                </div>
              ) : (
                <select
                  id="prod-supplier"
                  value={formData.supplier_id}
                  onChange={e => setFormData({ ...formData, supplier_id: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] focus:border-[#A3CC68] focus:outline-none"
                >
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              {formErrors.supplier_id && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.supplier_id}</p>
              )}
            </div>

            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                Cost Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.cost_price}
                onChange={e => setFormData({ ...formData, cost_price: e.target.value })}
                placeholder="0.00"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              {formErrors.cost_price && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.cost_price}</p>
              )}
            </div>

            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.selling_price}
                onChange={e => setFormData({ ...formData, selling_price: e.target.value })}
                placeholder="0.00"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              {formErrors.selling_price && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.selling_price}</p>
              )}
            </div>

            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                Quantity in Stock *
              </label>
              <input
                type="number"
                value={formData.quantity}
                onChange={e => setFormData({ ...formData, quantity: e.target.value })}
                placeholder="e.g. 25"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              {formErrors.quantity && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.quantity}</p>
              )}
            </div>

            <div>
              <label className="font-semibold text-[#242820] block mb-1">
                Reorder Threshold Level *
              </label>
              <input
                type="number"
                value={formData.reorder_level}
                onChange={e => setFormData({ ...formData, reorder_level: e.target.value })}
                placeholder="e.g. 10"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
              {formErrors.reorder_level && (
                <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.reorder_level}</p>
              )}
            </div>
          </div>

          <div>
            <label className="font-semibold text-[#242820] block mb-1">
              Image URL or Upload File
            </label>
            <input
              type="url"
              value={formData.image_url}
              onChange={e => setFormData({ ...formData, image_url: e.target.value })}
              placeholder="https://cdn.example.com/product.jpg or upload file below"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
            <div className="mt-2 flex items-center gap-2">
              <input
                type="file"
                accept="image/*"
                id="product-file-input"
                className="hidden"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setIsUploading(true);
                  try {
                    const downloadUrl = await uploadFileToFirebaseStorage(file, 'products');
                    setFormData(prev => ({ ...prev, image_url: downloadUrl }));
                    showToast('Image uploaded successfully to Firebase Storage!', 'success');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
                  } finally {
                    setIsUploading(false);
                  }
                }}
              />
              <label
                htmlFor="product-file-input"
                className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E8F0DE] border border-[#80BD55]/50 text-xs font-semibold text-[#242820] hover:bg-[#D4E8C2] transition-colors"
              >
                {isUploading ? 'Uploading to Firebase Storage...' : 'Upload Image to Firebase Storage'}
              </label>
            </div>
            {formErrors.image_url && (
              <p className="text-[11px] text-[#9E3535] mt-1">{formErrors.image_url}</p>
            )}
          </div>

          <div>
            <label className="font-semibold text-[#242820] block mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              placeholder="Detailed product specs, warranty, features..."
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[#E5E9DF]">
            <button
              type="button"
              onClick={() => setIsAddEditModalOpen(false)}
              className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2.5 font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={missingPrerequisites || isSubmitting}
              className="rounded-xl bg-[#A3CC68] px-5 py-2.5 font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {isSubmitting ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* 15. Product Details Modal with Sales & Stock Movement History */}
      {viewingProduct && (
        <Modal
          isOpen={!!viewingProduct}
          onClose={() => setViewingProduct(null)}
          title={viewingProduct.name}
          subtitle={`SKU: ${viewingProduct.sku} • Category: ${viewingProduct.category_name}`}
          maxWidth="3xl"
        >
          <div className="space-y-6 text-xs">
            {/* Header with image and key metrics */}
            <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-[#F1F3EB] border border-[#E5E9DF]">
              <ProductThumbnail
                src={viewingProduct.image_url}
                alt={viewingProduct.name}
                className="h-28 w-28 rounded-xl bg-white border border-[#E5E9DF] flex items-center justify-center overflow-hidden shrink-0"
                iconClassName="h-9 w-9 text-[#596054]"
              />
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between">
                  <StatusBadge status={viewingProduct.status || 'In Stock'} />
                  {onNavigateToForecast && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewingProduct(null);
                        onNavigateToForecast(viewingProduct.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#E8F0DE] border border-[#E5E9DF] px-2.5 py-1 text-xs font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
                    >
                      Demand Forecast <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  <div>
                    <span className="text-[#596054]">Current Stock</span>
                    <p className="text-base font-bold font-mono text-[#242820] tabular-nums">
                      {viewingProduct.quantity} units
                    </p>
                  </div>
                  <div>
                    <span className="text-[#596054]">Reorder Level</span>
                    <p className="text-base font-bold font-mono text-[#242820] tabular-nums">
                      {viewingProduct.reorder_level} units
                    </p>
                  </div>
                  <div>
                    <span className="text-[#596054]">Cost Price</span>
                    <p className="text-base font-bold font-mono text-[#242820] tabular-nums">
                      {formatCurrency(viewingProduct.cost_price)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#596054]">Selling Price</span>
                    <p className="text-base font-bold font-mono text-[#2E5918] tabular-nums">
                      {formatCurrency(viewingProduct.selling_price)}
                    </p>
                  </div>
                </div>

                <p className="text-[#596054] pt-1 text-[11px]">
                  {viewingProduct.description}
                </p>
              </div>
            </div>

            {/* Product Tabs: Stock Movements & Sales History */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Stock Movement Ledger */}
              <div className="rounded-xl border border-[#E5E9DF] bg-white p-4">
                <h4 className="font-bold text-[#242820] flex items-center gap-1.5 mb-3">
                  <History className="h-4 w-4 text-[#464F82]" />
                  Stock Movement Ledger
                </h4>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#E5E9DF] space-y-2">
                  {productMovements.length === 0 ? (
                    <p className="text-[#596054] py-3 text-center">No movement history</p>
                  ) : (
                    productMovements.map(m => (
                      <div key={m.id} className="pt-2 first:pt-0">
                        <div className="flex items-center justify-between">
                          <span
                            className={`font-semibold capitalize ${
                              m.quantity > 0 ? 'text-[#2E5918]' : 'text-[#242820]'
                            }`}
                          >
                            {m.movement_type}: {m.quantity > 0 ? `+${m.quantity}` : m.quantity} units
                          </span>
                          <span className="text-[10px] text-[#596054]">{formatDate(m.created_at, settings.timezone)}</span>
                        </div>
                        <p className="text-[10px] text-[#596054]">{m.notes} ({m.reference_id})</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Product Recent Sales */}
              <div className="rounded-xl border border-[#E5E9DF] bg-white p-4">
                <h4 className="font-bold text-[#242820] flex items-center gap-1.5 mb-3">
                  <TrendingUp className="h-4 w-4 text-[#2E5918]" />
                  Recent Sales History
                </h4>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#E5E9DF] space-y-2">
                  {productRecentSales.length === 0 ? (
                    <p className="text-[#596054] py-3 text-center">No recent sales records</p>
                  ) : (
                    productRecentSales.map((s, idx) => (
                      <div key={idx} className="pt-2 first:pt-0">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#242820]">
                            {s.invoice} &bull; {s.customer}
                          </span>
                          <span className="font-mono font-bold text-[#2E5918] tabular-nums">
                            {formatCurrency(s.total)}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#596054]">
                          {s.qty} units &bull; {formatDate(s.date, settings.timezone)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Quick Restock Dialog */}
      {quickRestockProduct && (
        <Modal
          isOpen={!!quickRestockProduct}
          onClose={() => setQuickRestockProduct(null)}
          title={`Restock: ${quickRestockProduct.name}`}
          maxWidth="sm"
        >
          <div className="space-y-4 text-xs">
            <p className="text-[#596054]">
              Current stock is <strong className="text-[#242820]">{quickRestockProduct.quantity} units</strong>. How many units are being received into the warehouse?
            </p>
            <div>
              <label className="font-semibold text-[#242820] block mb-1">Additional Units to Add</label>
              <input
                type="number"
                min="1"
                value={restockAmount}
                onChange={e => setRestockAmount(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 font-mono text-sm text-[#242820] focus:border-[#A3CC68] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickRestockProduct(null)}
                className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2 font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  try {
                    const res = await adjustStock(
                      quickRestockProduct.id,
                      quickRestockProduct.quantity + restockAmount
                    );
                    if (res.synced) {
                      showToast(
                        'Stock Updated',
                        'success',
                        `Added ${restockAmount} units to ${quickRestockProduct.name}. New stock: ${quickRestockProduct.quantity + restockAmount}`
                      );
                    } else {
                      showToast(
                        'Updated Locally — Sync Pending',
                        'warning',
                        res.syncError || 'Stock adjustment queued for cloud retry.'
                      );
                    }
                    setQuickRestockProduct(null);
                  } catch (err: unknown) {
                    showToast(
                      'Action Denied',
                      'error',
                      err instanceof Error ? err.message : 'Could not update stock.'
                    );
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="rounded-xl bg-[#A3CC68] px-4 py-2 font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                Confirm Restock
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={!!deletingProductId}
        onClose={() => setDeletingProductId(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Product"
        message="Are you sure you want to delete this product? This will remove it from the catalog and cannot be undone."
        confirmLabel="Delete Product"
      />
    </div>
  );
};
