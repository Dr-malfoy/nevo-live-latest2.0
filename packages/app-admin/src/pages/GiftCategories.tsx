import { useEffect, useState } from 'react';
import { adminApi } from '../api/admin.api';
import { ArrowDown, ArrowUp, Plus, Edit2, Power, Sparkles, Tag } from 'lucide-react';

interface CategoryRow {
  _id: string;
  slug: string;
  name: string;
  icon?: string;
  bannerText?: string;
  isLuckyCategory: boolean;
  isSystem: boolean;
  sortOrder: number;
  isActive: boolean;
}

export const GiftCategories = () => {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    slug: '',
    icon: '',
    bannerText: '',
    isLuckyCategory: false,
    sortOrder: 10,
    isActive: true,
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminApi.getGiftCategories();
      setCategories(data.data || []);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load gift categories');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      slug: '',
      icon: '🎁',
      bannerText: '',
      isLuckyCategory: false,
      sortOrder: categories.length + 1,
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (cat: CategoryRow) => {
    setEditing(cat);
    setForm({
      name: cat.name,
      slug: cat.slug,
      icon: cat.icon || '',
      bannerText: cat.bannerText || '',
      isLuckyCategory: cat.isLuckyCategory,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await adminApi.updateGiftCategory(editing._id, form);
      } else {
        await adminApi.createGiftCategory(form);
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (cat: CategoryRow) => {
    try {
      await adminApi.toggleGiftCategory(cat._id);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to toggle category');
    }
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setCategories(next);
    try {
      await adminApi.reorderGiftCategories(next.map((c) => c._id));
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to reorder categories');
      await load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Tag className="w-5 h-5 text-indigo-400" /> Gift Categories
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage gift panel tabs, ordering, banner text, and Lucky category isolation.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition"
        >
          <Plus className="w-4 h-4" /> New Category
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="bg-dark-800/70 border border-dark-700 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-400 text-sm">Loading categories...</div>
        ) : categories.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">No categories found.</div>
        ) : (
          <div className="divide-y divide-dark-700/70">
            {categories.map((cat, idx) => (
              <div
                key={cat._id}
                className="flex flex-wrap items-center justify-between gap-4 p-4 hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-dark-700 flex items-center justify-center text-lg shrink-0">
                    {cat.icon || '🎁'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-white">{cat.name}</span>
                      <span className="text-[11px] font-mono text-slate-400">#{cat.slug}</span>
                      {cat.isLuckyCategory && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          <Sparkles className="w-3 h-3" /> Lucky Tab
                        </span>
                      )}
                      {cat.isSystem && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/15 text-indigo-300">
                          System
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          cat.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-600/30 text-slate-400'
                        }`}
                      >
                        {cat.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    {cat.bannerText && (
                      <p className="text-xs text-slate-400 truncate max-w-md mt-0.5">{cat.bannerText}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0}
                    className="p-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-slate-300 disabled:opacity-30"
                    title="Move Up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => move(idx, 1)}
                    disabled={idx === categories.length - 1}
                    className="p-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-slate-300 disabled:opacity-30"
                    title="Move Down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openEdit(cat)}
                    className="p-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-slate-200"
                    title="Edit"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleToggle(cat)}
                    className={`p-2 rounded-lg ${
                      cat.isActive
                        ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
                    }`}
                    title={cat.isActive ? 'Disable' : 'Enable'}
                  >
                    <Power className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md bg-dark-800 border border-dark-700 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-white">
              {editing ? `Edit Category: ${editing.name}` : 'Create Gift Category'}
            </h2>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Category Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                placeholder="e.g. VIP, Seasonal, Fan Club"
              />
            </div>

            {!editing && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Slug (optional)</label>
                <input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm font-mono"
                  placeholder="auto-generated-from-name"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Icon (emoji/url)</label>
                <input
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                  placeholder="🎁"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sort Order</label>
                <input
                  type="number"
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Banner Text (shown at top of gift sheet)</label>
              <input
                value={form.bannerText}
                onChange={(e) => setForm({ ...form, bannerText: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                placeholder="e.g. RTP: 96% · Win random coins!"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={editing?.isSystem}
                checked={form.isLuckyCategory}
                onChange={(e) => setForm({ ...form, isLuckyCategory: e.target.checked })}
              />
              <span>Lucky Gift Category (gifts here only appear in Lucky tab)</span>
            </label>

            <label className="flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              <span>Active</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-dark-700 text-slate-200 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
