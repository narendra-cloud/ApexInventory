import React, { useState, useMemo } from 'react';
import { Plus, Search, Edit, Trash2, FolderTree, Package } from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { Category } from '../types';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';

export const Categories: React.FC = () => {
  const { categories, createCategory, updateCategory, deleteCategory } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deletingCatId, setDeletingCatId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filteredCategories = useMemo(() => {
    return categories.filter(
      c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.description?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [categories, searchQuery]);

  const handleOpenCreate = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (cat: Category) => {
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!name.trim()) {
      setError('Category name is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingCategory) {
        const res = await updateCategory(editingCategory.id, {
          name: name.trim(),
          description: description.trim(),
        });
        if (res.synced) {
          showToast('Category Updated', 'success', `Updated "${name.trim()}" in Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; update queued for retry.'
          );
        }
      } else {
        const res = await createCategory({ name: name.trim(), description: description.trim() });
        if (res.synced) {
          showToast('Category Created', 'success', `Added "${name.trim()}" to Supabase.`);
        } else {
          showToast(
            'Saved Locally — Sync Pending',
            'warning',
            res.syncError || 'Cloud sync failed; category queued for retry.'
          );
        }
      }
      setIsModalOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCatId) return;
    try {
      const res = await deleteCategory(deletingCatId);
      if (res.synced) {
        showToast('Category Removed', 'info', 'Category removed from catalog & Supabase.');
      } else {
        showToast(
          'Removed Locally — Sync Pending',
          'warning',
          res.syncError || 'Cloud deletion queued for retry.'
        );
      }
    } catch (err: unknown) {
      showToast(
        'Cannot Delete',
        'error',
        err instanceof Error ? err.message : 'Category cannot be deleted while containing products.'
      );
    } finally {
      setDeletingCatId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Category Management
          </h1>
          <p className="mt-1 text-xs text-[#596054]">
            Organize products into classification groups
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          title="Add category"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Category</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
        <input
          type="text"
          aria-label="Search categories"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search categories..."
          className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2 pl-9 pr-4 text-xs text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
        />
      </div>

      {/* Categories Grid */}
      {filteredCategories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5E9DF] bg-white p-12 text-center">
          <FolderTree className="mx-auto h-10 w-10 text-[#596054]/50 mb-3" />
          <h3 className="text-sm font-bold text-[#242820]">No categories found</h3>
          <p className="mt-1 text-xs text-[#596054]">
            Create classification categories to group your inventory items.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-xs hover:bg-[#93BE58] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add First Category</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCategories.map(cat => (
            <div
              key={cat.id}
              className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F0DE] text-[#2E5918] border border-[#E5E9DF]">
                    <FolderTree className="h-5 w-5" />
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F0DE] border border-[#E5E9DF] px-2.5 py-0.5 text-xs font-semibold text-[#242820] tabular-nums">
                    <Package className="h-3 w-3 text-[#2E5918]" />
                    {cat.product_count || 0} products
                  </span>
                </div>

                <h3 className="text-base font-bold text-[#242820]">{cat.name}</h3>
                <p className="mt-1 text-xs text-[#596054] line-clamp-2">{cat.description || 'No description'}</p>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#E5E9DF] pt-3">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(cat)}
                  aria-label={`Edit category ${cat.name}`}
                  className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E8F0DE] hover:text-[#2E5918] cursor-pointer"
                >
                  <Edit className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingCatId(cat.id)}
                  aria-label={`Delete category ${cat.name}`}
                  className="rounded-lg p-1.5 text-[#596054] hover:bg-[#E97979]/15 hover:text-[#9E3535] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingCategory ? 'Edit Category' : 'Create Category'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {error && <p className="rounded-lg bg-[#E97979]/15 border border-[#E97979]/40 p-2 text-[#9E3535]">{error}</p>}
          <div>
            <label htmlFor="category-name" className="font-semibold text-[#242820] block mb-1">Category Name *</label>
            <input
              id="category-name"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Hardware"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="category-description" className="font-semibold text-[#242820] block mb-1">Description</label>
            <textarea
              id="category-description"
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Category overview and classification notes..."
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054]/70 focus:border-[#A3CC68] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2 font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-[#A3CC68] px-4 py-2 font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isSubmitting ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingCatId}
        onClose={() => setDeletingCatId(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Category"
        message="Are you sure you want to delete this category? Make sure no products are assigned to it."
      />
    </div>
  );
};
