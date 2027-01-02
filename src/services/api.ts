import {
  User,
  Ticket,
  Category,
  Artist,
  VIPTier,
  TicketPurchase,
  IncomeRecord,
  Transaction,
  WithdrawalRequest,
  DepositRequest,
  TaskItem,
  ReferralMember,
  PlatformNotice,
  BackupSnapshot,
  DatabaseIntegrityReport,
  AdminMemberSummary,
  AdminMemberDetail,
  AuditLogEntry,
  CurrencyCode,
  PlatformCurrencyConfig,
  TaskCommissionRecord,
  TasksDashboardResponse,
  AppReleaseInfo,
  AppUpdateCheckResponse,
  TeamRewardsDashboardResponse,
  TeamRewardMilestone,
  TeamRewardClaim,
  AdminTeamRewardsOverviewResponse
} from '../types';
import { syncServerClock } from '../utils/utcTime';

export interface IncomeWalletSnapshot {
  balance: number;
  frozenBalance: number;
  totalAssets: number;
  vipLevel: number;
  todayProfit: number;
  totalVipProfit: number;
  totalEarnedIncome: number;
  isClaimedToday: boolean;
  isIncomePaused: boolean;
  incomePauseReason?: string;
}

export interface IncomeResponse {
  user: User;
  currency?: CurrencyCode;
  records: IncomeRecord[];
  isClaimedToday?: boolean;
  isClaimedTodayUSD?: boolean;
  isClaimedTodayETB?: boolean;
  currentUtcDate?: string;
  dailyTicketStartingBalance?: number;
  dailyTicketSpent?: number;
  remainingDailyTicketBalance?: number;
  summary: {
    currency?: CurrencyCode;
    totalAssets: number;
    availableBalance: number;
    frozenAssets: number;
    todayTicketIncome: number;
    todayConcertIncome: number;
    todayFinancialIncome: number;
    totalIncome: number;
    totalVipProfit?: number;
    totalTeamCommission?: number;
    vipLevel?: number;
    recordExpenditure: number;
    concertExpenditure: number;
    financialExpenditure: number;
    isIncomePaused: boolean;
    incomePauseReason?: string;
  };
  wallets?: {
    ETB: IncomeWalletSnapshot;
    USD?: IncomeWalletSnapshot;
  };
}

export interface FinanceResponse {
  user: User;
  currencyConfig?: PlatformCurrencyConfig;
  cbeBankInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  telebirrInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  ethiopianBanks?: string[];
  transactions: Transaction[];
  withdrawals: WithdrawalRequest[];
  deposits: DepositRequest[];
}

export interface CurrencyConfigResponse {
  success: boolean;
  usdVipTiers: VIPTier[];
  etbVipTiers: VIPTier[];
  cbeBankInfo: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  telebirrInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  ethiopianBanks: string[];
  config: PlatformCurrencyConfig;
}

export interface TeamResponse {
  user: User;
  referrals: ReferralMember[];
  commissionRates: {
    tier1: number;
    tier2: number;
    tier3: number;
  };
  taskCommissionSummary?: {
    ETB: {
      total: number;
      today: number;
      levelA: number;
      levelB: number;
      levelC: number;
    };
    USD?: {
      total: number;
      today: number;
      levelA: number;
      levelB: number;
      levelC: number;
    };
    recentRecords: TaskCommissionRecord[];
  };
  summary: {
    directValidCount: number;
    directTotalCount: number;
    level2Count: number;
    level3Count: number;
    totalTeamDeposit: number;
  };
}

export interface AdminOverviewResponse {
  totalUsers: number;
  totalRegisteredMembers?: number;
  totalActiveMembers?: number;
  totalInactiveMembers?: number;
  recentRegistrations?: number;
  totalTickets: number;
  activeTickets: number;
  totalWithdrawals: number;
  pendingWithdrawals: number;
  approvedWithdrawals?: number;
  rejectedWithdrawals?: number;
  totalDeposits: number;
  pendingDeposits: number;
  approvedDeposits?: number;
  rejectedDeposits?: number;
  totalReferrals: number;
  validReferrals: number;
  totalReferralRewards?: number;
  totalReferralRewardsCount?: number;
  totalEtbTransactions?: number;
  totalPlatformBalance?: number;
  totalPlatformAssets?: number;
  totalUsdBalance?: number;
  totalUsdAssets?: number;
  totalEtbBalance?: number;
  totalEtbAssets?: number;
  currencyConfig?: PlatformCurrencyConfig;
  cbeBankInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  telebirrInfo?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    minDeposit: number;
    isConfigured?: boolean;
  };
  withdrawalsList: WithdrawalRequest[];
  depositsList: DepositRequest[];
  referralsList: ReferralMember[];
  ticketsList: Ticket[];
  recentAuditLogs?: AuditLogEntry[];
}

let adminAuthToken: string = (typeof window !== 'undefined' && sessionStorage.getItem('jambase_admin_token')) || '';

export const setAdminToken = (token: string) => {
  adminAuthToken = token;
  if (typeof window !== 'undefined') {
    if (token) {
      sessionStorage.setItem('jambase_admin_token', token);
    } else {
      sessionStorage.removeItem('jambase_admin_token');
    }
  }
};

export const getAdminToken = () => adminAuthToken;

let memberUserId: string = (typeof window !== 'undefined' && localStorage.getItem('jambase_member_user_id')) || '';
let memberAuthToken: string = (typeof window !== 'undefined' && localStorage.getItem('jambase_member_token')) || '';
let sessionEpoch: number = 0;
let activeMemberAbortController: AbortController | null = typeof AbortController !== 'undefined' ? new AbortController() : null;

const MEMBER_STORAGE_KEY_PREFIXES = ['jambase_member_', 'mng_member_', 'mng_user_'];
const LEGACY_AUTH_COOKIES = [
  'mng_token',
  'mng_session',
  'mng_member_token',
  'jambase_member_token',
  'jambase_member_user_id',
  'jambase_session',
  'token',
  'session',
  'auth_token'
];

export const getSessionEpoch = () => sessionEpoch;

const resetMemberAbortController = () => {
  if (activeMemberAbortController) {
    try {
      activeMemberAbortController.abort();
    } catch {}
  }
  activeMemberAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
};

export const getMemberRequestSignal = (): AbortSignal | undefined => activeMemberAbortController?.signal;

const clearBrowserAuthCookies = () => {
  if (typeof document === 'undefined') return;
  try {
    const cookieNames = new Set<string>(LEGACY_AUTH_COOKIES);
    const existing = document.cookie ? document.cookie.split(';') : [];
    for (const part of existing) {
      const name = part.split('=')[0]?.trim();
      if (name && /token|session|auth|member|user|jambase|mng/i.test(name)) {
        cookieNames.add(name);
      }
    }
    const hostname = window.location.hostname;
    for (const name of cookieNames) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; SameSite=Lax`;
      if (hostname && hostname.includes('.')) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; domain=.${hostname}; SameSite=Lax`;
      }
    }
  } catch {}
};

const clearAllMemberStorage = () => {
  if (typeof window === 'undefined') return;
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key) continue;
        if (MEMBER_STORAGE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        store.removeItem(key);
      }
    } catch {}
  }
};

const persistMemberToken = (token: string) => {
  memberAuthToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        localStorage.setItem('jambase_member_token', token);
      } else {
        localStorage.removeItem('jambase_member_token');
      }
    } catch {}
  }
};

const persistMemberUserId = (userId: string) => {
  memberUserId = userId;
  if (typeof window !== 'undefined') {
    try {
      if (userId) {
        localStorage.setItem('jambase_member_user_id', userId);
      } else {
        localStorage.removeItem('jambase_member_user_id');
      }
    } catch {}
  }
};

export const setMemberToken = (token: string) => persistMemberToken(token);

export const getMemberToken = () => {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('jambase_member_token') || '';
      if (stored !== memberAuthToken) {
        memberAuthToken = stored;
      }
    } catch {}
  }
  return memberAuthToken;
};

export const setMemberUserId = (userId: string) => persistMemberUserId(userId);

export const getMemberUserId = () => {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('jambase_member_user_id') || '';
      if (stored !== memberUserId) {
        memberUserId = stored;
      }
    } catch {}
  }
  return memberUserId;
};

/**
 * Persists an authenticated user session to localStorage.
 * NEVER reuses a previous account's token when switching users.
 */
export const setMemberSession = (user: User, token?: string) => {
  if (!user || !user.id) return;
  const currentUid = getMemberUserId();
  const isAccountSwitch = Boolean(currentUid && currentUid !== user.id);

  if (token) {
    // Explicit fresh authentication (login/register): wipe any prior user state and start a new epoch
    sessionEpoch += 1;
    resetMemberAbortController();
    clearAllMemberStorage();
    clearBrowserAuthCookies();
    persistMemberUserId(user.id);
    persistMemberToken(token);
  } else {
    // Metadata refresh only: strictly refuse to switch users or reuse another user's token
    if (!currentUid || isAccountSwitch) return;
    const existingToken = getMemberToken();
    if (!existingToken) return;
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('jambase_member_authenticated', 'true');
      localStorage.setItem('jambase_member_username', user.username || '');
      const sanitized: any = { ...user };
      delete sanitized.password;
      delete sanitized.passwordHint;
      localStorage.setItem('jambase_member_user', JSON.stringify(sanitized));
      // Clear pending referral code once registration/login completes so it cannot overwrite existing user
      localStorage.removeItem('jambase_locked_referral');
    } catch {}
  }
};

/**
 * Checks synchronously whether a valid active user session (userId + real token) is present on this device.
 */
export const hasActiveMemberSession = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const isAuth = localStorage.getItem('jambase_member_authenticated');
    if (isAuth !== 'true') return false;
    const uid = localStorage.getItem('jambase_member_user_id') || '';
    const token = localStorage.getItem('jambase_member_token') || '';
    return Boolean(uid.trim().length > 0 && token.trim().length > 0);
  } catch {
    return false;
  }
};

/**
 * Clears all active member session data, revokes in-flight requests, bumps epoch, and clears cookies.
 */
export const clearMemberSession = () => {
  sessionEpoch += 1;
  resetMemberAbortController();
  memberUserId = '';
  memberAuthToken = '';
  clearAllMemberStorage();
  clearBrowserAuthCookies();
};

const getUserHeaders = (extra: Record<string, string> = {}) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra
  };
  const uid = getMemberUserId();
  const token = getMemberToken();
  if (uid && token) {
    headers['X-User-Id'] = uid;
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

const getAdminHeaders = (extra: Record<string, string> = {}) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra
  };
  const token = getAdminToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-Admin-Token'] = token;
  }
  return headers;
};

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 20000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Please check your internet connection and try again.');
    }
    throw new Error(err?.message || 'Network error. Please check your internet connection and try again.');
  } finally {
    window.clearTimeout(timer);
  }
}

async function safeJson<T = any>(res: Response, defaultErrMsg = 'Request failed'): Promise<T> {
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    if (!res.ok) {
      if (res.status === 413) {
        throw new Error('Payment slip image exceeds maximum allowed limit (64MB). Please select a compressed image or smaller photo.');
      }
      throw new Error(`Server returned HTTP ${res.status}: ${res.statusText || 'Error'}`);
    }
    throw new Error('Server returned an invalid non-JSON response');
  }
  if (!res.ok) {
    throw new Error(data.error || data.message || defaultErrMsg);
  }
  return data as T;
}

export const api = {
  // Admin Token helpers
  getAdminToken: () => getAdminToken(),
  setAdminToken: (token: string) => setAdminToken(token),

  // Admin Auth APIs
  async adminLogin(credentials: { username: string; password: string }): Promise<{ success: boolean; token: string; message: string; admin: any }> {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Admin login failed');
    if (data.token) {
      setAdminToken(data.token);
    }
    return data;
  },

  async adminVerify(): Promise<{ success: boolean; authenticated: boolean; username: string }> {
    const res = await fetch('/api/admin/verify', {
      headers: getAdminHeaders()
    });
    if (!res.ok) throw new Error('Admin unauthorized');
    return res.json();
  },

  async adminLogout(): Promise<{ success: boolean }> {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: getAdminHeaders()
      });
    } catch {}
    setAdminToken('');
    return { success: true };
  },

  async getUser(): Promise<User> {
    const res = await fetch('/api/user', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) {
      let message = `Failed to fetch user (${res.status})`;
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {}
      const err: any = new Error(message);
      err.status = res.status;
      throw err;
    }
    return res.json();
  },

  async getVIPTiers(currency?: CurrencyCode): Promise<VIPTier[]> {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    const res = await fetch(`/api/vip-tiers${query}`);
    if (!res.ok) throw new Error('Failed to fetch VIP tiers');
    return res.json();
  },

  async getCurrencyConfig(): Promise<CurrencyConfigResponse> {
    const res = await fetch('/api/currency-config');
    if (!res.ok) throw new Error('Failed to fetch currency configuration');
    return res.json();
  },

  async getBootstrap(): Promise<{
    tickets: Ticket[];
    categories: Category[];
    artists: Artist[];
    notices: PlatformNotice[];
    etbVipTiers: VIPTier[];
    config: PlatformCurrencyConfig;
    cbeBankInfo?: CurrencyConfigResponse['cbeBankInfo'];
    telebirrInfo?: CurrencyConfigResponse['telebirrInfo'];
    ethiopianBanks?: string[];
  }> {
    try {
      const res = await fetch('/api/bootstrap');
      if (res.ok) {
        const data = await res.json();
        if (data && data.success) {
          syncServerClock(data.serverUtcMs ?? data.serverUtc ?? data.serverTime);
          try {
            localStorage.setItem(
              'mng_public_bootstrap_v1',
              JSON.stringify({
                ts: Date.now(),
                tickets: data.tickets || [],
                categories: data.categories || [],
                artists: data.artists || [],
                notices: data.notices || [],
                etbVipTiers: data.etbVipTiers || [],
                config: data.config || null,
                cbeBankInfo: data.cbeBankInfo || null,
                telebirrInfo: data.telebirrInfo || null,
                ethiopianBanks: data.ethiopianBanks || []
              })
            );
          } catch {}
          return data;
        }
      }
    } catch {}

    // Fallback to individual endpoints if server is older
    const [tickets, artists, categories, notices, currencyCfg] = await Promise.all([
      api.getTickets().catch(() => []),
      api.getArtists().catch(() => []),
      api.getCategories().catch(() => []),
      api.getNotices().catch(() => []),
      api.getCurrencyConfig().catch(() => null)
    ]);
    return {
      tickets,
      artists,
      categories,
      notices,
      etbVipTiers: currencyCfg?.etbVipTiers || [],
      config: currencyCfg?.config as PlatformCurrencyConfig,
      cbeBankInfo: currencyCfg?.cbeBankInfo,
      telebirrInfo: currencyCfg?.telebirrInfo,
      ethiopianBanks: currencyCfg?.ethiopianBanks
    };
  },

  getCachedBootstrap(): {
    tickets: Ticket[];
    categories: Category[];
    artists: Artist[];
    notices: PlatformNotice[];
    etbVipTiers: VIPTier[];
    config: PlatformCurrencyConfig | null;
  } | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('mng_public_bootstrap_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        artists: Array.isArray(parsed.artists) ? parsed.artists : [],
        notices: Array.isArray(parsed.notices) ? parsed.notices : [],
        etbVipTiers: Array.isArray(parsed.etbVipTiers) ? parsed.etbVipTiers : [],
        config: parsed.config || null
      };
    } catch {
      return null;
    }
  },

  async getTickets(category?: string, search?: string): Promise<Ticket[]> {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (search) params.append('search', search);
    const res = await fetch(`/api/tickets?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch tickets');
    return res.json();
  },

  async getCategories(): Promise<Category[]> {
    const res = await fetch('/api/categories');
    if (!res.ok) throw new Error('Failed to fetch categories');
    return res.json();
  },

  async getArtists(): Promise<Artist[]> {
    const res = await fetch('/api/artists');
    if (!res.ok) throw new Error('Failed to fetch artists');
    return res.json();
  },

  async getNotices(): Promise<PlatformNotice[]> {
    const res = await fetch('/api/notices');
    if (!res.ok) throw new Error('Failed to fetch notices');
    return res.json();
  },

  async purchaseTicket(ticketId: string, quantity: number): Promise<{ success: boolean; message: string; purchase: TicketPurchase; newBalance: number; totalAssets: number }> {
    const res = await fetch('/api/tickets/purchase', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ticketId, quantity })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Purchase failed');
    return data;
  },

  async getPurchases(): Promise<TicketPurchase[]> {
    const res = await fetch('/api/purchases', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch purchases');
    return res.json();
  },

  async getIncome(currency?: CurrencyCode): Promise<IncomeResponse> {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    const res = await fetch(`/api/income${query}`, {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch income summary');
    return res.json();
  },

  async getLedgerBreakdown(currency?: CurrencyCode): Promise<any> {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    const res = await fetch(`/api/ledger/breakdown${query}`, {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch ledger breakdown');
    return res.json();
  },

  async calculateDailyIncome(currency?: CurrencyCode): Promise<{ success: boolean; message: string; record: IncomeRecord; user: User }> {
    const res = await fetch('/api/income/claim-daily-vip', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency: currency || 'ETB' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim daily profit');
    return data;
  },

  async grab(currency?: CurrencyCode | string): Promise<{ success: boolean; message: string; totalCredited: number; totalProfit: number; currency?: string; baseBalance: number; appliedRate: number; vipLevel: number; newBalance: number; user: User }> {
    const res = await fetch('/api/grab', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency: currency || 'ETB' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to execute Grab');
    return data;
  },

  async switchCurrency(_currency?: CurrencyCode | string): Promise<{ success: boolean; activeCurrency: CurrencyCode; user: User }> {
    const res = await fetch('/api/user/currency', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency: 'ETB' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to switch currency');
    return data;
  },

  async claimDailyVipIncome(currency?: CurrencyCode | string): Promise<{ success: boolean; message: string; totalCredited: number; totalProfit: number; currency?: string; baseBalance: number; appliedRate: number; vipLevel: number; newBalance: number; user: User }> {
    const res = await fetch('/api/grab', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency: currency || 'ETB' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim daily VIP income');
    return data;
  },

  async claimDailyTicketProfit(currency?: CurrencyCode | string): Promise<{ success: boolean; message: string; totalCredited: number; totalProfit: number; baseBalance?: number; totalPrincipal?: number; user: User }> {
    const res = await fetch('/api/income/claim-daily-vip', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency: currency || 'ETB' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim daily profit');
    return data;
  },

  async settleTickets(): Promise<{ success: boolean; settled: boolean; user: User; purchases: TicketPurchase[] }> {
    const res = await fetch('/api/tickets/settle', {
      method: 'POST',
      headers: getUserHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to settle tickets');
    return data;
  },

  async getTelegramSupport(): Promise<{ success: boolean; telegram: { username: string; link: string; channelUsername: string; channelLink: string } }> {
    const res = await fetch('/api/support/telegram');
    if (!res.ok) throw new Error('Failed to fetch support info');
    return res.json();
  },

  async getFinance(currency?: CurrencyCode | 'ALL'): Promise<FinanceResponse> {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    const res = await fetch(`/api/finance${query}`, {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch finance data');
    return res.json();
  },

  async deposit(params: {
    amount: number;
    referenceNumber: string;
    paymentSlipUrl: string;
    depositDate?: string;
    currency?: CurrencyCode | string;
    network?: string;
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
    txHash?: string;
  } | number, networkOrRef?: string, txHashOrSlip?: string): Promise<{ success: boolean; message: string; deposit: DepositRequest; user: User }> {
    let payload: any;
    if (typeof params === 'object') {
      payload = params;
    } else {
      payload = {
        amount: params,
        referenceNumber: networkOrRef || '',
        paymentSlipUrl: txHashOrSlip || ''
      };
    }
    const res = await fetchWithTimeout('/api/finance/deposit', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    }, 25000);
    return await safeJson(res, 'Deposit failed');
  },

  async uploadPaymentSlip(dataUrl: string, filename?: string): Promise<{ success: boolean; url: string; message: string }> {
    const res = await fetch('/api/upload/payment-slip', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        dataUrl,
        filename: filename || 'payment_slip.jpg'
      })
    });
    return await safeJson(res, 'Payment slip upload failed');
  },

  async withdraw(params: {
    amount: number;
    currency?: CurrencyCode | string;
    payoutMethod?: 'BANK' | 'CRYPTO';
    network?: string;
    walletAddress?: string;
    bankName?: string;
    accountHolder?: string;
    accountNumber?: string;
  } | number, walletOrBank?: string, networkOrHolder?: string): Promise<{ success: boolean; message: string; withdrawal: WithdrawalRequest; user: User }> {
    let payload: any;
    if (typeof params === 'object') {
      payload = params;
    } else {
      payload = {
        amount: params,
        bankName: networkOrHolder || 'Commercial Bank of Ethiopia (CBE)',
        accountHolder: 'Member',
        accountNumber: walletOrBank || ''
      };
    }
    const res = await fetchWithTimeout('/api/finance/withdraw', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    }, 20000);
    return await safeJson(res, 'Withdrawal failed');
  },

  async getTeam(): Promise<TeamResponse> {
    const res = await fetch('/api/team', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch team data');
    return res.json();
  },

  async getTaskCommissions(currency?: CurrencyCode): Promise<{
    success: boolean;
    rates: { A: number; B: number; C: number };
    summary: Record<CurrencyCode, {
      currency: CurrencyCode;
      totalEarned: number;
      todayEarned: number;
      totalCount: number;
      levels: {
        A: { rate: number; count: number; total: number };
        B: { rate: number; count: number; total: number };
        C: { rate: number; count: number; total: number };
      };
    }>;
    records: TaskCommissionRecord[];
  }> {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    const res = await fetch(`/api/task-commissions${query}`, {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch task commission ledger');
    return res.json();
  },

  async getTasks(): Promise<TaskItem[]> {
    const res = await fetch('/api/tasks', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch tasks');
    return res.json();
  },

  async getTasksDashboard(): Promise<TasksDashboardResponse> {
    const res = await fetch('/api/tasks/dashboard', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    if (!res.ok) throw new Error('Failed to fetch referral reward dashboard');
    return res.json();
  },

  async claimTask(taskId: string): Promise<{ success: boolean; message: string; task: TaskItem; user: User; rewardAmount?: number; currency?: CurrencyCode }> {
    const res = await fetch('/api/tasks/claim', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ taskId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Claim task failed');
    return data;
  },

  async getTeamRewardsDashboard(): Promise<TeamRewardsDashboardResponse> {
    const res = await fetch('/api/team-rewards/dashboard', {
      headers: getUserHeaders(),
      cache: 'no-store',
      signal: getMemberRequestSignal()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch team achievement rewards');
    syncServerClock(data?.serverUtcMs ?? data?.serverUtc);
    return data;
  },

  async claimTeamReward(milestoneId: string): Promise<TeamRewardsDashboardResponse & { message: string; status: 'claimed' | 'pending'; claim: TeamRewardClaim }> {
    const res = await fetchWithTimeout('/api/team-rewards/claim', {
      method: 'POST',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ milestoneId })
    }, 20000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to claim team reward');
    return data;
  },

  async getAdminTeamRewards(): Promise<AdminTeamRewardsOverviewResponse> {
    const res = await fetch('/api/admin/team-rewards', {
      headers: getAdminHeaders(),
      cache: 'no-store'
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch admin team rewards');
    syncServerClock(data?.serverUtcMs ?? data?.serverUtc);
    return data;
  },

  async updateAdminTeamRewardMilestones(milestones: TeamRewardMilestone[]): Promise<{ success: boolean; message: string; milestones: TeamRewardMilestone[] }> {
    const res = await fetch('/api/admin/team-rewards/milestones', {
      method: 'PUT',
      headers: getAdminHeaders(),
      body: JSON.stringify({ milestones })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save milestone configuration');
    return data;
  },

  async resetAdminTeamRewardMilestones(): Promise<{ success: boolean; message: string; milestones: TeamRewardMilestone[] }> {
    const res = await fetch('/api/admin/team-rewards/milestones/reset', {
      method: 'POST',
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to reset milestones');
    return data;
  },

  async processAdminTeamRewardClaim(claimId: string, action: 'Approve' | 'Reject', rejectReason?: string): Promise<{ success: boolean; message: string; claim: TeamRewardClaim }> {
    const res = await fetch(`/api/admin/team-rewards/claims/${encodeURIComponent(claimId)}/action`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ action, rejectReason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process team reward claim');
    return data;
  },

  async setAdminTeamRewardEligibility(userId: string, eligible: boolean, reason?: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`/api/admin/team-rewards/eligibility/${encodeURIComponent(userId)}`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ eligible, reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update member eligibility');
    return data;
  },

  // Admin APIs
  async getAdminOverview(): Promise<AdminOverviewResponse> {
    const res = await fetch('/api/admin/overview', {
      headers: getAdminHeaders()
    });
    if (!res.ok) throw new Error('Failed to fetch admin overview');
    const data = await res.json();
    syncServerClock(data?.serverUtcMs ?? data?.serverUtc ?? data?.serverTime);
    return data;
  },

  async processWithdrawal(id: string, action: 'Approve' | 'Reject' | 'Complete', rejectReason?: string, adminNotes?: string) {
    const res = await fetch(`/api/admin/withdrawals/${id}/action`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ action, rejectReason, adminNotes })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process withdrawal');
    return data;
  },

  async processDeposit(id: string, action: 'Approve' | 'Reject', rejectReason?: string, adminNotes?: string) {
    const res = await fetch(`/api/admin/deposits/${id}/action`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ action, rejectReason, adminNotes })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process recharge request');
    return data;
  },

  async getAdminDeposits(): Promise<{ success: boolean; deposits: DepositRequest[]; summary: { total: number; pending: number; approved: number; rejected: number } }> {
    const res = await fetch('/api/admin/deposits', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch deposit requests');
    return data;
  },

  async getAdminWithdrawals(): Promise<{ success: boolean; withdrawals: WithdrawalRequest[]; summary: { total: number; pending: number; approved: number; rejected: number } }> {
    const res = await fetch('/api/admin/withdrawals', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch withdrawal requests');
    return data;
  },
  async getAdminAuditLogs(limit: number = 100): Promise<{ success: boolean; logs: AuditLogEntry[] }> {
    const res = await fetch(`/api/admin/audit-logs?limit=${limit}`, {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch audit logs');
    return data;
  },

  async toggleReferralValid(id: string, reason?: string) {
    const res = await fetch(`/api/admin/referrals/${id}/toggle-valid`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update referral status');
    return data;
  },

  async createTicket(ticketData: Partial<Ticket>) {
    const res = await fetch('/api/admin/tickets', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(ticketData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create ticket');
    return data;
  },

  async updateTicket(id: string, ticketData: Partial<Ticket>) {
    const res = await fetch(`/api/admin/tickets/${id}`, {
      method: 'PUT',
      headers: getAdminHeaders(),
      body: JSON.stringify(ticketData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update ticket');
    return data;
  },

  async deleteTicket(id: string) {
    const res = await fetch(`/api/admin/tickets/${id}`, {
      method: 'DELETE',
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete ticket');
    return data;
  },

  async createCategory(name: string) {
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create category');
    return data;
  },

  async updateAnnouncement(title: string, content?: string) {
    const res = await fetch('/api/admin/notices', {
      method: 'PUT',
      headers: getAdminHeaders(),
      body: JSON.stringify({ title, content })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update announcement');
    return data;
  },

  async updateAdminTelegram(username: string, channelUsername?: string) {
    const res = await fetch('/api/admin/telegram', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ username, channelUsername })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update telegram support');
    return data;
  },

  async updateProfile(profileData: Partial<User>) {
    const res = await fetch('/api/user/profile', {
      method: 'PUT',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(profileData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update profile');
    return data;
  },

  async updateSecurity(securityData: { autoCompound?: boolean }) {
    const res = await fetch('/api/user/security', {
      method: 'PUT',
      headers: getUserHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(securityData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update security');
    return data;
  },

  async claimAttendance(): Promise<{ success: boolean; message: string; rewardAmount: number; attendanceStreak: number; user: User }> {
    const res = await fetch('/api/welfare/attendance', {
      method: 'POST',
      headers: getUserHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to claim daily attendance');
    return data;
  },

  async registerUser(regData: { username: string; countryCode: string; phone: string; password: string; referralCode?: string; preferredCurrency?: CurrencyCode }): Promise<{ success: boolean; message: string; user: User; token?: string }> {
    const priorToken = getMemberToken();
    clearMemberSession();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (priorToken) headers['Authorization'] = `Bearer ${priorToken}`;
    const res = await fetchWithTimeout('/api/auth/register', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(regData)
    }, 20000);
    const data = await safeJson(res, 'Registration failed');
    if (data.user?.id && data.token) {
      setMemberSession(data.user, data.token);
    } else {
      throw new Error('Registration did not return a valid session token.');
    }
    return data;
  },

  async loginUser(loginData: { username: string; password: string }): Promise<{ success: boolean; message: string; user: User; token?: string }> {
    const priorToken = getMemberToken();
    clearMemberSession();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (priorToken) headers['Authorization'] = `Bearer ${priorToken}`;
    const res = await fetchWithTimeout('/api/auth/login', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(loginData)
    }, 15000);
    const data = await safeJson(res, 'Invalid username or password. Please check your credentials and try again.');
    if (data.user?.id && data.token) {
      setMemberSession(data.user, data.token);
    } else {
      throw new Error('Login did not return a valid session token.');
    }
    return data;
  },

  async verifyMemberSession(): Promise<{ authenticated: boolean; user: User | null }> {
    if (!hasActiveMemberSession()) {
      return { authenticated: false, user: null };
    }
    const reqEpoch = getSessionEpoch();
    const reqUserId = getMemberUserId();
    try {
      const res = await fetch('/api/auth/session', {
        headers: getUserHeaders(),
        cache: 'no-store',
        signal: getMemberRequestSignal()
      });
      if (reqEpoch !== getSessionEpoch() || reqUserId !== getMemberUserId()) {
        return { authenticated: false, user: null };
      }
      if (!res.ok) {
        clearMemberSession();
        return { authenticated: false, user: null };
      }
      const data = await res.json();
      if (reqEpoch !== getSessionEpoch() || reqUserId !== getMemberUserId()) {
        return { authenticated: false, user: null };
      }
      if (data.authenticated && data.user && data.user.id === reqUserId) {
        setMemberSession(data.user);
        return { authenticated: true, user: data.user };
      } else {
        clearMemberSession();
        return { authenticated: false, user: null };
      }
    } catch {
      return { authenticated: false, user: null };
    }
  },

  logoutUser() {
    const tokenToRevoke = getMemberToken();
    clearMemberSession();
    if (typeof fetch !== 'undefined') {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (tokenToRevoke) {
        headers['Authorization'] = `Bearer ${tokenToRevoke}`;
      }
      try {
        void fetch('/api/auth/logout', {
          method: 'POST',
          headers,
          cache: 'no-store',
          keepalive: true
        }).catch(() => {});
      } catch {}
    }
  },

  // VIP Data Protection & Disaster Recovery APIs
  async getBackups(): Promise<{ success: boolean; backups: BackupSnapshot[]; count: number }> {
    const res = await fetch('/api/admin/backups', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch backups');
    return data;
  },

  async createBackup(reason?: string): Promise<{ success: boolean; snapshot: BackupSnapshot; message: string }> {
    const res = await fetch('/api/admin/backups/create', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create backup snapshot');
    return data;
  },

  async restoreBackup(snapshotId: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch('/api/admin/backups/restore', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ snapshotId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to restore database from backup');
    return data;
  },

  async getDatabaseIntegrity(): Promise<DatabaseIntegrityReport> {
    const res = await fetch('/api/admin/backups/verify-integrity', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to run integrity audit');
    return data;
  },

  async exportDatabase(): Promise<any> {
    const res = await fetch('/api/admin/backups/export', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to export database');
    return data;
  },

  async importDatabase(importedData: any): Promise<{ success: boolean; message: string }> {
    const res = await fetch('/api/admin/backups/import', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify({ data: importedData })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to import database backup');
    return data;
  },

  async getDeploymentVerification(): Promise<{
    success: boolean;
    manifest: any;
    report: any;
  }> {
    const res = await fetch('/api/admin/system/deploy-verification', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch deployment verification status');
    return data;
  },

  async runDeploymentVerification(): Promise<{
    success: boolean;
    manifest: any;
    report: any;
    message: string;
  }> {
    const res = await fetch('/api/admin/system/deploy-verification/run', {
      method: 'POST',
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to run deployment verification');
    return data;
  },

  // ==========================================
  // MEMBER MANAGEMENT ADMIN APIs
  // ==========================================

  async getAdminMembers(): Promise<{ success: boolean; summary: AdminMemberSummary; members: User[] }> {
    const res = await fetch('/api/admin/members', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch members list');
    return data;
  },

  async getAdminMemberDetail(userId: string): Promise<AdminMemberDetail> {
    const res = await fetch(`/api/admin/members/${userId}`, {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch member details');
    return data;
  },

  async adjustMemberBalance(
    userId: string,
    params: { action: 'add' | 'deduct'; amount: number; currency?: CurrencyCode; reason?: string; type?: string; adminOperator?: string }
  ): Promise<{ success: boolean; message: string; user: User; transaction: Transaction }> {
    const res = await fetch(`/api/admin/members/${userId}/balance`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to adjust member balance');
    return data;
  },

  async resetMemberPassword(
    userId: string,
    params: { newPassword: string; adminReason?: string }
  ): Promise<{ success: boolean; message: string; newPassword: string; user: User }> {
    const res = await fetch(`/api/admin/members/${userId}/reset-password`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to reset member password');
    return data;
  },

  async updateMemberStatus(
    userId: string,
    params: {
      status?: 'active' | 'suspended' | 'frozen';
      isIncomePaused?: boolean;
      incomePauseReason?: string;
      isEtbIncomePaused?: boolean;
      etbIncomePauseReason?: string;
      vipLevel?: number;
      etbVipLevel?: number;
      customVipOverride?: boolean;
      etbCustomVipOverride?: boolean;
      activeCurrency?: CurrencyCode;
      walletAddress?: string;
      phone?: string;
      adminNotes?: string;
    }
  ): Promise<{ success: boolean; message: string; user: User }> {
    const res = await fetch(`/api/admin/members/${userId}/status`, {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update member status');
    return data;
  },

  async createAdminMember(memberData: {
    username: string;
    email?: string;
    phone?: string;
    password?: string;
    initialBalance?: number;
    currency?: CurrencyCode;
    vipLevel?: number;
    etbVipLevel?: number;
    walletAddress?: string;
    referralCode?: string;
    referredBy?: string;
    adminNotes?: string;
  }): Promise<{ success: boolean; message: string; user: User; generatedPassword?: string }> {
    const res = await fetch('/api/admin/members/create', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(memberData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create member');
    return data;
  },

  async getAdminTaskCommissions(): Promise<{
    success: boolean;
    rates: { A: number; B: number; C: number };
    totals: { totalRecords: number; usdTotal: number; etbTotal: number };
    records: TaskCommissionRecord[];
  }> {
    const res = await fetch('/api/admin/task-commissions', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch admin task commissions');
    return data;
  },

  async distributeTeamCommission(params: {
    userId: string;
    memberUsername?: string;
    yieldAmount: number;
    currency?: CurrencyCode;
  }): Promise<{ success: boolean; message: string; user: User }> {
    const res = await fetch('/api/admin/distribute-team-commission', {
      method: 'POST',
      headers: getAdminHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to distribute team commission');
    return data;
  },

  async getAdminCurrencyConfig(): Promise<{
    success: boolean;
    config: PlatformCurrencyConfig;
    cbeBankInfo: { bankName: string; accountNumber: string; accountHolder: string; minDeposit: number };
    telebirrInfo?: { bankName: string; accountNumber: string; accountHolder: string; minDeposit: number };
    etbVipTiers: VIPTier[];
    usdVipTiers: VIPTier[];
  }> {
    const res = await fetch('/api/admin/currency-config', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to fetch admin currency settings');
    return data;
  },

  async updateAdminCurrencyConfig(config: Partial<PlatformCurrencyConfig>): Promise<{
    success: boolean;
    message: string;
    config: PlatformCurrencyConfig;
  }> {
    const res = await fetch('/api/admin/currency-config', {
      method: 'PUT',
      headers: getAdminHeaders(),
      body: JSON.stringify(config)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save currency settings');
    return data;
  },

  async getAdminEtbReport(): Promise<{
    success: boolean;
    generatedAt: string;
    config: PlatformCurrencyConfig;
    cbeBankInfo: { bankName: string; accountNumber: string; accountHolder: string; minDeposit: number };
    telebirrInfo?: { bankName: string; accountNumber: string; accountHolder: string; minDeposit: number };
    totals: {
      totalEtbAvailable: number;
      totalEtbFrozen: number;
      totalEtbAssets: number;
      activeEtbMembers: number;
      approvedDepositsCount: number;
      approvedDepositsAmount: number;
      pendingDepositsCount: number;
      pendingDepositsAmount: number;
      approvedWithdrawalsCount: number;
      approvedWithdrawalsAmount: number;
      pendingWithdrawalsCount: number;
      pendingWithdrawalsAmount: number;
      bankWithdrawalsCount: number;
      cryptoWithdrawalsCount: number;
      etbVipProfitsTotal: number;
      etbTeamCommissionsTotal: number;
    };
    etbVipDistribution: Record<string, number>;
    recentEtbDeposits: DepositRequest[];
    recentEtbWithdrawals: WithdrawalRequest[];
    recentEtbTransactions: Transaction[];
  }> {
    const res = await fetch('/api/admin/reports/etb', {
      headers: getAdminHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load ETB financial report');
    return data;
  },

  // ==========================================
  // ANDROID APK DISTRIBUTION & AUTO-UPDATE APIs
  // ==========================================
  async getAppRelease(): Promise<AppReleaseInfo> {
    const res = await fetch('/api/app/release', { cache: 'no-store' });
    const data = await safeJson(res, 'Failed to load Android app release info');
    return data as AppReleaseInfo;
  },

  async checkAppUpdate(versionCode: number): Promise<AppUpdateCheckResponse> {
    const res = await fetch(`/api/app/check-update?versionCode=${encodeURIComponent(String(versionCode))}`, {
      cache: 'no-store'
    });
    const data = await safeJson(res, 'Failed to check for app updates');
    return data as AppUpdateCheckResponse;
  },

  async uploadAdminApkRelease(params: {
    file: File;
    versionName: string;
    versionCode: number;
    minAndroidVersion?: string;
    releaseNotes: string[];
  }): Promise<{ success: boolean; message: string; release: AppReleaseInfo }> {
    const token = getAdminToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/vnd.android.package-archive',
      'X-APK-Version': params.versionName.trim(),
      'X-APK-Version-Code': String(params.versionCode),
      'X-APK-Min-Android': (params.minAndroidVersion || 'Android 8.0+').trim(),
      'X-APK-Notes': params.releaseNotes.map(n => n.trim()).filter(Boolean).join('||')
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['X-Admin-Token'] = token;
    }

    const res = await fetch('/api/admin/app/release-binary', {
      method: 'POST',
      headers,
      body: params.file
    });
    return await safeJson(res, 'Failed to upload Android APK release');
  },

  async deleteAdminApkRelease(): Promise<{ success: boolean; message: string; release: AppReleaseInfo }> {
    const res = await fetch('/api/admin/app/release', {
      method: 'DELETE',
      headers: getAdminHeaders()
    });
    return await safeJson(res, 'Failed to remove Android APK release');
  }
};
