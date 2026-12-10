import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { adminApi } from '../api';

interface AdminAuthState {
  user: any | null;
  token: string | null;
  isAuth: boolean;
  adminLevel: 'super_admin' | 'employee' | null;
  isSuperAdmin: boolean;
  permissions: string[];
  profileLoaded: boolean;
  loading: boolean;
  error: string | null;
  login: (identifier: string, password: string) => Promise<boolean>;
  refreshProfile: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  logout: () => void;
}

export const useAdminAuth = create<AdminAuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuth: false,
      adminLevel: null,
      isSuperAdmin: false,
      permissions: [],
      profileLoaded: false,
      loading: false,
      error: null,

      login: async (identifier, password) => {
        set({ loading: true, error: null });
        try {
          const { data } = await adminApi.login(identifier, password);
          if (data.success && (data.data?.user?.isAdmin || data.data?.user?.role === 'admin')) {
            const u = data.data.user;
            const isSuper = !u.adminLevel || u.adminLevel === 'super_admin';
            set({
              user: u,
              token: data.data.token,
              isAuth: true,
              adminLevel: isSuper ? 'super_admin' : 'employee',
              isSuperAdmin: isSuper,
              permissions: Array.isArray(u.adminPermissions) ? u.adminPermissions : [],
              profileLoaded: false,
              loading: false,
            });
            await get().refreshProfile();
            return get().isAuth;
          } else {
            set({ error: 'Admin access required', loading: false });
            return false;
          }
        } catch (err: any) {
          set({ error: err.response?.data?.error || 'Login failed', loading: false });
          return false;
        }
      },

      refreshProfile: async () => {
        const { token, isAuth } = get();
        if (!token || !isAuth) return;
        try {
          const { data } = await adminApi.getMe();
          if (data.success && data.data) {
            const me = data.data;
            set((prev) => ({
              user: {
                ...(prev.user || {}),
                _id: me._id,
                uid: me.uid,
                nickname: me.name,
                email: me.email,
                adminLevel: me.adminLevel,
              },
              adminLevel: me.adminLevel,
              isSuperAdmin: Boolean(me.isSuperAdmin),
              permissions: Array.isArray(me.permissions) ? me.permissions : [],
              profileLoaded: true,
            }));
          }
        } catch (err: any) {
          const status = err?.response?.status;
          if (status === 401 || status === 403) {
            set({
              user: null,
              token: null,
              isAuth: false,
              adminLevel: null,
              isSuperAdmin: false,
              permissions: [],
              profileLoaded: false,
              error: err?.response?.data?.error || 'Your admin session is no longer active',
            });
          } else {
            set({ profileLoaded: true });
          }
        }
      },

      hasPermission: (perm: string) => {
        const { isSuperAdmin, permissions } = get();
        if (isSuperAdmin) return true;
        if (perm === 'settings') return false;
        return permissions.includes(perm);
      },

      logout: () =>
        set({
          user: null,
          token: null,
          isAuth: false,
          adminLevel: null,
          isSuperAdmin: false,
          permissions: [],
          profileLoaded: false,
          error: null,
        }),
    }),
    {
      name: 'admin-auth',
      partialize: (s) => ({
        user: s.user,
        token: s.token,
        isAuth: s.isAuth,
        adminLevel: s.adminLevel,
        isSuperAdmin: s.isSuperAdmin,
        permissions: s.permissions,
      }),
    }
  )
);
