import { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../api/admin.api';
import { AlertTriangle, BarChart3, Play, Plus, Save, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';

interface PrizeTier {
  multiplier: number;
  weight: number;
}

export const LuckyConfig = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Global Lucky Config
  const [killSwitch, setKillSwitch] = useState(false);
  const [rtpPercent, setRtpPercent] = useState(96);
  const [minMultiplier, setMinMultiplier] = useState(0.05);
  const [maxMultiplier, setMaxMultiplier] = useState(1.0);
  const [dropCountMin, setDropCountMin] = useState(1);
  const [dropCountMax, setDropCountMax] = useState(1);
  const [bigWinThreshold, setBigWinThreshold] = useState(1);
  const [streakBoostEnabled, setStreakBoostEnabled] = useState(true);
  const [prizeTiers, setPrizeTiers] = useState<PrizeTier[]>([]);
  const [simResult, setSimResult] = useState<{ effectiveRtp: number; totalWagered: number; totalPaidOut: number } | null>(null);

  // Per-Gift Override
  const [luckyGifts, setLuckyGifts] = useState<any[]>([]);
  const [giftConfigs, setGiftConfigs] = useState<any[]>([]);
  const [selectedGiftId, setSelectedGiftId] = useState('');
  const [giftOverride, setGiftOverride] = useState({
    enabled: true,
    rtpPercent: 96,
    minMultiplier: 0.05,
    maxMultiplier: 1.0,
    dropCountMin: 1,
    dropCountMax: 2,
    bigWinThreshold: 1,
  });

  // Economy Split & Global Feed
  const [split, setSplit] = useState({
    hostPercent: 70,
    agencyPercent: 20,
    platformPercent: 10,
    noAgencyFallback: 'platform' as 'platform' | 'host',
  });
  const [globalFeed, setGlobalFeed] = useState({
    enabled: true,
    luckyGiftWinThreshold: 1,
    luckySpinWinThreshold: 500,
    gameWinThreshold: 1000,
    hostOnFireEnabled: true,
    throttleMs: 1200,
  });
  const [resetMode, setResetMode] = useState<'never' | 'daily' | 'per_session'>('never');

  // RTP Report
  const [report, setReport] = useState<any>(null);
  const [reportFilter, setReportFilter] = useState({ from: '', to: '', giftId: '' });

  const loadAll = async () => {
    setLoading(true);
    setErr('');
    try {
      const [luckyRes, econRes, giftsRes, reportRes] = await Promise.all([
        adminApi.getLuckyConfig(),
        adminApi.getEconomyConfig(),
        adminApi.getGifts(),
        adminApi.getLuckyReport(),
      ]);

      const g = luckyRes.data?.data?.global;
      if (g) {
        setKillSwitch(Boolean(g.killSwitch));
        setRtpPercent(g.rtpPercent ?? 96);
        setMinMultiplier(g.minMultiplier ?? 0.05);
        setMaxMultiplier(g.maxMultiplier ?? 1.0);
        setDropCountMin(g.dropCountMin ?? 1);
        setDropCountMax(g.dropCountMax ?? 1);
        setBigWinThreshold(g.bigWinThreshold ?? 1);
        setStreakBoostEnabled(g.streakBoostEnabled !== false);
        setPrizeTiers(g.prizeTiers || []);
      }
      setGiftConfigs(luckyRes.data?.data?.giftConfigs || []);

      const ec = econRes.data?.data;
      if (ec) {
        if (ec.revenueSplit) setSplit(ec.revenueSplit);
        if (ec.globalFeed) setGlobalFeed(ec.globalFeed);
        if (ec.roomLevel?.resetMode) setResetMode(ec.roomLevel.resetMode);
      }

      const allGifts = giftsRes.data?.data || [];
      setLuckyGifts(allGifts.filter((x: any) => x.isLucky));
      setReport(reportRes.data?.data || null);
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to load Lucky & Economy configuration');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const splitSum = useMemo(
    () => Number(split.hostPercent) + Number(split.agencyPercent) + Number(split.platformPercent),
    [split]
  );

  const handleToggleKillSwitch = async () => {
    setErr('');
    setMsg('');
    try {
      const next = !killSwitch;
      await adminApi.toggleLuckyKillSwitch(next);
      setKillSwitch(next);
      setMsg(next ? 'Emergency Kill Switch ACTIVATED — all Lucky gifts are blocked.' : 'Lucky gifts re-enabled.');
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to toggle kill switch');
    }
  };

  const handleSaveLucky = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await adminApi.updateLuckyConfig({
        rtpPercent: Number(rtpPercent),
        minMultiplier: Number(minMultiplier),
        maxMultiplier: Number(maxMultiplier),
        dropCountMin: Number(dropCountMin),
        dropCountMax: Number(dropCountMax),
        bigWinThreshold: Number(bigWinThreshold),
        streakBoostEnabled,
        prizeTiers,
      });
      setMsg('Global Lucky configuration saved.');
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to save Lucky config');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEconomy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (splitSum !== 100) {
      setErr('Revenue split must sum to exactly 100%');
      return;
    }
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await adminApi.updateEconomyConfig({
        revenueSplit: split,
        globalFeed,
        roomLevel: { resetMode },
      });
      setMsg('Revenue split, Global Feed & Room Level settings saved.');
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to save economy config');
    } finally {
      setSaving(false);
    }
  };

  const handleSimulate = async () => {
    setErr('');
    try {
      const { data } = await adminApi.simulateLuckyRtp({
        totalCost: 1000,
        rtpPercent,
        minMultiplier,
        maxMultiplier,
        dropCountMin,
        dropCountMax,
        prizeTiers,
        iterations: 5000,
      });
      setSimResult(data.data);
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Simulation failed');
    }
  };

  const handleSelectGift = (giftId: string) => {
    setSelectedGiftId(giftId);
    const existing = giftConfigs.find((c) => String(c.giftId?._id || c.giftId) === giftId);
    if (existing) {
      setGiftOverride({
        enabled: existing.enabled !== false,
        rtpPercent: existing.rtpPercent ?? rtpPercent,
        minMultiplier: existing.minMultiplier ?? minMultiplier,
        maxMultiplier: existing.maxMultiplier ?? maxMultiplier,
        dropCountMin: existing.dropCountMin ?? dropCountMin,
        dropCountMax: existing.dropCountMax ?? dropCountMax,
        bigWinThreshold: existing.bigWinThreshold ?? bigWinThreshold,
      });
    } else {
      setGiftOverride({
        enabled: true,
        rtpPercent,
        minMultiplier,
        maxMultiplier,
        dropCountMin,
        dropCountMax,
        bigWinThreshold,
      });
    }
  };

  const handleSaveGiftOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGiftId) return;
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await adminApi.upsertGiftLuckyConfig(selectedGiftId, giftOverride);
      setMsg('Per-gift Lucky override saved.');
      await loadAll();
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to save per-gift override');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshReport = async () => {
    try {
      const { data } = await adminApi.getLuckyReport({
        from: reportFilter.from || undefined,
        to: reportFilter.to || undefined,
        giftId: reportFilter.giftId || undefined,
      });
      setReport(data.data);
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to load report');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-400">Loading Lucky & Economy settings...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" /> Lucky Gifts, Revenue Split & RTP Report
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Server-authoritative Lucky RNG settings, 70/20/10 split, global feed thresholds, and payout analytics.
          </p>
        </div>

        <button
          onClick={handleToggleKillSwitch}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${
            killSwitch
              ? 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
              : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          {killSwitch ? 'Kill Switch ACTIVE (Click to Re-enable)' : 'Emergency Lucky Kill Switch'}
        </button>
      </div>

      {killSwitch && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Emergency Kill Switch is currently ON. All Lucky gift sends are blocked across the app.
        </div>
      )}

      {msg && <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Global Lucky Config */}
        <form onSubmit={handleSaveLucky} className="bg-dark-800/70 border border-dark-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Global Lucky Payback Rules</h2>
            <button
              type="button"
              onClick={handleSimulate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-700 hover:bg-dark-600 text-xs text-amber-300 font-semibold"
            >
              <Play className="w-3.5 h-3.5" /> Simulate 5,000 Spins
            </button>
          </div>

          {simResult && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
              Simulation (5,000 × 1,000): Effective RTP <strong>{simResult.effectiveRtp}%</strong> (In:{' '}
              {simResult.totalWagered.toLocaleString()}, Out: {simResult.totalPaidOut.toLocaleString()})
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Target RTP (%)</label>
              <input
                type="number"
                min={1}
                max={99}
                value={rtpPercent}
                onChange={(e) => setRtpPercent(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Min Multiplier (0..1)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={1}
                value={minMultiplier}
                onChange={(e) => setMinMultiplier(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max Multiplier (≤1.0)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={1}
                value={maxMultiplier}
                onChange={(e) => setMaxMultiplier(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Drops Min (1..5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={dropCountMin}
                onChange={(e) => setDropCountMin(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Drops Max (1..5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={dropCountMax}
                onChange={(e) => setDropCountMax(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Big Win Threshold</label>
              <input
                type="number"
                min={0}
                value={bigWinThreshold}
                onChange={(e) => setBigWinThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={streakBoostEnabled}
              onChange={(e) => setStreakBoostEnabled(e.target.checked)}
            />
            <span>Higher cumulative gifting improves random hit tier odds (strictly ≤ gift price)</span>
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Weighted Prize Tiers</span>
              <button
                type="button"
                onClick={() => setPrizeTiers([...prizeTiers, { multiplier: 0.2, weight: 10 }])}
                className="text-xs text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Tier
              </button>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {prizeTiers.map((tier, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={1}
                    value={tier.multiplier}
                    onChange={(e) => {
                      const next = [...prizeTiers];
                      next[idx] = { ...tier, multiplier: Number(e.target.value) };
                      setPrizeTiers(next);
                    }}
                    className="w-28 px-2.5 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-white text-xs"
                    placeholder="Mult (0..1)"
                  />
                  <input
                    type="number"
                    min={0}
                    value={tier.weight}
                    onChange={(e) => {
                      const next = [...prizeTiers];
                      next[idx] = { ...tier, weight: Number(e.target.value) };
                      setPrizeTiers(next);
                    }}
                    className="w-28 px-2.5 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-white text-xs"
                    placeholder="Weight"
                  />
                  <button
                    type="button"
                    onClick={() => setPrizeTiers(prizeTiers.filter((_, i) => i !== idx))}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> Save Lucky Rules
          </button>
        </form>

        {/* Revenue Split & Global Feed */}
        <form onSubmit={handleSaveEconomy} className="bg-dark-800/70 border border-dark-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Gift Revenue Split & Global Feed</h2>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                splitSum === 100 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/20 text-red-300'
              }`}
            >
              Total: {splitSum}%
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Host %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={split.hostPercent}
                onChange={(e) => setSplit({ ...split, hostPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Agency %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={split.agencyPercent}
                onChange={(e) => setSplit({ ...split, agencyPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Platform %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={split.platformPercent}
                onChange={(e) => setSplit({ ...split, platformPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">No-Agency Fallback</label>
              <select
                value={split.noAgencyFallback}
                onChange={(e) => setSplit({ ...split, noAgencyFallback: e.target.value as 'platform' | 'host' })}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              >
                <option value="platform">Agency share → Platform (70/30)</option>
                <option value="host">Agency share → Host (90/10)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Live Level Reset Mode</label>
              <select
                value={resetMode}
                onChange={(e) => setResetMode(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
              >
                <option value="never">Persistent (Never Reset)</option>
                <option value="daily">Daily Reset</option>
                <option value="per_session">Per Session Reset</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-dark-700 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Global &quot;All&quot; Chat Feed Thresholds
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Lucky Gift Win ≥</label>
                <input
                  type="number"
                  min={0}
                  value={globalFeed.luckyGiftWinThreshold}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, luckyGiftWinThreshold: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-dark-900 border border-dark-700 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Lucky Spin Win ≥</label>
                <input
                  type="number"
                  min={0}
                  value={globalFeed.luckySpinWinThreshold}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, luckySpinWinThreshold: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-dark-900 border border-dark-700 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Game Win ≥</label>
                <input
                  type="number"
                  min={0}
                  value={globalFeed.gameWinThreshold}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, gameWinThreshold: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-dark-900 border border-dark-700 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Throttle (ms)</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={globalFeed.throttleMs}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, throttleMs: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-dark-900 border border-dark-700 text-white text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={globalFeed.enabled}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, enabled: e.target.checked })}
                />
                <span>Global &quot;All&quot; Feed Enabled</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={globalFeed.hostOnFireEnabled}
                  onChange={(e) => setGlobalFeed({ ...globalFeed, hostOnFireEnabled: e.target.checked })}
                />
                <span>Host 1H+ &quot;On Fire&quot; Milestones Enabled</span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || splitSum !== 100}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> Save Economy & Feed
          </button>
        </form>
      </div>

      {/* Per-Gift Lucky Override */}
      <form onSubmit={handleSaveGiftOverride} className="bg-dark-800/70 border border-dark-700 rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-bold text-white">Per-Gift Lucky Override</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Select Lucky Gift</label>
            <select
              value={selectedGiftId}
              onChange={(e) => handleSelectGift(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
            >
              <option value="">-- Choose Lucky Gift --</option>
              {luckyGifts.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.name} ({g.priceDiamonds} 💎)
                </option>
              ))}
            </select>
          </div>
          {selectedGiftId && (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Gift RTP (%)</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={giftOverride.rtpPercent}
                  onChange={(e) => setGiftOverride({ ...giftOverride, rtpPercent: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Drops Min / Max</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={giftOverride.dropCountMin}
                    onChange={(e) => setGiftOverride({ ...giftOverride, dropCountMin: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                  />
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={giftOverride.dropCountMax}
                    onChange={(e) => setGiftOverride({ ...giftOverride, dropCountMax: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-dark-900 border border-dark-700 text-white text-sm"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={giftOverride.enabled}
                    onChange={(e) => setGiftOverride({ ...giftOverride, enabled: e.target.checked })}
                  />
                  Enabled
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  Save Override
                </button>
              </div>
            </>
          )}
        </div>
      </form>

      {/* RTP Report */}
      <div className="bg-dark-800/70 border border-dark-700 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-400" /> Lucky Gift RTP Report
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={reportFilter.from}
              onChange={(e) => setReportFilter({ ...reportFilter, from: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-white text-xs"
            />
            <input
              type="date"
              value={reportFilter.to}
              onChange={(e) => setReportFilter({ ...reportFilter, to: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-white text-xs"
            />
            <button
              onClick={handleRefreshReport}
              className="px-3 py-1.5 rounded-lg bg-dark-700 hover:bg-dark-600 text-xs text-white font-semibold"
            >
              Filter
            </button>
          </div>
        </div>

        {report && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-dark-900/70 border border-dark-700">
                <div className="text-xs text-slate-400">Total Lucky In</div>
                <div className="text-lg font-bold text-white tabular-nums">
                  {(report.summary?.totalWagered || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-dark-900/70 border border-dark-700">
                <div className="text-xs text-slate-400">Total Paid Out</div>
                <div className="text-lg font-bold text-amber-300 tabular-nums">
                  {(report.summary?.totalPaidOut || 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-dark-900/70 border border-dark-700">
                <div className="text-xs text-slate-400">Effective RTP</div>
                <div className="text-lg font-bold text-emerald-400 tabular-nums">
                  {report.summary?.effectiveRtp || 0}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-dark-900/70 border border-dark-700">
                <div className="text-xs text-slate-400">Sends / Wins</div>
                <div className="text-lg font-bold text-white tabular-nums">
                  {report.summary?.totalSpins || 0} / {report.summary?.winCount || 0}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="overflow-x-auto">
                <h3 className="text-xs font-semibold text-slate-400 mb-2">Per Gift</h3>
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-dark-700">
                    <tr>
                      <th className="py-2">Gift</th>
                      <th className="py-2">In</th>
                      <th className="py-2">Out</th>
                      <th className="py-2">RTP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-700/50 text-slate-200">
                    {(report.byGift || []).map((row: any) => (
                      <tr key={row.giftId}>
                        <td className="py-2">{row.giftName}</td>
                        <td className="py-2 tabular-nums">{row.totalWagered.toLocaleString()}</td>
                        <td className="py-2 tabular-nums">{row.totalPaidOut.toLocaleString()}</td>
                        <td className="py-2 font-semibold text-emerald-400">{row.effectiveRtp}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto">
                <h3 className="text-xs font-semibold text-slate-400 mb-2">Per Day</h3>
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-dark-700">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">In</th>
                      <th className="py-2">Out</th>
                      <th className="py-2">RTP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-700/50 text-slate-200">
                    {(report.byDay || []).map((row: any) => (
                      <tr key={row.dateKey}>
                        <td className="py-2 font-mono">{row.dateKey}</td>
                        <td className="py-2 tabular-nums">{row.totalWagered.toLocaleString()}</td>
                        <td className="py-2 tabular-nums">{row.totalPaidOut.toLocaleString()}</td>
                        <td className="py-2 font-semibold text-emerald-400">{row.effectiveRtp}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
