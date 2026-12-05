import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  Edit,
  Trash2,
  Eye,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { Customer } from '../types';
import { formatCurrency, formatDate } from '../utils/formatters';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';

interface CustomersProps {
  onNavigate?: (page: string) => void;
}

export const Customers: React.FC<CustomersProps> = () => {
  const { customers, sales, settings, createCustomer, updateCustomer, deleteCustomer } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [deletingCustomerId, setDeletingCustomerId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
  });

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return customers.filter(
      c =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(searchQuery) ||
        (c.email || '').toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  const customerPurchaseHistory = useMemo(() => {
    if (!viewingCustomer) return [];
    return sales.filter(s => s.customer_id === viewingCustomer.id);
  }, [viewingCustomer, sales]);

  const handleOpenCreate = () => {
    setEditingCustomer(null);
    setFormData({ name: '', email: '', phone: '', address: '' });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: Customer) => {
    setEditingCustomer(c);
    setFormData({
      name: c.name,
      email: c.email || '',
      phone: c.phone || '',
      address: c.address || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!formData.name.trim() || !formData.phone.trim()) {
      showToast('Validation Error', 'error', 'Customer name and phone number are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingCustomer) {
        const res = await updateCustomer(editingCustomer.id, {
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          address: formData.address.trim(),
        });
        if (res.synced) {
          showToast('Customer Updated', 'success', `Saved details for ${formData.name} in Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; update queued for retry.'
          );
        }
      } else {
        const res = await createCustomer({
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          address: formData.address.trim(),
        });
        if (res.synced) {
          showToast('Customer Added', 'success', `Registered ${formData.name} in Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; customer queued for retry.'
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
    if (!deletingCustomerId) return;
    try {
      const res = await deleteCustomer(deletingCustomerId);
      if (res.synced) {
        showToast('Customer Removed', 'info', 'Customer record deleted from Supabase.');
      } else {
        showToast(
          'Removed Locally — Sync Pending',
          'warning',
          res.syncError || 'Cloud deletion queued for retry.'
        );
      }
    } catch (err: unknown) {
      showToast('Action Denied', 'error', err instanceof Error ? err.message : 'Could not delete customer.');
    } finally {
      setDeletingCustomerId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Customer Management
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Client profiles, lifetime spending metrics, and order history
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          title="Add customer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
        <input
          type="text"
          aria-label="Search customers by name, phone, or email"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search by name, phone or email..."
          className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
        />
      </div>

      {/* Customer Table */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm border border-[#E5E9DF]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E9DF] bg-[#E8F0DE] text-[#242820]">
                <th className="py-3.5 pl-6 font-semibold">Customer</th>
                <th className="py-3.5 font-semibold">Contact</th>
                <th className="py-3.5 font-semibold">Address</th>
                <th className="py-3.5 text-center font-semibold">Orders</th>
                <th className="py-3.5 text-right font-semibold">Total Spent</th>
                <th className="py-3.5 text-right font-semibold">Avg Order Value</th>
                <th className="py-3.5 pr-6 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF]">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-[#596054]">
                    No customers found matching search.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map(cust => (
                  <tr key={cust.id} className="hover:bg-[#F1F3EB]/60 transition-colors">
                    <td className="py-3.5 pl-6">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8F0DE] font-bold text-[#2E5918]">
                          {(cust.name || 'C').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-semibold text-[#242820]">{cust.name}</p>
                          <p className="text-[11px] text-[#596054] tabular-nums">Customer #{cust.id}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 space-y-0.5">
                      <p className="font-medium text-[#242820] tabular-nums">{cust.phone}</p>
                      <p className="text-[#596054] text-[11px]">{cust.email}</p>
                    </td>

                    <td className="py-3.5 text-[#596054] max-w-[180px] truncate">
                      {cust.address || '—'}
                    </td>

                    <td className="py-3.5 text-center font-mono tabular-nums font-bold text-[#242820]">
                      {cust.total_purchases}
                    </td>

                    <td className="py-3.5 text-right font-mono tabular-nums font-bold text-[#242820]">
                      {formatCurrency(cust.total_spent)}
                    </td>

                    <td className="py-3.5 text-right font-mono tabular-nums text-[#596054]">
                      {formatCurrency(cust.avg_order_value)}
                    </td>

                    <td className="py-3.5 pr-6 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingCustomer(cust)}
                          aria-label={`View profile for ${cust.name}`}
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#2E5918] cursor-pointer"
                          title="View Profile"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(cust)}
                          aria-label={`Edit ${cust.name}`}
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#8B94C8]/15 hover:text-[#464F82] cursor-pointer"
                          title="Edit"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCustomerId(cust.id)}
                          aria-label={`Delete ${cust.name}`}
                          className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E97979]/15 hover:text-[#9E3535] cursor-pointer"
                          title="Delete"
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

      {/* Customer Profile Modal */}
      {viewingCustomer && (
        <Modal
          isOpen={!!viewingCustomer}
          onClose={() => setViewingCustomer(null)}
          title={`Customer Profile: ${viewingCustomer.name}`}
          maxWidth="2xl"
        >
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#E5E9DF] bg-[#F1F3EB] p-3.5">
                <span className="text-[#596054]">Total Purchases</span>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#242820]">
                  {viewingCustomer.total_purchases} orders
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E9DF] bg-[#F1F3EB] p-3.5">
                <span className="text-[#596054]">Total Spending</span>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#464F82]">
                  {formatCurrency(viewingCustomer.total_spent)}
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E9DF] bg-[#F1F3EB] p-3.5">
                <span className="text-[#596054]">Avg Order Value</span>
                <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#242820]">
                  {formatCurrency(viewingCustomer.avg_order_value)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E9DF] bg-white p-4 space-y-2">
              <h4 className="font-bold text-[#242820] mb-2">Contact Details</h4>
              <p className="flex items-center gap-2 text-[#242820]">
                <Phone className="h-4 w-4 text-[#596054]" /> {viewingCustomer.phone || '—'}
              </p>
              <p className="flex items-center gap-2 text-[#242820]">
                <Mail className="h-4 w-4 text-[#596054]" /> {viewingCustomer.email || '—'}
              </p>
              <p className="flex items-center gap-2 text-[#242820]">
                <MapPin className="h-4 w-4 text-[#596054]" /> {viewingCustomer.address || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E9DF] bg-white p-4">
              <h4 className="font-bold text-[#242820] mb-3">Recent Purchase History</h4>
              <div className="max-h-52 overflow-y-auto divide-y divide-[#E5E9DF]">
                {customerPurchaseHistory.length === 0 ? (
                  <p className="py-4 text-center text-[#596054]">No transactions recorded for this customer yet.</p>
                ) : (
                  customerPurchaseHistory.map(s => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-mono font-bold text-[#464F82]">{s.invoice_number}</p>
                        <p className="text-[11px] text-[#596054] tabular-nums">
                          {formatDate(s.sale_date, settings.timezone)} &bull; {s.payment_method}
                        </p>
                      </div>
                      <p className="font-mono tabular-nums font-bold text-[#242820]">{formatCurrency(s.total_amount)}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Add/Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingCustomer ? 'Edit Customer' : 'Add New Customer'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="customer-name" className="font-semibold text-[#242820] block mb-1">Full Name *</label>
            <input
              id="customer-name"
              type="text"
              required
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              placeholder="Customer full name"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="customer-phone" className="font-semibold text-[#242820] block mb-1">Phone Number *</label>
            <input
              id="customer-phone"
              type="text"
              required
              value={formData.phone}
              onChange={e => setFormData({ ...formData, phone: e.target.value })}
              placeholder="Phone number"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="customer-email" className="font-semibold text-[#242820] block mb-1">Email Address</label>
            <input
              id="customer-email"
              type="email"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
              placeholder="customer@example.com"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="customer-address" className="font-semibold text-[#242820] block mb-1">Address</label>
            <textarea
              id="customer-address"
              rows={2}
              value={formData.address}
              onChange={e => setFormData({ ...formData, address: e.target.value })}
              placeholder="Street, City, State"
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
              {isSubmitting ? 'Saving...' : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingCustomerId}
        onClose={() => setDeletingCustomerId(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Customer"
        message="Are you sure you want to remove this customer profile?"
      />
    </div>
  );
};
