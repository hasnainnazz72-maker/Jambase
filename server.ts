import express from 'express';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  VIP_TIERS,
  ETB_VIP_TIERS,
  ETB_CBE_BANK_INFO,
  ETHIOPIAN_BANKS,
  DEFAULT_CURRENCY_CONFIG,
  INITIAL_CATEGORIES,
  INITIAL_ARTISTS,
  INITIAL_TICKETS,
  INITIAL_TASKS,
  INITIAL_NOTICES
} from './src/data/seedData';
import {
  User,
  Ticket,
  Category,
  TicketPurchase,
  IncomeRecord,
  Transaction,
  WithdrawalRequest,
  DepositRequest,
  TaskItem,
  ReferralMember,
  AuditLogEntry,
  PlatformCurrencyConfig,
  CurrencyCode,
  TaskCommissionRecord
} from './src/types';
import {
  createPreDeploymentSnapshot,
  verifyPostDeployment,
  getVerificationStatus
} from './src/server/deployGuard';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '64mb' }));
app.use(express.urlencoded({ extended: true, limit: '64mb' }));

// Immediate Body Parser / Payload Too Large error trap
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413)) {
    console.warn(`[Express] Request Entity Too Large on ${req.method} ${req.path}:`, err.message);
    res.setHeader('Content-Type', 'application/json');
    return res.status(413).json({
      success: false,
      error: 'Request entity too large. The uploaded payment slip exceeds the maximum allowed limit (64MB). Please select a compressed image or receipt photo.'
    });
  }
  if (err) {
    return next(err);
  }
  next();
});

// ==========================================
// PERSISTENT DATABASE ENGINE (Server Authoritative & Protected)
// ==========================================
import { dbManager } from './src/server/dbEngine';

const PRIMARY_USER_ID = 'usr-main-777';

let db = dbManager.getDb();
let categories = db.categories;
let tickets = db.tickets;
let artists = db.artists;
let notices = db.notices;
let users = db.users;
let referrals = db.referrals;
let purchases = db.purchases;
let incomeRecords = db.incomeRecords;
let taskCommissions: TaskCommissionRecord[] = Array.isArray(db.taskCommissions) ? db.taskCommissions : [];
let transactions = db.transactions;
let withdrawals = db.withdrawals;
let deposits = db.deposits;
let userTasks = db.userTasks;
let auditLogs: AuditLogEntry[] = db.auditLogs || [];
let currencyConfig: PlatformCurrencyConfig = db.currencyConfig
  ? { ...DEFAULT_CURRENCY_CONFIG, ...db.currencyConfig }
  : { ...DEFAULT_CURRENCY_CONFIG };
let telegramSupportConfig = db.telegramSupportConfig;

/**
 * Resync pointers in memory after a snapshot restore or database import
 */
function syncMemoryPointers() {
  db = dbManager.getDb();
  categories = db.categories;
  tickets = db.tickets;
  artists = db.artists;
  notices = db.notices;
  users = db.users;
  referrals = db.referrals;
  purchases = db.purchases;
  incomeRecords = db.incomeRecords;
  taskCommissions = Array.isArray(db.taskCommissions) ? db.taskCommissions : [];
  transactions = db.transactions;
  withdrawals = db.withdrawals;
  deposits = db.deposits;
  userTasks = db.userTasks;
  auditLogs = db.auditLogs || [];
  currencyConfig = db.currencyConfig
    ? { ...DEFAULT_CURRENCY_CONFIG, ...db.currencyConfig }
    : { ...DEFAULT_CURRENCY_CONFIG };
  telegramSupportConfig = db.telegramSupportConfig;
}

/**
 * Safely persists database state to disk with optional automatic backup snapshot
 */
function persistDb(reason?: string, triggerBackup: boolean = false) {
  db.categories = categories;
  db.tickets = tickets;
  db.artists = artists;
  db.notices = notices;
  db.users = users;
  db.referrals = referrals;
  db.purchases = purchases;
  db.incomeRecords = incomeRecords;
  db.taskCommissions = taskCommissions;
  db.transactions = transactions;
  db.withdrawals = withdrawals;
  db.deposits = deposits;
  db.userTasks = userTasks;
  db.auditLogs = auditLogs;
  db.currencyConfig = currencyConfig;
  db.telegramSupportConfig = telegramSupportConfig;
  dbManager.save(reason, triggerBackup);
}

/**
 * System B (ETB) VIP Tier Engine with strict non-overlapping semi-open intervals [min, nextMin):
 * - VIP 1: 2,000 <= balance < 100,000 ETB (2.0%)
 * - VIP 2: 100,000 <= balance < 250,000 ETB (2.5%)
 * - VIP 3: 250,000 <= balance < 500,000 ETB (3.0%)
 * - VIP 4: 500,000 <= balance < 2,000,000 ETB (4.0%)
 * - VIP 5: >= 2,000,000 ETB (5.0%, yield base capped at 5,000,000 ETB)
 */
function computeEtbVipLevel(etbFunds: number): number {
  if (etbFunds >= 2000000) return 5;
  if (etbFunds >= 500000) return 4;
  if (etbFunds >= 250000) return 3;
  if (etbFunds >= 100000) return 2;
  return 1;
}

/**
 * Generate cryptographically collision-free unique IDs for entities and transactions
 */
function generateUniqueId(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

/**
 * Real-Time Admin Event Broadcasting & Audit Logging Engine
 */
const adminSseClients = new Set<express.Response>();

function broadcastAdminActivity(event: {
  type: string;
  title: string;
  description: string;
  performedBy?: string;
  targetType?: 'user' | 'deposit' | 'withdrawal' | 'transaction' | 'system';
  targetId?: string;
  data?: any;
}) {
  const logEntry: AuditLogEntry = {
    id: generateUniqueId('AUD'),
    timestamp: new Date().toISOString(),
    action: event.type,
    performedBy: event.performedBy || 'System',
    targetType: event.targetType || 'system',
    targetId: event.targetId || '',
    details: `${event.title} - ${event.description}`,
    metadata: event.data
  };

  auditLogs.unshift(logEntry);
  if (auditLogs.length > 500) {
    auditLogs.pop();
  }

  // Push SSE event to all connected admin portals immediately
  const payload = JSON.stringify({
    ...event,
    logEntry,
    timestamp: logEntry.timestamp
  });

  for (const client of adminSseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      adminSseClients.delete(client);
    }
  }
}

export const PLATFORM_WALLETS = {
  BEP20: '0xbd63907b714a667f5052c432cdc4ad3dc0d73658',
  TRC20: 'TETttTRj6ZX5gAm79RgDgDm6WHeMrnDjdy',
  USDT: {
    minDeposit: 10,
    minWithdrawal: 6,
    feePercent: 7
  }
};

// Set of processed date-strings for idempotent income scheduler
let processedIncomeDays = new Set<string>();

const TASK_COMMISSION_TIERS: Array<{ tier: 1 | 2 | 3; level: 'A' | 'B' | 'C'; rate: 0.16 | 0.08 | 0.04 }> = [
  { tier: 1, level: 'A', rate: 0.16 },
  { tier: 2, level: 'B', rate: 0.08 },
  { tier: 3, level: 'C', rate: 0.04 }
];

/**
 * Resolves a member's direct (Level A / Tier 1) upline user ID safely without mutating existing records:
 * 1. Explicit `inviterId` pointing to an existing user
 * 2. Matching `referredBy` code against registered users' `referralCode`
 * 3. Direct level-1 referral record in `referrals`
 */
function resolveDirectUplineId(memberId: string): string | null {
  const member = users[memberId];
  if (!member) return null;

  if (member.inviterId && member.inviterId !== memberId && users[member.inviterId]) {
    return member.inviterId;
  }

  if (member.referredBy && member.referredBy.trim()) {
    const cleanRef = member.referredBy.trim().toUpperCase();
    const inviterByCode = Object.values(users).find(
      u => u.id !== memberId && u.referralCode && u.referralCode.trim().toUpperCase() === cleanRef
    );
    if (inviterByCode) {
      return inviterByCode.id;
    }
  }

  const directRefRecord = referrals.find(
    r =>
      r.level === 1 &&
      r.username.toLowerCase() === member.username.toLowerCase() &&
      Boolean((r.uplineId && users[r.uplineId]) || (r.userId && users[r.userId]))
  );
  if (directRefRecord) {
    const candidateId = directRefRecord.uplineId || directRefRecord.userId || null;
    if (candidateId && candidateId !== memberId && users[candidateId]) {
      return candidateId;
    }
  }

  return null;
}

/**
 * Checks whether an upline member account is eligible to receive Task Commissions.
 * Suspended or frozen accounts and self-referrals are excluded.
 */
function isUplineEligibleForTaskCommission(uplineUser: User | undefined, sourceUserId: string): boolean {
  if (!uplineUser) return false;
  if (uplineUser.id === sourceUserId) return false;
  if (uplineUser.status === 'suspended' || uplineUser.status === 'frozen') return false;
  return true;
}

/**
 * Resolves up to 3 cycle-free upline levels (A: 16%, B: 8%, C: 4%) for a given member.
 */
function resolveThreeLevelUplines(sourceUserId: string): Array<{
  tier: 1 | 2 | 3;
  level: 'A' | 'B' | 'C';
  rate: 0.16 | 0.08 | 0.04;
  uplineId: string;
}> {
  const result: Array<{ tier: 1 | 2 | 3; level: 'A' | 'B' | 'C'; rate: 0.16 | 0.08 | 0.04; uplineId: string }> = [];
  const visited = new Set<string>([sourceUserId]);
  let currentMemberId = sourceUserId;

  for (const cfg of TASK_COMMISSION_TIERS) {
    const uplineId = resolveDirectUplineId(currentMemberId);
    if (!uplineId || visited.has(uplineId) || !users[uplineId]) {
      break;
    }
    visited.add(uplineId);
    result.push({
      tier: cfg.tier,
      level: cfg.level,
      rate: cfg.rate,
      uplineId
    });
    currentMemberId = uplineId;
  }

  return result;
}

/**
 * Credits a single idempotent Task Commission entry to an eligible upline user
 * inside the exact matching currency wallet ('USD' or 'ETB') and dedicated Task Commission ledger.
 */
function creditTaskCommissionForLevel(params: {
  uplineUserId: string;
  sourceUser: User;
  taskKey: string;
  taskType: 'grab_daily_usd' | 'grab_daily_etb' | 'eligible_task';
  taskTitle: string;
  level: 'A' | 'B' | 'C';
  tier: 1 | 2 | 3;
  rate: 0.16 | 0.08 | 0.04;
  taskProfitAmount: number;
  currency: CurrencyCode;
}): TaskCommissionRecord | null {
  const {
    uplineUserId,
    sourceUser,
    taskKey,
    taskType,
    taskTitle,
    level,
    tier,
    rate,
    taskProfitAmount,
    currency
  } = params;

  const uplineUser = users[uplineUserId];
  if (!isUplineEligibleForTaskCommission(uplineUser, sourceUser.id)) {
    return null;
  }

  const idempotencyKey = `${taskKey}:L${level}`;

  // Strict duplicate-payment prevention across Task Commission ledger, Income records, and Transactions
  const alreadyPaid =
    taskCommissions.some(tc => tc.idempotencyKey === idempotencyKey) ||
    incomeRecords.some(r => r.sourceTaskKey === idempotencyKey) ||
    transactions.some(t => t.sourceTaskKey === idempotencyKey);
  if (alreadyPaid) {
    return null;
  }

  const commissionAmount = Number((taskProfitAmount * rate).toFixed(2));
  if (!Number.isFinite(commissionAmount) || commissionAmount <= 0) {
    return null;
  }

  const isUsd = currency === 'USD';
  const unitLabel = isUsd ? 'USDT' : 'ETB';
  const prevBalance = isUsd ? (uplineUser.usdBalance || 0) : (uplineUser.etbBalance || 0);

  if (isUsd) {
    uplineUser.usdBalance = Number(((uplineUser.usdBalance || 0) + commissionAmount).toFixed(2));
    uplineUser.usdTotalTaskCommission = Number(((uplineUser.usdTotalTaskCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.todayUsdTaskCommission = Number(((uplineUser.todayUsdTaskCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.usdTotalTeamCommission = Number(((uplineUser.usdTotalTeamCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.todayUsdTeamCommission = Number(((uplineUser.todayUsdTeamCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.usdTotalEarnedIncome = Number(((uplineUser.usdTotalEarnedIncome || 0) + commissionAmount).toFixed(2));
    uplineUser.usdTotalAssets = Number((uplineUser.usdBalance + (uplineUser.usdFrozenBalance || 0)).toFixed(2));
  } else {
    uplineUser.etbBalance = Number(((uplineUser.etbBalance || 0) + commissionAmount).toFixed(2));
    uplineUser.etbTotalTaskCommission = Number(((uplineUser.etbTotalTaskCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.todayEtbTaskCommission = Number(((uplineUser.todayEtbTaskCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.etbTotalTeamCommission = Number(((uplineUser.etbTotalTeamCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.todayEtbTeamCommission = Number(((uplineUser.todayEtbTeamCommission || 0) + commissionAmount).toFixed(2));
    uplineUser.etbTotalEarnedIncome = Number(((uplineUser.etbTotalEarnedIncome || 0) + commissionAmount).toFixed(2));
    uplineUser.etbTotalAssets = Number((uplineUser.etbBalance + (uplineUser.etbFrozenBalance || 0)).toFixed(2));
  }

  const newWorkingBalance = isUsd ? uplineUser.usdBalance! : uplineUser.etbBalance!;
  const activeVip = isUsd ? (uplineUser.vipLevel || 1) : (uplineUser.etbVipLevel || 1);
  const nowIso = new Date().toISOString();
  const utcDate = nowIso.slice(0, 10);
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();

  const tcId = `TC-${currency}-${Date.now()}-${randomSuffix}`;
  const txId = `TXN-TASKCOMM-${currency}-${Date.now()}-${randomSuffix}`;
  const incId = `INC-TASKCOMM-${currency}-${Date.now()}-${randomSuffix}`;
  const ratePct = Math.round(rate * 100);
  const levelLabel = `Level ${level} (${ratePct}%)`;
  const formattedAmt = isUsd ? `$${commissionAmount.toFixed(2)} USDT` : `${commissionAmount.toLocaleString()} ETB`;
  const formattedTaskProfit = isUsd ? `$${taskProfitAmount.toFixed(2)} USDT` : `${taskProfitAmount.toLocaleString()} ETB`;

  // 1. Dedicated Task Commission Ledger Entry
  const tcRecord: TaskCommissionRecord = {
    id: tcId,
    taskKey,
    idempotencyKey,
    taskType,
    taskTitle,
    sourceUserId: sourceUser.id,
    sourceUsername: sourceUser.username,
    uplineUserId: uplineUser.id,
    uplineUsername: uplineUser.username,
    level,
    tier,
    rate,
    taskProfitAmount,
    commissionAmount,
    currency,
    previousBalance: prevBalance,
    newBalance: newWorkingBalance,
    transactionId: txId,
    incomeRecordId: incId,
    status: 'credited',
    utcDate,
    createdAt: nowIso
  };
  taskCommissions.unshift(tcRecord);

  // 2. Income History Record (Category: task_commission)
  incomeRecords.unshift({
    id: incId,
    userId: uplineUser.id,
    ticketName: `Task Commission ${levelLabel}: ${sourceUser.username}`,
    categoryType: 'task_commission',
    previousBalance: prevBalance,
    incomeAmount: commissionAmount,
    currency,
    vipLevel: activeVip,
    dailyRate: rate,
    newBalance: newWorkingBalance,
    timestamp: nowIso,
    status: 'credited',
    transactionId: txId,
    commissionTier: tier,
    taskLevel: level,
    sourceTaskKey: idempotencyKey,
    sourceMemberName: sourceUser.username,
    sourceMemberId: sourceUser.id,
    notes: `${levelLabel} Task Commission (+${formattedAmt}) credited automatically from ${sourceUser.username}'s completed task "${taskTitle}" (Task Yield: ${formattedTaskProfit}).`
  });

  // 3. Dedicated Transaction Ledger Record (Type: task_commission)
  transactions.unshift({
    id: txId,
    userId: uplineUser.id,
    type: 'task_commission',
    category: 'task_commission',
    amount: commissionAmount,
    currency,
    previousBalance: prevBalance,
    newBalance: newWorkingBalance,
    status: 'completed',
    title: `Task Commission • Level ${level} (${ratePct}% ${unitLabel})`,
    description: `+${formattedAmt} Task Commission from ${sourceUser.username} (${taskTitle}, ${ratePct}% of ${formattedTaskProfit})`,
    commissionTier: tier,
    taskLevel: level,
    sourceTaskKey: idempotencyKey,
    appliedRate: rate,
    sourceMemberName: sourceUser.username,
    createdAt: nowIso
  });

  recalculateUserState(uplineUser.id);
  return tcRecord;
}

/**
 * Strictly Task-Based 3-Level Commission Distribution Engine:
 * - Level A (Direct Inviter / Tier 1): 16% (0.16)
 * - Level B (Tier 2 Inviter): 8% (0.08)
 * - Level C (Tier 3 Inviter): 4% (0.04)
 * Rules:
 * 1. Triggered strictly upon completion of an eligible member task (NEVER deposits or deposit bonuses).
 * 2. Distributed automatically to eligible uplines across all 3 levels.
 * 3. Strictly currency-isolated (USD tasks credit USD; ETB tasks credit ETB).
 * 4. Strictly idempotent per (taskKey, level) to prevent duplicate payments.
 */
function distributeTaskCommissions(params: {
  sourceUserId: string;
  taskKey: string;
  taskType: 'grab_daily_usd' | 'grab_daily_etb' | 'eligible_task';
  taskTitle: string;
  taskProfitAmount: number;
  currency: CurrencyCode;
}): {
  distributedCount: number;
  totalDistributedAmount: number;
  records: TaskCommissionRecord[];
} {
  const { sourceUserId, taskKey, taskType, taskTitle, taskProfitAmount, currency } = params;
  if (!taskProfitAmount || taskProfitAmount <= 0) {
    return { distributedCount: 0, totalDistributedAmount: 0, records: [] };
  }

  const sourceUser = users[sourceUserId];
  if (!sourceUser || sourceUser.status === 'suspended' || sourceUser.status === 'frozen') {
    return { distributedCount: 0, totalDistributedAmount: 0, records: [] };
  }

  const uplines = resolveThreeLevelUplines(sourceUserId);
  const creditedRecords: TaskCommissionRecord[] = [];

  for (const up of uplines) {
    const rec = creditTaskCommissionForLevel({
      uplineUserId: up.uplineId,
      sourceUser,
      taskKey,
      taskType,
      taskTitle,
      level: up.level,
      tier: up.tier,
      rate: up.rate,
      taskProfitAmount,
      currency
    });
    if (rec) {
      creditedRecords.push(rec);
    }
  }

  const totalDistributedAmount = Number(
    creditedRecords.reduce((sum, r) => sum + r.commissionAmount, 0).toFixed(2)
  );

  if (creditedRecords.length > 0) {
    const unitLabel = currency === 'ETB' ? 'ETB' : 'USDT';
    persistDb(
      `Task Commission Distributed (${creditedRecords.length} levels, +${totalDistributedAmount.toFixed(2)} ${unitLabel}) from ${sourceUser.username}`
    );

    broadcastAdminActivity({
      type: 'TASK_COMMISSION_DISTRIBUTED',
      title: `Task Commission Credited (${currency})`,
      description: `Automatic 16%/8%/4% Task Commission (${totalDistributedAmount.toLocaleString()} ${unitLabel} across ${creditedRecords.length} level(s)) credited from ${sourceUser.username}'s task: ${taskTitle}`,
      performedBy: `system:task_commission`,
      targetType: 'transaction',
      targetId: taskKey,
      data: {
        taskKey,
        sourceUserId,
        sourceUsername: sourceUser.username,
        currency,
        taskProfitAmount,
        totalDistributedAmount,
        payouts: creditedRecords.map(r => ({
          level: r.level,
          rate: r.rate,
          uplineUserId: r.uplineUserId,
          uplineUsername: r.uplineUsername,
          commissionAmount: r.commissionAmount
        }))
      }
    });
  }

  return {
    distributedCount: creditedRecords.length,
    totalDistributedAmount,
    records: creditedRecords
  };
}

/**
 * Admin Manual Simulation / Adjustment Helper (strictly admin-invoked, separate from automatic Task Commission).
 */
function creditTeamCommission(
  userId: string,
  sourceMemberId: string,
  sourceMemberName: string,
  tierLevel: 1 | 2 | 3,
  baseYieldAmount: number,
  notes?: string,
  currency: 'USD' | 'ETB' = 'USD'
) {
  const user = users[userId];
  if (!user) return null;

  const rateMap: Record<number, number> = { 1: 0.16, 2: 0.08, 3: 0.04 };
  const commissionRate = rateMap[tierLevel] || 0.16;
  const commissionAmount = Number((baseYieldAmount * commissionRate).toFixed(2));

  if (commissionAmount <= 0) return null;

  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const txId = `TXN-COMM-${currency}-${Date.now()}-${randomSuffix}`;
  const incId = `INC-COMM-${currency}-${Date.now()}-${randomSuffix}`;
  const isUsd = currency === 'USD';
  const prevBalance = isUsd ? (user.usdBalance || 0) : (user.etbBalance || 0);

  if (isUsd) {
    user.usdBalance = Number(((user.usdBalance || 0) + commissionAmount).toFixed(2));
    user.usdTotalTeamCommission = Number(((user.usdTotalTeamCommission || 0) + commissionAmount).toFixed(2));
    user.todayUsdTeamCommission = Number(((user.todayUsdTeamCommission || 0) + commissionAmount).toFixed(2));
    user.usdTotalEarnedIncome = Number(((user.usdTotalEarnedIncome || 0) + commissionAmount).toFixed(2));
    user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
  } else {
    user.etbBalance = Number(((user.etbBalance || 0) + commissionAmount).toFixed(2));
    user.etbTotalTeamCommission = Number(((user.etbTotalTeamCommission || 0) + commissionAmount).toFixed(2));
    user.todayEtbTeamCommission = Number(((user.todayEtbTeamCommission || 0) + commissionAmount).toFixed(2));
    user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + commissionAmount).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
  }

  const newWorkingBalance = isUsd ? user.usdBalance! : user.etbBalance!;
  const activeVip = isUsd ? (user.vipLevel || 1) : (user.etbVipLevel || 1);

  if ((user.activeCurrency === 'ETB') === !isUsd) {
    user.balance = newWorkingBalance;
    user.totalTeamCommission = isUsd ? user.usdTotalTeamCommission : user.etbTotalTeamCommission;
    user.todayTeamCommission = isUsd ? user.todayUsdTeamCommission : user.todayEtbTeamCommission;
    user.totalEarnedIncome = isUsd ? user.usdTotalEarnedIncome : user.etbTotalEarnedIncome;
    user.totalAssets = Number(((user.balance || 0) + (user.frozenBalance || 0)).toFixed(2));
  }

  const tierLabel = tierLevel === 1 ? 'Tier 1 (Direct A - 16%)' : tierLevel === 2 ? 'Tier 2 (Sub-tier B - 8%)' : 'Tier 3 (Sub-tier C - 4%)';
  const unitLabel = isUsd ? 'USDT' : 'ETB';

  const incRecord: IncomeRecord = {
    id: incId,
    userId: user.id,
    ticketName: `Team Rebate: ${sourceMemberName} (${tierLabel})`,
    categoryType: 'team_commission',
    previousBalance: prevBalance,
    incomeAmount: commissionAmount,
    currency,
    vipLevel: activeVip,
    dailyRate: commissionRate,
    newBalance: newWorkingBalance,
    timestamp: new Date().toISOString(),
    status: 'credited',
    transactionId: txId,
    commissionTier: tierLevel,
    sourceMemberName,
    sourceMemberId,
    notes: notes || `Earned +${commissionAmount.toFixed(2)} ${unitLabel} commission (${(commissionRate * 100).toFixed(0)}%) from ${sourceMemberName}'s ${currency} activity.`
  };
  incomeRecords.unshift(incRecord);

  const txRecord: Transaction = {
    id: txId,
    userId: user.id,
    type: 'team_commission',
    category: 'team_commission',
    amount: commissionAmount,
    currency,
    previousBalance: prevBalance,
    newBalance: newWorkingBalance,
    status: 'completed',
    title: `Team Commission: ${tierLabel} (${unitLabel})`,
    description: `+${commissionAmount.toFixed(2)} ${unitLabel} commission from ${sourceMemberName} (Rate: ${(commissionRate * 100).toFixed(0)}%)`,
    commissionTier: tierLevel,
    appliedRate: commissionRate,
    sourceMemberName,
    createdAt: new Date().toISOString()
  };
  transactions.unshift(txRecord);

  persistDb(`Team Commission Credited: +${commissionAmount.toFixed(2)} ${unitLabel} from ${sourceMemberName}`);
  return { commissionAmount, txId, incId, incRecord, txRecord };
}

/**
 * Check and auto-settle tickets whose 1-minute (60s) period has elapsed.
 * When 1 minute completes:
 * 1. Both Principal Investment AND Configured Ticket Profit return directly to Available Balance!
 * 2. Frozen balance is released.
 * 3. Dedicated VIP Profit income record and transaction log are created with unique IDs.
 * 4. Separate ledger entries are maintained without overwriting any existing balance or history.
 * 5. Strict idempotency prevents any double settlement or duplicate credits.
 * 6. Team commissions (A: 16%, B: 8%, C: 4%) are credited ONLY from ticket profit.
 */
function checkAndSettleFrozenTickets(userId?: string) {
  const nowMs = Date.now();
  let changed = false;

  for (const p of purchases) {
    if ((!userId || p.userId === userId) && (p.status === 'frozen' || p.status === 'active') && p.frozenUntil) {
      const unfreezeTime = new Date(p.frozenUntil).getTime();
      if (nowMs >= unfreezeTime) {
        // Mark as completed (strictly idempotent transition)
        p.status = 'completed';
        p.settledAt = new Date().toISOString();

        const user = users[p.userId];
        if (!user) continue;

        const principal = p.totalAmount || 0;
        // GRAB IS THE ONLY SOURCE OF MEMBER INCOME. Tickets have zero profit.
        const profit = 0;
        const totalCredited = principal;
        const appliedRate = 0;
        const vipLevel = user.vipLevel || 1;

        // Release principal from frozenBalance back to balance
        user.frozenBalance = Number(Math.max(0, (user.frozenBalance || 0) - principal).toFixed(2));
        user.balance = Number((user.balance + totalCredited).toFixed(2));
        user.totalAssets = Number((user.balance + (user.frozenBalance || 0)).toFixed(2));

        const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
        const txId = `TXN-ST-${Date.now()}-${randomSuffix}`;

        transactions.unshift({
          id: txId,
          userId: user.id,
          type: 'ticket_purchase',
          category: 'ticket_purchase',
          amount: totalCredited,
          vipLevel: vipLevel,
          appliedRate: 0,
          status: 'completed',
          title: `Ticket Settlement: ${p.ticketName}`,
          description: `Event ticket reservation confirmed. Principal ${principal.toLocaleString()} ETB returned to balance.`,
          createdAt: new Date().toISOString()
        });

        changed = true;
      }
    }
  }

  if (changed) {
    persistDb('Ticket Settlement Completed');
  }
  return changed;
}

// Background autonomous ticket settlement loop (runs every 2 seconds on the backend)
// Ensures tickets are settled strictly within 1 minute even if the user reloads or navigates away
setInterval(() => {
  try {
    checkAndSettleFrozenTickets();
  } catch (err) {
    console.error('Background settlement error:', err);
  }
}, 2000);

/**
 * Safely resolves the active user ID from HTTP headers (X-User-Id, Bearer token) or query params.
 * Returns null if no authenticated member is found.
 */
function resolveUserId(req: express.Request): string | null {
  const headerUserId = req.headers['x-user-id'] as string;
  if (headerUserId && users[headerUserId]) return headerUserId;

  const authHeader = req.headers['authorization'] || '';
  if (authHeader.startsWith('Bearer jwt-')) {
    const raw = authHeader.slice(7);
    const lastDash = raw.lastIndexOf('-');
    if (lastDash > 4) {
      const tokenUserId = raw.substring(4, lastDash);
      if (tokenUserId && users[tokenUserId]) return tokenUserId;
    }
  }

  const queryUserId = req.query.userId as string;
  if (queryUserId && users[queryUserId]) return queryUserId;

  return null;
}

/**
 * Returns all direct and indirect referrals for a given user,
 * keeping status synced with registered member accounts and ensuring
 * any user registered with this user's referral code/inviterId is included.
 */
function getReferralsForUser(user: User): ReferralMember[] {
  const result: ReferralMember[] = [];
  const seenUsernames = new Set<string>();

  const computeQualification = (matchUser: User) => {
    const usdBal = matchUser.usdBalance ?? (matchUser.activeCurrency !== 'ETB' ? (matchUser.balance || 0) : 0);
    const usdDep = matchUser.usdTotalDeposit ?? (matchUser.activeCurrency !== 'ETB' ? (matchUser.totalDeposit || 0) : 0);
    const etbBal = matchUser.etbBalance ?? (matchUser.activeCurrency === 'ETB' ? (matchUser.balance || 0) : 0);
    const etbDep = matchUser.etbTotalDeposit ?? (matchUser.activeCurrency === 'ETB' ? (matchUser.totalDeposit || 0) : 0);
    return {
      usdQualified: usdBal >= 30 || usdDep >= 30,
      etbQualified: etbBal >= 2000 || etbDep >= 2000,
      displayBalance: matchUser.activeCurrency === 'ETB' ? etbBal : usdBal,
      displayDeposit: matchUser.activeCurrency === 'ETB' ? etbDep : usdDep
    };
  };

  // 1. Strict ownership check: Only referrals specifically belonging to this user
  for (const r of referrals) {
    const isOwner = Boolean(
      ((r as any).uplineId && (r as any).uplineId === user.id) ||
      ((r as any).userId && (r as any).userId === user.id)
    );

    if (isOwner) {
      const matchUser = Object.values(users).find(u => u.username.toLowerCase() === r.username.toLowerCase());
      if (matchUser) {
        const qual = computeQualification(matchUser);
        const enriched: ReferralMember & { activeCurrency?: string } = {
          ...r,
          balance: qual.displayBalance,
          totalDeposit: qual.displayDeposit > 0 ? qual.displayDeposit : r.totalDeposit,
          isValid: r.isValid || qual.usdQualified || qual.etbQualified,
          disqualifiedReason: (r.isValid || qual.usdQualified || qual.etbQualified) ? undefined : r.disqualifiedReason,
          activeCurrency: matchUser.activeCurrency || 'USD'
        };
        result.push(enriched);
      } else {
        result.push(r);
      }
      seenUsernames.add(r.username.toLowerCase());
    }
  }

  // 2. Also inspect registered accounts connected via 3-tier referral hierarchy without mutating historical records
  for (const regUser of Object.values(users)) {
    if (regUser.id === user.id) continue;
    if (seenUsernames.has(regUser.username.toLowerCase())) continue;

    const uplines = resolveThreeLevelUplines(regUser.id);
    const matchedLevel = uplines.find(u => u.uplineId === user.id);

    if (matchedLevel) {
      const qual = computeQualification(regUser);
      const isQual = qual.usdQualified || qual.etbQualified;
      const prefix = matchedLevel.tier === 1 ? 'ref' : `ref-lvl${matchedLevel.tier}`;
      const newRef: ReferralMember & { activeCurrency?: string } = {
        id: `${prefix}-${regUser.id}`,
        userId: user.id,
        uplineId: user.id,
        username: regUser.username,
        email: regUser.email || `${regUser.username.toLowerCase()}@jambase.vip`,
        avatar: regUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
        registeredAt: regUser.createdAt || new Date().toISOString(),
        totalDeposit: qual.displayDeposit,
        totalPurchases: (regUser as any).recordExpenditure || 0,
        balance: qual.displayBalance,
        isValid: isQual,
        disqualifiedReason: isQual ? undefined : 'Pending initial recharge ($30+ USD or 2,000+ ETB)',
        level: matchedLevel.tier,
        activeCurrency: regUser.activeCurrency || 'USD'
      };
      result.push(newRef);
      seenUsernames.add(regUser.username.toLowerCase());
    }
  }

  return result;
}

/**
 * Recalculate user's VIP level, valid direct members count, daily ticket balance cycle, and income pause state
 * NOTE: User balance, accumulated VIP profits, accumulated commissions, income records,
 * and transaction history are NEVER overwritten or reset!
 */
function recalculateUserState(userId: string = PRIMARY_USER_ID) {
  checkAndSettleFrozenTickets(userId);

  const user = users[userId];
  if (!user) return null;

  // 1. Ensure strictly independent USD and ETB wallets exist without ever converting or mixing funds
  if (typeof user.usdBalance !== 'number' || isNaN(user.usdBalance)) {
    user.usdBalance = (user.activeCurrency !== 'ETB' && typeof user.balance === 'number' && !isNaN(user.balance))
      ? user.balance
      : (user.id === PRIMARY_USER_ID ? 50.0 : 0.0);
  }
  if (typeof user.usdFrozenBalance !== 'number' || isNaN(user.usdFrozenBalance)) {
    user.usdFrozenBalance = (user.activeCurrency !== 'ETB' && typeof user.frozenBalance === 'number' && !isNaN(user.frozenBalance))
      ? user.frozenBalance
      : 0.0;
  }
  if (typeof user.etbBalance !== 'number' || isNaN(user.etbBalance)) {
    user.etbBalance = (user.activeCurrency === 'ETB' && typeof user.balance === 'number' && !isNaN(user.balance))
      ? user.balance
      : 0.0;
  }
  if (typeof user.etbFrozenBalance !== 'number' || isNaN(user.etbFrozenBalance)) {
    user.etbFrozenBalance = (user.activeCurrency === 'ETB' && typeof user.frozenBalance === 'number' && !isNaN(user.frozenBalance))
      ? user.frozenBalance
      : 0.0;
  }

  user.usdTotalAssets = Number(((user.usdBalance || 0) + (user.usdFrozenBalance || 0)).toFixed(2));
  user.etbTotalAssets = Number(((user.etbBalance || 0) + (user.etbFrozenBalance || 0)).toFixed(2));

  // Preserve member's selected active workspace currency without auto-conversion
  if (user.activeCurrency !== 'USD' && user.activeCurrency !== 'ETB') {
    user.activeCurrency = (user.etbBalance > 0 && user.usdBalance === 0) ? 'ETB' : 'USD';
  }

  // Initialize separated USD & ETB ledger cumulative metrics safely if missing
  if (user.usdTotalVipProfit === undefined || user.usdTotalVipProfit === null) {
    const usdVipSum = incomeRecords
      .filter(r => r.userId === user.id && (r.currency || 'USD') === 'USD' && (r.categoryType === 'vip_profit' || r.categoryType === 'ticket'))
      .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);
    user.usdTotalVipProfit = Number(usdVipSum.toFixed(2));
  }
  if (user.usdTotalTaskCommission === undefined || user.usdTotalTaskCommission === null) {
    const usdTaskCommSum = taskCommissions
      .filter(tc => tc.uplineUserId === user.id && tc.currency === 'USD')
      .reduce((sum, tc) => sum + (tc.commissionAmount || 0), 0);
    user.usdTotalTaskCommission = Number(usdTaskCommSum.toFixed(2));
  }
  if (user.usdTotalTeamCommission === undefined || user.usdTotalTeamCommission === null) {
    const usdCommSum = incomeRecords
      .filter(r => r.userId === user.id && (r.currency || 'USD') === 'USD' && (r.categoryType === 'team_commission' || r.categoryType === 'task_commission'))
      .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);
    user.usdTotalTeamCommission = Number(usdCommSum.toFixed(2));
  }
  if (user.usdTotalEarnedIncome === undefined || user.usdTotalEarnedIncome === null) {
    user.usdTotalEarnedIncome = Number(((user.usdTotalVipProfit || 0) + (user.usdTotalTeamCommission || 0)).toFixed(2));
  }

  if (user.etbTotalVipProfit === undefined || user.etbTotalVipProfit === null) {
    const etbVipSum = incomeRecords
      .filter(r => r.userId === user.id && r.currency === 'ETB' && (r.categoryType === 'vip_profit' || r.categoryType === 'ticket'))
      .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);
    user.etbTotalVipProfit = Number(etbVipSum.toFixed(2));
  }
  if (user.etbTotalTaskCommission === undefined || user.etbTotalTaskCommission === null) {
    const etbTaskCommSum = taskCommissions
      .filter(tc => tc.uplineUserId === user.id && tc.currency === 'ETB')
      .reduce((sum, tc) => sum + (tc.commissionAmount || 0), 0);
    user.etbTotalTaskCommission = Number(etbTaskCommSum.toFixed(2));
  }
  if (user.etbTotalTeamCommission === undefined || user.etbTotalTeamCommission === null) {
    const etbCommSum = incomeRecords
      .filter(r => r.userId === user.id && r.currency === 'ETB' && (r.categoryType === 'team_commission' || r.categoryType === 'task_commission'))
      .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);
    user.etbTotalTeamCommission = Number(etbCommSum.toFixed(2));
  }
  if (user.etbTotalEarnedIncome === undefined || user.etbTotalEarnedIncome === null) {
    user.etbTotalEarnedIncome = Number(((user.etbTotalVipProfit || 0) + (user.etbTotalTeamCommission || 0)).toFixed(2));
  }

  const todayUtc = new Date().toISOString().slice(0, 10);

  // UTC Daily Cycle reset across independent trackers
  if (!user.dailyTicketDate || user.dailyTicketDate !== todayUtc) {
    user.dailyTicketDate = todayUtc;
    user.dailyTicketStartingBalance = user.activeCurrency === 'ETB' ? user.etbBalance : user.usdBalance;
    user.dailyTicketSpent = 0;
    user.todayTicketIncome = 0;
    user.todayVipProfit = 0;
    user.todayTeamCommission = 0;
    user.todayTaskCommission = 0;
    user.todayUsdProfit = 0;
    user.todayUsdTeamCommission = 0;
    user.todayUsdTaskCommission = 0;
    user.todayEtbProfit = 0;
    user.todayEtbTeamCommission = 0;
    user.todayEtbTaskCommission = 0;
  }

  // Calculate valid direct members and total team metrics from real referral relationships
  const userReferrals = getReferralsForUser(user);
  const validDirectMembers = userReferrals.filter(r =>
    ((r as any).userId === user.id || (r as any).uplineId === user.id) &&
    r.level === 1 &&
    r.isValid
  ).length;
  user.validDirectMembersCount = validDirectMembers;
  user.totalTeamMembersCount = userReferrals.length;
  user.totalTeamDeposit = Number(userReferrals.reduce((sum, r) => sum + (r.totalDeposit || 0), 0).toFixed(2));

  // System A (USD) VIP tier computation
  const usdQualifyingFunds = user.usdTotalAssets;
  let computedUsdVIP = 1;
  if (usdQualifyingFunds >= 50000 && validDirectMembers >= 50) {
    computedUsdVIP = 6;
  } else if (usdQualifyingFunds >= 20000 && validDirectMembers >= 20) {
    computedUsdVIP = 5;
  } else if (usdQualifyingFunds >= 5000 && validDirectMembers >= 10) {
    computedUsdVIP = 4;
  } else if (usdQualifyingFunds >= 2000 && validDirectMembers >= 5) {
    computedUsdVIP = 3;
  } else if (usdQualifyingFunds >= 500 && validDirectMembers >= 3) {
    computedUsdVIP = 2;
  } else {
    computedUsdVIP = 1;
  }

  if (user.customVipOverride && user.vipLevel) {
    user.vipLevel = Math.max(user.vipLevel, computedUsdVIP);
  } else {
    user.vipLevel = computedUsdVIP;
  }

  // System B (ETB) VIP tier computation (strictly independent non-overlapping boundaries)
  const etbQualifyingFunds = user.etbTotalAssets;
  const computedEtbVIP = computeEtbVipLevel(etbQualifyingFunds);
  if (user.etbCustomVipOverride && user.etbVipLevel) {
    user.etbVipLevel = Math.min(5, Math.max(user.etbVipLevel, computedEtbVIP));
  } else {
    user.etbVipLevel = computedEtbVIP;
  }

  // Independent Income Pause States per Currency
  const minUsd = currencyConfig.usdMinDeposit || 10;
  if ((user.usdBalance || 0) < minUsd) {
    user.isIncomePaused = true;
    user.incomePauseReason = `Minimum $${minUsd.toFixed(2)} USDT Balance Required to Work and Earn USD VIP Yield`;
  } else {
    user.isIncomePaused = false;
    user.incomePauseReason = undefined;
  }

  const minEtb = currencyConfig.etbMinDeposit || 2000;
  if ((user.etbBalance || 0) < minEtb) {
    user.isEtbIncomePaused = true;
    user.etbIncomePauseReason = `Minimum ${minEtb.toLocaleString()} ETB Balance Required to Work and Earn ETB VIP Yield`;
  } else {
    user.isEtbIncomePaused = false;
    user.etbIncomePauseReason = undefined;
  }

  // Mirror active workspace convenience fields (strictly reflecting activeCurrency, zero conversion)
  const isEtbActive = user.activeCurrency === 'ETB';
  user.balance = isEtbActive ? user.etbBalance : user.usdBalance;
  user.frozenBalance = isEtbActive ? user.etbFrozenBalance : user.usdFrozenBalance;
  user.totalAssets = isEtbActive ? user.etbTotalAssets : user.usdTotalAssets;
  user.totalVipProfit = isEtbActive ? (user.etbTotalVipProfit || 0) : (user.usdTotalVipProfit || 0);
  user.totalTeamCommission = isEtbActive ? (user.etbTotalTeamCommission || 0) : (user.usdTotalTeamCommission || 0);
  user.totalTaskCommission = isEtbActive ? (user.etbTotalTaskCommission || 0) : (user.usdTotalTaskCommission || 0);
  user.todayVipProfit = isEtbActive ? (user.todayEtbProfit || 0) : (user.todayUsdProfit || 0);
  user.todayTeamCommission = isEtbActive ? (user.todayEtbTeamCommission || 0) : (user.todayUsdTeamCommission || 0);
  user.todayTaskCommission = isEtbActive ? (user.todayEtbTaskCommission || 0) : (user.todayUsdTaskCommission || 0);
  user.totalEarnedIncome = isEtbActive ? (user.etbTotalEarnedIncome || 0) : (user.usdTotalEarnedIncome || 0);
  user.lastProfitClaimDate = isEtbActive ? user.lastProfitClaimDate_ETB : user.lastProfitClaimDate_USD;

  return user;
}

// ==========================================
// API ROUTES
// ==========================================

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), platform: 'HBO JAMBASE MUSIC' });
});

// GET Current User Profile & Synchronized State
app.get('/api/user', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) {
    return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  }
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

// GET VIP Tiers Info (USD & ETB)
app.get('/api/vip-tiers', (req, res) => {
  const cur = String(req.query.currency || '').toUpperCase();
  if (cur === 'ETB') {
    return res.json(ETB_VIP_TIERS);
  }
  res.json(VIP_TIERS);
});

// GET Dual-Currency Configuration & Official CBE Bank Info (Public Read-Only)
app.get('/api/currency-config', (req, res) => {
  res.json({
    success: true,
    usdVipTiers: VIP_TIERS,
    etbVipTiers: ETB_VIP_TIERS,
    cbeBankInfo: ETB_CBE_BANK_INFO,
    ethiopianBanks: ETHIOPIAN_BANKS,
    config: currencyConfig
  });
});

// Strictly Prohibit Cross-Currency Transfers / Conversions (USD <-> ETB)
app.post('/api/finance/transfer', (req, res) => {
  return res.status(403).json({
    success: false,
    error: 'Cross-currency transfers or conversions between USD and ETB accounts are strictly prohibited.'
  });
});

// GET Tickets (with optional category filter)
app.get('/api/tickets', (req, res) => {
  const { category, search } = req.query;
  let filtered = [...tickets];

  if (category && category !== 'all') {
    filtered = filtered.filter(t => t.category.toLowerCase() === String(category).toLowerCase());
  }

  if (search) {
    const q = String(search).toLowerCase();
    filtered = filtered.filter(t =>
      t.name.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.venue.toLowerCase().includes(q) ||
      t.location.toLowerCase().includes(q)
    );
  }

  res.json(filtered);
});

// GET Categories
app.get('/api/categories', (req, res) => {
  res.json(categories);
});

// GET Artists
app.get('/api/artists', (req, res) => {
  res.json(artists);
});

// GET Notices
app.get('/api/notices', (req, res) => {
  res.json(notices);
});

// POST Purchase Ticket(s)
// TICKET PURCHASE OPTION DISABLED:
// Members cannot purchase tickets. Member income is exclusively generated through the Grab feature.
app.post('/api/tickets/purchase', (req, res) => {
  return res.status(403).json({
    error: 'Ticket purchases are not available. The ticket catalog is view-only. Member income is exclusively generated through the Grab feature.'
  });
});

// POST Set Active Currency ('ETB' | 'USD')
app.post('/api/user/currency', (req, res) => {
  const { currency } = req.body;
  if (currency !== 'ETB' && currency !== 'USD') {
    return res.status(400).json({ error: 'Currency must be either ETB or USD' });
  }
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  user.activeCurrency = currency;
  recalculateUserState(user.id);
  persistDb(`Switched active currency to ${currency} for ${user.username}`);
  res.json({ success: true, activeCurrency: currency, user });
});

// POST Claim Daily 24-Hour UTC Profit
// STRICT USER RULES:
// 1. Member can earn income ONCE A DAY (24-hour UTC reset).
// 2. Everyone earns profit strictly according to their VIP level rate (VIP 1: 1.9%, VIP 2: 2.2%, VIP 3: 3.0%, VIP 4: 4.0%, VIP 5: 5.0%).
// 3. Profit is calculated on AVAILABLE BALANCE of the active working wallet, NOT on isolated investment amounts.
// 4. Compounding Profit: Every day as balance increases with profit/recharges, the daily profit grows automatically on the larger balance.
// 5. USD users: minimum balance required to use Grab/Work = $10 USDT.
// 6. ETB users: minimum balance required to use Grab/Work = 2,000 ETB.
// 7. If the member has less than the required minimum balance in their respective wallet, Grab/Work must be disabled.
// 8. Never convert or merge ETB balance into USD balance, or USD balance into ETB balance.
const handleDailyProfitClaim = (req: express.Request, res: express.Response) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (user.status === 'suspended' || user.status === 'frozen') {
    return res.status(403).json({ error: 'Account is restricted and cannot execute daily income tasks.' });
  }

  const requestedCurrency = String(req.body?.currency || req.query?.currency || user.activeCurrency || 'USD').toUpperCase();
  if (requestedCurrency !== 'USD' && requestedCurrency !== 'ETB') {
    return res.status(400).json({ error: 'Currency must be USD or ETB.' });
  }
  const currency: CurrencyCode = requestedCurrency;
  const todayUtc = new Date().toISOString().slice(0, 10);

  if (currency === 'ETB') {
    // Independent 24-hr UTC cycle for ETB
    if (user.lastProfitClaimDate_ETB === todayUtc) {
      return res.status(400).json({
        error: `Daily ETB income can be earned only once a day. You have already claimed your ETB Grab income for UTC ${todayUtc}. Next daily ETB Grab unlocks at 00:00 UTC.`
      });
    }

    const minEtb = currencyConfig.etbMinDeposit || 2000;
    const rawEtbAvailable = Number((user.etbBalance || 0).toFixed(2));
    if (rawEtbAvailable < minEtb) {
      return res.status(400).json({
        error: `Minimum ${minEtb.toLocaleString()} ETB Available Balance is required to use ETB Grab/Work. Your current ETB balance is ${rawEtbAvailable.toLocaleString()} ETB.`
      });
    }

    const etbTierNum = user.etbVipLevel || computeEtbVipLevel(user.etbTotalAssets || rawEtbAvailable);
    const tier = ETB_VIP_TIERS.find(t => t.level === etbTierNum) || ETB_VIP_TIERS[0];
    const appliedRate = tier.dailyRate;

    // Compound profit base respects ETB VIP 5 max eligible balance (5,000,000 ETB)
    const eligibleBase = Number(Math.min(rawEtbAvailable, 5000000).toFixed(2));
    const dailyProfit = Number((eligibleBase * appliedRate).toFixed(2));

    if (dailyProfit <= 0) {
      return res.status(400).json({ error: 'Available ETB balance is insufficient to generate profit.' });
    }

    const prevBalance = rawEtbAvailable;
    user.etbBalance = Number((rawEtbAvailable + dailyProfit).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
    user.todayEtbProfit = dailyProfit;
    user.etbTotalVipProfit = Number(((user.etbTotalVipProfit || 0) + dailyProfit).toFixed(2));
    user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + dailyProfit).toFixed(2));
    user.lastProfitClaimDate_ETB = todayUtc;
    user.lastDailyIncomeDate = todayUtc;
    user.lastIncomeCalculatedAt = new Date().toISOString();

    const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const txId = `TXN-GRAB-ETB-${Date.now()}-${randomSuffix}`;
    const incId = `INC-GRAB-ETB-${todayUtc}-${randomSuffix}`;
    const newWorkingBalance = user.etbBalance;

    incomeRecords.unshift({
      id: incId,
      userId: user.id,
      ticketName: `ETB VIP ${etbTierNum} Daily Compound Profit (${(appliedRate * 100).toFixed(1)}%)`,
      categoryType: 'vip_profit',
      previousBalance: prevBalance,
      incomeAmount: dailyProfit,
      currency: 'ETB',
      vipLevel: etbTierNum,
      dailyRate: appliedRate,
      newBalance: newWorkingBalance,
      timestamp: new Date().toISOString(),
      status: 'credited',
      transactionId: txId,
      notes: `Daily ETB VIP ${etbTierNum} (${(appliedRate * 100).toFixed(1)}%) earned on ${eligibleBase.toLocaleString()} ETB eligible balance. Compounded to ${newWorkingBalance.toLocaleString()} ETB.`
    });

    transactions.unshift({
      id: txId,
      userId: user.id,
      type: 'vip_profit',
      category: 'vip_profit',
      amount: dailyProfit,
      currency: 'ETB',
      vipLevel: etbTierNum,
      appliedRate,
      previousBalance: prevBalance,
      newBalance: newWorkingBalance,
      status: 'completed',
      title: `ETB VIP ${etbTierNum} Daily Compound Profit`,
      description: `+${dailyProfit.toLocaleString()} ETB earned (${(appliedRate * 100).toFixed(1)}% on ${eligibleBase.toLocaleString()} ETB). Credited to ETB wallet.`,
      createdAt: new Date().toISOString()
    });

    const taskCommissionResult = distributeTaskCommissions({
      sourceUserId: user.id,
      taskKey: `GRAB:ETB:${user.id}:${todayUtc}`,
      taskType: 'grab_daily_etb',
      taskTitle: `ETB VIP ${etbTierNum} Daily Compound Task`,
      taskProfitAmount: dailyProfit,
      currency: 'ETB'
    });

    recalculateUserState(user.id);
    persistDb(`Daily ETB VIP Grab Claimed: +${dailyProfit} ETB by ${user.username}`);

    return res.json({
      success: true,
      message: `ETB Grab Completed! Earned +${dailyProfit.toLocaleString()} ETB daily ETB VIP ${etbTierNum} compound profit on your ${eligibleBase.toLocaleString()} ETB balance.`,
      totalCredited: dailyProfit,
      totalProfit: dailyProfit,
      currency: 'ETB',
      baseBalance: eligibleBase,
      appliedRate,
      vipLevel: etbTierNum,
      newBalance: newWorkingBalance,
      taskCommissionsDistributed: taskCommissionResult.distributedCount,
      user
    });
  }

  // System A: USD / USDT independent claim
  if (user.lastProfitClaimDate_USD === todayUtc) {
    return res.status(400).json({
      error: `Daily USD income can be earned only once a day. You have already claimed your USD Grab income for UTC ${todayUtc}. Next daily USD Grab unlocks at 00:00 UTC.`
    });
  }

  const minUsd = currencyConfig.usdMinDeposit || 10;
  const rawUsdAvailable = Number((user.usdBalance || 0).toFixed(2));
  if (rawUsdAvailable < minUsd) {
    return res.status(400).json({
      error: `Minimum $${minUsd.toFixed(2)} USDT Available Balance is required to use USD Grab/Work. Your current USD balance is $${rawUsdAvailable.toFixed(2)} USDT.`
    });
  }

  const tier = VIP_TIERS.find(t => t.level === user.vipLevel) || VIP_TIERS[0];
  const appliedRate = tier.dailyRate;
  const dailyProfit = Number((rawUsdAvailable * appliedRate).toFixed(2));

  if (dailyProfit <= 0) {
    return res.status(400).json({
      error: 'Available USD balance is insufficient to generate profit.'
    });
  }

  const prevBalance = rawUsdAvailable;

  // Credit strictly to USD/USDT wallet
  user.usdBalance = Number((rawUsdAvailable + dailyProfit).toFixed(2));
  user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
  user.todayUsdProfit = dailyProfit;
  user.usdTotalVipProfit = Number(((user.usdTotalVipProfit || 0) + dailyProfit).toFixed(2));
  user.usdTotalEarnedIncome = Number(((user.usdTotalEarnedIncome || 0) + dailyProfit).toFixed(2));
  user.lastProfitClaimDate_USD = todayUtc;
  user.todayTicketIncome = dailyProfit;
  user.lastDailyIncomeDate = todayUtc;
  user.lastIncomeCalculatedAt = new Date().toISOString();

  // Mark any active purchases settled
  const activePurchases = purchases.filter(p => p.userId === user.id && (p.status === 'active' || p.status === 'frozen'));
  activePurchases.forEach(p => {
    p.status = 'completed';
    p.settledAt = new Date().toISOString();
  });

  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const txId = `TXN-GRAB-USD-${Date.now()}-${randomSuffix}`;
  const incId = `INC-GRAB-USD-${todayUtc}-${randomSuffix}`;
  const newWorkingBalance = user.usdBalance;

  incomeRecords.unshift({
    id: incId,
    userId: user.id,
    ticketName: `VIP ${user.vipLevel} Daily Grab Revenue (${(appliedRate * 100).toFixed(1)}%) - USDT`,
    categoryType: 'vip_profit',
    previousBalance: prevBalance,
    incomeAmount: dailyProfit,
    currency: 'USD',
    vipLevel: user.vipLevel,
    dailyRate: appliedRate,
    newBalance: newWorkingBalance,
    timestamp: new Date().toISOString(),
    status: 'credited',
    transactionId: txId,
    notes: `Daily VIP ${user.vipLevel} Grab (${(appliedRate * 100).toFixed(1)}%) earned on $${rawUsdAvailable.toFixed(2)} USDT available balance. Compounded to: $${newWorkingBalance.toFixed(2)} USDT.`
  });

  transactions.unshift({
    id: txId,
    userId: user.id,
    type: 'vip_profit',
    category: 'vip_profit',
    amount: dailyProfit,
    currency: 'USD',
    vipLevel: user.vipLevel,
    appliedRate: appliedRate,
    previousBalance: prevBalance,
    newBalance: newWorkingBalance,
    status: 'completed',
    title: `VIP ${user.vipLevel} Daily Grab Revenue (USDT)`,
    description: `+$${dailyProfit.toFixed(2)} USDT earned (${(appliedRate * 100).toFixed(1)}% on $${rawUsdAvailable.toFixed(2)} USDT). Compounded in USDT wallet.`,
    createdAt: new Date().toISOString()
  });

  const taskCommissionResult = distributeTaskCommissions({
    sourceUserId: user.id,
    taskKey: `GRAB:USD:${user.id}:${todayUtc}`,
    taskType: 'grab_daily_usd',
    taskTitle: `VIP ${user.vipLevel} Daily Grab Revenue Task (USDT)`,
    taskProfitAmount: dailyProfit,
    currency: 'USD'
  });

  recalculateUserState(user.id);
  persistDb(`Daily USD VIP Grab Claimed: +$${dailyProfit} USDT by ${user.username}`);

  res.json({
    success: true,
    message: `Grab Order Completed! Successfully earned +$${dailyProfit.toFixed(2)} USDT daily VIP ${user.vipLevel} Grab revenue on your $${rawUsdAvailable.toFixed(2)} USDT balance!`,
    totalCredited: dailyProfit,
    totalProfit: dailyProfit,
    currency: 'USD',
    baseBalance: rawUsdAvailable,
    appliedRate,
    vipLevel: user.vipLevel,
    newBalance: newWorkingBalance,
    taskCommissionsDistributed: taskCommissionResult.distributedCount,
    user
  });
};

app.post('/api/grab', handleDailyProfitClaim);
app.post('/api/grab/execute', handleDailyProfitClaim);
app.post('/api/tickets/claim-profit', handleDailyProfitClaim);
app.post('/api/income/claim-daily', handleDailyProfitClaim);
app.post('/api/income/claim-daily-vip', handleDailyProfitClaim);

// GET Separate Ledger Breakdown API (supports ?currency=USD|ETB)
app.get('/api/ledger/breakdown', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const requestedCur = String(req.query.currency || user.activeCurrency || 'USD').toUpperCase();
  const activeCurrency: CurrencyCode = requestedCur === 'ETB' ? 'ETB' : 'USD';
  const isEtb = activeCurrency === 'ETB';

  const userRecords = incomeRecords.filter(r => r.userId === user.id && (r.currency || 'USD') === activeCurrency);
  const userTx = transactions.filter(t => t.userId === user.id && (t.currency || 'USD') === activeCurrency);

  const vipProfitIncome = userRecords.filter(r => r.categoryType === 'vip_profit' || r.categoryType === 'ticket');
  const vipProfitTransactions = userTx.filter(t => t.type === 'vip_profit' || t.category === 'vip_profit' || t.type === 'daily_income');

  const teamCommissionIncome = userRecords.filter(r => r.categoryType === 'team_commission');
  const teamCommissionTransactions = userTx.filter(t => t.type === 'team_commission' || t.category === 'team_commission' || t.type === 'referral_commission');

  const taskCommissionIncome = userRecords.filter(r => r.categoryType === 'task_commission');
  const taskCommissionTransactions = userTx.filter(t => t.type === 'task_commission' || t.category === 'task_commission');
  const userTaskCommissionRecords = taskCommissions.filter(tc => tc.uplineUserId === user.id && tc.currency === activeCurrency);

  const depositTransactions = userTx.filter(t => t.type === 'deposit' || t.category === 'deposit');
  const withdrawalTransactions = userTx.filter(t => t.type === 'withdrawal' || t.category === 'withdrawal');
  const purchaseTransactions = userTx.filter(t => t.type === 'ticket_purchase' || t.category === 'ticket_purchase');
  const taskRewardTransactions = userTx.filter(t => t.type === 'task_reward' || t.category === 'task_reward');

  const vipLevel = isEtb ? (user.etbVipLevel || 1) : (user.vipLevel || 1);
  const vipTier = isEtb
    ? (ETB_VIP_TIERS.find(t => t.level === vipLevel) || ETB_VIP_TIERS[0])
    : (VIP_TIERS.find(t => t.level === vipLevel) || VIP_TIERS[0]);

  const totalVipProfit = isEtb ? (user.etbTotalVipProfit || 0) : (user.usdTotalVipProfit || 0);
  const todayVipProfit = isEtb ? (user.todayEtbProfit || 0) : (user.todayUsdProfit || 0);
  const totalTeamCommission = isEtb ? (user.etbTotalTeamCommission || 0) : (user.usdTotalTeamCommission || 0);
  const todayTeamCommission = isEtb ? (user.todayEtbTeamCommission || 0) : (user.todayUsdTeamCommission || 0);
  const totalTaskCommission = isEtb ? (user.etbTotalTaskCommission || 0) : (user.usdTotalTaskCommission || 0);
  const todayTaskCommission = isEtb ? (user.todayEtbTaskCommission || 0) : (user.todayUsdTaskCommission || 0);
  const totalEarnedIncome = isEtb ? (user.etbTotalEarnedIncome || 0) : (user.usdTotalEarnedIncome || 0);

  res.json({
    currency: activeCurrency,
    summary: {
      currency: activeCurrency,
      availableBalance: isEtb ? (user.etbBalance || 0) : (user.usdBalance || 0),
      frozenBalance: isEtb ? (user.etbFrozenBalance || 0) : (user.usdFrozenBalance || 0),
      totalAssets: isEtb ? (user.etbTotalAssets || 0) : (user.usdTotalAssets || 0),
      vipLevel,
      vipDailyRate: vipTier.dailyRate,
      vipDailyRatePercent: `${(vipTier.dailyRate * 100).toFixed(1)}%`,
      totalVipProfit,
      todayVipProfit,
      totalTeamCommission,
      todayTeamCommission,
      totalTaskCommission,
      todayTaskCommission,
      totalEarnedIncome,
      commissionRates: {
        tier1: '16.0%',
        tier2: '8.0%',
        tier3: '4.0%'
      }
    },
    vipProfitLedger: {
      totalVipProfit,
      todayVipProfit,
      records: vipProfitIncome,
      transactions: vipProfitTransactions
    },
    taskCommissionLedger: {
      totalTaskCommission,
      todayTaskCommission,
      records: userTaskCommissionRecords,
      incomeRecords: taskCommissionIncome,
      transactions: taskCommissionTransactions
    },
    teamCommissionLedger: {
      totalTeamCommission,
      todayTeamCommission,
      records: teamCommissionIncome,
      transactions: teamCommissionTransactions
    },
    otherLedgers: {
      deposits: depositTransactions,
      withdrawals: withdrawalTransactions,
      ticketPurchases: purchaseTransactions,
      taskRewards: taskRewardTransactions
    },
    allTransactions: userTx,
    allIncomeRecords: userRecords
  });
});

// GET Dedicated Team Task Commission Ledger & Breakdown (16% Level A / 8% Level B / 4% Level C)
app.get('/api/task-commissions', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const requestedCur = String(req.query.currency || '').toUpperCase();
  const hasCurFilter = requestedCur === 'USD' || requestedCur === 'ETB';

  const allUserCommissions = taskCommissions.filter(tc => tc.uplineUserId === user.id);
  const filteredCommissions = hasCurFilter
    ? allUserCommissions.filter(tc => tc.currency === requestedCur)
    : allUserCommissions;

  const computeCurrencyBreakdown = (cur: CurrencyCode) => {
    const list = allUserCommissions.filter(tc => tc.currency === cur);
    const levelA = list.filter(tc => tc.level === 'A');
    const levelB = list.filter(tc => tc.level === 'B');
    const levelC = list.filter(tc => tc.level === 'C');
    const todayUtc = new Date().toISOString().slice(0, 10);
    return {
      currency: cur,
      totalEarned: Number(list.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)),
      todayEarned: Number(list.filter(r => r.utcDate === todayUtc).reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)),
      totalCount: list.length,
      levels: {
        A: { rate: 0.16, count: levelA.length, total: Number(levelA.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) },
        B: { rate: 0.08, count: levelB.length, total: Number(levelB.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) },
        C: { rate: 0.04, count: levelC.length, total: Number(levelC.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) }
      }
    };
  };

  res.json({
    success: true,
    rates: { A: 0.16, B: 0.08, C: 0.04 },
    summary: {
      USD: computeCurrencyBreakdown('USD'),
      ETB: computeCurrencyBreakdown('ETB')
    },
    records: filteredCommissions
  });
});

// Disabled manual synthetic commission claim endpoint:
// Task Commissions are strictly calculated and credited automatically when team members complete eligible tasks.
app.post('/api/team/claim-commission', (req, res) => {
  return res.status(400).json({
    success: false,
    error: 'Manual team rebate claims are disabled. Task Commissions (Level A: 16%, Level B: 8%, Level C: 4%) are calculated and credited automatically when team members complete eligible tasks.'
  });
});


// Note: /api/admin/distribute-team-commission is defined in the Admin Routes section with requireAdminAuth


// POST Settle Ticket Purchases (Check and unfreeze/credit 2-min tickets)
app.post('/api/tickets/settle', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const settled = checkAndSettleFrozenTickets(targetId);
  const user = recalculateUserState(targetId);
  const userPurchases = purchases.filter(p => p.userId === targetId);
  
  res.json({
    success: true,
    settled,
    user,
    purchases: userPurchases
  });
});

// GET User Purchases
app.get('/api/purchases', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const userPurchases = purchases.filter(p => p.userId === targetId);
  res.json(userPurchases);
});

// GET Income Summary & Records (Strict Currency Isolation via ?currency=USD|ETB)
app.get('/api/income', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const requestedCur = String(req.query.currency || user.activeCurrency || 'USD').toUpperCase();
  const activeCurrency: CurrencyCode = requestedCur === 'ETB' ? 'ETB' : 'USD';
  const isEtb = activeCurrency === 'ETB';

  const records = incomeRecords.filter(r => r.userId === targetId && (r.currency || 'USD') === activeCurrency);
  const userPurchases = purchases.filter(p => p.userId === targetId);
  const activePurchases = userPurchases.filter(p => p.status === 'active' || p.status === 'frozen');

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isClaimedToday = isEtb
    ? user.lastProfitClaimDate_ETB === todayUtc
    : user.lastProfitClaimDate_USD === todayUtc;
  const todayPurchasedTotal = Number(activePurchases.reduce((sum, p) => sum + p.totalAmount, 0).toFixed(2));
  const todayPendingProfit = Number(activePurchases.reduce((sum, p) => sum + (p.profitAmount || 0), 0).toFixed(2));
  const availableBal = isEtb ? (user.etbBalance || 0) : (user.usdBalance || 0);
  const frozenBal = isEtb ? (user.etbFrozenBalance || 0) : (user.usdFrozenBalance || 0);
  const totalAst = isEtb ? (user.etbTotalAssets || 0) : (user.usdTotalAssets || 0);

  res.json({
    user,
    currency: activeCurrency,
    records,
    activePurchases,
    todayPurchasedTotal,
    todayPendingProfit,
    isClaimedToday,
    isClaimedTodayUSD: user.lastProfitClaimDate_USD === todayUtc,
    isClaimedTodayETB: user.lastProfitClaimDate_ETB === todayUtc,
    currentUtcDate: todayUtc,
    dailyTicketStartingBalance: availableBal,
    dailyTicketSpent: 0,
    remainingDailyTicketBalance: availableBal,
    summary: {
      currency: activeCurrency,
      totalAssets: totalAst,
      availableBalance: availableBal,
      frozenAssets: frozenBal,
      todayTicketIncome: isEtb ? (user.todayEtbProfit || 0) : (user.todayUsdProfit || 0),
      todayConcertIncome: 0,
      todayFinancialIncome: 0,
      totalIncome: isEtb ? (user.etbTotalEarnedIncome || 0) : (user.usdTotalEarnedIncome || 0),
      totalVipProfit: isEtb ? (user.etbTotalVipProfit || 0) : (user.usdTotalVipProfit || 0),
      totalTeamCommission: isEtb ? (user.etbTotalTeamCommission || 0) : (user.usdTotalTeamCommission || 0),
      vipLevel: isEtb ? (user.etbVipLevel || 1) : (user.vipLevel || 1),
      recordExpenditure: user.recordExpenditure || 0,
      concertExpenditure: user.concertExpenditure || 0,
      financialExpenditure: user.financialExpenditure || 0,
      isIncomePaused: isEtb ? Boolean(user.isEtbIncomePaused) : Boolean(user.isIncomePaused),
      incomePauseReason: isEtb ? user.etbIncomePauseReason : user.incomePauseReason
    },
    wallets: {
      USD: {
        balance: user.usdBalance || 0,
        frozenBalance: user.usdFrozenBalance || 0,
        totalAssets: user.usdTotalAssets || 0,
        vipLevel: user.vipLevel || 1,
        todayProfit: user.todayUsdProfit || 0,
        totalVipProfit: user.usdTotalVipProfit || 0,
        totalEarnedIncome: user.usdTotalEarnedIncome || 0,
        isClaimedToday: user.lastProfitClaimDate_USD === todayUtc,
        isIncomePaused: Boolean(user.isIncomePaused),
        incomePauseReason: user.incomePauseReason
      },
      ETB: {
        balance: user.etbBalance || 0,
        frozenBalance: user.etbFrozenBalance || 0,
        totalAssets: user.etbTotalAssets || 0,
        vipLevel: user.etbVipLevel || 1,
        todayProfit: user.todayEtbProfit || 0,
        totalVipProfit: user.etbTotalVipProfit || 0,
        totalEarnedIncome: user.etbTotalEarnedIncome || 0,
        isClaimedToday: user.lastProfitClaimDate_ETB === todayUtc,
        isIncomePaused: Boolean(user.isEtbIncomePaused),
        incomePauseReason: user.etbIncomePauseReason
      }
    }
  });
});

// POST Trigger Daily Income Calculation - Redirects to Ticket Profit Claim
app.post('/api/income/calculate-daily', (req, res) => {
  res.redirect(307, '/api/tickets/claim-profit');
});

// GET Finance Dashboard (Balances, History, Withdrawals, Deposits with optional ?currency=USD|ETB|ALL)
app.get('/api/finance', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  const curFilter = String(req.query.currency || '').toUpperCase();
  const matchesCur = (c?: string) => {
    if (!curFilter || curFilter === 'ALL') return true;
    return (c || 'USD').toUpperCase() === curFilter;
  };

  const userTx = transactions.filter(t => t.userId === targetId && matchesCur(t.currency));
  const userWd = withdrawals.filter(w => w.userId === targetId && matchesCur(w.currency));
  const userDep = deposits.filter(d => d.userId === targetId && matchesCur(d.currency));

  res.json({
    user,
    currencyConfig,
    cbeBankInfo: ETB_CBE_BANK_INFO,
    ethiopianBanks: ETHIOPIAN_BANKS,
    transactions: userTx,
    withdrawals: userWd,
    deposits: userDep
  });
});

// POST Upload Payment Slip Endpoint
// Supports Base64 image dataUrl, always returns valid JSON
app.post(['/api/upload', '/api/finance/upload', '/api/upload/payment-slip'], (req, res) => {
  try {
    const { file, image, dataUrl, paymentSlip, filename } = req.body || {};
    const slipData = file || image || dataUrl || paymentSlip;

    if (!slipData || typeof slipData !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'No valid image data or file provided'
      });
    }

    return res.json({
      success: true,
      message: 'Payment slip uploaded successfully',
      url: slipData,
      paymentSlipUrl: slipData,
      filename: filename || 'cbe_payment_slip.jpg'
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Error processing payment slip upload'
    });
  }
});

// POST Create Deposit / Recharge Request (Strictly Pending until Admin Manual Approval)
// Supports System A USD (BEP20 / TRC20 USDT) and System B ETB (Commercial Bank of Ethiopia)
app.post('/api/finance/deposit', (req, res) => {
  const {
    amount,
    currency = 'USD',
    network,
    referenceNumber,
    txHash,
    paymentSlipUrl,
    depositDate
  } = req.body;

  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  const depAmount = parseFloat(amount);
  const depCurrency: CurrencyCode = String(currency).toUpperCase() === 'ETB' ? 'ETB' : 'USD';
  const cleanSlip = (paymentSlipUrl || '').trim();

  if (depCurrency === 'ETB') {
    const minEtbDep = currencyConfig.etbMinDeposit || ETB_CBE_BANK_INFO.minDeposit || 2000;
    if (isNaN(depAmount) || depAmount < minEtbDep) {
      return res.status(400).json({
        error: `Minimum ETB deposit amount is ${minEtbDep.toLocaleString()} ETB (ETB VIP 1 minimum).`
      });
    }

    const cleanRef = (referenceNumber || txHash || '').trim();
    if (!cleanRef) {
      return res.status(400).json({ error: 'Commercial Bank of Ethiopia (CBE) Transaction / Reference ID is required.' });
    }

    const duplicateTx = deposits.find(d =>
      (d.referenceNumber && d.referenceNumber.toLowerCase() === cleanRef.toLowerCase()) ||
      (d.txHash && d.txHash.toLowerCase() === cleanRef.toLowerCase())
    );
    if (duplicateTx) {
      return res.status(400).json({
        error: `Bank Reference ID "${cleanRef}" has already been submitted (Status: ${duplicateTx.status}). Duplicate submissions are not permitted.`
      });
    }

    if (!cleanSlip) {
      return res.status(400).json({ error: 'Payment screenshot / receipt slip is required.' });
    }

    const cleanDate = (depositDate || '').trim() || new Date().toISOString().slice(0, 10);
    const depositId = generateUniqueId('DEP-ETB');
    const prevEtbBal = user.etbBalance || 0;

    const newDeposit: DepositRequest = {
      id: depositId,
      userId: user.id,
      username: user.username,
      userEmail: user.email,
      userPhone: user.phone,
      userBalanceAtRequest: prevEtbBal,
      currentUserBalance: prevEtbBal,
      amount: depAmount,
      currency: 'ETB',
      network: 'CBE Bank Transfer',
      bankName: ETB_CBE_BANK_INFO.bankName,
      accountHolder: ETB_CBE_BANK_INFO.accountHolder,
      accountNumber: ETB_CBE_BANK_INFO.accountNumber,
      referenceNumber: cleanRef,
      depositDate: cleanDate,
      paymentSlipUrl: cleanSlip,
      txHash: cleanRef,
      txUid: cleanRef,
      status: 'Pending',
      createdAt: new Date().toISOString()
    };

    deposits.unshift(newDeposit);

    const txnId = generateUniqueId('TXN-DEP-ETB');
    transactions.unshift({
      id: txnId,
      userId: user.id,
      type: 'deposit',
      category: 'deposit',
      amount: depAmount,
      currency: 'ETB',
      network: 'CBE Bank Transfer',
      previousBalance: prevEtbBal,
      newBalance: prevEtbBal,
      status: 'pending',
      title: 'CBE Bank ETB Deposit Request',
      description: `Deposit request of ${depAmount.toLocaleString()} ETB via Commercial Bank of Ethiopia (Ref: ${cleanRef}, Date: ${cleanDate}). Pending manual Admin verification.`,
      txHash: cleanRef,
      createdAt: new Date().toISOString()
    });

    recalculateUserState(user.id);
    persistDb(`ETB Deposit Request Submitted (Pending Admin Approval): ${depAmount.toLocaleString()} ETB by ${user.username}`);

    broadcastAdminActivity({
      type: 'RECHARGE_SUBMITTED',
      title: 'New ETB CBE Deposit Request',
      description: `Member ${user.username} submitted ETB deposit #${depositId} for ${depAmount.toLocaleString()} ETB (CBE Ref: ${cleanRef})`,
      performedBy: `member:${user.username}`,
      targetType: 'deposit',
      targetId: depositId,
      data: newDeposit
    });

    return res.json({
      success: true,
      message: `ETB deposit request of ${depAmount.toLocaleString()} ETB submitted successfully! Status is Pending manual Admin verification.`,
      deposit: newDeposit,
      user
    });
  }

  // System A: USD / USDT Crypto Deposit
  const minUsdDep = currencyConfig.usdMinDeposit || 10;
  if (isNaN(depAmount) || depAmount < minUsdDep) {
    return res.status(400).json({ error: `Minimum recharge amount for USDT is $${minUsdDep.toFixed(2)} USDT` });
  }

  const cleanNetwork = (network || 'TRC20').toUpperCase();
  if (cleanNetwork !== 'BEP20' && cleanNetwork !== 'TRC20') {
    return res.status(400).json({ error: 'Please select a valid network: BEP20 (USDT) or TRC20 (USDT)' });
  }

  const cleanRef = (referenceNumber || txHash || '').trim();
  if (!cleanRef) {
    return res.status(400).json({
      error: 'Blockchain TxID / Transaction Hash is required'
    });
  }

  const duplicateTx = deposits.find(d =>
    (d.referenceNumber && d.referenceNumber.toLowerCase() === cleanRef.toLowerCase()) ||
    (d.txHash && d.txHash.toLowerCase() === cleanRef.toLowerCase())
  );
  if (duplicateTx) {
    return res.status(400).json({
      error: `This Transaction Hash / Reference "${cleanRef}" has already been submitted (Status: ${duplicateTx.status}). Duplicate submissions are not permitted.`
    });
  }

  if (!cleanSlip) {
    return res.status(400).json({ error: 'Payment slip receipt upload is required' });
  }

  const platformAddress = cleanNetwork === 'BEP20' ? PLATFORM_WALLETS.BEP20 : PLATFORM_WALLETS.TRC20;
  const depositId = generateUniqueId('DEP-USD');
  const prevUsdBal = user.usdBalance || 0;

  const newDeposit: DepositRequest = {
    id: depositId,
    userId: user.id,
    username: user.username,
    userEmail: user.email,
    userPhone: user.phone,
    userBalanceAtRequest: prevUsdBal,
    currentUserBalance: prevUsdBal,
    amount: depAmount,
    currency: 'USD',
    network: cleanNetwork,
    bankName: `USDT (${cleanNetwork})`,
    accountHolder: `${cleanNetwork} USDT Deposit`,
    accountNumber: platformAddress,
    referenceNumber: cleanRef,
    paymentSlipUrl: cleanSlip,
    txHash: cleanRef,
    txUid: cleanRef,
    walletAddress: platformAddress,
    status: 'Pending',
    createdAt: new Date().toISOString()
  };

  deposits.unshift(newDeposit);

  const txnId = generateUniqueId('TXN-DEP-USD');
  transactions.unshift({
    id: txnId,
    userId: user.id,
    type: 'deposit',
    category: 'deposit',
    amount: depAmount,
    currency: 'USD',
    network: cleanNetwork,
    previousBalance: prevUsdBal,
    newBalance: prevUsdBal,
    status: 'pending',
    title: `USDT (${cleanNetwork}) Recharge Request`,
    description: `Recharge request of $${depAmount.toFixed(2)} USDT via ${cleanNetwork} (TxID: ${cleanRef}). Pending manual Admin review and on-chain verification.`,
    txHash: cleanRef,
    createdAt: new Date().toISOString()
  });

  recalculateUserState(user.id);
  persistDb(`Recharge Request Submitted (Pending Admin Approval): $${depAmount} USDT by ${user.username}`);

  broadcastAdminActivity({
    type: 'RECHARGE_SUBMITTED',
    title: 'New USDT Recharge Request',
    description: `Member ${user.username} submitted recharge #${depositId} for $${depAmount.toFixed(2)} USDT (${cleanNetwork})`,
    performedBy: `member:${user.username}`,
    targetType: 'deposit',
    targetId: depositId,
    data: newDeposit
  });

  res.json({
    success: true,
    message: `Recharge request of $${depAmount.toFixed(2)} USDT submitted successfully! Status is Pending manual Admin review and approval.`,
    deposit: newDeposit,
    user
  });
});

// POST Create Withdrawal Request
// System A USD: BEP20 / TRC20 USDT (min $6 USDT)
// System B ETB: Ethiopian Local Bank OR Admin-configured Crypto USDT payout (strictly from ETB wallet)
app.post('/api/finance/withdraw', (req, res) => {
  const {
    amount,
    currency = 'USD',
    network = 'TRC20',
    walletAddress,
    payoutMethod = 'BANK',
    bankName,
    accountHolder,
    accountNumber
  } = req.body;

  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  const wdAmount = parseFloat(amount);
  const wdCurrency: CurrencyCode = String(currency).toUpperCase() === 'ETB' ? 'ETB' : 'USD';

  if (wdCurrency === 'ETB') {
    const minEtbWd = currencyConfig.etbMinWithdrawal || 500;
    if (isNaN(wdAmount) || wdAmount < minEtbWd) {
      return res.status(400).json({ error: `Minimum ETB withdrawal amount is ${minEtbWd.toLocaleString()} ETB` });
    }

    const availableEtb = typeof user.etbBalance === 'number' ? user.etbBalance : 0;
    if (availableEtb < wdAmount) {
      return res.status(400).json({
        error: `Insufficient ETB available balance (${availableEtb.toLocaleString()} ETB). Cannot withdraw ${wdAmount.toLocaleString()} ETB.`
      });
    }

    const pendingEtbWd = withdrawals.find(w => w.userId === user.id && (w.currency || 'USD') === 'ETB' && w.status === 'Pending');
    if (pendingEtbWd) {
      return res.status(400).json({
        error: `You already have a pending ETB withdrawal request (#${pendingEtbWd.id} for ${pendingEtbWd.amount.toLocaleString()} ETB). Please await Admin review before submitting another ETB request.`
      });
    }

    const method: 'BANK' | 'CRYPTO' = String(payoutMethod).toUpperCase() === 'CRYPTO' ? 'CRYPTO' : 'BANK';
    const feeRate = currencyConfig.etbWithdrawalFeeRate ?? 0.05;
    const fee = Number((wdAmount * feeRate).toFixed(2));
    const netAmount = Number((wdAmount - fee).toFixed(2));

    let wdBankName = '';
    let wdAccountHolder = '';
    let wdAccountNumber = '';
    let wdNetwork = 'ETB Bank';
    let wdWalletAddress: string | undefined = undefined;
    let conversionRateUsed: number | undefined = undefined;
    let usdEquivalentAmount: number | undefined = undefined;

    if (method === 'CRYPTO') {
      if (!currencyConfig.etbCryptoWithdrawEnabled) {
        return res.status(403).json({ error: 'ETB to Crypto (USDT) withdrawal payout is currently disabled by Administrator.' });
      }
      const cleanNetwork = (network || 'TRC20').toUpperCase();
      if (cleanNetwork !== 'BEP20' && cleanNetwork !== 'TRC20') {
        return res.status(400).json({ error: 'Please select a valid crypto network: BEP20 (USDT) or TRC20 (USDT)' });
      }
      const cleanAddress = (walletAddress || '').trim();
      if (!cleanAddress) {
        return res.status(400).json({ error: 'Destination USDT wallet address is required for Crypto payout.' });
      }
      const rate = currencyConfig.etbToUsdRate > 0 ? currencyConfig.etbToUsdRate : 125;
      conversionRateUsed = rate;
      usdEquivalentAmount = Number((netAmount / rate).toFixed(2));
      wdBankName = `ETB -> USDT (${cleanNetwork})`;
      wdAccountHolder = `${user.username} (${cleanNetwork})`;
      wdAccountNumber = cleanAddress;
      wdNetwork = cleanNetwork;
      wdWalletAddress = cleanAddress;
    } else {
      wdBankName = (bankName || '').trim();
      wdAccountHolder = (accountHolder || '').trim();
      wdAccountNumber = (accountNumber || '').trim();
      if (!wdBankName || !wdAccountHolder || !wdAccountNumber) {
        return res.status(400).json({ error: 'Ethiopian Bank name, account holder name, and bank account number are required.' });
      }
    }

    const previousEtb = availableEtb;
    user.etbBalance = Number((availableEtb - wdAmount).toFixed(2));
    user.etbFrozenBalance = Number(((user.etbFrozenBalance || 0) + wdAmount).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + user.etbFrozenBalance).toFixed(2));

    const txId = generateUniqueId('WD-ETB');
    const newWd: WithdrawalRequest = {
      id: txId,
      userId: user.id,
      username: user.username,
      userEmail: user.email || `${user.username.toLowerCase()}@member.jambase.vip`,
      userPhone: user.phone || '',
      userBalanceAtRequest: previousEtb,
      currentUserBalance: user.etbBalance,
      amount: wdAmount,
      currency: 'ETB',
      fee,
      netAmount,
      payoutMethod: method,
      conversionRateUsed,
      usdEquivalentAmount,
      bankName: wdBankName,
      accountHolder: wdAccountHolder,
      accountNumber: wdAccountNumber,
      walletAddress: wdWalletAddress,
      network: wdNetwork,
      status: 'Pending',
      createdAt: new Date().toISOString(),
      txId: `${txId}-ETB`
    };

    withdrawals.unshift(newWd);

    const txnId = generateUniqueId('TXN-WD-ETB');
    const feePct = (feeRate * 100).toFixed(1).replace(/\.0$/, '');
    const payoutSummary = method === 'CRYPTO'
      ? `Net: ${netAmount.toLocaleString()} ETB (~$${usdEquivalentAmount?.toFixed(2)} USDT @ ${conversionRateUsed} ETB/USDT) to ${wdNetwork} (${wdAccountNumber})`
      : `Net: ${netAmount.toLocaleString()} ETB (${feePct}% Fee: ${fee.toLocaleString()} ETB) to ${wdBankName} (${wdAccountNumber} - ${wdAccountHolder})`;

    transactions.unshift({
      id: txnId,
      userId: user.id,
      type: 'withdrawal',
      category: 'withdrawal',
      amount: wdAmount,
      currency: 'ETB',
      fee,
      network: wdNetwork,
      previousBalance: previousEtb,
      newBalance: user.etbBalance,
      status: 'pending',
      title: method === 'CRYPTO' ? `ETB Crypto Payout Request (${wdNetwork})` : `Ethiopian Bank Withdrawal (${wdBankName})`,
      description: `${payoutSummary}. Reserved in ETB frozen balance pending Admin review.`,
      createdAt: new Date().toISOString()
    });

    recalculateUserState(user.id);
    persistDb(`ETB Withdrawal Requested (Pending Admin Approval): ${wdAmount.toLocaleString()} ETB by ${user.username}`);

    broadcastAdminActivity({
      type: 'WITHDRAWAL_REQUESTED',
      title: 'New ETB Withdrawal Request',
      description: `Member ${user.username} requested ETB withdrawal #${txId} for ${wdAmount.toLocaleString()} ETB (${method === 'CRYPTO' ? `Crypto ~ $${usdEquivalentAmount} USDT` : wdBankName})`,
      performedBy: `member:${user.username}`,
      targetType: 'withdrawal',
      targetId: txId,
      data: newWd
    });

    return res.json({
      success: true,
      message: `ETB withdrawal request for ${wdAmount.toLocaleString()} ETB submitted successfully. Reserved in ETB frozen balance pending Admin review.`,
      withdrawal: newWd,
      user
    });
  }

  // System A: USD / USDT Withdrawal
  const minUsdWd = currencyConfig.usdMinWithdrawal || 6;
  if (isNaN(wdAmount) || wdAmount < minUsdWd) {
    return res.status(400).json({ error: `Minimum withdrawal amount is $${minUsdWd.toFixed(2)} USDT` });
  }

  const availableBal = typeof user.usdBalance === 'number' ? user.usdBalance : 0;
  if (availableBal < wdAmount) {
    return res.status(400).json({
      error: `Insufficient USD available balance ($${availableBal.toFixed(2)} USDT). Cannot withdraw $${wdAmount.toFixed(2)} USDT.`
    });
  }

  const cleanAddress = (walletAddress || '').trim();
  if (!cleanAddress) {
    return res.status(400).json({ error: 'Destination USDT wallet address is required' });
  }

  const cleanNetwork = (network || 'TRC20').toUpperCase();
  if (cleanNetwork !== 'BEP20' && cleanNetwork !== 'TRC20') {
    return res.status(400).json({ error: 'Please select a valid network: BEP20 (USDT) or TRC20 (USDT)' });
  }

  const pendingWd = withdrawals.find(w => w.userId === user.id && (w.currency || 'USD') === 'USD' && w.status === 'Pending');
  if (pendingWd) {
    return res.status(400).json({
      error: `You already have a pending USD withdrawal request (#${pendingWd.id} for $${pendingWd.amount.toFixed(2)} USDT). Please await Admin audit approval before submitting another request.`
    });
  }

  const usdFeeRate = currencyConfig.usdWithdrawalFeeRate ?? 0.05;
  const fee = Number((wdAmount * usdFeeRate).toFixed(2));
  const netAmount = Number((wdAmount - fee).toFixed(2));

  const previousBalance = availableBal;
  user.usdBalance = Number((availableBal - wdAmount).toFixed(2));
  user.usdFrozenBalance = Number(((user.usdFrozenBalance || 0) + wdAmount).toFixed(2));
  user.usdTotalAssets = Number((user.usdBalance + user.usdFrozenBalance).toFixed(2));

  const txId = generateUniqueId('WD-USD');

  const newWd: WithdrawalRequest = {
    id: txId,
    userId: user.id,
    username: user.username,
    userEmail: user.email || `${user.username.toLowerCase()}@member.jambase.vip`,
    userPhone: user.phone || '',
    userBalanceAtRequest: previousBalance,
    currentUserBalance: user.usdBalance,
    amount: wdAmount,
    currency: 'USD',
    payoutMethod: 'CRYPTO',
    fee,
    netAmount,
    bankName: `USDT (${cleanNetwork})`,
    accountHolder: `${user.username} (${cleanNetwork})`,
    accountNumber: cleanAddress,
    walletAddress: cleanAddress,
    network: cleanNetwork,
    status: 'Pending',
    createdAt: new Date().toISOString(),
    txId: `${txId}-USD`
  };

  withdrawals.unshift(newWd);

  const txnId = generateUniqueId('TXN-WD-USD');
  transactions.unshift({
    id: txnId,
    userId: user.id,
    type: 'withdrawal',
    category: 'withdrawal',
    amount: wdAmount,
    currency: 'USD',
    fee,
    network: cleanNetwork,
    previousBalance,
    newBalance: user.usdBalance,
    status: 'pending',
    title: `USDT (${cleanNetwork}) Withdrawal Request`,
    description: `Net payout: $${netAmount.toFixed(2)} USDT (Fee: $${fee.toFixed(2)} USDT) to ${cleanNetwork} (${cleanAddress}). Reserved in USD frozen balance pending Admin review.`,
    createdAt: new Date().toISOString()
  });

  recalculateUserState(user.id);
  persistDb(`Withdrawal Requested (Pending Admin Approval): $${wdAmount} USDT by ${user.username}`);

  broadcastAdminActivity({
    type: 'WITHDRAWAL_REQUESTED',
    title: 'New USD Withdrawal Request',
    description: `Member ${user.username} requested withdrawal #${txId} for $${wdAmount.toFixed(2)} USDT (${cleanNetwork})`,
    performedBy: `member:${user.username}`,
    targetType: 'withdrawal',
    targetId: txId,
    data: newWd
  });

  res.json({
    success: true,
    message: `Withdrawal request for $${wdAmount.toFixed(2)} USDT submitted successfully. Funds held in frozen balance pending Admin review.`,
    withdrawal: newWd,
    user
  });
});

// GET Team & Referrals (Task Commission tiers: Level A 16% / Level B 8% / Level C 4%)
app.get('/api/team', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  
  const userReferrals = getReferralsForUser(user);
  const userTaskCommissions = taskCommissions.filter(tc => tc.uplineUserId === user.id);
  const sumLevel = (cur: CurrencyCode, lvl: 'A' | 'B' | 'C') =>
    Number(userTaskCommissions.filter(tc => tc.currency === cur && tc.level === lvl).reduce((s, r) => s + r.commissionAmount, 0).toFixed(2));

  res.json({
    user,
    referrals: userReferrals,
    commissionRates: {
      tier1: 0.16, // 16% Level A direct
      tier2: 0.08, // 8% Level B
      tier3: 0.04  // 4% Level C
    },
    taskCommissionSummary: {
      USD: {
        total: user.usdTotalTaskCommission || 0,
        today: user.todayUsdTaskCommission || 0,
        levelA: sumLevel('USD', 'A'),
        levelB: sumLevel('USD', 'B'),
        levelC: sumLevel('USD', 'C')
      },
      ETB: {
        total: user.etbTotalTaskCommission || 0,
        today: user.todayEtbTaskCommission || 0,
        levelA: sumLevel('ETB', 'A'),
        levelB: sumLevel('ETB', 'B'),
        levelC: sumLevel('ETB', 'C')
      },
      recentRecords: userTaskCommissions.slice(0, 30)
    },
    summary: {
      directValidCount: userReferrals.filter(r => r.level === 1 && r.isValid).length,
      directTotalCount: userReferrals.filter(r => r.level === 1).length,
      level2Count: userReferrals.filter(r => r.level === 2).length,
      level3Count: userReferrals.filter(r => r.level === 3).length,
      totalTeamDeposit: userReferrals.reduce((sum, r) => sum + r.totalDeposit, 0)
    }
  });
});

// GET Tasks (Strictly the 4 Referral & Activation Milestone Tasks)
app.get('/api/tasks', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const userReferrals = getReferralsForUser(user);
  const validDirectCount = userReferrals.filter(r => r.level === 1 && r.isValid).length;
  const claimedIds = user.claimedTaskIds || [];

  const dynamicTasks: TaskItem[] = [
    {
      id: 'task-invite-5',
      title: 'Invite 5 Valid Members',
      description: 'Invite 5 valid direct members ($30+ USDT) to claim $15.00 USDT reward',
      rewardAmount: 15,
      rewardType: 'balance',
      progress: Math.min(5, validDirectCount),
      maxProgress: 5,
      isCompleted: validDirectCount >= 5,
      isClaimed: claimedIds.includes('task-invite-5'),
      icon: 'Users',
      category: 'growth'
    },
    {
      id: 'task-invite-10',
      title: 'Invite 10 Valid Members',
      description: 'Invite 10 valid direct members ($30+ USDT) to claim $50.00 USDT reward',
      rewardAmount: 50,
      rewardType: 'balance',
      progress: Math.min(10, validDirectCount),
      maxProgress: 10,
      isCompleted: validDirectCount >= 10,
      isClaimed: claimedIds.includes('task-invite-10'),
      icon: 'Users',
      category: 'growth'
    },
    {
      id: 'task-invite-20',
      title: 'Invite 20 Valid Members',
      description: 'Invite 20 valid direct members ($30+ USDT) to claim $120.00 USDT reward',
      rewardAmount: 120,
      rewardType: 'balance',
      progress: Math.min(20, validDirectCount),
      maxProgress: 20,
      isCompleted: validDirectCount >= 20,
      isClaimed: claimedIds.includes('task-invite-20'),
      icon: 'Users',
      category: 'growth'
    },
    {
      id: 'task-invite-50',
      title: 'Invite 50 Valid Members',
      description: 'Invite 50 valid direct members ($30+ USDT) to claim $300.00 USDT reward',
      rewardAmount: 300,
      rewardType: 'balance',
      progress: Math.min(50, validDirectCount),
      maxProgress: 50,
      isCompleted: validDirectCount >= 50,
      isClaimed: claimedIds.includes('task-invite-50'),
      icon: 'Users',
      category: 'growth'
    },
    {
      id: 'task-invite-100',
      title: 'Invite 100 Valid Members',
      description: 'Invite 100 valid direct members ($30+ USDT) to claim $1,000.00 USDT reward',
      rewardAmount: 1000,
      rewardType: 'balance',
      progress: Math.min(100, validDirectCount),
      maxProgress: 100,
      isCompleted: validDirectCount >= 100,
      isClaimed: claimedIds.includes('task-invite-100'),
      icon: 'Users',
      category: 'growth'
    }
  ];

  res.json(dynamicTasks);
});

// POST Task Claim - Claim $15 / $50 / $120 / $300 / $1,000 USDT reward when condition is completed
app.post('/api/tasks/claim', (req, res) => {
  const { taskId } = req.body;
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (!user.claimedTaskIds) {
    user.claimedTaskIds = [];
  }

  if (user.claimedTaskIds.includes(taskId)) {
    return res.status(400).json({ error: 'This task reward has already been claimed!' });
  }

  const userReferrals = getReferralsForUser(user);
  const validDirectCount = userReferrals.filter(r => r.level === 1 && r.isValid).length;

  let rewardAmount = 0;
  let requiredMembers = 0;
  let taskTitle = '';

  if (taskId === 'task-invite-5') {
    requiredMembers = 5;
    rewardAmount = 15;
    taskTitle = 'Invite 5 Valid Members';
  } else if (taskId === 'task-invite-10') {
    requiredMembers = 10;
    rewardAmount = 50;
    taskTitle = 'Invite 10 Valid Members';
  } else if (taskId === 'task-invite-20') {
    requiredMembers = 20;
    rewardAmount = 120;
    taskTitle = 'Invite 20 Valid Members';
  } else if (taskId === 'task-invite-50') {
    requiredMembers = 50;
    rewardAmount = 300;
    taskTitle = 'Invite 50 Valid Members';
  } else if (taskId === 'task-invite-100') {
    requiredMembers = 100;
    rewardAmount = 1000;
    taskTitle = 'Invite 100 Valid Members';
  } else {
    return res.status(400).json({ error: 'Invalid task ID' });
  }

  if (validDirectCount < requiredMembers) {
    return res.status(400).json({
      error: `Required condition not yet met! You have ${validDirectCount} / ${requiredMembers} valid direct members. Condition requires ${requiredMembers} active direct members ($30+ USDT).`
    });
  }

  // Grant personal milestone reward to USD available balance (never triggers Task Commission)
  const prevUsd = user.usdBalance || 0;
  user.claimedTaskIds.push(taskId);
  user.usdBalance = Number((prevUsd + rewardAmount).toFixed(2));
  user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
  user.usdTotalEarnedIncome = Number(((user.usdTotalEarnedIncome || 0) + rewardAmount).toFixed(2));
  user.balance = user.activeCurrency === 'ETB' ? (user.etbBalance || 0) : user.usdBalance;
  user.totalEarnedIncome = user.activeCurrency === 'ETB' ? (user.etbTotalEarnedIncome || 0) : user.usdTotalEarnedIncome;
  user.totalAssets = user.activeCurrency === 'ETB' ? (user.etbTotalAssets || 0) : user.usdTotalAssets;

  const taskTxId = generateUniqueId('TXN-TASK');
  const taskIncId = generateUniqueId('INC-TASK');

  // Add transaction
  transactions.unshift({
    id: taskTxId,
    userId: user.id,
    type: 'task_reward',
    category: 'task_reward',
    amount: rewardAmount,
    currency: 'USD',
    previousBalance: prevUsd,
    newBalance: user.usdBalance,
    status: 'completed',
    title: `Task Reward: ${taskTitle}`,
    description: `Claimed +$${rewardAmount.toFixed(2)} USDT directly to available balance`,
    createdAt: new Date().toISOString()
  });

  // Add Income record with clean 'task_reward' categoryType
  incomeRecords.unshift({
    id: taskIncId,
    userId: user.id,
    ticketName: taskTitle,
    categoryType: 'task_reward',
    previousBalance: prevUsd,
    incomeAmount: rewardAmount,
    currency: 'USD',
    vipLevel: user.vipLevel,
    dailyRate: 0,
    newBalance: user.usdBalance,
    timestamp: new Date().toISOString(),
    status: 'credited',
    transactionId: taskTxId,
    notes: `Task Milestone Reward: ${taskTitle} (+$${rewardAmount.toFixed(2)} USDT)`
  });

  recalculateUserState(user.id);
  persistDb(`Task Claimed: ${taskTitle}`);

  res.json({
    success: true,
    message: `Congratulations! Successfully claimed $${rewardAmount.toFixed(2)} USDT reward for ${taskTitle}!`,
    rewardAmount,
    user
  });
});

// POST Daily Attendance Check-in (Welfare Center: Claim 1.00 USDT once daily)
app.post('/api/welfare/attendance', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  const todayStr = new Date().toISOString().slice(0, 10);
  if (user.lastAttendanceClaimDate === todayStr) {
    return res.status(400).json({ 
      error: 'Today\'s daily attendance reward ($1.00 USDT) has already been claimed. Please come back tomorrow!' 
    });
  }

  user.lastAttendanceClaimDate = todayStr;
  user.attendanceStreak = (user.attendanceStreak || 0) + 1;
  const rewardAmount = 1.00;
  const prevUsd = user.usdBalance || 0;
  user.usdBalance = Number((prevUsd + rewardAmount).toFixed(2));
  user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
  user.usdTotalEarnedIncome = Number(((user.usdTotalEarnedIncome || 0) + rewardAmount).toFixed(2));
  user.balance = user.activeCurrency === 'ETB' ? (user.etbBalance || 0) : user.usdBalance;
  user.totalEarnedIncome = user.activeCurrency === 'ETB' ? (user.etbTotalEarnedIncome || 0) : user.usdTotalEarnedIncome;
  user.totalAssets = user.activeCurrency === 'ETB' ? (user.etbTotalAssets || 0) : user.usdTotalAssets;

  transactions.unshift({
    id: generateUniqueId('TXN-ATTEND'),
    userId: user.id,
    type: 'task_reward',
    category: 'task_reward',
    amount: rewardAmount,
    currency: 'USD',
    previousBalance: prevUsd,
    newBalance: user.usdBalance,
    status: 'completed',
    title: 'Daily Attendance Reward',
    description: `Claimed +$1.00 USDT daily check-in bonus (Streak Day ${user.attendanceStreak})`,
    createdAt: new Date().toISOString()
  });

  recalculateUserState(user.id);
  persistDb('Daily Attendance Check-in Claimed');

  res.json({
    success: true,
    message: 'Successfully claimed $1.00 USDT Daily Attendance Reward!',
    rewardAmount: 1.00,
    attendanceStreak: user.attendanceStreak,
    user
  });
});

// POST Auth Register with Country Code, Phone/User, Password, and Optional Preferred Currency ('USD' | 'ETB')
app.post('/api/auth/register', (req, res) => {
  const { username, countryCode, phone, password, referralCode, preferredCurrency } = req.body;
  if (!username || !phone || !password) {
    return res.status(400).json({ error: 'Username, phone number, and password are required' });
  }

  const cleanUsername = username.trim();
  let dial = (countryCode || '+92').trim();
  if (!dial.startsWith('+')) dial = `+${dial}`;
  const dialDigits = dial.replace('+', '');

  let rawPhone = phone.trim().replace(/[\s()-]/g, '');
  if (rawPhone.startsWith('+')) {
    if (rawPhone.startsWith(dial)) {
      rawPhone = rawPhone.slice(dial.length);
    }
  } else if (rawPhone.startsWith(dialDigits)) {
    rawPhone = rawPhone.slice(dialDigits.length);
  }
  if (rawPhone.startsWith('0') && rawPhone.length > 8) {
    rawPhone = rawPhone.slice(1);
  }
  const cleanPhone = `${dial} ${rawPhone}`;

  // Check if username or phone already exists
  const existingUser = Object.values(users).find(
    u => u.username.toLowerCase() === cleanUsername.toLowerCase() ||
         (u.phone && (u.phone === cleanPhone || u.phone.replace(/[\s()-]/g, '') === `${dial}${rawPhone}`))
  );
  if (existingUser) {
    return res.status(400).json({ error: `An account with username "${cleanUsername}" or this phone number already exists.` });
  }

  // Generate unique User ID
  const cleanUserId = `usr-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

  // Check inviter if referralCode provided
  let uplineId: string | undefined = undefined;
  let inviterUser: User | undefined = undefined;
  if (referralCode && referralCode.trim()) {
    const cleanRef = referralCode.trim().toUpperCase();
    inviterUser = Object.values(users).find(
      u => u.referralCode && u.referralCode.trim().toUpperCase() === cleanRef
    );
    if (inviterUser) {
      uplineId = inviterUser.id;
    } else {
      return res.status(400).json({
        error: `Invalid Invitation / Referral Code "${cleanRef}". Please verify the code provided by your sponsor.`
      });
    }
  }

  const chosenCurrency: CurrencyCode = String(preferredCurrency || '').toUpperCase() === 'ETB' ? 'ETB' : 'USD';

  // Create clean fresh slate user record with strictly zero balances in both USD and ETB
  const newUser: User & { password?: string; inviterId?: string } = {
    id: cleanUserId,
    username: cleanUsername,
    password: password.trim(),
    email: `${cleanUsername.toLowerCase().replace(/[^a-z0-9]/g, '')}@jambase.vip`,
    avatar: `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80`,
    phone: cleanPhone,
    walletAddress: '',
    balance: 0.0,
    frozenBalance: 0.0,
    usdBalance: 0.0,
    usdFrozenBalance: 0.0,
    usdTotalAssets: 0.0,
    etbBalance: 0.0,
    etbFrozenBalance: 0.0,
    etbTotalAssets: 0.0,
    etbVipLevel: 1,
    activeCurrency: chosenCurrency,
    totalAssets: 0.0,
    vipLevel: 1,
    referralCode: `JB${Math.floor(100000 + Math.random() * 900000)}`,
    referredBy: inviterUser ? inviterUser.referralCode : (referralCode ? referralCode.trim().toUpperCase() : undefined),
    inviterId: uplineId,
    validDirectMembersCount: 0,
    totalTeamMembersCount: 0,
    totalTeamDeposit: 0.0,
    isIncomePaused: true,
    isEtbIncomePaused: true,
    autoCompound: true,
    totalEarnedIncome: 0.0,
    todayTicketIncome: 0.0,
    todayConcertIncome: 0.0,
    todayFinancialIncome: 0.0,
    recordExpenditure: 0.0,
    concertExpenditure: 0.0,
    financialExpenditure: 0.0,
    createdAt: new Date().toISOString(),
    isAdmin: false
  };

  users[cleanUserId] = newUser;

  // If referred by another user, immediately attach to upline's 3-tier hierarchy (Level A, B, C)
  if (uplineId && inviterUser) {
    const resolvedUplines = resolveThreeLevelUplines(cleanUserId);
    for (const up of resolvedUplines) {
      const prefix = up.tier === 1 ? 'ref' : `ref-lvl${up.tier}`;
      referrals.push({
        id: `${prefix}-${cleanUserId}`,
        userId: up.uplineId,
        uplineId: up.uplineId,
        username: newUser.username,
        email: newUser.email,
        avatar: newUser.avatar,
        registeredAt: newUser.createdAt,
        totalDeposit: 0,
        totalPurchases: 0,
        balance: 0,
        isValid: false,
        disqualifiedReason: 'Pending initial recharge ($30+ USD or 2,000+ ETB)',
        level: up.tier
      });
      recalculateUserState(up.uplineId);
    }
  }

  recalculateUserState(cleanUserId);
  persistDb(`New Member Registered: ${cleanUsername} (ID: ${cleanUserId}, Inviter: ${newUser.referredBy || 'Direct'})`, true);

  // Instantly broadcast new registration to connected Admin Panels
  broadcastAdminActivity({
    type: 'MEMBER_REGISTER',
    title: 'New Member Registered',
    description: `Member ${cleanUsername} registered successfully (${cleanPhone}). Sponsor: ${newUser.referredBy || 'Direct'}. Initial Team: 0 members.`,
    performedBy: `member:${cleanUsername}`,
    targetType: 'user',
    targetId: cleanUserId,
    data: {
      id: cleanUserId,
      username: cleanUsername,
      phone: cleanPhone,
      referredBy: newUser.referredBy,
      createdAt: newUser.createdAt
    }
  });

  res.json({
    success: true,
    message: 'Account registered successfully! Welcome to HBO JAMBASE MUSIC.',
    user: users[cleanUserId],
    token: `jwt-${cleanUserId}-${Date.now()}`
  });
});

// GET Telegram Customer Service Configuration & Support Info
app.get('/api/support/telegram', (req, res) => {
  res.json({
    success: true,
    telegram: telegramSupportConfig
  });
});

// ==========================================
// ADMIN CREDENTIALS & TOKEN SESSIONS
// ==========================================
const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'JamBase#VIP2026!Adm99x$Secure';
const activeAdminSessions = new Set<string>();

/**
 * Middleware: Enforce Admin Session Authentication
 */
function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers['authorization'] || '';
  const customHeader = (req.headers['x-admin-token'] as string) || '';
  let token = customHeader;
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  if (!token || !activeAdminSessions.has(token)) {
    return res.status(401).json({
      error: 'Unauthorized: Valid VIP Admin authentication token is required to access administrative controls.'
    });
  }
  next();
}

// POST Admin Login
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Admin username and password are required' });
  }

  if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Invalid admin credentials. Access denied.' });
  }

  const token = `adm_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  activeAdminSessions.add(token);

  res.json({
    success: true,
    message: 'Admin authenticated successfully',
    token,
    admin: {
      username: ADMIN_USERNAME,
      role: 'VIP_SUPER_ADMIN',
      loginTime: new Date().toISOString()
    }
  });
});

// GET Admin Verify Token
app.get('/api/admin/verify', requireAdminAuth, (req, res) => {
  res.json({
    success: true,
    authenticated: true,
    username: ADMIN_USERNAME
  });
});

// POST Admin Logout
app.post('/api/admin/logout', (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  const customHeader = (req.headers['x-admin-token'] as string) || '';
  let token = customHeader;
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (token) {
    activeAdminSessions.delete(token);
  }
  res.json({ success: true, message: 'Admin logged out successfully' });
});

// POST Admin Update Telegram Support Username
app.post('/api/admin/telegram', requireAdminAuth, (req, res) => {
  const { username, channelUsername } = req.body;
  if (username) {
    const cleanUser = username.startsWith('@') ? username : `@${username}`;
    telegramSupportConfig.username = cleanUser;
    telegramSupportConfig.link = `https://t.me/${cleanUser.replace('@', '')}`;
  }
  if (channelUsername) {
    const cleanChan = channelUsername.startsWith('@') ? channelUsername : `@${channelUsername}`;
    telegramSupportConfig.channelUsername = cleanChan;
    telegramSupportConfig.channelLink = `https://t.me/${cleanChan.replace('@', '')}`;
  }

  persistDb(`Admin Updated Telegram Support: ${telegramSupportConfig.username}`);

  res.json({
    success: true,
    message: 'Telegram customer support settings updated',
    telegram: telegramSupportConfig
  });
});

// POST Auth Login
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username/phone and password are required' });
  }

  const cleanUserQuery = username.trim().toLowerCase();
  const allUsers = Object.values(users);
  
  // Find matching user by username, phone or email
  const matchedUser = allUsers.find(u => 
    u.username.toLowerCase() === cleanUserQuery ||
    (u.phone && (u.phone.toLowerCase() === cleanUserQuery || u.phone.replace(/[^0-9]/g, '') === cleanUserQuery.replace(/[^0-9]/g, ''))) ||
    (u.email && u.email.toLowerCase() === cleanUserQuery)
  );

  if (!matchedUser) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  // If password exists, check it
  if ((matchedUser as any).password && (matchedUser as any).password !== password.trim()) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  // Recalculate user state
  const refreshedUser = recalculateUserState(matchedUser.id) || matchedUser;

  res.json({
    success: true,
    message: 'Logged in successfully!',
    user: refreshedUser,
    token: `jwt-${refreshedUser.id}-${Date.now()}`
  });
});

// GET Current Member Authenticated Session Validation
app.get('/api/auth/session', (req, res) => {
  const headerUserId = req.headers['x-user-id'] as string;
  const authHeader = req.headers['authorization'] || '';
  let tokenUserId = '';

  if (authHeader.startsWith('Bearer jwt-')) {
    const raw = authHeader.slice(7);
    const lastDash = raw.lastIndexOf('-');
    if (lastDash > 4) {
      tokenUserId = raw.substring(4, lastDash);
    }
  }

  const candidateId = (headerUserId && users[headerUserId])
    ? headerUserId
    : (tokenUserId && users[tokenUserId])
      ? tokenUserId
      : null;

  if (candidateId && users[candidateId]) {
    const user = recalculateUserState(candidateId);
    return res.json({
      success: true,
      authenticated: true,
      user
    });
  }

  return res.json({
    success: false,
    authenticated: false,
    user: null
  });
});

// ==========================================
// ADMIN CONTROL APIs
// ==========================================

// GET Admin Dashboard overview
app.get('/api/admin/overview', requireAdminAuth, (req, res) => {
  const allUsersList = Object.values(users);
  const activeMembers = allUsersList.filter(u => u.status !== 'suspended' && ((u.usdBalance || 0) > 0 || (u.etbBalance || 0) > 0 || (u.totalDeposit && u.totalDeposit > 0) || !u.isIncomePaused || !u.isEtbIncomePaused));

  const pendingWithdrawalsCount = withdrawals.filter(w => w.status === 'Pending').length;
  const approvedWithdrawalsCount = withdrawals.filter(w => w.status === 'Approved' || w.status === 'Completed').length;
  const rejectedWithdrawalsCount = withdrawals.filter(w => w.status === 'Rejected').length;

  const pendingDepositsCount = deposits.filter(d => d.status === 'Pending').length;
  const approvedDepositsCount = deposits.filter(d => d.status === 'Approved' || d.status === 'Completed').length;
  const rejectedDepositsCount = deposits.filter(d => d.status === 'Rejected').length;

  const enrichedWithdrawals = withdrawals.map(w => {
    const user = users[w.userId] || Object.values(users).find(u => u.username === w.username);
    const isEtb = (w.currency || 'USD') === 'ETB';
    const curBal = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? 0);
    return {
      ...w,
      currency: isEtb ? 'ETB' : 'USD',
      userEmail: w.userEmail || user?.email || `${(w.username || 'member').toLowerCase()}@member.jambase.vip`,
      userPhone: w.userPhone || user?.phone || '',
      userBalanceAtRequest: w.userBalanceAtRequest ?? curBal,
      currentUserBalance: curBal,
      txId: w.txId || `${w.id}-${isEtb ? 'ETB' : 'USDT'}`,
      txHash: w.txHash || `0x${crypto.createHash('sha256').update(w.id + (w.walletAddress || w.accountNumber || '')).digest('hex').slice(0, 32)}`
    };
  });

  const enrichedDeposits = deposits.map(d => {
    const user = users[d.userId] || Object.values(users).find(u => u.username === d.username);
    const isEtb = (d.currency || 'USD') === 'ETB';
    const curBal = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? 0);
    const tx = d.txHash || d.txUid || d.referenceNumber || `0x${crypto.createHash('sha256').update(d.id + (d.walletAddress || '')).digest('hex').slice(0, 32)}`;
    return {
      ...d,
      currency: isEtb ? 'ETB' : 'USD',
      userEmail: d.userEmail || user?.email || `${(d.username || 'member').toLowerCase()}@member.jambase.vip`,
      userPhone: d.userPhone || user?.phone || '',
      userBalanceAtRequest: d.userBalanceAtRequest ?? curBal,
      currentUserBalance: curBal,
      txHash: tx,
      txUid: d.txUid || tx
    };
  });

  const totalUsdBalance = Number(allUsersList.reduce((sum, u) => sum + (u.usdBalance || 0), 0).toFixed(2));
  const totalUsdAssets = Number(allUsersList.reduce((sum, u) => sum + ((u.usdBalance || 0) + (u.usdFrozenBalance || 0)), 0).toFixed(2));
  const totalEtbBalance = Number(allUsersList.reduce((sum, u) => sum + (u.etbBalance || 0), 0).toFixed(2));
  const totalEtbAssets = Number(allUsersList.reduce((sum, u) => sum + ((u.etbBalance || 0) + (u.etbFrozenBalance || 0)), 0).toFixed(2));

  res.json({
    totalUsers: allUsersList.length,
    totalRegisteredMembers: allUsersList.length,
    totalActiveMembers: activeMembers.length,
    totalTickets: tickets.length,
    activeTickets: tickets.filter(t => t.isActive).length,
    totalWithdrawals: withdrawals.length,
    pendingWithdrawals: pendingWithdrawalsCount,
    approvedWithdrawals: approvedWithdrawalsCount,
    rejectedWithdrawals: rejectedWithdrawalsCount,
    totalDeposits: deposits.length,
    pendingDeposits: pendingDepositsCount,
    approvedDeposits: approvedDepositsCount,
    rejectedDeposits: rejectedDepositsCount,
    totalReferrals: referrals.length,
    validReferrals: referrals.filter(r => r.isValid).length,
    totalPlatformBalance: totalUsdBalance,
    totalPlatformAssets: totalUsdAssets,
    totalUsdBalance,
    totalUsdAssets,
    totalEtbBalance,
    totalEtbAssets,
    currencyConfig,
    withdrawalsList: enrichedWithdrawals,
    depositsList: enrichedDeposits,
    referralsList: referrals,
    ticketsList: tickets,
    membersList: allUsersList,
    recentAuditLogs: auditLogs.slice(0, 50),
    serverTime: new Date().toISOString(),
    deployVerification: getVerificationStatus()
  });
});

// GET Real-Time SSE Stream for Admin Activity
app.get('/api/admin/events', (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  const customHeader = (req.headers['x-admin-token'] as string) || '';
  const queryToken = (req.query.token as string) || '';
  let token = customHeader || queryToken;
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  if (!token || !activeAdminSessions.has(token)) {
    return res.status(401).json({ error: 'Unauthorized: Admin authentication token required' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'Admin real-time sync active', timestamp: new Date().toISOString() })}\n\n`);
  adminSseClients.add(res);

  const pingInterval = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(pingInterval);
      adminSseClients.delete(res);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(pingInterval);
    adminSseClients.delete(res);
  });
});

// GET Complete Platform Audit Trail & History
app.get('/api/admin/audit-logs', requireAdminAuth, (req, res) => {
  const limit = Math.min(250, parseInt(req.query.limit as string) || 50);
  res.json({
    success: true,
    logs: auditLogs.slice(0, limit),
    totalLogs: auditLogs.length
  });
});

// GET All Recharge / Deposit Requests (Admin View with Summaries)
app.get('/api/admin/deposits', requireAdminAuth, (req, res) => {
  const pending = deposits.filter(d => d.status === 'Pending').length;
  const approved = deposits.filter(d => d.status === 'Approved' || d.status === 'Completed').length;
  const rejected = deposits.filter(d => d.status === 'Rejected').length;

  const enrichedDeposits = deposits.map(d => {
    const user = users[d.userId] || Object.values(users).find(u => u.username === d.username);
    const tx = d.txHash || d.txUid || `0x${crypto.createHash('sha256').update(d.id + (d.walletAddress || '')).digest('hex').slice(0, 32)}`;
    return {
      ...d,
      userEmail: d.userEmail || user?.email || `${(d.username || 'member').toLowerCase()}@member.jambase.vip`,
      userPhone: d.userPhone || user?.phone || '+1 (555) 839-2041',
      userBalanceAtRequest: d.userBalanceAtRequest ?? user?.balance ?? 0,
      currentUserBalance: user?.balance ?? 0,
      txHash: tx,
      txUid: d.txUid || tx
    };
  });

  res.json({
    success: true,
    deposits: enrichedDeposits,
    summary: {
      total: deposits.length,
      pending,
      approved,
      rejected
    }
  });
});

// GET All Withdrawal Requests (Admin View with Summaries)
app.get('/api/admin/withdrawals', requireAdminAuth, (req, res) => {
  const enrichedWithdrawals = withdrawals.map(w => {
    const user = users[w.userId] || Object.values(users).find(u => u.username === w.username);
    return {
      ...w,
      userEmail: w.userEmail || user?.email || `${(w.username || 'member').toLowerCase()}@member.jambase.vip`,
      userPhone: w.userPhone || user?.phone || '+1 (555) 839-2041',
      userBalanceAtRequest: w.userBalanceAtRequest ?? user?.balance ?? 0,
      currentUserBalance: user?.balance ?? 0,
      txId: w.txId || `${w.id}-USDT`,
      txHash: w.txHash || `0x${crypto.createHash('sha256').update(w.id + (w.walletAddress || '')).digest('hex').slice(0, 32)}`
    };
  });

  const pending = enrichedWithdrawals.filter(w => w.status === 'Pending').length;
  const approved = enrichedWithdrawals.filter(w => w.status === 'Approved' || w.status === 'Completed').length;
  const rejected = enrichedWithdrawals.filter(w => w.status === 'Rejected').length;

  res.json({
    success: true,
    withdrawals: enrichedWithdrawals,
    summary: {
      total: enrichedWithdrawals.length,
      pending,
      approved,
      rejected
    }
  });
});

// ==========================================
// MEMBER MANAGEMENT APIs (Admin Control)
// ==========================================

// GET All Registered Members with Summary Statistics & Filtering
app.get('/api/admin/members', requireAdminAuth, (req, res) => {
  const allUsersList = Object.values(users);

  const activeCount = allUsersList.filter(u => u.status !== 'suspended' && ((u.usdBalance || 0) > 0 || (u.etbBalance || 0) > 0 || (u.totalDeposit && u.totalDeposit > 0) || !u.isIncomePaused || !u.isEtbIncomePaused)).length;
  const suspendedCount = allUsersList.filter(u => u.status === 'suspended').length;
  const frozenCount = allUsersList.filter(u => u.status === 'frozen' || (u.usdFrozenBalance || 0) > 0 || (u.etbFrozenBalance || 0) > 0).length;
  const incomePausedCount = allUsersList.filter(u => u.isIncomePaused && u.isEtbIncomePaused).length;

  const vipCounts = {
    vip1: allUsersList.filter(u => (u.vipLevel || 1) === 1).length,
    vip2: allUsersList.filter(u => u.vipLevel === 2).length,
    vip3: allUsersList.filter(u => u.vipLevel === 3).length,
    vip4: allUsersList.filter(u => u.vipLevel === 4).length,
    vip5: allUsersList.filter(u => u.vipLevel === 5).length,
    vip6: allUsersList.filter(u => u.vipLevel === 6).length
  };

  const etbVipDistribution = {
    vip1: allUsersList.filter(u => (u.etbVipLevel || 1) === 1).length,
    vip2: allUsersList.filter(u => u.etbVipLevel === 2).length,
    vip3: allUsersList.filter(u => u.etbVipLevel === 3).length,
    vip4: allUsersList.filter(u => u.etbVipLevel === 4).length,
    vip5: allUsersList.filter(u => u.etbVipLevel === 5).length
  };

  const totalUsdBalance = Number(allUsersList.reduce((sum, u) => sum + (u.usdBalance || 0), 0).toFixed(2));
  const totalUsdFrozen = Number(allUsersList.reduce((sum, u) => sum + (u.usdFrozenBalance || 0), 0).toFixed(2));
  const totalUsdAssets = Number((totalUsdBalance + totalUsdFrozen).toFixed(2));

  const totalEtbBalance = Number(allUsersList.reduce((sum, u) => sum + (u.etbBalance || 0), 0).toFixed(2));
  const totalEtbFrozen = Number(allUsersList.reduce((sum, u) => sum + (u.etbFrozenBalance || 0), 0).toFixed(2));
  const totalEtbAssets = Number((totalEtbBalance + totalEtbFrozen).toFixed(2));

  const usdActiveMembers = allUsersList.filter(u => (u.usdBalance || 0) >= (currencyConfig.usdMinDeposit || 10)).length;
  const etbActiveMembers = allUsersList.filter(u => (u.etbBalance || 0) >= (currencyConfig.etbMinDeposit || 2000)).length;

  const enrichedMembers = allUsersList.map(u => {
    const userTx = transactions.filter(t => t.userId === u.id);
    const userDeposits = deposits.filter(d => d.userId === u.id || d.username === u.username);
    const userWds = withdrawals.filter(w => w.userId === u.id || w.username === u.username);
    const userPurchases = purchases.filter(p => p.userId === u.id);

    const calculatedUsdDeposit = userDeposits.filter(d => (d.currency || 'USD') === 'USD' && (d.status === 'Completed' || d.status === 'Approved')).reduce((sum, d) => sum + d.amount, 0) || u.usdTotalDeposit || 0;
    const calculatedEtbDeposit = userDeposits.filter(d => d.currency === 'ETB' && (d.status === 'Completed' || d.status === 'Approved')).reduce((sum, d) => sum + d.amount, 0) || u.etbTotalDeposit || 0;
    const calculatedUsdWd = userWds.filter(w => (w.currency || 'USD') === 'USD' && (w.status === 'Completed' || w.status === 'Approved')).reduce((sum, w) => sum + w.amount, 0) || u.usdTotalWithdrawal || 0;
    const calculatedEtbWd = userWds.filter(w => w.currency === 'ETB' && (w.status === 'Completed' || w.status === 'Approved')).reduce((sum, w) => sum + w.amount, 0) || u.etbTotalWithdrawal || 0;
    const calculatedPurchases = userPurchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0) || u.totalPurchases || 0;

    return {
      ...u,
      status: u.status || 'active',
      usdTotalAssets: Number(((u.usdBalance || 0) + (u.usdFrozenBalance || 0)).toFixed(2)),
      etbTotalAssets: Number(((u.etbBalance || 0) + (u.etbFrozenBalance || 0)).toFixed(2)),
      usdTotalDeposit: Number(calculatedUsdDeposit.toFixed(2)),
      etbTotalDeposit: Number(calculatedEtbDeposit.toFixed(2)),
      usdTotalWithdrawal: Number(calculatedUsdWd.toFixed(2)),
      etbTotalWithdrawal: Number(calculatedEtbWd.toFixed(2)),
      totalDeposit: Number(calculatedUsdDeposit.toFixed(2)),
      totalWithdrawal: Number(calculatedUsdWd.toFixed(2)),
      totalPurchases: Number(calculatedPurchases.toFixed(2)),
      transactionCount: userTx.length
    };
  });

  res.json({
    success: true,
    summary: {
      totalMembers: allUsersList.length,
      totalRegistered: allUsersList.length,
      totalActive: activeCount,
      totalSuspended: suspendedCount,
      totalFrozen: frozenCount,
      totalIncomePaused: incomePausedCount,
      totalPlatformBalance: totalUsdBalance,
      totalPlatformFrozen: totalUsdFrozen,
      totalPlatformAssets: totalUsdAssets,
      totalUsdBalance,
      totalUsdFrozen,
      totalUsdAssets,
      totalEtbBalance,
      totalEtbFrozen,
      totalEtbAssets,
      usdActiveMembers,
      etbActiveMembers,
      vipDistribution: vipCounts,
      etbVipDistribution
    },
    members: enrichedMembers
  });
});

// GET Single Member Details & Complete Audit Trail
app.get('/api/admin/members/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const user = users[id];
  if (!user) return res.status(404).json({ error: 'Member not found' });

  const userTransactions = transactions.filter(t => t.userId === user.id);
  const userIncomeRecords = incomeRecords.filter(r => r.userId === user.id);
  const userTaskCommissions = taskCommissions.filter(tc => tc.uplineUserId === user.id || tc.sourceUserId === user.id);
  const userPurchases = purchases.filter(p => p.userId === user.id);
  const userWithdrawals = withdrawals.filter(w => w.userId === user.id || w.username === user.username);
  const userDeposits = deposits.filter(d => d.userId === user.id || d.username === user.username);
  const userReferrals = getReferralsForUser(user);

  res.json({
    success: true,
    user: {
      ...user,
      status: user.status || 'active',
      totalAssets: Number(((user.balance || 0) + (user.frozenBalance || 0)).toFixed(2))
    },
    transactions: userTransactions,
    incomeRecords: userIncomeRecords,
    taskCommissions: userTaskCommissions,
    purchases: userPurchases,
    withdrawals: userWithdrawals,
    deposits: userDeposits,
    referrals: userReferrals
  });
});

// POST Admin Adjust Member Balance (Add / Deduct Funds with Full Ledger Transparency)
app.post('/api/admin/members/:id/balance', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, amount, type, reason, adminOperator, currency } = req.body;
  const user = users[id];

  if (!user) return res.status(404).json({ error: 'Member not found' });

  const numAmount = parseFloat(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'Please enter a valid balance adjustment amount greater than 0.' });
  }

  const targetCurrency: CurrencyCode = String(currency || user.activeCurrency || 'USD').toUpperCase() === 'ETB' ? 'ETB' : 'USD';
  const isUsd = targetCurrency === 'USD';
  const unitLabel = isUsd ? 'USDT' : 'ETB';
  const previousBalance = isUsd ? (user.usdBalance || 0) : (user.etbBalance || 0);
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const operatorName = adminOperator || 'SuperAdmin';
  const actionReason = reason?.trim() || (action === 'add' ? `Admin ${unitLabel} Balance Credit` : `Admin ${unitLabel} Balance Debit`);
  const nowIso = new Date().toISOString();

  let transaction: Transaction;

  if (action === 'add') {
    if (isUsd) {
      user.usdBalance = Number(((user.usdBalance || 0) + numAmount).toFixed(2));
      user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
    } else {
      user.etbBalance = Number(((user.etbBalance || 0) + numAmount).toFixed(2));
      user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
    }

    const currentWorkingBal = isUsd ? user.usdBalance : user.etbBalance;
    recalculateUserState(user.id);

    const txId = `TXN-ADM-CR-${targetCurrency}-${Date.now()}-${randomSuffix}`;
    transaction = {
      id: txId,
      userId: user.id,
      type: 'deposit',
      category: 'admin_credit',
      amount: numAmount,
      currency: targetCurrency,
      previousBalance,
      newBalance: currentWorkingBal,
      status: 'completed',
      title: `Admin ${targetCurrency} Credit: +${numAmount.toLocaleString()} ${unitLabel}`,
      description: `+${numAmount.toLocaleString()} ${unitLabel} credited to ${targetCurrency} Available Balance by ${operatorName}. Reason: ${actionReason}`,
      adminAction: 'credit',
      adminReason: actionReason,
      adminOperator: operatorName,
      actionType: type || 'admin_recharge_bonus',
      createdAt: nowIso
    };

    transactions.unshift(transaction);
    persistDb(`Admin Balance Credit: +${numAmount} ${unitLabel} to ${user.username} (#${txId})`);

    broadcastAdminActivity({
      type: 'BALANCE_ADJUSTED',
      title: `${targetCurrency} Balance Credited`,
      description: `+${numAmount.toLocaleString()} ${unitLabel} credited to ${user.username} by ${operatorName}. Reason: ${actionReason}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'user',
      targetId: user.id,
      data: { userId: user.id, username: user.username, amount: numAmount, currency: targetCurrency, action: 'add' }
    });

    return res.json({
      success: true,
      message: `Successfully credited +${numAmount.toLocaleString()} ${unitLabel} to ${user.username}'s ${targetCurrency} available balance.`,
      user,
      transaction
    });
  } else if (action === 'deduct') {
    const availableForDeduct = isUsd ? (user.usdBalance || 0) : (user.etbBalance || 0);
    if (numAmount > availableForDeduct) {
      return res.status(400).json({
        error: `Insufficient ${targetCurrency} available balance! User ${user.username} has ${availableForDeduct.toLocaleString()} ${unitLabel} available, cannot deduct ${numAmount.toLocaleString()} ${unitLabel}.`
      });
    }

    if (isUsd) {
      user.usdBalance = Number(((user.usdBalance || 0) - numAmount).toFixed(2));
      user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
    } else {
      user.etbBalance = Number(((user.etbBalance || 0) - numAmount).toFixed(2));
      user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
    }

    const currentWorkingBal = isUsd ? user.usdBalance : user.etbBalance;
    recalculateUserState(user.id);

    const txId = `TXN-ADM-DR-${targetCurrency}-${Date.now()}-${randomSuffix}`;
    transaction = {
      id: txId,
      userId: user.id,
      type: 'withdrawal',
      category: 'admin_debit',
      amount: numAmount,
      currency: targetCurrency,
      previousBalance,
      newBalance: currentWorkingBal,
      status: 'completed',
      title: `Admin ${targetCurrency} Deduction: -${numAmount.toLocaleString()} ${unitLabel}`,
      description: `-${numAmount.toLocaleString()} ${unitLabel} debited from ${targetCurrency} Available Balance by ${operatorName}. Reason: ${actionReason}`,
      adminAction: 'debit',
      adminReason: actionReason,
      adminOperator: operatorName,
      actionType: type || 'admin_manual_correction',
      createdAt: nowIso
    };

    transactions.unshift(transaction);
    persistDb(`Admin Balance Deduction: -${numAmount.toLocaleString()} ${unitLabel} from ${user.username} (#${txId})`);

    broadcastAdminActivity({
      type: 'BALANCE_ADJUSTED',
      title: `${targetCurrency} Balance Deducted`,
      description: `-${numAmount.toLocaleString()} ${unitLabel} debited from ${user.username} by ${operatorName}. Reason: ${actionReason}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'user',
      targetId: user.id,
      data: { userId: user.id, username: user.username, amount: numAmount, currency: targetCurrency, action: 'deduct' }
    });

    return res.json({
      success: true,
      message: `Successfully deducted -${numAmount.toLocaleString()} ${unitLabel} from ${user.username}'s ${targetCurrency} available balance.`,
      user,
      transaction
    });
  } else {
    return res.status(400).json({ error: 'Invalid action. Action must be "add" or "deduct".' });
  }
});

// POST Admin Reset Member Password
app.post('/api/admin/members/:id/reset-password', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { newPassword } = req.body;
  const user = users[id];

  if (!user) return res.status(404).json({ error: 'Member not found' });

  if (!newPassword || newPassword.trim().length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const cleanPass = newPassword.trim();
  (user as any).password = cleanPass;
  user.passwordHint = cleanPass;

  persistDb(`Admin Reset Password for Member: ${user.username}`);

  res.json({
    success: true,
    message: `Password for member "${user.username}" has been securely updated.`,
    username: user.username,
    newPassword: cleanPass,
    user
  });
});

// POST Admin Update Member Account Status & Settings (Supports both USD and ETB VIP/Pause controls)
app.post('/api/admin/members/:id/status', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const {
    status,
    isIncomePaused,
    incomePauseReason,
    isEtbIncomePaused,
    etbIncomePauseReason,
    vipLevel,
    etbVipLevel,
    customVipOverride,
    etbCustomVipOverride,
    activeCurrency,
    walletAddress,
    phone,
    adminNotes
  } = req.body;
  const user = users[id];

  if (!user) return res.status(404).json({ error: 'Member not found' });

  if (status !== undefined && ['active', 'suspended', 'frozen'].includes(status)) {
    user.status = status;
  }

  if (activeCurrency === 'USD' || activeCurrency === 'ETB') {
    user.activeCurrency = activeCurrency;
  }

  if (isIncomePaused !== undefined) {
    user.isIncomePaused = Boolean(isIncomePaused);
    if (incomePauseReason) {
      user.incomePauseReason = incomePauseReason;
    } else if (!user.isIncomePaused) {
      user.incomePauseReason = undefined;
    }
  }

  if (isEtbIncomePaused !== undefined) {
    user.isEtbIncomePaused = Boolean(isEtbIncomePaused);
    if (etbIncomePauseReason) {
      user.etbIncomePauseReason = etbIncomePauseReason;
    } else if (!user.isEtbIncomePaused) {
      user.etbIncomePauseReason = undefined;
    }
  }

  if (customVipOverride !== undefined) {
    user.customVipOverride = Boolean(customVipOverride);
  }
  if (vipLevel !== undefined) {
    const numLevel = parseInt(vipLevel, 10);
    if (numLevel >= 1 && numLevel <= 6) {
      user.vipLevel = numLevel;
      if (customVipOverride === undefined) user.customVipOverride = true;
    }
  }

  if (etbCustomVipOverride !== undefined) {
    user.etbCustomVipOverride = Boolean(etbCustomVipOverride);
  }
  if (etbVipLevel !== undefined) {
    const numEtbLevel = parseInt(etbVipLevel, 10);
    if (numEtbLevel >= 1 && numEtbLevel <= 5) {
      user.etbVipLevel = numEtbLevel;
      if (etbCustomVipOverride === undefined) user.etbCustomVipOverride = true;
    }
  }

  if (walletAddress !== undefined) {
    user.walletAddress = walletAddress.trim();
  }

  if (phone !== undefined) {
    user.phone = phone.trim();
  }

  if (adminNotes !== undefined) {
    user.adminNotes = adminNotes.trim();
  }

  recalculateUserState(user.id);
  persistDb(`Admin Updated Status for Member: ${user.username} (Status: ${user.status}, USD VIP: ${user.vipLevel}, ETB VIP: ${user.etbVipLevel})`);

  res.json({
    success: true,
    message: `Account settings and status for ${user.username} updated successfully.`,
    user
  });
});

// POST Admin Create New Member Account (Supports USD or ETB initial funding)
app.post('/api/admin/members/create', requireAdminAuth, (req, res) => {
  const {
    username, email, phone, password, initialBalance, vipLevel, etbVipLevel,
    walletAddress, referralCode, referredBy, adminNotes, currency
  } = req.body;

  if (!username || !username.trim()) {
    return res.status(400).json({ error: 'Username is required' });
  }

  const cleanUser = username.trim();
  const existing = Object.values(users).find(u => u.username.toLowerCase() === cleanUser.toLowerCase());
  if (existing) {
    return res.status(400).json({ error: `Member with username "${cleanUser}" already exists.` });
  }

  const newId = `usr-${Date.now().toString(36)}-${Math.floor(1000 + Math.random() * 9000)}`;
  const initBal = Math.max(0, parseFloat(initialBalance) || 0);
  const chosenCurrency: CurrencyCode = String(currency || 'USD').toUpperCase() === 'ETB' ? 'ETB' : 'USD';
  const isEtb = chosenCurrency === 'ETB';
  const vLevel = Math.min(6, Math.max(1, parseInt(vipLevel, 10) || 1));
  const eLevel = Math.min(5, Math.max(1, parseInt(etbVipLevel, 10) || (isEtb ? computeEtbVipLevel(initBal) : 1)));
  const cleanPass = password?.trim() || `Vip#${Math.floor(100000 + Math.random() * 900000)}`;

  const usdInit = isEtb ? 0 : initBal;
  const etbInit = isEtb ? initBal : 0;

  const cleanReferredBy = referredBy?.trim() || undefined;
  let inviterUser: User | undefined = undefined;
  if (cleanReferredBy) {
    const cleanRefUpper = cleanReferredBy.toUpperCase();
    inviterUser = Object.values(users).find(
      u => u.referralCode && u.referralCode.trim().toUpperCase() === cleanRefUpper
    );
  }

  const newUser: User & { password?: string } = {
    id: newId,
    username: cleanUser,
    password: cleanPass,
    email: email?.trim() || `${cleanUser.toLowerCase().replace(/[^a-z0-9]/g, '')}@jambase.vip`,
    avatar: `https://images.unsplash.com/photo-${1535713875002 + Math.floor(Math.random() * 1000)}?w=400&auto=format&fit=crop&q=80`,
    phone: phone?.trim() || '+1 (555) 000-0000',
    walletAddress: walletAddress?.trim() || '',
    network: 'TRC20',
    balance: initBal,
    frozenBalance: 0.0,
    usdBalance: usdInit,
    usdFrozenBalance: 0.0,
    usdTotalAssets: usdInit,
    etbBalance: etbInit,
    etbFrozenBalance: 0.0,
    etbTotalAssets: etbInit,
    activeCurrency: chosenCurrency,
    totalAssets: initBal,
    vipLevel: vLevel,
    etbVipLevel: eLevel,
    referralCode: referralCode?.trim() || `JB${Math.floor(100000 + Math.random() * 900000)}`,
    referredBy: inviterUser ? inviterUser.referralCode : cleanReferredBy,
    inviterId: inviterUser ? inviterUser.id : undefined,
    status: 'active',
    validDirectMembersCount: 0,
    totalTeamMembersCount: 0,
    totalTeamDeposit: 0.0,
    isIncomePaused: usdInit < (currencyConfig.usdMinDeposit || 10),
    isEtbIncomePaused: etbInit < (currencyConfig.etbMinDeposit || 2000),
    autoCompound: true,
    totalEarnedIncome: 0.0,
    totalVipProfit: 0.0,
    totalTeamCommission: 0.0,
    todayVipProfit: 0.0,
    todayTeamCommission: 0.0,
    todayTicketIncome: 0.0,
    todayConcertIncome: 0.0,
    todayFinancialIncome: 0.0,
    recordExpenditure: 0.0,
    concertExpenditure: 0.0,
    financialExpenditure: 0.0,
    passwordHint: cleanPass,
    adminNotes: adminNotes?.trim() || 'Created directly by Administrator.',
    createdAt: new Date().toISOString(),
    isAdmin: false
  };

  users[newId] = newUser;

  if (inviterUser) {
    const resolvedUplines = resolveThreeLevelUplines(newId);
    const isQual = isEtb ? etbInit >= 2000 : usdInit >= 30;
    for (const up of resolvedUplines) {
      const prefix = up.tier === 1 ? 'ref' : `ref-lvl${up.tier}`;
      referrals.push({
        id: `${prefix}-${newId}`,
        userId: up.uplineId,
        uplineId: up.uplineId,
        username: newUser.username,
        email: newUser.email,
        avatar: newUser.avatar,
        registeredAt: newUser.createdAt,
        totalDeposit: initBal,
        totalPurchases: 0,
        balance: initBal,
        isValid: isQual,
        disqualifiedReason: isQual ? undefined : 'Pending initial recharge ($30+ USD or 2,000+ ETB)',
        level: up.tier
      });
      recalculateUserState(up.uplineId);
    }
  }

  if (initBal > 0) {
    const unitLabel = isEtb ? 'ETB' : 'USDT';
    transactions.unshift({
      id: `TXN-ADM-INIT-${Date.now()}`,
      userId: newId,
      type: 'deposit',
      category: 'admin_credit',
      amount: initBal,
      currency: chosenCurrency,
      previousBalance: 0,
      newBalance: initBal,
      status: 'completed',
      title: `Initial ${chosenCurrency} Deposit Credit`,
      description: `Initial funding of +${initBal.toLocaleString()} ${unitLabel} credited upon member creation.`,
      adminAction: 'credit',
      adminReason: 'Initial Account Provisioning',
      createdAt: new Date().toISOString()
    });
  }

  recalculateUserState(newId);
  persistDb(`Admin Created New Member: ${cleanUser} (#${newId}, ${chosenCurrency})`);

  const unitLabel = isEtb ? 'ETB' : 'USDT';
  res.json({
    success: true,
    message: `New member "${cleanUser}" created successfully (${chosenCurrency} wallet: ${initBal.toLocaleString()} ${unitLabel}).`,
    user: newUser,
    generatedPassword: cleanPass
  });
});

// ==========================================
// RECHARGE & WITHDRAWAL MANUAL APPROVAL APIs
// ==========================================

// Admin: Process Recharge / Deposit Request (Approve or Reject)
// Under NO circumstances are deposits auto-approved. Admin manual approval is mandatory.
app.post('/api/admin/deposits/:id/action', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, rejectReason, adminNotes, adminOperator } = req.body; // 'Approve' | 'Reject'
  const operatorName = adminOperator || 'SuperAdmin';

  const dep = deposits.find(d => d.id === id);
  if (!dep) {
    return res.status(404).json({ error: `Recharge request "${id}" not found in the platform database.` });
  }

  // Strict Idempotency Check: Prevent duplicate approvals, duplicate balance credits, or double processing
  if (dep.status !== 'Pending') {
    return res.status(400).json({
      error: `Duplicate action rejected: Recharge request #${dep.id} has already been ${dep.status.toLowerCase()} on ${dep.processedAt ? new Date(dep.processedAt).toLocaleString() : 'a previous action'}.`
    });
  }

  const user = users[dep.userId] || Object.values(users).find(u => u.username === dep.username);
  if (!user) {
    return res.status(404).json({ error: `Associated member account for recharge #${dep.id} was not found.` });
  }

  if (action === 'Approve') {
    dep.status = 'Approved';
    dep.processedAt = new Date().toISOString();
    dep.approvedBy = operatorName;
    dep.adminNotes = adminNotes || `Approved by ${operatorName}`;

    const isUsd = (dep.currency || 'USD') === 'USD';
    const prevBalance = isUsd ? (user.usdBalance || 0) : (user.etbBalance || 0);

    // Credit available balance NOW upon authorized Admin manual approval into the exact matching wallet
    if (isUsd) {
      user.usdBalance = Number(((user.usdBalance || 0) + dep.amount).toFixed(2));
      user.usdTotalDeposit = Number(((user.usdTotalDeposit || 0) + dep.amount).toFixed(2));
      user.usdTotalAssets = Number((user.usdBalance + (user.usdFrozenBalance || 0)).toFixed(2));
      user.totalDeposit = Number(((user.totalDeposit || 0) + dep.amount).toFixed(2));
    } else {
      user.etbBalance = Number(((user.etbBalance || 0) + dep.amount).toFixed(2));
      user.etbTotalDeposit = Number(((user.etbTotalDeposit || 0) + dep.amount).toFixed(2));
      user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
    }

    const workingBalance = isUsd ? user.usdBalance : user.etbBalance;
    const formattedAmt = isUsd ? `$${dep.amount.toFixed(2)} USDT` : `${dep.amount.toLocaleString()} ETB`;

    // Update matching pending transaction or create a completed transaction record
    const tx = transactions.find(t => (t.id.includes(dep.id) || (t.txHash && dep.referenceNumber && t.txHash === dep.referenceNumber && t.userId === user.id) || (t.type === 'deposit' && t.status === 'pending' && t.amount === dep.amount && (t.currency || 'USD') === (dep.currency || 'USD') && t.userId === user.id)));
    if (tx) {
      tx.status = 'completed';
      tx.currency = isUsd ? 'USD' : 'ETB';
      tx.previousBalance = prevBalance;
      tx.newBalance = workingBalance;
      tx.adminAction = 'credit';
      tx.adminReason = `Recharge Approved by Admin (${operatorName})`;
      tx.adminOperator = operatorName;
    } else {
      transactions.unshift({
        id: `TXN-DEP-APP-${Date.now()}`,
        userId: user.id,
        type: 'deposit',
        category: 'deposit',
        amount: dep.amount,
        currency: isUsd ? 'USD' : 'ETB',
        network: dep.network,
        previousBalance: prevBalance,
        newBalance: workingBalance,
        status: 'completed',
        title: isUsd ? `USDT (${dep.network}) Recharge Approved` : `CBE ETB Deposit Approved`,
        description: `Deposit #${dep.id} of +${formattedAmt} verified and credited to ${isUsd ? 'USD' : 'ETB'} wallet by Admin.`,
        adminAction: 'credit',
        adminOperator: operatorName,
        adminReason: `Manual Approval by ${operatorName}`,
        createdAt: new Date().toISOString()
      });
    }

    recalculateUserState(user.id);
    for (const up of resolveThreeLevelUplines(user.id)) {
      recalculateUserState(up.uplineId);
    }
    persistDb(`Admin Approved Recharge: #${dep.id} (+${formattedAmt}) for ${user.username}`);

    broadcastAdminActivity({
      type: 'DEPOSIT_APPROVED',
      title: isUsd ? 'USD Recharge Approved' : 'ETB Deposit Approved',
      description: `Deposit #${dep.id} of ${formattedAmt} APPROVED for ${user.username} by ${operatorName}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'deposit',
      targetId: dep.id,
      data: dep
    });

    return res.json({
      success: true,
      message: `Deposit request #${dep.id} for ${formattedAmt} has been APPROVED and credited to ${user.username}'s ${isUsd ? 'USD' : 'ETB'} wallet.`,
      deposit: dep,
      user
    });

  } else if (action === 'Reject') {
    dep.status = 'Rejected';
    dep.processedAt = new Date().toISOString();
    dep.rejectedBy = operatorName;
    dep.rejectReason = rejectReason || 'Administrative rejection (Payment verification unconfirmed)';
    dep.adminNotes = adminNotes || `Rejected by ${operatorName}`;

    const isUsd = (dep.currency || 'USD') === 'USD';
    const formattedAmt = isUsd ? `$${dep.amount.toFixed(2)} USDT` : `${dep.amount.toLocaleString()} ETB`;

    const tx = transactions.find(t => (t.id.includes(dep.id) || (t.txHash && dep.referenceNumber && t.txHash === dep.referenceNumber && t.userId === user.id) || (t.type === 'deposit' && t.status === 'pending' && t.amount === dep.amount && (t.currency || 'USD') === (dep.currency || 'USD') && t.userId === user.id)));
    if (tx) {
      tx.status = 'rejected';
      tx.adminAction = 'status_change';
      tx.adminReason = dep.rejectReason;
      tx.adminOperator = operatorName;
    }

    recalculateUserState(user.id);
    persistDb(`Admin Rejected Recharge: #${dep.id} (${formattedAmt}) for ${user.username}`);

    broadcastAdminActivity({
      type: 'DEPOSIT_REJECTED',
      title: isUsd ? 'USD Recharge Rejected' : 'ETB Deposit Rejected',
      description: `Deposit #${dep.id} of ${formattedAmt} REJECTED for ${user.username}. Reason: ${dep.rejectReason}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'deposit',
      targetId: dep.id,
      data: dep
    });

    return res.json({
      success: true,
      message: `Deposit request #${dep.id} for ${formattedAmt} has been REJECTED.`,
      deposit: dep,
      user
    });

  } else {
    return res.status(400).json({ error: 'Invalid action. Must be "Approve" or "Reject".' });
  }
});

// Admin: Process Withdrawal (Approve, Complete, or Reject)
app.post('/api/admin/withdrawals/:id/action', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, rejectReason, adminNotes, adminOperator } = req.body;
  const operatorName = adminOperator || 'SuperAdmin';

  const wd = withdrawals.find(w => w.id === id);
  if (!wd) {
    return res.status(404).json({ error: `Withdrawal request "${id}" not found in the platform database.` });
  }

  if (wd.status === 'Completed' || wd.status === 'Rejected' || (action === 'Approve' && wd.status === 'Approved')) {
    return res.status(400).json({
      error: `Duplicate action rejected: Withdrawal request #${wd.id} has already been ${wd.status.toLowerCase()} on ${wd.processedAt ? new Date(wd.processedAt).toLocaleString() : 'a previous action'}.`
    });
  }

  const user = users[wd.userId] || Object.values(users).find(u => u.username === wd.username);
  if (!user) {
    return res.status(404).json({ error: `Associated member account for withdrawal #${wd.id} was not found.` });
  }

  const isUsd = (wd.currency || 'USD') === 'USD';
  const formattedAmt = isUsd ? `$${wd.amount.toFixed(2)} USDT` : `${wd.amount.toLocaleString()} ETB`;

  if (action === 'Approve' || action === 'Complete') {
    wd.status = 'Approved';
    wd.processedAt = new Date().toISOString();
    wd.approvedBy = operatorName;
    wd.adminNotes = adminNotes || `Approved by ${operatorName}`;

    if (isUsd) {
      user.usdFrozenBalance = Number(Math.max(0, (user.usdFrozenBalance || 0) - wd.amount).toFixed(2));
      user.usdTotalWithdrawal = Number(((user.usdTotalWithdrawal || 0) + wd.amount).toFixed(2));
      user.totalWithdrawal = Number(((user.totalWithdrawal || 0) + wd.amount).toFixed(2));
    } else {
      user.etbFrozenBalance = Number(Math.max(0, (user.etbFrozenBalance || 0) - wd.amount).toFixed(2));
      user.etbTotalWithdrawal = Number(((user.etbTotalWithdrawal || 0) + wd.amount).toFixed(2));
    }

    const tx = transactions.find(t => t.id.includes(wd.id) || (t.type === 'withdrawal' && t.status === 'pending' && (t.currency || 'USD') === (wd.currency || 'USD') && t.userId === user.id));
    if (tx) {
      tx.status = 'completed';
      tx.currency = isUsd ? 'USD' : 'ETB';
      tx.adminAction = 'debit';
      tx.adminOperator = operatorName;
      tx.adminReason = `Withdrawal Approved and Payout Dispatched by ${operatorName}`;
    }

    recalculateUserState(user.id);
    persistDb(`Admin Approved Withdrawal: #${wd.id} (${formattedAmt}) for ${user.username}`);

    broadcastAdminActivity({
      type: 'WITHDRAWAL_APPROVED',
      title: isUsd ? 'USD Withdrawal Approved' : 'ETB Withdrawal Approved',
      description: `Withdrawal #${wd.id} of ${formattedAmt} APPROVED for ${user.username} by ${operatorName}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'withdrawal',
      targetId: wd.id,
      data: wd
    });

    return res.json({
      success: true,
      message: `Withdrawal request #${wd.id} for ${formattedAmt} has been APPROVED and finalized.`,
      withdrawal: wd,
      user
    });

  } else if (action === 'Reject') {
    wd.status = 'Rejected';
    wd.processedAt = new Date().toISOString();
    wd.rejectedBy = operatorName;
    wd.rejectReason = rejectReason || 'Administrative rejection (Invalid destination address or security hold)';
    wd.adminNotes = adminNotes || `Rejected by ${operatorName}`;

    const prevBalance = isUsd ? (user.usdBalance || 0) : (user.etbBalance || 0);
    if (isUsd) {
      user.usdFrozenBalance = Number(Math.max(0, (user.usdFrozenBalance || 0) - wd.amount).toFixed(2));
      user.usdBalance = Number(((user.usdBalance || 0) + wd.amount).toFixed(2));
    } else {
      user.etbFrozenBalance = Number(Math.max(0, (user.etbFrozenBalance || 0) - wd.amount).toFixed(2));
      user.etbBalance = Number(((user.etbBalance || 0) + wd.amount).toFixed(2));
    }

    const workingBalance = isUsd ? user.usdBalance : user.etbBalance;

    const tx = transactions.find(t => t.id.includes(wd.id) || (t.type === 'withdrawal' && t.status === 'pending' && (t.currency || 'USD') === (wd.currency || 'USD') && t.userId === user.id));
    if (tx) {
      tx.status = 'rejected';
      tx.adminAction = 'status_change';
      tx.adminReason = wd.rejectReason;
      tx.adminOperator = operatorName;
    }

    const refundTxId = generateUniqueId('TXN-WD-REFUND');
    transactions.unshift({
      id: refundTxId,
      userId: user.id,
      type: 'deposit',
      category: 'admin_credit',
      amount: wd.amount,
      currency: isUsd ? 'USD' : 'ETB',
      network: wd.network,
      previousBalance: prevBalance,
      newBalance: workingBalance,
      status: 'completed',
      title: isUsd ? `Withdrawal Refund: #${wd.id} (USDT)` : `Withdrawal Refund: #${wd.id} (ETB)`,
      description: `+${formattedAmt} restored to ${isUsd ? 'USD' : 'ETB'} available balance. Reason: ${wd.rejectReason}`,
      adminAction: 'credit',
      adminOperator: operatorName,
      adminReason: `Withdrawal Rejected & Refunded: ${wd.rejectReason}`,
      createdAt: new Date().toISOString()
    });

    recalculateUserState(user.id);
    persistDb(`Admin Rejected Withdrawal & Refunded Funds: #${wd.id} (${formattedAmt}) for ${user.username}`);

    broadcastAdminActivity({
      type: 'WITHDRAWAL_REJECTED',
      title: isUsd ? 'USD Withdrawal Rejected' : 'ETB Withdrawal Rejected',
      description: `Withdrawal #${wd.id} of ${formattedAmt} REJECTED for ${user.username}. Balance safely refunded. Reason: ${wd.rejectReason}`,
      performedBy: `admin:${operatorName}`,
      targetType: 'withdrawal',
      targetId: wd.id,
      data: wd
    });

    return res.json({
      success: true,
      message: `Withdrawal request #${wd.id} for ${formattedAmt} has been REJECTED. Reserved funds have been restored to ${user.username}'s ${isUsd ? 'USD' : 'ETB'} available balance.`,
      withdrawal: wd,
      user
    });

  } else {
    return res.status(400).json({ error: 'Invalid action. Must be "Approve" or "Reject".' });
  }
});

// Admin: Toggle / Review Referral Validity
app.post('/api/admin/referrals/:id/toggle-valid', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;
  const ref = referrals.find(r => r.id === id);

  if (!ref) return res.status(404).json({ error: 'Referral member not found' });

  ref.isValid = !ref.isValid;
  if (!ref.isValid) {
    ref.disqualifiedReason = reason || 'Disqualified by administrator during compliance audit.';
  } else {
    ref.disqualifiedReason = undefined;
  }

  recalculateUserState(PRIMARY_USER_ID);
  persistDb(`Admin Referral Validity Toggle: ${ref.username} (Valid: ${ref.isValid})`);

  res.json({
    success: true,
    referral: ref,
    user: users[PRIMARY_USER_ID]
  });
});

// GET Admin Task Commission Ledger & Audit Overview
app.get('/api/admin/task-commissions', requireAdminAuth, (req, res) => {
  const usdList = taskCommissions.filter(tc => tc.currency === 'USD');
  const etbList = taskCommissions.filter(tc => tc.currency === 'ETB');
  res.json({
    success: true,
    rates: { A: 0.16, B: 0.08, C: 0.04 },
    totals: {
      totalRecords: taskCommissions.length,
      usdTotal: Number(usdList.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)),
      etbTotal: Number(etbList.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2))
    },
    records: taskCommissions.slice(0, 200)
  });
});

// POST Admin Distribute Multi-Tier Referral Commission (Protected with requireAdminAuth)
app.post('/api/admin/distribute-team-commission', requireAdminAuth, (req, res) => {
  const { targetUserId, sourceMemberId, sourceMemberName, tierLevel, baseAmount, notes, currency } = req.body;
  const userToCredit = targetUserId || PRIMARY_USER_ID;
  const tier = (parseInt(tierLevel, 10) || 1) as 1 | 2 | 3;
  const base = parseFloat(baseAmount) || 100.0;
  const targetCurrency: CurrencyCode = String(currency || 'USD').toUpperCase() === 'ETB' ? 'ETB' : 'USD';

  const result = creditTeamCommission(
    userToCredit,
    sourceMemberId || 'ref-admin-sim',
    sourceMemberName || 'Team_Member',
    tier,
    base,
    notes,
    targetCurrency
  );

  if (!result) {
    return res.status(400).json({ error: 'Could not credit team commission. Amount must be positive.' });
  }

  const updatedUser = recalculateUserState(userToCredit);
  const formattedComm = targetCurrency === 'ETB'
    ? `${result.commissionAmount.toLocaleString()} ETB`
    : `$${result.commissionAmount.toFixed(2)} USDT`;

  res.json({
    success: true,
    message: `Credited +${formattedComm} commission (Tier ${tier}) to ${updatedUser?.username || userToCredit}`,
    result,
    user: updatedUser
  });
});

// GET & PUT Admin Dual-Currency Configuration (ETB limits, fee rates, Crypto payout toggle & rate)
app.get('/api/admin/currency-config', requireAdminAuth, (req, res) => {
  res.json({
    success: true,
    config: currencyConfig,
    cbeBankInfo: ETB_CBE_BANK_INFO,
    etbVipTiers: ETB_VIP_TIERS,
    usdVipTiers: VIP_TIERS
  });
});

app.put('/api/admin/currency-config', requireAdminAuth, (req, res) => {
  const {
    etbMinDeposit,
    etbMinWithdrawal,
    etbWithdrawalFeeRate,
    etbCryptoWithdrawEnabled,
    etbToUsdRate,
    usdMinDeposit,
    usdMinWithdrawal,
    usdWithdrawalFeeRate
  } = req.body || {};

  const nextConfig: PlatformCurrencyConfig = { ...currencyConfig };

  if (etbMinDeposit !== undefined) {
    const val = parseFloat(etbMinDeposit);
    if (isNaN(val) || val < 100) return res.status(400).json({ error: 'ETB minimum deposit must be at least 100 ETB.' });
    nextConfig.etbMinDeposit = val;
  }
  if (etbMinWithdrawal !== undefined) {
    const val = parseFloat(etbMinWithdrawal);
    if (isNaN(val) || val < 1) return res.status(400).json({ error: 'ETB minimum withdrawal must be at least 1 ETB.' });
    nextConfig.etbMinWithdrawal = val;
  }
  if (etbWithdrawalFeeRate !== undefined) {
    const val = parseFloat(etbWithdrawalFeeRate);
    if (isNaN(val) || val < 0 || val > 0.5) return res.status(400).json({ error: 'ETB withdrawal fee rate must be between 0 and 0.5 (0% to 50%).' });
    nextConfig.etbWithdrawalFeeRate = val;
  }
  if (etbCryptoWithdrawEnabled !== undefined) {
    nextConfig.etbCryptoWithdrawEnabled = Boolean(etbCryptoWithdrawEnabled);
  }
  if (etbToUsdRate !== undefined) {
    const val = parseFloat(etbToUsdRate);
    if (isNaN(val) || val <= 0) return res.status(400).json({ error: 'ETB to USDT payout rate must be greater than 0.' });
    nextConfig.etbToUsdRate = val;
  }
  if (usdMinDeposit !== undefined) {
    const val = parseFloat(usdMinDeposit);
    if (isNaN(val) || val < 1) return res.status(400).json({ error: 'USD minimum deposit must be at least $1 USDT.' });
    nextConfig.usdMinDeposit = val;
  }
  if (usdMinWithdrawal !== undefined) {
    const val = parseFloat(usdMinWithdrawal);
    if (isNaN(val) || val < 1) return res.status(400).json({ error: 'USD minimum withdrawal must be at least $1 USDT.' });
    nextConfig.usdMinWithdrawal = val;
  }
  if (usdWithdrawalFeeRate !== undefined) {
    const val = parseFloat(usdWithdrawalFeeRate);
    if (isNaN(val) || val < 0 || val > 0.5) return res.status(400).json({ error: 'USD withdrawal fee rate must be between 0 and 0.5.' });
    nextConfig.usdWithdrawalFeeRate = val;
  }

  nextConfig.updatedAt = new Date().toISOString();
  nextConfig.updatedBy = 'SuperAdmin';
  currencyConfig = nextConfig;

  Object.keys(users).forEach(uid => recalculateUserState(uid));
  persistDb('Admin Updated Dual-Currency Configuration');

  broadcastAdminActivity({
    type: 'CURRENCY_CONFIG_UPDATED',
    title: 'Dual-Currency Config Updated',
    description: `Admin updated ETB/USD configuration (Min ETB WD: ${currencyConfig.etbMinWithdrawal} ETB, Crypto Payout: ${currencyConfig.etbCryptoWithdrawEnabled ? `ON @ ${currencyConfig.etbToUsdRate} ETB/USDT` : 'OFF'})`,
    performedBy: 'admin:SuperAdmin',
    targetType: 'system',
    targetId: 'currency-config',
    data: currencyConfig
  });

  res.json({
    success: true,
    message: 'Dual-currency settings saved successfully.',
    config: currencyConfig
  });
});

// GET Admin Separate ETB Analytics & Financial Report
app.get('/api/admin/reports/etb', requireAdminAuth, (req, res) => {
  const allUsersList = Object.values(users);
  const etbDeposits = deposits.filter(d => d.currency === 'ETB');
  const etbWithdrawals = withdrawals.filter(w => w.currency === 'ETB');
  const etbIncomeRecords = incomeRecords.filter(r => r.currency === 'ETB');
  const etbTransactions = transactions.filter(t => t.currency === 'ETB');

  const totalEtbAvailable = Number(allUsersList.reduce((s, u) => s + (u.etbBalance || 0), 0).toFixed(2));
  const totalEtbFrozen = Number(allUsersList.reduce((s, u) => s + (u.etbFrozenBalance || 0), 0).toFixed(2));
  const totalEtbAssets = Number((totalEtbAvailable + totalEtbFrozen).toFixed(2));

  const approvedEtbDeposits = etbDeposits.filter(d => d.status === 'Approved' || d.status === 'Completed');
  const pendingEtbDeposits = etbDeposits.filter(d => d.status === 'Pending');
  const approvedEtbWithdrawals = etbWithdrawals.filter(w => w.status === 'Approved' || w.status === 'Completed');
  const pendingEtbWithdrawals = etbWithdrawals.filter(w => w.status === 'Pending');

  const etbVipProfitsTotal = Number(etbIncomeRecords.filter(r => r.categoryType === 'vip_profit' || r.categoryType === 'ticket').reduce((s, r) => s + r.incomeAmount, 0).toFixed(2));
  const etbTeamCommissionsTotal = Number(etbIncomeRecords.filter(r => r.categoryType === 'team_commission' || r.categoryType === 'task_commission').reduce((s, r) => s + r.incomeAmount, 0).toFixed(2));

  const etbVipDistribution = {
    vip1: allUsersList.filter(u => (u.etbVipLevel || 1) === 1).length,
    vip2: allUsersList.filter(u => u.etbVipLevel === 2).length,
    vip3: allUsersList.filter(u => u.etbVipLevel === 3).length,
    vip4: allUsersList.filter(u => u.etbVipLevel === 4).length,
    vip5: allUsersList.filter(u => u.etbVipLevel === 5).length
  };

  res.json({
    success: true,
    generatedAt: new Date().toISOString(),
    config: currencyConfig,
    cbeBankInfo: ETB_CBE_BANK_INFO,
    totals: {
      totalEtbAvailable,
      totalEtbFrozen,
      totalEtbAssets,
      activeEtbMembers: allUsersList.filter(u => (u.etbBalance || 0) >= (currencyConfig.etbMinDeposit || 2000)).length,
      approvedDepositsCount: approvedEtbDeposits.length,
      approvedDepositsAmount: Number(approvedEtbDeposits.reduce((s, d) => s + d.amount, 0).toFixed(2)),
      pendingDepositsCount: pendingEtbDeposits.length,
      pendingDepositsAmount: Number(pendingEtbDeposits.reduce((s, d) => s + d.amount, 0).toFixed(2)),
      approvedWithdrawalsCount: approvedEtbWithdrawals.length,
      approvedWithdrawalsAmount: Number(approvedEtbWithdrawals.reduce((s, w) => s + w.amount, 0).toFixed(2)),
      pendingWithdrawalsCount: pendingEtbWithdrawals.length,
      pendingWithdrawalsAmount: Number(pendingEtbWithdrawals.reduce((s, w) => s + w.amount, 0).toFixed(2)),
      bankWithdrawalsCount: etbWithdrawals.filter(w => w.payoutMethod !== 'CRYPTO').length,
      cryptoWithdrawalsCount: etbWithdrawals.filter(w => w.payoutMethod === 'CRYPTO').length,
      etbVipProfitsTotal,
      etbTeamCommissionsTotal
    },
    etbVipDistribution,
    recentEtbDeposits: etbDeposits.slice(0, 30),
    recentEtbWithdrawals: etbWithdrawals.slice(0, 30),
    recentEtbTransactions: etbTransactions.slice(0, 50)
  });
});

// Admin: Create / Edit / Delete Ticket
app.post('/api/admin/tickets', requireAdminAuth, (req, res) => {
  const {
    name, artist, category, price, voucherQty, image, description,
    eventDate, venue, location, vipRequired, purchaseLimit, maxQuantity
  } = req.body;

  if (!name || !artist || !price) {
    return res.status(400).json({ error: 'Name, artist, and price are required' });
  }

  const newTicket: Ticket = {
    id: `tkt-custom-${Date.now()}`,
    name,
    artist,
    category: category || 'Music',
    price: parseFloat(price),
    voucherQty: parseInt(voucherQty, 10) || 1,
    image: image || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80',
    description: description || 'Exciting live musical showcase.',
    eventDate: eventDate || '2026-11-30',
    venue: venue || 'JAMBASE Arena',
    location: location || 'Global Stream & In-Person',
    vipRequired: parseInt(vipRequired, 10) || 1,
    purchaseLimit: parseInt(purchaseLimit, 10) || 50,
    maxQuantity: parseInt(maxQuantity, 10) || 10,
    soldCount: 0,
    isActive: true,
    isPopular: true
  };

  tickets.unshift(newTicket);
  persistDb(`Admin Created Ticket: ${newTicket.name}`);
  res.json({ success: true, ticket: newTicket });
});

app.put('/api/admin/tickets/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const index = tickets.findIndex(t => t.id === id);
  if (index === -1) return res.status(404).json({ error: 'Ticket not found' });

  tickets[index] = {
    ...tickets[index],
    ...req.body,
    price: req.body.price !== undefined ? parseFloat(req.body.price) : tickets[index].price
  };

  persistDb(`Admin Updated Ticket: ${tickets[index].name}`);
  res.json({ success: true, ticket: tickets[index] });
});

app.delete('/api/admin/tickets/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  tickets = tickets.filter(t => t.id !== id);
  persistDb(`Admin Deleted Ticket: ${id}`);
  res.json({ success: true, message: 'Ticket removed' });
});

// Admin: Create Category
app.post('/api/admin/categories', requireAdminAuth, (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Category name is required' });

  const newCat: Category = {
    id: `cat-${Date.now()}`,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    isActive: true
  };

  categories.push(newCat);
  persistDb(`Admin Created Category: ${newCat.name}`);
  res.json({ success: true, category: newCat });
});

// Admin: Update Announcement / Notices
app.put('/api/admin/notices', requireAdminAuth, (req, res) => {
  const { title, content } = req.body;
  if (!title) return res.status(400).json({ error: 'Announcement title is required' });

  if (notices.length > 0) {
    notices[0].title = title;
    if (content) notices[0].content = content;
    notices[0].date = new Date().toISOString().slice(0, 10);
  } else {
    notices.push({
      id: `n-${Date.now()}`,
      title,
      content: content || title,
      date: new Date().toISOString().slice(0, 10),
      type: 'info'
    });
  }

  persistDb('Update Announcement', true);
  res.json({ success: true, message: 'Announcement updated successfully', notices });
});

// ==========================================
// VIP DATA PROTECTION & DATABASE BACKUP APIs
// ==========================================

// GET List of all database backups and snapshots
app.get('/api/admin/backups', requireAdminAuth, (req, res) => {
  const snapshots = dbManager.listBackupSnapshots();
  res.json({
    success: true,
    backups: snapshots,
    count: snapshots.length
  });
});

// POST Create manual backup snapshot
app.post('/api/admin/backups/create', requireAdminAuth, (req, res) => {
  const { reason } = req.body;
  const snapshot = dbManager.createBackupSnapshot(
    dbManager.getDb(),
    'manual',
    reason || 'Manual Administrator VIP Protection Snapshot'
  );

  if (!snapshot) {
    return res.status(500).json({ error: 'Failed to create backup snapshot' });
  }

  res.json({
    success: true,
    message: `Backup snapshot ${snapshot.filename} created successfully.`,
    snapshot
  });
});

// POST Restore database from a backup snapshot
app.post('/api/admin/backups/restore', requireAdminAuth, (req, res) => {
  const { snapshotId } = req.body;
  if (!snapshotId) {
    return res.status(400).json({ error: 'Snapshot ID is required' });
  }

  const result = dbManager.restoreFromSnapshot(snapshotId);
  if (!result.success) {
    return res.status(500).json({ error: result.message });
  }

  // Refresh active in-memory pointers
  syncMemoryPointers();
  recalculateUserState(PRIMARY_USER_ID);

  res.json({
    success: true,
    message: result.message
  });
});

// GET Database Integrity Audit Report
app.get('/api/admin/backups/verify-integrity', requireAdminAuth, (req, res) => {
  const report = dbManager.verifyIntegrity();
  res.json(report);
});

// GET Export entire database JSON
app.get('/api/admin/backups/export', requireAdminAuth, (req, res) => {
  const fullDb = dbManager.exportData();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename=jambase_backup_${new Date().toISOString().slice(0, 10)}.json`);
  res.json(fullDb);
});

// POST Import database JSON with pre-validation and safety latch
app.post('/api/admin/backups/import', requireAdminAuth, (req, res) => {
  const { data } = req.body;
  if (!data) {
    return res.status(400).json({ error: 'No database payload provided' });
  }

  const result = dbManager.importData(data);
  if (!result.success) {
    return res.status(400).json({ error: result.message });
  }

  // Refresh active in-memory pointers
  syncMemoryPointers();
  recalculateUserState(PRIMARY_USER_ID);

  res.json({
    success: true,
    message: result.message
  });
});

// GET Post/Pre-Deployment Financial Verification Status
app.get('/api/admin/system/deploy-verification', requireAdminAuth, (req, res) => {
  const status = getVerificationStatus();
  res.json({
    success: true,
    ...status
  });
});

// POST Run Manual Pre-Deployment Live Backup & Verification Audit
app.post('/api/admin/system/deploy-verification/run', requireAdminAuth, (req, res) => {
  const manifest = createPreDeploymentSnapshot('Manual Financial Verification & Backup Run from Admin Portal');
  const report = verifyPostDeployment();
  res.json({
    success: true,
    manifest,
    report,
    message: report?.message || 'Deployment verification completed.'
  });
});

// User: Update Profile
app.put('/api/user/profile', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  // CRITICAL FINANCIAL SECURITY: Explicitly reject any attempt to pass protected financial fields
  const forbiddenFields = [
    'balance', 'etbBalance', 'usdBalance', 'frozenBalance', 'etbFrozenBalance',
    'usdFrozenBalance', 'totalAssets', 'usdTotalAssets', 'etbTotalAssets',
    'vipLevel', 'etbVipLevel', 'customVipOverride', 'etbCustomVipOverride',
    'totalDeposit', 'totalWithdrawal', 'totalEarnedIncome', 'todayEarnedIncome',
    'totalVipProfit', 'totalTeamCommission'
  ];
  for (const field of forbiddenFields) {
    if (req.body[field] !== undefined) {
      console.warn(`[SECURITY ALERT] Rejected unauthorized attempt by user ${user.id} to tamper with financial field: ${field}`);
      return res.status(403).json({ error: 'Security violation: Members cannot manipulate financial balances, assets, or VIP tiers.' });
    }
  }

  const { username, email, phone, walletAddress, avatar } = req.body;
  if (username) user.username = username;
  if (email) user.email = email;
  if (phone) user.phone = phone;
  if (walletAddress) user.walletAddress = walletAddress;
  if (avatar) user.avatar = avatar;

  recalculateUserState(user.id);
  persistDb(`User Profile Updated: ${user.username}`);
  res.json({ success: true, message: 'Profile updated successfully', user });
});

// User: Update Security & Preferences
app.put('/api/user/security', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  // CRITICAL FINANCIAL SECURITY: Explicitly reject any attempt to pass protected financial fields
  const forbiddenFields = [
    'balance', 'etbBalance', 'usdBalance', 'frozenBalance', 'etbFrozenBalance',
    'usdFrozenBalance', 'totalAssets', 'usdTotalAssets', 'etbTotalAssets',
    'vipLevel', 'etbVipLevel', 'customVipOverride', 'etbCustomVipOverride',
    'totalDeposit', 'totalWithdrawal', 'totalEarnedIncome', 'todayEarnedIncome',
    'totalVipProfit', 'totalTeamCommission'
  ];
  for (const field of forbiddenFields) {
    if (req.body[field] !== undefined) {
      console.warn(`[SECURITY ALERT] Rejected unauthorized attempt by user ${user.id} to tamper with financial field: ${field}`);
      return res.status(403).json({ error: 'Security violation: Members cannot manipulate financial balances, assets, or VIP tiers.' });
    }
  }

  const { autoCompound } = req.body;
  if (autoCompound !== undefined) user.autoCompound = Boolean(autoCompound);

  persistDb(`User Security Updated: ${user.username}`);
  res.json({ success: true, message: 'Security preferences updated', user });
});

// ==========================================
// API 404 & GLOBAL JSON ERROR HANDLER
// Prevents API routes from ever falling through to HTML SPA fallback
// ==========================================
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API route not found: ${req.method} ${req.path}`
  });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Global API Error caught:', err);
  if (res.headersSent) {
    return next(err);
  }
  const isTooLarge = err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413 || (err.message && err.message.toLowerCase().includes('too large'));
  const statusCode = isTooLarge ? 413 : (err.status || err.statusCode || 500);
  const errorMessage = isTooLarge
    ? 'Request entity too large. The uploaded payment slip exceeds the maximum allowed limit (64MB). Please select a compressed image or receipt photo.'
    : (err.message || 'Server error occurred');

  res.setHeader('Content-Type', 'application/json');
  return res.status(statusCode).json({
    success: false,
    error: errorMessage
  });
});

// ==========================================
// VITE MIDDLEWARE / SPA FALLBACK
// ==========================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // CRITICAL BALANCE & FINANCIAL DATA SECURITY: Automated verification on every server start / reload
  try {
    const postReport = verifyPostDeployment();
    console.log(`[DeployGuard] Server start verification: ${postReport.status}. Protected ${postReport.currentMemberCount} members (${postReport.currentTotalEtb.toLocaleString()} ETB, $${postReport.currentTotalUsd.toFixed(2)} USDT).`);
  } catch (e) {
    console.error('[DeployGuard] Server start verification exception:', e);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JAMBASE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
