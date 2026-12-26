import { useCallback, useEffect, useState } from 'react';
import { Check, Laptop, LogOut, ShieldCheck } from 'lucide-react';
import { securityApi, type TrustedDeviceItem } from '../../api/economy.api';
import { useSocketStore } from '../../stores/socketStore';
import { useUIStore } from '../../stores';

export function TrustedDevicesCard() {
  const socket = useSocketStore((s) => s.socket);
  const showToast = useUIStore((s) => s.showToast);
  const [devices, setDevices] = useState<TrustedDeviceItem[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>('');
  const [isCurrentDeviceTrusted, setIsCurrentDeviceTrusted] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    try {
      const { data } = await securityApi.getDevices();
      if (data?.success && data?.data) {
        setDevices(Array.isArray(data.data.devices) ? data.data.devices : []);
        setCurrentDeviceId(data.data.currentDeviceId || '');
        setIsCurrentDeviceTrusted(Boolean(data.data.isCurrentDeviceTrusted));
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      loadDevices();
    };
    socket.on('security:new_device_login', refresh);
    socket.on('security:device_trusted', refresh);
    socket.on('security:device_revoked', refresh);
    return () => {
      socket.off('security:new_device_login', refresh);
      socket.off('security:device_trusted', refresh);
      socket.off('security:device_revoked', refresh);
    };
  }, [socket, loadDevices]);

  const handleTrust = async (deviceId: string) => {
    setActionLoadingId(deviceId);
    try {
      const { data } = await securityApi.trustDevice(deviceId);
      if (data?.success && data?.data) {
        setDevices(data.data.devices || []);
        setIsCurrentDeviceTrusted(Boolean(data.data.isCurrentDeviceTrusted));
      }
      showToast('Device marked as trusted. Withdrawals unlocked.', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to trust device', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleLogoutDevice = async (deviceId: string) => {
    setActionLoadingId(deviceId);
    try {
      const { data } = await securityApi.removeDevice(deviceId);
      if (data?.success && data?.data) {
        setDevices(data.data.devices || []);
      }
      showToast('Device logged out and session revoked.', 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.error || 'Failed to log out device', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return 'Unknown';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return 'Unknown';
    }
  };

  return (
    <div className="bg-white rounded-card p-4 shadow-2xs border border-line">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-black text-ink truncate">Trusted Devices</h3>
        </div>
        <span className="text-[11px] font-semibold text-ink-3 shrink-0">
          {devices.length} {devices.length === 1 ? 'device' : 'device(s)'}
        </span>
      </div>

      {!loading && !isCurrentDeviceTrusted && (
        <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-[11px] font-medium text-amber-800">
          Log in from your original trusted device to approve this device and unlock withdrawals.
        </div>
      )}

      {loading ? (
        <div className="bg-gray-50 rounded-xl p-3.5 text-xs text-ink-3">Loading devices...</div>
      ) : devices.length === 0 ? (
        <div className="bg-gray-50 rounded-xl p-3.5 text-xs text-ink-3 flex items-center gap-2">
          <Laptop className="w-4 h-4 shrink-0 text-gray-400" />
          <span>No registered devices found yet.</span>
        </div>
      ) : (
        <div>
          {devices.map((dev) => {
            const isCurrent = dev.deviceId === currentDeviceId;
            const busy = actionLoadingId === dev.deviceId;
            return (
              <div
                key={dev.deviceId}
                className="bg-gray-50 rounded-xl p-3.5 mb-2 last:mb-0 border border-gray-100"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-ink break-words">
                        {dev.deviceName || 'Unknown Device'}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-200/70">
                          Current Device
                        </span>
                      )}
                      {dev.isPrimary && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200/70">
                          Primary
                        </span>
                      )}
                      {dev.isTrusted ? (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                          <Check className="w-3 h-3" />
                          Trusted
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80">
                          Untrusted
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-ink-3 mt-1.5">
                      Last login: <span className="text-ink-2 font-medium">{formatDateTime(dev.lastLoginAt)}</span>
                    </p>
                    <p className="text-[11px] text-ink-3 mt-0.5">
                      IP / Location:{' '}
                      <span className="text-ink-2 font-medium">
                        {dev.ip || 'Unknown'} / {dev.location || 'Unknown'}
                      </span>
                    </p>
                  </div>
                </div>

                {isCurrentDeviceTrusted && !dev.isTrusted && (
                  <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-gray-200/70">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleTrust(dev.deviceId)}
                      className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {busy ? 'Processing...' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLogoutDevice(dev.deviceId)}
                      className="py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
