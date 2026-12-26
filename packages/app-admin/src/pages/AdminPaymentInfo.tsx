import { useEffect, useState } from 'react';
import { adminApi } from '../api';
import { Upload, Plus, Trash2, Edit2, Check, X, Power, ShieldCheck, Layers } from 'lucide-react';

interface PaymentTemplate {
  _id: string;
  name: string;
  logoUrl: string;
  isActive: boolean;
}

interface OfficialBinding {
  _id: string;
  templateId: PaymentTemplate | string;
  ownerType: 'official';
  ownerId: null;
  accountNumber: string;
  accountType: string;
  instructions: string;
  isActive: boolean;
}

export const AdminPaymentInfo = () => {
  const [activeTab, setActiveTab] = useState<'templates' | 'official'>('templates');
  const [templates, setTemplates] = useState<PaymentTemplate[]>([]);
  const [bindings, setBindings] = useState<OfficialBinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Template form state
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplLogoUrl, setTplLogoUrl] = useState('');
  const [tplActive, setTplActive] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  // Official binding form state
  const [editingBindingId, setEditingBindingId] = useState<string | null>(null);
  const [bindTemplateId, setBindTemplateId] = useState('');
  const [bindAccountNumber, setBindAccountNumber] = useState('');
  const [bindAccountType, setBindAccountType] = useState('');
  const [bindInstructions, setBindInstructions] = useState('');
  const [bindActive, setBindActive] = useState(true);
  const [savingBind, setSavingBind] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [tplRes, bindRes] = await Promise.all([
        adminApi.getPaymentTemplates(),
        adminApi.getOfficialPaymentBindings(),
      ]);
      if (tplRes.data?.success) setTemplates(tplRes.data.data || []);
      if (bindRes.data?.success) setBindings(bindRes.data.data || []);
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to load payment methods');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const uploadFile = async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', 'payment-templates');
    const { data } = await import('../api/client').then((m) =>
      m.default.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    );
    return data.data?.url || '';
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingLogo(true);
      const url = await uploadFile(file);
      if (url) setTplLogoUrl(url);
    } catch {
      showToast('error', 'Failed to upload logo image');
    } finally {
      setUploadingLogo(false);
    }
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTplName('');
    setTplLogoUrl('');
    setTplActive(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) {
      showToast('error', 'Payment method name is required');
      return;
    }
    try {
      setSavingTpl(true);
      if (editingTemplateId) {
        await adminApi.updatePaymentTemplate(editingTemplateId, {
          name: tplName.trim(),
          logoUrl: tplLogoUrl,
          isActive: tplActive,
        });
        showToast('success', 'Master payment method updated');
      } else {
        await adminApi.createPaymentTemplate({
          name: tplName.trim(),
          logoUrl: tplLogoUrl,
          isActive: tplActive,
        });
        showToast('success', 'Master payment method created');
      }
      resetTemplateForm();
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to save template');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleToggleTemplate = async (tpl: PaymentTemplate) => {
    try {
      await adminApi.updatePaymentTemplate(tpl._id, { isActive: !tpl.isActive });
      showToast('success', `${tpl.name} ${!tpl.isActive ? 'enabled' : 'disabled'} globally`);
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to toggle template');
    }
  };

  const handleDeleteTemplate = async (tpl: PaymentTemplate) => {
    if (!window.confirm(`Delete "${tpl.name}"? This will also remove all Official and Agent bindings using it.`)) {
      return;
    }
    try {
      await adminApi.deletePaymentTemplate(tpl._id);
      showToast('success', `${tpl.name} deleted`);
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to delete template');
    }
  };

  const resetBindingForm = () => {
    setEditingBindingId(null);
    setBindTemplateId('');
    setBindAccountNumber('');
    setBindAccountType('');
    setBindInstructions('');
    setBindActive(true);
  };

  const handleSaveBinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bindTemplateId) {
      showToast('error', 'Please select a Master Payment Method');
      return;
    }
    if (!bindAccountNumber.trim()) {
      showToast('error', 'Account number / wallet address is required');
      return;
    }
    try {
      setSavingBind(true);
      if (editingBindingId) {
        await adminApi.updateOfficialPaymentBinding(editingBindingId, {
          templateId: bindTemplateId,
          accountNumber: bindAccountNumber.trim(),
          accountType: bindAccountType.trim(),
          instructions: bindInstructions.trim(),
          isActive: bindActive,
        });
        showToast('success', 'NevoLive Official binding updated');
      } else {
        await adminApi.createOfficialPaymentBinding({
          templateId: bindTemplateId,
          accountNumber: bindAccountNumber.trim(),
          accountType: bindAccountType.trim(),
          instructions: bindInstructions.trim(),
          isActive: bindActive,
        });
        showToast('success', 'NevoLive Official payment method bound');
      }
      resetBindingForm();
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to save official binding');
    } finally {
      setSavingBind(false);
    }
  };

  const handleToggleBinding = async (b: OfficialBinding) => {
    try {
      await adminApi.updateOfficialPaymentBinding(b._id, { isActive: !b.isActive });
      showToast('success', `Official binding ${!b.isActive ? 'enabled' : 'disabled'}`);
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to toggle binding');
    }
  };

  const handleDeleteBinding = async (id: string) => {
    if (!window.confirm('Unbind this payment method from NevoLive Official?')) return;
    try {
      await adminApi.deleteOfficialPaymentBinding(id);
      showToast('success', 'Official payment method unbound');
      await loadData();
    } catch (e: any) {
      showToast('error', e?.response?.data?.error || 'Failed to unbind');
    }
  };

  const activeTemplates = templates.filter((t) => t.isActive);

  if (loading) return <div className="p-6 text-dark-400">Loading Payment Methods Management...</div>;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-dark-50">Payment Methods Management</h1>
          <p className="text-sm text-dark-400 mt-1">
            Manage global Master Payment Methods and bind NevoLive Official receiving accounts.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex glass-panel rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('templates')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'templates'
                ? 'bg-primary-500 text-white shadow-sm'
                : 'text-dark-400 hover:text-dark-100'
            }`}
          >
            <Layers className="w-4 h-4" />
            Master Payment Methods ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('official')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'official'
                ? 'bg-primary-500 text-white shadow-sm'
                : 'text-dark-400 hover:text-dark-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            NevoLive Official Binding ({bindings.length})
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl text-sm font-medium border ${
            msg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* ── TAB 1: MASTER PAYMENT METHODS ───────────────────────────────── */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Create / Edit Template Form */}
          <form
            onSubmit={handleSaveTemplate}
            className="glass-panel rounded-2xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-dark-50">
                {editingTemplateId ? 'Edit Master Method' : 'Add Master Method'}
              </h2>
              {editingTemplateId && (
                <button
                  type="button"
                  onClick={resetTemplateForm}
                  className="text-xs text-dark-400 hover:text-dark-100 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Method Name *
              </label>
              <input
                type="text"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="e.g. bKash, Nagad, Binance Pay"
                className="w-full px-3.5 py-2.5 bg-dark-850 border border-dark-700 rounded-xl text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Logo / Icon
              </label>
              <div className="flex items-center gap-3">
                {tplLogoUrl ? (
                  <img
                    src={tplLogoUrl}
                    alt="Logo"
                    className="w-12 h-12 rounded-xl object-contain bg-white p-1 border border-dark-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-dark-850 border border-dark-700 flex items-center justify-center text-xs text-dark-400">
                    No Logo
                  </div>
                )}
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 bg-dark-850 hover:bg-dark-700/60 border border-dark-700 rounded-xl text-xs font-semibold text-dark-200 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                </label>
              </div>
              <input
                type="text"
                value={tplLogoUrl}
                onChange={(e) => setTplLogoUrl(e.target.value)}
                placeholder="Or paste logo image URL"
                className="w-full mt-2 px-3 py-2 bg-dark-850 border border-dark-700 rounded-xl text-xs text-dark-200 placeholder-dark-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={tplActive}
                onChange={(e) => setTplActive(e.target.checked)}
                className="w-4 h-4 rounded accent-primary-500"
              />
              <span className="text-xs font-semibold text-dark-200">
                Active (visible to Agents & Users)
              </span>
            </label>

            <button
              type="submit"
              disabled={savingTpl || uploadingLogo}
              className="w-full py-2.5 bg-primary-500 hover:bg-primary-600 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-sm"
            >
              {editingTemplateId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {savingTpl ? 'Saving...' : editingTemplateId ? 'Update Method' : 'Create Method'}
            </button>
          </form>

          {/* Templates List */}
          <div className="lg:col-span-2 space-y-3">
            {templates.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-dark-400 text-sm">
                No Master Payment Methods created yet. Create one on the left (e.g., bKash, Nagad, Binance Pay).
              </div>
            ) : (
              templates.map((tpl) => (
                <div
                  key={tpl._id}
                  className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {tpl.logoUrl ? (
                      <img
                        src={tpl.logoUrl}
                        alt={tpl.name}
                        className="w-11 h-11 rounded-xl object-contain bg-white p-1 border border-dark-700/60 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-dark-850 border border-dark-700 flex items-center justify-center text-sm font-bold text-dark-400 shrink-0">
                        {tpl.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-dark-50 text-sm truncate">{tpl.name}</h3>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            tpl.isActive
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-dark-700/70 text-dark-400'
                          }`}
                        >
                          {tpl.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs text-dark-400 truncate mt-0.5">
                        Global Master Template
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTemplate(tpl)}
                      title={tpl.isActive ? 'Disable Globally' : 'Enable Globally'}
                      className={`p-2 rounded-xl border transition-colors ${
                        tpl.isActive
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                          : 'bg-dark-850 border-dark-700 text-dark-400 hover:text-dark-100'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTemplateId(tpl._id);
                        setTplName(tpl.name);
                        setTplLogoUrl(tpl.logoUrl || '');
                        setTplActive(tpl.isActive);
                      }}
                      className="p-2 rounded-xl bg-dark-850 border border-dark-700 text-dark-300 hover:text-dark-100 transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl)}
                      className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── TAB 2: NEVOLIVE OFFICIAL BINDING ────────────────────────────── */}
      {activeTab === 'official' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Bind Official Account Form */}
          <form
            onSubmit={handleSaveBinding}
            className="glass-panel rounded-2xl p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-dark-50">
                {editingBindingId ? 'Edit Official Binding' : 'Bind Official Account'}
              </h2>
              {editingBindingId && (
                <button
                  type="button"
                  onClick={resetBindingForm}
                  className="text-xs text-dark-400 hover:text-dark-100 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Select Master Method *
              </label>
              <select
                value={bindTemplateId}
                onChange={(e) => setBindTemplateId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-dark-850 border border-dark-700 rounded-xl text-sm text-dark-100 focus:outline-none focus:border-primary-500"
              >
                <option value="">-- Choose Payment Method --</option>
                {activeTemplates.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Account Number / Wallet Address *
              </label>
              <input
                type="text"
                value={bindAccountNumber}
                onChange={(e) => setBindAccountNumber(e.target.value)}
                placeholder="e.g. 017XXXXXXXX or 0x..."
                className="w-full px-3.5 py-2.5 bg-dark-850 border border-dark-700 rounded-xl text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Account Type (Optional)
              </label>
              <input
                type="text"
                value={bindAccountType}
                onChange={(e) => setBindAccountType(e.target.value)}
                placeholder="e.g. Personal, Agent, Merchant, TRC20"
                className="w-full px-3.5 py-2.5 bg-dark-850 border border-dark-700 rounded-xl text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-dark-300 mb-1.5">
                Payment Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={bindInstructions}
                onChange={(e) => setBindInstructions(e.target.value)}
                placeholder="e.g. Send Money only. Do not use Cash Out."
                className="w-full px-3.5 py-2.5 bg-dark-850 border border-dark-700 rounded-xl text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bindActive}
                onChange={(e) => setBindActive(e.target.checked)}
                className="w-4 h-4 rounded accent-primary-500"
              />
              <span className="text-xs font-semibold text-dark-200">
                Active for NevoLive Official
              </span>
            </label>

            <button
              type="submit"
              disabled={savingBind}
              className="w-full py-2.5 bg-primary-500 hover:bg-primary-600 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-sm"
            >
              {editingBindingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {savingBind ? 'Saving...' : editingBindingId ? 'Update Binding' : 'Bind to Official'}
            </button>
          </form>

          {/* Official Bindings List */}
          <div className="lg:col-span-2 space-y-3">
            {bindings.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center text-dark-400 text-sm">
                No payment methods bound to NevoLive Official yet. Select a Master Method on the left to bind.
              </div>
            ) : (
              bindings.map((b) => {
                const tpl = typeof b.templateId === 'object' ? b.templateId : null;
                return (
                  <div
                    key={b._id}
                    className="glass-panel rounded-2xl p-4 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {tpl?.logoUrl ? (
                        <img
                          src={tpl.logoUrl}
                          alt={tpl.name}
                          className="w-11 h-11 rounded-xl object-contain bg-white p-1 border border-dark-700/60 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-dark-850 border border-dark-700 flex items-center justify-center text-sm font-bold text-dark-400 shrink-0">
                          {tpl?.name?.charAt(0)?.toUpperCase() || '?'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-dark-50 text-sm">{tpl?.name || 'Unknown Method'}</h3>
                          {b.accountType && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary-500/15 text-primary-600 dark:text-primary-300">
                              {b.accountType}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              b.isActive && tpl?.isActive
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-dark-700/70 text-dark-400'
                            }`}
                          >
                            {!tpl?.isActive ? 'Master Disabled' : b.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <p className="text-sm font-mono text-primary-600 dark:text-primary-300 mt-1">{b.accountNumber}</p>
                        {b.instructions && (
                          <p className="text-xs text-dark-400 mt-1">{b.instructions}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleBinding(b)}
                        className={`p-2 rounded-xl border transition-colors ${
                          b.isActive
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                            : 'bg-dark-850 border-dark-700 text-dark-400 hover:text-dark-100'
                        }`}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBindingId(b._id);
                          setBindTemplateId(tpl?._id || '');
                          setBindAccountNumber(b.accountNumber);
                          setBindAccountType(b.accountType || '');
                          setBindInstructions(b.instructions || '');
                          setBindActive(b.isActive);
                        }}
                        className="p-2 rounded-xl bg-dark-850 border border-dark-700 text-dark-300 hover:text-dark-100 transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBinding(b._id)}
                        className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
