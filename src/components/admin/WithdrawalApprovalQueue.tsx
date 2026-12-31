import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Copy,
  Check,
  User,
  Mail,
  Phone,
  Hash,
  ShieldCheck,
  Filter,
  Search,
  RefreshCw,
  X,
  AlertTriangle,
  Building2,
  Banknote
} from 'lucide-react';
import { WithdrawalRequest } from '../../types';
import { api } from '../../services/api';

interface WithdrawalApprovalQueueProps {
  withdrawals: WithdrawalRequest[];
  onRefresh: () => void;
  onSetActionMsg: (msg: { text: string; isError?: boolean } | null) => void;
}

export const WithdrawalApprovalQueue: React.FC<WithdrawalApprovalQueueProps> = ({
  withdrawals,
  onRefresh,
  onSetActionMsg
}) => {
  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Completed' | 'Rejected'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Approve / Complete Confirmation Modal state
  const [selectedForApproval, setSelectedForApproval] = useState<WithdrawalRequest | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [processingAction, setProcessingAction] = useState(false);

  // Reject Modal state
  const [selectedForRejection, setSelectedForRejection] = useState<WithdrawalRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('Bank account verification failed / Security check required');
  const [rejectNotes, setRejectNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const actionLockRef = useRef(false);
  const feedbackTimerRef = useRef<number | null>(null);

  const showFeedback = (msg: { text: string; isError?: boolean }) => {
    setLocalFeedback(msg);
    onSetActionMsg(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setLocalFeedback(null);
      onSetActionMsg(null);
    }, 6000);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const isAnyModalOpen = Boolean(selectedForApproval || selectedForRejection);

  // Close with Escape and safely lock background page scroll while modal is open
  useEffect(() => {
    if (!isAnyModalOpen) return;

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'contain';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !actionLockRef.current) {
        setSelectedForApproval(null);
        setSelectedForRejection(null);
        setModalError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isAnyModalOpen]);

  // Show ETB local bank withdrawals (including legacy entries without explicit currency tag)
  const etbWithdrawals = withdrawals.filter(
    (wd) => (wd.currency || 'ETB').toUpperCase() === 'ETB' && wd.payoutMethod !== 'CRYPTO'
  );

  // Keep open modal synced with live list updates (e.g. SSE / polling)
  const activeApprovalWithdrawal = selectedForApproval
    ? etbWithdrawals.find((w) => w.id === selectedForApproval.id) || selectedForApproval
    : null;
  const activeRejectionWithdrawal = selectedForRejection
    ? etbWithdrawals.find((w) => w.id === selectedForRejection.id) || selectedForRejection
    : null;

  const closeAllModals = () => {
    if (actionLockRef.current) return;
    setSelectedForApproval(null);
    setSelectedForRejection(null);
    setModalError(null);
  };

  const openApprovalModal = (wd: WithdrawalRequest) => {
    if (actionLockRef.current) return;
    setModalError(null);
    setApprovalNotes('');
    setSelectedForRejection(null);
    setSelectedForApproval(wd);
  };

  const openRejectionModal = (wd: WithdrawalRequest) => {
    if (actionLockRef.current) return;
    setModalError(null);
    setRejectNotes('');
    setSelectedForApproval(null);
    setSelectedForRejection(wd);
  };

  const formatEtb = (amt: number) =>
    `${Number(amt || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  const handleCopy = (text: string, key: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey(null);
    }, 2000);
  };

  const handleConfirmApproval = async () => {
    if (!activeApprovalWithdrawal || actionLockRef.current) return;
    if (activeApprovalWithdrawal.status !== 'Pending') {
      const msg = `Withdrawal request #${activeApprovalWithdrawal.id} is already ${activeApprovalWithdrawal.status}. Duplicate approval blocked.`;
      setModalError(msg);
      showFeedback({ text: msg, isError: true });
      onRefresh();
      return;
    }

    actionLockRef.current = true;
    setProcessingAction(true);
    setModalError(null);
    const target = activeApprovalWithdrawal;
    try {
      await api.processWithdrawal(target.id, 'Approve', undefined, approvalNotes);
      showFeedback({
        text: `Withdrawal request #${target.id} (${formatEtb(target.amount)}) Approved and finalized once.`
      });
      setSelectedForApproval(null);
      setApprovalNotes('');
      setModalError(null);
      onRefresh();
    } catch (err: any) {
      const message = err?.message || 'Failed to approve withdrawal';
      setModalError(message);
      showFeedback({ text: message, isError: true });
      if (/duplicate|already been|not found/i.test(message)) {
        setSelectedForApproval(null);
        setModalError(null);
      }
      onRefresh();
    } finally {
      actionLockRef.current = false;
      setProcessingAction(false);
    }
  };

  const handleConfirmRejection = async () => {
    if (!activeRejectionWithdrawal || actionLockRef.current) return;
    if (activeRejectionWithdrawal.status !== 'Pending') {
      const msg = `Withdrawal request #${activeRejectionWithdrawal.id} is already ${activeRejectionWithdrawal.status}.`;
      setModalError(msg);
      showFeedback({ text: msg, isError: true });
      onRefresh();
      return;
    }

    actionLockRef.current = true;
    setProcessingAction(true);
    setModalError(null);
    const target = activeRejectionWithdrawal;
    try {
      await api.processWithdrawal(target.id, 'Reject', rejectReason, rejectNotes);
      showFeedback({
        text: `Withdrawal #${target.id} Rejected. Reserved funds (${formatEtb(target.amount)}) have been refunded to member's ETB wallet.`
      });
      setSelectedForRejection(null);
      setRejectReason('Bank account verification failed / Security check required');
      setRejectNotes('');
      setModalError(null);
      onRefresh();
    } catch (err: any) {
      const message = err?.message || 'Failed to reject withdrawal';
      setModalError(message);
      showFeedback({ text: message, isError: true });
      if (/duplicate|already been|not found/i.test(message)) {
        setSelectedForRejection(null);
        setModalError(null);
      }
      onRefresh();
    } finally {
      actionLockRef.current = false;
      setProcessingAction(false);
    }
  };

  const filteredWithdrawals = etbWithdrawals.filter((wd) => {
    const matchesStatus =
      filterStatus === 'All'
        ? true
        : filterStatus === 'Completed'
        ? wd.status === 'Completed' || wd.status === 'Approved'
        : wd.status === filterStatus;

    const query = searchQuery.toLowerCase().trim();
    if (!query) return matchesStatus;

    const matchesQuery =
      wd.id.toLowerCase().includes(query) ||
      wd.username.toLowerCase().includes(query) ||
      wd.userId.toLowerCase().includes(query) ||
      (wd.accountNumber && wd.accountNumber.toLowerCase().includes(query)) ||
      (wd.accountHolder && wd.accountHolder.toLowerCase().includes(query)) ||
      (wd.bankName && wd.bankName.toLowerCase().includes(query)) ||
      (wd.userEmail && wd.userEmail.toLowerCase().includes(query)) ||
      (wd.userPhone && wd.userPhone.toLowerCase().includes(query)) ||
      (wd.txId && wd.txId.toLowerCase().includes(query));

    return matchesStatus && matchesQuery;
  });

  const pendingCount = etbWithdrawals.filter((w) => w.status === 'Pending').length;
  const approvedCount = etbWithdrawals.filter((w) => w.status === 'Approved' || w.status === 'Completed').length;
  const rejectedCount = etbWithdrawals.filter((w) => w.status === 'Rejected').length;

  return (
    <div className="space-y-5">
      {localFeedback &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className={`fixed top-3 left-1/2 -translate-x-1/2 z-[10000] w-[calc(100%-1.5rem)] max-w-lg p-3.5 rounded-2xl border shadow-2xl text-xs font-bold flex items-center justify-between gap-3 ${
              localFeedback.isError
                ? 'bg-red-950 border-red-500 text-red-100'
                : 'bg-emerald-950 border-emerald-500 text-emerald-100'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {localFeedback.isError ? <XCircle size={16} className="shrink-0" /> : <CheckCircle2 size={16} className="shrink-0" />}
              <span className="break-words">{localFeedback.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setLocalFeedback(null)}
              className="text-current opacity-80 hover:opacity-100 p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X size={15} />
            </button>
          </div>,
          document.body
        )}
      {localFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            localFeedback.isError
              ? 'bg-red-950/70 border-red-500/50 text-red-200'
              : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {localFeedback.isError ? <XCircle size={15} className="shrink-0" /> : <CheckCircle2 size={15} className="shrink-0" />}
            <span className="break-words">{localFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setLocalFeedback(null)}
            className="text-current opacity-75 hover:opacity-100 p-1 shrink-0 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0c0f16] p-4 sm:p-5 rounded-2xl border border-[#d8b268]/20 shadow-md">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black text-white tracking-wide">ETB LOCAL BANK WITHDRAWALS</h2>
            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-mono font-bold">
              {pendingCount} PENDING
            </span>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Verify Ethiopian local bank account details, audit platform fees, and finalize or refund ETB payouts.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="px-3 py-1.5 rounded-xl bg-black/60 border border-white/10 text-center">
            <span className="text-[10px] text-neutral-400 block font-medium">Total</span>
            <span className="text-xs font-black text-white font-mono">{etbWithdrawals.length}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-center">
            <span className="text-[10px] text-emerald-300 block font-medium">Completed</span>
            <span className="text-xs font-black text-emerald-400 font-mono">{approvedCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-red-950/40 border border-red-800/40 text-center">
            <span className="text-[10px] text-red-400 block font-medium">Rejected</span>
            <span className="text-xs font-black text-red-300 font-mono">{rejectedCount}</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-[#0c0f16]/70 p-3 rounded-2xl border border-white/10">
        <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
          <Filter size={14} className="text-neutral-400 mr-1 hidden sm:inline-block" />
          {(['All', 'Pending', 'Completed', 'Rejected'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                filterStatus === st
                  ? st === 'Pending'
                    ? 'bg-amber-400 text-black shadow-md shadow-amber-500/20'
                    : st === 'Completed'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : st === 'Rejected'
                    ? 'bg-red-500 text-white shadow-md shadow-red-500/20'
                    : 'bg-[#d8b268] text-black'
                  : 'bg-[#121621] text-neutral-400 hover:text-white border border-white/10'
              }`}
            >
              {st}
              {st === 'Pending' && pendingCount > 0 && ` (${pendingCount})`}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Search ID, member, bank, account #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-7 py-1.5 bg-[#07080b] border border-white/10 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white text-xs"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Withdrawal Cards Grid */}
      {filteredWithdrawals.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#0c0f16] border border-white/10 text-neutral-400 space-y-2">
          <Clock size={32} className="mx-auto text-neutral-600 mb-2" />
          <h3 className="text-sm font-bold text-neutral-200">No ETB Withdrawal Requests Found</h3>
          <p className="text-xs text-neutral-500">
            {searchQuery
              ? `No requests match "${searchQuery}". Try clearing your search query.`
              : `No ${filterStatus.toLowerCase()} ETB withdrawal requests currently in the queue.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredWithdrawals.map((wd) => {
            const isPending = wd.status === 'Pending';
            const isApproved = wd.status === 'Approved' || wd.status === 'Completed';
            const dateFormatted = new Date(wd.createdAt).toLocaleString('en-US', {
              year: 'numeric',
              month: 'short',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true
            });

            const userBalAtReq = wd.userBalanceAtRequest ?? wd.currentUserBalance ?? 0;
            const feeAmt = wd.fee ?? Number((wd.amount * 0.05).toFixed(2));
            const netAmt = wd.netAmount ?? Number((wd.amount - feeAmt).toFixed(2));
            const feePct = wd.amount > 0 ? Math.round((feeAmt / wd.amount) * 100) : 5;
            const accountNum = wd.accountNumber || wd.walletAddress || '';

            return (
              <div
                key={wd.id}
                className={`p-4 sm:p-5 rounded-2xl bg-[#0c0f16] border transition-all space-y-4 shadow-lg ${
                  isPending
                    ? 'border-amber-500/40 hover:border-amber-500/70 bg-gradient-to-b from-[#121621] to-[#0c0f16]'
                    : isApproved
                    ? 'border-emerald-500/30 hover:border-emerald-500/50'
                    : 'border-red-500/20 hover:border-red-500/40'
                }`}
              >
                {/* Header Row */}
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">REQUEST #</span>
                      <div className="flex items-center gap-1.5 bg-black/60 px-2.5 py-1 rounded-lg border border-white/10">
                        <span className="font-mono text-xs font-black text-[#f0d395]">{wd.id}</span>
                        <button
                          onClick={() => handleCopy(wd.id, `id-${wd.id}`)}
                          title="Copy Withdrawal ID"
                          className="text-neutral-400 hover:text-white transition-colors p-0.5"
                        >
                          {copiedKey === `id-${wd.id}` ? (
                            <Check size={13} className="text-emerald-400" />
                          ) : (
                            <Copy size={13} />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                      <Clock size={12} className="text-neutral-500" />
                      <span>{dateFormatted}</span>
                    </div>
                  </div>

                  <div className="text-right space-y-1">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black border bg-emerald-500/15 text-emerald-300 border-emerald-500/40">
                        ETB • LOCAL BANK
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                          isApproved
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : isPending
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                            : 'bg-red-500/20 text-red-300 border border-red-500/30'
                        }`}
                      >
                        {isApproved ? <CheckCircle2 size={12} /> : isPending ? <Clock size={12} /> : <XCircle size={12} />}
                        <span>{wd.status}</span>
                      </span>
                    </div>
                    <div className="text-lg font-black text-emerald-400 tracking-tight font-mono">
                      {formatEtb(wd.amount)}
                    </div>
                  </div>
                </div>

                {/* Member Profile Details */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-black/50 p-3 rounded-xl border border-white/5 text-xs font-mono">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-neutral-400 font-sans flex items-center gap-1">
                      <User size={10} className="text-[#d8b268]" /> Member Username
                    </span>
                    <span className="font-bold text-white truncate block">{wd.username}</span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[10px] text-neutral-400 font-sans flex items-center gap-1">
                      <Hash size={10} className="text-neutral-500" /> Member ID
                    </span>
                    <span className="text-neutral-300 truncate block font-mono">{wd.userId}</span>
                  </div>

                  <div className="space-y-0.5 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-neutral-400 font-sans flex items-center gap-1">
                      <Banknote size={10} className="text-emerald-400" /> ETB Avail.
                    </span>
                    <span className="font-bold block text-emerald-400">{formatEtb(userBalAtReq)}</span>
                  </div>

                  {wd.userEmail && (
                    <div className="space-y-0.5 col-span-2 sm:col-span-2">
                      <span className="text-[10px] text-neutral-400 font-sans flex items-center gap-1">
                        <Mail size={10} className="text-[#d8b268]" /> Member Email
                      </span>
                      <span className="text-neutral-300 truncate block">{wd.userEmail}</span>
                    </div>
                  )}

                  {wd.userPhone && (
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-neutral-400 font-sans flex items-center gap-1">
                        <Phone size={10} className="text-neutral-400" /> Contact Phone
                      </span>
                      <span className="text-neutral-300 truncate block">{wd.userPhone}</span>
                    </div>
                  )}
                </div>

                {/* Ethiopian Bank Account Destination */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-neutral-300 flex items-center gap-1.5">
                      <Building2 size={14} className="text-emerald-400" />
                      <span>Ethiopian Bank Account Destination</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {wd.bankName || 'Ethiopian Local Bank'}
                    </span>
                  </div>

                  <div className="bg-[#07080b] border border-emerald-500/25 hover:border-emerald-500/50 transition-colors p-3 rounded-xl">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-mono text-xs text-white font-semibold break-all leading-relaxed select-all">
                        <div className="text-[11px] text-emerald-300 mb-0.5">
                          Bank: {wd.bankName || 'Ethiopian Local Bank'}
                        </div>
                        {wd.accountHolder && (
                          <div className="text-[11px] text-[#f0d395] mb-0.5">
                            Holder: {wd.accountHolder}
                          </div>
                        )}
                        Account #: {accountNum || 'N/A'}
                      </div>

                      <button
                        onClick={() => handleCopy(accountNum, `acct-${wd.id}`)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 transition-all ${
                          copiedKey === `acct-${wd.id}`
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border border-white/10'
                        }`}
                        title="Copy bank account number"
                      >
                        {copiedKey === `acct-${wd.id}` ? (
                          <>
                            <Check size={13} />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} />
                            <span>Copy Account</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Financial Breakdown */}
                <div className="grid grid-cols-3 gap-2 bg-black/40 p-3 rounded-xl border border-white/5 text-xs">
                  <div>
                    <span className="text-[10px] text-neutral-400 block font-medium">Gross Amount</span>
                    <span className="font-mono font-bold text-white">{formatEtb(wd.amount)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block font-medium">Platform Fee ({feePct}%)</span>
                    <span className="font-mono font-bold text-red-400">-{formatEtb(feeAmt)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#f0d395] block font-bold">Net Bank Payout</span>
                    <span className="font-mono font-black text-sm text-emerald-400">{formatEtb(netAmt)}</span>
                  </div>
                </div>

                {/* Bank Reference */}
                {(wd.txId || wd.txHash) && (
                  <div className="p-2.5 rounded-xl bg-black/30 border border-white/5 text-[11px] font-mono flex items-center justify-between gap-2">
                    <div className="truncate flex items-center gap-1.5 text-neutral-400">
                      <Hash size={12} className="text-neutral-500 shrink-0" />
                      <span className="text-neutral-500">Ref:</span>
                      <span className="text-neutral-300 font-bold truncate">{wd.txId || wd.txHash}</span>
                    </div>
                    <button
                      onClick={() => handleCopy(wd.txId || wd.txHash || '', `tx-${wd.id}`)}
                      className="text-neutral-400 hover:text-white p-1 shrink-0"
                      title="Copy Reference"
                    >
                      {copiedKey === `tx-${wd.id}` ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    </button>
                  </div>
                )}

                {wd.rejectReason && (
                  <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-300 space-y-1">
                    <span className="font-bold flex items-center gap-1">
                      <AlertCircle size={13} /> Rejection Reason:
                    </span>
                    <p className="text-[11px] text-red-200">{wd.rejectReason}</p>
                    {wd.rejectedBy && (
                      <span className="text-[10px] text-neutral-400 block">Operator: {wd.rejectedBy}</span>
                    )}
                  </div>
                )}

                {wd.adminNotes && !wd.rejectReason && (
                  <div className="p-2.5 rounded-xl bg-[#121621] border border-white/10 text-[11px] text-neutral-400">
                    <strong className="text-neutral-300">Admin Audit Note:</strong> {wd.adminNotes}
                  </div>
                )}

                {/* Actions */}
                {isPending && (
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={(e) => {
                        e.stopPropagation();
                        openApprovalModal(wd);
                      }}
                      className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer touch-manipulation"
                    >
                      <CheckCircle2 size={15} />
                      <span>Approve</span>
                    </button>

                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={(e) => {
                        e.stopPropagation();
                        openRejectionModal(wd);
                      }}
                      className="min-h-[44px] py-2.5 px-4 rounded-xl bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 text-red-300 font-bold text-xs transition-colors flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer touch-manipulation"
                    >
                      <XCircle size={15} />
                      <span>Reject &amp; Refund</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVE CONFIRMATION MODAL (Portaled to body, z-[9999], fully scrollable on mobile & desktop) */}
      {activeApprovalWithdrawal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-withdrawal-title"
            onClick={closeAllModals}
            className="fixed inset-0 z-[9999] bg-black/85 mng-scroll-y flex items-center justify-center p-2.5 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#0c0f16] border border-emerald-500/40 rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl text-neutral-100 flex flex-col mng-modal-panel my-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 shrink-0 rounded-t-2xl sm:rounded-t-3xl bg-[#0c0f16]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <ShieldCheck size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 id="approve-withdrawal-title" className="text-sm sm:text-base font-extrabold text-white tracking-wide truncate">
                      Confirm Withdrawal Approval
                    </h3>
                    <p className="text-[11px] text-neutral-400 truncate">
                      Verify bank details before approving payout
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeAllModals}
                  disabled={processingAction}
                  aria-label="Close confirmation dialog"
                  className="w-9 h-9 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white flex items-center justify-center disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-4 sm:p-5 space-y-3.5 flex-1 min-h-0 mng-scroll-y">
                {activeApprovalWithdrawal.status !== 'Pending' && (
                  <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-500/50 text-xs text-amber-200 font-semibold flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      This withdrawal request is already <strong>{activeApprovalWithdrawal.status}</strong>. Duplicate approval is blocked.
                    </span>
                  </div>
                )}

                <div className="space-y-2.5 bg-black/60 p-3.5 sm:p-4 rounded-2xl border border-white/10 text-xs">
                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400">Withdrawal Request ID:</span>
                    <span className="font-mono font-bold text-[#f0d395] break-all text-right">{activeApprovalWithdrawal.id}</span>
                  </div>

                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400">Member:</span>
                    <span className="font-bold text-white text-right break-words">
                      {activeApprovalWithdrawal.username}{' '}
                      <span className="text-neutral-500 font-mono text-[10px]">({activeApprovalWithdrawal.userId})</span>
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400">Withdrawal Amount (Gross):</span>
                    <span className="font-mono font-bold text-white text-sm">{formatEtb(activeApprovalWithdrawal.amount)}</span>
                  </div>

                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400 shrink-0">Destination Bank:</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold font-mono text-[11px] border border-emerald-500/30 text-right">
                      {activeApprovalWithdrawal.bankName || 'Ethiopian Local Bank'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400">Account Holder:</span>
                    <span className="font-bold text-white text-right">
                      {activeApprovalWithdrawal.accountHolder || activeApprovalWithdrawal.username}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                    <span className="text-neutral-400">Platform Service Fee:</span>
                    <span className="font-mono font-bold text-red-400">
                      -{formatEtb(activeApprovalWithdrawal.fee ?? activeApprovalWithdrawal.amount * 0.05)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center pt-1 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/30 gap-2">
                    <span className="font-bold text-[#f0d395]">NET ETB PAYOUT:</span>
                    <span className="font-mono font-black text-emerald-400 text-base">
                      {formatEtb(activeApprovalWithdrawal.netAmount ?? activeApprovalWithdrawal.amount - (activeApprovalWithdrawal.fee ?? activeApprovalWithdrawal.amount * 0.05))}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <Building2 size={14} className="text-emerald-400 shrink-0" /> Destination Bank Account Number:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeApprovalWithdrawal.accountNumber || activeApprovalWithdrawal.walletAddress || '', 'modal-acct')}
                      className="text-xs text-neutral-300 hover:text-white flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'modal-acct' ? (
                        <span className="text-emerald-400 font-bold">Copied</span>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-black border-2 border-emerald-500/50 text-white font-mono text-sm break-all select-all font-semibold leading-relaxed">
                    {activeApprovalWithdrawal.accountNumber || activeApprovalWithdrawal.walletAddress}
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <label className="text-neutral-400 block font-semibold">Admin Verification Note (Optional):</label>
                  <input
                    type="text"
                    placeholder="e.g. Verified transfer via CBE mobile banking"
                    value={approvalNotes}
                    onChange={(e) => setApprovalNotes(e.target.value)}
                    className="w-full px-3 py-2.5 bg-black border border-white/10 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-300 flex items-start gap-2">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    Confirming finalizes the reserved deduction of <strong>{formatEtb(activeApprovalWithdrawal.amount)}</strong> <strong className="text-white">exactly once</strong> and updates this request status to <strong className="text-white">Approved</strong>.
                  </span>
                </div>
              </div>

              {/* Pinned Mobile/Desktop Action Bar */}
              <div className="px-4 sm:px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-[#0c0f16] shrink-0 rounded-b-2xl sm:rounded-b-3xl space-y-2.5">
                {modalError && (
                  <div role="alert" className="p-2.5 rounded-xl bg-red-950/80 border border-red-500/50 text-[11px] font-semibold text-red-200 flex items-start gap-2">
                    <XCircle size={14} className="shrink-0 mt-0.5" />
                    <span className="break-words">{modalError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleConfirmApproval}
                  disabled={processingAction || activeApprovalWithdrawal.status !== 'Pending'}
                  className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer touch-manipulation"
                >
                  {processingAction ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  <span>{processingAction ? 'Approving...' : 'Confirm Approve'}</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={closeAllModals}
                    disabled={processingAction}
                    className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
                  >
                    Cancel
                  </button>
                  {activeApprovalWithdrawal.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => openRejectionModal(activeApprovalWithdrawal)}
                      disabled={processingAction}
                      className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-red-950/70 hover:bg-red-900/80 border border-red-500/40 text-red-200 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer touch-manipulation"
                    >
                      <XCircle size={14} />
                      <span>Reject Instead</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* REJECT & REFUND MODAL (Portaled to body, z-[9999], fully scrollable on mobile & desktop) */}
      {activeRejectionWithdrawal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-withdrawal-title"
            onClick={closeAllModals}
            className="fixed inset-0 z-[9999] bg-black/85 mng-scroll-y flex items-center justify-center p-2.5 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#0c0f16] border border-red-500/40 rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl text-neutral-100 flex flex-col mng-modal-panel my-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 shrink-0 rounded-t-2xl sm:rounded-t-3xl bg-[#0c0f16]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                    <XCircle size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 id="reject-withdrawal-title" className="text-sm sm:text-base font-extrabold text-white tracking-wide truncate">
                      REJECT ETB WITHDRAWAL
                    </h3>
                    <p className="text-[11px] text-neutral-400 truncate">
                      Funds will be immediately refunded to member&apos;s ETB wallet
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeAllModals}
                  disabled={processingAction}
                  aria-label="Close rejection dialog"
                  className="w-9 h-9 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white flex items-center justify-center disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-4 sm:p-5 space-y-3.5 flex-1 min-h-0 mng-scroll-y">
                {activeRejectionWithdrawal.status !== 'Pending' && (
                  <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-500/50 text-xs text-amber-200 font-semibold flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      This withdrawal request is already <strong>{activeRejectionWithdrawal.status}</strong>.
                    </span>
                  </div>
                )}

                <div className="bg-black/50 p-3.5 rounded-xl border border-white/10 text-xs space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-400">Request:</span>
                    <span className="font-mono font-bold text-white break-all">#{activeRejectionWithdrawal.id}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-400">Member:</span>
                    <span className="font-bold text-white">{activeRejectionWithdrawal.username}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-400">Amount to Refund:</span>
                    <span className="font-mono font-black text-emerald-400 text-sm">
                      +{formatEtb(activeRejectionWithdrawal.amount)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <label className="text-neutral-300 block font-semibold">Rejection Reason (Visible to Member):</label>
                  <textarea
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="State clearly why this bank payout was rejected..."
                    className="w-full p-3 bg-black border border-white/10 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="space-y-1.5 text-xs">
                  <label className="text-neutral-400 block font-semibold">Internal Admin Note (Optional):</label>
                  <input
                    type="text"
                    placeholder="e.g. Member requested cancellation / Invalid bank account"
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                    className="w-full px-3 py-2.5 bg-black border border-white/10 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {/* Pinned Mobile/Desktop Action Bar */}
              <div className="px-4 sm:px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-[#0c0f16] shrink-0 rounded-b-2xl sm:rounded-b-3xl space-y-2.5">
                {modalError && (
                  <div role="alert" className="p-2.5 rounded-xl bg-red-950/80 border border-red-500/50 text-[11px] font-semibold text-red-200 flex items-start gap-2">
                    <XCircle size={14} className="shrink-0 mt-0.5" />
                    <span className="break-words">{modalError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleConfirmRejection}
                  disabled={processingAction || activeRejectionWithdrawal.status !== 'Pending'}
                  className="w-full min-h-[46px] py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-sm shadow-lg shadow-red-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer touch-manipulation"
                >
                  {processingAction ? <RefreshCw size={16} className="animate-spin" /> : <XCircle size={16} />}
                  <span>{processingAction ? 'Refunding...' : 'Confirm Rejection & Refund'}</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={closeAllModals}
                    disabled={processingAction}
                    className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
                  >
                    Cancel
                  </button>
                  {activeRejectionWithdrawal.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => openApprovalModal(activeRejectionWithdrawal)}
                      disabled={processingAction}
                      className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/40 text-emerald-200 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer touch-manipulation"
                    >
                      <CheckCircle2 size={14} />
                      <span>Approve Instead</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
