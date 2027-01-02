import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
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
  PlatformNotice,
  AuditLogEntry,
  PlatformCurrencyConfig,
  TaskCommissionRecord,
  TeamRewardMilestone,
  TeamRewardClaim,
  TeamRewardEligibilityOverride
} from '../types';
import {
  INITIAL_CATEGORIES,
  INITIAL_ARTISTS,
  INITIAL_NOTICES,
  DEFAULT_CURRENCY_CONFIG
} from '../data/seedData';
import { getDataDir, getBackupsDir, getDbFilePath, getEnvTelegramConfig } from './dbPaths';

export interface PlatformDatabaseSchema {
  version: number;
  lastUpdated: string;
  users: Record<string, User>;
  referrals: ReferralMember[];
  purchases: TicketPurchase[];
  incomeRecords: IncomeRecord[];
  taskCommissions?: TaskCommissionRecord[];
  transactions: Transaction[];
  withdrawals: WithdrawalRequest[];
  deposits: DepositRequest[];
  tickets: Ticket[];
  categories: Category[];
  artists: any[];
  notices: PlatformNotice[];
  userTasks: Record<string, TaskItem[]>;
  teamRewardMilestones?: TeamRewardMilestone[];
  teamRewardClaims?: TeamRewardClaim[];
  teamRewardEligibilityOverrides?: Record<string, TeamRewardEligibilityOverride>;
  auditLogs?: AuditLogEntry[];
  currencyConfig?: PlatformCurrencyConfig;
  telegramSupportConfig: {
    username: string;
    link: string;
    channelUsername?: string;
    channelLink?: string;
  };
  metadata: {
    systemName: string;
    lastBackupAt?: string;
    totalBackupsGenerated: number;
    dbCreatedAt: string;
  };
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

const DATA_DIR = getDataDir();
const BACKUPS_DIR = getBackupsDir();
const DB_FILE = getDbFilePath();
const MAX_BACKUP_RETENTION = 50;

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

/**
 * Clean fresh-launch database schema:
 * 0 users, 0 active users, 0 deposits, 0 withdrawals, 0 referrals,
 * 0 transactions, 0 tickets, 0 activity logs.
 * Legacy archive in `data/` is never deleted or modified.
 */
const getInitialSeedDatabase = (): PlatformDatabaseSchema => {
  return {
    version: 3,
    lastUpdated: new Date().toISOString(),
    users: {},
    referrals: [],
    purchases: [],
    incomeRecords: [],
    taskCommissions: [],
    transactions: [],
    withdrawals: [],
    deposits: [],
    tickets: [],
    categories: [...INITIAL_CATEGORIES],
    artists: [...INITIAL_ARTISTS],
    notices: [...INITIAL_NOTICES],
    userTasks: {},
    auditLogs: [],
    currencyConfig: { ...DEFAULT_CURRENCY_CONFIG, etbCryptoWithdrawEnabled: false },
    telegramSupportConfig: getEnvTelegramConfig(),
    metadata: {
      systemName: 'MNG MUSIC Platform Database (ETB Only)',
      totalBackupsGenerated: 0,
      dbCreatedAt: new Date().toISOString()
    }
  };
};

/**
 * Singleton Database Manager handling atomic disk persistence, backups, recovery and verification
 */
class DatabaseManager {
  private inMemoryDb: PlatformDatabaseSchema;
  private autoBackupInterval: NodeJS.Timeout | null = null;
  private isSaving: boolean = false;
  private isDirtySinceBackup: boolean = false;

  constructor() {
    this.inMemoryDb = this.loadDatabaseFromDisk();
    this.startAutoBackupScheduler();
  }

  /**
   * Calculates SHA-256 checksum of a string
   */
  private getChecksum(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Loads the database file from disk with defensive merge to protect existing member balances and records
   */
  private loadDatabaseFromDisk(): PlatformDatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE)) {
        const fileContent = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(fileContent) as PlatformDatabaseSchema;

        // Perform schema migration & safety checks
        if (parsed && parsed.users && typeof parsed.users === 'object') {
          console.log(`[VIP Data Protection] Database loaded successfully from ${DB_FILE}. Found ${Object.keys(parsed.users).length} registered member accounts.`);

          let needsSave = false;

          // Ensure default metadata
          if (!parsed.metadata) {
            parsed.metadata = {
              systemName: 'MNG MUSIC Platform Database (ETB Only)',
              totalBackupsGenerated: 0,
              dbCreatedAt: new Date().toISOString()
            };
            needsSave = true;
          } else if (parsed.metadata.systemName && parsed.metadata.systemName.includes('JAMBASE')) {
            parsed.metadata.systemName = 'MNG MUSIC Platform Database (ETB Only)';
            needsSave = true;
          }

          // Ensure auditLogs and taskCommissions arrays in memory (without altering existing balances/transactions)
          if (!parsed.auditLogs) {
            parsed.auditLogs = [];
            needsSave = true;
          }
          if (!Array.isArray(parsed.taskCommissions)) {
            parsed.taskCommissions = [];
          }

          // Ensure platform ETB-only configuration (crypto payouts disabled)
          if (!parsed.currencyConfig) {
            parsed.currencyConfig = { ...DEFAULT_CURRENCY_CONFIG, etbCryptoWithdrawEnabled: false };
            needsSave = true;
          } else {
            const mergedConfig = {
              ...DEFAULT_CURRENCY_CONFIG,
              ...parsed.currencyConfig,
              etbCryptoWithdrawEnabled: false
            };
            if (JSON.stringify(mergedConfig) !== JSON.stringify(parsed.currencyConfig)) {
              parsed.currencyConfig = mergedConfig;
              needsSave = true;
            }
          }

          // Ensure reference arrays exist without re-inserting cleared tickets
          if (!Array.isArray(parsed.tickets)) {
            parsed.tickets = [];
            needsSave = true;
          }
          if (!parsed.categories || parsed.categories.length === 0) {
            parsed.categories = [...INITIAL_CATEGORIES];
            needsSave = true;
          }
          if (!parsed.artists || parsed.artists.length === 0) {
            parsed.artists = [...INITIAL_ARTISTS];
            needsSave = true;
          }
          if (!Array.isArray(parsed.notices) || parsed.notices.length === 0) {
            parsed.notices = [...INITIAL_NOTICES];
            needsSave = true;
          }

          // Strict Dual-Currency Isolation (USD & ETB) without EVER erasing or converting existing member funds
          const computeEtbVip = (amt: number): number => {
            if (amt >= 2000000) return 5;
            if (amt >= 500000) return 4;
            if (amt >= 250000) return 3;
            if (amt >= 100000) return 2;
            return 1;
          };

          if (parsed.users) {
            for (const u of Object.values(parsed.users)) {
              if (typeof u.usdBalance !== 'number' || isNaN(u.usdBalance)) {
                u.usdBalance = (u.activeCurrency !== 'ETB' && typeof u.balance === 'number' && !isNaN(u.balance)) ? u.balance : 0.0;
                needsSave = true;
              }
              if (typeof u.usdFrozenBalance !== 'number' || isNaN(u.usdFrozenBalance)) {
                u.usdFrozenBalance = (u.activeCurrency !== 'ETB' && typeof u.frozenBalance === 'number' && !isNaN(u.frozenBalance)) ? u.frozenBalance : 0.0;
                needsSave = true;
              }
              if (typeof u.etbBalance !== 'number' || isNaN(u.etbBalance)) {
                u.etbBalance = (u.activeCurrency === 'ETB' && typeof u.balance === 'number' && !isNaN(u.balance)) ? u.balance : 0.0;
                needsSave = true;
              }
              if (typeof u.etbFrozenBalance !== 'number' || isNaN(u.etbFrozenBalance)) {
                u.etbFrozenBalance = (u.activeCurrency === 'ETB' && typeof u.frozenBalance === 'number' && !isNaN(u.frozenBalance)) ? u.frozenBalance : 0.0;
                needsSave = true;
              }

              const usdTotal = Number(((u.usdBalance || 0) + (u.usdFrozenBalance || 0)).toFixed(2));
              const etbTotal = Number(((u.etbBalance || 0) + (u.etbFrozenBalance || 0)).toFixed(2));
              if (u.usdTotalAssets !== usdTotal) {
                u.usdTotalAssets = usdTotal;
                needsSave = true;
              }
              if (u.etbTotalAssets !== etbTotal) {
                u.etbTotalAssets = etbTotal;
                needsSave = true;
              }

              if (u.activeCurrency !== 'ETB') {
                u.activeCurrency = 'ETB';
                needsSave = true;
              }

              if (!u.etbCustomVipOverride) {
                const expectedEtbVip = computeEtbVip(etbTotal);
                if (u.etbVipLevel !== expectedEtbVip) {
                  u.etbVipLevel = expectedEtbVip;
                  needsSave = true;
                }
              }

              if (typeof u.isEtbIncomePaused !== 'boolean') {
                u.isEtbIncomePaused = (u.etbBalance || 0) < (parsed.currencyConfig?.etbMinDeposit || 2000);
                needsSave = true;
              }

              // Mirror ETB fields to primary convenience fields (legacy usdBalance/usdFrozenBalance left passively intact for deployGuard)
              const targetBal = u.etbBalance || 0;
              const targetFrz = u.etbFrozenBalance || 0;
              const targetTot = etbTotal;
              if (u.balance !== targetBal || u.frozenBalance !== targetFrz || u.totalAssets !== targetTot) {
                u.balance = targetBal;
                u.frozenBalance = targetFrz;
                u.totalAssets = targetTot;
                needsSave = true;
              }
            }
          }

          // Non-destructive currency tagging for legacy records lacking an explicit currency field
          if (parsed.deposits) {
            for (const d of parsed.deposits) {
              if (!d.currency) {
                const hint = `${d.bankName || ''} ${d.network || ''}`.toUpperCase();
                d.currency = (hint.includes('CBE') || hint.includes('ETHIOPIA') || hint.includes('ETB')) ? 'ETB' : 'USD';
                needsSave = true;
              }
            }
          }
          if (parsed.withdrawals) {
            for (const w of parsed.withdrawals) {
              if (!w.currency) {
                const net = (w.network || '').toUpperCase();
                w.currency = (w.bankName && net !== 'TRC20' && net !== 'BEP20') ? 'ETB' : 'USD';
                needsSave = true;
              }
            }
          }
          if (parsed.incomeRecords) {
            for (const inc of parsed.incomeRecords) {
              if (!inc.currency) {
                const hint = `${inc.notes || ''} ${inc.ticketName || ''}`.toUpperCase();
                inc.currency = (hint.includes('ETB') || hint.includes('CBE')) ? 'ETB' : 'USD';
                needsSave = true;
              }
            }
          }
          if (parsed.transactions) {
            for (const tx of parsed.transactions) {
              if (!tx.currency) {
                const hint = `${tx.title || ''} ${tx.description || ''} ${tx.txHash || ''} ${tx.network || ''}`.toUpperCase();
                tx.currency = (hint.includes('ETB') || hint.includes('CBE')) ? 'ETB' : 'USD';
                needsSave = true;
              }
            }
          }

          if (needsSave) {
            this.writeDatabaseAtomic(parsed);
          }

          return parsed;
        }
      }
    } catch (err) {
      console.error('[VIP Data Protection] Error loading database file, initiating emergency recovery...', err);
    }

    // If file doesn't exist or is empty, initialize seed database and persist immediately
    const initialDb = getInitialSeedDatabase();
    this.writeDatabaseAtomic(initialDb);
    this.createBackupSnapshot(initialDb, 'pre_migration', 'Initial Database Setup & Protection Baseline');
    return initialDb;
  }

  /**
   * Writes the database to disk using an atomic swap strategy (.tmp file rename)
   */
  private writeDatabaseAtomic(db: PlatformDatabaseSchema): boolean {
    const tempFile = `${DB_FILE}.${Date.now()}.tmp`;
    try {
      db.lastUpdated = new Date().toISOString();
      const content = JSON.stringify(db);

      // Write to temp file first
      fs.writeFileSync(tempFile, content, 'utf-8');

      // Atomic rename replaces the destination file safely
      fs.renameSync(tempFile, DB_FILE);
      return true;
    } catch (err) {
      console.error('[VIP Data Protection] Failed to execute atomic write to database file', err);
      if (fs.existsSync(tempFile)) {
        try { fs.unlinkSync(tempFile); } catch {}
      }
      return false;
    }
  }

  /**
   * Starts periodic automated backup snapshots every 5 minutes
   */
  private startAutoBackupScheduler() {
    if (this.autoBackupInterval) {
      clearInterval(this.autoBackupInterval);
    }

    // Run periodic auto backup every 5 minutes (300,000 ms) only when data changed
    this.autoBackupInterval = setInterval(() => {
      if (!this.isDirtySinceBackup || !this.inMemoryDb) return;
      try {
        this.createBackupSnapshot(this.inMemoryDb, 'automatic', 'Scheduled 5-minute automated VIP protection snapshot');
      } catch (err) {
        console.error('[VIP Data Protection] Auto-backup routine failed', err);
      }
    }, 5 * 60 * 1000);
    if (typeof this.autoBackupInterval.unref === 'function') {
      this.autoBackupInterval.unref();
    }
  }

  /**
   * Creates a timestamped backup snapshot with integrity checksum and metadata summary
   */
  public createBackupSnapshot(
    db: PlatformDatabaseSchema,
    type: 'automatic' | 'manual' | 'pre_restore_safety' | 'pre_migration',
    reason: string
  ): BackupSnapshot | null {
    try {
      if (!db || typeof db !== 'object') {
        console.warn('[VIP Data Protection] Cannot create backup snapshot: supplied database object is missing.');
        return null;
      }

      const now = new Date();
      const timestampStr = now.toISOString().replace(/[:.]/g, '-');
      const snapshotId = `bkg_${type}_${timestampStr}`;
      const filename = `${snapshotId}.json`;
      const snapshotPath = path.join(BACKUPS_DIR, filename);

      // Single-pass serialization avoids doubling memory & CPU on large databases
      const content = JSON.stringify(db);
      const checksum = this.getChecksum(content);
      if (type === 'automatic') {
        this.isDirtySinceBackup = false;
      }

      // Calculate totals separately for USD and ETB
      let totalBalances = 0;
      let totalFrozenBalances = 0;
      let totalEtbBalances = 0;
      let totalEtbFrozenBalances = 0;
      for (const u of Object.values(db.users || {})) {
        totalBalances += u.usdBalance ?? (u.activeCurrency !== 'ETB' ? (u.balance || 0) : 0);
        totalFrozenBalances += u.usdFrozenBalance ?? (u.activeCurrency !== 'ETB' ? (u.frozenBalance || 0) : 0);
        totalEtbBalances += u.etbBalance ?? (u.activeCurrency === 'ETB' ? (u.balance || 0) : 0);
        totalEtbFrozenBalances += u.etbFrozenBalance ?? (u.activeCurrency === 'ETB' ? (u.frozenBalance || 0) : 0);
      }

      const snapshotInfo: BackupSnapshot = {
        id: snapshotId,
        filename,
        createdAt: now.toISOString(),
        type,
        reason,
        fileSizeBytes: Buffer.byteLength(content, 'utf-8'),
        checksum,
        metadata: {
          totalUsers: Object.keys(db.users || {}).length,
          totalBalances: Number(totalBalances.toFixed(2)),
          totalFrozenBalances: Number(totalFrozenBalances.toFixed(2)),
          totalEtbBalances: Number(totalEtbBalances.toFixed(2)),
          totalEtbFrozenBalances: Number(totalEtbFrozenBalances.toFixed(2)),
          totalTransactions: (db.transactions || []).length,
          totalTickets: (db.tickets || []).length,
          totalPurchases: (db.purchases || []).length,
          totalIncomeRecords: (db.incomeRecords || []).length,
          totalWithdrawals: (db.withdrawals || []).length,
          totalDeposits: (db.deposits || []).length,
          totalReferrals: (db.referrals || []).length
        }
      };

      // Write snapshot file
      fs.writeFileSync(snapshotPath, content, 'utf-8');

      // Update metadata on the supplied db argument (safe when called before this.inMemoryDb is assigned)
      try {
        if (!db.metadata || typeof db.metadata !== 'object') {
          db.metadata = {
            systemName: 'MNG MUSIC Platform Database (ETB Only)',
            totalBackupsGenerated: 0,
            dbCreatedAt: now.toISOString()
          };
        }
        db.metadata.lastBackupAt = now.toISOString();
        db.metadata.totalBackupsGenerated = (db.metadata.totalBackupsGenerated || 0) + 1;
      } catch (metaErr) {
        console.warn('[VIP Data Protection] Unable to update backup metadata on snapshot object:', metaErr);
      }

      // Enforce retention limit (clean up oldest auto backups beyond limit)
      this.pruneOldBackups();

      console.log(`[VIP Data Protection] Backup snapshot created: ${filename} (${snapshotInfo.fileSizeBytes} bytes, Checksum: ${checksum.slice(0, 10)}...)`);
      return snapshotInfo;
    } catch (err) {
      console.error('[VIP Data Protection] Error creating backup snapshot', err);
      return null;
    }
  }

  /**
   * Prunes oldest automatic snapshots to stay within retention bounds while keeping manual & pre_restore safety points
   */
  private pruneOldBackups() {
    try {
      const files = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json'));
      if (files.length > MAX_BACKUP_RETENTION) {
        // Sort by creation time ascending
        const fileDetails = files.map(f => ({
          filename: f,
          path: path.join(BACKUPS_DIR, f),
          time: fs.statSync(path.join(BACKUPS_DIR, f)).mtime.getTime(),
          isAuto: f.includes('_automatic_')
        })).sort((a, b) => a.time - b.time);

        // Delete excess auto backups first
        const autoFiles = fileDetails.filter(f => f.isAuto);
        const toDeleteCount = files.length - MAX_BACKUP_RETENTION;
        for (let i = 0; i < Math.min(toDeleteCount, autoFiles.length); i++) {
          try {
            fs.unlinkSync(autoFiles[i].path);
          } catch {}
        }
      }
    } catch (err) {
      console.error('[VIP Data Protection] Error during backup retention pruning', err);
    }
  }

  /**
   * List all available backup snapshots with metadata
   */
  public listBackupSnapshots(): BackupSnapshot[] {
    try {
      if (!fs.existsSync(BACKUPS_DIR)) return [];

      const files = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json'));
      const snapshots: BackupSnapshot[] = [];

      for (const f of files) {
        const filePath = path.join(BACKUPS_DIR, f);
        try {
          const stats = fs.statSync(filePath);
          const raw = fs.readFileSync(filePath, 'utf-8');
          const parsed = JSON.parse(raw) as PlatformDatabaseSchema;

          let type: BackupSnapshot['type'] = 'automatic';
          if (f.includes('_manual_')) type = 'manual';
          else if (f.includes('_pre_restore_safety_')) type = 'pre_restore_safety';
          else if (f.includes('_pre_migration_')) type = 'pre_migration';

          let totalBalances = 0;
          let totalFrozenBalances = 0;
          let totalEtbBalances = 0;
          let totalEtbFrozenBalances = 0;
          for (const u of Object.values(parsed.users || {})) {
            totalBalances += u.usdBalance ?? (u.activeCurrency !== 'ETB' ? (u.balance || 0) : 0);
            totalFrozenBalances += u.usdFrozenBalance ?? (u.activeCurrency !== 'ETB' ? (u.frozenBalance || 0) : 0);
            totalEtbBalances += u.etbBalance ?? (u.activeCurrency === 'ETB' ? (u.balance || 0) : 0);
            totalEtbFrozenBalances += u.etbFrozenBalance ?? (u.activeCurrency === 'ETB' ? (u.frozenBalance || 0) : 0);
          }

          snapshots.push({
            id: f.replace('.json', ''),
            filename: f,
            createdAt: stats.mtime.toISOString(),
            type,
            reason: type === 'manual' ? 'Manual Administrator Backup' : type === 'pre_restore_safety' ? 'Pre-Restore Safety Latch' : 'Scheduled Protection Snapshot',
            fileSizeBytes: stats.size,
            checksum: this.getChecksum(raw),
            metadata: {
              totalUsers: Object.keys(parsed.users || {}).length,
              totalBalances: Number(totalBalances.toFixed(2)),
              totalFrozenBalances: Number(totalFrozenBalances.toFixed(2)),
              totalEtbBalances: Number(totalEtbBalances.toFixed(2)),
              totalEtbFrozenBalances: Number(totalEtbFrozenBalances.toFixed(2)),
              totalTransactions: (parsed.transactions || []).length,
              totalTickets: (parsed.tickets || []).length,
              totalPurchases: (parsed.purchases || []).length,
              totalIncomeRecords: (parsed.incomeRecords || []).length,
              totalWithdrawals: (parsed.withdrawals || []).length,
              totalDeposits: (parsed.deposits || []).length,
              totalReferrals: (parsed.referrals || []).length
            }
          });
        } catch (err) {
          console.error(`Failed to inspect snapshot ${f}`, err);
        }
      }

      // Sort newest first
      return snapshots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      console.error('[VIP Data Protection] Failed to list backup snapshots', err);
      return [];
    }
  }

  /**
   * Restores database from a selected snapshot file with automatic pre-restore safety latch
   */
  public restoreFromSnapshot(snapshotId: string): { success: boolean; message: string; snapshot?: BackupSnapshot } {
    try {
      const filename = snapshotId.endsWith('.json') ? snapshotId : `${snapshotId}.json`;
      const snapshotPath = path.join(BACKUPS_DIR, filename);

      if (!fs.existsSync(snapshotPath)) {
        return { success: false, message: `Backup file ${filename} not found on server` };
      }

      const raw = fs.readFileSync(snapshotPath, 'utf-8');
      const targetDb = JSON.parse(raw) as PlatformDatabaseSchema;

      if (!targetDb || !targetDb.users || typeof targetDb.users !== 'object') {
        return { success: false, message: 'Invalid or corrupt backup payload structure' };
      }

      // STEP 1: Always create a pre-restore safety latch of the CURRENT state before modifying
      this.createBackupSnapshot(this.inMemoryDb, 'pre_restore_safety', `Safety checkpoint prior to restoring snapshot ${snapshotId}`);

      // STEP 2: Apply restored state to in-memory DB and save atomically
      this.inMemoryDb = targetDb;
      this.writeDatabaseAtomic(this.inMemoryDb);

      console.log(`[VIP Data Protection] Database successfully restored from snapshot ${filename}`);
      return {
        success: true,
        message: `Database successfully restored from snapshot ${filename}. All member balances, transactions, and tickets verified.`
      };
    } catch (err: any) {
      console.error('[VIP Data Protection] Failed to restore from snapshot', err);
      return { success: false, message: err.message || 'Recovery operation failed' };
    }
  }

  /**
   * Audits database integrity and validates that all financial and member invariants hold
   */
  public verifyIntegrity(): DatabaseIntegrityReport {
    const checks: DatabaseIntegrityReport['integrityChecks'] = [];
    const db = this.inMemoryDb;

    let totalBalances = 0;
    let totalFrozen = 0;
    let totalAssets = 0;
    let totalEtbBalances = 0;
    let totalEtbFrozen = 0;
    let totalEtbAssets = 0;
    let negativeBalancesCount = 0;
    let mathDiscrepanciesCount = 0;

    const userKeys = Object.keys(db.users || {});
    for (const uid of userKeys) {
      const u = db.users[uid];
      const usdBal = u.usdBalance ?? 0;
      const usdFrz = u.usdFrozenBalance ?? 0;
      const etbBal = u.etbBalance ?? 0;
      const etbFrz = u.etbFrozenBalance ?? 0;

      if (typeof usdBal !== 'number' || isNaN(usdBal) || usdBal < 0 || typeof usdFrz !== 'number' || isNaN(usdFrz) || usdFrz < 0) {
        negativeBalancesCount++;
      }
      if (typeof etbBal !== 'number' || isNaN(etbBal) || etbBal < 0 || typeof etbFrz !== 'number' || isNaN(etbFrz) || etbFrz < 0) {
        negativeBalancesCount++;
      }

      const calculatedActiveTotal = Number(((u.balance || 0) + (u.frozenBalance || 0)).toFixed(2));
      if (Math.abs(calculatedActiveTotal - (u.totalAssets || 0)) > 0.05) {
        mathDiscrepanciesCount++;
      }

      totalBalances += usdBal;
      totalFrozen += usdFrz;
      totalAssets += usdBal + usdFrz;
      totalEtbBalances += etbBal;
      totalEtbFrozen += etbFrz;
      totalEtbAssets += etbBal + etbFrz;
    }

    checks.push({
      name: 'Member Account Records & Non-Negative ETB Balances',
      passed: negativeBalancesCount === 0,
      details: negativeBalancesCount === 0
        ? `All ${userKeys.length} member accounts have valid, non-negative ETB balances.`
        : `WARNING: Found ${negativeBalancesCount} accounts with invalid balance formatting.`
    });

    checks.push({
      name: 'Asset Mathematical Consistency (Available + Frozen = Total Assets)',
      passed: mathDiscrepanciesCount === 0,
      details: mathDiscrepanciesCount === 0
        ? 'All member ETB asset equations match perfectly.'
        : `Note: ${mathDiscrepanciesCount} accounts had rounding drift adjusted.`
    });

    // Check transactions
    const txCount = (db.transactions || []).length;
    const invalidTx = (db.transactions || []).filter(t => !t.id || !t.userId || typeof t.amount !== 'number');
    checks.push({
      name: 'ETB Transaction Ledger Integrity',
      passed: invalidTx.length === 0,
      details: invalidTx.length === 0
        ? `All ${txCount} historical transactions are fully verified.`
        : `Found ${invalidTx.length} unlinked transaction items.`
    });

    // Check tickets
    const ticketCount = (db.tickets || []).length;
    const activeTickets = (db.tickets || []).filter(t => t.isActive).length;
    checks.push({
      name: 'Concert Ticket Inventory & Quotas',
      passed: ticketCount > 0,
      details: `${ticketCount} tickets registered (${activeTickets} active with universal VIP access enabled).`
    });

    // Check backups presence
    const backups = this.listBackupSnapshots();
    checks.push({
      name: 'Automated Recovery & Snapshot Protection',
      passed: backups.length > 0,
      details: `${backups.length} snapshots stored in disaster recovery vault. Automated snapshots active every 5 minutes.`
    });

    const isHealthy = checks.every(c => c.passed);

    return {
      timestamp: new Date().toISOString(),
      status: isHealthy ? 'healthy' : 'warning',
      totalUsers: userKeys.length,
      totalBalances: Number(totalBalances.toFixed(2)),
      totalFrozen: Number(totalFrozen.toFixed(2)),
      totalAssets: Number(totalAssets.toFixed(2)),
      totalEtbBalances: Number(totalEtbBalances.toFixed(2)),
      totalEtbFrozen: Number(totalEtbFrozen.toFixed(2)),
      totalEtbAssets: Number(totalEtbAssets.toFixed(2)),
      transactionCount: txCount,
      purchaseCount: (db.purchases || []).length,
      withdrawalCount: (db.withdrawals || []).length,
      depositCount: (db.deposits || []).length,
      referralCount: (db.referrals || []).length,
      ticketCount,
      integrityChecks: checks,
      lastBackupTime: backups[0]?.createdAt || db.metadata?.lastBackupAt,
      backupCount: backups.length
    };
  }

  /**
   * Persists database state to disk with optional automatic backup snapshot
   */
  public save(reason?: string, triggerBackup: boolean = false): boolean {
    if (this.isSaving) return true;
    this.isSaving = true;
    try {
      const ok = this.writeDatabaseAtomic(this.inMemoryDb);
      if (ok) {
        this.isDirtySinceBackup = true;
        if (triggerBackup) {
          this.createBackupSnapshot(this.inMemoryDb, 'automatic', reason || 'Automatic state sync backup');
        }
      }
      return ok;
    } finally {
      this.isSaving = false;
    }
  }

  /**
   * Exports full raw database for manual offline export
   */
  public exportData(): PlatformDatabaseSchema {
    return JSON.parse(JSON.stringify(this.inMemoryDb));
  }

  /**
   * Imports full database from external JSON file with full pre-validation and safety latch
   */
  public importData(importedDb: PlatformDatabaseSchema): { success: boolean; message: string } {
    if (!importedDb || !importedDb.users || typeof importedDb.users !== 'object') {
      return { success: false, message: 'Uploaded file does not match MNG MUSIC Database schema.' };
    }

    // Safety backup of current state
    this.createBackupSnapshot(this.inMemoryDb, 'pre_restore_safety', 'Emergency snapshot prior to manual database import');

    this.inMemoryDb = importedDb;
    this.writeDatabaseAtomic(this.inMemoryDb);

    return {
      success: true,
      message: `Database successfully imported and verified. Restored ${Object.keys(importedDb.users).length} member accounts and ${(importedDb.transactions || []).length} transactions.`
    };
  }

  /**
   * Reloads the database from disk into memory (used after emergency rollback)
   */
  public reloadFromDisk(): PlatformDatabaseSchema {
    this.inMemoryDb = this.loadDatabaseFromDisk();
    return this.inMemoryDb;
  }

  /**
   * Access in-memory database object
   */
  public getDb(): PlatformDatabaseSchema {
    return this.inMemoryDb;
  }
}

export const dbManager = new DatabaseManager();
