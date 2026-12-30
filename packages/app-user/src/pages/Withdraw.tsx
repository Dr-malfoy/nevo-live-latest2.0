import { useEffect, useState } from 'react';
import {
  PiCaretLeftBold as ArrowLeft,
  PiWarningCircleFill as AlertCircle,
  PiCheckCircleFill as CheckCircle,
  PiLinkBreakBold as Unlink,
  PiCheckBold as CheckIcon,
  PiShieldCheckFill as ShieldCheck,
  PiLightningFill as Lightning,
  PiUserFill as UserIcon,
  PiBankFill,
  PiWalletFill,
  PiKeyFill,
  PiLockKeyFill,
  PiXBold,
} from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';
import { paymentApi } from '../api/payment.api';
import { agencyApi, securityApi } from '../api';
import client from '../api/client';
import { useAuthStore, useSocketStore } from '../stores';
import { DiamondIcon, CoinIcon } from '../components/ui/CurrencyIcon';
import { getMediaUrl } from '../lib/media';
import {
  BkashLogo,
  NagadLogo,
  RocketLogo,
  UsdtLogo,
} from '../components/payment/PaymentLogos';

interface PayoutMethodItem {
  key: string;
  label: string;
  subtitle: string;
  color: string;
  bgActive: string;
  logo: React.ReactNode;
}

const PAYOUT_METHODS: PayoutMethodItem[] = [
  {
    key: 'bkash',
    label: 'bKash',
    subtitle: 'Personal / Merchant',
    color: '#E2136E',
    bgActive: 'bg-pink-50',
    logo: <BkashLogo className="w-9 h-9 shadow-sm rounded-xl shrink-0" />,
  },
  {
    key: 'nagad',
    label: 'Nagad',
    subtitle: 'Mobile Banking',
    color: '#F7941D',
    bgActive: 'bg-orange-50',
    logo: <NagadLogo className="w-9 h-9 shadow-sm rounded-xl shrink-0" />,
  },
  {
    key: 'rocket',
    label: 'Rocket',
    subtitle: 'DBBL Account',
    color: '#8C3494',
    bgActive: 'bg-purple-50',
    logo: <RocketLogo className="w-9 h-9 shadow-sm rounded-xl shrink-0" />,
  },
  {
    key: 'usdt',
    label: 'USDT (TRC20)',
    subtitle: 'Crypto Wallet',
    color: '#26A17B',
    bgActive: 'bg-emerald-50',
    logo: <UsdtLogo className="w-9 h-9 shadow-sm rounded-xl shrink-0" />,
  },
];

const MIN_WITHDRAWAL_COINS = 100000;
const PRESET_AMOUNTS = [100000, 130000, 260000, 650000, 1300000];

export const Withdraw = () => {
  const navigate = useNavigate();
  const { user, updateUser } = useAuthStore();

  const [rates, setRates] = useState<any>({ withdrawalRate: 130, diamondRate: 130, coinRate: 130 });
  const [actionMode, setActionMode] = useState<'withdraw' | 'transfer-coins'>('withdraw');
  const [currency] = useState<'coin'>('coin');
  const [method, setMethod] = useState('bkash');
  const [accountNumber, setAccountNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [myAgency, setMyAgency] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [myBindings, setMyBindings] = useState<any[]>([]);
  const [selectedBindingId, setSelectedBindingId] = useState<string>('');
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected' | 'paid'>('pending');

  // Asset Password Flow State
  const [assetPasswordState, setAssetPasswordState] = useState<{ isSet: boolean; lockedUntil?: string | null; failCount?: number } | null>(null);
  const [isCurrentDeviceTrusted, setIsCurrentDeviceTrusted] = useState<boolean | null>(null);
  const [showSetPinModal, setShowSetPinModal] = useState(false);
  const [showEnterPinModal, setShowEnterPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinLoading, setPinLoading] = useState(false);

  // Instant Direct UID Coin Transfer State
  const [recipientUid, setRecipientUid] = useState('');
  const [recipientPreview, setRecipientPreview] = useState<{ uid: string; nickname: string; avatar?: string } | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [coinTransferAmount, setCoinTransferAmount] = useState('');
  const [coinTransferSubmitting, setCoinTransferSubmitting] = useState(false);
  const [coinTransferError, setCoinTransferError] = useState('');
  const [coinTransferSuccess, setCoinTransferSuccess] = useState<{ txId: string; amount: number; recipient: any } | null>(null);

  const linked = !!user?.agencyId;

  const loadAssetPasswordState = async () => {
    try {
      const { data } = await securityApi.getAssetPasswordState();
      if (data?.success && data?.data) {
        setAssetPasswordState(data.data);
      }
    } catch {}
  };

  const loadDeviceTrustState = async () => {
    try {
      const { data } = await securityApi.getDevices();
      if (data?.success && data?.data) {
        setIsCurrentDeviceTrusted(Boolean(data.data.isCurrentDeviceTrusted));
      }
    } catch {}
  };

  useEffect(() => {
    paymentApi.getMethods().then(({ data }: any) => {
      if (data?.success) setRates(data.data);
    });
    paymentApi.getMyBindings().then(({ data }: any) => {
      if (data?.success && Array.isArray(data.data?.bindings)) {
        const active = data.data.bindings.filter(
          (b: any) => b.isActive && b.templateId && b.templateId.isActive !== false
        );
        setMyBindings(active);
        if (active.length > 0 && !selectedBindingId) {
          setSelectedBindingId(active[0]._id);
          setMethod(active[0].templateId.name);
          setAccountNumber(active[0].accountNumber);
        }
      }
    }).catch(() => {});
    if (linked) {
      agencyApi.getMyAgency().then(({ data }: any) => {
        if (data?.success) setMyAgency(data.data);
      });
    }
    loadRequests();
    loadAssetPasswordState();
    loadDeviceTrustState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, linked]);

  const socket = useSocketStore((s) => s.socket);
  useEffect(() => {
    if (!socket) return;
    const onTrusted = () => {
      loadDeviceTrustState();
    };
    socket.on('security:device_trusted', onTrusted);
    return () => {
      socket.off('security:device_trusted', onTrusted);
    };
  }, [socket]);

  const loadRequests = async () => {
    try {
      const { data } = await paymentApi.getWithdrawals({ status: tab });
      if (data?.success) setRequests(data.data || []);
    } catch {}
  };

  const rate = (rates.withdrawalRate && rates.withdrawalRate > 1) ? rates.withdrawalRate : (rates.coinRate && rates.coinRate > 1 ? rates.coinRate : 130);
  const parsedAmount = parseInt(amount) || 0;
  const bdtValue = parsedAmount / rate;
  const currentBalance = Math.floor(user?.coins || 0);

  // Instant UID lookup for Transfer Coins
  useEffect(() => {
    const cleanUid = recipientUid.trim();
    if (!cleanUid) {
      setRecipientPreview(null);
      setLookupError('');
      return;
    }
    if (user?.uid && cleanUid === String(user.uid)) {
      setRecipientPreview(null);
      setLookupError('Cannot transfer coins to your own UID');
      return;
    }

    const timer = setTimeout(async () => {
      setLookupLoading(true);
      setLookupError('');
      try {
        const { data } = await client.get('/transfer/quote', { params: { receiverUid: cleanUid } });
        const rec = data?.data?.receiver || data?.data;
        if (data?.success && rec) {
          setRecipientPreview({
            uid: rec.uid || cleanUid,
            nickname: rec.nickname || 'User',
            avatar: rec.avatar,
          });
          setLookupError('');
        } else {
          setRecipientPreview(null);
          setLookupError('User not found with this UID');
        }
      } catch (err: any) {
        setRecipientPreview(null);
        setLookupError(err.response?.data?.error || 'User not found with this UID');
      } finally {
        setLookupLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [recipientUid, user?.uid]);

  const parsedCoinTransferAmount = parseInt(coinTransferAmount, 10) || 0;

  const handleCoinTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCoinTransferError('');

    if (isCurrentDeviceTrusted === false) {
      setCoinTransferError('Coin transfer is blocked on untrusted devices. Please approve this device from your original trusted phone first.');
      return;
    }

    const cleanUid = recipientUid.trim();
    if (!cleanUid) {
      setCoinTransferError('Please enter a recipient UID');
      return;
    }
    if (user?.uid && cleanUid === String(user.uid)) {
      setCoinTransferError('Cannot transfer coins to your own UID');
      return;
    }
    if (!recipientPreview) {
      setCoinTransferError('Please enter a valid recipient UID');
      return;
    }
    if (!parsedCoinTransferAmount || parsedCoinTransferAmount < 100000) {
      setCoinTransferError('Minimum coin transfer is 100,000 coins');
      return;
    }
    if (parsedCoinTransferAmount > currentBalance) {
      setCoinTransferError(`Insufficient coin balance. Available: ${currentBalance.toLocaleString()} coins`);
      return;
    }

    setCoinTransferSubmitting(true);
    try {
      const { data } = await paymentApi.transferCoins({
        recipientUid: cleanUid,
        amount: parsedCoinTransferAmount,
      });
      if (data?.success && data?.data) {
        updateUser({ coins: data.data.senderBalance } as any);
        setCoinTransferSuccess({
          txId: data.data.txId,
          amount: data.data.amount,
          recipient: data.data.recipient,
        });
        setCoinTransferAmount('');
      }
    } catch (err: any) {
      setCoinTransferError(err.response?.data?.error || 'Failed to transfer coins');
    } finally {
      setCoinTransferSubmitting(false);
    }
  };

  const handlePresetClick = (preset: number) => {
    setAmount(preset.toString());
  };

  const handleMaxClick = () => {
    if (currentBalance > 0) {
      setAmount(currentBalance.toString());
    }
  };

  const handleInitiateWithdrawal = () => {
    if (isCurrentDeviceTrusted === false) {
      setError('Withdrawal is blocked on untrusted devices. Please approve this device from your original trusted phone first.');
      return;
    }
    if (!amount || parsedAmount <= 0) {
      setError('Please enter a valid withdrawal amount');
      return;
    }
    if (parsedAmount < MIN_WITHDRAWAL_COINS) {
      setError(`Minimum withdrawal limit is ${MIN_WITHDRAWAL_COINS.toLocaleString()} coins`);
      return;
    }
    if (parsedAmount > currentBalance) {
      setError(`Insufficient ${currency} balance. You only have ${currentBalance.toLocaleString()} ${currency}s`);
      return;
    }
    if (!accountNumber) {
      setError('Please enter your recipient account number or wallet address');
      return;
    }

    setError('');
    setPinError('');

    // If first time (asset password not set), show creation modal
    if (!assetPasswordState?.isSet) {
      setNewPin('');
      setConfirmPin('');
      setShowSetPinModal(true);
    } else {
      setEnteredPin('');
      setShowEnterPinModal(true);
    }
  };

  const executeWithdrawal = async (password: string) => {
    setSubmitting(true);
    setError('');
    try {
      await paymentApi.createWithdrawal({
        currency,
        amount: parsedAmount,
        method,
        accountNumber,
        assetPassword: password,
      });
      setSuccess(true);
      setAmount('');
      setAccountNumber('');
      setShowEnterPinModal(false);
      setShowSetPinModal(false);
      loadRequests();
      // Update local user balance in store
      if (user) {
        updateUser({ coins: Math.max(0, (user.coins || 0) - parsedAmount) } as any);
      }
      return true;
    } catch (err: any) {
      const errMsg = err.response?.data?.error || 'Failed to create withdrawal request';
      setPinError(errMsg);
      setError(errMsg);
      if (err.response?.data?.code === 'ASSET_PASSWORD_LOCKED') {
        setAssetPasswordState((prev: any) => ({ ...prev, lockedUntil: new Date(Date.now() + 30 * 60 * 1000).toISOString() }));
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePinAndWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(newPin)) {
      setPinError('Asset password must be exactly 4 numeric digits');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('PINs do not match. Please enter the same 4-digit PIN in both fields.');
      return;
    }

    setPinLoading(true);
    setPinError('');
    try {
      await securityApi.setAssetPassword(newPin);
      setAssetPasswordState({ isSet: true, failCount: 0 });
      // Proceed directly to execute the withdrawal with the new PIN
      const ok = await executeWithdrawal(newPin);
      if (ok) {
        setShowSetPinModal(false);
      }
    } catch (err: any) {
      setPinError(err.response?.data?.error || 'Failed to set asset password');
    } finally {
      setPinLoading(false);
    }
  };

  const handleVerifyPinAndWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(enteredPin)) {
      setPinError('Asset password must be exactly 4 numeric digits');
      return;
    }
    setPinLoading(true);
    setPinError('');
    try {
      await executeWithdrawal(enteredPin);
    } finally {
      setPinLoading(false);
    }
  };

  const handleLeave = async () => {
    if (!confirm('Unlink from this agent? You will lose withdrawal access until you link another agent.')) return;
    try {
      await agencyApi.leave();
      updateUser({ agencyId: undefined, role: 'user' } as any);
      setMyAgency(null);
    } catch {}
  };

  const tabs = ['pending', 'approved', 'paid', 'rejected'] as const;

  // If user is not linked to any agency/agent
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-16 font-sans">
      {/* ── Top Header ────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 transition-colors"
            aria-label="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900 leading-tight">Withdraw Earnings</h1>
            <p className="text-[11px] font-medium text-slate-500">Direct Agency Cashout</p>
          </div>
        </div>

        {/* Current User Balance Pills */}
        <div className="flex items-center gap-1.5">
          <div className="bg-cyan-50 border border-cyan-200 px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-sm">
            <DiamondIcon className="w-3.5 h-3.5 text-cyan-500" />
            <span className="text-xs font-bold text-cyan-900 tabular-nums">
              {user?.diamonds?.toLocaleString() || 0}
            </span>
          </div>
          <div className="bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-sm">
            <CoinIcon className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-xs font-bold text-amber-900 tabular-nums">
              {user?.coins?.toLocaleString() || 0}
            </span>
          </div>
        </div>
      </header>

      {/* ── Main Content ────────────────────────────────────────────── */}
      <div className="max-w-lg mx-auto p-4 space-y-5">
        {/* ── 3-Button Action Bar (Withdraw Cash | Transfer Diamonds | Transfer Coins) ── */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-200/80 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setActionMode('withdraw')}
            className={`py-2.5 px-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
              actionMode === 'withdraw'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Withdraw Cash</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/transfer')}
            className="py-2.5 px-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1 whitespace-nowrap text-slate-600 hover:text-slate-900 hover:bg-white/60"
          >
            <DiamondIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            <span>Transfer Diamonds</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionMode('transfer-coins');
              setCoinTransferSuccess(null);
              setCoinTransferError('');
            }}
            className={`py-2.5 px-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
              actionMode === 'transfer-coins'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CoinIcon className={`w-3.5 h-3.5 shrink-0 ${actionMode === 'transfer-coins' ? 'text-white' : 'text-amber-500'}`} />
            <span>Transfer Coins</span>
          </button>
        </div>

        {isCurrentDeviceTrusted === false && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-extrabold text-amber-900">Untrusted Device — Withdrawals Locked</p>
              <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                Withdrawal is disabled on this device. Please confirm 'This is my device' from your primary trusted device first.
              </p>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="mt-2 text-[11px] font-bold text-amber-900 underline hover:text-amber-700"
              >
                View Trusted Devices on Profile
              </button>
            </div>
          </div>
        )}

        {actionMode === 'transfer-coins' ? (
          /* ── Instant Direct UID Coin Transfer Panel ──────────────── */
          <div className="space-y-4">
            {/* Current Coin Balance Display */}
            <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-300/60 flex items-center justify-center">
                  <CoinIcon className="w-6 h-6 text-amber-500" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Available Coin Balance</p>
                  <p className="text-2xl font-black text-slate-900 tabular-nums">
                    {currentBalance.toLocaleString()} <span className="text-xs font-bold text-amber-700">Coins</span>
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full">
                Instant UID Transfer
              </span>
            </div>

            {coinTransferSuccess ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm space-y-3">
                <div className="w-16 h-16 bg-emerald-50 border-2 border-emerald-200 rounded-full flex items-center justify-center mx-auto text-emerald-500 shadow-sm">
                  <CheckCircle className="w-10 h-10" />
                </div>
                <h2 className="text-xl font-black text-slate-900">Coins Transferred!</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-900">{coinTransferSuccess.amount.toLocaleString()} Coins</strong> were sent instantly to{' '}
                  <strong className="text-slate-900">{coinTransferSuccess.recipient?.nickname || coinTransferSuccess.recipient?.uid}</strong>{' '}
                  (UID: <span className="font-mono">{coinTransferSuccess.recipient?.uid}</span>).
                </p>
                <p className="text-[11px] font-mono text-slate-400">TX ID: {coinTransferSuccess.txId}</p>
                <button
                  type="button"
                  onClick={() => {
                    setCoinTransferSuccess(null);
                    setRecipientUid('');
                    setRecipientPreview(null);
                  }}
                  className="w-full py-3 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs shadow-md transition-all"
                >
                  Send Another Transfer
                </button>
              </div>
            ) : (
              <form onSubmit={handleCoinTransferSubmit} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
                {/* Recipient UID Input */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Recipient UID <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={recipientUid}
                    onChange={(e) => setRecipientUid(e.target.value)}
                    placeholder="Enter any user's UID (e.g. 168001)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-mono"
                  />

                  {/* Live Recipient Preview */}
                  {lookupLoading && (
                    <p className="text-[11px] text-slate-400 mt-2 font-medium">Looking up user UID...</p>
                  )}
                  {!lookupLoading && lookupError && (
                    <p className="text-[11px] text-rose-600 mt-2 font-semibold">{lookupError}</p>
                  )}
                  {!lookupLoading && recipientPreview && (
                    <div className="mt-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                      {recipientPreview.avatar ? (
                        <img
                          src={recipientPreview.avatar}
                          alt={recipientPreview.nickname}
                          className="w-10 h-10 rounded-full object-cover border border-emerald-300"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-sm">
                          {recipientPreview.nickname?.charAt(0)?.toUpperCase() || 'U'}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{recipientPreview.nickname}</p>
                        <p className="text-[11px] font-mono text-emerald-700">UID: {recipientPreview.uid}</p>
                      </div>
                      <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                    </div>
                  )}
                </div>

                {/* Coin Amount Input */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Coin Amount <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setCoinTransferAmount(currentBalance > 0 ? currentBalance.toString() : '')}
                      className="text-xs font-bold text-amber-600 hover:text-amber-700"
                    >
                      Max ({currentBalance.toLocaleString()})
                    </button>
                  </div>

                  <input
                    type="number"
                    min="100000"
                    step="1"
                    value={coinTransferAmount}
                    onChange={(e) => setCoinTransferAmount(e.target.value)}
                    placeholder="Minimum 100,000 coins"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 mb-2.5"
                  />

                  {/* Quick-Fill Preset Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {[100000, 200000, 500000, 1000000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCoinTransferAmount(preset.toString())}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                          coinTransferAmount === preset.toString()
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                {coinTransferError && (
                  <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold p-3 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                    <span>{coinTransferError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    coinTransferSubmitting ||
                    !recipientPreview ||
                    parsedCoinTransferAmount < 100000 ||
                    parsedCoinTransferAmount > currentBalance ||
                    isCurrentDeviceTrusted === false
                  }
                  className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl font-black text-sm shadow-md shadow-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {coinTransferSubmitting ? 'Transferring...' : 'Transfer Coins'}
                </button>
              </form>
            )}
          </div>
        ) : !linked ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-16 h-16 bg-amber-50 border-2 border-amber-200 rounded-full flex items-center justify-center mx-auto text-amber-500">
              <Unlink className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 mb-1">Link an Agent First</h2>
              <p className="text-xs text-slate-500 leading-relaxed max-w-sm mx-auto">
                Cash withdrawals are processed through certified agency partners. You can still use <strong>Transfer Coins</strong> or <strong>Transfer Diamonds</strong> anytime.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                onClick={() => navigate('/settings')}
                className="w-full py-3 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs shadow-sm transition-all"
              >
                Go to Link Agent
              </button>
              <button
                onClick={() => navigate('/agencies')}
                className="w-full py-2.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl font-semibold text-xs transition-all"
              >
                Browse Certified Agencies
              </button>
            </div>
          </div>
        ) : (
          <>
        {myAgency && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 text-white font-bold text-sm flex items-center justify-center shadow-xs">
                {typeof myAgency.agentId === 'object' ? myAgency.agentId?.nickname?.charAt(0)?.toUpperCase() : 'A'}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-900">
                    {typeof myAgency.agentId === 'object' ? myAgency.agentId?.nickname : 'Linked Agent'}
                  </span>
                  <span className="text-[9px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.2 rounded-full uppercase">
                    Verified
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium">{myAgency.name || 'Official Partner Agency'}</p>
              </div>
            </div>

            <button
              onClick={handleLeave}
              className="text-xs font-bold text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 px-2.5 py-1.5 rounded-xl transition-all"
            >
              Unlink
            </button>
          </div>
        )}

        {success ? (
          /* ── Success Feedback ────────────────────────────────────── */
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm">
            <div className="w-16 h-16 bg-emerald-50 border-2 border-emerald-200 rounded-full flex items-center justify-center mx-auto mb-3 text-emerald-500 shadow-sm animate-bounce">
              <CheckCircle className="w-10 h-10" />
            </div>
            <h2 className="text-xl font-black text-slate-900 mb-1">Withdrawal Requested!</h2>
            <p className="text-slate-600 text-xs mb-5 leading-relaxed">
              Your cashout request has been submitted to your linked agent. They will verify and send the funds to your designated account.
            </p>
            <button
              onClick={() => setSuccess(false)}
              className="w-full py-3 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs shadow-md transition-all"
            >
              Submit Another Request
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* ── 1. Currency to Withdraw (Coins Only) ─────────────── */}
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                1. Select Asset to Cash Out
              </label>

              <div className="grid grid-cols-1 gap-3">
                {/* Coins (Standard for earnings) */}
                <div
                  className="relative p-3.5 rounded-2xl border-2 border-amber-500 bg-white shadow-md shadow-amber-500/10 ring-2 ring-amber-500/20 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100">
                      <CoinIcon className="w-6 h-6 text-amber-500" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">Coins (Earnings)</span>
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                          Rate: {rate} Coins = ৳1 BDT
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-medium">
                        Available Balance: {user?.coins?.toLocaleString() || 0} Coins (≈ ৳{((user?.coins || 0) / rate).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT)
                      </span>
                    </div>
                  </div>
                  <span className="w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center text-xs shadow-sm">
                    <CheckIcon className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>

            {/* ── 2. Payout Methods ────────────────────────────────── */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. My Linked Withdraw Methods
                </label>
                <button
                  type="button"
                  onClick={() => navigate('/withdraw-methods')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
                >
                  + Manage / Bind
                </button>
              </div>

              {myBindings.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {myBindings.map((b) => {
                    const tpl = typeof b.templateId === 'object' ? b.templateId : null;
                    const isSelected = selectedBindingId === b._id;
                    return (
                      <button
                        key={b._id}
                        type="button"
                        disabled={isCurrentDeviceTrusted === false}
                        onClick={() => {
                          setSelectedBindingId(b._id);
                          setMethod(tpl?.name || 'Withdraw');
                          setAccountNumber(b.accountNumber);
                        }}
                        className={`relative p-3 rounded-2xl border-2 transition-all flex items-center gap-2.5 text-left disabled:opacity-50 ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/60 shadow-sm ring-2 ring-indigo-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        {tpl?.logoUrl ? (
                          <img
                            src={getMediaUrl(tpl.logoUrl)}
                            alt={tpl.name}
                            className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {tpl?.name?.charAt(0)?.toUpperCase() || '?'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-slate-900 truncate">{tpl?.name}</p>
                            {b.accountType && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600">
                                {b.accountType}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-600 truncate">{b.accountNumber}</p>
                        </div>
                        {isSelected && (
                          <div className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] shrink-0">
                            <CheckIcon className="w-2.5 h-2.5" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 text-center space-y-2">
                  <p className="text-xs text-slate-500 font-medium">
                    No linked withdraw methods yet. Bind one to auto-fill your payout details.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/withdraw-methods')}
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
                  >
                    Bind Withdraw Method
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {PAYOUT_METHODS.map((m) => {
                  const isSelected = !selectedBindingId && method === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      disabled={isCurrentDeviceTrusted === false}
                      onClick={() => {
                        setSelectedBindingId('');
                        setMethod(m.key);
                      }}
                      style={{ borderColor: isSelected ? m.color : undefined }}
                      className={`relative p-3 rounded-2xl border-2 transition-all flex items-center gap-2.5 text-left disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected
                          ? `${m.bgActive} shadow-sm ring-2 ring-slate-900/10`
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      {m.logo}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{m.label}</p>
                        <p className="text-[10px] text-slate-500 font-medium truncate">{m.subtitle}</p>
                      </div>

                      {isSelected && (
                        <div
                          className="absolute top-2 right-2 w-4 h-4 rounded-full text-white flex items-center justify-center text-[10px] shadow-sm"
                          style={{ backgroundColor: m.color }}
                        >
                          <CheckIcon className="w-2.5 h-2.5" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── 3. Account Number / Recipient Info ────────────────── */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  {method === 'usdt' ? 'USDT (TRC20) Wallet Address' : `${method.toUpperCase()} Account Number`} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  disabled={isCurrentDeviceTrusted === false}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder={method === 'usdt' ? 'T...' : '01XXXXXXXXX'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 disabled:opacity-50 disabled:cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-400 mt-1 font-medium">
                  Ensure the number/address is accurate to avoid transfer delays.
                </p>
              </div>

              {/* ── 4. Amount to Cash Out ──────────────────────────── */}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Amount ({currency.toUpperCase()}S) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    disabled={isCurrentDeviceTrusted === false}
                    onClick={handleMaxClick}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cash Out All
                  </button>
                </div>

                <div className="relative mb-2.5">
                  <input
                    type="number"
                    disabled={isCurrentDeviceTrusted === false}
                    min={MIN_WITHDRAWAL_COINS}
                    placeholder={`Minimum ${MIN_WITHDRAWAL_COINS.toLocaleString()} coins`}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <p className={`mt-1 text-[11px] font-medium ${parsedAmount > 0 && parsedAmount < MIN_WITHDRAWAL_COINS ? 'text-rose-600' : 'text-slate-500'}`}>
                    Minimum withdrawal limit: {MIN_WITHDRAWAL_COINS.toLocaleString()} coins
                  </p>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESET_AMOUNTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={isCurrentDeviceTrusted === false}
                      onClick={() => handlePresetClick(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                        amount === p.toString()
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {p.toLocaleString()} Coins <span className="text-[10px] font-normal opacity-75">(৳{Math.floor(p / rate).toLocaleString()})</span>
                    </button>
                  ))}
                </div>

                {/* Conversion calculation banner */}
                {parsedAmount > 0 && (
                  <div className="p-3 bg-gradient-to-r from-slate-900 to-slate-800 rounded-xl text-white flex items-center justify-between shadow-sm">
                    <div>
                      <p className="text-[10px] text-slate-400">Estimated Payout in BDT</p>
                      <p className="text-lg font-black text-white tabular-nums">
                        ≈ ৳{bdtValue.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT
                      </p>
                    </div>
                    <div className="text-right border-l border-slate-700 pl-3">
                      <p className="text-[10px] text-slate-400">Conversion Rate</p>
                      <p className="text-xs font-bold text-amber-300">{rate} Coins = 1 BDT</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Error Banner ──────────────────────────────────────── */}
            {error && (
              <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold p-3.5 rounded-xl shadow-sm">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{error}</span>
              </div>
            )}

            {/* ── Submit Button ─────────────────────────────────────── */}
            <button
              type="button"
              onClick={handleInitiateWithdrawal}
              disabled={submitting || !amount || parsedAmount <= 0 || !accountNumber || isCurrentDeviceTrusted === false}
              className="w-full py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-black hover:bg-black text-white rounded-2xl font-black text-sm tracking-wide shadow-lg shadow-slate-900/10 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.99] flex items-center justify-center gap-2"
            >
              {submitting ? (
                <span className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Submitting Request...
                </span>
              ) : (
                <span>Request Withdrawal {bdtValue > 0 ? `(≈ ৳${bdtValue.toLocaleString()})` : ''}</span>
              )}
            </button>

            {/* ── Security Trust Badges ───────────────────────────── */}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-[11px] font-bold text-slate-800">Agent Guaranteed Payout</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center gap-1.5">
                <Lightning className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-[11px] font-bold text-slate-800">Fast Verification</span>
              </div>
            </div>

            {/* ── Withdrawal Requests History Tabs ──────────────────── */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Withdrawal Status
                </label>
              </div>

              <div className="bg-slate-200/70 p-1 rounded-2xl flex gap-1 mb-3">
                {tabs.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold capitalize transition-all ${
                      tab === t
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {requests.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-1 shadow-sm">
                  <p className="text-xs font-bold text-slate-700">No {tab} withdrawals</p>
                  <p className="text-[11px] text-slate-400">
                    Requests in this state will be listed here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {requests.map((r: any) => {
                    const isPaid = r.status === 'paid';
                    const isApproved = r.status === 'approved';
                    const isPending = r.status === 'pending';
                    return (
                      <div
                        key={r._id}
                        className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-xs font-bold text-slate-900 capitalize">
                              {r.method} • <span className="font-mono text-slate-600">{r.accountNumber}</span>
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(r.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <span
                            className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                              isPaid
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : isApproved
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : isPending
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {r.status}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
                          <span className="font-medium text-slate-500">Cashed Out</span>
                          <span className="font-bold flex items-center gap-1 text-slate-900">
                            {r.currency === 'diamond' ? <DiamondIcon className="w-3.5 h-3.5 text-cyan-500" /> : <CoinIcon className="w-3.5 h-3.5 text-amber-500" />}
                            {r.amount?.toLocaleString()} {r.currency}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-500">BDT Received</span>
                          <span className="font-black text-slate-900 tabular-nums">
                            ৳{r.amountBdt?.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {/* ── Modal 1: Create Asset Password (First Time) ──────────── */}
      {showSetPinModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shadow-xs">
                  <PiKeyFill className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 leading-tight">Set Asset Password</h3>
                  <p className="text-[11px] text-slate-500">First-time withdrawal security</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSetPinModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <PiXBold className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              To safeguard your account and earnings, please create a <strong>4-digit numeric PIN</strong>. You will need this password every time you request a withdrawal.
            </p>

            {pinError && (
              <div className="p-3 mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{pinError}</span>
              </div>
            )}

            <form onSubmit={handleCreatePinAndWithdraw} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  New 4-Digit Asset PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full text-center text-2xl font-mono tracking-widest py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  Confirm 4-Digit Asset PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full text-center text-2xl font-mono tracking-widest py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={pinLoading || newPin.length !== 4 || confirmPin.length !== 4}
                className="w-full py-3.5 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs shadow-md transition disabled:opacity-40 flex items-center justify-center gap-2"
              >
                {pinLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Setting Password & Submitting...</span>
                  </>
                ) : (
                  <span>Set Password & Withdraw</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal 2: Enter Asset Password (Subsequent Times) ──────── */}
      {showEnterPinModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center shadow-xs">
                  <PiLockKeyFill className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 leading-tight">Enter Asset Password</h3>
                  <p className="text-[11px] text-slate-500">Security verification</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEnterPinModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
                aria-label="Close"
              >
                <PiXBold className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Enter your 4-digit asset password to authorize withdrawing{' '}
              <strong>{parsedAmount.toLocaleString()} {currency}</strong> (≈ ৳{bdtValue.toLocaleString()} BDT).
            </p>

            {pinError && (
              <div className="p-3 mb-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{pinError}</span>
              </div>
            )}

            <form onSubmit={handleVerifyPinAndWithdraw} className="space-y-4">
              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={enteredPin}
                  onChange={(e) => setEnteredPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full text-center text-3xl font-mono tracking-widest py-3 px-4 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={pinLoading || enteredPin.length !== 4}
                className="w-full py-3.5 bg-slate-900 hover:bg-black text-white rounded-xl font-bold text-xs shadow-md transition disabled:opacity-40 flex items-center justify-center gap-2"
              >
                {pinLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Verifying PIN...</span>
                  </>
                ) : (
                  <span>Confirm Withdrawal</span>
                )}
              </button>

              <div className="pt-2 text-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowEnterPinModal(false);
                    navigate('/help?tab=ticket&category=Asset%20Password%20Recovery');
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline flex items-center justify-center gap-1 mx-auto"
                >
                  Forgot Asset Password? Contact Admin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
