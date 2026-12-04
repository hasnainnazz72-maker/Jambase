import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { HomeView } from './components/views/HomeView';
import { GrabView } from './components/views/GrabView';
import { TaskView } from './components/views/TaskView';
import { FinanceView } from './components/views/FinanceView';
import { MineView } from './components/views/MineView';
import { TicketDetailModal } from './components/TicketDetailModal';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { NotificationModal } from './components/NotificationModal';
import { SupportModal } from './components/mine/SupportModals';
import { LanguageSelectorModal } from './components/LanguageSelectorModal';
import { AdminPortal } from './components/admin/AdminPortal';
import { AuthModal } from './components/auth/AuthModal';
import {
  TabType,
  User,
  Ticket,
  Artist,
  Category,
  VIPTier,
  PlatformNotice,
  TicketPurchase,
  TaskItem,
  CurrencyCode,
  PlatformCurrencyConfig
} from './types';
import {
  api,
  IncomeResponse,
  FinanceResponse,
  TeamResponse,
  hasActiveMemberSession,
  setMemberSession,
  clearMemberSession
} from './services/api';
import { VIP_TIERS, ETB_VIP_TIERS, DEFAULT_CURRENCY_CONFIG } from './data/seedData';

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    return path.startsWith('/admin') || hash.startsWith('#/admin') || hash === '#admin';
  });

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [user, setUser] = useState<User | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const isAuth = localStorage.getItem('jambase_member_authenticated');
      const savedUser = localStorage.getItem('jambase_member_user');
      if (isAuth === 'true' && savedUser) {
        return JSON.parse(savedUser);
      }
    } catch {}
    return null;
  });
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [notices, setNotices] = useState<PlatformNotice[]>([]);
  const [vipTiers, setVipTiers] = useState<VIPTier[]>(VIP_TIERS);
  const [etbVipTiers, setEtbVipTiers] = useState<VIPTier[]>(ETB_VIP_TIERS);
  const [currencyConfig, setCurrencyConfig] = useState<PlatformCurrencyConfig>(DEFAULT_CURRENCY_CONFIG);
  const [purchases, setPurchases] = useState<TicketPurchase[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  const [incomeData, setIncomeData] = useState<IncomeResponse | null>(null);
  const [financeData, setFinanceData] = useState<FinanceResponse | null>(null);
  const [teamData, setTeamData] = useState<TeamResponse | null>(null);

  // Modals & player state
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [currentTrack, setCurrentTrack] = useState<Ticket | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCustomerServiceModal, setShowCustomerServiceModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Authentication & Referral Flow state
  const [showAuthModal, setShowAuthModal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    if (path.startsWith('/admin') || hash.startsWith('#/admin') || hash === '#admin') return false;
    return !hasActiveMemberSession();
  });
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

    // MANDATORY REGISTRATION: Every new visitor MUST register first (or sign in if already registered)
    if (isExplicitLogin) {
      setAuthModalMode('login');
    } else {
      setAuthModalMode('register');
    }
    setShowAuthModal(true);
  }, []);

  // Sync URL route changes and referral detection
  useEffect(() => {
    handleRoutingAndReferral();

    const handleLocationChange = () => {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      setIsAdminRoute(path.startsWith('/admin') || hash.startsWith('#/admin') || hash === '#admin');
      handleRoutingAndReferral();
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, [handleRoutingAndReferral]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleLogout = () => {
    api.logoutUser();
    setUser(null);
    showToast('Signed out successfully.');
    setAuthModalMode('login');
    setShowAuthModal(true);
  };

  // Primary data fetcher for public member site
  const loadAllData = useCallback(async () => {
    if (!hasActiveMemberSession()) {
      setUser(null);
      setShowAuthModal(true);
      return;
    }

    try {
      const userData = await api.getUser();
      if (!userData || !userData.id) {
        clearMemberSession();
        setUser(null);
        setAuthModalMode('login');
        setShowAuthModal(true);
        return;
      }

      const activeCur: CurrencyCode = userData.activeCurrency === 'ETB' ? 'ETB' : 'USD';

      const [
        ticketsData,
        artistsData,
        categoriesData,
        noticesData,
        tiersData,
        currencyCfgRes,
        purchasesData,
        tasksData,
        incomeRes,
        financeRes,
        teamRes
      ] = await Promise.all([
        api.getTickets().catch(() => []),
        api.getArtists().catch(() => []),
        api.getCategories().catch(() => []),
        api.getNotices().catch(() => []),
        api.getVIPTiers('USD').catch(() => VIP_TIERS),
        api.getCurrencyConfig().catch(() => null),
        api.getPurchases().catch(() => []),
        api.getTasks().catch(() => []),
        api.getIncome(activeCur).catch(() => null),
        api.getFinance('ALL').catch(() => null),
        api.getTeam().catch(() => null)
      ]);

      setUser(userData);
      setMemberSession(userData);
      setTickets(ticketsData || []);
      setArtists(artistsData || []);
      setCategories(categoriesData || []);
      setNotices(noticesData || []);
      setVipTiers(currencyCfgRes?.usdVipTiers?.length ? currencyCfgRes.usdVipTiers : (tiersData && tiersData.length > 0 ? tiersData : VIP_TIERS));
      if (currencyCfgRes?.etbVipTiers?.length) setEtbVipTiers(currencyCfgRes.etbVipTiers);
      if (currencyCfgRes?.config) setCurrencyConfig(currencyCfgRes.config);
      setPurchases(purchasesData || []);
      setTasks(tasksData || []);
      setIncomeData(incomeRes || null);
      setFinanceData(financeRes || null);
      setTeamData(teamRes || null);
    } catch (err: any) {
      console.error('Failed to load initial data from server', err);
      if (err?.message?.includes('User not found') || err?.message?.includes('Unauthorized') || err?.message?.includes('unauthorized')) {
        clearMemberSession();
        setUser(null);
        setAuthModalMode('login');
        setShowAuthModal(true);
      }
    }
  }, []);

  const handleSwitchCurrency = async (currency: CurrencyCode) => {
    if (!user) return;
    if ((user.activeCurrency === 'ETB' ? 'ETB' : 'USD') === currency) return;
    try {
      const res = await api.switchCurrency(currency);
      if (res.user) {
        setUser(res.user);
        setMemberSession(res.user);
      }
      showToast(
        currency === 'ETB'
          ? 'Switched workspace to Ethiopian Birr (ETB)'
          : 'Switched workspace to USD (USDT)'
      );
      loadAllData();
    } catch (err: any) {
      showToast(err?.message || 'Unable to switch currency workspace');
    }
  };

  // Block unauthorized regular members who try to navigate to admin URLs directly
  useEffect(() => {
    if (isAdminRoute && user && !user.isAdmin) {
      if (window.history.pushState) {
        window.history.pushState(null, '', '/');
      } else {
        window.location.hash = '';
      }
      setIsAdminRoute(false);
      showToast('Access Denied: Administrative portal is restricted to authorized operators.');
    }
  }, [isAdminRoute, user, showToast]);

  useEffect(() => {
    if (!isAdminRoute) {
      loadAllData();
    }
  }, [loadAllData, isAdminRoute]);

  // If visiting the dedicated private Admin route (/admin or #/admin)
  if (isAdminRoute) {
    return (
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
    );
  }

  // Compulsory registration / login gate:
  // If not visiting admin panel and not authenticated, display compulsory clean Auth screen only.
  if (!user || !hasActiveMemberSession()) {
    return (
      <div className="min-h-screen bg-[#0e0709] text-white flex flex-col justify-center items-center p-4">
        <AuthModal
          isOpen={true}
          isMandatory={true}
          onClose={() => {}}
          onSuccess={(authenticatedUser) => {
            setUser(authenticatedUser);
            setMemberSession(authenticatedUser);
            setShowAuthModal(false);
            setLockedReferralCode('');
            setIsReferralLocked(false);
            showToast(`Welcome ${authenticatedUser.username}!`);
            setCurrentTab('home');
            try {
              window.history.replaceState(null, '', '/');
            } catch (e) {}
            loadAllData();
          }}
          initialMode={authModalMode}
          initialReferralCode={lockedReferralCode}
          isReferralLocked={isReferralLocked}
        />
      </div>
    );
  }

  // Handler when a ticket is successfully purchased
  const handlePurchaseSuccess = (updatedUser: User, purchaseMsg: string) => {
    setUser(updatedUser);
    showToast(purchaseMsg);
    loadAllData();
  };

  const pendingTasksCount = (tasks || []).filter(t => t.isCompleted && !t.isClaimed).length;

  return (
    <div className="min-h-screen bg-[#0b0c10] text-neutral-100 flex justify-center selection:bg-[#DC2626] selection:text-white">
      {/* Mobile viewport wrapper (max-w-md matching real smartphone screens) */}
      <div className="w-full max-w-md min-h-screen flex flex-col relative bg-[#0d0708] border-x border-[#2d171a] shadow-2xl">
        {/* Top Header - ONLY displayed on Homepage */}
        {currentTab === 'home' && (
          <Header
            user={user}
            currentTab={currentTab}
            onOpenNotifications={() => setShowNotifications(true)}
            onOpenVIPModal={() => setCurrentTab('mine')}
            onOpenLanguageModal={() => setShowLanguageModal(true)}
            onOpenCustomerService={() => setShowCustomerServiceModal(true)}
            onSwitchCurrency={handleSwitchCurrency}
          />
        )}

        {/* Global Toast Notification */}
        {toastMessage && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-extrabold text-xs shadow-xl shadow-[#DC2626]/40 border border-[#E5A93C]/40 animate-in fade-in zoom-in-95">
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
              onSelectTicket={(ticket) => setSelectedTicket(ticket)}
              onPlayTrack={(ticket) => setCurrentTrack(ticket)}
              onNavigateTab={(tab) => setCurrentTab(tab)}
            />
          )}

          {currentTab === 'grab' && (
            <GrabView
              user={user}
              incomeData={incomeData}
              vipTiers={vipTiers}
              etbVipTiers={etbVipTiers}
              currencyConfig={currencyConfig}
              onSwitchCurrency={handleSwitchCurrency}
              onRefresh={loadAllData}
              onNavigateTab={(tab) => setCurrentTab(tab)}
            />
          )}

          {currentTab === 'task' && (
            <TaskView
              tasks={tasks}
              user={user}
              onRefresh={loadAllData}
              onNavigateTab={(tab) => setCurrentTab(tab)}
            />
          )}

          {currentTab === 'finance' && (
            <FinanceView
              financeData={financeData}
              currencyConfig={currencyConfig}
              onSwitchCurrency={handleSwitchCurrency}
              onRefresh={loadAllData}
            />
          )}

          {currentTab === 'mine' && (
            <MineView
              user={user}
              teamData={teamData}
              financeData={financeData}
              incomeData={incomeData}
              vipTiers={vipTiers}
              etbVipTiers={etbVipTiers}
              notices={notices}
              onSwitchCurrency={handleSwitchCurrency}
              onRefresh={loadAllData}
              onNavigateTab={(tab) => setCurrentTab(tab)}
              onOpenAuthModal={(mode?: 'login' | 'register') => {
                setAuthModalMode(mode || 'register');
                setShowAuthModal(true);
              }}
              onLogout={handleLogout}
            />
          )}
        </main>

        {/* Floating Mini Audio Player */}
        <AudioPlayerBar
          currentTrack={currentTrack}
          onClose={() => setCurrentTrack(null)}
        />

        {/* Bottom Navigation */}
        <BottomNav
          currentTab={currentTab}
          onChangeTab={(tab) => {
            setCurrentTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          pendingTasksCount={pendingTasksCount}
        />

        {/* Modals */}
        <TicketDetailModal
          ticket={selectedTicket}
          user={user}
          onClose={() => setSelectedTicket(null)}
          onPurchaseSuccess={handlePurchaseSuccess}
          onPlayTrack={(ticket) => setCurrentTrack(ticket)}
          onNavigateTab={(tab) => setCurrentTab(tab)}
        />

        <NotificationModal
          isOpen={showNotifications}
          onClose={() => setShowNotifications(false)}
          notices={notices}
        />

        <SupportModal
          isOpen={showCustomerServiceModal}
          onClose={() => setShowCustomerServiceModal(false)}
          type="contact"
          modalType="contact"
          notices={notices}
        />

        <LanguageSelectorModal
          isOpen={showLanguageModal}
          onClose={() => setShowLanguageModal(false)}
        />

        {/* Global Authentication & Referral Modal */}
        <AuthModal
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
            setUser(authenticatedUser);
            setMemberSession(authenticatedUser);
            setShowAuthModal(false);
            setLockedReferralCode('');
            setIsReferralLocked(false);
            showToast(`Welcome ${authenticatedUser.username}! Successfully authenticated.`);
            setCurrentTab('mine');
            try {
              window.history.replaceState(null, '', '/');
            } catch (e) {}
            loadAllData();
          }}
          initialMode={authModalMode}
          initialReferralCode={lockedReferralCode}
          isReferralLocked={isReferralLocked}
        />
      </div>
    </div>
  );
}
