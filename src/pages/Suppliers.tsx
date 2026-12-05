import React, { useState, useMemo } from 'react';
import { Plus, Search, Building2, Phone, Mail, MapPin, Edit, Trash2, Package } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { Supplier } from '../types';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';
import { StatusBadge } from '../components/common/StatusBadge';

export const Suppliers: React.FC = () => {
  const { suppliers, createSupplier, updateSupplier, deleteSupplier } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [deletingSupId, setDeletingSupId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    contact_person: '',
    email: '',
    phone: '',
    address: '',
    status: 'active' as 'active' | 'inactive',
  });

  const filteredSuppliers = useMemo(() => {
    return suppliers.filter(
      s =>
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.contact_person?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.phone?.includes(searchQuery)
    );
  }, [suppliers, searchQuery]);

  const handleOpenCreate = () => {
    setEditingSupplier(null);
    setFormData({
      name: '',
      contact_person: '',
      email: '',
      phone: '',
      address: '',
      status: 'active',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (sup: Supplier) => {
    setEditingSupplier(sup);
    setFormData({
      name: sup.name,
      contact_person: sup.contact_person || '',
      email: sup.email || '',
      phone: sup.phone || '',
      address: sup.address || '',
      status: sup.status,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!formData.name.trim()) {
      showToast('Validation Error', 'error', 'Supplier name is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingSupplier) {
        const res = await updateSupplier(editingSupplier.id, formData);
        if (res.synced) {
          showToast('Supplier Updated', 'success', `Updated ${formData.name} in Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; update queued for retry.'
          );
        }
      } else {
        const res = await createSupplier(formData);
        if (res.synced) {
          showToast('Supplier Added', 'success', `Added vendor ${formData.name} to Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; supplier queued for retry.'
          );
        }
      }
      setIsModalOpen(false);
    } catch (err: unknown) {
      showToast('Action Denied', 'error', err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingSupId) return;
    try {
      const res = await deleteSupplier(deletingSupId);
      if (res.synced) {
        showToast('Supplier Deleted', 'info', 'Supplier was removed from Supabase.');
      } else {
        showToast(
          'Removed Locally — Sync Pending',
          'warning',
          res.syncError || 'Cloud deletion queued for retry.'
        );
      }
    } catch (err: unknown) {
      showToast('Action Denied', 'error', err instanceof Error ? err.message : 'Could not delete supplier.');
    } finally {
      setDeletingSupId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Supplier Management
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Wholesale vendors, distributors, and supply-chain contacts
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          title="Add supplier"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Supplier</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
        <input
          type="text"
          aria-label="Search suppliers by company or contact person"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search suppliers by company or contact person..."
          className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
        />
      </div>

      {/* Grid of Suppliers */}
      {filteredSuppliers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5E9DF] bg-white p-12 text-center">
          <Building2 className="mx-auto h-10 w-10 text-[#596054]/50 mb-3" />
          <h3 className="text-sm font-bold text-[#242820]">No suppliers added yet</h3>
          <p className="mt-1 text-xs text-[#596054]">
            Add at least one supplier before creating products in inventory.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#93BE58] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add First Supplier</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSuppliers.map(sup => (
            <div
              key={sup.id}
              className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0DE] text-[#2E5918]">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <StatusBadge status={sup.status} size="sm" />
                </div>

                <h3 className="text-base font-bold text-[#242820]">{sup.name}</h3>
                <p className="text-xs font-semibold text-[#596054] mt-0.5">
                  {sup.contact_person || 'No primary contact listed'}
                </p>

                <div className="mt-3 space-y-1 text-xs text-[#596054]">
                  <p className="flex items-center gap-2 tabular-nums">
                    <Phone className="h-3.5 w-3.5 shrink-0" /> {sup.phone || '—'}
                  </p>
                  <p className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0" /> {sup.email || '—'}
                  </p>
                  <p className="flex items-center gap-2 line-clamp-1">
                    <MapPin className="h-3.5 w-3.5 shrink-0" /> {sup.address || '—'}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#E5E9DF] pt-3 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-[#596054] tabular-nums">
                  <Package className="h-3.5 w-3.5" />
                  {sup.product_count || 0} products supplied
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(sup)}
                    aria-label={`Edit supplier ${sup.name}`}
                    className="rounded-lg p-1.5 text-[#596054] hover:bg-[#8B94C8]/15 hover:text-[#464F82] cursor-pointer"
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingSupId(sup.id)}
                    aria-label={`Delete supplier ${sup.name}`}
                    className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E97979]/15 hover:text-[#9E3535] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSupplier ? 'Edit Supplier' : 'Add New Supplier'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="supplier-name" className="font-semibold text-[#242820] block mb-1">Company / Vendor Name *</label>
            <input
              id="supplier-name"
              type="text"
              required
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              placeholder="Supplier or distributor name"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="supplier-contact" className="font-semibold text-[#242820] block mb-1">Contact Person</label>
            <input
              id="supplier-contact"
              type="text"
              value={formData.contact_person}
              onChange={e => setFormData({ ...formData, contact_person: e.target.value })}
              placeholder="Primary account contact"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="supplier-phone" className="font-semibold text-[#242820] block mb-1">Phone</label>
              <input
                id="supplier-phone"
                type="text"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                placeholder="Contact phone number"
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="supplier-status" className="font-semibold text-[#242820] block mb-1">Status</label>
              <select
                id="supplier-status"
                value={formData.status}
                onChange={e => setFormData({ ...formData, status: e.target.value as 'active' | 'inactive' })}
                className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] focus:border-[#A3CC68] focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="supplier-email" className="font-semibold text-[#242820] block mb-1">Email</label>
            <input
              id="supplier-email"
              type="email"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
              placeholder="sales@vendor.com"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="supplier-address" className="font-semibold text-[#242820] block mb-1">Address / Warehouse Hub</label>
            <textarea
              id="supplier-address"
              rows={2}
              value={formData.address}
              onChange={e => setFormData({ ...formData, address: e.target.value })}
              placeholder="Street, City, State, Postal Code"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2 font-semibold text-[#242820] hover:bg-[#DCE8CE] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-[#A3CC68] px-4 py-2 font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isSubmitting ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingSupId}
        onClose={() => setDeletingSupId(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Supplier"
        message="Are you sure you want to remove this vendor?"
      />
    </div>
  );
};
