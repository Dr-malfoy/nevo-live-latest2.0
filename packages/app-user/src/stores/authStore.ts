import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authApi, usersApi, clearPendingReferralCode } from '../api';
import client, { getDeviceId, getDeviceName } from '../api/client';
import type { User } from '../types';
import { pushNotificationService } from '../services/pushNotification';
import { signOutAll } from '../lib/firebase';
import { queryClient } from '../lib/queryClient';
import { useLivePlayerStore } from './liveStore';
import { usePartyPlayerStore } from './partyPlayerStore';
import { useCallStore } from './callStore';

export interface SavedAccount {
  user: User;
  token: string;
  lastUsedAt: number;
}

const MAX_SAVED_ACCOUNTS = 10;

function sanitizeUser(u: User): User {
  const clean = { ...u };
  if (clean.avatar && clean.avatar.startsWith('blob:')) {
    clean.avatar = '';
  }
  if (clean.cover && clean.cover.startsWith('blob:')) {
    clean.cover = undefined;
  }
  return clean;
}

function upsertSavedAccount(list: SavedAccount[], user: User, token: string): SavedAccount[] {
  const cleanUser = sanitizeUser(user);
  const filtered = (Array.isArray(list) ? list : []).filter(
    (a) =>
      a?.user &&
      a.token &&
      a.user._id !== cleanUser._id &&
      (!cleanUser.uid || a.user.uid !== cleanUser.uid)
  );
  return [{ user: cleanUser, token, lastUsedAt: Date.now() }, ...filtered].slice(0, MAX_SAVED_ACCOUNTS);
}

function syncSavedUserProfile(list: SavedAccount[], updatedUser: User): SavedAccount[] {
  const cleanUser = sanitizeUser(updatedUser);
  return (Array.isArray(list) ? list : []).map((a) =>
    a?.user?._id === cleanUser._id ? { ...a, user: cleanUser } : a
  );
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSwitchingAccount: boolean;
  savedAccounts: SavedAccount[];
  error: string | null;
  login: (phone: string, password: string) => Promise<void>;
  loginWithOTP: (phone: string, code?: string, idToken?: string) => Promise<void>;
  loginWithGoogle: (idToken: string, country?: string, referralCode?: string) => Promise<void>;
  loginWithFacebook: (idToken?: string, accessToken?: string, country?: string, referralCode?: string) => Promise<void>;
  register: (
    payloadOrPhone:
      | FormData
      | {
          fullName: string;
          username?: string;
          phone?: string;
          email?: string;
          country?: string;
          nickname?: string;
          password?: string;
          confirmPassword?: string;
          dob?: string;
          birthday?: string;
          gender?: 'male' | 'female' | 'other' | 'unspecified';
          inviteCode?: string;
          referralCode?: string;
          inviter?: string;
          verificationToken?: string;
          idToken?: string;
          code?: string;
          deviceId?: string;
          faceVerificationToken?: string;
          faceEmbedding?: number[];
        }
      | string,
    nickname?: string,
    password?: string,
    verificationToken?: string,
    code?: string
  ) => Promise<void>;
  switchAccount: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  removeSavedAccount: (userId: string) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
  fetchProfile: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => {
      const applyAuthenticatedSession = (nextUser: User, nextToken: string) => {
        const prevUserId = get().user?._id;
        if (prevUserId && prevUserId !== nextUser._id) {
          useLivePlayerStore.getState().closeStream();
          usePartyPlayerStore.getState().closeParty();
          useCallStore.getState().endActiveCall();
        }
        queryClient.clear();
        const cleanUser = sanitizeUser(nextUser);
        set((state) => ({
          user: cleanUser,
          token: nextToken,
          isAuthenticated: true,
          isLoading: false,
          error: null,
          savedAccounts: upsertSavedAccount(state.savedAccounts, cleanUser, nextToken),
        }));
        pushNotificationService.syncTokenWithBackend().catch(() => {});
      };

      return {
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        isSwitchingAccount: false,
        savedAccounts: [],
        error: null,

        login: async (phone, password) => {
          set({ isLoading: true, error: null });
          try {
            const { data } = await authApi.passwordLogin(phone, password);
            if (data.success && data.data) {
              applyAuthenticatedSession(data.data.user, data.data.token);
            }
          } catch (err: any) {
            set({
              isLoading: false,
              error: err.response?.data?.error || 'Login failed',
            });
            throw err;
          }
        },

        loginWithOTP: async (phone, code, idToken) => {
          set({ isLoading: true, error: null });
          try {
            const { data } = await authApi.verifyOtp(phone, code, idToken);
            if (data.success && data.data) {
              applyAuthenticatedSession(data.data.user, data.data.token);
            }
          } catch (err: any) {
            set({
              isLoading: false,
              error: err.response?.data?.error || 'Verification failed',
            });
            throw err;
          }
        },

        loginWithGoogle: async (idToken, country, referralCode) => {
          set({ isLoading: true, error: null });
          try {
            const { data } = await authApi.googleLogin(idToken, country, referralCode);
            if (data.success && data.data) {
              applyAuthenticatedSession(data.data.user, data.data.token);
            }
          } catch (err: any) {
            set({
              isLoading: false,
              error: err.response?.data?.error || 'Google login failed',
            });
            throw err;
          } finally {
            clearPendingReferralCode();
          }
        },

        loginWithFacebook: async (idToken, accessToken, country, referralCode) => {
          set({ isLoading: true, error: null });
          try {
            const { data } = await authApi.facebookLogin(idToken, accessToken, country, referralCode);
            if (data.success && data.data) {
              applyAuthenticatedSession(data.data.user, data.data.token);
            }
          } catch (err: any) {
            set({
              isLoading: false,
              error: err.response?.data?.error || 'Facebook login failed',
            });
            throw err;
          } finally {
            clearPendingReferralCode();
          }
        },

        register: async (payloadOrPhone, nickname, password, verificationToken, code) => {
          set({ isLoading: true, error: null });
          try {
            let payload: any;
            if (payloadOrPhone instanceof FormData) {
              if (!payloadOrPhone.get('deviceId')) {
                payloadOrPhone.append('deviceId', getDeviceId());
              }
              if (!payloadOrPhone.get('deviceName')) {
                payloadOrPhone.append('deviceName', getDeviceName());
              }
              payload = payloadOrPhone;
            } else {
              payload =
                typeof payloadOrPhone === 'string'
                  ? { phone: payloadOrPhone, nickname, password, verificationToken, code }
                  : payloadOrPhone;
            }
            const { data } = await authApi.register(payload);
            if (data.success && data.data) {
              applyAuthenticatedSession(data.data.user, data.data.token);
            }
          } catch (err: any) {
            set({
              isLoading: false,
              error: err.response?.data?.error || 'Registration failed',
            });
            throw err;
          } finally {
            clearPendingReferralCode();
          }
        },

        switchAccount: async (userId) => {
          const target = get().savedAccounts.find((a) => a.user?._id === userId);
          if (!target) {
            return { ok: false, error: 'Account not found' };
          }
          if (get().isAuthenticated && get().user?._id === userId) {
            return { ok: true };
          }

          set({ isSwitchingAccount: true });
          try {
            const res = await client.get('/users/me', {
              headers: {
                Authorization: `Bearer ${target.token}`,
                'X-Skip-Auth-Redirect': '1',
              },
            });
            if (res.data?.success && res.data?.data) {
              pushNotificationService.unregister().catch(() => {});
              useLivePlayerStore.getState().closeStream();
              usePartyPlayerStore.getState().closeParty();
              useCallStore.getState().endActiveCall();
              queryClient.clear();

              const freshUser = sanitizeUser(res.data.data);
              set((state) => ({
                user: freshUser,
                token: target.token,
                isAuthenticated: true,
                isSwitchingAccount: false,
                error: null,
                savedAccounts: upsertSavedAccount(state.savedAccounts, freshUser, target.token),
              }));

              pushNotificationService.syncTokenWithBackend().catch(() => {});
              return { ok: true };
            }
            set({ isSwitchingAccount: false });
            return { ok: false, error: 'Could not switch account. Please try again.' };
          } catch (err: any) {
            const status = err?.response?.status;
            set({ isSwitchingAccount: false });
            if (status === 401 || status === 403) {
              set((state) => ({
                savedAccounts: state.savedAccounts.filter((a) => a.user?._id !== userId),
              }));
              return {
                ok: false,
                error:
                  status === 403
                    ? err?.response?.data?.error || 'This account is unavailable'
                    : 'Session expired. Please log in to this account again.',
              };
            }
            return {
              ok: false,
              error: err?.response?.data?.error || 'Could not switch account. Please try again.',
            };
          }
        },

        removeSavedAccount: (userId) => {
          set((state) => {
            if (state.isAuthenticated && state.user?._id === userId) {
              return state;
            }
            return {
              savedAccounts: state.savedAccounts.filter((a) => a.user?._id !== userId),
            };
          });
        },

        logout: () => {
          signOutAll().catch(() => {});
          const activeUserId = get().user?._id;
          queryClient.clear();
          set((state) => ({
            user: null,
            token: null,
            isAuthenticated: false,
            isSwitchingAccount: false,
            error: null,
            savedAccounts: activeUserId
              ? state.savedAccounts.filter((a) => a.user?._id !== activeUserId)
              : state.savedAccounts,
          }));
        },

        updateUser: (updates) => {
          set((state) => {
            if (!state.user) return { user: null };
            const nextUser = sanitizeUser({ ...state.user, ...updates });
            return {
              user: nextUser,
              savedAccounts: syncSavedUserProfile(state.savedAccounts, nextUser),
            };
          });
        },

        fetchProfile: async () => {
          try {
            const { data } = await usersApi.getProfile();
            const profileData = data.data;
            if (data.success && profileData) {
              set((state) => {
                const merged = sanitizeUser(
                  state.user ? { ...state.user, ...profileData } : profileData
                );
                return {
                  user: merged,
                  savedAccounts: syncSavedUserProfile(state.savedAccounts, merged),
                };
              });
            }
          } catch {}
        },

        clearError: () => set({ error: null }),
      };
    },
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
        savedAccounts: state.savedAccounts,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (state.user) {
          state.user = sanitizeUser(state.user);
        }
        if (!Array.isArray(state.savedAccounts)) {
          state.savedAccounts = [];
        } else {
          state.savedAccounts = state.savedAccounts
            .filter((a) => a?.user && a?.token)
            .map((a) => ({ ...a, user: sanitizeUser(a.user) }));
        }
        if (state.isAuthenticated && state.user && state.token) {
          const exists = state.savedAccounts.some((a) => a.user?._id === state.user?._id);
          if (!exists) {
            state.savedAccounts = upsertSavedAccount(state.savedAccounts, state.user, state.token);
          }
        }
      },
    }
  )
);
