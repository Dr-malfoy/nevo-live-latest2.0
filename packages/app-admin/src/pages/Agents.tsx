import { useEffect, useState } from 'react';
import { UserPlus, Users, Copy, Check, Trash2 } from 'lucide-react';
import { adminApi } from '../api';
import { CustomSelect } from '../components/CustomSelect';

const TIER_OPTIONS = [
  { tier: 'starter', label: 'Starter (4%)', agencyPercent: 4, adminPercent: 26, color: 'bg-slate-700 text-slate-200' },
  { tier: 'bronze', label: 'Bronze (8%)', agencyPercent: 8, adminPercent: 22, color: 'bg-amber-800/80 text-amber-200' },
  { tier: 'silver', label: 'Silver (12%)', agencyPercent: 12, adminPercent: 18, color: 'bg-slate-500/80 text-white' },
  { tier: 'gold', label: 'Gold (16%)', agencyPercent: 16, adminPercent: 14, color: 'bg-yellow-600/80 text-yellow-100' },
  { tier: 'platinum', label: 'Platinum (18%)', agencyPercent: 18, adminPercent: 12, color: 'bg-cyan-700/80 text-cyan-100' },
  { tier: 'diamond', label: 'Diamond (20%)', agencyPercent: 20, adminPercent: 10, color: 'bg-blue-600/80 text-blue-100' },
];

export const Agents = () => {
  const [agents, setAgents] = useState<any[]>([]);
  const [agencies, setAgencies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ phone: '', password: '', nickname: '', name: '', tier: 'starter' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.getAgents();
      if (data.success) {
        setAgents(data.data?.agents || []);
        setAgencies(data.data?.agencies || []);
      }
    } catch {} finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!form.phone || !form.password || !form.nickname) {
      setError('Phone, password, and nickname are required');
      return;
    }
    setSaving(true); setError('');
    try {
      await adminApi.createAgent(form);
      setShowForm(false);
      setForm({ phone: '', password: '', nickname: '', name: '', tier: 'starter' });
      load();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create agent');
    } finally { setSaving(false); }
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(''), 1500);
  };

  const handleTierChange = async (agencyId: string, newTier: string) => {
    try {
      await adminApi.updateAgency(agencyId, { tier: newTier });
      load();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update agency tier');
    }
  };

  const handleDeleteAgency = async (agency: any) => {
    if (!window.confirm(`Are you sure you want to delete agency "${agency.name}"? All linked hosts and agent references will be unlinked. This cannot be undone.`)) {
      return;
    }
    setDeletingId(agency._id);
    try {
      const { data } = await adminApi.deleteAgency(agency._id);
      if (data.success) {
        load();
      } else {
        alert(data.error || 'Failed to delete agency');
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete agency');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteAgent = async (agent: any) => {
    if (!window.confirm(`Are you sure you want to delete agent "${agent.nickname}" (${agent.phone})? Any associated agencies will also be removed.`)) {
      return;
    }
    setDeletingId(agent._id);
    try {
      const { data } = await adminApi.deleteAgent(agent._id);
      if (data.success) {
        load();
      } else {
        alert(data.error || 'Failed to delete agent');
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete agent');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Agents &amp; Agencies</h2>
          <p className="text-xs text-dark-400 mt-1">Tier-based coin sharing: Host gets 70% in coins, Agency gets 4% - 20%, Admin gets remainder</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 app-gradient-btn rounded-xl text-sm font-semibold self-start sm:self-auto">
          <UserPlus className="w-4 h-4" /> Create Agent
        </button>
      </div>

      {showForm && (
        <div className="bg-dark-800 rounded-xl p-6 space-y-4">
          <h3 className="font-bold flex items-center gap-2"><UserPlus className="w-4 h-4" /> New Agent & Agency</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-dark-400 mb-1 block">Phone *</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Agent phone number" className="w-full bg-dark-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs text-dark-400 mb-1 block">Password *</label>
              <input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} type="password" placeholder="Login password" className="w-full bg-dark-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs text-dark-400 mb-1 block">Nickname *</label>
              <input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} placeholder="Display name" className="w-full bg-dark-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs text-dark-400 mb-1 block">Agency Name</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Alpha Agency (auto-generates join code)" className="w-full bg-dark-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500" />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-dark-400 mb-1 block">Agency Tier & Commission Split</label>
              <CustomSelect
                value={form.tier}
                onChange={(v) => setForm({ ...form, tier: v })}
                options={TIER_OPTIONS.map((t) => ({
                  value: t.tier,
                  label: t.label,
                  sublabel: `Host: 70% | Agency: ${t.agencyPercent}% | Admin: ${t.adminPercent}%`,
                }))}
              />
            </div>
          </div>
          {error && <div className="bg-red-600/20 border border-red-600/50 text-red-400 text-sm p-3 rounded-lg">{error}</div>}
          <div className="flex gap-2">
            <button onClick={handleCreate} disabled={saving} className="px-4 py-2 bg-primary-600 rounded-lg text-sm disabled:opacity-50">{saving ? 'Creating...' : 'Create Agent'}</button>
            <button onClick={() => { setShowForm(false); setError(''); }} className="px-4 py-2 bg-dark-700 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      {loading ? <p className="text-dark-400">Loading...</p> : (
        <div className="glass-table-wrap">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="glass-table-head">
                <tr className="border-b border-dark-700/60">
                  <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">UID</th>
                  <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Nickname</th>
                  <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Phone</th>
                  <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Level</th>
                  <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Created</th>
                  <th className="text-right px-4 py-3 text-xs text-dark-400 uppercase font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-700/40">
                {agents.map((a: any) => (
                  <tr key={a._id} className="glass-table-row">
                    <td className="px-4 py-3 text-sm font-mono">{a.uid}</td>
                    <td className="px-4 py-3 text-sm font-semibold">{a.nickname}</td>
                    <td className="px-4 py-3 text-sm text-dark-400">{a.phone}</td>
                    <td className="px-4 py-3 text-sm">{a.level}</td>
                    <td className="px-4 py-3 text-sm text-dark-400 whitespace-nowrap">{new Date(a.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-sm text-right">
                      <button
                        onClick={() => handleDeleteAgent(a)}
                        disabled={deletingId === a._id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white transition-colors disabled:opacity-50"
                        title="Delete Agent"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingId === a._id ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Agencies with join codes & tier management */}
      <div>
        <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Users className="w-5 h-5 text-primary-500" /> Agencies &amp; Tiers
        </h3>
        {loading ? null : agencies.length === 0 ? (
          <p className="text-dark-400 text-sm">No agencies yet</p>
        ) : (
          <div className="glass-table-wrap">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="glass-table-head">
                  <tr className="border-b border-dark-700/60">
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Name</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Agent</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Join Code</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Members</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Tier</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Agency Cut</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Admin Cut</th>
                    <th className="text-left px-4 py-3 text-xs text-dark-400 uppercase font-bold">Status</th>
                    <th className="text-right px-4 py-3 text-xs text-dark-400 uppercase font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-700/40">
                {agencies.map((a: any) => {
                  const currentTier = a.tier || 'starter';
                  const tierOption = TIER_OPTIONS.find((t) => t.tier === currentTier) || TIER_OPTIONS[0];
                  const agencyCut = a.commission ?? tierOption.agencyPercent;
                  const adminCut = Math.max(0, 30 - agencyCut);

                  return (
                    <tr key={a._id} className="border-b border-dark-700/50">
                      <td className="px-4 py-3 text-sm font-semibold">{a.name}</td>
                      <td className="px-4 py-3 text-sm">{a.agentId?.nickname || '—'}</td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold tracking-widest text-primary-400">{a.code}</span>
                          <button onClick={() => copyCode(a.code)} className="text-dark-400 hover:text-white transition-colors" title="Copy code">
                            {copied === a.code ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">{a.hosts?.length || 0}</td>
                      <td className="px-4 py-3 text-sm">
                        <div className="min-w-[125px]">
                          <CustomSelect
                            size="sm"
                            value={currentTier}
                            onChange={(v) => handleTierChange(a._id, v)}
                            options={TIER_OPTIONS.map((opt) => ({
                              value: opt.tier,
                              label: opt.label,
                            }))}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm font-bold text-emerald-400">{agencyCut}%</td>
                      <td className="px-4 py-3 text-sm font-bold text-amber-400">{adminCut}%</td>
                      <td className="px-4 py-3 text-sm">
                        {a.isBanned ? <span className="text-xs px-2 py-0.5 rounded bg-red-600 text-white">Banned</span> : <span className="text-xs px-2 py-0.5 rounded bg-green-600 text-white">Active</span>}
                      </td>
                      <td className="px-4 py-3 text-sm text-right">
                        <button
                          onClick={() => handleDeleteAgency(a)}
                          disabled={deletingId === a._id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white transition-colors disabled:opacity-50"
                          title="Delete Agency"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{deletingId === a._id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

