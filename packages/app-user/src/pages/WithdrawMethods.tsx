import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PiCaretLeftBold as ArrowLeft,
  PiPlusBold as Plus,
  PiPencilSimpleBold as Edit,
  PiTrashBold as Trash,
  PiPowerBold as Power,
  PiWalletFill as WalletIcon,
  PiCheckCircleFill as CheckCircle,
} from 'react-icons/pi';
import { paymentApi } from '../api/payment.api';
import { useUIStore } from '../stores';
import { Loading } from '../components/ui';
import { getMediaUrl } from '../lib/media';

interface MasterTemplate {
  _id: string;
  name: string;
  logoUrl?: string;
  isActive: boolean;
}

interface MyBinding {
  _id: string;
  templateId: MasterTemplate | string;
  ownerType: 'user' | 'agent';
  accountNumber: string;
  accountHolderName?: string;
  accountType?: string;
  instructions?: string;
  isActive: boolean;
}

export const WithdrawMethods = () => {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);

  const [templates, setTemplates] = useState<MasterTemplate[]>([]);
  const [bindings, setBindings] = useState<MyBinding[]>([]);
  const [ownerType, setOwnerType] = useState<'user' | 'agent'>('user');
  const [loading, setLoading] = useState(true);

  // Bind / Edit Modal State
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<MasterTemplate | null>(null);
  const [editingBinding, setEditingBinding] = useState<MyBinding | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountType, setAccountType] = useState('');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [tplRes, bindRes] = await Promise.all([
        paymentApi.getTemplates(),
        paymentApi.getMyBindings(),
      ]);
      if (tplRes.data?.success) {
        setTemplates(Array.isArray(tplRes.data.data) ? tplRes.data.data : []);
      }
      if (bindRes.data?.success && bindRes.data.data) {
        setOwnerType(bindRes.data.data.ownerType === 'agent' ? 'agent' : 'user');
        setBindings(Array.isArray(bindRes.data.data.bindings) ? bindRes.data.data.bindings : []);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to load payment methods', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openBindModal = (tpl: MasterTemplate) => {
    setModalMode('create');
    setSelectedTemplate(tpl);
    setEditingBinding(null);
    setAccountNumber('');
    setAccountHolderName('');
    setAccountType('');
    setInstructions('');
  };

  const openEditModal = (b: MyBinding) => {
    const tpl = typeof b.templateId === 'object' ? b.templateId : null;
    setModalMode('edit');
    setSelectedTemplate(tpl);
    setEditingBinding(b);
    setAccountNumber(b.accountNumber || '');
    setAccountHolderName(b.accountHolderName || '');
    setAccountType(b.accountType || '');
    setInstructions(b.instructions || '');
  };

  const closeModal = () => {
    setModalMode(null);
    setSelectedTemplate(null);
    setEditingBinding(null);
  };

  const handleSave = async () => {
    if (!accountNumber.trim()) {
      showToast('Account number / wallet address is required', 'error');
      return;
    }

    try {
      setSaving(true);
      if (modalMode === 'edit' && editingBinding) {
        await paymentApi.updateMyBinding(editingBinding._id, {
          accountNumber: accountNumber.trim(),
          accountHolderName: accountHolderName.trim(),
          accountType: accountType.trim(),
          instructions: instructions.trim(),
        });
        showToast('Payment method updated', 'success');
      } else if (modalMode === 'create' && selectedTemplate) {
        await paymentApi.createMyBinding({
          templateId: selectedTemplate._id,
          accountNumber: accountNumber.trim(),
          accountHolderName: accountHolderName.trim(),
          accountType: accountType.trim(),
          instructions: instructions.trim(),
          isActive: true,
        });
        showToast(
          ownerType === 'agent'
            ? `${selectedTemplate.name} bound to your Agent profile`
            : `${selectedTemplate.name} linked to your withdrawal methods`,
          'success'
        );
      }
      closeModal();
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to save payment method', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (b: MyBinding) => {
    try {
      await paymentApi.updateMyBinding(b._id, { isActive: !b.isActive });
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const handleUnlink = async (b: MyBinding) => {
    try {
      await paymentApi.deleteMyBinding(b._id);
      showToast('Payment method unlinked', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to unlink method', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-surface-soft pb-10">
      <header className="sticky top-0 z-20 bg-white border-b border-line">
        <div className="flex items-center gap-3 px-4 h-14">
          <button onClick={() => navigate(-1)} aria-label="Back" className="p-1 -ml-1 text-ink">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-bold text-ink truncate">Payment & Withdraw Methods</h1>
            <p className="text-[11px] text-ink-muted truncate">
              {ownerType === 'agent'
                ? 'Agent Binding (used for Recharge & Withdrawals)'
                : 'Personal Withdrawal Binding'}
            </p>
          </div>
        </div>
      </header>

      {loading ? (
        <Loading className="pt-24" size="lg" />
      ) : (
        <div className="max-w-lg mx-auto p-4 space-y-5">
          {/* ── Section 1: My Linked Withdraw / Agent Methods ──────────────── */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {ownerType === 'agent' ? 'My Bound Agent Methods' : 'My Linked Withdraw Methods'}
              </h2>
              <span className="text-[11px] font-semibold text-ink-faint">
                {bindings.length} linked
              </span>
            </div>

            {bindings.length === 0 ? (
              <div className="bg-white border border-line rounded-2xl p-5 text-center">
                <WalletIcon className="w-8 h-8 text-ink-faint mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-ink-muted">
                  No payment methods linked yet.
                </p>
                <p className="text-[11px] text-ink-faint mt-0.5">
                  Select an available method below to bind your account.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-line rounded-2xl divide-y divide-line overflow-hidden">
                {bindings.map((b) => {
                  const tpl = typeof b.templateId === 'object' ? b.templateId : null;
                  const masterActive = tpl ? tpl.isActive !== false : true;
                  return (
                    <div key={b._id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {tpl?.logoUrl ? (
                          <img
                            src={getMediaUrl(tpl.logoUrl)}
                            alt={tpl.name}
                            className="w-10 h-10 rounded-xl object-contain bg-surface-sunken p-1 border border-line shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-surface-sunken text-ink font-bold text-sm flex items-center justify-center shrink-0">
                            {tpl?.name?.charAt(0)?.toUpperCase() || '?'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-ink">
                              {tpl?.name || 'Payment Method'}
                            </span>
                            {b.accountType && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-200">
                                {b.accountType}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                b.isActive && masterActive
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-surface-sunken text-ink-muted'
                              }`}
                            >
                              {!masterActive ? 'Disabled by Admin' : b.isActive ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          <p className="text-xs font-mono font-semibold text-ink-soft mt-0.5 truncate">
                            {b.accountNumber}
                          </p>
                          {b.accountHolderName && (
                            <p className="text-[11px] text-ink-muted truncate">
                              Holder: {b.accountHolderName}
                            </p>
                          )}
                          {b.instructions && (
                            <p className="text-[11px] text-ink-faint mt-0.5 truncate">
                              {b.instructions}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(b)}
                          title={b.isActive ? 'Pause' : 'Activate'}
                          className={`p-2 rounded-xl border ${
                            b.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                              : 'bg-surface-sunken border-line text-ink-muted'
                          }`}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          title="Edit"
                          className="p-2 rounded-xl border border-line bg-surface-sunken text-ink-soft hover:text-ink"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUnlink(b)}
                          title="Unlink"
                          className="p-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-600"
                        >
                          <Trash className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Section 2: Available Methods (Synced from /payment-info) ─── */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Available Payment Methods
            </h2>

            {templates.length === 0 ? (
              <div className="bg-white border border-line rounded-2xl p-6 text-center text-xs text-ink-muted">
                No payment methods configured by Admin yet.
              </div>
            ) : (
              <div className="bg-white border border-line rounded-2xl divide-y divide-line overflow-hidden">
                {templates.map((tpl) => {
                  const isBound = bindings.some((b) => {
                    const tid = typeof b.templateId === 'object' ? b.templateId?._id : b.templateId;
                    return tid === tpl._id;
                  });
                  return (
                    <div key={tpl._id} className="flex items-center gap-3 px-4 py-3.5">
                      {tpl.logoUrl ? (
                        <img
                          src={getMediaUrl(tpl.logoUrl)}
                          alt={tpl.name}
                          className="w-11 h-11 rounded-xl object-contain bg-surface-sunken p-1 border border-line shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-surface-sunken text-ink font-bold text-sm flex items-center justify-center shrink-0">
                          {tpl.name.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-sm text-ink truncate">{tpl.name}</span>
                          {isBound && <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          {ownerType === 'agent'
                            ? 'Bind to receive user recharges & payouts'
                            : 'Link to receive cash withdrawals'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openBindModal(tpl)}
                        className="h-8 px-3.5 rounded-full bg-accent-500 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isBound ? 'Add Another' : 'Bind'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Bind / Edit Sheet */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={closeModal} />
          <div className="relative w-full max-w-md bg-white rounded-t-sheet p-4 animate-slide-up safe-bottom">
            <h3 className="text-base font-bold text-ink mb-1">
              {modalMode === 'edit' ? 'Edit' : 'Bind'} {selectedTemplate?.name || 'Payment Method'}
            </h3>
            <p className="text-xs text-ink-muted mb-4">
              {ownerType === 'agent'
                ? 'This account will be shown to users selecting you on /recharge and for your payouts.'
                : 'This account will be linked to your profile for cash withdrawals.'}
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-ink block mb-1">
                  Account Number / Wallet Address *
                </label>
                <input
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="e.g. 017XXXXXXXX or wallet address"
                  className="w-full h-11 px-3 rounded-xl bg-surface-sunken text-sm text-ink placeholder:text-ink-faint border border-transparent focus:bg-white focus:border-accent-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-ink block mb-1">
                  Account Holder Name (Optional)
                </label>
                <input
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="e.g. Md. Karim"
                  className="w-full h-11 px-3 rounded-xl bg-surface-sunken text-sm text-ink placeholder:text-ink-faint border border-transparent focus:bg-white focus:border-accent-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-ink block mb-1">
                  Account Type (Optional)
                </label>
                <input
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value)}
                  placeholder="e.g. Personal, Agent, Merchant, TRC20"
                  className="w-full h-11 px-3 rounded-xl bg-surface-sunken text-sm text-ink placeholder:text-ink-faint border border-transparent focus:bg-white focus:border-accent-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-ink block mb-1">
                  Instructions / Note (Optional)
                </label>
                <input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="e.g. Send Money only"
                  className="w-full h-11 px-3 rounded-xl bg-surface-sunken text-sm text-ink placeholder:text-ink-faint border border-transparent focus:bg-white focus:border-accent-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2 mt-5">
              <button onClick={closeModal} className="flex-1 h-12 btn-secondary">
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 h-12 btn-primary disabled:opacity-50"
              >
                {saving ? 'Saving…' : modalMode === 'edit' ? 'Update' : 'Bind'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
