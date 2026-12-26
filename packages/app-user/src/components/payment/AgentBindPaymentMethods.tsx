import { useEffect, useState } from 'react';
import {
  PiPlusBold as Plus,
  PiTrashBold as Trash,
  PiPencilSimpleBold as Edit,
  PiCheckBold as Check,
  PiXBold as X,
  PiPowerBold as Power,
  PiWalletFill as Wallet,
} from 'react-icons/pi';
import { agentApi } from '../../api/agent.api';
import { getMediaUrl } from '../../lib/media';

interface TemplateItem {
  _id: string;
  name: string;
  logoUrl?: string;
  isActive: boolean;
}

interface BoundItem {
  _id: string;
  templateId: TemplateItem | string;
  accountNumber: string;
  accountType: string;
  instructions: string;
  isActive: boolean;
}

export const AgentBindPaymentMethods = () => {
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [bindings, setBindings] = useState<BoundItem[]>([]);
  const [isAgentAuthorized, setIsAgentAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error') => {
    setMsg({ text, type });
    setTimeout(() => setMsg(null), 3500);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [tplRes, bindRes] = await Promise.all([
        agentApi.getPaymentTemplates(),
        agentApi.getPaymentBindings(),
      ]);
      setIsAgentAuthorized(true);
      setTemplates(tplRes.data?.data || []);
      setBindings(bindRes.data?.data || []);
    } catch {
      // Not an agent or diamond seller — hide this section
      setIsAgentAuthorized(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading || !isAgentAuthorized) return null;

  const resetForm = () => {
    setEditingId(null);
    setSelectedTemplateId('');
    setAccountNumber('');
    setAccountType('');
    setInstructions('');
    setIsActive(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId && !selectedTemplateId) {
      showToast('Please select a payment method template', 'error');
      return;
    }
    if (!accountNumber.trim()) {
      showToast('Account number / wallet address is required', 'error');
      return;
    }

    try {
      setSaving(true);
      if (editingId) {
        await agentApi.updatePaymentBinding(editingId, {
          accountNumber: accountNumber.trim(),
          accountType: accountType.trim(),
          instructions: instructions.trim(),
          isActive,
        });
        showToast('Payment method updated', 'success');
      } else {
        await agentApi.createPaymentBinding({
          templateId: selectedTemplateId,
          accountNumber: accountNumber.trim(),
          accountType: accountType.trim(),
          instructions: instructions.trim(),
          isActive,
        });
        showToast('Payment method bound successfully', 'success');
      }
      resetForm();
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to save binding', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (b: BoundItem) => {
    try {
      await agentApi.updatePaymentBinding(b._id, { isActive: !b.isActive });
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await agentApi.deletePaymentBinding(id);
      showToast('Payment method unbound', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to remove binding', 'error');
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Bind Payment Methods</h2>
            <p className="text-[11px] text-slate-500">
              Bind your receiving accounts to Admin-approved payment methods for /recharge
            </p>
          </div>
        </div>
      </div>

      {msg && (
        <div
          className={`px-3 py-2 rounded-xl text-xs font-semibold ${
            msg.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Bind Form */}
      <form onSubmit={handleSubmit} className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">
            {editingId ? 'Edit Bound Account' : 'Add New Receiving Account'}
          </span>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Cancel
            </button>
          )}
        </div>

        {!editingId && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Select Payment Method *
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-500"
            >
              <option value="">-- Choose Admin-Approved Method --</option>
              {templates.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Account Number / Wallet ID *
            </label>
            <input
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="e.g. 017XXXXXXXX"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Account Type (Optional)
            </label>
            <input
              type="text"
              value={accountType}
              onChange={(e) => setAccountType(e.target.value)}
              placeholder="e.g. Personal, Agent, Merchant"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Instructions (Optional)
          </label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Send Money only"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-3.5 h-3.5 accent-cyan-600"
            />
            <span className="text-xs font-semibold text-slate-700">Active</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50"
          >
            {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : editingId ? 'Update' : 'Bind Method'}
          </button>
        </div>
      </form>

      {/* Bound Methods List */}
      <div className="space-y-2">
        {bindings.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-3">
            No payment methods bound yet.
          </p>
        ) : (
          bindings.map((b) => {
            const tpl = typeof b.templateId === 'object' ? b.templateId : null;
            return (
              <div
                key={b._id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {tpl?.logoUrl ? (
                    <img
                      src={getMediaUrl(tpl.logoUrl)}
                      alt={tpl.name}
                      className="w-9 h-9 rounded-lg object-contain bg-slate-50 p-0.5 border border-slate-100 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                      {tpl?.name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{tpl?.name || 'Method'}</span>
                      {b.accountType && (
                        <span className="text-[10px] font-semibold bg-cyan-50 text-cyan-700 px-1.5 py-0.5 rounded-full">
                          {b.accountType}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          b.isActive && tpl?.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {!tpl?.isActive ? 'Disabled by Admin' : b.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-700 truncate">{b.accountNumber}</p>
                    {b.instructions && (
                      <p className="text-[10px] text-slate-400 truncate">{b.instructions}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(b)}
                    className={`p-1.5 rounded-lg border ${
                      b.isActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                    title={b.isActive ? 'Disable' : 'Enable'}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(b._id);
                      setAccountNumber(b.accountNumber);
                      setAccountType(b.accountType || '');
                      setInstructions(b.instructions || '');
                      setIsActive(b.isActive);
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900"
                    title="Edit"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(b._id)}
                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                    title="Unbind"
                  >
                    <Trash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
