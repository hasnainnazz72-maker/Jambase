import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { HomeView } from './components/views/HomeView';
import { OfflineIndicator } from './components/OfflineIndicator';

const GrabView = lazy(() => import('./components/views/GrabView').then((m) => ({ default: m.GrabView })));
const TaskView = lazy(() => import('./components/views/TaskView').then((m) => ({ default: m.TaskView })));
const FinanceView = lazy(() => import('./components/views/FinanceView').then((m) => ({ default: m.FinanceView })));
const MineView = lazy(() => import('./components/views/MineView').then((m) => ({ default: m.MineView })));
const TicketDetailModal = lazy(() => import('./components/TicketDetailModal').then((m) => ({ default: m.TicketDetailModal })));
const AudioPlayerBar = lazy(() => import('./components/AudioPlayerBar').then((m) => ({ default: m.AudioPlayerBar })));
const NotificationModal = lazy(() => import('./components/NotificationModal').then((m) => ({ default: m.NotificationModal })));
const SupportModal = lazy(() => import('./components/mine/SupportModals').then((m) => ({ default: m.SupportModal })));
const LanguageSelectorModal = lazy(() => import('./components/LanguageSelectorModal').then((m) => ({ default: m.LanguageSelectorModal })));
const AdminPortal = lazy(() => import('./components/admin/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const AuthModal = lazy(() => import('./components/auth/AuthModal').then((m) => ({ default: m.AuthModal })));
const DownloadAppView = lazy(() => import('./components/views/DownloadAppView').then((m) => ({ default: m.DownloadAppView })));

const ViewFallback = () => (
  <div className="flex items-center justify-center py-16">
    <div className="w-7 h-7 rounded-full border-2 border-[#D8B268]/25 border-t-[#D8B268] animate-spin" />
  </div>
);
import {
  TabType,
  User,
  Ticket,
  Artist,
  Category,
  VIPTier,
  PlatformNotice,
  TaskItem,
  PlatformCurrencyConfig
} from './types';
import {
  api,
  IncomeResponse,
  FinanceResponse,
  TeamResponse,
  hasActiveMemberSession,
  setMemberSession,
  clearMemberSession,
  getSessionEpoch,
  getMemberUserId
} from './services/api';
import { ETB_VIP_TIERS, DEFAULT_CURRENCY_CONFIG } from './data/seedData';

function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const hash = window.location.hash.toLowerCase();
  return (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    hash === '#admin' ||
    hash === '#/admin' ||
    hash.startsWith('#/admin/') ||
    hash.startsWith('#admin/') ||
    hash.startsWith('#/admin?')
  );
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminLocation());

  const [isDownloadRoute, setIsDownloadRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    return path.startsWith('/download') || hash.startsWith('#/download') || hash === '#download';
  });

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [user, setUser] = useState<User | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      if (!hasActiveMemberSession()) return null;
      const storedUid = getMemberUserId();
      const savedUser = localStorage.getItem('jambase_member_user');
      if (storedUid && savedUser) {
        const parsed = JSON.parse(savedUser);
        if (parsed && parsed.id === storedUid) {
          return parsed;
        }
      }
    } catch {}
    return null;
  });
  const cachedBootstrap = useMemo(() => api.getCachedBootstrap(), []);
  const [tickets, setTickets] = useState<Ticket[]>(() => cachedBootstrap?.tickets || []);
  const [artists, setArtists] = useState<Artist[]>(() => cachedBootstrap?.artists || []);
  const [categories, setCategories] = useState<Category[]>(() => cachedBootstrap?.categories || []);
  const [notices, setNotices] = useState<PlatformNotice[]>(() => cachedBootstrap?.notices || []);
  const [etbVipTiers, setEtbVipTiers] = useState<VIPTier[]>(() =>
    cachedBootstrap?.etbVipTiers?.length ? cachedBootstrap.etbVipTiers : ETB_VIP_TIERS
  );
  const [currencyConfig, setCurrencyConfig] = useState<PlatformCurrencyConfig>(
    () => cachedBootstrap?.config || DEFAULT_CURRENCY_CONFIG
  );
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  const [incomeData, setIncomeData] = useState<IncomeResponse | null>(null);
  const [financeData, setFinanceData] = useState<FinanceResponse | null>(null);
  const [teamData, setTeamData] = useState<TeamResponse | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const currentTabRef = useRef<TabType>('home');
  currentTabRef.current = currentTab;

  // Modals & player state
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [currentTrack, setCurrentTrack] = useState<Ticket | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCustomerServiceModal, setShowCustomerServiceModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Authentication & Referral Flow state
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('register');
  const [lockedReferralCode, setLockedReferralCode] = useState<string>('');
  const [isReferralLocked, setIsReferralLocked] = useState<boolean>(false);

  // Check and process referral link and authentication state
  const handleRoutingAndReferral = useCallback(() => {
    if (typeof window === 'undefined') return;

    // Detect referral query parameter from window.location.search or hash
    let refParam: string | null = null;
    const searchParams = new URLSearchParams(window.location.search);
    refParam = searchParams.get('ref') || searchParams.get('invite') || searchParams.get('r');

    if (!refParam && window.location.hash) {
      const qIdx = window.location.hash.indexOf('?');
      if (qIdx !== -1) {
        const hashParams = new URLSearchParams(window.location.hash.substring(qIdx + 1));
        refParam = hashParams.get('ref') || hashParams.get('invite') || hashParams.get('r');
      }
    }

    if (isAdminLocation()) {
      setShowAuthModal(false);
      return;
    }

    const pathname = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const isExplicitRegister = pathname === '/register' || hash.startsWith('#/register') || hash === '#register';
    const isExplicitLogin = pathname === '/login' || hash.startsWith('#/login') || hash === '#login';

    if (refParam && refParam.trim()) {
      const cleanRef = refParam.trim().toUpperCase();
      try {
        localStorage.setItem('jambase_locked_referral', cleanRef);
      } catch (e) {}
      setLockedReferralCode(cleanRef);
      setIsReferralLocked(true);
    } else {
      let savedRef = '';
      try {
        savedRef = localStorage.getItem('jambase_locked_referral') || '';
      } catch (e) {}
      if (savedRef && savedRef.trim()) {
        setLockedReferralCode(savedRef.trim().toUpperCase());
        setIsReferralLocked(true);
      }
    }

    // Check existing valid authentication session FIRST
    const isAuthenticated = hasActiveMemberSession();

    if (isAuthenticated) {
      setShowAuthModal(false);

      // Clean referral query param from address bar so it doesn't linger or re-trigger
      if (refParam || isExplicitRegister || isExplicitLogin) {
        try {
          const cleanPath = (isExplicitRegister || isExplicitLogin) ? '/' : window.location.pathname;
          let cleanHash = window.location.hash;
          if (cleanHash.includes('?')) {
            cleanHash = cleanHash.split('?')[0];
          }
          if (isExplicitRegister || isExplicitLogin) {
            cleanHash = '';
          }
          window.history.replaceState(null, '', cleanPath + cleanHash);
        } catch (e) {}
      }
      return;
    }

    // Show auth overlay automatically only on explicit /login, /register, or referral invite links
    if (isExplicitLogin) {
      setAuthModalMode('login');
      setShowAuthModal(true);
    } else if (isExplicitRegister || refParam) {
      setAuthModalMode('register');
      setShowAuthModal(true);
    }
  }, []);

  // Sync URL route changes and referral detection
  useEffect(() => {
    handleRoutingAndReferral();

    const handleLocationChange = () => {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      setIsAdminRoute(isAdminLocation());
      setIsDownloadRoute(path.startsWith('/download') || hash.startsWith('#/download') || hash === '#download');
      handleRoutingAndReferral();
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, [handleRoutingAndReferral]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const resetMemberUiState = useCallback((resetTab: boolean = true) => {
    setUser(null);
    setTasks([]);
    setIncomeData(null);
    setFinanceData(null);
    setTeamData(null);
    setSelectedTicket(null);
    setCurrentTrack(null);
    setShowNotifications(false);
    setShowCustomerServiceModal(false);
    if (resetTab) {
      setCurrentTab('home');
      currentTabRef.current = 'home';
    }
  }, []);

  const handleLogout = useCallback(() => {
    api.logoutUser();
    resetMemberUiState(true);
    try {
      window.history.replaceState(null, '', '/');
    } catch {}
    showToast('Signed out successfully.');
    setAuthModalMode('login');
    setShowAuthModal(true);
  }, [resetMemberUiState, showToast]);

  const loadTabPrivateData = useCallback(async (tab: TabType, force: boolean = false) => {
    if (!hasActiveMemberSession()) return;
    const reqEpoch = getSessionEpoch();
    const reqUserId = getMemberUserId();
    const isStale = () =>
      reqEpoch !== getSessionEpoch() ||
      reqUserId !== getMemberUserId() ||
      !hasActiveMemberSession();

    try {
      if (tab === 'grab') {
        if (force || !incomeData) {
          const res = await api.getIncome('ETB').catch(() => null);
          if (res && !isStale()) setIncomeData(res);
        }
      } else if (tab === 'finance') {
        if (force || !financeData) {
          const res = await api.getFinance('ETB').catch(() => null);
          if (res && !isStale()) setFinanceData(res);
        }
      } else if (tab === 'mine') {
        const tasksToRun: Promise<void>[] = [];
        if (force || !incomeData) {
          tasksToRun.push(
            api.getIncome('ETB')
              .then((r) => { if (!isStale()) setIncomeData(r); })
              .catch(() => {})
          );
        }
        if (force || !financeData) {
          tasksToRun.push(
            api.getFinance('ETB')
              .then((r) => { if (!isStale()) setFinanceData(r); })
              .catch(() => {})
          );
        }
        if (force || !teamData) {
          tasksToRun.push(
            api.getTeam()
              .then((r) => { if (!isStale()) setTeamData(r); })
              .catch(() => {})
          );
        }
        if (tasksToRun.length > 0) await Promise.all(tasksToRun);
      } else if (tab === 'task') {
        const tasksRes = await api.getTasks().catch(() => null);
        if (tasksRes && !isStale()) setTasks(tasksRes);
      }
    } catch {}
  }, [incomeData, financeData, teamData]);

  const handleNavigateTab = useCallback((tab: TabType) => {
    if (tab !== 'home' && !hasActiveMemberSession()) {
      setAuthModalMode('login');
      setShowAuthModal(true);
      return;
    }
    setCurrentTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (tab !== 'home') {
      void loadTabPrivateData(tab, false);
    }
  }, [loadTabPrivateData]);

  const handleOpenDownloadApp = useCallback(() => {
    if (window.history.pushState) {
      window.history.pushState(null, '', '/download');
    } else {
      window.location.hash = '#/download';
    }
    setIsDownloadRoute(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Primary data fetcher: 1 batched public bootstrap call + lightweight active-tab member refresh
  const loadAllData = useCallback(async (forceTabRefresh: boolean = true) => {
    const reqEpoch = getSessionEpoch();
    const reqUserId = getMemberUserId();
    const isStaleMember = () =>
      reqEpoch !== getSessionEpoch() ||
      reqUserId !== getMemberUserId() ||
      !hasActiveMemberSession();

    try {
      const bootstrapPromise = api.getBootstrap();

      if (!hasActiveMemberSession() || !reqUserId) {
        const boot = await bootstrapPromise;
        setTickets(boot.tickets || []);
        setArtists(boot.artists || []);
        setCategories(boot.categories || []);
        setNotices(boot.notices || []);
        if (boot.etbVipTiers?.length) setEtbVipTiers(boot.etbVipTiers);
        if (boot.config) setCurrencyConfig(boot.config);
        if (!hasActiveMemberSession()) {
          resetMemberUiState(false);
        }
        return;
      }

      const [boot, userData, tasksData] = await Promise.all([
        bootstrapPromise,
        api.getUser(),
        api.getTasks().catch(() => [])
      ]);

      setTickets(boot.tickets || []);
      setArtists(boot.artists || []);
      setCategories(boot.categories || []);
      setNotices(boot.notices || []);
      if (boot.etbVipTiers?.length) setEtbVipTiers(boot.etbVipTiers);
      if (boot.config) setCurrencyConfig(boot.config);

      // Ignore stale responses if the user logged out or switched accounts while this request was in flight
      if (isStaleMember()) return;

      if (!userData || !userData.id || userData.id !== reqUserId) {
        clearMemberSession();
        resetMemberUiState(true);
        return;
      }

      setUser(userData);
      setMemberSession(userData);
      setTasks(tasksData || []);

      // Refresh only the currently active private tab instead of hammering every endpoint on startup
      const activeTab = currentTabRef.current;
      if (activeTab !== 'home' && forceTabRefresh) {
        await loadTabPrivateData(activeTab, true);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || isStaleMember()) {
        return;
      }
      const isAuthError =
        err?.status === 401 ||
        err?.status === 404 ||
        err?.message?.includes('User not found') ||
        err?.message?.includes('Unauthorized') ||
        err?.message?.includes('unauthorized');
      if (isAuthError) {
        clearMemberSession();
        resetMemberUiState(true);
        return;
      }
      console.error('Failed to load initial data from server', err);
    }
  }, [loadTabPrivateData, resetMemberUiState]);

  // Keep session strictly synced across tabs and mobile browser Back/Forward cache (bfcache)
  useEffect(() => {
    const syncSessionState = () => {
      if (isAdminLocation()) return;
      if (!hasActiveMemberSession()) {
        resetMemberUiState(true);
        return;
      }
      const currentUid = getMemberUserId();
      setUser((prev) => {
        if (prev && prev.id !== currentUid) {
          setTasks([]);
          setIncomeData(null);
          setFinanceData(null);
          setTeamData(null);
          return null;
        }
        return prev;
      });
      void loadAllData(true);
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith('jambase_member_') || event.key.startsWith('mng_member_')) {
        syncSessionState();
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        syncSessionState();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [loadAllData, resetMemberUiState]);

  // Admin routes (/admin, #/admin) always render AdminPortal directly.
  // Admin authentication is strictly enforced server-side via POST /api/admin/login and Bearer admin tokens,
  // completely independent of any member session cached in the browser.

  useEffect(() => {
    if (!isAdminRoute) {
      loadAllData();
    }
  }, [loadAllData, isAdminRoute]);

  // Handler when a ticket is successfully purchased
  const handlePurchaseSuccess = useCallback((updatedUser: User, purchaseMsg: string) => {
    setUser(updatedUser);
    showToast(purchaseMsg);
    loadAllData();
  }, [showToast, loadAllData]);

  const handleSelectTicket = useCallback((ticket: Ticket) => setSelectedTicket(ticket), []);
  const handlePlayTrack = useCallback((ticket: Ticket) => setCurrentTrack(ticket), []);
  const handleOpenNotifications = useCallback(() => setShowNotifications(true), []);
  const handleOpenVIPModal = useCallback(() => handleNavigateTab('mine'), [handleNavigateTab]);
  const handleOpenLanguageModal = useCallback(() => setShowLanguageModal(true), []);
  const handleOpenCustomerService = useCallback(() => setShowCustomerServiceModal(true), []);
  const handleOpenAuthModal = useCallback((mode?: 'login' | 'register') => {
    setAuthModalMode(mode || 'register');
    setShowAuthModal(true);
  }, []);

  const pendingTasksCount = useMemo(
    () => (tasks || []).filter((t) => t.isCompleted && !t.isClaimed).length,
    [tasks]
  );

  // If visiting the dedicated private Admin route (/admin or #/admin)
  if (isAdminRoute) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#07080b] flex items-center justify-center"><ViewFallback /></div>}>
        <AdminPortal
          onBackToWebsite={() => {
            if (window.history.pushState) {
              window.history.pushState(null, '', '/');
            } else {
              window.location.hash = '';
            }
            setIsAdminRoute(false);
            loadAllData();
          }}
        />
      </Suspense>
    );
  }

  // If visiting the official Android App Download route (/download or #/download)
  if (isDownloadRoute) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#07080b] flex items-center justify-center"><ViewFallback /></div>}>
        <DownloadAppView
          onBack={() => {
            if (window.history.pushState) {
              window.history.pushState(null, '', '/');
            } else {
              window.location.hash = '';
            }
            setIsDownloadRoute(false);
            loadAllData();
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#050609] text-[#F7F3EA] flex justify-center selection:bg-[#D8B268] selection:text-[#090A0E]">
      {/* Mobile-first VIP container */}
      <div className="w-full max-w-md min-h-screen flex flex-col relative bg-[#080a0f] border-x border-white/[0.06] shadow-[0_0_80px_rgba(0,0,0,0.9)]">
        <OfflineIndicator />
        {/* Top Header - ONLY displayed on Homepage */}
        {currentTab === 'home' && (
          <Header
            user={user}
            currentTab={currentTab}
            onOpenNotifications={handleOpenNotifications}
            onOpenVIPModal={handleOpenVIPModal}
            onOpenLanguageModal={handleOpenLanguageModal}
            onOpenCustomerService={handleOpenCustomerService}
            onOpenAuthModal={handleOpenAuthModal}
          />
        )}

        {/* Global Toast Notification */}
        {toastMessage && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full mng-gold-surface font-bold text-xs shadow-[0_12px_28px_rgba(0,0,0,0.65)] border border-[#F8E5B6]/60 animate-in fade-in zoom-in-95 whitespace-nowrap">
            {toastMessage}
          </div>
        )}

        {/* Main Dynamic View Outlet */}
        <main className={`flex-1 px-4 ${currentTab === 'home' ? 'pt-3' : 'pt-5'}`}>
          {currentTab === 'home' && (
            <HomeView
              tickets={tickets}
              artists={artists}
              categories={categories}
              notices={notices}
              user={user}
              onSelectTicket={handleSelectTicket}
              onPlayTrack={handlePlayTrack}
              onNavigateTab={handleNavigateTab}
              onOpenDownloadApp={handleOpenDownloadApp}
            />
          )}

          {currentTab !== 'home' && (
            <Suspense fallback={<ViewFallback />}>
              {currentTab === 'grab' && (
                <GrabView
                  user={user}
                  incomeData={incomeData}
                  etbVipTiers={etbVipTiers}
                  currencyConfig={currencyConfig}
                  onRefresh={loadAllData}
                  onNavigateTab={handleNavigateTab}
                />
              )}

              {currentTab === 'task' && (
                <TaskView
                  tasks={tasks}
                  user={user}
                  onRefresh={loadAllData}
                  onNavigateTab={handleNavigateTab}
                />
              )}

              {currentTab === 'finance' && (
                <FinanceView
                  financeData={financeData}
                  currencyConfig={currencyConfig}
                  onRefresh={loadAllData}
                />
              )}

              {currentTab === 'mine' && (
                <MineView
                  user={user}
                  teamData={teamData}
                  financeData={financeData}
                  incomeData={incomeData}
                  etbVipTiers={etbVipTiers}
                  notices={notices}
                  onRefresh={loadAllData}
                  onNavigateTab={handleNavigateTab}
                  onOpenDownloadApp={handleOpenDownloadApp}
                  onOpenAuthModal={handleOpenAuthModal}
                  onLogout={handleLogout}
                />
              )}
            </Suspense>
          )}
        </main>

        {/* Floating Mini Audio Player (lazy-loaded only when playing) */}
        {currentTrack && (
          <Suspense fallback={null}>
            <AudioPlayerBar
              currentTrack={currentTrack}
              onClose={() => setCurrentTrack(null)}
            />
          </Suspense>
        )}

        {/* Bottom Navigation */}
        <BottomNav
          currentTab={currentTab}
          onChangeTab={handleNavigateTab}
          pendingTasksCount={pendingTasksCount}
        />

        {/* Lazy-loaded Modals (mounted only when opened) */}
        <Suspense fallback={null}>
          {selectedTicket && (
            <TicketDetailModal
              ticket={selectedTicket}
              user={user}
              onClose={() => setSelectedTicket(null)}
              onPurchaseSuccess={handlePurchaseSuccess}
              onPlayTrack={handlePlayTrack}
              onNavigateTab={handleNavigateTab}
            />
          )}

          {showNotifications && (
            <NotificationModal
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              notices={notices}
            />
          )}

          {showCustomerServiceModal && (
            <SupportModal
              isOpen={showCustomerServiceModal}
              onClose={() => setShowCustomerServiceModal(false)}
              type="contact"
              modalType="contact"
              notices={notices}
            />
          )}

          {showLanguageModal && (
            <LanguageSelectorModal
              isOpen={showLanguageModal}
              onClose={() => setShowLanguageModal(false)}
            />
          )}

          {showAuthModal && (
            <AuthModal
              key={`${authModalMode}-${user?.id || 'guest'}`}
              isOpen={showAuthModal}
              onClose={() => {
                setShowAuthModal(false);
                try {
                  if (window.location.pathname.toLowerCase() === '/register' || window.location.hash.toLowerCase().includes('register')) {
                    window.history.replaceState(null, '', '/');
                  }
                } catch (e) {}
              }}
              onSuccess={(authenticatedUser) => {
                // Wipe all previous account UI state before displaying the newly authenticated member
                setTasks([]);
                setIncomeData(null);
                setFinanceData(null);
                setTeamData(null);
                setSelectedTicket(null);
                setCurrentTrack(null);
                setShowNotifications(false);
                setShowCustomerServiceModal(false);
                setUser(authenticatedUser);
                setShowAuthModal(false);
                setLockedReferralCode('');
                setIsReferralLocked(false);
                showToast(`Welcome ${authenticatedUser.username}! Successfully authenticated.`);
                currentTabRef.current = 'mine';
                setCurrentTab('mine');
                try {
                  window.history.replaceState(null, '', '/');
                } catch (e) {}
                void loadAllData(true);
              }}
              initialMode={authModalMode}
              initialReferralCode={lockedReferralCode}
              isReferralLocked={isReferralLocked}
            />
          )}
        </Suspense>
      </div>
    </div>
  );
}
