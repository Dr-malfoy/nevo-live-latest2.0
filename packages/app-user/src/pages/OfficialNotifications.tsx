import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  PiCaretLeftBold as ArrowLeft,
  PiMegaphoneFill as OfficialIcon,
  PiWalletFill as WalletIcon,
  PiShieldCheckFill as SecurityIcon,
  PiCaretLeftBold as ChevronLeft,
  PiCaretRightBold as ChevronRight,
} from 'react-icons/pi';
import { chatApi, type OfficialChatKey } from '../api/chat.api';
import { securityApi } from '../api/economy.api';
import { useAuthStore, useSocketStore, useUIStore } from '../stores';

interface OfficialItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  icon?: string;
  read?: boolean;
  seen?: boolean;
  targetUrl?: string;
  data?: Record<string, any>;
  createdAt: string;
}

const CHANNEL_META: Record<string, { title: string; emptyText: string }> = {
  system: {
    title: 'Official Notice',
    emptyText: 'No official notices yet.',
  },
  wallet_transactions: {
    title: 'Deposit & Withdraw',
    emptyText: 'No deposit, withdrawal, or exchange receipts yet.',
  },
  security_alerts: {
    title: 'Security & Account',
    emptyText: 'No login or security alerts yet.',
  },
};

export const OfficialNotifications = () => {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const { key } = useParams<{ key?: string }>();
  const channelKey = (key || 'system') as OfficialChatKey;
  const meta = CHANNEL_META[channelKey] || CHANNEL_META.system;

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const socket = useSocketStore((s) => s.socket);
  const [items, setItems] = useState<OfficialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const handleSecurityDeviceAction = async (
    notifId: string,
    deviceId: string,
    action: 'trusted' | 'logged_out'
  ) => {
    if (!deviceId) return;
    setActionLoadingId(notifId);
    try {
      if (action === 'trusted') {
        await securityApi.trustDevice(deviceId);
        showToast('Device approved and marked as trusted.', 'success');
      } else {
        await securityApi.removeDevice(deviceId);
        showToast('Device logged out immediately.', 'success');
      }
      setItems((prev) =>
        prev.map((item) =>
          item._id === notifId
            ? { ...item, data: { ...(item.data || {}), actionTaken: action } }
            : item
        )
      );
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Action failed', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const load = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const { data } = await chatApi.getOfficialItems(channelKey, p);
      if (data.success) {
        setItems(data.data || []);
        const total = data.pagination?.total ?? (data.data?.length || 0);
        setTotalPages(Math.max(1, Math.ceil(total / 20)));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [channelKey]);

  useEffect(() => {
    setPage(1);
  }, [channelKey]);

  useEffect(() => {
    load(page);
  }, [page, load]);

  useEffect(() => {
    if (isAuthenticated) {
      chatApi.markOfficialRead(channelKey).catch(() => {});
    }
  }, [isAuthenticated, channelKey, items.length]);

  useEffect(() => {
    if (!socket) return;
    const onNew = () => {
      load(1);
    };
    socket.on('notification:new', onNew);
    socket.on('notification', onNew);
    return () => {
      socket.off('notification:new', onNew);
      socket.off('notification', onNew);
    };
  }, [socket, load]);

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  const renderHeaderIcon = () => {
    if (channelKey === 'wallet_transactions') {
      return <WalletIcon className="w-5 h-5 text-emerald-600" />;
    }
    if (channelKey === 'security_alerts') {
      return <SecurityIcon className="w-5 h-5 text-amber-600" />;
    }
    return <OfficialIcon className="w-5 h-5 text-blue-600" />;
  };

  const renderReceiptCard = (n: OfficialItem) => {
    const d = n.data || {};
    const title = d.receiptTitle || n.title || 'Successful Exchange';
    const contractAddress = d.contractAddress || d.accountNumber;
    const contractRole = d.contractRole;
    const usdAmount = d.usdAmount;
    const localAmount = d.localAmount;
    const deductionAmount = d.deductionAmount;
    const deductionUnit = d.deductionUnit || 'points';
    const deductionId = d.deductionId;
    const increaseAmount = d.increaseAmount;
    const increaseUnit = d.increaseUnit || 'coins';
    const increaseId = d.increaseId;
    const dateTime = d.dateTime || new Date(n.createdAt).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const device = d.device || 'NavoLive App';
    const location = d.location;

    return (
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
        <h2 className="text-[15px] font-bold text-[#111827] mb-3">{title}</h2>

        <div className="space-y-2.5 text-[13px]">
          {contractAddress && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">Contract address</span>
              <div className="text-right text-[#111827] font-medium break-all leading-snug">
                <div>{contractAddress}</div>
                {contractRole && (
                  <div className="text-xs text-[#6B7280] mt-0.5">({contractRole})</div>
                )}
              </div>
            </div>
          )}

          {usdAmount !== undefined && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">
                {d.transactionType === 'deposit' ? 'Deposit Amount' : 'Withdrawal Amount'}
              </span>
              <span className="text-right text-[#111827] font-semibold tabular-nums">
                ${usdAmount}
              </span>
            </div>
          )}

          {localAmount !== undefined && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">Local Currency</span>
              <span className="text-right text-[#111827] font-semibold tabular-nums">
                Tk{localAmount}
              </span>
            </div>
          )}

          {deductionAmount !== undefined && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">Deduction</span>
              <div className="text-right text-[#111827] font-medium leading-snug">
                <div>{Number(deductionAmount).toLocaleString()} {deductionUnit}</div>
                {deductionId && (
                  <div className="text-xs text-[#6B7280] mt-0.5">(ID:{deductionId})</div>
                )}
              </div>
            </div>
          )}

          {increaseAmount !== undefined && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">Increase</span>
              <div className="text-right text-[#111827] font-medium leading-snug">
                <div>{Number(increaseAmount).toLocaleString()} {increaseUnit}</div>
                {increaseId && (
                  <div className="text-xs text-[#6B7280] mt-0.5">(ID:{increaseId})</div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-start justify-between gap-4">
            <span className="text-[#9CA3AF] shrink-0">Time &amp; Date</span>
            <span className="text-right text-[#111827] font-medium">{dateTime}</span>
          </div>

          <div className="flex items-start justify-between gap-4">
            <span className="text-[#9CA3AF] shrink-0">Device</span>
            <span className="text-right text-[#111827] font-medium">{device}</span>
          </div>

          {location && (
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#9CA3AF] shrink-0">Location</span>
              <span className="text-right text-[#111827] font-medium">{location}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="w-full border-t border-gray-100 mt-3 pt-2.5 flex items-center justify-between text-[13px] font-semibold text-blue-600 hover:text-blue-700 active:opacity-80 transition-opacity"
        >
          <span>Check for coins</span>
          <ChevronRight className="w-4 h-4 text-blue-500" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-8">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md flex items-center gap-3 px-4 h-14 border-b border-gray-200/80">
        <button onClick={() => navigate(-1)} className="p-1 -ml-1 text-gray-800">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-bold text-gray-900 flex items-center gap-2">
          {renderHeaderIcon()}
          <span>{meta.title}</span>
        </h1>
      </div>

      <div className="p-4 space-y-4 max-w-lg mx-auto">
        {loading ? (
          <p className="text-center text-gray-500 py-10 text-sm">Loading...</p>
        ) : items.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <div className="w-14 h-14 rounded-full bg-white shadow-xs flex items-center justify-center mx-auto">
              {renderHeaderIcon()}
            </div>
            <p className="text-gray-500 text-sm">{meta.emptyText}</p>
          </div>
        ) : (
          items.map((n) => (
            <div key={n._id} className="space-y-2">
              <div className="flex justify-center">
                <span className="text-[11px] font-medium text-gray-400 bg-gray-200/60 px-2.5 py-0.5 rounded-full">
                  {formatTime(n.createdAt)}
                </span>
              </div>

              {channelKey === 'wallet_transactions' ? (
                renderReceiptCard(n)
              ) : channelKey === 'security_alerts' && n.data?.event === 'untrusted_device_login' ? (
                <div className="bg-white rounded-xl p-4 shadow-sm border border-amber-200/80">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="font-bold text-sm text-[#111827]">{n.title}</p>
                    {!n.read && !n.seen && (
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" aria-label="Unread" />
                    )}
                  </div>
                  <div className="bg-gray-50 rounded-lg p-2.5 text-xs text-gray-600 space-y-1 mb-2.5 border border-gray-100">
                    <p><span className="font-semibold text-gray-800">Device:</span> {n.data.device || 'Unknown'}</p>
                    <p><span className="font-semibold text-gray-800">Location:</span> {n.data.ip || 'Unknown'} / {n.data.location || 'Unknown'}</p>
                    <p><span className="font-semibold text-gray-800">Time:</span> {[n.data.date, n.data.time].filter(Boolean).join(' • ') || 'Unknown'}</p>
                  </div>
                  {n.data.actionTaken === 'trusted' ? (
                    <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                      ✓ Approved as Trusted Device
                    </span>
                  ) : n.data.actionTaken === 'logged_out' ? (
                    <span className="inline-block px-2.5 py-1 rounded-full bg-red-50 text-red-600 border border-red-200 text-[11px] font-bold">
                      Device Logged Out
                    </span>
                  ) : n.data.deviceId ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionLoadingId === n._id}
                        onClick={() => handleSecurityDeviceAction(n._id, n.data!.deviceId, 'trusted')}
                        className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                      >
                        {actionLoadingId === n._id ? 'Processing...' : 'This is my device'}
                      </button>
                      <button
                        type="button"
                        disabled={actionLoadingId === n._id}
                        onClick={() => handleSecurityDeviceAction(n._id, n.data!.deviceId, 'logged_out')}
                        className="py-2 px-3 rounded-lg bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-600 border border-red-200 text-xs font-bold transition-colors"
                      >
                        Logout
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="font-bold text-sm text-[#111827]">{n.title}</p>
                    {!n.read && !n.seen && (
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" aria-label="Unread" />
                    )}
                  </div>
                  <p className="text-[13px] text-gray-600 leading-relaxed whitespace-pre-line">
                    {n.message}
                  </p>
                </div>
              )}
            </div>
          ))
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 pt-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-2 rounded-lg bg-white shadow-xs disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs text-gray-500">Page {page} / {totalPages}</span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-2 rounded-lg bg-white shadow-xs disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
