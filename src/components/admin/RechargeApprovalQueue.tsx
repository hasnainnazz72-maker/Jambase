import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  User,
  Mail,
  Phone,
  Hash,
  ArrowDownLeft,
  ShieldCheck,
  Search,
  RefreshCw,
  Info,
  X,
  FileText,
  Building2
} from 'lucide-react';
import { DepositRequest } from '../../types';
import { api } from '../../services/api';

interface RechargeApprovalQueueProps {
  deposits: DepositRequest[];
  onRefresh: () => void;
  onSetActionMsg: (msg: { text: string; isError?: boolean } | null) => void;
}

export const RechargeApprovalQueue: React.FC<RechargeApprovalQueueProps> = ({
  deposits,
  onRefresh,
  onSetActionMsg
}) => {
  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Approve Confirmation Modal state
  const [selectedForApproval, setSelectedForApproval] = useState<DepositRequest | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [processingAction, setProcessingAction] = useState(false);

  // Reject Modal state
  const [selectedForRejection, setSelectedForRejection] = useState<DepositRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('Transaction reference not found in CBE bank records');
  const [rejectNotes, setRejectNotes] = useState('');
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
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !actionLockRef.current) {
        setSelectedForApproval(null);
        setSelectedForRejection(null);
      }
    };
    if (selectedForApproval || selectedForRejection) {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [selectedForApproval, selectedForRejection]);

  // Show ETB deposits (including legacy entries without explicit currency tag)
  const etbDeposits = deposits.filter((dep) => (dep.currency || 'ETB').toUpperCase() === 'ETB');

  const formatEtb = (amt: number) =>
    `${Number(amt || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey(null);
    }, 2000);
  };

  const handleConfirmApproval = async () => {
    if (!selectedForApproval || actionLockRef.current) return;
    if (selectedForApproval.status !== 'Pending') {
      showFeedback({
        text: `Recharge request #${selectedForApproval.id} is already ${selectedForApproval.status}.`,
        isError: true
      });
      setSelectedForApproval(null);
      onRefresh();
      return;
    }

    actionLockRef.current = true;
    setProcessingAction(true);
    const target = selectedForApproval;
    try {
      await api.processDeposit(target.id, 'Approve', undefined, approvalNotes);
      const formattedAmt = formatEtb(target.amount);
      showFeedback({
        text: `Recharge request #${target.id} (${formattedAmt}) Approved and credited once to ${target.username}'s ETB wallet.`
      });
      setSelectedForApproval(null);
      setApprovalNotes('');
      onRefresh();
    } catch (err: any) {
      const message = err?.message || 'Failed to approve deposit request';
      showFeedback({ text: message, isError: true });
      if (/duplicate|already been|already credited|not found/i.test(message)) {
        setSelectedForApproval(null);
      }
      onRefresh();
    } finally {
      actionLockRef.current = false;
      setProcessingAction(false);
    }
  };

  const handleConfirmRejection = async () => {
    if (!selectedForRejection || actionLockRef.current) return;
    actionLockRef.current = true;
    setProcessingAction(true);
    const target = selectedForRejection;
    try {
      await api.processDeposit(target.id, 'Reject', rejectReason, rejectNotes);
      showFeedback({
        text: `Deposit request #${target.id} has been Rejected. ETB balance was not credited.`
      });
      setSelectedForRejection(null);
      setRejectReason('Transaction reference not found in CBE bank records');
      setRejectNotes('');
      onRefresh();
    } catch (err: any) {
      showFeedback({ text: err?.message || 'Failed to reject deposit request', isError: true });
      onRefresh();
    } finally {
      actionLockRef.current = false;
      setProcessingAction(false);
    }
  };

  const filteredDeposits = etbDeposits.filter((dep) => {
    if (filterStatus !== 'All') {
      if (filterStatus === 'Approved') {
        if (dep.status !== 'Approved' && dep.status !== 'Completed') return false;
      } else if (dep.status !== filterStatus) {
        return false;
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchId = dep.id.toLowerCase().includes(q);
      const matchUser = dep.username.toLowerCase().includes(q);
      const matchUserId = dep.userId?.toLowerCase().includes(q);
      const matchTx = (dep.referenceNumber || dep.txHash || dep.txUid || '').toLowerCase().includes(q);
      const matchBank = (dep.bankName || dep.accountHolder || dep.accountNumber || '').toLowerCase().includes(q);
      return matchId || matchUser || matchUserId || matchTx || matchBank;
    }

    return true;
  });

  const pendingCount = etbDeposits.filter((d) => d.status === 'Pending').length;
  const approvedCount = etbDeposits.filter((d) => d.status === 'Approved' || d.status === 'Completed').length;
  const rejectedCount = etbDeposits.filter((d) => d.status === 'Rejected').length;

  return (
    <div className="space-y-4">
      {localFeedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            localFeedback.isError
              ? 'bg-red-950/70 border-red-500/50 text-red-200'
              : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {localFeedback.isError ? <XCircle size={15} className="shrink-0" /> : <CheckCircle2 size={15} className="shrink-0" />}
            <span>{localFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setLocalFeedback(null)}
            className="text-current opacity-75 hover:opacity-100 p-1"
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}
      {/* Header & Metrics Summary Bar */}
      <div className="bg-[#0c0f16] rounded-2xl border border-[#d8b268]/20 p-4 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center border border-emerald-500/40 text-emerald-300">
              <ArrowDownLeft size={18} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <span>CBE ETB Deposit Queue</span>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                    {pendingCount} PENDING
                  </span>
                )}
              </h2>
              <p className="text-xs text-neutral-400">
                Verify Commercial Bank of Ethiopia (CBE) deposit references &amp; payment slips before crediting member ETB wallets
              </p>
            </div>
          </div>

          <button
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-neutral-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors self-start sm:self-auto"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Status Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3">
          <button
            type="button"
            onClick={() => setFilterStatus('All')}
            className={`p-2.5 rounded-xl text-left cursor-pointer transition-all border ${
              filterStatus === 'All'
                ? 'bg-neutral-800/80 border-[#d8b268]/50 text-white'
                : 'bg-[#121621] border-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            <span className="text-[10px] uppercase tracking-wider font-semibold block">Total ETB Deposits</span>
            <span className="text-sm font-black text-white font-mono mt-0.5 block">{etbDeposits.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterStatus('Pending')}
            className={`p-2.5 rounded-xl text-left cursor-pointer transition-all border ${
              filterStatus === 'Pending'
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                : 'bg-[#121621] border-white/5 text-neutral-400 hover:text-amber-300'
            }`}
          >
            <span className="text-[10px] uppercase tracking-wider font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
              Pending Review
            </span>
            <span className="text-sm font-black text-amber-400 font-mono mt-0.5 block">{pendingCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterStatus('Approved')}
            className={`p-2.5 rounded-xl text-left cursor-pointer transition-all border ${
              filterStatus === 'Approved'
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                : 'bg-[#121621] border-white/5 text-neutral-400 hover:text-emerald-300'
            }`}
          >
            <span className="text-[10px] uppercase tracking-wider font-semibold block">Approved / Credited</span>
            <span className="text-sm font-black text-emerald-400 font-mono mt-0.5 block">{approvedCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterStatus('Rejected')}
            className={`p-2.5 rounded-xl text-left cursor-pointer transition-all border ${
              filterStatus === 'Rejected'
                ? 'bg-red-500/20 border-red-500/50 text-red-200'
                : 'bg-[#121621] border-white/5 text-neutral-400 hover:text-red-300'
            }`}
          >
            <span className="text-[10px] uppercase tracking-wider font-semibold block">Rejected</span>
            <span className="text-sm font-black text-red-400 font-mono mt-0.5 block">{rejectedCount}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 w-full lg:w-auto">
          {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 ${
                filterStatus === st
                  ? st === 'Pending'
                    ? 'bg-amber-400 text-black shadow-md shadow-amber-500/20'
                    : st === 'Approved'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : st === 'Rejected'
                    ? 'bg-red-500 text-white shadow-md shadow-red-500/20'
                    : 'bg-[#d8b268] text-black'
                  : 'bg-[#121621] text-neutral-400 hover:text-white border border-white/10'
              }`}
            >
              {st === 'Pending' ? `Pending (${pendingCount})` : st}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search member, ID, CBE reference..."
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-[#0c0f16] border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Deposit Requests List */}
      {filteredDeposits.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#0c0f16] border border-white/10 text-neutral-400 space-y-2">
          <Info size={28} className="mx-auto text-neutral-500" />
          <p className="text-xs font-semibold">
            {searchQuery
              ? `No ETB deposit records matching "${searchQuery}"`
              : `No ${filterStatus !== 'All' ? filterStatus.toLowerCase() : ''} CBE ETB deposit requests currently in the queue.`}
          </p>
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="px-3 py-1 rounded-lg bg-neutral-800 text-xs text-neutral-300 hover:text-white font-bold"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredDeposits.map((dep) => {
            const refDisplay = dep.referenceNumber || dep.txHash || dep.txUid || 'N/A';
            const isPending = dep.status === 'Pending';
            const isApproved = dep.status === 'Approved' || dep.status === 'Completed';
            const isRejected = dep.status === 'Rejected';

            return (
              <div
                key={dep.id}
                className={`p-4 rounded-2xl bg-[#0c0f16] border transition-all space-y-3 shadow-md ${
                  isPending
                    ? 'border-amber-500/40 bg-gradient-to-b from-amber-500/5 to-[#0c0f16]'
                    : isApproved
                    ? 'border-emerald-500/30'
                    : 'border-white/10 opacity-90'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-neutral-300 font-bold">{dep.id}</span>
                      <button
                        onClick={() => handleCopy(dep.id, `id-${dep.id}`)}
                        className="text-neutral-500 hover:text-neutral-300"
                        title="Copy Request ID"
                      >
                        {copiedKey === `id-${dep.id}` ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold flex items-center gap-1 ${
                          isApproved
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : isPending
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-red-500/20 text-red-300 border border-red-500/30'
                        }`}
                      >
                        {isPending && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />}
                        {dep.status}
                      </span>
                    </div>
                    <span className="text-[10px] text-neutral-500 font-mono block">
                      Submitted: {new Date(dep.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1.5 mb-0.5">
                      <span className="px-2 py-0.5 text-[10px] font-black rounded-md border bg-emerald-500/15 text-emerald-300 border-emerald-500/40">
                        ETB • CBE BANK
                      </span>
                    </div>
                    <span className="text-lg font-black text-emerald-400 font-mono block">
                      {formatEtb(dep.amount)}
                    </span>
                  </div>
                </div>

                {/* Member Profile & ETB Balance */}
                <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-neutral-200 min-w-0">
                      <User size={13} className="text-[#d8b268] shrink-0" />
                      <strong className="text-white text-xs truncate">{dep.username}</strong>
                      <span className="text-[10px] font-mono text-neutral-400 shrink-0">({dep.userId})</span>
                    </div>
                    <div className="text-[11px] font-mono shrink-0">
                      <span className="text-neutral-400">ETB Avail: </span>
                      <strong className="text-emerald-400">{formatEtb(dep.currentUserBalance ?? 0)}</strong>
                    </div>
                  </div>

                  {(dep.userEmail || dep.userPhone) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-400 pt-1 border-t border-white/5">
                      {dep.userEmail && (
                        <div className="flex items-center gap-1">
                          <Mail size={11} className="text-neutral-500" />
                          <span>{dep.userEmail}</span>
                        </div>
                      )}
                      {dep.userPhone && (
                        <div className="flex items-center gap-1">
                          <Phone size={11} className="text-neutral-500" />
                          <span>{dep.userPhone}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* CBE Bank Transfer Details */}
                <div className="p-3 rounded-xl bg-[#07080b] border border-white/10 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] pb-2 border-b border-white/5">
                    <div className="flex items-center gap-1.5">
                      <Building2 size={12} className="text-emerald-400 shrink-0" />
                      <div>
                        <span className="text-neutral-500">Bank: </span>
                        <strong className="text-emerald-300">{dep.bankName || 'Commercial Bank of Ethiopia (CBE)'}</strong>
                      </div>
                    </div>
                    <div>
                      <span className="text-neutral-500">Recipient: </span>
                      <strong className="text-white">{dep.accountHolder || 'Configured Bank Holder'}</strong>
                      {dep.accountNumber && <span className="font-mono text-neutral-400 ml-1">({dep.accountNumber})</span>}
                    </div>
                    {dep.depositDate && (
                      <div className="sm:col-span-2">
                        <span className="text-neutral-500">Submitted Deposit Date: </span>
                        <strong className="text-[#f0d395] font-mono">{dep.depositDate}</strong>
                      </div>
                    )}
                  </div>

                  {/* CBE Reference ID */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold flex items-center gap-1 text-[#f0d395]">
                        <Hash size={12} />
                        <span>CBE Reference / Transaction ID:</span>
                      </span>
                      <button
                        onClick={() => handleCopy(refDisplay, `tx-${dep.id}`)}
                        className="px-2 py-0.5 rounded bg-[#d8b268]/20 hover:bg-[#d8b268] text-[#f0d395] hover:text-black text-[10px] font-bold flex items-center gap-1 transition-colors"
                      >
                        {copiedKey === `tx-${dep.id}` ? <Check size={10} /> : <Copy size={10} />}
                        <span>{copiedKey === `tx-${dep.id}` ? 'Copied!' : 'Copy Reference'}</span>
                      </button>
                    </div>
                    <div className="p-2 rounded-lg bg-black border border-[#d8b268]/30 font-mono text-[11px] text-[#f0d395] break-all select-all font-bold">
                      {refDisplay}
                    </div>
                  </div>

                  {/* Payment Slip Receipt Preview */}
                  {dep.paymentSlipUrl && (
                    <div className="space-y-1 pt-1 border-t border-white/5">
                      <span className="font-bold text-[11px] flex items-center gap-1 text-emerald-300">
                        <FileText size={12} />
                        <span>Uploaded Payment Slip Receipt:</span>
                      </span>
                      <a
                        href={dep.paymentSlipUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-lg overflow-hidden border border-white/10 hover:border-emerald-400 transition-colors max-h-36 bg-black flex items-center justify-center p-1"
                      >
                        <img
                          src={dep.paymentSlipUrl}
                          alt="CBE Payment Slip Receipt"
                          className="max-h-32 object-contain"
                        />
                      </a>
                    </div>
                  )}
                </div>

                {/* Audit Outcome */}
                {isApproved && (
                  <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/25 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                      <ShieldCheck size={13} />
                      <span>Approved &amp; Credited to ETB Wallet</span>
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      Approved by <strong className="text-neutral-200">{dep.approvedBy || 'Admin'}</strong> on{' '}
                      {dep.processedAt ? new Date(dep.processedAt).toLocaleString() : 'Recent'}. Amount +{formatEtb(dep.amount)} added to member&apos;s ETB balance.
                    </p>
                  </div>
                )}

                {isRejected && (
                  <div className="p-2.5 rounded-xl bg-red-950/20 border border-red-500/20 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-red-400 font-bold">
                      <XCircle size={13} />
                      <span>Deposit Rejected</span>
                    </div>
                    <p className="text-[11px] text-red-300">
                      <strong>Reason:</strong> {dep.rejectReason || 'Payment unconfirmed'}
                    </p>
                  </div>
                )}

                {/* Action Buttons */}
                {isPending && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={() => {
                        setApprovalNotes('');
                        setSelectedForApproval(dep);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={processingAction}
                      onClick={() => setSelectedForRejection(dep)}
                      className="py-2.5 px-4 rounded-xl bg-red-950/60 hover:bg-red-900/80 border border-red-500/30 text-red-300 hover:text-white font-bold text-xs transition-colors flex items-center gap-1 disabled:opacity-50"
                    >
                      <XCircle size={14} />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVAL CONFIRMATION MODAL (mobile-safe scrollable body + pinned action bar) */}
      {selectedForApproval && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-deposit-title"
          onClick={() => {
            if (!processingAction) setSelectedForApproval(null);
          }}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0c0f16] border-t sm:border border-[#d8b268]/35 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2 text-white font-extrabold text-sm">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300 border border-emerald-500/40 shrink-0">
                  <ShieldCheck size={16} />
                </div>
                <span id="approve-deposit-title">Confirm Recharge Approval</span>
              </div>
              <button
                type="button"
                disabled={processingAction}
                onClick={() => setSelectedForApproval(null)}
                aria-label="Close confirmation dialog"
                className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <X size={15} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-2.5 text-xs font-mono">
                <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                  <span className="text-neutral-400 font-sans">Member Account:</span>
                  <strong className="text-white font-bold text-right truncate">{selectedForApproval.username} ({selectedForApproval.userId})</strong>
                </div>

                <div className="flex justify-between items-center gap-2 pb-2 border-b border-white/5">
                  <span className="text-neutral-400 font-sans">Channel:</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 text-right">
                    ETB — {selectedForApproval.bankName || 'Commercial Bank of Ethiopia (CBE)'}
                  </span>
                </div>

                {selectedForApproval.depositDate && (
                  <div className="flex justify-between items-center pb-2 border-b border-white/5">
                    <span className="text-neutral-400 font-sans">Deposit Date:</span>
                    <span className="text-[#f0d395] font-bold">{selectedForApproval.depositDate}</span>
                  </div>
                )}

                <div className="space-y-1 pb-2 border-b border-white/5">
                  <span className="text-neutral-400 font-sans block">Submitted CBE Reference Number:</span>
                  <div className="p-2 rounded-lg bg-black border border-white/10 text-[11px] text-[#f0d395] break-all select-all font-bold">
                    {selectedForApproval.referenceNumber || selectedForApproval.txHash || selectedForApproval.txUid || 'N/A'}
                  </div>
                </div>

                {selectedForApproval.paymentSlipUrl && (
                  <div className="space-y-1 pb-2 border-b border-white/5">
                    <span className="text-neutral-400 font-sans block">Uploaded Receipt Slip:</span>
                    <a
                      href={selectedForApproval.paymentSlipUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg overflow-hidden border border-white/10 max-h-40 bg-black flex items-center justify-center p-1"
                    >
                      <img
                        src={selectedForApproval.paymentSlipUrl}
                        alt="CBE Payment Slip"
                        className="max-h-36 object-contain"
                      />
                    </a>
                  </div>
                )}

                <div className="flex justify-between items-center pt-1">
                  <span className="font-bold text-neutral-300 font-sans">AMOUNT TO CREDIT:</span>
                  <span className="font-mono font-black text-lg text-emerald-400">
                    +{formatEtb(selectedForApproval.amount)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-neutral-300 flex items-start gap-2">
                <Info size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Approving will credit <strong className="text-white">+{formatEtb(selectedForApproval.amount)}</strong> into {selectedForApproval.username}&apos;s ETB wallet balance <strong className="text-emerald-300">exactly once</strong> and set the status to <strong className="text-white">Approved</strong>.
                </span>
              </div>

              <div>
                <label className="text-xs font-semibold text-neutral-400 mb-1 block">Admin Note (Optional)</label>
                <input
                  type="text"
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  placeholder="e.g. Verified CBE transfer slip and reference ID"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            {/* Pinned Mobile/Desktop Action Bar */}
            <div className="flex items-center gap-3 px-5 py-4 border-t border-white/10 bg-[#0c0f16] shrink-0">
              <button
                type="button"
                onClick={() => setSelectedForApproval(null)}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-xs transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmApproval}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {processingAction ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Approving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Confirm Approve</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECTION MODAL */}
      {selectedForRejection && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0c0f16] border border-red-500/30 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2 text-white font-extrabold text-sm">
                <div className="w-7 h-7 rounded-xl bg-red-500/20 flex items-center justify-center text-red-400 border border-red-500/40">
                  <XCircle size={16} />
                </div>
                <span>Reject ETB Deposit Request</span>
              </div>
              <button
                onClick={() => setSelectedForRejection(null)}
                className="w-7 h-7 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
              >
                <X size={14} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-400">Request ID:</span>
                <span className="font-mono text-white font-bold">{selectedForRejection.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Member:</span>
                <span className="text-white font-bold">{selectedForRejection.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Amount:</span>
                <span className="font-mono text-emerald-400 font-bold">{formatEtb(selectedForRejection.amount)}</span>
              </div>
              <div className="space-y-1 pt-1 border-t border-white/5">
                <span className="text-neutral-400">Submitted CBE Reference:</span>
                <div className="p-1.5 rounded bg-black font-mono text-[10px] text-neutral-300 break-all">
                  {selectedForRejection.referenceNumber || selectedForRejection.txHash || selectedForRejection.txUid || 'N/A'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-neutral-300 block">Rejection Reason (Visible to Admin &amp; Member)</label>
              <select
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
              >
                <option value="Transaction reference not found in CBE bank records">Transaction reference not found in CBE bank records</option>
                <option value="Deposit amount mismatch with bank transfer slip">Deposit amount mismatch with bank transfer slip</option>
                <option value="Payment slip receipt unreadable or invalid">Payment slip receipt unreadable or invalid</option>
                <option value="Duplicate deposit submission">Duplicate deposit submission</option>
                <option value="Payment verification unconfirmed / Invalid reference number">Payment verification unconfirmed / Invalid reference number</option>
                <option value="Other administrative discrepancy">Other administrative discrepancy</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-neutral-400 mb-1 block">Custom Notes (Optional)</label>
              <textarea
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                placeholder="Additional audit details..."
                rows={2}
                className="w-full px-3.5 py-2 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500 resize-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedForRejection(null)}
                disabled={processingAction}
                className="flex-1 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRejection}
                disabled={processingAction}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs shadow-lg shadow-red-600/20 transition-all flex items-center justify-center gap-1.5"
              >
                {processingAction ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <>
                    <XCircle size={14} />
                    <span>Reject Request</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
