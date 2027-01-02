export type TabType = 'home' | 'task' | 'grab' | 'finance' | 'mine';

export type CurrencyCode = 'ETB';

export interface PlatformCurrencyConfig {
  etbMinDeposit: number;
  etbMinWithdrawal: number;
  etbWithdrawalFeeRate: number;
  etbCryptoWithdrawEnabled: boolean;
  etbToUsdRate: number;
  usdMinDeposit: number;
  usdMinWithdrawal: number;
  usdWithdrawalFeeRate: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface VIPTier {
  level: number;
  name: string;
  minBalance: number;
  maxBalance: number;
  minDirectMembers: number;
  dailyRate: number; // e.g. 0.02 for 2.0%
  description: string;
  color: string;
  badge: string;
}

export interface User {
  id: string;
  username: string;
  email: string;
  avatar: string;
  phone?: string;
  walletAddress?: string;
  network?: string; // 'TRC20' | 'BEP20'
  
  // Pure USD/USDT Balances & Metrics
  usdBalance?: number; // Available balance in USD (USDT)
  usdFrozenBalance?: number; // Frozen balance in USD (USDT)
  usdTotalAssets?: number;
  activeCurrency?: CurrencyCode | string; // User's selected active workspace currency ('USD' | 'ETB')

  // Active currency mirror fields (mirrors activeCurrency for UI convenience; server always writes explicit usd*/etb* fields)
  balance: number;
  frozenBalance: number;
  totalAssets: number;

  vipLevel: number;
  referralCode: string;
  referredBy?: string;
  inviterId?: string;
  password?: string;
  status?: 'active' | 'suspended' | 'frozen';
  validDirectMembersCount: number;
  totalTeamMembersCount: number;
  totalTeamDeposit: number;
  isIncomePaused: boolean;
  incomePauseReason?: string;
  autoCompound: boolean;
  totalEarnedIncome: number;
  totalVipProfit?: number; // All-time accumulated VIP profit (active currency)
  totalTeamCommission?: number; // All-time accumulated team commission (active currency)
  todayVipProfit?: number; // Today's VIP profit (active currency)
  todayTeamCommission?: number; // Today's team commission (active currency)
  todayTicketIncome: number;
  todayConcertIncome: number;
  todayFinancialIncome: number;

  // Historical USD Accumulators (Strict System A - USD)
  usdTotalEarnedIncome?: number;
  usdTotalVipProfit?: number;
  usdTotalTeamCommission?: number;
  usdTotalTaskCommission?: number;
  usdTotalDeposit?: number;
  usdTotalWithdrawal?: number;
  todayUsdProfit?: number;
  todayUsdTeamCommission?: number;
  todayUsdTaskCommission?: number;
  lastProfitClaimDate_USD?: string;

  // Strict System B - Ethiopian Birr (ETB) Wallet, VIP & Accumulators
  etbBalance?: number;
  etbFrozenBalance?: number;
  etbTotalAssets?: number;
  etbVipLevel?: number;
  etbCustomVipOverride?: boolean;
  isEtbIncomePaused?: boolean;
  etbIncomePauseReason?: string;
  etbTotalDeposit?: number;
  etbTotalWithdrawal?: number;
  etbTotalEarnedIncome?: number;
  etbTotalVipProfit?: number;
  etbTotalTeamCommission?: number;
  etbTotalTaskCommission?: number;
  todayEtbProfit?: number;
  todayEtbTeamCommission?: number;
  todayEtbTaskCommission?: number;
  lastProfitClaimDate_ETB?: string;

  totalTaskCommission?: number;
  todayTaskCommission?: number;

  totalDeposit?: number;
  totalWithdrawal?: number;
  totalPurchases?: number;
  recordExpenditure: number;
  concertExpenditure: number;
  financialExpenditure: number;
  lastIncomeCalculatedAt?: string;
  lastAttendanceClaimDate?: string;
  lastProfitClaimDate?: string;
  lastDailyIncomeDate?: string;
  lastLoginAt?: string;
  lastActiveAt?: string;
  passwordHint?: string;
  adminNotes?: string;
  claimedTaskIds?: string[];
  attendanceStreak?: number;
  dailyTicketDate?: string; // Current UTC date for ticket cycle e.g. "2026-08-31"
  dailyTicketStartingBalance?: number; // Starting available balance quota for current UTC day e.g. 300.00
  dailyTicketSpent?: number; // Total ticket amount purchased on current UTC day e.g. 10.00 -> 30.00
  createdAt: string;
  isAdmin?: boolean;
  customVipOverride?: boolean;
}

export interface Ticket {
  id: string;
  name: string;
  artist: string;
  category: string;
  price: number;
  voucherQty: number;
  image: string;
  audioPreviewUrl?: string;
  description: string;
  eventDate: string;
  venue: string;
  location: string;
  vipRequired: number; // 0 for any, 1, 2, 3, etc.
  purchaseLimit: number;
  maxQuantity: number;
  soldCount: number;
  isActive: boolean;
  isPopular?: boolean;
  isFeatured?: boolean;
  dailyYieldEst?: number; // Estimated daily ticket return rate
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  iconName?: string;
  isActive: boolean;
}

export interface Artist {
  id: string;
  name: string;
  genre: string;
  avatar: string;
  followers: string;
  bio: string;
}

export interface TicketPurchase {
  id: string;
  userId: string;
  ticketId: string;
  ticketName: string;
  artist: string;
  image: string;
  unitPrice: number;
  quantity: number;
  totalAmount: number;
  vipLevelAtPurchase: number;
  vipRateAtPurchase?: number;
  profitAmount?: number;
  frozenUntil?: string;
  settledAt?: string;
  createdAt: string;
  status: 'frozen' | 'active' | 'completed' | 'expired';
}

export interface IncomeRecord {
  id: string;
  userId: string;
  ticketName: string;
  categoryType: 'ticket' | 'vip_profit' | 'team_commission' | 'task_commission' | 'concert' | 'financial' | 'task_reward';
  previousBalance: number;
  incomeAmount: number;
  currency?: 'ETB' | 'USD';
  vipLevel: number;
  dailyRate: number; // VIP profit rate or commission rate (e.g. 0.025 for 2.5%, 0.16 for 16%)
  newBalance: number;
  timestamp: string; // UTC ISO string
  status: 'credited' | 'pending' | 'paused';
  transactionId: string;
  commissionTier?: 1 | 2 | 3;
  taskLevel?: 'A' | 'B' | 'C';
  sourceTaskKey?: string;
  sourceMemberName?: string;
  sourceMemberId?: string;
  notes?: string;
}

export type TransactionType =
  | 'deposit'
  | 'withdrawal'
  | 'ticket_purchase'
  | 'daily_income'
  | 'vip_profit'
  | 'referral_commission'
  | 'team_commission'
  | 'task_commission'
  | 'task_reward';

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  category?: 'vip_profit' | 'team_commission' | 'task_commission' | 'deposit' | 'withdrawal' | 'ticket_purchase' | 'task_reward' | 'admin_credit' | 'admin_debit';
  amount: number;
  currency?: 'ETB' | 'USD';
  fee?: number;
  status: 'pending' | 'completed' | 'rejected' | 'failed';
  title: string;
  description: string;
  vipLevel?: number;
  appliedRate?: number;
  commissionTier?: 1 | 2 | 3;
  taskLevel?: 'A' | 'B' | 'C';
  sourceTaskKey?: string;
  sourceMemberName?: string;
  network?: string;
  txHash?: string;
  adminAction?: 'credit' | 'debit' | 'adjustment' | 'bonus' | 'status_change';
  adminReason?: string;
  adminOperator?: string;
  actionType?: string;
  previousBalance?: number;
  newBalance?: number;
  createdAt: string;
}

export interface TaskCommissionRecord {
  id: string;
  taskKey: string;
  idempotencyKey: string;
  taskType: 'grab_daily_usd' | 'grab_daily_etb' | 'eligible_task';
  taskTitle: string;
  sourceUserId: string;
  sourceUsername: string;
  uplineUserId: string;
  uplineUsername: string;
  level: 'A' | 'B' | 'C';
  tier: 1 | 2 | 3;
  rate: 0.16 | 0.08 | 0.04;
  taskProfitAmount: number;
  commissionAmount: number;
  currency: CurrencyCode;
  previousBalance: number;
  newBalance: number;
  transactionId: string;
  incomeRecordId: string;
  status: 'credited';
  utcDate: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  performedBy: string;
  targetType: 'user' | 'deposit' | 'withdrawal' | 'transaction' | 'system';
  targetId: string;
  details: string;
  metadata?: Record<string, any>;
}

export interface AdminMemberSummary {
  totalRegistered: number;
  totalActive: number;
  totalInactive?: number;
  recentRegistrations?: number;
  totalSuspended: number;
  totalFrozen: number;
  totalIncomePaused: number;
  totalPlatformBalance: number;
  totalPlatformFrozen: number;
  totalPlatformAssets: number;
  totalUsdBalance?: number;
  totalUsdFrozen?: number;
  totalUsdAssets?: number;
  totalEtbBalance?: number;
  totalEtbFrozen?: number;
  totalEtbAssets?: number;
  usdActiveMembers?: number;
  etbActiveMembers?: number;
  vipDistribution: {
    vip1: number;
    vip2: number;
    vip3: number;
    vip4: number;
    vip5: number;
    vip6: number;
  };
  etbVipDistribution?: {
    vip1: number;
    vip2: number;
    vip3: number;
    vip4: number;
    vip5: number;
  };
}

export interface AdminMemberDetail {
  user: User;
  transactions: Transaction[];
  incomeRecords: IncomeRecord[];
  taskCommissions?: TaskCommissionRecord[];
  purchases: TicketPurchase[];
  referrals: ReferralMember[];
  withdrawals: WithdrawalRequest[];
  deposits: DepositRequest[];
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  username: string;
  userEmail?: string;
  userPhone?: string;
  userBalanceAtRequest?: number;
  currentUserBalance?: number;
  amount: number;
  currency?: 'USD' | string;
  fee: number; // 5% service fee
  netAmount: number;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  walletAddress?: string;
  network?: string;
  payoutMethod?: 'BANK' | 'CRYPTO';
  conversionRateUsed?: number;
  usdEquivalentAmount?: number;
  status: 'Pending' | 'Approved' | 'Completed' | 'Rejected' | 'Cancelled';
  createdAt: string;
  processedAt?: string;
  approvedBy?: string;
  rejectedBy?: string;
  rejectReason?: string;
  adminNotes?: string;
  txId: string;
  txHash?: string;
}

export interface DepositRequest {
  id: string;
  userId: string;
  username: string;
  userEmail?: string;
  userPhone?: string;
  userBalanceAtRequest?: number;
  currentUserBalance?: number;
  amount: number;
  currency?: 'ETB' | 'USD';
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  paymentSlipUrl?: string;
  referenceNumber?: string;
  depositDate?: string;
  network?: string;
  walletAddress?: string;
  txHash?: string;
  txUid?: string;
  status: 'Pending' | 'Approved' | 'Completed' | 'Rejected' | 'Cancelled';
  createdAt: string;
  processedAt?: string;
  approvedBy?: string;
  rejectedBy?: string;
  rejectReason?: string;
  adminNotes?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  rewardAmount: number;
  rewardType: 'balance' | 'voucher' | 'exp';
  progress: number;
  maxProgress: number;
  isCompleted: boolean;
  isClaimed: boolean;
  icon: string;
  category: 'daily' | 'growth' | 'vip';
  currency?: CurrencyCode;
  status?: 'pending' | 'completed' | 'claimed';
  remainingMembers?: number;
}

export interface TaskReferralSummary {
  totalDirectReferrals: number;
  verifiedDirectReferrals: number;
  pendingDirectReferrals: number;
  currentMilestoneTarget: number;
  currentMilestoneReward: number;
  currentProgressPercent: number;
  nextMilestoneTarget: number | null;
  nextMilestoneReward: number | null;
  remainingMembersForNextReward: number;
  availableRewardsEtb: number;
  claimedRewardsEtb: number;
  totalPossibleRewardsEtb: number;
  completedMilestonesCount: number;
  claimedMilestonesCount: number;
  totalMilestonesCount: number;
  currency: 'ETB';
}

export interface TasksDashboardResponse {
  success: boolean;
  currency: 'ETB';
  tasks: TaskItem[];
  summary: TaskReferralSummary;
  user?: User;
}

export interface ReferralMember {
  id: string;
  userId?: string;
  uplineId?: string;
  username: string;
  email: string;
  avatar: string;
  registeredAt: string;
  totalDeposit: number;
  totalPurchases: number;
  balance: number;
  isValid: boolean; // qualifying criteria met: registered via link, active account, deposit/purchase >= $30, not fake
  disqualifiedReason?: string;
  level: 1 | 2 | 3;
}

export interface PlatformNotice {
  id: string;
  title: string;
  content: string;
  date: string;
  type: 'info' | 'reward' | 'upgrade' | 'system';
}

export interface BackupSnapshot {
  id: string;
  filename: string;
  createdAt: string;
  type: 'automatic' | 'manual' | 'pre_restore_safety' | 'pre_migration';
  reason: string;
  fileSizeBytes: number;
  checksum: string;
  metadata: {
    totalUsers: number;
    totalBalances: number;
    totalFrozenBalances: number;
    totalEtbBalances?: number;
    totalEtbFrozenBalances?: number;
    totalTransactions: number;
    totalTickets: number;
    totalPurchases: number;
    totalIncomeRecords: number;
    totalWithdrawals: number;
    totalDeposits: number;
    totalReferrals: number;
  };
}

export interface DatabaseIntegrityReport {
  timestamp: string;
  status: 'healthy' | 'warning' | 'critical';
  totalUsers: number;
  totalBalances: number;
  totalFrozen: number;
  totalAssets: number;
  totalEtbBalances?: number;
  totalEtbFrozen?: number;
  totalEtbAssets?: number;
  transactionCount: number;
  purchaseCount: number;
  withdrawalCount: number;
  depositCount: number;
  referralCount: number;
  ticketCount: number;
  integrityChecks: {
    name: string;
    passed: boolean;
    details: string;
  }[];
  lastBackupTime?: string;
  backupCount: number;
}

export interface AppReleaseInfo {
  available: boolean;
  status: 'ready' | 'awaiting_signed_apk';
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  fileName: string | null;
  fileSizeBytes: number;
  sha256: string | null;
  releaseDate: string | null;
  releaseNotes: string[];
  minAndroidVersion: string;
  signed: boolean;
  downloadCount: number;
  downloadUrl: string | null;
  absoluteDownloadUrl: string | null;
  uploadedAt?: string | null;
  uploadedBy?: string | null;
  message?: string;
}

export interface AppUpdateCheckResponse {
  success: boolean;
  updateAvailable: boolean;
  currentVersionCode: number;
  latestRelease: AppReleaseInfo;
}

export type TeamRewardStatus = 'LOCKED' | 'AVAILABLE' | 'PENDING' | 'CLAIMED';

export interface TeamRewardMilestone {
  id: string;
  order: number;
  title: string;
  requiredMembers: number;
  rewardAmount: number;
  enabled: boolean;
  requiresApproval?: boolean;
  updatedAt?: string;
}

export interface TeamRewardMilestoneView extends TeamRewardMilestone {
  status: TeamRewardStatus;
  progressMembers: number;
  remainingMembers: number;
  progressPercent: number;
  claimId?: string;
  claimedAt?: string;
  transactionId?: string;
  rejectReason?: string;
}

export interface TeamRewardClaim {
  id: string;
  userId: string;
  username: string;
  milestoneId: string;
  milestoneTitle: string;
  requiredMembers: number;
  rewardAmount: number;
  currency: 'ETB';
  verifiedAbcCountAtClaim: number;
  levelACountAtClaim: number;
  levelBCountAtClaim: number;
  levelCCountAtClaim: number;
  status: 'pending' | 'claimed' | 'rejected';
  idempotencyKey: string;
  transactionId?: string;
  incomeRecordId?: string;
  createdAt: string;
  processedAt?: string;
  processedBy?: string;
  rejectReason?: string;
  notes?: string;
}

export interface TeamRewardEligibilityOverride {
  userId: string;
  eligible: boolean;
  reason?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface TeamRewardsDashboardSummary {
  totalAbcActiveMembers: number;
  totalAbcAllMembers: number;
  levelAActiveMembers: number;
  levelBActiveMembers: number;
  levelCActiveMembers: number;
  levelAAllMembers: number;
  levelBAllMembers: number;
  levelCAllMembers: number;
  currentAchievementTitle: string;
  currentAchievementTarget: number | null;
  nextMilestoneTitle: string | null;
  nextMilestoneTarget: number | null;
  nextMilestoneReward: number | null;
  remainingMembersForNext: number;
  progressPercent: number;
  totalRewardsEarnedEtb: number;
  totalRewardsClaimedEtb: number;
  availableRewardsEtb: number;
  pendingRewardsEtb: number;
  totalPossibleRewardsEtb: number;
  claimedCount: number;
  availableCount: number;
  pendingCount: number;
  totalMilestonesCount: number;
  isEligible: boolean;
  ineligibilityReason?: string;
  currency: 'ETB';
}

export interface TeamRewardsDashboardResponse {
  success: boolean;
  currency: 'ETB';
  milestones: TeamRewardMilestoneView[];
  claims: TeamRewardClaim[];
  summary: TeamRewardsDashboardSummary;
  user?: User;
  serverUtc?: string;
  serverUtcMs?: number;
}

export interface AdminTeamRewardMemberEligibility {
  userId: string;
  username: string;
  phone?: string;
  referralCode?: string;
  levelAActive: number;
  levelBActive: number;
  levelCActive: number;
  totalAbcActive: number;
  totalAbcAll: number;
  earnedEtb: number;
  claimedEtb: number;
  pendingClaimsCount: number;
  claimedMilestonesCount: number;
  accountStatus: string;
  eligible: boolean;
  overrideReason?: string;
}

export interface AdminTeamRewardsOverviewResponse {
  success: boolean;
  milestones: TeamRewardMilestone[];
  claims: TeamRewardClaim[];
  members: AdminTeamRewardMemberEligibility[];
  totals: {
    totalMilestones: number;
    enabledMilestones: number;
    totalClaimsCount: number;
    pendingClaimsCount: number;
    claimedCount: number;
    rejectedCount: number;
    totalClaimedEtb: number;
    totalPendingEtb: number;
  };
  serverUtc: string;
  serverUtcMs: number;
}


