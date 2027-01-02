process.env.TZ = 'UTC';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import {
  VIP_TIERS,
  ETB_VIP_TIERS,
  ETHIOPIAN_BANKS,
  DEFAULT_CURRENCY_CONFIG,
  INITIAL_CATEGORIES,
  INITIAL_ARTISTS,
  INITIAL_TICKETS,
  INITIAL_TASKS,
  INITIAL_NOTICES
} from './src/data/seedData';
import { DEFAULT_TEAM_REWARD_MILESTONES } from './src/data/teamRewardsDefaults';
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
  TaskCommissionRecord,
  TeamRewardMilestone,
  TeamRewardMilestoneView,
  TeamRewardClaim,
  TeamRewardEligibilityOverride,
  TeamRewardStatus
} from './src/types';
import {
  createPreDeploymentSnapshot,
  verifyPostDeployment,
  getVerificationStatus
} from './src/server/deployGuard';
import { getPublicBankConfig, getPublicTelebirrConfig, getEnvTelegramConfig } from './src/server/dbPaths';
import {
  APK_MIME_TYPE,
  MAX_APK_SIZE_BYTES,
  getPublicApkRelease,
  getActiveApkFile,
  incrementApkDownloadCount,
  saveApkReleaseFromBuffer,
  deleteCurrentApkRelease
} from './src/server/apkReleaseStore';
import { formatUtcDateTime } from './src/utils/utcTime';

const app = express();
app.disable('x-powered-by');
const PORT = Number(process.env.PORT) || 3000;
const CANONICAL_APP_URL = 'https://mngmusic.uk';
const rawConfiguredAppUrl = (process.env.APP_URL || process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
const APP_URL =
  rawConfiguredAppUrl && !/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(rawConfiguredAppUrl)
    ? rawConfiguredAppUrl
    : CANONICAL_APP_URL;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://mngmusic.uk',
  'https://www.mngmusic.uk',
  'https://localhost',
  'capacitor://localhost'
];
const envAllowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const ALLOWED_ORIGINS = Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...envAllowedOrigins]));

app.set('trust proxy', 1);

// Standard HTTP Security Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-User-Id, X-Admin-Token, Cache-Control, Pragma, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    return origin && ALLOWED_ORIGINS.includes(origin) ? res.status(204).end() : res.status(403).end();
  }
  next();
});

// Lightweight built-in gzip compression middleware (no extra dependency)
// Skips SSE event streams, binary APK downloads, and Range requests.
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (
    req.method === 'HEAD' ||
    !acceptEncoding.includes('gzip') ||
    req.headers.range ||
    req.path === '/api/admin/events' ||
    req.path === '/api/app/download'
  ) {
    return next();
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const chunks: Buffer[] = [];
  let bypassed = false;

  const shouldCompress = () => {
    if (res.getHeader('Content-Encoding')) return false;
    const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
    if (!ct) return false;
    return (
      ct.includes('application/json') ||
      ct.includes('text/') ||
      ct.includes('javascript') ||
      ct.includes('svg+xml')
    );
  };

  (res as any).write = function (chunk: any, encoding?: any, cb?: any) {
    if (bypassed || !shouldCompress()) {
      bypassed = true;
      return origWrite(chunk, encoding, cb);
    }
    if (chunk != null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : 'utf8'));
    }
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  (res as any).end = function (chunk?: any, encoding?: any, cb?: any) {
    if (bypassed || !shouldCompress()) {
      return origEnd(chunk, encoding, cb);
    }
    if (chunk != null && typeof chunk !== 'function') {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : 'utf8'));
    }
    const raw = Buffer.concat(chunks);
    const done = typeof chunk === 'function' ? chunk : typeof encoding === 'function' ? encoding : cb;
    if (res.statusCode === 204 || res.statusCode === 304) {
      return origEnd(done);
    }
    if (raw.length < 1024) {
      if (!res.headersSent) res.setHeader('Content-Length', raw.length);
      return origEnd(raw, done);
    }
    zlib.gzip(raw, { level: 6 }, (err, compressed) => {
      if (err || compressed.length >= raw.length) {
        if (!res.headersSent) res.setHeader('Content-Length', raw.length);
        return origEnd(raw, done);
      }
      if (!res.headersSent) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', compressed.length);
      }
      return origEnd(compressed, done);
    });
    return res;
  };

  next();
});

app.use(express.json({ limit: '64mb' }));
app.use(express.urlencoded({ extended: true, limit: '64mb' }));

// Prevent mobile browsers, WebViews, and reverse proxies from caching private auth/member/admin responses
const PRIVATE_NO_STORE_PREFIXES = [
  '/api/auth',
  '/api/user',
  '/api/finance',
  '/api/income',
  '/api/team',
  '/api/tasks',
  '/api/team-rewards',
  '/api/task-commissions',
  '/api/purchases',
  '/api/ledger',
  '/api/grab',
  '/api/tickets/purchase',
  '/api/tickets/claim-profit',
  '/api/tickets/settle',
  '/api/welfare',
  '/api/upload',
  '/api/admin'
];

function applyNoStoreHeaders(res: express.Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, private, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Vary', 'Authorization, X-User-Id, Cookie');
}

app.use((req, res, next) => {
  const pathLower = (req.path || '').toLowerCase();
  if (PRIVATE_NO_STORE_PREFIXES.some(prefix => pathLower === prefix || pathLower.startsWith(`${prefix}/`))) {
    applyNoStoreHeaders(res);
  }
  next();
});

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
let teamRewardMilestones: TeamRewardMilestone[] = Array.isArray(db.teamRewardMilestones) && db.teamRewardMilestones.length > 0
  ? db.teamRewardMilestones
  : DEFAULT_TEAM_REWARD_MILESTONES.map(m => ({ ...m }));
let teamRewardClaims: TeamRewardClaim[] = Array.isArray(db.teamRewardClaims) ? db.teamRewardClaims : [];
let teamRewardEligibilityOverrides: Record<string, TeamRewardEligibilityOverride> =
  db.teamRewardEligibilityOverrides && typeof db.teamRewardEligibilityOverrides === 'object'
    ? db.teamRewardEligibilityOverrides
    : {};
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
  teamRewardMilestones = Array.isArray(db.teamRewardMilestones) && db.teamRewardMilestones.length > 0
    ? db.teamRewardMilestones
    : DEFAULT_TEAM_REWARD_MILESTONES.map(m => ({ ...m }));
  teamRewardClaims = Array.isArray(db.teamRewardClaims) ? db.teamRewardClaims : [];
  teamRewardEligibilityOverrides =
    db.teamRewardEligibilityOverrides && typeof db.teamRewardEligibilityOverrides === 'object'
      ? db.teamRewardEligibilityOverrides
      : {};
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
  db.teamRewardMilestones = teamRewardMilestones;
  db.teamRewardClaims = teamRewardClaims;
  db.teamRewardEligibilityOverrides = teamRewardEligibilityOverrides;
  db.auditLogs = auditLogs;
  db.currencyConfig = currencyConfig;
  db.telegramSupportConfig = telegramSupportConfig;
  dbManager.save(reason, triggerBackup);
}

/**
 * System B (ETB) VIP Tier Engine with strict non-overlapping semi-open intervals [min, nextMin):
 * - VIP 1: 2,000 <= balance < 100,000 ETB (3.0% daily compound profit)
 * - VIP 2: 100,000 <= balance < 250,000 ETB (4.0% daily compound profit)
 * - VIP 3: 250,000 <= balance < 500,000 ETB (5.0% daily compound profit)
 * - VIP 4: 500,000 <= balance < 2,000,000 ETB (6.0% daily compound profit)
 * - VIP 5: >= 2,000,000 ETB (7.0% daily compound profit, yield base capped at 5,000,000 ETB)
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

function sanitizeUserForClient<T extends Record<string, any> | null>(u: T): T {
  if (!u || typeof u !== 'object') return u;
  const clone: any = { ...u };
  delete clone.password;
  delete clone.passwordHint;
  return clone as T;
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function stripLargeSlipData(data: any): any {
  if (!data || typeof data !== 'object') return data;
  if (typeof data.paymentSlipUrl === 'string' && data.paymentSlipUrl.length > 512) {
    const clone = { ...data };
    clone.hasPaymentSlip = true;
    delete clone.paymentSlipUrl;
    return clone;
  }
  return data;
}

function broadcastAdminActivity(event: {
  type: string;
  title: string;
  description: string;
  performedBy?: string;
  targetType?: 'user' | 'deposit' | 'withdrawal' | 'transaction' | 'system';
  targetId?: string;
  data?: any;
}) {
  const compactData = stripLargeSlipData(event.data);
  const logEntry: AuditLogEntry = {
    id: generateUniqueId('AUD'),
    timestamp: new Date().toISOString(),
    action: event.type,
    performedBy: event.performedBy || 'System',
    targetType: event.targetType || 'system',
    targetId: event.targetId || '',
    details: `${event.title} - ${event.description}`,
    metadata: compactData
  };

  auditLogs.unshift(logEntry);
  if (auditLogs.length > 500) {
    auditLogs.pop();
  }

  // Push lightweight SSE event to all connected admin portals immediately
  const payload = JSON.stringify({
    ...event,
    data: compactData,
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

// ETB-Only Platform Configuration (USDT/TRC20/BEP20 channels removed)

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

  const isUsd = (currency as string) === 'USD';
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
 * Server-side revocable member session store (opaque random tokens, never persisted into member database records).
 */
const MEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const activeMemberSessions = new Map<string, { userId: string; createdAt: number; expiresAt: number }>();
const revokedMemberTokens = new Set<string>();
const LEGACY_MEMBER_COOKIE_NAMES = [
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

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers['authorization'];
  if (typeof authHeader !== 'string') return '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

function pruneExpiredMemberSessions() {
  const now = Date.now();
  if (activeMemberSessions.size > 5000) {
    for (const [tok, sess] of activeMemberSessions.entries()) {
      if (sess.expiresAt <= now) activeMemberSessions.delete(tok);
    }
  }
  if (revokedMemberTokens.size > 10000) {
    revokedMemberTokens.clear();
  }
}

function createMemberSessionToken(userId: string): string {
  pruneExpiredMemberSessions();
  const now = Date.now();
  const token = `mng_${crypto.randomBytes(32).toString('hex')}`;
  activeMemberSessions.set(token, {
    userId,
    createdAt: now,
    expiresAt: now + MEMBER_SESSION_TTL_MS
  });
  return token;
}

function revokeMemberSessionToken(token: string) {
  if (!token) return;
  activeMemberSessions.delete(token);
  revokedMemberTokens.add(token);
  if (revokedMemberTokens.size > 10000) {
    revokedMemberTokens.clear();
  }
}

function clearMemberAuthCookies(res: express.Response) {
  for (const name of LEGACY_MEMBER_COOKIE_NAMES) {
    res.clearCookie(name, { path: '/', httpOnly: true, sameSite: 'lax' });
    res.clearCookie(name, { path: '/', httpOnly: false, sameSite: 'lax' });
  }
}

/**
 * Strictly resolves the active authenticated member ID from the Bearer session token.
 * Rejects revoked, expired, missing, forged, or header-mismatched requests to prevent cross-account reuse.
 */
function resolveUserId(req: express.Request): string | null {
  const bearerToken = extractBearerToken(req);
  if (!bearerToken) return null;
  if (revokedMemberTokens.has(bearerToken)) return null;

  const session = activeMemberSessions.get(bearerToken);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    activeMemberSessions.delete(bearerToken);
    return null;
  }

  const headerUserId = typeof req.headers['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
  if (headerUserId && headerUserId !== session.userId) {
    return null;
  }

  const user = users[session.userId];
  if (!user || user.status === 'suspended') {
    activeMemberSessions.delete(bearerToken);
    return null;
  }

  return session.userId;
}

/**
 * Returns all direct and indirect referrals for a given user,
 * keeping status synced with registered member accounts and ensuring
 * any user registered with this user's referral code/inviterId is included.
 */
function getReferralsForUser(user: User): ReferralMember[] {
  const result: ReferralMember[] = [];
  const seenKeys = new Set<string>();
  const allUsersList = Object.values(users);

  // Pre-build O(1) lookup maps to eliminate O(N^2) scans during login/finance/profile calls
  const usersByLowerUsername = new Map<string, User>();
  const userIdByRefCode = new Map<string, string>();
  for (const u of allUsersList) {
    const uname = (u.username || '').trim().toLowerCase();
    if (uname && !usersByLowerUsername.has(uname)) {
      usersByLowerUsername.set(uname, u);
    }
    const rCode = (u.referralCode || '').trim().toUpperCase();
    if (rCode && !userIdByRefCode.has(rCode)) {
      userIdByRefCode.set(rCode, u.id);
    }
  }

  const directRefOwnerByUsername = new Map<string, string>();
  for (const r of referrals) {
    if (r.level === 1 && r.username) {
      const uname = r.username.trim().toLowerCase();
      const cand = r.uplineId && users[r.uplineId] ? r.uplineId : (r.userId && users[r.userId] ? r.userId : '');
      if (cand && !directRefOwnerByUsername.has(uname)) {
        directRefOwnerByUsername.set(uname, cand);
      }
    }
  }

  const resolveDirectFast = (memberId: string): string | null => {
    const member = users[memberId];
    if (!member) return null;
    if (member.inviterId && member.inviterId !== memberId && users[member.inviterId]) {
      return member.inviterId;
    }
    if (member.referredBy && member.referredBy.trim()) {
      const invId = userIdByRefCode.get(member.referredBy.trim().toUpperCase());
      if (invId && invId !== memberId) return invId;
    }
    const refOwner = directRefOwnerByUsername.get((member.username || '').trim().toLowerCase());
    if (refOwner && refOwner !== memberId && users[refOwner]) {
      return refOwner;
    }
    return null;
  };

  const makePhoneKey = (phone?: string) => (phone || '').replace(/[\s()+-]/g, '');

  const computeQualification = (matchUser: User) => {
    const etbBal = typeof matchUser.etbBalance === 'number' ? matchUser.etbBalance : 0;
    const etbDep = typeof matchUser.etbTotalDeposit === 'number' ? matchUser.etbTotalDeposit : 0;
    const minEtbDep = currencyConfig.etbMinDeposit || 2000;
    return {
      etbQualified: etbBal >= minEtbDep || etbDep >= minEtbDep,
      displayBalance: etbBal,
      displayDeposit: etbDep
    };
  };

  // 1. Strict ownership & unique-member deduplication
  for (const r of referrals) {
    const isOwner = Boolean(
      ((r as any).uplineId && (r as any).uplineId === user.id) ||
      ((r as any).userId && (r as any).userId === user.id)
    );
    if (!isOwner) continue;

    const rUnameLower = (r.username || '').trim().toLowerCase();
    const candidateUser = usersByLowerUsername.get(rUnameLower);
    const matchUser = candidateUser && candidateUser.id !== user.id ? candidateUser : undefined;
    const unameKey = `u:${rUnameLower}`;
    const uidKey = matchUser ? `id:${matchUser.id}` : `ref:${r.id}`;
    const phoneKey = matchUser?.phone ? `p:${makePhoneKey(matchUser.phone)}` : '';

    if (seenKeys.has(unameKey) || seenKeys.has(uidKey) || (phoneKey && seenKeys.has(phoneKey))) {
      continue;
    }

    if (matchUser) {
      const qual = computeQualification(matchUser);
      const isValidNow = Boolean(r.isValid || qual.etbQualified);
      const enriched: ReferralMember & { activeCurrency?: string } = {
        ...r,
        balance: qual.displayBalance,
        totalDeposit: qual.displayDeposit > 0 ? qual.displayDeposit : r.totalDeposit,
        isValid: isValidNow,
        disqualifiedReason: isValidNow ? undefined : (r.disqualifiedReason || `Pending initial ETB recharge (${(currencyConfig.etbMinDeposit || 2000).toLocaleString()}+ ETB)`),
        activeCurrency: 'ETB'
      };
      result.push(enriched);
    } else {
      result.push(r);
    }

    seenKeys.add(unameKey);
    seenKeys.add(uidKey);
    if (phoneKey) seenKeys.add(phoneKey);
  }

  // 2. Also inspect registered accounts connected via 3-tier referral hierarchy (O(1) upline hops)
  for (const regUser of allUsersList) {
    if (regUser.id === user.id) continue;
    const unameKey = `u:${(regUser.username || '').trim().toLowerCase()}`;
    const uidKey = `id:${regUser.id}`;
    const phoneKey = regUser.phone ? `p:${makePhoneKey(regUser.phone)}` : '';
    if (seenKeys.has(unameKey) || seenKeys.has(uidKey) || (phoneKey && seenKeys.has(phoneKey))) continue;

    let matchedTier: 1 | 2 | 3 | null = null;
    const visited = new Set<string>([regUser.id]);
    let curId = regUser.id;
    for (const cfg of TASK_COMMISSION_TIERS) {
      const upId = resolveDirectFast(curId);
      if (!upId || visited.has(upId) || !users[upId]) break;
      if (upId === user.id) {
        matchedTier = cfg.tier;
        break;
      }
      visited.add(upId);
      curId = upId;
    }

    if (matchedTier) {
      const qual = computeQualification(regUser);
      const minEtbDep = currencyConfig.etbMinDeposit || 2000;
      const prefix = matchedTier === 1 ? 'ref' : `ref-lvl${matchedTier}`;
      const newRef: ReferralMember & { activeCurrency?: string } = {
        id: `${prefix}-${regUser.id}`,
        userId: user.id,
        uplineId: user.id,
        username: regUser.username,
        email: regUser.email || `${regUser.username.toLowerCase()}@mngmusic.vip`,
        avatar: regUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80',
        registeredAt: regUser.createdAt || new Date().toISOString(),
        totalDeposit: qual.displayDeposit,
        totalPurchases: (regUser as any).recordExpenditure || 0,
        balance: qual.displayBalance,
        isValid: qual.etbQualified,
        disqualifiedReason: qual.etbQualified ? undefined : `Pending initial ETB recharge (${minEtbDep.toLocaleString()}+ ETB)`,
        level: matchedTier,
        activeCurrency: 'ETB'
      };
      result.push(newRef);
      seenKeys.add(unameKey);
      seenKeys.add(uidKey);
      if (phoneKey) seenKeys.add(phoneKey);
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

  // Force ETB-only runtime workspace (legacy usdBalance/usdFrozenBalance preserved passively on disk for deployGuard safety)
  user.activeCurrency = 'ETB';

  // Initialize separated USD & ETB ledger cumulative metrics safely if missing
  if (user.usdTotalVipProfit === undefined || user.usdTotalVipProfit === null) {
    const usdVipSum = incomeRecords
      .filter(r => r.userId === user.id && (r.currency || 'USD') === 'USD' && (r.categoryType === 'vip_profit' || r.categoryType === 'ticket'))
      .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);
    user.usdTotalVipProfit = Number(usdVipSum.toFixed(2));
  }
  if (user.usdTotalTaskCommission === undefined || user.usdTotalTaskCommission === null) {
    const usdTaskCommSum = taskCommissions
      .filter(tc => tc.uplineUserId === user.id && (tc.currency as string) === 'USD')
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
    user.dailyTicketStartingBalance = user.etbBalance || 0;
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

  // Mirror ETB fields onto primary convenience fields (ETB-only runtime)
  user.activeCurrency = 'ETB';
  user.balance = user.etbBalance || 0;
  user.frozenBalance = user.etbFrozenBalance || 0;
  user.totalAssets = user.etbTotalAssets || 0;
  user.totalVipProfit = user.etbTotalVipProfit || 0;
  user.totalTeamCommission = user.etbTotalTeamCommission || 0;
  user.totalTaskCommission = user.etbTotalTaskCommission || 0;
  user.todayVipProfit = user.todayEtbProfit || 0;
  user.todayTeamCommission = user.todayEtbTeamCommission || 0;
  user.todayTaskCommission = user.todayEtbTaskCommission || 0;
  user.totalEarnedIncome = user.etbTotalEarnedIncome || 0;
  user.lastProfitClaimDate = user.lastProfitClaimDate_ETB;

  return user;
}

// ==========================================
// API ROUTES
// ==========================================

// Health check
app.get('/api/health', (req, res) => {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  res.json({
    status: 'ok',
    time: nowIso,
    serverUtc: nowIso,
    serverUtcMs: nowMs,
    timezone: 'UTC',
    platform: 'MNG MUSIC',
    currency: 'ETB',
    appUrl: APP_URL || undefined
  });
});

// GET Current User Profile & Synchronized State
app.get('/api/user', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) {
    return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  }
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(sanitizeUserForClient(user));
});

// Batched public bootstrap endpoint: cuts 6 startup HTTP requests down to 1
app.get('/api/bootstrap', (req, res) => {
  const cbeBankInfo = getPublicBankConfig(currencyConfig.etbMinDeposit || 2000);
  const telebirrInfo = getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000);
  const config = { ...currencyConfig, etbCryptoWithdrawEnabled: false };
  const etagSeed = `${db.lastUpdated || ''}|${tickets.length}|${categories.length}|${artists.length}|${notices.length}|${cbeBankInfo.accountNumber}|${telebirrInfo.accountNumber}|${config.etbMinDeposit}|${config.etbMinWithdrawal}|${ETB_VIP_TIERS.map(t => t.dailyRate).join(',')}`;
  const etag = `W/"${crypto.createHash('md5').update(etagSeed).digest('hex').slice(0, 12)}"`;
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.setHeader('ETag', etag);
  if (req.headers['if-none-match'] === etag) {
    return res.status(304).end();
  }
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  return res.json({
    success: true,
    currency: 'ETB',
    serverUtc: nowIso,
    serverUtcMs: nowMs,
    timezone: 'UTC',
    tickets,
    categories,
    artists,
    notices,
    etbVipTiers: ETB_VIP_TIERS,
    cbeBankInfo,
    telebirrInfo,
    ethiopianBanks: ETHIOPIAN_BANKS,
    config
  });
});

// GET ETB VIP Tiers Info
app.get('/api/vip-tiers', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
  return res.json(ETB_VIP_TIERS);
});

// GET ETB Currency Configuration & Official Bank Info (Public Read-Only)
app.get('/api/currency-config', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.json({
    success: true,
    currency: 'ETB',
    etbVipTiers: ETB_VIP_TIERS,
    cbeBankInfo: getPublicBankConfig(currencyConfig.etbMinDeposit || 2000),
    telebirrInfo: getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000),
    ethiopianBanks: ETHIOPIAN_BANKS,
    config: { ...currencyConfig, etbCryptoWithdrawEnabled: false }
  });
});

// Strictly Prohibit Cross-Currency Transfers / Conversions
app.post('/api/finance/transfer', (_req, res) => {
  return res.status(403).json({
    success: false,
    error: 'MNG MUSIC operates exclusively in Ethiopian Birr (ETB). Cross-currency transfers are disabled.'
  });
});

// GET Tickets (with optional category filter)
app.get('/api/tickets', (req, res) => {
  const { category, search } = req.query;
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  let filtered = tickets;

  if (category && category !== 'all') {
    const catLower = String(category).toLowerCase();
    filtered = filtered.filter(t => t.category.toLowerCase() === catLower);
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
app.get('/api/categories', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json(categories);
});

// GET Artists
app.get('/api/artists', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json(artists);
});

// GET Notices
app.get('/api/notices', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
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

// POST Set Active Currency (ETB-only)
app.post('/api/user/currency', (req, res) => {
  const { currency } = req.body || {};
  if (currency && String(currency).toUpperCase() !== 'ETB') {
    return res.status(400).json({ error: 'Only Ethiopian Birr (ETB) is supported on MNG MUSIC.' });
  }
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  user.activeCurrency = 'ETB';
  recalculateUserState(user.id);
  res.json({ success: true, activeCurrency: 'ETB', user });
});

// Daily 24-Hour UTC Compound Profit Engine (Auto + Manual Grab unified)
// STRICT RULES:
// 1. Profit is credited ONCE per 24-hour UTC cycle per user (auto or manual share the exact same idempotent lock & date guard).
// 2. Profit strictly follows the user's ETB VIP level rate:
//    VIP 1: 3.0%, VIP 2: 4.0%, VIP 3: 5.0%, VIP 4: 6.0%, VIP 5: 7.0% daily compound profit.
// 3. Profit is calculated on current available ETB investment balance (capped at 5,000,000 ETB base for VIP 5).
// 4. Daily profit is automatically added to the ETB investment balance so the next UTC cycle compounds on profit + principal.
// 5. Duplicate claims, concurrent requests, and duplicate transactions are strictly blocked.
// 6. Existing 3-level ETB Task Commissions (Level A 16%, Level B 8%, Level C 4%) are preserved once per UTC cycle.
const processingProfitUserIds = new Set<string>();
let isAutoCompoundingRunning = false;
let lastAutoCompoundRunAt: string | null = null;
let lastAutoCompoundUtcDate: string | null = null;
let lastAutoCompoundCreditedCount = 0;

function hasEtbVipProfitForUtcDate(userId: string, todayUtc: string): boolean {
  const user = users[userId];
  if (user?.lastProfitClaimDate_ETB === todayUtc) return true;

  const deterministicTxId = `TXN-GRAB-ETB-${userId}-${todayUtc}`;
  const deterministicIncId = `INC-GRAB-ETB-${userId}-${todayUtc}`;

  const hasIncomeRecord = incomeRecords.some(
    (r) =>
      r.userId === userId &&
      r.currency === 'ETB' &&
      r.categoryType === 'vip_profit' &&
      (r.id === deterministicIncId || (typeof r.timestamp === 'string' && r.timestamp.slice(0, 10) === todayUtc))
  );
  if (hasIncomeRecord) return true;

  const hasTxRecord = transactions.some(
    (t) =>
      t.userId === userId &&
      t.currency === 'ETB' &&
      (t.type === 'vip_profit' || t.category === 'vip_profit') &&
      (t.id === deterministicTxId || (typeof t.createdAt === 'string' && t.createdAt.slice(0, 10) === todayUtc))
  );
  return hasTxRecord;
}

type CompoundProfitResult =
  | {
      ok: true;
      user: User;
      dailyProfit: number;
      eligibleBase: number;
      appliedRate: number;
      vipLevel: number;
      newBalance: number;
      taskCommissionsDistributed: number;
      transactionId: string;
      incomeId: string;
      mode: 'auto' | 'manual';
    }
  | {
      ok: false;
      status: number;
      code: 'not_found' | 'restricted' | 'in_progress' | 'already_claimed' | 'below_minimum' | 'zero_profit';
      error: string;
    };

function creditDailyCompoundProfitForUser(
  userId: string,
  todayUtc: string,
  mode: 'auto' | 'manual',
  persistImmediately = true
): CompoundProfitResult {
  if (processingProfitUserIds.has(userId)) {
    return {
      ok: false,
      status: 409,
      code: 'in_progress',
      error: 'A daily profit calculation is already in progress for this account. Please wait a moment.'
    };
  }

  processingProfitUserIds.add(userId);
  try {
    const user = recalculateUserState(userId);
    if (!user) {
      return { ok: false, status: 404, code: 'not_found', error: 'User not found' };
    }

    if (user.status === 'suspended' || user.status === 'frozen') {
      return {
        ok: false,
        status: 403,
        code: 'restricted',
        error: 'Account is restricted and cannot execute daily income tasks.'
      };
    }

    if (hasEtbVipProfitForUtcDate(user.id, todayUtc)) {
      // Keep date marker synchronized if a matching record already exists for this UTC date
      if (user.lastProfitClaimDate_ETB !== todayUtc) {
        user.lastProfitClaimDate_ETB = todayUtc;
        user.lastProfitClaimDate = todayUtc;
      }
      return {
        ok: false,
        status: 400,
        code: 'already_claimed',
        error: `Daily ETB income can be earned only once a day. You have already received your ETB VIP compound profit for UTC ${todayUtc}. Next daily cycle unlocks at 00:00 UTC.`
      };
    }

    const minEtb = currencyConfig.etbMinDeposit || 2000;
    const rawEtbAvailable = Number((user.etbBalance || 0).toFixed(2));
    if (rawEtbAvailable < minEtb) {
      return {
        ok: false,
        status: 400,
        code: 'below_minimum',
        error: `Minimum ${minEtb.toLocaleString()} ETB Available Balance is required to earn ETB VIP compound profit. Your current ETB balance is ${rawEtbAvailable.toLocaleString()} ETB.`
      };
    }

    const rawLevel = user.etbVipLevel || computeEtbVipLevel(user.etbTotalAssets || rawEtbAvailable);
    const etbTierNum = Math.min(5, Math.max(1, rawLevel));
    const tier = ETB_VIP_TIERS.find(t => t.level === etbTierNum) || ETB_VIP_TIERS[0];
    const appliedRate = tier.dailyRate;

    // Compound profit base respects ETB VIP 5 max eligible balance (5,000,000 ETB)
    const eligibleBase = Number(Math.min(rawEtbAvailable, 5000000).toFixed(2));
    const dailyProfit = Number((eligibleBase * appliedRate).toFixed(2));

    if (dailyProfit <= 0) {
      return {
        ok: false,
        status: 400,
        code: 'zero_profit',
        error: 'Available ETB balance is insufficient to generate profit.'
      };
    }

    const nowIso = new Date().toISOString();
    const prevBalance = rawEtbAvailable;
    user.etbBalance = Number((rawEtbAvailable + dailyProfit).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
    user.todayEtbProfit = dailyProfit;
    user.etbTotalVipProfit = Number(((user.etbTotalVipProfit || 0) + dailyProfit).toFixed(2));
    user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + dailyProfit).toFixed(2));
    user.lastProfitClaimDate_ETB = todayUtc;
    user.lastDailyIncomeDate = todayUtc;
    user.lastIncomeCalculatedAt = nowIso;

    // Deterministic unique IDs per user per UTC cycle prevent duplicate records
    const txId = `TXN-GRAB-ETB-${user.id}-${todayUtc}`;
    const incId = `INC-GRAB-ETB-${user.id}-${todayUtc}`;
    const newWorkingBalance = user.etbBalance;
    const ratePct = (appliedRate * 100).toFixed(1);
    const sourceLabel = mode === 'auto' ? 'Auto-Compounded' : 'Daily Compound Profit';

    incomeRecords.unshift({
      id: incId,
      userId: user.id,
      ticketName: `ETB VIP ${etbTierNum} ${sourceLabel} (${ratePct}%)`,
      categoryType: 'vip_profit',
      previousBalance: prevBalance,
      incomeAmount: dailyProfit,
      currency: 'ETB',
      vipLevel: etbTierNum,
      dailyRate: appliedRate,
      newBalance: newWorkingBalance,
      timestamp: nowIso,
      status: 'credited',
      transactionId: txId,
      notes: `${mode === 'auto' ? 'Automatic' : 'Manual'} daily ETB VIP ${etbTierNum} (${ratePct}%) earned on ${eligibleBase.toLocaleString()} ETB eligible balance. Compounded to ${newWorkingBalance.toLocaleString()} ETB.`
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
      description: `+${dailyProfit.toLocaleString()} ETB earned (${ratePct}% on ${eligibleBase.toLocaleString()} ETB, ${mode === 'auto' ? 'auto-compounded' : 'claimed'}). Credited to ETB wallet.`,
      createdAt: nowIso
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

    if (persistImmediately) {
      persistDb(
        `Daily ETB VIP ${etbTierNum} Profit (${mode}): +${dailyProfit} ETB for ${user.username} (UTC ${todayUtc})`
      );
    }

    return {
      ok: true,
      user,
      dailyProfit,
      eligibleBase,
      appliedRate,
      vipLevel: etbTierNum,
      newBalance: newWorkingBalance,
      taskCommissionsDistributed: taskCommissionResult.distributedCount,
      transactionId: txId,
      incomeId: incId,
      mode
    };
  } finally {
    processingProfitUserIds.delete(userId);
  }
}

function runAutomaticDailyCompounding(reason: 'scheduled' | 'admin' = 'scheduled') {
  if (isAutoCompoundingRunning) {
    return {
      skipped: true,
      reason: 'already_running',
      utcDate: new Date().toISOString().slice(0, 10),
      creditedCount: 0,
      totalCreditedEtb: 0,
      alreadyClaimedCount: 0,
      ineligibleCount: 0
    };
  }

  isAutoCompoundingRunning = true;
  const todayUtc = new Date().toISOString().slice(0, 10);
  let creditedCount = 0;
  let totalCreditedEtb = 0;
  let alreadyClaimedCount = 0;
  let ineligibleCount = 0;

  try {
    const userIds = Object.keys(users);
    if (userIds.length === 0) {
      return {
        skipped: false,
        reason,
        utcDate: todayUtc,
        creditedCount: 0,
        totalCreditedEtb: 0,
        alreadyClaimedCount: 0,
        ineligibleCount: 0
      };
    }

    for (const uid of userIds) {
      const result = creditDailyCompoundProfitForUser(uid, todayUtc, 'auto', false);
      if (result.ok === true) {
        creditedCount += 1;
        totalCreditedEtb = Number((totalCreditedEtb + result.dailyProfit).toFixed(2));
      } else if (result.code === 'already_claimed') {
        alreadyClaimedCount += 1;
      } else {
        ineligibleCount += 1;
      }
    }

    lastAutoCompoundRunAt = new Date().toISOString();
    lastAutoCompoundUtcDate = todayUtc;
    lastAutoCompoundCreditedCount = creditedCount;

    if (creditedCount > 0) {
      persistDb(
        `Auto Daily Compound Profit (${reason}): credited ${creditedCount} member(s), total +${totalCreditedEtb.toLocaleString()} ETB (UTC ${todayUtc})`
      );
      broadcastAdminActivity({
        type: 'vip_auto_compound',
        title: 'Automatic Daily Compound Profit Completed',
        description: `UTC ${todayUtc}: Credited ${creditedCount} eligible member(s) with +${totalCreditedEtb.toLocaleString()} ETB total compound yield.`,
        performedBy: reason === 'admin' ? 'Admin Trigger' : 'Auto-Compound Scheduler',
        targetType: 'system',
        data: { utcDate: todayUtc, creditedCount, totalCreditedEtb, alreadyClaimedCount, ineligibleCount }
      });
    }

    return {
      skipped: false,
      reason,
      utcDate: todayUtc,
      creditedCount,
      totalCreditedEtb,
      alreadyClaimedCount,
      ineligibleCount
    };
  } finally {
    isAutoCompoundingRunning = false;
  }
}

const handleDailyProfitClaim = (req: express.Request, res: express.Response) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) {
    return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  }

  const requestedCurrency = String(req.body?.currency || req.query?.currency || 'ETB').toUpperCase();
  if (requestedCurrency !== 'ETB') {
    return res.status(400).json({ error: 'Only Ethiopian Birr (ETB) is supported on MNG MUSIC.' });
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  const result = creditDailyCompoundProfitForUser(targetId, todayUtc, 'manual', true);
  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error, code: result.code });
  }

  return res.json({
    success: true,
    message: `ETB Grab Completed! Earned +${result.dailyProfit.toLocaleString()} ETB daily ETB VIP ${result.vipLevel} (${(result.appliedRate * 100).toFixed(1)}%) compound profit on your ${result.eligibleBase.toLocaleString()} ETB balance.`,
    totalCredited: result.dailyProfit,
    totalProfit: result.dailyProfit,
    currency: 'ETB',
    baseBalance: result.eligibleBase,
    appliedRate: result.appliedRate,
    vipLevel: result.vipLevel,
    newBalance: result.newBalance,
    transactionId: result.transactionId,
    taskCommissionsDistributed: result.taskCommissionsDistributed,
    user: result.user
  });
};

app.post('/api/grab', handleDailyProfitClaim);
app.post('/api/grab/execute', handleDailyProfitClaim);
app.post('/api/tickets/claim-profit', handleDailyProfitClaim);
app.post('/api/income/claim-daily', handleDailyProfitClaim);
app.post('/api/income/claim-daily-vip', handleDailyProfitClaim);

// Admin: idempotently trigger or inspect automatic daily compounding cycle
app.post('/api/admin/vip/run-auto-compound', requireAdminAuth, (_req, res) => {
  const summary = runAutomaticDailyCompounding('admin');
  return res.json({
    success: true,
    ...summary,
    lastAutoCompoundRunAt,
    lastAutoCompoundUtcDate,
    lastAutoCompoundCreditedCount
  });
});

// GET Separate ETB Ledger Breakdown API
app.get('/api/ledger/breakdown', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const activeCurrency: CurrencyCode = 'ETB';
  const isEtb = true;

  const userRecords = incomeRecords.filter(r => r.userId === user.id && r.currency === 'ETB');
  const userTx = transactions.filter(t => t.userId === user.id && t.currency === 'ETB');

  const vipProfitIncome = userRecords.filter(r => r.categoryType === 'vip_profit' || r.categoryType === 'ticket');
  const vipProfitTransactions = userTx.filter(t => t.type === 'vip_profit' || t.category === 'vip_profit' || t.type === 'daily_income');

  const teamCommissionIncome = userRecords.filter(r => r.categoryType === 'team_commission');
  const teamCommissionTransactions = userTx.filter(t => t.type === 'team_commission' || t.category === 'team_commission' || t.type === 'referral_commission');

  const taskCommissionIncome = userRecords.filter(r => r.categoryType === 'task_commission');
  const taskCommissionTransactions = userTx.filter(t => t.type === 'task_commission' || t.category === 'task_commission');
  const userTaskCommissionRecords = taskCommissions.filter(tc => tc.uplineUserId === user.id && tc.currency === 'ETB');

  const depositTransactions = userTx.filter(t => t.type === 'deposit' || t.category === 'deposit');
  const withdrawalTransactions = userTx.filter(t => t.type === 'withdrawal' || t.category === 'withdrawal');
  const purchaseTransactions = userTx.filter(t => t.type === 'ticket_purchase' || t.category === 'ticket_purchase');
  const taskRewardTransactions = userTx.filter(t => t.type === 'task_reward' || t.category === 'task_reward');

  const vipLevel = user.etbVipLevel || 1;
  const vipTier = ETB_VIP_TIERS.find(t => t.level === vipLevel) || ETB_VIP_TIERS[0];

  const totalVipProfit = user.etbTotalVipProfit || 0;
  const todayVipProfit = user.todayEtbProfit || 0;
  const totalTeamCommission = user.etbTotalTeamCommission || 0;
  const todayTeamCommission = user.todayEtbTeamCommission || 0;
  const totalTaskCommission = user.etbTotalTaskCommission || 0;
  const todayTaskCommission = user.todayEtbTaskCommission || 0;
  const totalEarnedIncome = user.etbTotalEarnedIncome || 0;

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

// GET Dedicated ETB Team Task Commission Ledger & Breakdown (16% Level A / 8% Level B / 4% Level C)
app.get('/api/task-commissions', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const etbCommissions = taskCommissions.filter(tc => tc.uplineUserId === user.id && tc.currency === 'ETB');
  const levelA = etbCommissions.filter(tc => tc.level === 'A');
  const levelB = etbCommissions.filter(tc => tc.level === 'B');
  const levelC = etbCommissions.filter(tc => tc.level === 'C');
  const todayUtc = new Date().toISOString().slice(0, 10);

  res.json({
    success: true,
    currency: 'ETB',
    rates: { A: 0.16, B: 0.08, C: 0.04 },
    summary: {
      ETB: {
        currency: 'ETB',
        totalEarned: Number(etbCommissions.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)),
        todayEarned: Number(etbCommissions.filter(r => r.utcDate === todayUtc).reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)),
        totalCount: etbCommissions.length,
        levels: {
          A: { rate: 0.16, count: levelA.length, total: Number(levelA.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) },
          B: { rate: 0.08, count: levelB.length, total: Number(levelB.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) },
          C: { rate: 0.04, count: levelC.length, total: Number(levelC.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2)) }
        }
      }
    },
    records: etbCommissions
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

// GET Income Summary & Records (ETB-Only)
app.get('/api/income', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const activeCurrency: CurrencyCode = 'ETB';
  const records = incomeRecords.filter(r => r.userId === targetId && r.currency === 'ETB');
  const userPurchases = purchases.filter(p => p.userId === targetId);
  const activePurchases = userPurchases.filter(p => p.status === 'active' || p.status === 'frozen');

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isClaimedToday = user.lastProfitClaimDate_ETB === todayUtc;
  const availableBal = user.etbBalance || 0;
  const frozenBal = user.etbFrozenBalance || 0;
  const totalAst = user.etbTotalAssets || 0;

  res.json({
    user,
    currency: activeCurrency,
    records,
    activePurchases,
    todayPurchasedTotal: 0,
    todayPendingProfit: 0,
    isClaimedToday,
    isClaimedTodayETB: isClaimedToday,
    currentUtcDate: todayUtc,
    dailyTicketStartingBalance: availableBal,
    dailyTicketSpent: 0,
    remainingDailyTicketBalance: availableBal,
    summary: {
      currency: activeCurrency,
      totalAssets: totalAst,
      availableBalance: availableBal,
      frozenAssets: frozenBal,
      todayTicketIncome: user.todayEtbProfit || 0,
      todayConcertIncome: 0,
      todayFinancialIncome: 0,
      totalIncome: user.etbTotalEarnedIncome || 0,
      totalVipProfit: user.etbTotalVipProfit || 0,
      totalTeamCommission: user.etbTotalTeamCommission || 0,
      vipLevel: user.etbVipLevel || 1,
      recordExpenditure: user.recordExpenditure || 0,
      concertExpenditure: user.concertExpenditure || 0,
      financialExpenditure: user.financialExpenditure || 0,
      isIncomePaused: Boolean(user.isEtbIncomePaused),
      incomePauseReason: user.etbIncomePauseReason
    },
    wallets: {
      ETB: {
        balance: user.etbBalance || 0,
        frozenBalance: user.etbFrozenBalance || 0,
        totalAssets: user.etbTotalAssets || 0,
        vipLevel: user.etbVipLevel || 1,
        todayProfit: user.todayEtbProfit || 0,
        totalVipProfit: user.etbTotalVipProfit || 0,
        totalEarnedIncome: user.etbTotalEarnedIncome || 0,
        isClaimedToday,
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

// GET Finance Dashboard (ETB-Only Balances, History, Withdrawals, Deposits)
app.get('/api/finance', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);

  const userTx = transactions.filter(t => t.userId === targetId && t.currency === 'ETB');
  const userWd = withdrawals.filter(w => w.userId === targetId && w.currency === 'ETB' && w.payoutMethod !== 'CRYPTO');
  const userDep = deposits
    .filter(d => d.userId === targetId && d.currency === 'ETB')
    .map(d => stripLargeSlipData(d));

  res.json({
    user: sanitizeUserForClient(user),
    currencyConfig: { ...currencyConfig, etbCryptoWithdrawEnabled: false },
    cbeBankInfo: getPublicBankConfig(currencyConfig.etbMinDeposit || 2000),
    telebirrInfo: getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000),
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

// Synchronous in-flight locks to strictly prevent duplicate concurrent submissions
const submittingDepositUsers = new Set<string>();
const submittingDepositRefs = new Set<string>();
const submittingWithdrawUsers = new Set<string>();

// POST Create ETB Deposit Request (Strictly Pending until Admin Manual Approval)
// Commercial Bank of Ethiopia (CBE) & Telebirr — USDT/TRC20/BEP20 removed
app.post('/api/finance/deposit', (req, res) => {
  const {
    amount,
    currency = 'ETB',
    network,
    referenceNumber,
    txHash,
    paymentSlipUrl,
    depositDate
  } = req.body || {};

  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (submittingDepositUsers.has(targetId)) {
    return res.status(409).json({ error: 'Your deposit request is already being processed. Please wait a moment.' });
  }

  const requestedCurrency = String(currency || 'ETB').toUpperCase();
  const requestedNetwork = String(network || '').toUpperCase();
  if (
    requestedCurrency !== 'ETB' ||
    requestedNetwork === 'TRC20' ||
    requestedNetwork === 'BEP20' ||
    requestedNetwork === 'USDT'
  ) {
    return res.status(400).json({
      error: 'USDT, TRC20, and BEP20 deposits are permanently removed. Please deposit in Ethiopian Birr (ETB) via Commercial Bank of Ethiopia (CBE).'
    });
  }

  const requestedBankName = String(req.body?.bankName || '').toUpperCase();
  const isTelebirrDeposit = requestedNetwork.includes('TELEBIRR') || requestedBankName.includes('TELEBIRR');
  const depAmount = parseFloat(amount);
  const cleanSlip = typeof paymentSlipUrl === 'string' ? paymentSlipUrl.trim() : '';
  const activeBankInfo = isTelebirrDeposit
    ? getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000)
    : getPublicBankConfig(currencyConfig.etbMinDeposit || 2000);
  const activeNetworkLabel = isTelebirrDeposit ? 'Telebirr' : 'CBE Bank Transfer';
  const minEtbDep = currencyConfig.etbMinDeposit || activeBankInfo.minDeposit || 2000;
  if (!Number.isFinite(depAmount) || depAmount < minEtbDep) {
    return res.status(400).json({
      error: `Minimum ETB deposit amount is ${minEtbDep.toLocaleString()} ETB (ETB VIP 1 minimum).`
    });
  }

  const cleanRef = String(referenceNumber || txHash || '').trim();
  if (!cleanRef) {
    return res.status(400).json({ error: `${activeBankInfo.bankName} Transaction / Reference ID is required.` });
  }
  const refKey = cleanRef.toLowerCase();

  if (submittingDepositRefs.has(refKey)) {
    return res.status(409).json({
      error: `Bank Reference ID "${cleanRef}" is already being submitted. Duplicate submissions are not permitted.`
    });
  }

  const duplicateTx = deposits.find(d =>
    (d.referenceNumber && d.referenceNumber.toLowerCase() === refKey) ||
    (d.txHash && d.txHash.toLowerCase() === refKey)
  );
  if (duplicateTx) {
    return res.status(400).json({
      error: `Bank Reference ID "${cleanRef}" has already been submitted (Status: ${duplicateTx.status}). Duplicate submissions are not permitted.`
    });
  }

  if (!cleanSlip) {
    return res.status(400).json({ error: 'Payment screenshot / receipt slip is required.' });
  }

  submittingDepositUsers.add(targetId);
  submittingDepositRefs.add(refKey);

  try {
    const cleanDate = String(depositDate || '').trim() || new Date().toISOString().slice(0, 10);
    const depositId = generateUniqueId('DEP-ETB');
    const prevEtbBal = user.etbBalance || 0;
    const nowIso = new Date().toISOString();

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
      network: activeNetworkLabel,
      bankName: activeBankInfo.bankName,
      accountHolder: activeBankInfo.accountHolder,
      accountNumber: activeBankInfo.accountNumber,
      referenceNumber: cleanRef,
      depositDate: cleanDate,
      paymentSlipUrl: cleanSlip,
      txHash: cleanRef,
      txUid: cleanRef,
      status: 'Pending',
      createdAt: nowIso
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
      network: activeNetworkLabel,
      previousBalance: prevEtbBal,
      newBalance: prevEtbBal,
      status: 'pending',
      title: `${activeBankInfo.bankName} ETB Deposit Request`,
      description: `Deposit request of ${depAmount.toLocaleString()} ETB via ${activeBankInfo.bankName} (Ref: ${cleanRef}, Date: ${cleanDate} UTC). Pending manual Admin verification.`,
      txHash: cleanRef,
      createdAt: nowIso
    });

    recalculateUserState(user.id);
    persistDb(`ETB Deposit Request Submitted (Pending Admin Approval): ${depAmount.toLocaleString()} ETB via ${activeBankInfo.bankName} by ${user.username}`);

    const lightweightDeposit = stripLargeSlipData(newDeposit);

    broadcastAdminActivity({
      type: 'RECHARGE_SUBMITTED',
      title: `New ETB ${isTelebirrDeposit ? 'Telebirr' : 'CBE'} Deposit Request`,
      description: `Member ${user.username} submitted ETB deposit #${depositId} for ${depAmount.toLocaleString()} ETB (${activeBankInfo.bankName} Ref: ${cleanRef})`,
      performedBy: `member:${user.username}`,
      targetType: 'deposit',
      targetId: depositId,
      data: lightweightDeposit
    });

    return res.json({
      success: true,
      message: `ETB deposit request of ${depAmount.toLocaleString()} ETB submitted successfully! Status is Pending manual Admin verification.`,
      deposit: lightweightDeposit,
      user: sanitizeUserForClient(user)
    });
  } catch (err: any) {
    console.error('[Deposit] Error saving deposit request:', err);
    return res.status(500).json({ error: err?.message || 'Failed to save deposit request. Please try again.' });
  } finally {
    submittingDepositUsers.delete(targetId);
    submittingDepositRefs.delete(refKey);
  }
});

// POST Create ETB Withdrawal Request (Ethiopian Local Bank only — USDT/TRC20/BEP20/CRYPTO removed)
app.post('/api/finance/withdraw', (req, res) => {
  const {
    amount,
    currency = 'ETB',
    network,
    payoutMethod = 'BANK',
    bankName,
    accountHolder,
    accountNumber
  } = req.body || {};

  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  if (submittingWithdrawUsers.has(targetId)) {
    return res.status(409).json({ error: 'Your withdrawal request is already being processed. Please wait a moment.' });
  }

  const requestedCurrency = String(currency || 'ETB').toUpperCase();
  const requestedMethod = String(payoutMethod || 'BANK').toUpperCase();
  const requestedNetwork = String(network || '').toUpperCase();
  if (
    requestedCurrency !== 'ETB' ||
    requestedMethod === 'CRYPTO' ||
    requestedNetwork === 'TRC20' ||
    requestedNetwork === 'BEP20' ||
    requestedNetwork === 'USDT'
  ) {
    return res.status(400).json({
      error: 'USDT, TRC20, BEP20, and Crypto withdrawals are permanently removed. Please withdraw in Ethiopian Birr (ETB) to a local Ethiopian bank account.'
    });
  }

  const wdAmount = parseFloat(amount);
  const minEtbWd = currencyConfig.etbMinWithdrawal || 500;
  if (!Number.isFinite(wdAmount) || wdAmount < minEtbWd) {
    return res.status(400).json({ error: `Minimum ETB withdrawal amount is ${minEtbWd.toLocaleString()} ETB` });
  }

  const wdBankName = String(bankName || '').trim();
  const wdAccountHolder = String(accountHolder || '').trim();
  const wdAccountNumber = String(accountNumber || '').trim();
  if (!wdBankName || !wdAccountHolder || !wdAccountNumber) {
    return res.status(400).json({ error: 'Ethiopian Bank name, account holder name, and bank account number are required.' });
  }

  submittingWithdrawUsers.add(targetId);

  try {
    const availableEtb = typeof user.etbBalance === 'number' ? user.etbBalance : 0;
    if (availableEtb < wdAmount) {
      return res.status(400).json({
        error: `Insufficient ETB available balance (${availableEtb.toLocaleString()} ETB). Cannot withdraw ${wdAmount.toLocaleString()} ETB.`
      });
    }

    const pendingEtbWd = withdrawals.find(w => w.userId === user.id && w.currency === 'ETB' && w.status === 'Pending');
    if (pendingEtbWd) {
      return res.status(400).json({
        error: `You already have a pending ETB withdrawal request (#${pendingEtbWd.id} for ${pendingEtbWd.amount.toLocaleString()} ETB). Please await Admin review before submitting another ETB request.`
      });
    }

    const feeRate = currencyConfig.etbWithdrawalFeeRate ?? 0.05;
    const fee = Number((wdAmount * feeRate).toFixed(2));
    const netAmount = Number((wdAmount - fee).toFixed(2));

    const previousEtb = availableEtb;
    const nowIso = new Date().toISOString();
    user.etbBalance = Number((availableEtb - wdAmount).toFixed(2));
    user.etbFrozenBalance = Number(((user.etbFrozenBalance || 0) + wdAmount).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + user.etbFrozenBalance).toFixed(2));

    const txId = generateUniqueId('WD-ETB');
    const newWd: WithdrawalRequest = {
      id: txId,
      userId: user.id,
      username: user.username,
      userEmail: user.email || `${user.username.toLowerCase()}@member.mngmusic.vip`,
      userPhone: user.phone || '',
      userBalanceAtRequest: previousEtb,
      currentUserBalance: user.etbBalance,
      amount: wdAmount,
      currency: 'ETB',
      fee,
      netAmount,
      payoutMethod: 'BANK',
      bankName: wdBankName,
      accountHolder: wdAccountHolder,
      accountNumber: wdAccountNumber,
      network: 'ETB Bank',
      status: 'Pending',
      createdAt: nowIso,
      txId: `${txId}-ETB`
    };

    withdrawals.unshift(newWd);

    const txnId = generateUniqueId('TXN-WD-ETB');
    const feePct = (feeRate * 100).toFixed(1).replace(/\.0$/, '');
    const payoutSummary = `Net: ${netAmount.toLocaleString()} ETB (${feePct}% Fee: ${fee.toLocaleString()} ETB) to ${wdBankName} (${wdAccountNumber} - ${wdAccountHolder})`;

    transactions.unshift({
      id: txnId,
      userId: user.id,
      type: 'withdrawal',
      category: 'withdrawal',
      amount: wdAmount,
      currency: 'ETB',
      fee,
      network: 'ETB Bank',
      previousBalance: previousEtb,
      newBalance: user.etbBalance,
      status: 'pending',
      title: `Ethiopian Bank Withdrawal (${wdBankName})`,
      description: `${payoutSummary}. Reserved in ETB frozen balance pending Admin review.`,
      createdAt: nowIso
    });

    recalculateUserState(user.id);
    persistDb(`ETB Withdrawal Requested (Pending Admin Approval): ${wdAmount.toLocaleString()} ETB by ${user.username}`);

    broadcastAdminActivity({
      type: 'WITHDRAWAL_REQUESTED',
      title: 'New ETB Withdrawal Request',
      description: `Member ${user.username} requested ETB withdrawal #${txId} for ${wdAmount.toLocaleString()} ETB (${wdBankName})`,
      performedBy: `member:${user.username}`,
      targetType: 'withdrawal',
      targetId: txId,
      data: newWd
    });

    return res.json({
      success: true,
      message: `ETB withdrawal request for ${wdAmount.toLocaleString()} ETB submitted successfully. Reserved in ETB frozen balance pending Admin review.`,
      withdrawal: newWd,
      user: sanitizeUserForClient(user)
    });
  } catch (err: any) {
    console.error('[Withdrawal] Error saving withdrawal request:', err);
    return res.status(500).json({ error: err?.message || 'Failed to save withdrawal request. Please try again.' });
  } finally {
    submittingWithdrawUsers.delete(targetId);
  }
});

// GET Team & Referrals (ETB Task Commission tiers: Level A 16% / Level B 8% / Level C 4%)
app.get('/api/team', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const userReferrals = getReferralsForUser(user);
  const etbTaskCommissions = taskCommissions.filter(tc => tc.uplineUserId === user.id && tc.currency === 'ETB');
  const sumLevel = (lvl: 'A' | 'B' | 'C') =>
    Number(etbTaskCommissions.filter(tc => tc.level === lvl).reduce((s, r) => s + r.commissionAmount, 0).toFixed(2));

  res.json({
    user,
    referrals: userReferrals,
    commissionRates: {
      tier1: 0.16, // 16% Level A direct
      tier2: 0.08, // 8% Level B
      tier3: 0.04  // 4% Level C
    },
    taskCommissionSummary: {
      ETB: {
        total: user.etbTotalTaskCommission || 0,
        today: user.todayEtbTaskCommission || 0,
        levelA: sumLevel('A'),
        levelB: sumLevel('B'),
        levelC: sumLevel('C')
      },
      recentRecords: etbTaskCommissions.slice(0, 30)
    },
    summary: {
      directValidCount: userReferrals.filter(r => r.level === 1 && r.isValid).length,
      directTotalCount: userReferrals.filter(r => r.level === 1).length,
      level2Count: userReferrals.filter(r => r.level === 2).length,
      level3Count: userReferrals.filter(r => r.level === 3).length,
      totalTeamDeposit: userReferrals.reduce((sum, r) => sum + (r.totalDeposit || 0), 0)
    }
  });
});

// Exact ETB Direct Referral Milestone Definitions (Server-Side Authoritative Allowlist)
const ETB_REFERRAL_MILESTONES: Array<{ id: string; requiredMembers: number; rewardAmount: number; title: string; description: string }> = [
  {
    id: 'task-invite-5',
    requiredMembers: 5,
    rewardAmount: 2000,
    title: 'Invite 5 Verified Direct Members',
    description: 'Invite 5 unique verified direct members to unlock a one-time 2,000 ETB reward.'
  },
  {
    id: 'task-invite-10',
    requiredMembers: 10,
    rewardAmount: 5000,
    title: 'Invite 10 Verified Direct Members',
    description: 'Invite 10 unique verified direct members to unlock a one-time 5,000 ETB reward.'
  },
  {
    id: 'task-invite-20',
    requiredMembers: 20,
    rewardAmount: 20000,
    title: 'Invite 20 Verified Direct Members',
    description: 'Invite 20 unique verified direct members to unlock a one-time 20,000 ETB reward.'
  },
  {
    id: 'task-invite-50',
    requiredMembers: 50,
    rewardAmount: 50000,
    title: 'Invite 50 Verified Direct Members',
    description: 'Invite 50 unique verified direct members to unlock a one-time 50,000 ETB reward.'
  }
];

function buildTasksDashboard(user: User) {
  const userReferrals = getReferralsForUser(user);
  const directRefs = userReferrals.filter(r => r.level === 1);
  const verifiedDirectRefs = directRefs.filter(r => r.isValid);

  const totalDirectReferrals = directRefs.length;
  const verifiedDirectReferrals = verifiedDirectRefs.length;
  const pendingDirectReferrals = Math.max(0, totalDirectReferrals - verifiedDirectReferrals);
  const claimedIds = Array.isArray(user.claimedTaskIds) ? user.claimedTaskIds : [];

  const tasks: TaskItem[] = ETB_REFERRAL_MILESTONES.map(m => {
    const isClaimed = claimedIds.includes(m.id);
    const isCompleted = verifiedDirectReferrals >= m.requiredMembers;
    const status: 'pending' | 'completed' | 'claimed' = isClaimed ? 'claimed' : (isCompleted ? 'completed' : 'pending');
    return {
      id: m.id,
      title: m.title,
      description: m.description,
      rewardAmount: m.rewardAmount,
      rewardType: 'balance',
      progress: Math.min(m.requiredMembers, verifiedDirectReferrals),
      maxProgress: m.requiredMembers,
      isCompleted,
      isClaimed,
      icon: 'Users',
      category: 'growth',
      currency: 'ETB',
      status,
      remainingMembers: Math.max(0, m.requiredMembers - verifiedDirectReferrals)
    };
  });

  const availableRewardsEtb = tasks
    .filter(t => t.isCompleted && !t.isClaimed)
    .reduce((sum, t) => sum + t.rewardAmount, 0);
  const claimedRewardsEtb = tasks
    .filter(t => t.isClaimed)
    .reduce((sum, t) => sum + t.rewardAmount, 0);
  const totalPossibleRewardsEtb = ETB_REFERRAL_MILESTONES.reduce((sum, m) => sum + m.rewardAmount, 0);

  const nextMilestone = ETB_REFERRAL_MILESTONES.find(m => verifiedDirectReferrals < m.requiredMembers) || null;
  const currentTarget = nextMilestone ? nextMilestone.requiredMembers : 50;
  const currentReward = nextMilestone ? nextMilestone.rewardAmount : 50000;
  const remainingMembersForNextReward = nextMilestone ? Math.max(0, nextMilestone.requiredMembers - verifiedDirectReferrals) : 0;
  const currentProgressPercent = Math.min(100, Math.round((verifiedDirectReferrals / currentTarget) * 100));

  return {
    tasks,
    summary: {
      totalDirectReferrals,
      verifiedDirectReferrals,
      pendingDirectReferrals,
      currentMilestoneTarget: currentTarget,
      currentMilestoneReward: currentReward,
      currentProgressPercent,
      nextMilestoneTarget: nextMilestone ? nextMilestone.requiredMembers : null,
      nextMilestoneReward: nextMilestone ? nextMilestone.rewardAmount : null,
      remainingMembersForNextReward,
      availableRewardsEtb,
      claimedRewardsEtb,
      totalPossibleRewardsEtb,
      completedMilestonesCount: tasks.filter(t => t.isCompleted).length,
      claimedMilestonesCount: tasks.filter(t => t.isClaimed).length,
      totalMilestonesCount: tasks.length,
      currency: 'ETB' as const
    }
  };
}

// GET Tasks (Returns ETB Milestone TaskItem[] for backward compatibility)
app.get('/api/tasks', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { tasks } = buildTasksDashboard(user);
  res.json(tasks);
});

// GET Tasks Dashboard (ETB Referral Milestones + Full Referral Summary)
app.get('/api/tasks/dashboard', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { tasks, summary } = buildTasksDashboard(user);
  res.json({
    success: true,
    currency: 'ETB',
    tasks,
    summary,
    user
  });
});

// POST Task Claim - Claim one-time ETB direct referral milestone reward (server-verified, idempotent)
app.post('/api/tasks/claim', (req, res) => {
  const taskId = String(req.body?.taskId || '').trim();
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  const milestone = ETB_REFERRAL_MILESTONES.find(m => m.id === taskId);
  if (!milestone) {
    return res.status(400).json({ error: 'Invalid ETB referral milestone task ID.' });
  }

  if (!Array.isArray(user.claimedTaskIds)) {
    user.claimedTaskIds = [];
  }

  // Strict idempotency check (both claimedTaskIds and existing transaction ledger)
  const existingTaskTx = transactions.find(
    t => t.userId === user.id && t.type === 'task_reward' && t.currency === 'ETB' && t.sourceTaskKey === `MILESTONE:ETB:${user.id}:${taskId}`
  );
  if (user.claimedTaskIds.includes(taskId) || existingTaskTx) {
    if (!user.claimedTaskIds.includes(taskId)) {
      user.claimedTaskIds.push(taskId);
    }
    return res.status(400).json({ error: 'This ETB milestone reward has already been claimed.' });
  }

  // Server-side unique verified direct referrals count
  const userReferrals = getReferralsForUser(user);
  const uniqueVerifiedDirectIds = new Set<string>();
  for (const r of userReferrals) {
    if (r.level === 1 && r.isValid) {
      uniqueVerifiedDirectIds.add(r.username.trim().toLowerCase());
    }
  }
  const verifiedDirectCount = uniqueVerifiedDirectIds.size;

  if (verifiedDirectCount < milestone.requiredMembers) {
    const remaining = milestone.requiredMembers - verifiedDirectCount;
    return res.status(400).json({
      error: `Milestone requirement not met yet. You have ${verifiedDirectCount} / ${milestone.requiredMembers} verified direct members (${remaining} more needed).`
    });
  }

  // Credit directly to ETB wallet (NEVER triggers Task Commissions)
  const prevEtb = typeof user.etbBalance === 'number' ? user.etbBalance : 0;
  const rewardAmount = milestone.rewardAmount;
  user.claimedTaskIds.push(taskId);
  user.etbBalance = Number((prevEtb + rewardAmount).toFixed(2));
  user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
  user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + rewardAmount).toFixed(2));

  const taskTxId = generateUniqueId('TXN-TASK-ETB');
  const taskIncId = generateUniqueId('INC-TASK-ETB');
  const sourceTaskKey = `MILESTONE:ETB:${user.id}:${taskId}`;

  transactions.unshift({
    id: taskTxId,
    userId: user.id,
    type: 'task_reward',
    category: 'task_reward',
    amount: rewardAmount,
    currency: 'ETB',
    sourceTaskKey,
    previousBalance: prevEtb,
    newBalance: user.etbBalance,
    status: 'completed',
    title: `Referral Reward: ${milestone.title}`,
    description: `Claimed +${rewardAmount.toLocaleString()} ETB directly to your ETB wallet (${milestone.requiredMembers} verified direct members).`,
    createdAt: new Date().toISOString()
  });

  incomeRecords.unshift({
    id: taskIncId,
    userId: user.id,
    ticketName: `${milestone.title} (+${rewardAmount.toLocaleString()} ETB)`,
    categoryType: 'task_reward',
    previousBalance: prevEtb,
    incomeAmount: rewardAmount,
    currency: 'ETB',
    vipLevel: user.etbVipLevel || 1,
    dailyRate: 0,
    newBalance: user.etbBalance,
    timestamp: new Date().toISOString(),
    status: 'credited',
    transactionId: taskTxId,
    sourceTaskKey,
    notes: `One-time ETB direct referral milestone reward: ${milestone.requiredMembers} verified direct members (+${rewardAmount.toLocaleString()} ETB)`
  });

  recalculateUserState(user.id);
  persistDb(`ETB Referral Reward Claimed: ${milestone.title} (+${rewardAmount.toLocaleString()} ETB) by ${user.username}`);

  const { tasks, summary } = buildTasksDashboard(user);
  const claimedTask = tasks.find(t => t.id === taskId);

  broadcastAdminActivity({
    type: 'BALANCE_ADJUSTED',
    title: 'ETB Referral Reward Claimed',
    description: `Member ${user.username} claimed ${rewardAmount.toLocaleString()} ETB for ${milestone.title}.`,
    performedBy: `member:${user.username}`,
    targetType: 'user',
    targetId: user.id,
    data: { taskId, rewardAmount, currency: 'ETB', verifiedDirectCount }
  });

  res.json({
    success: true,
    message: `Congratulations! +${rewardAmount.toLocaleString()} ETB has been credited to your ETB wallet for ${milestone.title}!`,
    rewardAmount,
    currency: 'ETB',
    task: claimedTask,
    tasks,
    summary,
    user
  });
});

// =============================================================================
// ABC TEAM ACHIEVEMENT & REWARDS ENGINE (A + B + C VERIFIED ACTIVE MEMBERS)
// =============================================================================
const claimingTeamRewardLocks = new Set<string>();

function getSortedTeamRewardMilestones(includeDisabled = false): TeamRewardMilestone[] {
  const list = Array.isArray(teamRewardMilestones) && teamRewardMilestones.length > 0
    ? teamRewardMilestones
    : DEFAULT_TEAM_REWARD_MILESTONES.map(m => ({ ...m }));
  return [...list]
    .filter(m => includeDisabled || m.enabled !== false)
    .sort((a, b) => a.requiredMembers - b.requiredMembers);
}

function getAbcTeamBreakdown(user: User) {
  const allRefs = getReferralsForUser(user);
  const suspendedUsernames = new Set(
    Object.values(users)
      .filter(u => u.status === 'suspended')
      .map(u => (u.username || '').trim().toLowerCase())
  );

  let levelAActive = 0;
  let levelBActive = 0;
  let levelCActive = 0;
  let levelAAll = 0;
  let levelBAll = 0;
  let levelCAll = 0;

  for (const r of allRefs) {
    const unameLower = (r.username || '').trim().toLowerCase();
    const isActiveValid = Boolean(r.isValid) && !suspendedUsernames.has(unameLower);
    if (r.level === 1) {
      levelAAll += 1;
      if (isActiveValid) levelAActive += 1;
    } else if (r.level === 2) {
      levelBAll += 1;
      if (isActiveValid) levelBActive += 1;
    } else if (r.level === 3) {
      levelCAll += 1;
      if (isActiveValid) levelCActive += 1;
    }
  }

  return {
    levelAActive,
    levelBActive,
    levelCActive,
    totalAbcActive: levelAActive + levelBActive + levelCActive,
    levelAAll,
    levelBAll,
    levelCAll,
    totalAbcAll: levelAAll + levelBAll + levelCAll
  };
}

function checkMemberTeamRewardEligibility(user: User): { eligible: boolean; reason?: string } {
  if (user.status === 'suspended') {
    return { eligible: false, reason: 'Account is suspended and ineligible for team achievement rewards.' };
  }
  const override = teamRewardEligibilityOverrides[user.id];
  if (override && override.eligible === false) {
    return { eligible: false, reason: override.reason || 'Team reward claims are temporarily paused by Admin review.' };
  }
  return { eligible: true };
}

function buildTeamRewardsDashboard(user: User) {
  const counts = getAbcTeamBreakdown(user);
  const eligibility = checkMemberTeamRewardEligibility(user);
  const activeMilestones = getSortedTeamRewardMilestones(false);
  const userClaims = teamRewardClaims
    .filter(c => c.userId === user.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const milestoneViews: TeamRewardMilestoneView[] = activeMilestones.map(m => {
    const idempotencyKey = `TEAM_ABC:ETB:${user.id}:${m.id}`;
    const claimedRecord = userClaims.find(c => c.milestoneId === m.id && c.status === 'claimed');
    const pendingRecord = userClaims.find(c => c.milestoneId === m.id && c.status === 'pending');
    const latestRejected = !claimedRecord && !pendingRecord
      ? userClaims.find(c => c.milestoneId === m.id && c.status === 'rejected')
      : undefined;
    const ledgerClaimed = transactions.some(
      t => t.userId === user.id && t.type === 'task_reward' && t.currency === 'ETB' && t.sourceTaskKey === idempotencyKey
    );

    let status: TeamRewardStatus = 'LOCKED';
    if (claimedRecord || ledgerClaimed) {
      status = 'CLAIMED';
    } else if (pendingRecord) {
      status = 'PENDING';
    } else if (counts.totalAbcActive >= m.requiredMembers && eligibility.eligible) {
      status = 'AVAILABLE';
    }

    const progressMembers = Math.min(m.requiredMembers, counts.totalAbcActive);
    const remainingMembers = Math.max(0, m.requiredMembers - counts.totalAbcActive);
    const progressPercent = m.requiredMembers > 0
      ? Math.min(100, Math.round((counts.totalAbcActive / m.requiredMembers) * 100))
      : 0;

    return {
      ...m,
      status,
      progressMembers,
      remainingMembers,
      progressPercent,
      claimId: claimedRecord?.id || pendingRecord?.id || latestRejected?.id,
      claimedAt: claimedRecord?.processedAt || claimedRecord?.createdAt,
      transactionId: claimedRecord?.transactionId,
      rejectReason: latestRejected?.rejectReason
    };
  });

  const achievedMilestones = milestoneViews.filter(m => counts.totalAbcActive >= m.requiredMembers);
  const currentAchievement = achievedMilestones.length > 0 ? achievedMilestones[achievedMilestones.length - 1] : null;
  const nextMilestone = milestoneViews.find(m => counts.totalAbcActive < m.requiredMembers) || null;

  const totalRewardsClaimedEtb = Number(
    userClaims
      .filter(c => c.status === 'claimed')
      .reduce((sum, c) => sum + (c.rewardAmount || 0), 0)
      .toFixed(2)
  );
  const availableRewardsEtb = Number(
    milestoneViews
      .filter(m => m.status === 'AVAILABLE')
      .reduce((sum, m) => sum + (m.rewardAmount || 0), 0)
      .toFixed(2)
  );
  const pendingRewardsEtb = Number(
    milestoneViews
      .filter(m => m.status === 'PENDING')
      .reduce((sum, m) => sum + (m.rewardAmount || 0), 0)
      .toFixed(2)
  );
  const totalRewardsEarnedEtb = Number((totalRewardsClaimedEtb + availableRewardsEtb + pendingRewardsEtb).toFixed(2));
  const totalPossibleRewardsEtb = Number(
    activeMilestones.reduce((sum, m) => sum + (m.rewardAmount || 0), 0).toFixed(2)
  );

  const nextTarget = nextMilestone?.requiredMembers ?? null;
  const progressPercent = nextTarget
    ? Math.min(100, Math.round((counts.totalAbcActive / nextTarget) * 100))
    : 100;

  return {
    milestones: milestoneViews,
    claims: userClaims,
    summary: {
      totalAbcActiveMembers: counts.totalAbcActive,
      totalAbcAllMembers: counts.totalAbcAll,
      levelAActiveMembers: counts.levelAActive,
      levelBActiveMembers: counts.levelBActive,
      levelCActiveMembers: counts.levelCActive,
      levelAAllMembers: counts.levelAAll,
      levelBAllMembers: counts.levelBAll,
      levelCAllMembers: counts.levelCAll,
      currentAchievementTitle: currentAchievement
        ? `${currentAchievement.title} (${currentAchievement.requiredMembers.toLocaleString()} Active)`
        : 'Starter Leader',
      currentAchievementTarget: currentAchievement?.requiredMembers ?? null,
      nextMilestoneTitle: nextMilestone?.title ?? null,
      nextMilestoneTarget: nextMilestone?.requiredMembers ?? null,
      nextMilestoneReward: nextMilestone?.rewardAmount ?? null,
      remainingMembersForNext: nextTarget ? Math.max(0, nextTarget - counts.totalAbcActive) : 0,
      progressPercent,
      totalRewardsEarnedEtb,
      totalRewardsClaimedEtb,
      availableRewardsEtb,
      pendingRewardsEtb,
      totalPossibleRewardsEtb,
      claimedCount: milestoneViews.filter(m => m.status === 'CLAIMED').length,
      availableCount: milestoneViews.filter(m => m.status === 'AVAILABLE').length,
      pendingCount: milestoneViews.filter(m => m.status === 'PENDING').length,
      totalMilestonesCount: milestoneViews.length,
      isEligible: eligibility.eligible,
      ineligibilityReason: eligibility.reason,
      currency: 'ETB' as const
    }
  };
}

function creditTeamRewardToWallet(user: User, claim: TeamRewardClaim, processedBy: string) {
  const prevEtb = typeof user.etbBalance === 'number' ? user.etbBalance : 0;
  const rewardAmount = Number(claim.rewardAmount);
  const nowIso = new Date().toISOString();
  const txId = generateUniqueId('TXN-TEAM-ETB');
  const incId = generateUniqueId('INC-TEAM-ETB');

  user.etbBalance = Number((prevEtb + rewardAmount).toFixed(2));
  user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
  user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + rewardAmount).toFixed(2));

  claim.status = 'claimed';
  claim.transactionId = txId;
  claim.incomeRecordId = incId;
  claim.processedAt = nowIso;
  claim.processedBy = processedBy;

  transactions.unshift({
    id: txId,
    userId: user.id,
    type: 'task_reward',
    category: 'task_reward',
    amount: rewardAmount,
    currency: 'ETB',
    sourceTaskKey: claim.idempotencyKey,
    previousBalance: prevEtb,
    newBalance: user.etbBalance,
    status: 'completed',
    title: `Team Achievement Reward: ${claim.requiredMembers.toLocaleString()} ABC Members`,
    description: `Credited +${rewardAmount.toLocaleString()} ETB for reaching ${claim.requiredMembers.toLocaleString()} verified active ABC team members (${claim.milestoneTitle}).`,
    createdAt: nowIso
  });

  incomeRecords.unshift({
    id: incId,
    userId: user.id,
    ticketName: `ABC Team Reward: ${claim.requiredMembers.toLocaleString()} Members (+${rewardAmount.toLocaleString()} ETB)`,
    categoryType: 'task_reward',
    previousBalance: prevEtb,
    incomeAmount: rewardAmount,
    currency: 'ETB',
    vipLevel: user.etbVipLevel || 1,
    dailyRate: 0,
    newBalance: user.etbBalance,
    timestamp: nowIso,
    status: 'credited',
    transactionId: txId,
    sourceTaskKey: claim.idempotencyKey,
    notes: `One-time ABC Team Achievement reward (${claim.levelACountAtClaim} A + ${claim.levelBCountAtClaim} B + ${claim.levelCCountAtClaim} C = ${claim.verifiedAbcCountAtClaim} verified active).`
  });

  recalculateUserState(user.id);
}

// GET ABC Team Achievement & Rewards Dashboard (authenticated member)
app.get('/api/team-rewards/dashboard', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) {
    return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  }
  const user = recalculateUserState(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { milestones, claims, summary } = buildTeamRewardsDashboard(user);
  const nowMs = Date.now();
  return res.json({
    success: true,
    currency: 'ETB',
    milestones,
    claims,
    summary,
    user: sanitizeUserForClient(user),
    serverUtc: new Date(nowMs).toISOString(),
    serverUtcMs: nowMs
  });
});

// POST Claim ABC Team Achievement Reward (server-verified, idempotent, direct ETB credit or approval queue)
app.post('/api/team-rewards/claim', (req, res) => {
  const milestoneId = String(req.body?.milestoneId || '').trim();
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) {
    return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  }
  const lockKey = `${targetId}:${milestoneId}`;
  if (claimingTeamRewardLocks.has(lockKey)) {
    return res.status(409).json({ error: 'A claim request for this milestone is already in progress. Please wait.' });
  }

  claimingTeamRewardLocks.add(lockKey);
  try {
    const user = users[targetId];
    if (!user) return res.status(404).json({ error: 'User not found' });

    const eligibility = checkMemberTeamRewardEligibility(user);
    if (!eligibility.eligible) {
      return res.status(403).json({ error: eligibility.reason || 'Not eligible for team rewards.' });
    }

    const milestone = getSortedTeamRewardMilestones(false).find(m => m.id === milestoneId);
    if (!milestone) {
      return res.status(400).json({ error: 'Invalid or disabled team achievement milestone.' });
    }

    const idempotencyKey = `TEAM_ABC:ETB:${user.id}:${milestone.id}`;
    const alreadyClaimed =
      teamRewardClaims.some(c => c.idempotencyKey === idempotencyKey && c.status === 'claimed') ||
      transactions.some(t => t.userId === user.id && t.type === 'task_reward' && t.currency === 'ETB' && t.sourceTaskKey === idempotencyKey);
    if (alreadyClaimed) {
      return res.status(400).json({ error: 'This team achievement reward has already been claimed.' });
    }

    const alreadyPending = teamRewardClaims.find(c => c.idempotencyKey === idempotencyKey && c.status === 'pending');
    if (alreadyPending) {
      return res.status(400).json({ error: 'Your claim for this milestone is already pending Admin approval.' });
    }

    const counts = getAbcTeamBreakdown(user);
    if (counts.totalAbcActive < milestone.requiredMembers) {
      const remaining = milestone.requiredMembers - counts.totalAbcActive;
      return res.status(400).json({
        error: `Milestone requirement not met yet. You have ${counts.totalAbcActive.toLocaleString()} / ${milestone.requiredMembers.toLocaleString()} verified active ABC members (${remaining.toLocaleString()} more needed).`
      });
    }

    const nowIso = new Date().toISOString();
    const claimRecord: TeamRewardClaim = {
      id: generateUniqueId('TRW-ETB'),
      userId: user.id,
      username: user.username,
      milestoneId: milestone.id,
      milestoneTitle: milestone.title,
      requiredMembers: milestone.requiredMembers,
      rewardAmount: Number(milestone.rewardAmount),
      currency: 'ETB',
      verifiedAbcCountAtClaim: counts.totalAbcActive,
      levelACountAtClaim: counts.levelAActive,
      levelBCountAtClaim: counts.levelBActive,
      levelCCountAtClaim: counts.levelCActive,
      status: milestone.requiresApproval ? 'pending' : 'claimed',
      idempotencyKey,
      createdAt: nowIso
    };

    teamRewardClaims.unshift(claimRecord);

    if (milestone.requiresApproval) {
      persistDb(`ABC Team Reward Claim Submitted (Pending Approval): ${milestone.requiredMembers} members (${claimRecord.rewardAmount.toLocaleString()} ETB) by ${user.username}`);
      broadcastAdminActivity({
        type: 'SYSTEM_AUDIT',
        title: 'ABC Team Reward Claim Pending',
        description: `Member ${user.username} requested ${claimRecord.rewardAmount.toLocaleString()} ETB for ${milestone.requiredMembers.toLocaleString()} verified active ABC members.`,
        performedBy: `member:${user.username}`,
        targetType: 'user',
        targetId: user.id,
        data: { claimId: claimRecord.id, milestoneId: milestone.id, rewardAmount: claimRecord.rewardAmount }
      });
      const dashboard = buildTeamRewardsDashboard(user);
      return res.json({
        success: true,
        status: 'pending',
        message: `Claim submitted for ${claimRecord.rewardAmount.toLocaleString()} ETB (${milestone.title}). Pending Admin approval.`,
        claim: claimRecord,
        ...dashboard,
        user: sanitizeUserForClient(user)
      });
    }

    creditTeamRewardToWallet(user, claimRecord, 'auto:verified');
    persistDb(`ABC Team Reward Claimed: ${milestone.requiredMembers} members (+${claimRecord.rewardAmount.toLocaleString()} ETB) by ${user.username}`);

    broadcastAdminActivity({
      type: 'BALANCE_ADJUSTED',
      title: 'ABC Team Reward Claimed',
      description: `Member ${user.username} claimed +${claimRecord.rewardAmount.toLocaleString()} ETB for ${milestone.requiredMembers.toLocaleString()} verified active ABC members.`,
      performedBy: `member:${user.username}`,
      targetType: 'user',
      targetId: user.id,
      data: { claimId: claimRecord.id, milestoneId: milestone.id, rewardAmount: claimRecord.rewardAmount, abcActive: counts.totalAbcActive }
    });

    const dashboard = buildTeamRewardsDashboard(user);
    return res.json({
      success: true,
      status: 'claimed',
      message: `Congratulations! +${claimRecord.rewardAmount.toLocaleString()} ETB has been credited to your ETB wallet for ${milestone.title} (${milestone.requiredMembers.toLocaleString()} active ABC members).`,
      claim: claimRecord,
      ...dashboard,
      user: sanitizeUserForClient(user)
    });
  } finally {
    claimingTeamRewardLocks.delete(lockKey);
  }
});

// GET Admin ABC Team Rewards Overview (Milestones, Claims, Live Member Eligibility)
app.get('/api/admin/team-rewards', requireAdminAuth, (_req, res) => {
  const milestones = getSortedTeamRewardMilestones(true);
  const claims = [...teamRewardClaims].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const members = Object.values(users).map(u => {
    const counts = getAbcTeamBreakdown(u);
    const elig = checkMemberTeamRewardEligibility(u);
    const userClaims = claims.filter(c => c.userId === u.id);
    const claimedEtb = Number(
      userClaims.filter(c => c.status === 'claimed').reduce((s, c) => s + (c.rewardAmount || 0), 0).toFixed(2)
    );
    const earnedEtb = Number(
      milestones
        .filter(m => m.enabled !== false && counts.totalAbcActive >= m.requiredMembers && elig.eligible)
        .reduce((s, m) => s + (m.rewardAmount || 0), 0)
        .toFixed(2)
    );
    return {
      userId: u.id,
      username: u.username,
      phone: u.phone,
      referralCode: u.referralCode,
      levelAActive: counts.levelAActive,
      levelBActive: counts.levelBActive,
      levelCActive: counts.levelCActive,
      totalAbcActive: counts.totalAbcActive,
      totalAbcAll: counts.totalAbcAll,
      earnedEtb: Math.max(earnedEtb, claimedEtb),
      claimedEtb,
      pendingClaimsCount: userClaims.filter(c => c.status === 'pending').length,
      claimedMilestonesCount: userClaims.filter(c => c.status === 'claimed').length,
      accountStatus: u.status || 'active',
      eligible: elig.eligible,
      overrideReason: teamRewardEligibilityOverrides[u.id]?.reason
    };
  }).sort((a, b) => b.totalAbcActive - a.totalAbcActive || b.claimedEtb - a.claimedEtb);

  const nowMs = Date.now();
  return res.json({
    success: true,
    milestones,
    claims,
    members,
    totals: {
      totalMilestones: milestones.length,
      enabledMilestones: milestones.filter(m => m.enabled !== false).length,
      totalClaimsCount: claims.length,
      pendingClaimsCount: claims.filter(c => c.status === 'pending').length,
      claimedCount: claims.filter(c => c.status === 'claimed').length,
      rejectedCount: claims.filter(c => c.status === 'rejected').length,
      totalClaimedEtb: Number(claims.filter(c => c.status === 'claimed').reduce((s, c) => s + (c.rewardAmount || 0), 0).toFixed(2)),
      totalPendingEtb: Number(claims.filter(c => c.status === 'pending').reduce((s, c) => s + (c.rewardAmount || 0), 0).toFixed(2))
    },
    serverUtc: new Date(nowMs).toISOString(),
    serverUtcMs: nowMs
  });
});

// PUT Admin Update ABC Team Rewards Milestones Configuration
app.put('/api/admin/team-rewards/milestones', requireAdminAuth, (req, res) => {
  const incoming = req.body?.milestones;
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({ error: 'Milestones array is required and cannot be empty.' });
  }
  const seenIds = new Set<string>();
  const nowIso = new Date().toISOString();
  const normalized: TeamRewardMilestone[] = [];

  for (let idx = 0; idx < incoming.length; idx++) {
    const raw = incoming[idx];
    const id = String(raw?.id || `abc-team-custom-${idx + 1}`).trim();
    const title = String(raw?.title || '').trim();
    const requiredMembers = Math.floor(Number(raw?.requiredMembers));
    const rewardAmount = Number(Number(raw?.rewardAmount).toFixed(2));
    if (!id || seenIds.has(id)) {
      return res.status(400).json({ error: `Duplicate or invalid milestone ID: "${id}".` });
    }
    if (!title) {
      return res.status(400).json({ error: `Milestone #${idx + 1} requires a title.` });
    }
    if (!Number.isFinite(requiredMembers) || requiredMembers < 1) {
      return res.status(400).json({ error: `Milestone "${title}" must require at least 1 active member.` });
    }
    if (!Number.isFinite(rewardAmount) || rewardAmount <= 0) {
      return res.status(400).json({ error: `Milestone "${title}" must have a positive ETB reward amount.` });
    }
    seenIds.add(id);
    normalized.push({
      id,
      order: idx + 1,
      title,
      requiredMembers,
      rewardAmount,
      enabled: raw?.enabled !== false,
      requiresApproval: Boolean(raw?.requiresApproval),
      updatedAt: nowIso
    });
  }

  normalized.sort((a, b) => a.requiredMembers - b.requiredMembers);
  normalized.forEach((m, i) => { m.order = i + 1; });
  teamRewardMilestones = normalized;

  persistDb(`Admin updated ABC Team Reward milestones (${normalized.length} tiers)`);
  broadcastAdminActivity({
    type: 'SETTINGS_UPDATED',
    title: 'ABC Team Milestones Updated',
    description: `Admin updated ${normalized.length} ABC Team Achievement milestone configurations.`,
    performedBy: (req as any).adminUser?.username || 'SuperAdmin',
    targetType: 'system',
    targetId: 'team-rewards'
  });

  return res.json({
    success: true,
    message: `Saved ${normalized.length} ABC Team Achievement milestone(s) successfully.`,
    milestones: teamRewardMilestones
  });
});

// POST Admin Reset ABC Team Reward Milestones to Default 16 Tiers (never deletes claims or balances)
app.post('/api/admin/team-rewards/milestones/reset', requireAdminAuth, (req, res) => {
  const nowIso = new Date().toISOString();
  teamRewardMilestones = DEFAULT_TEAM_REWARD_MILESTONES.map(m => ({ ...m, updatedAt: nowIso }));
  persistDb('Admin reset ABC Team Reward milestones to default 16 tiers');
  return res.json({
    success: true,
    message: 'Default 16 ABC Team Achievement milestones restored. Existing claims and member balances are untouched.',
    milestones: teamRewardMilestones
  });
});

// POST Admin Approve or Reject Pending ABC Team Reward Claim
app.post('/api/admin/team-rewards/claims/:claimId/action', requireAdminAuth, (req, res) => {
  const claimId = String(req.params.claimId || '').trim();
  const action = String(req.body?.action || '').trim();
  const rejectReason = String(req.body?.rejectReason || '').trim();
  const operator = (req as any).adminUser?.username || 'SuperAdmin';

  const claim = teamRewardClaims.find(c => c.id === claimId);
  if (!claim) return res.status(404).json({ error: `Team reward claim "${claimId}" not found.` });
  if (claim.status !== 'pending') {
    return res.status(400).json({ error: `Claim "${claimId}" has already been processed (${claim.status}).` });
  }

  const user = users[claim.userId];
  if (!user) return res.status(404).json({ error: 'Associated member account not found.' });

  if (action === 'Approve') {
    const ledgerExists = transactions.some(
      t => t.userId === user.id && t.type === 'task_reward' && t.currency === 'ETB' && t.sourceTaskKey === claim.idempotencyKey
    );
    if (ledgerExists) {
      claim.status = 'claimed';
      claim.processedAt = new Date().toISOString();
      claim.processedBy = operator;
      persistDb(`ABC Team Reward Claim reconciled as already paid (#${claim.id})`);
      return res.status(400).json({ error: 'This milestone reward was already credited in the transaction ledger.' });
    }
    creditTeamRewardToWallet(user, claim, operator);
    persistDb(`Admin Approved ABC Team Reward #${claim.id} (+${claim.rewardAmount.toLocaleString()} ETB) for ${user.username}`);
    broadcastAdminActivity({
      type: 'BALANCE_ADJUSTED',
      title: 'ABC Team Reward Approved',
      description: `Admin approved +${claim.rewardAmount.toLocaleString()} ETB for ${user.username} (${claim.milestoneTitle}).`,
      performedBy: operator,
      targetType: 'user',
      targetId: user.id
    });
    return res.json({
      success: true,
      message: `Approved and credited +${claim.rewardAmount.toLocaleString()} ETB to ${user.username}'s ETB wallet.`,
      claim
    });
  }

  if (action === 'Reject') {
    claim.status = 'rejected';
    claim.rejectReason = rejectReason || 'Eligibility verification did not pass review.';
    claim.processedAt = new Date().toISOString();
    claim.processedBy = operator;
    persistDb(`Admin Rejected ABC Team Reward #${claim.id} for ${user.username}`);
    return res.json({
      success: true,
      message: `Claim #${claim.id} rejected.`,
      claim
    });
  }

  return res.status(400).json({ error: 'Invalid action. Use "Approve" or "Reject".' });
});

// POST Admin Toggle Member Eligibility for ABC Team Rewards
app.post('/api/admin/team-rewards/eligibility/:userId', requireAdminAuth, (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const user = users[userId];
  if (!user) return res.status(404).json({ error: 'Member not found.' });

  const eligible = Boolean(req.body?.eligible);
  const reason = String(req.body?.reason || '').trim();
  const operator = (req as any).adminUser?.username || 'SuperAdmin';

  teamRewardEligibilityOverrides[userId] = {
    userId,
    eligible,
    reason: eligible ? undefined : (reason || 'Temporarily paused by Admin review.'),
    updatedAt: new Date().toISOString(),
    updatedBy: operator
  };

  persistDb(`Admin set ABC Team Reward eligibility for ${user.username} to ${eligible ? 'ELIGIBLE' : 'PAUSED'}`);
  return res.json({
    success: true,
    message: `${user.username} is now ${eligible ? 'eligible' : 'paused'} for ABC Team Achievement Rewards.`,
    override: teamRewardEligibilityOverrides[userId]
  });
});

// POST Daily Attendance Check-in (Welfare Center: Claim 20 ETB once daily)
app.post('/api/welfare/attendance', (req, res) => {
  const targetId = resolveUserId(req);
  if (!targetId || !users[targetId]) return res.status(401).json({ error: 'Unauthorized: Valid member session required' });
  const user = users[targetId];
  if (!user) return res.status(404).json({ error: 'User not found' });

  const todayStr = new Date().toISOString().slice(0, 10);
  if (user.lastAttendanceClaimDate === todayStr) {
    return res.status(400).json({
      error: "Today's daily attendance reward (20 ETB) has already been claimed. Please come back tomorrow!"
    });
  }

  user.lastAttendanceClaimDate = todayStr;
  user.attendanceStreak = (user.attendanceStreak || 0) + 1;
  const rewardAmount = 20;
  const prevEtb = typeof user.etbBalance === 'number' ? user.etbBalance : 0;
  user.etbBalance = Number((prevEtb + rewardAmount).toFixed(2));
  user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));
  user.etbTotalEarnedIncome = Number(((user.etbTotalEarnedIncome || 0) + rewardAmount).toFixed(2));

  transactions.unshift({
    id: generateUniqueId('TXN-ATTEND-ETB'),
    userId: user.id,
    type: 'task_reward',
    category: 'task_reward',
    amount: rewardAmount,
    currency: 'ETB',
    previousBalance: prevEtb,
    newBalance: user.etbBalance,
    status: 'completed',
    title: 'Daily Attendance Reward (ETB)',
    description: `Claimed +20 ETB daily check-in bonus (Streak Day ${user.attendanceStreak})`,
    createdAt: new Date().toISOString()
  });

  recalculateUserState(user.id);
  persistDb(`Daily Attendance Check-in Claimed: +20 ETB by ${user.username}`);

  res.json({
    success: true,
    message: 'Successfully claimed 20 ETB Daily Attendance Reward!',
    rewardAmount: 20,
    currency: 'ETB',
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

  const chosenCurrency: CurrencyCode = 'ETB';

  // Create clean fresh slate user record (ETB-only)
  const newUser: User & { password?: string; inviterId?: string } = {
    id: cleanUserId,
    username: cleanUsername,
    password: password.trim(),
    email: `${cleanUsername.toLowerCase().replace(/[^a-z0-9]/g, '')}@mngmusic.vip`,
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
    referralCode: `MNG${Math.floor(100000 + Math.random() * 900000)}`,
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
        disqualifiedReason: `Pending initial ETB recharge (${(currencyConfig.etbMinDeposit || 2000).toLocaleString()}+ ETB)`,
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

  // Revoke any previous member token attached to this request before issuing a new session
  const priorToken = extractBearerToken(req);
  if (priorToken) revokeMemberSessionToken(priorToken);
  clearMemberAuthCookies(res);
  applyNoStoreHeaders(res);
  const newSessionToken = createMemberSessionToken(cleanUserId);

  res.json({
    success: true,
    message: 'Account registered successfully! Welcome to MNG MUSIC.',
    user: sanitizeUserForClient(users[cleanUserId]),
    token: newSessionToken
  });
});

// GET Telegram Customer Service Configuration & Support Info
app.get('/api/support/telegram', (req, res) => {
  const fallback = getEnvTelegramConfig();
  const username = (telegramSupportConfig?.username || '').trim() || fallback.username;
  const link =
    (telegramSupportConfig?.link || '').trim() ||
    (username ? `https://t.me/${username.replace(/^@/, '')}` : fallback.link);
  res.json({
    success: true,
    telegram: {
      ...telegramSupportConfig,
      username,
      link
    }
  });
});

// ==========================================
// ADMIN CREDENTIALS & TOKEN SESSIONS
// Strictly requires ADMIN_PASSWORD from environment (no hardcoded fallback password).
// ==========================================
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').trim();
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
if (!ADMIN_PASSWORD) {
  console.error('[SECURITY] ADMIN_PASSWORD is not configured in environment variables. Admin login is disabled until ADMIN_PASSWORD is set in .env.');
}
const activeAdminSessions = new Set<string>();

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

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
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({
      error: 'Admin login is temporarily disabled because ADMIN_PASSWORD is not configured on this server.'
    });
  }

  const { username, password } = req.body || {};
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Admin username and password are required' });
  }

  if (!safeTimingEqual(username.trim(), ADMIN_USERNAME) || !safeTimingEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'Invalid admin credentials. Access denied.' });
  }

  const token = `adm_${crypto.randomBytes(24).toString('hex')}`;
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

function normalizeLoginIdentifier(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizePasswordValue(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function hasConfiguredPassword(user: any): boolean {
  const rawStored = user?.password;
  if (typeof rawStored === 'string') return rawStored.trim().length > 0;
  if (typeof rawStored === 'number' && Number.isFinite(rawStored)) return true;
  return false;
}

function verifyMemberPassword(user: any, rawPassword: string): boolean {
  const rawStored = user?.password;
  const storedPassword =
    typeof rawStored === 'string'
      ? rawStored
      : (typeof rawStored === 'number' && Number.isFinite(rawStored) ? String(rawStored) : '');

  if (storedPassword.length === 0) return false;

  const normRaw = normalizePasswordValue(rawPassword);
  const normStored = normalizePasswordValue(storedPassword);
  const trimmedRaw = normRaw.trim();
  const trimmedStored = normStored.trim();

  if (safeEqualStrings(storedPassword, rawPassword)) return true;
  if ((normRaw !== rawPassword || normStored !== storedPassword) && safeEqualStrings(normStored, normRaw)) {
    return true;
  }
  if (trimmedRaw.length > 0 && trimmedStored.length > 0 && safeEqualStrings(trimmedStored, trimmedRaw)) {
    return true;
  }
  return false;
}

// POST Auth Login (prioritized exact matching, safe phone/Unicode normalization, fast lookup, strict password check)
app.post('/api/auth/login', (req, res) => {
  const rawUsername = req.body?.username;
  const rawPassword = req.body?.password;

  if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
    return res.status(400).json({ error: 'Username/phone and password are required.' });
  }

  const cleanUserQuery = normalizeLoginIdentifier(rawUsername);
  if (!cleanUserQuery || !rawPassword) {
    return res.status(400).json({ error: 'Username/phone and password are required.' });
  }

  const queryDigits = cleanUserQuery.replace(/[^0-9]/g, '');
  const queryNatDigits = queryDigits.startsWith('00') && queryDigits.length >= 11
    ? queryDigits.slice(2)
    : (queryDigits.startsWith('0') && queryDigits.length >= 10 ? queryDigits.slice(1) : queryDigits);

  const allUsers = Object.values(users);

  // Collect prioritized unique candidates so a stale/duplicate record cannot shadow a valid account:
  // 1) Exact case-insensitive normalized username (trimmed, collapsed spaces, zero-width stripped)
  // 2) Exact case-insensitive normalized email
  // 3) Exact phone text or exact phone digits (only when query has >= 6 digits; prevents empty-string collision)
  // 4) Country-code-agnostic national phone suffix match (>= 8 digits)
  const candidates: User[] = [];
  const seenIds = new Set<string>();
  const addCandidate = (u: User) => {
    if (!seenIds.has(u.id)) {
      seenIds.add(u.id);
      candidates.push(u);
    }
  };

  for (const u of allUsers) {
    if (normalizeLoginIdentifier(u.username || '') === cleanUserQuery) {
      addCandidate(u);
    }
  }

  for (const u of allUsers) {
    if (u.email && normalizeLoginIdentifier(u.email) === cleanUserQuery) {
      addCandidate(u);
    }
  }

  if (queryDigits.length >= 6) {
    for (const u of allUsers) {
      if (!u.phone) continue;
      const phoneNorm = normalizeLoginIdentifier(u.phone);
      const userDigits = u.phone.replace(/[^0-9]/g, '');
      if (phoneNorm === cleanUserQuery || (userDigits.length >= 6 && userDigits === queryDigits)) {
        addCandidate(u);
      }
    }
  }

  if (queryNatDigits.length >= 8) {
    for (const u of allUsers) {
      if (!u.phone) continue;
      const userDigits = u.phone.replace(/[^0-9]/g, '');
      if (userDigits.length < 8) continue;
      const userNatDigits = userDigits.startsWith('00') && userDigits.length >= 11
        ? userDigits.slice(2)
        : (userDigits.startsWith('0') && userDigits.length >= 10 ? userDigits.slice(1) : userDigits);
      if (
        userNatDigits === queryNatDigits ||
        userDigits.endsWith(queryNatDigits) ||
        queryNatDigits.endsWith(userNatDigits) ||
        (queryDigits.length >= 9 && userDigits.endsWith(queryDigits))
      ) {
        addCandidate(u);
      }
    }
  }

  if (candidates.length === 0) {
    return res.status(401).json({ error: 'Invalid username or password. Please check your credentials and try again.' });
  }

  const matchedUser = candidates.find(u => verifyMemberPassword(u, rawPassword));

  if (!matchedUser) {
    const anyConfigured = candidates.some(u => hasConfiguredPassword(u));
    if (!anyConfigured) {
      return res.status(401).json({
        error: 'Account password is not configured. Please contact support or ask Admin to set your password.'
      });
    }
    return res.status(401).json({ error: 'Invalid username or password. Please check your credentials and try again.' });
  }

  if (matchedUser.status === 'suspended') {
    return res.status(403).json({ error: 'This account is currently suspended. Please contact support.' });
  }

  // Fast state refresh (O(N) lookup maps)
  const refreshedUser = recalculateUserState(matchedUser.id) || matchedUser;

  // Always revoke any previous session token attached to the login request so accounts never bleed over
  const priorToken = extractBearerToken(req);
  if (priorToken) revokeMemberSessionToken(priorToken);
  clearMemberAuthCookies(res);
  applyNoStoreHeaders(res);
  const sessionToken = createMemberSessionToken(refreshedUser.id);

  return res.json({
    success: true,
    message: 'Logged in successfully!',
    user: sanitizeUserForClient(refreshedUser),
    token: sessionToken
  });
});

// POST Member Logout (revokes server session token and clears any legacy auth cookies)
app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeMemberSessionToken(token);
  }
  clearMemberAuthCookies(res);
  applyNoStoreHeaders(res);
  res.setHeader('Clear-Site-Data', '"cookies"');
  return res.json({
    success: true,
    message: 'Signed out successfully.'
  });
});

// GET Current Member Authenticated Session Validation
app.get('/api/auth/session', (req, res) => {
  applyNoStoreHeaders(res);
  const candidateId = resolveUserId(req);

  if (candidateId && users[candidateId]) {
    const user = recalculateUserState(candidateId);
    return res.json({
      success: true,
      authenticated: true,
      user: sanitizeUserForClient(user)
    });
  }

  return res.status(401).json({
    success: false,
    authenticated: false,
    user: null
  });
});

// ==========================================
// ADMIN CONTROL APIs
// ==========================================

// GET Admin Dashboard overview (ETB-Only)
app.get('/api/admin/overview', requireAdminAuth, (req, res) => {
  const allUsersList = Object.values(users);
  const etbWithdrawals = withdrawals.filter(w => w.currency === 'ETB' && w.payoutMethod !== 'CRYPTO');
  const etbDeposits = deposits.filter(d => d.currency === 'ETB');
  const activeMembers = allUsersList.filter(u => u.status !== 'suspended' && ((u.etbBalance || 0) > 0 || (u.etbTotalDeposit || 0) > 0 || !u.isEtbIncomePaused));

  const pendingWithdrawalsCount = etbWithdrawals.filter(w => w.status === 'Pending').length;
  const approvedWithdrawalsCount = etbWithdrawals.filter(w => w.status === 'Approved' || w.status === 'Completed').length;
  const rejectedWithdrawalsCount = etbWithdrawals.filter(w => w.status === 'Rejected').length;

  const pendingDepositsCount = etbDeposits.filter(d => d.status === 'Pending').length;
  const approvedDepositsCount = etbDeposits.filter(d => d.status === 'Approved' || d.status === 'Completed').length;
  const rejectedDepositsCount = etbDeposits.filter(d => d.status === 'Rejected').length;

  const enrichedWithdrawals = etbWithdrawals.map(w => {
    const user = users[w.userId] || Object.values(users).find(u => u.username === w.username);
    const curBal = user?.etbBalance ?? 0;
    return {
      ...w,
      currency: 'ETB',
      userEmail: w.userEmail || user?.email || `${(w.username || 'member').toLowerCase()}@member.mngmusic.vip`,
      userPhone: w.userPhone || user?.phone || '',
      userBalanceAtRequest: w.userBalanceAtRequest ?? curBal,
      currentUserBalance: curBal,
      txId: w.txId || `${w.id}-ETB`,
      txHash: w.txHash || w.txId || w.id
    };
  });

  const enrichedDeposits = etbDeposits.map(d => {
    const user = users[d.userId] || Object.values(users).find(u => u.username === d.username);
    const curBal = user?.etbBalance ?? 0;
    const tx = d.txHash || d.txUid || d.referenceNumber || d.id;
    return {
      ...d,
      currency: 'ETB',
      userEmail: d.userEmail || user?.email || `${(d.username || 'member').toLowerCase()}@member.mngmusic.vip`,
      userPhone: d.userPhone || user?.phone || '',
      userBalanceAtRequest: d.userBalanceAtRequest ?? curBal,
      currentUserBalance: curBal,
      txHash: tx,
      txUid: d.txUid || tx
    };
  });

  const etbTransactionsList = transactions.filter(t => t.currency === 'ETB');
  const referralTaskCommissionsTotal = taskCommissions
    .filter(tc => tc.currency === 'ETB')
    .reduce((sum, tc) => sum + (tc.commissionAmount || 0), 0);
  const referralMilestoneRewardsTotal = etbTransactionsList
    .filter(t => (t.type === 'task_reward' || t.category === 'task_reward') && t.status === 'completed')
    .reduce((sum, t) => sum + (t.amount || 0), 0);
  const totalReferralRewards = Number((referralTaskCommissionsTotal + referralMilestoneRewardsTotal).toFixed(2));
  const totalReferralRewardsCount =
    taskCommissions.filter(tc => tc.currency === 'ETB').length +
    etbTransactionsList.filter(t => (t.type === 'task_reward' || t.category === 'task_reward') && t.status === 'completed').length;

  const totalEtbBalance = Number(allUsersList.reduce((sum, u) => sum + (u.etbBalance || 0), 0).toFixed(2));
  const totalEtbAssets = Number(allUsersList.reduce((sum, u) => sum + ((u.etbBalance || 0) + (u.etbFrozenBalance || 0)), 0).toFixed(2));

  res.json({
    totalUsers: allUsersList.length,
    totalRegisteredMembers: allUsersList.length,
    totalActiveMembers: activeMembers.length,
    totalTickets: tickets.length,
    activeTickets: tickets.filter(t => t.isActive).length,
    totalWithdrawals: etbWithdrawals.length,
    pendingWithdrawals: pendingWithdrawalsCount,
    approvedWithdrawals: approvedWithdrawalsCount,
    rejectedWithdrawals: rejectedWithdrawalsCount,
    totalDeposits: etbDeposits.length,
    pendingDeposits: pendingDepositsCount,
    approvedDeposits: approvedDepositsCount,
    rejectedDeposits: rejectedDepositsCount,
    totalReferrals: referrals.length,
    validReferrals: referrals.filter(r => r.isValid).length,
    totalReferralRewards,
    totalReferralRewardsCount,
    totalEtbTransactions: etbTransactionsList.length,
    totalPlatformBalance: totalEtbBalance,
    totalPlatformAssets: totalEtbAssets,
    totalEtbBalance,
    totalEtbAssets,
    currencyConfig: { ...currencyConfig, etbCryptoWithdrawEnabled: false },
    cbeBankInfo: getPublicBankConfig(currencyConfig.etbMinDeposit || 2000),
    telebirrInfo: getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000),
    withdrawalsList: enrichedWithdrawals,
    depositsList: enrichedDeposits,
    referralsList: referrals,
    ticketsList: tickets,
    membersList: allUsersList,
    recentAuditLogs: auditLogs.slice(0, 50),
    serverTime: new Date().toISOString(),
    serverUtc: new Date().toISOString(),
    serverUtcMs: Date.now(),
    timezone: 'UTC',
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

// GET All ETB Deposit Requests (Admin View with Summaries)
app.get('/api/admin/deposits', requireAdminAuth, (req, res) => {
  const etbDeposits = deposits.filter(d => d.currency === 'ETB');
  const pending = etbDeposits.filter(d => d.status === 'Pending').length;
  const approved = etbDeposits.filter(d => d.status === 'Approved' || d.status === 'Completed').length;
  const rejected = etbDeposits.filter(d => d.status === 'Rejected').length;

  const enrichedDeposits = etbDeposits.map(d => {
    const user = users[d.userId] || Object.values(users).find(u => u.username === d.username);
    const tx = d.txHash || d.txUid || d.referenceNumber || d.id;
    return {
      ...d,
      currency: 'ETB',
      userEmail: d.userEmail || user?.email || `${(d.username || 'member').toLowerCase()}@member.mngmusic.vip`,
      userPhone: d.userPhone || user?.phone || '',
      userBalanceAtRequest: d.userBalanceAtRequest ?? user?.etbBalance ?? 0,
      currentUserBalance: user?.etbBalance ?? 0,
      txHash: tx,
      txUid: d.txUid || tx
    };
  });

  res.json({
    success: true,
    deposits: enrichedDeposits,
    summary: {
      total: etbDeposits.length,
      pending,
      approved,
      rejected
    }
  });
});

// GET All ETB Withdrawal Requests (Admin View with Summaries)
app.get('/api/admin/withdrawals', requireAdminAuth, (req, res) => {
  const etbWithdrawals = withdrawals.filter(w => w.currency === 'ETB' && w.payoutMethod !== 'CRYPTO');
  const enrichedWithdrawals = etbWithdrawals.map(w => {
    const user = users[w.userId] || Object.values(users).find(u => u.username === w.username);
    return {
      ...w,
      currency: 'ETB',
      userEmail: w.userEmail || user?.email || `${(w.username || 'member').toLowerCase()}@member.mngmusic.vip`,
      userPhone: w.userPhone || user?.phone || '',
      userBalanceAtRequest: w.userBalanceAtRequest ?? user?.etbBalance ?? 0,
      currentUserBalance: user?.etbBalance ?? 0,
      txId: w.txId || `${w.id}-ETB`,
      txHash: w.txHash || w.txId || w.id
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

// GET All Registered Members with ETB-Only Summary Statistics
app.get('/api/admin/members', requireAdminAuth, (req, res) => {
  const allUsersList = Object.values(users);

  const activeCount = allUsersList.filter(u => u.status !== 'suspended' && ((u.etbBalance || 0) > 0 || (u.etbTotalDeposit || 0) > 0 || !u.isEtbIncomePaused)).length;
  const suspendedCount = allUsersList.filter(u => u.status === 'suspended').length;
  const frozenCount = allUsersList.filter(u => u.status === 'frozen' || (u.etbFrozenBalance || 0) > 0).length;
  const incomePausedCount = allUsersList.filter(u => u.isEtbIncomePaused).length;

  const etbVipDistribution = {
    vip1: allUsersList.filter(u => (u.etbVipLevel || 1) === 1).length,
    vip2: allUsersList.filter(u => u.etbVipLevel === 2).length,
    vip3: allUsersList.filter(u => u.etbVipLevel === 3).length,
    vip4: allUsersList.filter(u => u.etbVipLevel === 4).length,
    vip5: allUsersList.filter(u => u.etbVipLevel === 5).length
  };

  const totalEtbBalance = Number(allUsersList.reduce((sum, u) => sum + (u.etbBalance || 0), 0).toFixed(2));
  const totalEtbFrozen = Number(allUsersList.reduce((sum, u) => sum + (u.etbFrozenBalance || 0), 0).toFixed(2));
  const totalEtbAssets = Number((totalEtbBalance + totalEtbFrozen).toFixed(2));
  const etbActiveMembers = allUsersList.filter(u => (u.etbBalance || 0) >= (currencyConfig.etbMinDeposit || 2000)).length;

  const enrichedMembers = allUsersList.map(u => {
    const userTx = transactions.filter(t => t.userId === u.id && t.currency === 'ETB');
    const userDeposits = deposits.filter(d => (d.userId === u.id || d.username === u.username) && d.currency === 'ETB');
    const userWds = withdrawals.filter(w => (w.userId === u.id || w.username === u.username) && w.currency === 'ETB' && w.payoutMethod !== 'CRYPTO');
    const userPurchases = purchases.filter(p => p.userId === u.id);

    const calculatedEtbDeposit = userDeposits.filter(d => d.status === 'Completed' || d.status === 'Approved').reduce((sum, d) => sum + d.amount, 0) || u.etbTotalDeposit || 0;
    const calculatedEtbWd = userWds.filter(w => w.status === 'Completed' || w.status === 'Approved').reduce((sum, w) => sum + w.amount, 0) || u.etbTotalWithdrawal || 0;
    const calculatedPurchases = userPurchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0) || u.totalPurchases || 0;

    return {
      ...u,
      activeCurrency: 'ETB',
      balance: u.etbBalance || 0,
      frozenBalance: u.etbFrozenBalance || 0,
      totalAssets: Number(((u.etbBalance || 0) + (u.etbFrozenBalance || 0)).toFixed(2)),
      status: u.status || 'active',
      etbTotalAssets: Number(((u.etbBalance || 0) + (u.etbFrozenBalance || 0)).toFixed(2)),
      etbTotalDeposit: Number(calculatedEtbDeposit.toFixed(2)),
      etbTotalWithdrawal: Number(calculatedEtbWd.toFixed(2)),
      totalDeposit: Number(calculatedEtbDeposit.toFixed(2)),
      totalWithdrawal: Number(calculatedEtbWd.toFixed(2)),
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
      totalPlatformBalance: totalEtbBalance,
      totalPlatformFrozen: totalEtbFrozen,
      totalPlatformAssets: totalEtbAssets,
      totalEtbBalance,
      totalEtbFrozen,
      totalEtbAssets,
      etbActiveMembers,
      vipDistribution: { ...etbVipDistribution, vip6: 0 },
      etbVipDistribution
    },
    members: enrichedMembers
  });
});

// GET Single Member Details & Complete ETB Audit Trail
app.get('/api/admin/members/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const user = users[id];
  if (!user) return res.status(404).json({ error: 'Member not found' });

  const userTransactions = transactions.filter(t => t.userId === user.id && t.currency === 'ETB');
  const userIncomeRecords = incomeRecords.filter(r => r.userId === user.id && r.currency === 'ETB');
  const userTaskCommissions = taskCommissions.filter(tc => (tc.uplineUserId === user.id || tc.sourceUserId === user.id) && tc.currency === 'ETB');
  const userPurchases = purchases.filter(p => p.userId === user.id);
  const userWithdrawals = withdrawals.filter(w => (w.userId === user.id || w.username === user.username) && w.currency === 'ETB' && w.payoutMethod !== 'CRYPTO');
  const userDeposits = deposits.filter(d => (d.userId === user.id || d.username === user.username) && d.currency === 'ETB');
  const userReferrals = getReferralsForUser(user);

  res.json({
    success: true,
    user: {
      ...user,
      activeCurrency: 'ETB',
      balance: user.etbBalance || 0,
      frozenBalance: user.etbFrozenBalance || 0,
      status: user.status || 'active',
      totalAssets: Number(((user.etbBalance || 0) + (user.etbFrozenBalance || 0)).toFixed(2))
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

// POST Admin Adjust Member ETB Balance (Add / Deduct Funds with Full Ledger Transparency)
app.post('/api/admin/members/:id/balance', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, amount, type, reason, adminOperator, currency } = req.body;
  const user = users[id];

  if (!user) return res.status(404).json({ error: 'Member not found' });

  if (currency && String(currency).toUpperCase() !== 'ETB') {
    return res.status(400).json({ error: 'Only Ethiopian Birr (ETB) balance adjustments are allowed.' });
  }

  const numAmount = parseFloat(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'Please enter a valid ETB adjustment amount greater than 0.' });
  }

  const targetCurrency: CurrencyCode = 'ETB';
  const unitLabel = 'ETB';
  const previousBalance = user.etbBalance || 0;
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const operatorName = adminOperator || 'SuperAdmin';
  const actionReason = reason?.trim() || (action === 'add' ? 'Admin ETB Balance Credit' : 'Admin ETB Balance Debit');
  const nowIso = new Date().toISOString();

  let transaction: Transaction;

  if (action === 'add') {
    user.etbBalance = Number(((user.etbBalance || 0) + numAmount).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));

    const currentWorkingBal = user.etbBalance;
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
    const availableForDeduct = user.etbBalance || 0;
    if (numAmount > availableForDeduct) {
      return res.status(400).json({
        error: `Insufficient ${targetCurrency} available balance! User ${user.username} has ${availableForDeduct.toLocaleString()} ${unitLabel} available, cannot deduct ${numAmount.toLocaleString()} ${unitLabel}.`
      });
    }

    user.etbBalance = Number(((user.etbBalance || 0) - numAmount).toFixed(2));
    user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));

    const currentWorkingBal = user.etbBalance;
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

  if (activeCurrency === 'ETB') {
    user.activeCurrency = 'ETB';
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
  const chosenCurrency: CurrencyCode = 'ETB';
  const isEtb = true;
  const vLevel = Math.min(5, Math.max(1, parseInt(etbVipLevel || vipLevel, 10) || computeEtbVipLevel(initBal)));
  const eLevel = vLevel;
  const cleanPass = password?.trim() || `Vip#${Math.floor(100000 + Math.random() * 900000)}`;

  const usdInit = 0;
  const etbInit = initBal;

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
    email: email?.trim() || `${cleanUser.toLowerCase().replace(/[^a-z0-9]/g, '')}@mngmusic.vip`,
    avatar: `https://images.unsplash.com/photo-${1535713875002 + Math.floor(Math.random() * 1000)}?w=400&auto=format&fit=crop&q=80`,
    phone: phone?.trim() || '+251900000000',
    walletAddress: '',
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
    referralCode: referralCode?.trim() || `MNG${Math.floor(100000 + Math.random() * 900000)}`,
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

// Synchronous in-flight locks prevent concurrent duplicate approvals/rejections
const processingDepositIds = new Set<string>();
const processingWithdrawalIds = new Set<string>();

// Admin: Process Recharge / Deposit Request (Approve or Reject)
// Under NO circumstances are deposits auto-approved. Admin manual approval is mandatory.
app.post('/api/admin/deposits/:id/action', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, rejectReason, adminNotes, adminOperator } = req.body; // 'Approve' | 'Reject'
  const operatorName = adminOperator || 'SuperAdmin';

  if (processingDepositIds.has(id)) {
    return res.status(409).json({
      error: `Recharge request #${id} is already being processed. Please wait and refresh.`
    });
  }

  processingDepositIds.add(id);
  try {
    const dep = deposits.find(d => d.id === id);
    if (!dep) {
      return res.status(404).json({ error: `Recharge request "${id}" not found in the platform database.` });
    }

    // Strict Idempotency Check: Prevent duplicate approvals, duplicate balance credits, or double processing
    if (dep.status !== 'Pending') {
      return res.status(400).json({
        error: `Duplicate action rejected: Recharge request #${dep.id} has already been ${dep.status.toLowerCase()} on ${dep.processedAt ? formatUtcDateTime(dep.processedAt) : 'a previous action'}.`
      });
    }

    const user = users[dep.userId] || Object.values(users).find(u => u.username === dep.username);
    if (!user) {
      return res.status(404).json({ error: `Associated member account for recharge #${dep.id} was not found.` });
    }

    if ((dep.currency || 'ETB') !== 'ETB') {
      return res.status(400).json({ error: 'Only Ethiopian Birr (ETB) deposits are supported on MNG MUSIC.' });
    }

    if (action === 'Approve') {
      // Extra safety guard: ensure no completed credit transaction already exists for this deposit ID
      const alreadyCreditedTx = transactions.find(
        t =>
          t.id === `TXN-DEP-APP-${dep.id}` ||
          (t.type === 'deposit' &&
            t.status === 'completed' &&
            t.userId === user.id &&
            ((t.description || '').includes(dep.id) || (t.adminReason || '').includes(dep.id)))
      );
      if (alreadyCreditedTx) {
        dep.status = 'Approved';
        dep.processedAt = dep.processedAt || new Date().toISOString();
        persistDb(`Synced already-credited Recharge status: #${dep.id}`);
        return res.status(409).json({
          error: `Duplicate credit prevented: Recharge request #${dep.id} was already credited in transaction ${alreadyCreditedTx.id}. Status synced to Approved.`
        });
      }

      dep.status = 'Approved';
      dep.processedAt = new Date().toISOString();
      dep.approvedBy = operatorName;
      dep.adminNotes = adminNotes || `Approved by ${operatorName}`;

      const prevBalance = user.etbBalance || 0;
      user.etbBalance = Number(((user.etbBalance || 0) + dep.amount).toFixed(2));
      user.etbTotalDeposit = Number(((user.etbTotalDeposit || 0) + dep.amount).toFixed(2));
      user.etbTotalAssets = Number((user.etbBalance + (user.etbFrozenBalance || 0)).toFixed(2));

      const workingBalance = user.etbBalance;
      const formattedAmt = `${dep.amount.toLocaleString()} ETB`;

      // Match pending transaction precisely by ID/description/reference first before amount fallback
      const tx =
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            (t.id.includes(dep.id) || (t.description || '').includes(dep.id))
        ) ||
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            dep.referenceNumber &&
            t.txHash === dep.referenceNumber
        ) ||
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            t.currency === 'ETB' &&
            t.amount === dep.amount
        );

      if (tx) {
        tx.status = 'completed';
        tx.currency = 'ETB';
        tx.previousBalance = prevBalance;
        tx.newBalance = workingBalance;
        tx.adminAction = 'credit';
        tx.adminReason = `Recharge #${dep.id} Approved by Admin (${operatorName})`;
        tx.adminOperator = operatorName;
      } else {
        transactions.unshift({
          id: `TXN-DEP-APP-${dep.id}`,
          userId: user.id,
          type: 'deposit',
          category: 'deposit',
          amount: dep.amount,
          currency: 'ETB',
          network: dep.network,
          previousBalance: prevBalance,
          newBalance: workingBalance,
          status: 'completed',
          title: `CBE ETB Deposit Approved`,
          description: `Deposit #${dep.id} of +${formattedAmt} verified and credited to ETB wallet by Admin.`,
          adminAction: 'credit',
          adminOperator: operatorName,
          adminReason: `Manual Approval of #${dep.id} by ${operatorName}`,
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
        title: 'ETB Deposit Approved',
        description: `Deposit #${dep.id} of ${formattedAmt} APPROVED for ${user.username} by ${operatorName}`,
        performedBy: `admin:${operatorName}`,
        targetType: 'deposit',
        targetId: dep.id,
        data: dep
      });

      return res.json({
        success: true,
        message: `Deposit request #${dep.id} for ${formattedAmt} has been APPROVED and credited to ${user.username}'s ETB wallet.`,
        deposit: dep,
        user
      });

    } else if (action === 'Reject') {
      dep.status = 'Rejected';
      dep.processedAt = new Date().toISOString();
      dep.rejectedBy = operatorName;
      dep.rejectReason = rejectReason || 'Administrative rejection (Payment verification unconfirmed)';
      dep.adminNotes = adminNotes || `Rejected by ${operatorName}`;

      const formattedAmt = `${dep.amount.toLocaleString()} ETB`;

      const tx =
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            (t.id.includes(dep.id) || (t.description || '').includes(dep.id))
        ) ||
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            dep.referenceNumber &&
            t.txHash === dep.referenceNumber
        ) ||
        transactions.find(
          t =>
            t.type === 'deposit' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            t.currency === 'ETB' &&
            t.amount === dep.amount
        );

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
        title: 'ETB Deposit Rejected',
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
  } finally {
    processingDepositIds.delete(id);
  }
});

// Admin: Process Withdrawal (Approve, Complete, or Reject)
app.post('/api/admin/withdrawals/:id/action', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const { action, rejectReason, adminNotes, adminOperator } = req.body;
  const operatorName = adminOperator || 'SuperAdmin';

  if (processingWithdrawalIds.has(id)) {
    return res.status(409).json({
      error: `Withdrawal request #${id} is already being processed. Please wait and refresh.`
    });
  }

  processingWithdrawalIds.add(id);
  try {
    const wd = withdrawals.find(w => w.id === id);
    if (!wd) {
      return res.status(404).json({ error: `Withdrawal request "${id}" not found in the platform database.` });
    }

    // Strict Idempotency Check: Only Pending withdrawals may be approved or rejected
    if (wd.status !== 'Pending') {
      return res.status(400).json({
        error: `Duplicate action rejected: Withdrawal request #${wd.id} has already been ${wd.status.toLowerCase()} on ${wd.processedAt ? formatUtcDateTime(wd.processedAt) : 'a previous action'}.`
      });
    }

    const user = users[wd.userId] || Object.values(users).find(u => u.username === wd.username);
    if (!user) {
      return res.status(404).json({ error: `Associated member account for withdrawal #${wd.id} was not found.` });
    }

    if ((wd.currency || 'ETB') !== 'ETB') {
      return res.status(400).json({ error: 'Only Ethiopian Birr (ETB) withdrawals are supported on MNG MUSIC.' });
    }

    const formattedAmt = `${wd.amount.toLocaleString()} ETB`;

    if (action === 'Approve' || action === 'Complete') {
      // Withdrawal amount was already moved from etbBalance -> etbFrozenBalance upon submission.
      // Approving finalizes that deduction exactly once by releasing the frozen reservation.
      wd.status = 'Approved';
      wd.processedAt = new Date().toISOString();
      wd.approvedBy = operatorName;
      wd.adminNotes = adminNotes || `Approved by ${operatorName}`;

      user.etbFrozenBalance = Number(Math.max(0, (user.etbFrozenBalance || 0) - wd.amount).toFixed(2));
      user.etbTotalWithdrawal = Number(((user.etbTotalWithdrawal || 0) + wd.amount).toFixed(2));

      const tx =
        transactions.find(
          t =>
            t.type === 'withdrawal' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            (t.id.includes(wd.id) || (t.description || '').includes(wd.id) || (t.title || '').includes(wd.id))
        ) ||
        transactions.find(
          t =>
            t.type === 'withdrawal' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            t.currency === 'ETB' &&
            t.amount === wd.amount
        );

      if (tx) {
        tx.status = 'completed';
        tx.currency = 'ETB';
        tx.adminAction = 'debit';
        tx.adminOperator = operatorName;
        tx.adminReason = `Withdrawal #${wd.id} Approved and Payout Dispatched by ${operatorName}`;
      } else {
        transactions.unshift({
          id: `TXN-WD-APP-${wd.id}`,
          userId: user.id,
          type: 'withdrawal',
          category: 'withdrawal',
          amount: wd.amount,
          currency: 'ETB',
          network: wd.network,
          previousBalance: user.etbBalance || 0,
          newBalance: user.etbBalance || 0,
          status: 'completed',
          title: `ETB Withdrawal Approved`,
          description: `Withdrawal #${wd.id} of ${formattedAmt} approved and finalized by Admin.`,
          adminAction: 'debit',
          adminOperator: operatorName,
          adminReason: `Manual Approval of #${wd.id} by ${operatorName}`,
          createdAt: new Date().toISOString()
        });
      }

      recalculateUserState(user.id);
      persistDb(`Admin Approved Withdrawal: #${wd.id} (${formattedAmt}) for ${user.username}`);

      broadcastAdminActivity({
        type: 'WITHDRAWAL_APPROVED',
        title: 'ETB Withdrawal Approved',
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
      wd.rejectReason = rejectReason || 'Administrative rejection (Invalid bank details or security hold)';
      wd.adminNotes = adminNotes || `Rejected by ${operatorName}`;

      const prevBalance = user.etbBalance || 0;
      user.etbFrozenBalance = Number(Math.max(0, (user.etbFrozenBalance || 0) - wd.amount).toFixed(2));
      user.etbBalance = Number(((user.etbBalance || 0) + wd.amount).toFixed(2));

      const workingBalance = user.etbBalance;

      const tx =
        transactions.find(
          t =>
            t.type === 'withdrawal' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            (t.id.includes(wd.id) || (t.description || '').includes(wd.id) || (t.title || '').includes(wd.id))
        ) ||
        transactions.find(
          t =>
            t.type === 'withdrawal' &&
            t.status === 'pending' &&
            t.userId === user.id &&
            t.currency === 'ETB' &&
            t.amount === wd.amount
        );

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
        currency: 'ETB',
        network: wd.network,
        previousBalance: prevBalance,
        newBalance: workingBalance,
        status: 'completed',
        title: `Withdrawal Refund: #${wd.id} (ETB)`,
        description: `+${formattedAmt} restored to ETB available balance. Reason: ${wd.rejectReason}`,
        adminAction: 'credit',
        adminOperator: operatorName,
        adminReason: `Withdrawal Rejected & Refunded: ${wd.rejectReason}`,
        createdAt: new Date().toISOString()
      });

      recalculateUserState(user.id);
      persistDb(`Admin Rejected Withdrawal & Refunded Funds: #${wd.id} (${formattedAmt}) for ${user.username}`);

      broadcastAdminActivity({
        type: 'WITHDRAWAL_REJECTED',
        title: 'ETB Withdrawal Rejected',
        description: `Withdrawal #${wd.id} of ${formattedAmt} REJECTED for ${user.username}. Balance safely refunded. Reason: ${wd.rejectReason}`,
        performedBy: `admin:${operatorName}`,
        targetType: 'withdrawal',
        targetId: wd.id,
        data: wd
      });

      return res.json({
        success: true,
        message: `Withdrawal request #${wd.id} for ${formattedAmt} has been REJECTED. Reserved funds have been restored to ${user.username}'s ETB available balance.`,
        withdrawal: wd,
        user
      });

    } else {
      return res.status(400).json({ error: 'Invalid action. Must be "Approve" or "Reject".' });
    }
  } finally {
    processingWithdrawalIds.delete(id);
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

  if ((ref as any).uplineId && users[(ref as any).uplineId]) {
    recalculateUserState((ref as any).uplineId);
  }
  persistDb(`Admin Referral Validity Toggle: ${ref.username} (Valid: ${ref.isValid})`);

  res.json({
    success: true,
    referral: ref,
    user: (ref as any).uplineId ? users[(ref as any).uplineId] : undefined
  });
});

// GET Admin Task Commission Ledger & Audit Overview (ETB-Only)
app.get('/api/admin/task-commissions', requireAdminAuth, (req, res) => {
  const etbList = taskCommissions.filter(tc => tc.currency === 'ETB');
  res.json({
    success: true,
    currency: 'ETB',
    rates: { A: 0.16, B: 0.08, C: 0.04 },
    totals: {
      totalRecords: etbList.length,
      etbTotal: Number(etbList.reduce((s, r) => s + r.commissionAmount, 0).toFixed(2))
    },
    records: etbList.slice(0, 200)
  });
});

// POST Admin Distribute Multi-Tier Referral Commission (Protected with requireAdminAuth)
app.post('/api/admin/distribute-team-commission', requireAdminAuth, (req, res) => {
  const { targetUserId, sourceMemberId, sourceMemberName, tierLevel, baseAmount, notes, currency } = req.body;
  const userToCredit = targetUserId || PRIMARY_USER_ID;
  const tier = (parseInt(tierLevel, 10) || 1) as 1 | 2 | 3;
  const base = parseFloat(baseAmount) || 100.0;
  if (currency !== undefined && String(currency).toUpperCase() !== 'ETB') {
    return res.status(400).json({ error: 'ETB is the only supported currency. USD/USDT commissions are disabled.' });
  }
  const targetCurrency: CurrencyCode = 'ETB';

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
  const formattedComm = `${result.commissionAmount.toLocaleString()} ETB`;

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
    cbeBankInfo: getPublicBankConfig(currencyConfig.etbMinDeposit || 2000),
    telebirrInfo: getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000),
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
    nextConfig.etbCryptoWithdrawEnabled = false;
  }
  if (etbToUsdRate !== undefined) {
    const val = parseFloat(etbToUsdRate);
    if (!isNaN(val) && val > 0) nextConfig.etbToUsdRate = val;
  }
  nextConfig.etbCryptoWithdrawEnabled = false;

  nextConfig.updatedAt = new Date().toISOString();
  nextConfig.updatedBy = 'SuperAdmin';
  currencyConfig = nextConfig;

  Object.keys(users).forEach(uid => recalculateUserState(uid));
  persistDb('Admin Updated ETB Configuration');

  broadcastAdminActivity({
    type: 'CURRENCY_CONFIG_UPDATED',
    title: 'ETB Configuration Updated',
    description: `Admin updated ETB configuration (Min Deposit: ${currencyConfig.etbMinDeposit} ETB, Min Withdrawal: ${currencyConfig.etbMinWithdrawal} ETB, Fee: ${(currencyConfig.etbWithdrawalFeeRate * 100).toFixed(1)}%)`,
    performedBy: 'admin:SuperAdmin',
    targetType: 'system',
    targetId: 'currency-config',
    data: currencyConfig
  });

  res.json({
    success: true,
    message: 'ETB system settings saved successfully.',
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
    cbeBankInfo: getPublicBankConfig(currencyConfig.etbMinDeposit || 2000),
    telebirrInfo: getPublicTelebirrConfig(currencyConfig.etbMinDeposit || 2000),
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
    venue: venue || 'MNG MUSIC Arena',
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
  for (const uid of Object.keys(users)) {
    recalculateUserState(uid);
  }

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
  res.setHeader('Content-Disposition', `attachment; filename=mng_music_backup_${new Date().toISOString().slice(0, 10)}.json`);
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
  for (const uid of Object.keys(users)) {
    recalculateUserState(uid);
  }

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
// ANDROID APK DISTRIBUTION & AUTO-UPDATE ROUTES
// Serves ONLY real signed APK files stored in APK_DIR (never fake links)
// ==========================================
const getRequestOriginHint = (req: express.Request): string => {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '';
  return host ? `${proto}://${host}` : '';
};

// Public: Latest APK Release Metadata (checks real file existence on disk)
app.get('/api/app/release', (req, res) => {
  const release = getPublicApkRelease(getRequestOriginHint(req));
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    success: true,
    ...release
  });
});

// Public: Auto-Update Check (compares client versionCode against latest uploaded APK)
app.get('/api/app/check-update', (req, res) => {
  const parsed = Number.parseInt(String(req.query.versionCode ?? '0'), 10);
  const currentVersionCode = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  const latestRelease = getPublicApkRelease(getRequestOriginHint(req));
  const updateAvailable = latestRelease.available && latestRelease.versionCode > currentVersionCode;

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    success: true,
    updateAvailable,
    currentVersionCode,
    latestRelease
  });
});

// Public: Direct Android APK Download (Chrome-compatible streaming + HTTP Range resume)
app.get('/api/app/download', (req, res) => {
  const active = getActiveApkFile();
  if (!active) {
    return res.status(404).json({
      success: false,
      available: false,
      error: 'No signed MNG MUSIC Android APK is currently uploaded on this server.'
    });
  }

  const { filePath, manifest, fileSizeBytes } = active;
  const rangeHeader = req.headers.range;
  const commonHeaders: Record<string, string | number> = {
    'Content-Type': APK_MIME_TYPE,
    'Content-Disposition': `attachment; filename="${manifest.fileName}"`,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'X-APK-SHA256': manifest.sha256,
    'X-APK-Version': manifest.versionName,
    'X-APK-Version-Code': String(manifest.versionCode),
    'ETag': `"${manifest.sha256}"`,
    'Cache-Control': 'public, max-age=300'
  };

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${fileSizeBytes}`);
      return res.status(416).end();
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Number.parseInt(match[2], 10) : fileSizeBytes - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start < 0 || end >= fileSizeBytes) {
      res.setHeader('Content-Range', `bytes */${fileSizeBytes}`);
      return res.status(416).end();
    }
    if (start === 0) {
      incrementApkDownloadCount();
    }
    res.writeHead(206, {
      ...commonHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSizeBytes}`,
      'Content-Length': end - start + 1
    });
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    return stream.pipe(res);
  }

  incrementApkDownloadCount();
  res.writeHead(200, {
    ...commonHeaders,
    'Content-Length': fileSizeBytes
  });
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  return stream.pipe(res);
});

// Admin: Upload Signed APK as raw binary stream (recommended for 10–100 MB APKs & CI/CD)
app.post(
  '/api/admin/app/release-binary',
  requireAdminAuth,
  express.raw({
    type: [APK_MIME_TYPE, 'application/octet-stream'],
    limit: MAX_APK_SIZE_BYTES
  }),
  (req, res) => {
    try {
      const buffer = req.body;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return res.status(400).json({ success: false, error: 'Missing raw APK file body.' });
      }
      const versionName = String(req.headers['x-apk-version'] || req.query.versionName || '').trim();
      const versionCode = Number.parseInt(String(req.headers['x-apk-version-code'] || req.query.versionCode || ''), 10);
      const minAndroidVersion = String(req.headers['x-apk-min-android'] || req.query.minAndroidVersion || 'Android 8.0+').trim();
      const releaseDate = String(req.headers['x-apk-release-date'] || req.query.releaseDate || '').trim();
      const rawNotes = String(req.headers['x-apk-notes'] || req.query.releaseNotes || '').trim();
      const releaseNotes = rawNotes
        ? rawNotes.split('||').map(s => s.trim()).filter(Boolean)
        : [];
      const adminOperator = (req as any).adminUser?.username || 'admin';

      const release = saveApkReleaseFromBuffer({
        buffer,
        versionName,
        versionCode,
        releaseNotes,
        minAndroidVersion,
        releaseDate: releaseDate || undefined,
        uploadedBy: adminOperator,
        originHint: getRequestOriginHint(req),
        signed: true
      });

      broadcastAdminActivity({
        type: 'APK_RELEASE_UPLOADED',
        title: `Signed APK v${release.versionName} Published`,
        description: `Uploaded ${release.fileName} (${release.fileSizeBytes} bytes, SHA-256: ${release.sha256})`,
        performedBy: adminOperator,
        targetType: 'system',
        targetId: `v${release.versionName}`
      });

      return res.json({
        success: true,
        message: `Published MNG MUSIC v${release.versionName} APK successfully.`,
        release
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Failed to save APK release.' });
    }
  }
);

// Admin: Upload Signed APK via base64 JSON payload (fallback for smaller clients)
app.post('/api/admin/app/release', requireAdminAuth, (req, res) => {
  try {
    const { apkBase64, versionName, versionCode, releaseNotes, minAndroidVersion, releaseDate } = req.body || {};
    if (!apkBase64 || typeof apkBase64 !== 'string') {
      return res.status(400).json({ success: false, error: 'Missing APK file data.' });
    }
    const cleanedBase64 = apkBase64.includes(',') ? apkBase64.split(',').pop() || '' : apkBase64;
    const buffer = Buffer.from(cleanedBase64, 'base64');
    const adminOperator = (req as any).adminUser?.username || 'admin';

    const parsedNotes = Array.isArray(releaseNotes)
      ? releaseNotes.map(String)
      : typeof releaseNotes === 'string'
      ? releaseNotes.split('\n').map(s => s.trim()).filter(Boolean)
      : [];

    const release = saveApkReleaseFromBuffer({
      buffer,
      versionName: String(versionName || ''),
      versionCode: Number(versionCode),
      releaseNotes: parsedNotes,
      minAndroidVersion: String(minAndroidVersion || 'Android 8.0+'),
      releaseDate: releaseDate ? String(releaseDate) : undefined,
      uploadedBy: adminOperator,
      originHint: getRequestOriginHint(req),
      signed: true
    });

    broadcastAdminActivity({
      type: 'APK_RELEASE_UPLOADED',
      title: `Signed APK v${release.versionName} Published`,
      description: `Uploaded ${release.fileName} (${release.fileSizeBytes} bytes, SHA-256: ${release.sha256})`,
      performedBy: adminOperator,
      targetType: 'system',
      targetId: `v${release.versionName}`
    });

    return res.json({
      success: true,
      message: `Published MNG MUSIC v${release.versionName} APK successfully.`,
      release
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to publish APK release.' });
  }
});

// Admin: Remove currently hosted APK release
app.delete('/api/admin/app/release', requireAdminAuth, (req, res) => {
  try {
    const adminOperator = (req as any).adminUser?.username || 'admin';
    deleteCurrentApkRelease();
    broadcastAdminActivity({
      type: 'APK_RELEASE_REMOVED',
      title: 'Android APK Release Removed',
      description: 'Removed active APK release from server storage.',
      performedBy: adminOperator,
      targetType: 'system',
      targetId: 'apk'
    });
    return res.json({
      success: true,
      message: 'Active APK release removed from server storage.',
      release: getPublicApkRelease(getRequestOriginHint(req))
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to remove APK release.' });
  }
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
    app.use(
      express.static(distPath, {
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          const norm = filePath.replace(/\\/g, '/');
          if (norm.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (norm.endsWith('index.html') || norm.endsWith('sw.js') || norm.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (/\.(png|jpg|jpeg|webp|svg|ico|woff2)$/i.test(norm)) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
        }
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // CRITICAL BALANCE & FINANCIAL DATA SECURITY: Automated verification on every server start / reload
  try {
    const postReport = verifyPostDeployment();
    if (postReport.restoredFromBackup) {
      dbManager.reloadFromDisk();
      syncMemoryPointers();
      console.log('[DeployGuard] Reloaded in-memory database from restored verified snapshot.');
    }
    console.log(`[DeployGuard] Server start verification: ${postReport.status}. Protected ${postReport.currentMemberCount} members (${postReport.currentTotalEtb.toLocaleString()} ETB, $${postReport.currentTotalUsd.toFixed(2)} USDT).`);
  } catch (e) {
    console.error('[DeployGuard] Server start verification exception:', e);
  }

  // Schedule automatic daily compounding once per 24-hour UTC cycle
  if (process.env.AUTO_COMPOUND_ENABLED !== 'false') {
    const rawInterval = Number(process.env.AUTO_COMPOUND_INTERVAL_MS);
    const intervalMs = Number.isFinite(rawInterval) && rawInterval >= 60000 ? rawInterval : 5 * 60 * 1000;
    const autoCompoundTimer = setInterval(() => {
      try {
        const res = runAutomaticDailyCompounding('scheduled');
        if (!res.skipped && res.creditedCount > 0) {
          console.log(`[AutoCompound] Credited ${res.creditedCount} member(s) (+${res.totalCreditedEtb.toLocaleString()} ETB) for UTC ${res.utcDate}.`);
        }
      } catch (err) {
        console.error('[AutoCompound] Scheduled daily compounding error:', err);
      }
    }, intervalMs);
    if (typeof autoCompoundTimer.unref === 'function') {
      autoCompoundTimer.unref();
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MNG MUSIC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
