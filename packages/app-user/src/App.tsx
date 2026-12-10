import { BrowserRouter, Routes, Route, Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { BottomNav, GoLiveFab, Header } from './components/layout';
import { ToastContainer } from './components/ui';
import { useAuthStore, useSocketStore, useUIStore, useCallStore, useAppUpdateStore } from './stores';
import { useAndroidBackHandler } from './hooks/useAndroidBackHandler';
import { useAppUpdate } from './hooks/useAppUpdate';
import { CallScreen } from './components/call/CallScreen';
import { GlobalLivePlayer } from './components/live';
import { GlobalPartyPlayer } from './components/party/GlobalPartyPlayer';
import { UpdateModal } from './components/update/UpdateModal';
import { usersApi } from './api';
import { pushNotificationService } from './services/pushNotification';
import { handleFirebaseRedirectResult } from './lib/firebase';
import {
  Login,
  Register,
  Home,
  LiveStreamPage,
  Profile,
  Wallet,
  MomentsPage,
  MomentsNew,
  Settings,
  GameHub,
  GoLive,
  Popular,
  Recharge,
  PaymentSettings,
  Sell,
  Withdraw,
  Notifications,
  Discover,
  PublicProfile,
  FollowersList,
  Chats,
  ChatThread,
  AviatorGame,
  TeenPattiGame,
  ForgotPassword,
  Match,
  OfficialNotifications,
  VerificationCenter,
  Income,
  IncomeHistory,
  TransferPoints,
  WithdrawMethods,
  TopUp,
  SearchPage,
  MeCenter,
  Store,
  Rankings,
  Rewards,
  Levels,
  AgentDashboard,
  StreamerCenter,
  CreatorCenter,
  Achievements,
  PartyRoom,
  PartyList,
  InviteHosts,
  InviteFriends,
  Referral,
  AssetPassword,
  CallPrice,
  FanClub,
  VideoFeed,
  WatchHistory,
  GamesHub,
  LuckySpin,
  MyAgency,
  AgencyPage,
  CreateAgency,
  AgencyDetails,
  ActivityCenter,
  TransferHistory,
  TransactionDetails,
  HelpCenter,
  Bag,
  AgentRequests,
  HostApplicationPage,
  DiamondSellerApply,
  CoinValuation,
} from './pages';

import { PrivacyPolicy, Guidelines, Terms, AboutUs } from './pages/legal/LegalPage';
import { About } from './pages/About';

// Lazy-load the premium roulette screen (heavy SVG + framer-motion).
const RouletteGame = lazy(() => import('./pages/RouletteGame'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
    },
  },
});

/** Screens that render their own header — the shared one would duplicate it. */
const OWN_HEADER_ROUTES = ['/profile', '/', '/party', '/social', '/chats'];

// Wraps pages that show the bottom nav
const MainLayout = () => {
  const { pathname } = useLocation();
  const hasOwnHeader = OWN_HEADER_ROUTES.includes(pathname);

  return (
    <div className="min-h-screen max-w-md mx-auto bg-white pb-16">
      {!hasOwnHeader && <Header />}
      <Outlet />
      <GoLiveFab />
      <BottomNav />
    </div>
  );
};

// Stream layout — full screen, no bottom nav
const StreamLayout = () => (
  <div className="min-h-screen bg-black text-white mx-auto">
    <Outlet />
  </div>
);

const AuthListener = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, token, user, updateUser, fetchProfile } = useAuthStore();
  const { socket, connect, disconnect } = useSocketStore();
  const showToast = useUIStore((s) => s.showToast);
  const location = useLocation();
  const navigate = useNavigate();

  const { activeCall, callAccepted, setActiveCall, setCallAccepted, endActiveCall } = useCallStore();
  useAppUpdate();
  const forceUpdateBlocked = useAppUpdateStore(
    (s) =>
      s.isAndroid() &&
      Boolean(s.latest && s.currentVersionCode > 0 && s.latest.versionCode > s.currentVersionCode) &&
      Boolean(s.latest?.forceUpdate || s.currentVersionCode < (s.latest?.minSupportedVersionCode || 0))
  );

  // Automatically process returning OAuth redirect result (e.g. Facebook / Google login redirect)
  useEffect(() => {
    handleFirebaseRedirectResult()
      .then(async (redirectData) => {
        if (!redirectData) return;
        if (redirectData.providerId === 'facebook.com') {
          await useAuthStore.getState().loginWithFacebook(redirectData.idToken, redirectData.accessToken);
          showToast('Signed in with Facebook!', 'success');
          navigate('/', { replace: true });
        } else if (redirectData.providerId === 'google.com') {
          await useAuthStore.getState().loginWithGoogle(redirectData.idToken);
          showToast('Signed in with Google!', 'success');
          navigate('/', { replace: true });
        }
      })
      .catch((err) => {
        console.warn('Redirect login error:', err);
      });
  }, [navigate]);

  // Initialize push notification listener and request permissions on initial mount
  useEffect(() => {
    pushNotificationService.init({
      onIncomingCall: (callData) => {
        if (!callData?.callId || callData.initiatorId === user?._id) return;
        const cur = useCallStore.getState().activeCall;
        if (cur?.incoming?.callId === callData.callId) return;
        setActiveCall({
          incoming: {
            callId: callData.callId,
            channel: callData.channel,
            type: callData.type,
            initiatorId: callData.initiatorId,
            token: callData.token,
            coinsPerMinute: callData.coinsPerMinute,
            initiator: {
              nickname: callData.initiatorName || 'Someone',
              avatar: callData.initiatorAvatar || '',
            },
          },
        });
      },
      onCallCancelled: (callId) => {
        const cur = useCallStore.getState().activeCall;
        if (cur?.incoming?.callId === callId || cur?.outgoing?.callId === callId) {
          endActiveCall();
        }
      },
      onNavigate: (url) => {
        if (url) navigate(url);
      },
    }).catch(() => {});
  }, [user?._id, setActiveCall, endActiveCall, navigate]);

  useEffect(() => {
    if (isAuthenticated && token) {
      connect(token);
      fetchProfile();
      // Refresh push token association with authenticated user
      pushNotificationService.syncTokenWithBackend().catch(() => {});
      pushNotificationService.init({
        onIncomingCall: (callData) => {
          if (!callData?.callId || callData.initiatorId === user?._id) return;
          const cur = useCallStore.getState().activeCall;
          if (cur?.incoming?.callId === callData.callId) return;
          setActiveCall({
            incoming: {
              callId: callData.callId,
              channel: callData.channel,
              type: callData.type,
              initiatorId: callData.initiatorId,
              token: callData.token,
              coinsPerMinute: callData.coinsPerMinute,
              initiator: {
                nickname: callData.initiatorName || 'Someone',
                avatar: callData.initiatorAvatar || '',
              },
            },
          });
        },
        onCallCancelled: (callId) => {
          const cur = useCallStore.getState().activeCall;
          if (cur?.incoming?.callId === callId || cur?.outgoing?.callId === callId) {
            endActiveCall();
          }
        },
        onNavigate: (url) => {
          if (url) navigate(url);
        },
      });
    } else {
      disconnect();
      pushNotificationService.unregister().catch(() => {});
    }
  }, [isAuthenticated, token, connect, disconnect, fetchProfile, navigate, user?._id]);

  // Real-time balance sync (gifts, recharges, games, etc.) — keeps the persisted user fresh
  useEffect(() => {
    if (!socket) return;
    const onBalance = (data: { coins?: number; diamonds?: number; tickets?: number; wealthExp?: number; wealthLevel?: number }) => {
      const updates: any = {};
      if (typeof data.coins === 'number') updates.coins = data.coins;
      if (typeof data.diamonds === 'number') updates.diamonds = data.diamonds;
      if (typeof data.tickets === 'number') updates.tickets = data.tickets;
      if (typeof data.wealthExp === 'number') updates.wealthExp = data.wealthExp;
      if (typeof data.wealthLevel === 'number') updates.wealthLevel = data.wealthLevel;
      if (Object.keys(updates).length > 0) {
        updateUser(updates);
      }
    };
    socket.on('balance:update', onBalance);
    return () => {
      socket.off('balance:update', onBalance);
    };
  }, [socket, updateUser]);

  // Real-time verification sync — admin approve/reject updates profile state instantly
  useEffect(() => {
    if (!socket) return;
    const onVerification = (data: {
      status: 'VERIFIED' | 'REJECTED' | 'PENDING' | 'UNDER_REVIEW';
      verified: boolean;
      rejectionReason?: string;
    }) => {
      updateUser({
        verification: {
          ...(useAuthStore.getState().user?.verification || { status: 'NOT_SUBMITTED', verified: false }),
          status: data.status,
          verified: data.verified,
          rejectionReason: data.rejectionReason,
          verifiedAt: data.verified ? new Date().toISOString() : undefined,
          reviewedAt: new Date().toISOString(),
        },
      });
    };
    socket.on('verification:updated', onVerification);
    return () => {
      socket.off('verification:updated', onVerification);
    };
  }, [socket]);

  // Real-time visitor cleared sync across sockets
  useEffect(() => {
    if (!socket) return;
    const onVisitorsCleared = () => {
      window.dispatchEvent(new CustomEvent('visitors:cleared'));
    };
    socket.on('stats:visitors-cleared', onVisitorsCleared);
    return () => {
      socket.off('stats:visitors-cleared', onVisitorsCleared);
    };
  }, [socket]);

  // Global incoming call listener (so calls are answered even outside chat screen)
  useEffect(() => {
    if (!socket) return;
    const onCallInvite = async (payload: any) => {
      // If user is currently in that ChatThread, ChatThread handles it locally
      if (location.pathname.startsWith('/chat/')) return;
      if (!payload?.callId || payload.initiatorId === user?._id) return;
      const curCall = useCallStore.getState().activeCall;
      if (curCall?.incoming?.callId === payload.callId) return;

      let initiatorInfo = payload.initiator || null;
      if (!initiatorInfo && payload.initiatorId) {
        try {
          const res = await usersApi.getPublicProfile(payload.initiatorId);
          if (res.data?.success) {
            initiatorInfo = { nickname: res.data.data.nickname, avatar: res.data.data.avatar };
          }
        } catch {
          // ignore
        }
      }

      setActiveCall({
        incoming: {
          callId: payload.callId,
          channel: payload.channel,
          type: payload.type,
          initiatorId: payload.initiatorId,
          token: payload.token,
          coinsPerMinute: payload.coinsPerMinute,
          initiator: initiatorInfo || { nickname: 'User', avatar: '' },
        },
      });
    };

    const onCallEnd = (payload: any) => {
      if (payload?.callId) {
        const cur = useCallStore.getState().activeCall;
        if (cur?.incoming?.callId === payload.callId || cur?.outgoing?.callId === payload.callId) {
          endActiveCall();
        }
      }
    };

    socket.on('call:invite', onCallInvite);
    socket.on('call:end', onCallEnd);
    return () => {
      socket.off('call:invite', onCallInvite);
      socket.off('call:end', onCallEnd);
    };
  }, [socket, location.pathname, user?._id, setActiveCall, endActiveCall]);

  // Native Android full-screen intent / notification action listener
  useEffect(() => {
    const onNativeIncomingCall = (e: any) => {
      const detail = e.detail;
      if (!detail || !detail.callId) return;
      const curCall = useCallStore.getState().activeCall;
      if (curCall?.incoming?.callId === detail.callId && Boolean(curCall.accepted) === Boolean(detail.autoAccept)) {
        return;
      }

      setActiveCall({
        incoming: {
          callId: detail.callId,
          channel: detail.channel,
          type: detail.type === 'video' ? 'video' : 'audio',
          initiatorId: detail.initiatorId || '',
          token: detail.token || '',
          coinsPerMinute: detail.coinsPerMinute ? Number(detail.coinsPerMinute) : 0,
          initiator: {
            nickname: detail.initiatorName || 'Someone',
            avatar: detail.initiatorAvatar || '',
          },
        },
        accepted: Boolean(detail.autoAccept),
      });
    };

    const handleNavigate = (url: string) => {
      if (!url) return;
      try {
        navigate(url);
      } catch (err) {
        console.warn('[Navigation] Route navigation error:', err);
      }
    };

    // Check for pending notification tap URL on mount & retry
    const checkPendingTap = () => {
      try {
        const bridgeUrl = (window as any).NevoNativeBridge?.getPendingNotificationUrl?.();
        const winUrl = (window as any).__PENDING_NOTIFICATION_URL__;
        const localUrl = localStorage.getItem('nevo_pending_tap_url');
        const target = bridgeUrl || winUrl || localUrl;
        if (target) {
          (window as any).__PENDING_NOTIFICATION_URL__ = null;
          localStorage.removeItem('nevo_pending_tap_url');
          console.log('[NotificationTap] Navigating to target:', target);
          if (target.includes('checkUpdate=1')) {
            window.dispatchEvent(new CustomEvent('app:check-update'));
          }
          handleNavigate(target);
        }
      } catch (e) {
        console.warn('Pending tap check error', e);
      }
    };

    checkPendingTap();
    const t1 = setTimeout(checkPendingTap, 400);
    const t2 = setTimeout(checkPendingTap, 1200);
    const t3 = setTimeout(checkPendingTap, 2500);

    const onNativeNotificationTap = (e: any) => {
      const detail = e.detail;
      if (detail?.type === 'app_update' || detail?.targetUrl?.includes('checkUpdate=1')) {
        window.dispatchEvent(new CustomEvent('app:check-update'));
      }
      if (detail && detail.targetUrl) {
        (window as any).__PENDING_NOTIFICATION_URL__ = null;
        localStorage.removeItem('nevo_pending_tap_url');
        handleNavigate(detail.targetUrl);
      }
    };

    const onNativeFcmToken = async (e: any) => {
      const detail = e.detail;
      if (detail && detail.token) {
        localStorage.setItem('nevo_push_token', detail.token);
        await pushNotificationService.syncTokenWithBackend();
      }
    };

    window.addEventListener('nativeIncomingCall', onNativeIncomingCall);
    window.addEventListener('nativeNotificationTap', onNativeNotificationTap);
    window.addEventListener('nativeFcmToken', onNativeFcmToken);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('nativeIncomingCall', onNativeIncomingCall);
      window.removeEventListener('nativeNotificationTap', onNativeNotificationTap);
      window.removeEventListener('nativeFcmToken', onNativeFcmToken);
    };
  }, [navigate]);

  if (forceUpdateBlocked) {
    return (
      <div className="fixed inset-0 z-[9999] bg-gray-950 overflow-hidden select-none">
        <UpdateModal />
      </div>
    );
  }

  return (
    <>
      {children}
      <GlobalLivePlayer />
      <GlobalPartyPlayer />
      <UpdateModal />
      {activeCall && (
        <CallScreen
          key={activeCall.incoming?.callId || activeCall.outgoing?.callId || 'global-call'}
          incoming={activeCall.incoming}
          outgoing={activeCall.outgoing}
          accepted={callAccepted || activeCall.accepted}
          coinsPerMinute={activeCall.coinsPerMinute || activeCall.outgoing?.coinsPerMinute || activeCall.incoming?.coinsPerMinute || 0}
          isAudience={activeCall.isAudience ?? !!activeCall.outgoing}
          isFreeMinuteApplied={activeCall.isFreeMinuteApplied}
          onClose={(outcome) => {
            endActiveCall();
            if (outcome === 'rejected') showToast('Call declined', 'info');
          }}
        />
      )}
    </>
  );
};

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuth = useAuthStore((s) => s.isAuthenticated);
  if (!isAuth) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const AgentRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  const isAgent = Boolean(
    user?.isAgent ||
    user?.role === 'agent' ||
    user?.isAdmin ||
    user?.role === 'admin'
  );
  if (!isAgent) return <Navigate to="/agency" replace />;
  return <>{children}</>;
};

const AuthRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuth = useAuthStore((s) => s.isAuthenticated);
  if (isAuth) return <Navigate to="/" replace />;
  return <>{children}</>;
};

const NavigationManager = ({ children }: { children: React.ReactNode }) => {
  useAndroidBackHandler();
  return <>{children}</>;
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <NavigationManager>
          <AuthListener>
            <Routes>
            {/* Auth pages — no nav */}
            <Route path="/login" element={<AuthRoute><Login /></AuthRoute>} />
            <Route path="/register" element={<AuthRoute><Register /></AuthRoute>} />
            <Route path="/signup" element={<AuthRoute><Register /></AuthRoute>} />
            <Route path="/invite/:inviteCode" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route
              path="/admin/*"
              element={
                <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
                  <h2 className="text-xl font-bold text-ink mb-2">Redirecting to Admin Portal</h2>
                  <p className="text-ink-muted text-sm mb-4">Please wait...</p>
                  <a
                    href="http://localhost:3001"
                    className="px-6 py-2.5 bg-brand text-white font-bold text-sm rounded-xl"
                  >
                    Open Admin Dashboard (Port 3001)
                  </a>
                </div>
              }
            />

            {/* Legal & Help pages — no nav */}
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/guidelines" element={<Guidelines />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/about" element={<About />} />
            <Route path="/help" element={<HelpCenter />} />
            <Route path="/help-center" element={<HelpCenter />} />
            <Route path="/support" element={<HelpCenter />} />


            {/* Stream pages — no nav, full screen */}
            <Route element={<StreamLayout />}>
              <Route path="/live/:id" element={<div className="min-h-screen bg-black" />} />
              <Route path="/stream/:id" element={<div className="min-h-screen bg-black" />} />
              <Route path="/match" element={<ProtectedRoute><Match /></ProtectedRoute>} />
              <Route path="/go-live" element={<ProtectedRoute><GoLive /></ProtectedRoute>} />
              <Route path="/official-notifications" element={<OfficialNotifications />} />
              <Route path="/notifications/official" element={<OfficialNotifications />} />
            </Route>

            {/* Main pages — with bottom nav */}
            <Route element={<MainLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/party" element={<PartyList />} />
              <Route path="/game" element={<GameHub />} />
              <Route path="/social" element={<MomentsPage />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/chats" element={<ProtectedRoute><Chats /></ProtectedRoute>} />
            </Route>

            {/* Protected pages */}
            <Route
              path="/wallet"
              element={<ProtectedRoute><Wallet /></ProtectedRoute>}
            />
            <Route
              path="/coin-valuation"
              element={<ProtectedRoute><CoinValuation /></ProtectedRoute>}
            />
            <Route
              path="/wallet/coin-valuation"
              element={<ProtectedRoute><CoinValuation /></ProtectedRoute>}
            />
            <Route
              path="/wallet/valuation"
              element={<ProtectedRoute><CoinValuation /></ProtectedRoute>}
            />
            <Route
              path="/settings"
              element={<ProtectedRoute><Settings /></ProtectedRoute>}
            />
            <Route
              path="/verification"
              element={<ProtectedRoute><VerificationCenter /></ProtectedRoute>}
            />
            <Route
              path="/moments/new"
              element={<ProtectedRoute><MomentsNew /></ProtectedRoute>}
            />
            <Route
              path="/recharge"
              element={<ProtectedRoute><Recharge /></ProtectedRoute>}
            />
            <Route
              path="/payment-settings"
              element={<ProtectedRoute><PaymentSettings /></ProtectedRoute>}
            />
            <Route
              path="/sell"
              element={<Navigate to="/profile" replace />}
            />
            <Route
              path="/withdraw"
              element={<ProtectedRoute><Withdraw /></ProtectedRoute>}
            />
            <Route
              path="/withdrawal"
              element={<ProtectedRoute><Withdraw /></ProtectedRoute>}
            />
            <Route
              path="/withdrawals"
              element={<ProtectedRoute><Withdraw /></ProtectedRoute>}
            />
            <Route
              path="/notifications"
              element={<ProtectedRoute><Notifications /></ProtectedRoute>}
            />

            {/* Money — #15 income, #20 top-up, #23 payout methods, #24 transfer */}
            <Route
              path="/income"
              element={<ProtectedRoute><Income /></ProtectedRoute>}
            />
            <Route
              path="/income/:source"
              element={<ProtectedRoute><IncomeHistory /></ProtectedRoute>}
            />
            <Route
              path="/my-agency"
              element={<ProtectedRoute><MyAgency /></ProtectedRoute>}
            />
            <Route
              path="/agency"
              element={<AgencyPage />}
            />
            <Route
              path="/agencies"
              element={<AgencyPage />}
            />
            <Route
              path="/agency/create"
              element={<ProtectedRoute><CreateAgency /></ProtectedRoute>}
            />
            <Route
              path="/agency/:id"
              element={<AgencyDetails />}
            />
            <Route
              path="/top-up"
              element={<ProtectedRoute><TopUp /></ProtectedRoute>}
            />
            <Route
              path="/withdraw-methods"
              element={<ProtectedRoute><WithdrawMethods /></ProtectedRoute>}
            />
            <Route
              path="/transfer"
              element={<ProtectedRoute><TransferPoints /></ProtectedRoute>}
            />
            <Route
              path="/transfer/history"
              element={<ProtectedRoute><TransferHistory /></ProtectedRoute>}
            />
            <Route
              path="/transactions/:id"
              element={<ProtectedRoute><TransactionDetails /></ProtectedRoute>}
            />
            <Route
              path="/transaction/:id"
              element={<ProtectedRoute><TransactionDetails /></ProtectedRoute>}
            />

            {/* #64 search · #29 me center menu */}
            <Route
              path="/search"
              element={<ProtectedRoute><SearchPage /></ProtectedRoute>}
            />
            <Route
              path="/me/center"
              element={<ProtectedRoute><MeCenter /></ProtectedRoute>}
            />

            {/* Bag / Backpack — #22, #29 */}
            <Route path="/bag" element={<ProtectedRoute><Bag /></ProtectedRoute>} />
            <Route path="/backpack" element={<ProtectedRoute><Bag /></ProtectedRoute>} />

            {/* Store — #45-#49, #51 */}
            <Route path="/store" element={<ProtectedRoute><Store /></ProtectedRoute>} />

            {/* Rankings — #28, #35-#38, #71 (board chosen via ?board=) */}
            <Route path="/rankings" element={<ProtectedRoute><Rankings /></ProtectedRoute>} />

            {/* Tasks & rewards — #30, #31, #32, #69 */}
            <Route path="/rewards" element={<ProtectedRoute><Rewards /></ProtectedRoute>} />
            <Route path="/daily-tasks" element={<ProtectedRoute><Rewards /></ProtectedRoute>} />

            {/* Level privileges — #33, #43, #55, #61 (?kind=wealth|livestream) */}
            <Route path="/levels" element={<ProtectedRoute><Levels /></ProtectedRoute>} />

            {/* Agent — #5, #34, #52, #54 */}
            <Route path="/agent" element={<ProtectedRoute><AgentDashboard /></ProtectedRoute>} />
            <Route path="/agent/invite-hosts" element={<AgentRoute><InviteHosts /></AgentRoute>} />
            <Route path="/agent/requests" element={<AgentRoute><AgentRequests /></AgentRoute>} />
            <Route path="/agent/recharge-withdraw" element={<AgentRoute><AgentRequests /></AgentRoute>} />
            <Route path="/agent-requests" element={<AgentRoute><AgentRequests /></AgentRoute>} />

            {/* Creator centers — #40, #42, #62 */}
            <Route path="/streamer-center" element={<ProtectedRoute><StreamerCenter /></ProtectedRoute>} />
            <Route path="/creator-center" element={<ProtectedRoute><CreatorCenter /></ProtectedRoute>} />
            <Route path="/host-application" element={<ProtectedRoute><HostApplicationPage /></ProtectedRoute>} />
            <Route path="/apply-host" element={<ProtectedRoute><HostApplicationPage /></ProtectedRoute>} />
            <Route path="/diamond-seller-apply" element={<ProtectedRoute><DiamondSellerApply /></ProtectedRoute>} />
            <Route path="/diamond-seller" element={<ProtectedRoute><DiamondSellerApply /></ProtectedRoute>} />

            {/* #53 achievement posters */}
            <Route path="/achievements" element={<ProtectedRoute><Achievements /></ProtectedRoute>} />

            {/* Party — #17, #18, #19, #50 */}
            <Route path="/party/:id" element={<ProtectedRoute><div className="min-h-screen bg-[#150B2E]" /></ProtectedRoute>} />
            <Route path="/room/:id" element={<ProtectedRoute><div className="min-h-screen bg-[#150B2E]" /></ProtectedRoute>} />

            {/* Referral — #26, #27, #58 */}
            <Route path="/invite" element={<ProtectedRoute><InviteFriends /></ProtectedRoute>} />
            <Route path="/referral" element={<ProtectedRoute><Referral /></ProtectedRoute>} />

            {/* Security — #6 asset password, #72 call price */}
            <Route path="/asset-password" element={<ProtectedRoute><AssetPassword /></ProtectedRoute>} />
            <Route path="/call-price" element={<ProtectedRoute><CallPrice /></ProtectedRoute>} />

            {/* Fan club & groups — #41, #59 */}
            <Route path="/fan-club" element={<ProtectedRoute><FanClub /></ProtectedRoute>} />

            {/* #63 watch history */}
            <Route path="/watch-history" element={<ProtectedRoute><WatchHistory /></ProtectedRoute>} />

            {/* Games — #66, #67, #68, #70 */}
            <Route path="/games" element={<ProtectedRoute><GamesHub /></ProtectedRoute>} />
            <Route path="/lucky-spin" element={<ProtectedRoute><LuckySpin /></ProtectedRoute>} />
            <Route path="/activities" element={<ProtectedRoute><ActivityCenter /></ProtectedRoute>} />

            {/* #57 short video feed — full-bleed, own chrome */}
            <Route path="/videos" element={<ProtectedRoute><VideoFeed /></ProtectedRoute>} />

            <Route
              path="/user/:id"
              element={<ProtectedRoute><PublicProfile /></ProtectedRoute>}
            />
            <Route
              path="/user/:id/:listType"
              element={<ProtectedRoute><FollowersList /></ProtectedRoute>}
            />

            <Route
              path="/chat/:chatId"
              element={<ProtectedRoute><ChatThread /></ProtectedRoute>}
            />
            <Route
              path="/game/aviator"
              element={<ProtectedRoute><AviatorGame /></ProtectedRoute>}
            />
            <Route
              path="/aviator"
              element={<ProtectedRoute><AviatorGame /></ProtectedRoute>}
            />
            <Route
              path="/game/teenpatti"
              element={<ProtectedRoute><TeenPattiGame /></ProtectedRoute>}
            />
            <Route
              path="/teenpatti"
              element={<ProtectedRoute><TeenPattiGame /></ProtectedRoute>}
            />
            <Route
              path="/game/roulette"
              element={
                <ProtectedRoute>
                  <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-ink-muted">Loading Roulette…</div>}>
                    <RouletteGame />
                  </Suspense>
                </ProtectedRoute>
              }
            />
            <Route
              path="/roulette"
              element={
                <ProtectedRoute>
                  <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-ink-muted">Loading Roulette…</div>}>
                    <RouletteGame />
                  </Suspense>
                </ProtectedRoute>
              }
            />

            {/* Catch-all fallback route to prevent blank / white screen on unmatched deep links */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <ToastContainer />
        </AuthListener>
      </NavigationManager>
    </BrowserRouter>
  </QueryClientProvider>
);
}
