import React, { useState } from 'react';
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

  // Show ETB local bank withdrawals exclusively
  const etbWithdrawals = withdrawals.filter((wd) => wd.currency === 'ETB' && wd.payoutMethod !== 'CRYPTO');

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
    if (!selectedForApproval) return;
    setProcessingAction(true);
    try {
      await api.processWithdrawal(selectedForApproval.id, 'Complete', undefined, approvalNotes);
      onSetActionMsg({
        text: `ETB withdrawal #${selectedForApproval.id} for ${formatEtb(selectedForApproval.amount)} has been APPROVED and finalized!`
      });
      setSelectedForApproval(null);
      setApprovalNotes('');
      onRefresh();
      setTimeout(() => onSetActionMsg(null), 4000);
    } catch (err: any) {
      onSetActionMsg({ text: err.message || 'Failed to approve withdrawal', isError: true });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleConfirmRejection = async () => {
    if (!selectedForRejection) return;
    setProcessingAction(true);
    try {
      await api.processWithdrawal(selectedForRejection.id, 'Reject', rejectReason, rejectNotes);
      onSetActionMsg({
        text: `Withdrawal #${selectedForRejection.id} rejected. Reserved funds (${formatEtb(selectedForRejection.amount)}) have been refunded to member's ETB wallet.`
      });
      setSelectedForRejection(null);
      setRejectReason('Bank account verification failed / Security check required');
      setRejectNotes('');
      onRefresh();
      setTimeout(() => onSetActionMsg(null), 4000);
    } catch (err: any) {
      onSetActionMsg({ text: err.message || 'Failed to reject withdrawal', isError: true });
    } finally {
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
                      onClick={() => setSelectedForApproval(wd)}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 size={15} />
                      <span>Review &amp; Approve Payout</span>
                    </button>

                    <button
                      onClick={() => setSelectedForRejection(wd)}
                      className="py-2.5 px-4 rounded-xl bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 text-red-300 font-bold text-xs transition-colors flex items-center gap-1"
                    >
                      <XCircle size={14} />
                      <span>Reject &amp; Refund</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVE & COMPLETE MODAL */}
      {selectedForApproval && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0c0f16] border border-emerald-500/40 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-5 text-neutral-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white tracking-wide">CONFIRM ETB BANK PAYOUT</h3>
                  <p className="text-[11px] text-neutral-400">
                    Verify Ethiopian bank account details before dispatching ETB funds
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedForApproval(null)}
                disabled={processingAction}
                className="p-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 bg-black/60 p-4 rounded-2xl border border-white/10 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Withdrawal Request ID:</span>
                <span className="font-mono font-bold text-[#f0d395]">{selectedForApproval.id}</span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Member:</span>
                <span className="font-bold text-white">
                  {selectedForApproval.username}{' '}
                  <span className="text-neutral-500 font-mono text-[10px]">({selectedForApproval.userId})</span>
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Withdrawal Amount (Gross):</span>
                <span className="font-mono font-bold text-white text-sm">{formatEtb(selectedForApproval.amount)}</span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Destination Bank:</span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold font-mono text-[11px] border border-emerald-500/30">
                  {selectedForApproval.bankName || 'Ethiopian Local Bank'}
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Account Holder:</span>
                <span className="font-bold text-white">
                  {selectedForApproval.accountHolder || selectedForApproval.username}
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-white/5">
                <span className="text-neutral-400">Platform Service Fee:</span>
                <span className="font-mono font-bold text-red-400">
                  -{formatEtb(selectedForApproval.fee ?? selectedForApproval.amount * 0.05)}
                </span>
              </div>

              <div className="flex justify-between items-center pt-1 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/30">
                <span className="font-bold text-[#f0d395]">NET ETB PAYOUT:</span>
                <span className="font-mono font-black text-emerald-400 text-base">
                  {formatEtb(selectedForApproval.netAmount ?? selectedForApproval.amount - (selectedForApproval.fee ?? selectedForApproval.amount * 0.05))}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Building2 size={14} className="text-emerald-400" /> Destination Bank Account Number:
                </span>
                <button
                  onClick={() => handleCopy(selectedForApproval.accountNumber || selectedForApproval.walletAddress || '', 'modal-acct')}
                  className="text-xs text-neutral-400 hover:text-white flex items-center gap-1"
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

              <div className="p-3.5 rounded-xl bg-black border-2 border-emerald-500/50 text-white font-mono text-sm break-all select-all font-semibold leading-relaxed">
                {selectedForApproval.accountNumber || selectedForApproval.walletAddress}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="text-neutral-400 block font-semibold">Admin Verification Note (Optional):</label>
              <input
                type="text"
                placeholder="e.g. Verified transfer via CBE mobile banking"
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                className="w-full px-3 py-2 bg-black border border-white/10 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-300 flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
              <span>
                By confirming, the frozen balance of <strong>{formatEtb(selectedForApproval.amount)}</strong> will be finalized and marked as completed in the member&apos;s ETB ledger.
              </span>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedForApproval(null)}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs transition-colors"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmApproval}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-slate-950 font-extrabold text-xs shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {processingAction ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                <span>{processingAction ? 'Processing Payout...' : 'Confirm & Complete Payout'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT & REFUND MODAL */}
      {selectedForRejection && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#0c0f16] border border-red-500/40 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 text-neutral-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400">
                  <XCircle size={22} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white tracking-wide">REJECT ETB WITHDRAWAL</h3>
                  <p className="text-[11px] text-neutral-400">Funds will be immediately refunded to member&apos;s ETB Available Balance</p>
                </div>
              </div>

              <button
                onClick={() => setSelectedForRejection(null)}
                disabled={processingAction}
                className="p-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-black/50 p-3.5 rounded-xl border border-white/10 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-neutral-400">Request:</span>
                <span className="font-mono font-bold text-white">#{selectedForRejection.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Member:</span>
                <span className="font-bold text-white">{selectedForRejection.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Amount to Refund:</span>
                <span className="font-mono font-black text-emerald-400 text-sm">
                  +{formatEtb(selectedForRejection.amount)}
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
                className="w-full px-3 py-2 bg-black border border-white/10 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedForRejection(null)}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs transition-colors"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmRejection}
                disabled={processingAction}
                className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs shadow-lg shadow-red-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {processingAction ? <RefreshCw size={15} className="animate-spin" /> : <XCircle size={15} />}
                <span>{processingAction ? 'Refunding...' : 'Confirm Rejection & Refund'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
