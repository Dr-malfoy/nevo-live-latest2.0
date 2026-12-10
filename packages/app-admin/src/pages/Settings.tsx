import { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Users,
  Layers,
  Search,
  Edit2,
  KeyRound,
  Ban,
  CheckCircle2,
  Trash2,
  Lock,
  Plus,
  X,
  AlertCircle,
  CheckCircle,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../api';
import { CustomSelect } from '../components/CustomSelect';

interface PermissionDef {
  key: string;
  label: string;
  section: string;
  description: string;
}

interface RoleItem {
  _id: string;
  name: string;
  description: string;
  permissions: string[];
  createdAt?: string;
}

interface EmployeeItem {
  _id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  adminLevel: 'super_admin' | 'employee';
  isSuperAdmin: boolean;
  roleId: string | null;
  roleName: string | null;
  rolePermissions: string[];
  permissions: string[];
  effectivePermissions: string[];
  isDisabled: boolean;
  createdAt?: string;
  lastActiveAt?: string;
}

export const Settings = () => {
  const [activeTab, setActiveTab] = useState<'employees' | 'roles'>('employees');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [catalog, setCatalog] = useState<PermissionDef[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [search, setSearch] = useState('');

  // Employee Create/Edit Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeItem | null>(null);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empRoleId, setEmpRoleId] = useState<string>('');
  const [empPermissions, setEmpPermissions] = useState<string[]>([]);
  const [empSaving, setEmpSaving] = useState(false);
  const [empErr, setEmpErr] = useState('');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<EmployeeItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  const [resetErr, setResetErr] = useState('');

  // Delete Employee Modal
  const [deleteEmpTarget, setDeleteEmpTarget] = useState<EmployeeItem | null>(null);
  const [deletingEmp, setDeletingEmp] = useState(false);

  // Role Create/Edit Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePermissions, setRolePermissions] = useState<string[]>([]);
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleErr, setRoleErr] = useState('');

  // Delete Role Modal
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<RoleItem | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);

  // Status toggle busy map
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [permRes, empRes, roleRes] = await Promise.all([
        adminApi.getSettingsPermissions(),
        adminApi.getEmployees(),
        adminApi.getRoles(),
      ]);
      if (permRes.data?.success) setCatalog(permRes.data.data || []);
      if (empRes.data?.success) setEmployees(empRes.data.data || []);
      if (roleRes.data?.success) setRoles(roleRes.data.data || []);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load Settings data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const groupedCatalog = useMemo(() => {
    const groups: { section: string; items: PermissionDef[] }[] = [];
    const map = new Map<string, PermissionDef[]>();
    for (const p of catalog) {
      if (!map.has(p.section)) {
        const list: PermissionDef[] = [];
        map.set(p.section, list);
        groups.push({ section: p.section, items: list });
      }
      map.get(p.section)!.push(p);
    }
    return groups;
  }, [catalog]);

  const permissionLabelMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of catalog) m.set(p.key, p.label);
    return m;
  }, [catalog]);

  const selectedRoleTemplate = useMemo(
    () => roles.find((r) => r._id === empRoleId) || null,
    [roles, empRoleId]
  );

  const inheritedRolePerms = useMemo(
    () => new Set<string>(selectedRoleTemplate?.permissions || []),
    [selectedRoleTemplate]
  );

  const effectivePreviewCount = useMemo(() => {
    const s = new Set<string>([...(selectedRoleTemplate?.permissions || []), ...empPermissions]);
    return s.size;
  }, [selectedRoleTemplate, empPermissions]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.uid.toLowerCase().includes(q) ||
        (e.roleName || '').toLowerCase().includes(q)
    );
  }, [employees, search]);

  // ── Employee Modal Handlers ──
  const openCreateEmployee = () => {
    setEditingEmp(null);
    setEmpName('');
    setEmpEmail('');
    setEmpPassword('');
    setEmpRoleId('');
    setEmpPermissions([]);
    setEmpErr('');
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: EmployeeItem) => {
    setEditingEmp(emp);
    setEmpName(emp.name);
    setEmpEmail(emp.email);
    setEmpPassword('');
    setEmpRoleId(emp.roleId || '');
    setEmpPermissions([...emp.permissions]);
    setEmpErr('');
    setEmpModalOpen(true);
  };

  const toggleEmpPermission = (key: string) => {
    setEmpPermissions((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const setEmpSectionPermissions = (keys: string[], checked: boolean) => {
    setEmpPermissions((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (checked) next.add(k);
        else next.delete(k);
      }
      return Array.from(next);
    });
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpErr('');
    if (empName.trim().length < 2) {
      setEmpErr('Name must be at least 2 characters');
      return;
    }
    if (!empEmail.trim() || !empEmail.includes('@')) {
      setEmpErr('Please enter a valid email address');
      return;
    }
    if (!editingEmp && empPassword.length < 6) {
      setEmpErr('Password must be at least 6 characters');
      return;
    }

    setEmpSaving(true);
    try {
      if (editingEmp) {
        const { data } = await adminApi.updateEmployee(editingEmp._id, {
          name: empName.trim(),
          email: empEmail.trim().toLowerCase(),
          roleId: empRoleId || null,
          permissions: empPermissions,
        });
        if (data?.success) {
          setEmpModalOpen(false);
          showBanner('success', `Updated access for ${empName.trim()}. Changes apply immediately.`);
          await loadAll();
        }
      } else {
        const { data } = await adminApi.createEmployee({
          name: empName.trim(),
          email: empEmail.trim().toLowerCase(),
          password: empPassword,
          roleId: empRoleId || null,
          permissions: empPermissions,
        });
        if (data?.success) {
          setEmpModalOpen(false);
          showBanner('success', `Employee "${empName.trim()}" created successfully.`);
          await loadAll();
        }
      }
    } catch (err: any) {
      setEmpErr(err.response?.data?.error || 'Failed to save employee');
    } finally {
      setEmpSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetErr('');
    if (newPassword.length < 6) {
      setResetErr('New password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetErr('Passwords do not match');
      return;
    }
    setResetSaving(true);
    try {
      const { data } = await adminApi.resetEmployeePassword(resetTarget._id, newPassword);
      if (data?.success) {
        setResetTarget(null);
        setNewPassword('');
        setConfirmPassword('');
        showBanner('success', `Password reset for ${resetTarget.name}.`);
      }
    } catch (err: any) {
      setResetErr(err.response?.data?.error || 'Failed to reset password');
    } finally {
      setResetSaving(false);
    }
  };

  const handleToggleStatus = async (emp: EmployeeItem) => {
    setTogglingId(emp._id);
    try {
      const nextDisabled = !emp.isDisabled;
      const { data } = await adminApi.setEmployeeStatus(emp._id, nextDisabled);
      if (data?.success) {
        showBanner(
          'success',
          `${emp.name} has been ${nextDisabled ? 'disabled (active sessions revoked)' : 're-enabled'}.`
        );
        await loadAll();
      }
    } catch (err: any) {
      showBanner('error', err.response?.data?.error || 'Failed to update employee status');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteEmployee = async () => {
    if (!deleteEmpTarget) return;
    setDeletingEmp(true);
    try {
      const { data } = await adminApi.deleteEmployee(deleteEmpTarget._id);
      if (data?.success) {
        showBanner('success', `Employee "${deleteEmpTarget.name}" deleted.`);
        setDeleteEmpTarget(null);
        await loadAll();
      }
    } catch (err: any) {
      showBanner('error', err.response?.data?.error || 'Failed to delete employee');
    } finally {
      setDeletingEmp(false);
    }
  };

  // ── Role Modal Handlers ──
  const openCreateRole = () => {
    setEditingRole(null);
    setRoleName('');
    setRoleDesc('');
    setRolePermissions([]);
    setRoleErr('');
    setRoleModalOpen(true);
  };

  const openEditRole = (role: RoleItem) => {
    setEditingRole(role);
    setRoleName(role.name);
    setRoleDesc(role.description || '');
    setRolePermissions([...role.permissions]);
    setRoleErr('');
    setRoleModalOpen(true);
  };

  const toggleRolePermission = (key: string) => {
    setRolePermissions((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const setRoleSectionPermissions = (keys: string[], checked: boolean) => {
    setRolePermissions((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (checked) next.add(k);
        else next.delete(k);
      }
      return Array.from(next);
    });
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleErr('');
    if (roleName.trim().length < 2) {
      setRoleErr('Role name must be at least 2 characters');
      return;
    }
    setRoleSaving(true);
    try {
      if (editingRole) {
        const { data } = await adminApi.updateRole(editingRole._id, {
          name: roleName.trim(),
          description: roleDesc.trim(),
          permissions: rolePermissions,
        });
        if (data?.success) {
          setRoleModalOpen(false);
          showBanner('success', `Role "${roleName.trim()}" updated.`);
          await loadAll();
        }
      } else {
        const { data } = await adminApi.createRole({
          name: roleName.trim(),
          description: roleDesc.trim(),
          permissions: rolePermissions,
        });
        if (data?.success) {
          setRoleModalOpen(false);
          showBanner('success', `Role "${roleName.trim()}" created.`);
          await loadAll();
        }
      }
    } catch (err: any) {
      setRoleErr(err.response?.data?.error || 'Failed to save role template');
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteRoleTarget) return;
    setDeletingRole(true);
    try {
      const { data } = await adminApi.deleteRole(deleteRoleTarget._id);
      if (data?.success) {
        showBanner('success', `Role template "${deleteRoleTarget.name}" deleted.`);
        setDeleteRoleTarget(null);
        await loadAll();
      }
    } catch (err: any) {
      showBanner('error', err.response?.data?.error || 'Failed to delete role');
    } finally {
      setDeletingRole(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-dark-100">Settings</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
              <ShieldCheck className="w-3 h-3" strokeWidth={2} />
              Super Admin Only
            </span>
          </div>
          <p className="text-xs sm:text-sm text-dark-400 mt-1">
            Manage employee accounts, per-page dashboard permissions, and reusable role templates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium glass-panel text-dark-200 hover:text-dark-100 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Refresh</span>
          </button>
          {activeTab === 'employees' ? (
            <button
              type="button"
              onClick={openCreateEmployee}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn"
            >
              <UserPlus className="w-4 h-4" strokeWidth={1.75} />
              <span>Add Employee</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openCreateRole}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>New Role Template</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 border ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-dark-700/70 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'employees'
              ? 'app-gradient-btn'
              : 'glass-panel text-dark-300 hover:text-dark-100'
          }`}
        >
          <Users className="w-4 h-4" strokeWidth={1.75} />
          <span>Employees & Access</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-black/15 tabular-nums">
            {employees.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'roles'
              ? 'app-gradient-btn'
              : 'glass-panel text-dark-300 hover:text-dark-100'
          }`}
        >
          <Layers className="w-4 h-4" strokeWidth={1.75} />
          <span>Role Templates</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-black/15 tabular-nums">
            {roles.length}
          </span>
        </button>
      </div>

      {/* Error State */}
      {error && (
        <div className="glass-panel rounded-xl p-6 text-center space-y-3 border border-rose-500/30">
          <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
          <p className="text-sm text-rose-400 font-medium">{error}</p>
          <button
            type="button"
            onClick={loadAll}
            className="px-4 py-2 rounded-lg text-xs font-semibold app-gradient-btn"
          >
            Try Again
          </button>
        </div>
      )}

      {/* TAB 1: EMPLOYEES */}
      {!error && activeTab === 'employees' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-4 h-4 text-dark-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, UID, or role..."
                className="w-full glass-panel rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-dark-100 placeholder-dark-400 focus:outline-none focus:ring-2 focus:ring-primary-500/40"
              />
            </div>
            <p className="text-xs text-dark-400">
              Permission changes take effect immediately on the employee&apos;s next request.
            </p>
          </div>

          <div className="glass-table-wrap">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="glass-table-head">
                  <tr className="border-b border-dark-700/70">
                    <th className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider">
                      Member
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider">
                      Role
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider">
                      Page Access
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-dark-400 uppercase tracking-wider text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-700/45">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="text-center py-12 text-sm text-dark-400">
                        <div className="inline-flex items-center gap-2">
                          <span className="w-4 h-4 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
                          <span>Loading admin accounts...</span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-12 text-sm text-dark-400">
                        No matching accounts found.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((emp) => (
                      <tr key={emp._id} className="glass-table-row">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5 min-w-[180px]">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                                emp.isSuperAdmin
                                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white keep-white'
                                  : 'bg-dark-700/80 text-dark-200'
                              }`}
                            >
                              {emp.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-dark-100 truncate">
                                {emp.name}
                              </p>
                              <p className="text-xs text-dark-400 truncate">
                                {emp.email || emp.phone || '—'}
                              </p>
                              {emp.uid && (
                                <p className="text-[10px] font-mono text-dark-500">UID: {emp.uid}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            {emp.isSuperAdmin ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
                                <ShieldCheck className="w-3 h-3" />
                                Super Admin
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-dark-700/80 text-dark-200">
                                Employee
                              </span>
                            )}
                            {emp.roleName && (
                              <span className="text-[11px] text-primary-400 font-medium">
                                Template: {emp.roleName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {emp.isSuperAdmin ? (
                            <span className="text-xs font-medium text-indigo-400">
                              Full Access (All Pages + Settings)
                            </span>
                          ) : emp.effectivePermissions.length === 0 ? (
                            <span className="text-xs text-amber-400">No pages assigned</span>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-w-md">
                              {emp.effectivePermissions.slice(0, 4).map((p) => (
                                <span
                                  key={p}
                                  className="px-2 py-0.5 rounded-md text-[11px] bg-dark-700/70 text-dark-200"
                                >
                                  {permissionLabelMap.get(p) || p}
                                </span>
                              ))}
                              {emp.effectivePermissions.length > 4 && (
                                <span className="px-2 py-0.5 rounded-md text-[11px] bg-primary-500/15 text-primary-400 font-semibold">
                                  +{emp.effectivePermissions.length - 4} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {emp.isDisabled ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/15 text-rose-400">
                              <Ban className="w-3 h-3" />
                              Disabled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" />
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {emp.isSuperAdmin ? (
                            <span className="inline-flex items-center gap-1 text-xs text-dark-400 px-2 py-1">
                              <Lock className="w-3.5 h-3.5" />
                              Protected
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditEmployee(emp)}
                                className="p-1.5 rounded-lg text-dark-300 hover:text-primary-400 hover:bg-primary-500/10 transition-colors"
                                title="Edit profile & page permissions"
                              >
                                <Edit2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(emp);
                                  setNewPassword('');
                                  setConfirmPassword('');
                                  setResetErr('');
                                }}
                                className="p-1.5 rounded-lg text-dark-300 hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                                title="Reset password"
                              >
                                <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                disabled={togglingId === emp._id}
                                onClick={() => handleToggleStatus(emp)}
                                className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 ${
                                  emp.isDisabled
                                    ? 'text-emerald-400 hover:bg-emerald-500/10'
                                    : 'text-amber-400 hover:bg-amber-500/10'
                                }`}
                                title={emp.isDisabled ? 'Enable account' : 'Disable account'}
                              >
                                {emp.isDisabled ? (
                                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                                ) : (
                                  <Ban className="w-4 h-4" strokeWidth={1.75} />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteEmpTarget(emp)}
                                className="p-1.5 rounded-lg text-dark-300 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                title="Delete employee"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROLE TEMPLATES */}
      {!error && activeTab === 'roles' && (
        <div>
          {loading ? (
            <div className="glass-panel rounded-2xl p-12 text-center text-sm text-dark-400">
              <div className="inline-flex items-center gap-2">
                <span className="w-4 h-4 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
                <span>Loading role templates...</span>
              </div>
            </div>
          ) : roles.length === 0 ? (
            <div className="glass-panel rounded-2xl p-12 text-center space-y-3">
              <Layers className="w-8 h-8 text-dark-400 mx-auto" strokeWidth={1.5} />
              <p className="text-sm font-medium text-dark-200">No role templates yet</p>
              <p className="text-xs text-dark-400 max-w-sm mx-auto">
                Create reusable templates like Support or Finance to bundle page permissions, then assign them to employees with optional per-user overrides.
              </p>
              <button
                type="button"
                onClick={openCreateRole}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Role</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {roles.map((role) => (
                <div
                  key={role._id}
                  className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-dark-100">{role.name}</h3>
                        <p className="text-xs text-dark-400 mt-0.5">
                          {role.description || 'Reusable permission bundle'}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-primary-500/15 text-primary-400 shrink-0 tabular-nums">
                        {role.permissions.length} pages
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {role.permissions.length === 0 ? (
                        <span className="text-xs text-dark-500">No pages selected</span>
                      ) : (
                        role.permissions.map((p) => (
                          <span
                            key={p}
                            className="px-2 py-0.5 rounded-md text-[11px] bg-dark-700/70 text-dark-200"
                          >
                            {permissionLabelMap.get(p) || p}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-dark-700/60">
                    <button
                      type="button"
                      onClick={() => openEditRole(role)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-dark-200 hover:bg-dark-700/60 border border-dark-700/70 transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteRoleTarget(role)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/20 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: CREATE / EDIT EMPLOYEE ── */}
      {empModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveEmployee}
            className="glass-panel rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/70 shrink-0">
              <div>
                <h3 className="text-base font-bold text-dark-100">
                  {editingEmp ? `Edit Employee — ${editingEmp.name}` : 'Create Employee Account'}
                </h3>
                <p className="text-xs text-dark-400 mt-0.5">
                  Select a role template and/or individual dashboard pages this employee may open.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="p-1.5 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {empErr && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs p-3 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{empErr}</span>
                </div>
              )}

              {/* Identity fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-dark-300 block mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder="e.g. Rahim Support"
                    className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-dark-300 block mb-1.5">
                    Email Address (Login ID)
                  </label>
                  <input
                    type="email"
                    required
                    value={empEmail}
                    onChange={(e) => setEmpEmail(e.target.value)}
                    placeholder="employee@company.com"
                    className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                  />
                </div>
                {!editingEmp && (
                  <div>
                    <label className="text-xs font-semibold text-dark-300 block mb-1.5">
                      Initial Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={empPassword}
                      onChange={(e) => setEmpPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                    />
                  </div>
                )}
                <div className={editingEmp ? 'sm:col-span-2' : ''}>
                  <label className="text-xs font-semibold text-dark-300 block mb-1.5">
                    Role Template (Optional)
                  </label>
                  <CustomSelect
                    value={empRoleId}
                    onChange={setEmpRoleId}
                    options={[
                      { value: '', label: 'None (Custom per-page permissions only)' },
                      ...roles.map((r) => ({
                        value: r._id,
                        label: r.name,
                        sublabel: `${r.permissions.length} pages included`,
                      })),
                    ]}
                  />
                </div>
              </div>

              {/* Per-page checklist */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-dark-200">
                      Dashboard Page Permissions
                    </h4>
                    <p className="text-[11px] text-dark-400">
                      Effective access: <span className="font-semibold text-primary-400">{effectivePreviewCount}</span> of {catalog.length} pages (Settings is strictly Super Admin only)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEmpPermissions(catalog.map((c) => c.key))}
                      className="text-[11px] font-semibold text-primary-400 hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-dark-600">•</span>
                    <button
                      type="button"
                      onClick={() => setEmpPermissions([])}
                      className="text-[11px] font-semibold text-dark-400 hover:text-dark-200"
                    >
                      Clear Direct
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {groupedCatalog.map((group) => {
                    const groupKeys = group.items.map((i) => i.key);
                    const allSelected = groupKeys.every((k) => empPermissions.includes(k));
                    return (
                      <div
                        key={group.section}
                        className="rounded-xl border border-dark-700/70 bg-dark-900/35 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-dark-300">
                            {group.section}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEmpSectionPermissions(groupKeys, !allSelected)}
                            className="text-[11px] font-medium text-primary-400 hover:underline"
                          >
                            {allSelected ? 'Clear section' : 'Select section'}
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {group.items.map((perm) => {
                            const isDirect = empPermissions.includes(perm.key);
                            const isFromRole = inheritedRolePerms.has(perm.key);
                            const checked = isDirect || isFromRole;
                            return (
                              <label
                                key={perm.key}
                                className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                  checked
                                    ? 'border-primary-500/40 bg-primary-500/10'
                                    : 'border-dark-700/60 hover:bg-dark-700/30'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isFromRole && !isDirect}
                                  onChange={() => toggleEmpPermission(perm.key)}
                                  className="mt-0.5 rounded border-dark-600 accent-indigo-500"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-semibold text-dark-100">
                                      {perm.label}
                                    </span>
                                    {isFromRole && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-500/20 text-indigo-300">
                                        From Role
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-dark-400 leading-snug mt-0.5">
                                    {perm.description}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-dark-700/70 shrink-0">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 hover:bg-dark-700/50 border border-dark-700/70"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={empSaving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold app-gradient-btn disabled:opacity-50"
              >
                {empSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingEmp ? 'Save Changes' : 'Create Employee'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: RESET PASSWORD ── */}
      {resetTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="glass-panel rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-dark-700/70 pb-3">
              <h3 className="text-base font-bold text-dark-100">Reset Password</h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-dark-400 hover:text-dark-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-dark-400">
              Set a new password for <span className="font-semibold text-dark-100">{resetTarget.name}</span> ({resetTarget.email}).
            </p>
            {resetErr && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs p-2.5 rounded-lg">
                {resetErr}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-dark-300 block mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-dark-300 block mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2 text-sm text-dark-100 focus:outline-none focus:border-primary-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetSaving}
                className="px-4 py-2 rounded-xl text-xs font-semibold app-gradient-btn disabled:opacity-50"
              >
                {resetSaving ? 'Saving...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: DELETE EMPLOYEE ── */}
      {deleteEmpTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-dark-100">Delete Employee Account?</h3>
            <p className="text-xs sm:text-sm text-dark-400">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-dark-100">{deleteEmpTarget.name}</span> (
              {deleteEmpTarget.email})? They will lose access immediately. Historical audit logs and grant records remain intact.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteEmpTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingEmp}
                onClick={handleDeleteEmployee}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
              >
                {deletingEmp ? 'Deleting...' : 'Delete Employee'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: CREATE / EDIT ROLE TEMPLATE ── */}
      {roleModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveRole}
            className="glass-panel rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-dark-700/70 shrink-0">
              <div>
                <h3 className="text-base font-bold text-dark-100">
                  {editingRole ? `Edit Role — ${editingRole.name}` : 'Create Role Template'}
                </h3>
                <p className="text-xs text-dark-400 mt-0.5">
                  Bundle dashboard pages into a reusable template for quick employee assignment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="p-1.5 rounded-lg text-dark-400 hover:text-dark-100 hover:bg-dark-700/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {roleErr && (
                <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs p-3 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{roleErr}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-dark-300 block mb-1.5">Role Name</label>
                  <input
                    type="text"
                    required
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="e.g. Support, Finance, Moderator"
                    className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-dark-300 block mb-1.5">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={roleDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                    placeholder="Short summary of this role's scope"
                    className="w-full bg-dark-900/70 border border-dark-700 rounded-xl px-3.5 py-2.5 text-sm text-dark-100 placeholder-dark-500 focus:outline-none focus:border-primary-500"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-dark-200">
                    Included Pages ({rolePermissions.length} selected)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRolePermissions(catalog.map((c) => c.key))}
                      className="text-[11px] font-semibold text-primary-400 hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-dark-600">•</span>
                    <button
                      type="button"
                      onClick={() => setRolePermissions([])}
                      className="text-[11px] font-semibold text-dark-400 hover:text-dark-200"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {groupedCatalog.map((group) => {
                  const groupKeys = group.items.map((i) => i.key);
                  const allSelected = groupKeys.every((k) => rolePermissions.includes(k));
                  return (
                    <div
                      key={group.section}
                      className="rounded-xl border border-dark-700/70 bg-dark-900/35 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-dark-300">
                          {group.section}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRoleSectionPermissions(groupKeys, !allSelected)}
                          className="text-[11px] font-medium text-primary-400 hover:underline"
                        >
                          {allSelected ? 'Clear section' : 'Select section'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {group.items.map((perm) => {
                          const checked = rolePermissions.includes(perm.key);
                          return (
                            <label
                              key={perm.key}
                              className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'border-primary-500/40 bg-primary-500/10'
                                  : 'border-dark-700/60 hover:bg-dark-700/30'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleRolePermission(perm.key)}
                                className="mt-0.5 rounded border-dark-600 accent-indigo-500"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-dark-100 block">
                                  {perm.label}
                                </span>
                                <span className="text-[11px] text-dark-400 leading-snug block mt-0.5">
                                  {perm.description}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-dark-700/70 shrink-0">
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={roleSaving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold app-gradient-btn disabled:opacity-50"
              >
                {roleSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingRole ? 'Save Role' : 'Create Role'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL: DELETE ROLE ── */}
      {deleteRoleTarget && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-panel rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-dark-100">Delete Role Template?</h3>
            <p className="text-xs sm:text-sm text-dark-400">
              Delete <span className="font-semibold text-dark-100">{deleteRoleTarget.name}</span>? Employees currently linked to this role will keep their individual direct permissions.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteRoleTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-dark-300 border border-dark-700/70 hover:bg-dark-700/50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRole}
                onClick={handleDeleteRole}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
              >
                {deletingRole ? 'Deleting...' : 'Delete Role'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
