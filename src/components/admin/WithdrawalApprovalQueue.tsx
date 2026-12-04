import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  DollarSign,
  Copy,
  Check,
  Wallet,
  User,
  Mail,
  Phone,
  Hash,
  ArrowUpRight,
  ShieldCheck,
  Filter,
  Search,
  RefreshCw,
  Info,
  X,
  AlertTriangle,
  Building2,
  Coins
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
  const [filterStatus, setFilterStatus] = useState<'All' | 'Pending' | 'Approved' | 'Completed' | 'Rejected'>('All');
  const [filterCurrency, setFilterCurrency] = useState<'ALL' | 'USD' | 'ETB'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Approve / Complete Confirmation Modal state
  const [selectedForApproval, setSelectedForApproval] = useState<WithdrawalRequest | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [processingAction, setProcessingAction] = useState(false);

  // Reject Modal state
  const [selectedForRejection, setSelectedForRejection] = useState<WithdrawalRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('Payment verification unconfirmed / Security check required');
  const [rejectNotes, setRejectNotes] = useState('');

  const isEtbWithdrawal = (wd: WithdrawalRequest) => wd.currency === 'ETB';
  const formatWdAmt = (amt: number, wd: WithdrawalRequest) =>
    isEtbWithdrawal(wd)
      ? `${amt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`
      : `$${amt.toFixed(2)} USDT`;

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
        text: `✓ Withdrawal #${selectedForApproval.id} for ${formatWdAmt(selectedForApproval.amount, selectedForApproval)} has been APPROVED and finalized!`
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
      const walletLabel = isEtbWithdrawal(selectedForRejection) ? 'ETB wallet' : 'USD wallet';
      onSetActionMsg({
        text: `Withdrawal #${selectedForRejection.id} rejected. Reserved funds (${formatWdAmt(selectedForRejection.amount, selectedForRejection)}) have been refunded to member's ${walletLabel}.`
      });
      setSelectedForRejection(null);
      setRejectReason('Payment verification unconfirmed / Security check required');
      setRejectNotes('');
      onRefresh();
      setTimeout(() => onSetActionMsg(null), 4000);
    } catch (err: any) {
      onSetActionMsg({ text: err.message || 'Failed to reject withdrawal', isError: true });
    } finally {
      setProcessingAction(false);
    }
  };

  // Filter and search logic
  const filteredWithdrawals = withdrawals.filter((wd) => {
    const wdCurrency = wd.currency === 'ETB' ? 'ETB' : 'USD';
    if (filterCurrency !== 'ALL' && wdCurrency !== filterCurrency) {
      return false;
    }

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
      (wd.walletAddress && wd.walletAddress.toLowerCase().includes(query)) ||
      (wd.accountNumber && wd.accountNumber.toLowerCase().includes(query)) ||
      (wd.accountHolder && wd.accountHolder.toLowerCase().includes(query)) ||
      (wd.bankName && wd.bankName.toLowerCase().includes(query)) ||
      (wd.userEmail && wd.userEmail.toLowerCase().includes(query)) ||
      (wd.userPhone && wd.userPhone.toLowerCase().includes(query)) ||
      (wd.txId && wd.txId.toLowerCase().includes(query)) ||
      (wd.txHash && wd.txHash.toLowerCase().includes(query));

    return matchesStatus && matchesQuery;
  });

  const pendingCount = withdrawals.filter((w) => w.status === 'Pending').length;
  const approvedCount = withdrawals.filter((w) => w.status === 'Approved' || w.status === 'Completed').length;
  const rejectedCount = withdrawals.filter((w) => w.status === 'Rejected').length;
  const etbPendingCount = withdrawals.filter((w) => w.currency === 'ETB' && w.status === 'Pending').length;
  const usdPendingCount = withdrawals.filter((w) => w.currency !== 'ETB' && w.status === 'Pending').length;

  return (
    <div className="space-y-5">
      {/* Header & Metric summary pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#11131a] p-4 sm:p-5 rounded-2xl border border-neutral-800/80 shadow-md">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black text-white tracking-wide">WITHDRAWAL APPROVAL QUEUE</h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-mono font-bold">
              {pendingCount} PENDING
            </span>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Real-time payout auditing, complete blockchain wallet verification, and balance management.
          </p>
        </div>

        {/* Quick summary numbers */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="px-3 py-1.5 rounded-xl bg-black/60 border border-neutral-800 text-center">
            <span className="text-[10px] text-neutral-400 block font-medium">Total Requests</span>
            <span className="text-xs font-black text-white font-mono">{withdrawals.length}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#DC2626]/20 border border-[#DC2626]/40 text-center">
            <span className="text-[10px] text-[#FDE047] block font-medium">Completed</span>
            <span className="text-xs font-black text-[#E5A93C] font-mono">{approvedCount}</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-red-950/40 border border-red-800/40 text-center">
            <span className="text-[10px] text-red-400 block font-medium">Rejected</span>
            <span className="text-xs font-black text-red-300 font-mono">{rejectedCount}</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-black/40 p-3 rounded-2xl border border-neutral-850">
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 p-1 rounded-xl">
            {([
              { id: 'ALL', label: 'All' },
              { id: 'USD', label: `USD (${usdPendingCount})` },
              { id: 'ETB', label: `ETB (${etbPendingCount})` }
            ] as const).map((cur) => (
              <button
                key={cur.id}
                onClick={() => setFilterCurrency(cur.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all ${
                  filterCurrency === cur.id
                    ? cur.id === 'ETB'
                      ? 'bg-emerald-500 text-slate-950'
                      : cur.id === 'USD'
                      ? 'bg-blue-500 text-white'
                      : 'bg-[#E5A93C] text-black'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {cur.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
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
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-[#FDE047] shadow-md shadow-[#DC2626]/20'
                      : st === 'Rejected'
                      ? 'bg-red-500 text-white shadow-md shadow-red-500/20'
                      : 'bg-white text-black'
                    : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                }`}
              >
                {st}
                {st === 'Pending' && pendingCount > 0 && ` (${pendingCount})`}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Search ID, member, bank, wallet..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#E5A93C]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white text-xs"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Withdrawal Cards Grid */}
      {filteredWithdrawals.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-neutral-900/30 border border-neutral-800 text-neutral-400 space-y-2">
          <Clock size={32} className="mx-auto text-neutral-600 mb-2" />
          <h3 className="text-sm font-bold text-neutral-200">No Withdrawal Requests Found</h3>
          <p className="text-xs text-neutral-500">
            {searchQuery
              ? `No requests match "${searchQuery}". Try clearing your search query.`
              : `No ${filterStatus.toLowerCase()} withdrawal requests currently in the queue.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredWithdrawals.map((wd) => {
            const isPending = wd.status === 'Pending';
            const isApproved = wd.status === 'Approved' || wd.status === 'Completed';
            const isRejected = wd.status === 'Rejected';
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

            return (
              <div
                key={wd.id}
                className={`p-4 sm:p-5 rounded-2xl bg-[#11131a] border transition-all space-y-4 shadow-lg ${
                  isPending
                    ? 'border-amber-500/40 hover:border-amber-500/70 bg-gradient-to-b from-[#161822] to-[#11131a]'
                    : isApproved
                    ? 'border-emerald-500/30 hover:border-emerald-500/50'
                    : 'border-red-500/20 hover:border-red-500/40'
                }`}
              >
                {/* Header Row: ID, Status Badge & Gross Amount */}
                <div className="flex items-start justify-between gap-3 border-b border-neutral-800/80 pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">REQUEST #</span>
                      <div className="flex items-center gap-1.5 bg-black/60 px-2.5 py-1 rounded-lg border border-neutral-800">
                        <span className="font-mono text-xs font-black text-amber-300">{wd.id}</span>
                        <button
                          onClick={() => handleCopy(wd.id, `id-${wd.id}`)}
                          title="Copy Withdrawal ID"
                          className="text-neutral-400 hover:text-white transition-colors p-0.5"
                        >
                          {copiedKey === `id-${wd.id}` ? (
                            <Check size={13} className="text-[#E5A93C]" />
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
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                          isEtbWithdrawal(wd)
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                        }`}
                      >
                        {isEtbWithdrawal(wd)
                          ? wd.payoutMethod === 'CRYPTO'
                            ? 'ETB → USDT PAYOUT'
                            : 'ETB • LOCAL BANK'
                          : 'USD • CRYPTO'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                          isApproved
                            ? 'bg-[#DC2626]/20 text-[#FDE047] border border-[#DC2626]/40'
                            : isPending
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                            : 'bg-red-500/20 text-red-300 border border-red-500/30'
                        }`}
                      >
                        {isApproved ? <CheckCircle2 size={12} /> : isPending ? <Clock size={12} /> : <XCircle size={12} />}
                        <span>{wd.status}</span>
                      </span>
                    </div>
                    <div className="text-lg font-black text-white tracking-tight font-mono">
                      {formatWdAmt(wd.amount, wd)}
                    </div>
                  </div>
                </div>

                {/* Member Profile Details Box */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-black/50 p-3 rounded-xl border border-neutral-850 text-xs font-mono">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-neutral-400 font-sans block flex items-center gap-1">
                      <User size={10} className="text-emerald-400" /> Member Username
                    </span>
                    <span className="font-bold text-white truncate block">{wd.username}</span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="text-[10px] text-neutral-400 font-sans block flex items-center gap-1">
                      <Hash size={10} className="text-neutral-500" /> Member ID
                    </span>
                    <span className="text-neutral-300 truncate block font-mono">{wd.userId}</span>
                  </div>

                  <div className="space-y-0.5 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-neutral-400 font-sans block flex items-center gap-1">
                      <DollarSign size={10} className="text-[#E5A93C]" /> {isEtbWithdrawal(wd) ? 'ETB Avail.' : 'USD Avail.'}
                    </span>
                    <span className={`font-bold block ${isEtbWithdrawal(wd) ? 'text-emerald-400' : 'text-[#E5A93C]'}`}>
                      {formatWdAmt(userBalAtReq, wd)}
                    </span>
                  </div>

                  {wd.userEmail && (
                    <div className="space-y-0.5 col-span-2 sm:col-span-2">
                      <span className="text-[10px] text-neutral-400 font-sans block flex items-center gap-1">
                        <Mail size={10} className="text-blue-400" /> Member Email
                      </span>
                      <span className="text-neutral-300 truncate block">{wd.userEmail}</span>
                    </div>
                  )}

                  {wd.userPhone && (
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-neutral-400 font-sans block flex items-center gap-1">
                        <Phone size={10} className="text-purple-400" /> Contact Phone
                      </span>
                      <span className="text-neutral-300 truncate block">{wd.userPhone}</span>
                    </div>
                  )}
                </div>

                {/* DESTINATION PAYOUT DETAILS (ETB Bank vs ETB Crypto USDT vs USD Crypto) */}
                {(() => {
                  const isBankPayout = isEtbWithdrawal(wd) && wd.payoutMethod !== 'CRYPTO';
                  const copyTarget = isBankPayout
                    ? (wd.accountNumber || wd.walletAddress || '')
                    : (wd.walletAddress || wd.accountNumber || '');

                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-neutral-300 flex items-center gap-1.5">
                          {isBankPayout ? (
                            <Building2 size={14} className="text-emerald-400" />
                          ) : (
                            <Coins size={14} className="text-[#E5A93C]" />
                          )}
                          <span>
                            {isBankPayout
                              ? 'Ethiopian Bank Account Destination'
                              : `Destination Crypto Address (${wd.network || 'USDT'})`}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-mono bg-[#DC2626]/20 text-[#FDE047] border border-[#DC2626]/30">
                          {isBankPayout
                            ? (wd.bankName || 'Ethiopian Local Bank')
                            : `USDT (${wd.network || 'TRC20'})`}
                        </span>
                      </div>

                      <div className="relative group bg-[#090b10] border border-[#DC2626]/30 hover:border-[#DC2626]/60 transition-colors p-3 rounded-xl space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-mono text-xs text-white font-semibold break-all leading-relaxed select-all">
                            {isBankPayout ? (
                              <>
                                <div className="text-[11px] text-emerald-300 mb-0.5">
                                  Bank: {wd.bankName || 'Ethiopian Bank'}
                                </div>
                                {wd.accountHolder && (
                                  <div className="text-[11px] text-amber-300 mb-0.5">
                                    Holder: {wd.accountHolder}
                                  </div>
                                )}
                                Account #: {wd.accountNumber || wd.walletAddress}
                              </>
                            ) : (
                              <>
                                {wd.accountHolder && wd.accountHolder !== 'Crypto Payout' && (
                                  <div className="text-[11px] text-amber-300 mb-0.5">Holder: {wd.accountHolder}</div>
                                )}
                                Wallet ({wd.network || 'TRC20'}): {wd.walletAddress || wd.accountNumber}
                              </>
                            )}
                          </div>

                          <button
                            onClick={() => handleCopy(copyTarget, `wallet-${wd.id}`)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 transition-all ${
                              copiedKey === `wallet-${wd.id}`
                                ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-[#FDE047] shadow-md shadow-[#DC2626]/30 border border-[#E5A93C]/30'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border border-neutral-700'
                            }`}
                            title="Copy destination account or wallet"
                          >
                            {copiedKey === `wallet-${wd.id}` ? (
                              <>
                                <Check size={13} />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy size={13} />
                                <span>{isBankPayout ? 'Copy Account' : 'Copy Address'}</span>
                              </>
                            )}
                          </button>
                        </div>

                        {isEtbWithdrawal(wd) && wd.payoutMethod === 'CRYPTO' && wd.usdEquivalentAmount !== undefined && (
                          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono flex items-center justify-between text-amber-200">
                            <span>USDT Payout Conversion (1 USDT = {wd.conversionRateUsed || 125} ETB):</span>
                            <strong className="text-[#FDE047] text-xs">${wd.usdEquivalentAmount.toFixed(2)} USDT</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Financial Calculation Breakdown (Gross Amount, Fee, Net Payout) */}
                {(() => {
                  const feeAmt = wd.fee ?? Number((wd.amount * 0.05).toFixed(2));
                  const netAmt = wd.netAmount ?? Number((wd.amount - feeAmt).toFixed(2));
                  const feePct = wd.amount > 0 ? Math.round((feeAmt / wd.amount) * 100) : 5;
                  return (
                    <div className="grid grid-cols-3 gap-2 bg-black/40 p-3 rounded-xl border border-neutral-850 text-xs">
                      <div>
                        <span className="text-[10px] text-neutral-400 block font-medium">Gross Amount</span>
                        <span className="font-mono font-bold text-white">{formatWdAmt(wd.amount, wd)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 block font-medium">Platform Fee ({feePct}%)</span>
                        <span className="font-mono font-bold text-red-400">-{formatWdAmt(feeAmt, wd)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#FDE047] block font-bold">
                          {isEtbWithdrawal(wd) && wd.payoutMethod === 'CRYPTO' ? 'Net (ETB / USDT)' : 'Net Member Payout'}
                        </span>
                        <span className={`font-mono font-black text-sm ${isEtbWithdrawal(wd) ? 'text-emerald-400' : 'text-[#E5A93C]'}`}>
                          {formatWdAmt(netAmt, wd)}
                        </span>
                        {isEtbWithdrawal(wd) && wd.payoutMethod === 'CRYPTO' && wd.usdEquivalentAmount !== undefined && (
                          <span className="block text-[10px] font-mono font-bold text-amber-300">
                            Send: ${wd.usdEquivalentAmount.toFixed(2)} USDT
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Transaction / Reference / Hash ID if available */}
                {(wd.txId || wd.txHash) && (
                  <div className="p-2.5 rounded-xl bg-black/30 border border-neutral-850 text-[11px] font-mono flex items-center justify-between gap-2">
                    <div className="truncate flex items-center gap-1.5 text-neutral-400">
                      <Hash size={12} className="text-neutral-500 shrink-0" />
                      <span className="text-neutral-500">TxRef:</span>
                      <span className="text-neutral-300 font-bold truncate">{wd.txId || wd.txHash}</span>
                    </div>

                    <button
                      onClick={() => handleCopy(wd.txId || wd.txHash || '', `tx-${wd.id}`)}
                      className="text-neutral-400 hover:text-white p-1 shrink-0"
                      title="Copy Transaction Reference"
                    >
                      {copiedKey === `tx-${wd.id}` ? (
                        <Check size={12} className="text-[#E5A93C]" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  </div>
                )}

                {/* Rejection / Note display if processed */}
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
                  <div className="p-2.5 rounded-xl bg-neutral-900/60 border border-neutral-800 text-[11px] text-neutral-400">
                    <strong className="text-neutral-300">Admin Audit Note:</strong> {wd.adminNotes}
                  </div>
                )}

                {/* ACTION BUTTONS (For Pending Requests) */}
                {isPending && (
                  <div className="flex items-center gap-2 pt-2 border-t border-neutral-800">
                    <button
                      onClick={() => setSelectedForApproval(wd)}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] hover:from-[#EF4444] hover:to-[#DC2626] text-white font-extrabold text-xs shadow-md shadow-[#DC2626]/20 transition-all flex items-center justify-center gap-1.5 active:scale-98 border border-[#E5A93C]/40"
                    >
                      <CheckCircle2 size={15} />
                      <span>Review & Approve Payout</span>
                    </button>

                    <button
                      onClick={() => setSelectedForRejection(wd)}
                      className="py-2.5 px-4 rounded-xl bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 text-red-300 font-bold text-xs transition-colors flex items-center gap-1"
                    >
                      <XCircle size={14} />
                      <span>Reject & Refund</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* APPROVE & COMPLETE CONFIRMATION MODAL (Strict Audit & Complete Details) */}
      {/* ========================================================================= */}
      {selectedForApproval && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#11131a] border border-[#DC2626]/40 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl shadow-red-950/50 space-y-5 text-neutral-100 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#DC2626]/20 border border-[#DC2626]/40 flex items-center justify-center text-[#FDE047]">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white tracking-wide">CONFIRM WITHDRAWAL PAYOUT</h3>
                  <p className="text-[11px] text-neutral-400">
                    {isEtbWithdrawal(selectedForApproval) && selectedForApproval.payoutMethod !== 'CRYPTO'
                      ? 'Verify Ethiopian bank account details before dispatching ETB funds'
                      : 'Verify destination crypto network and address before dispatching USDT funds'}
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

            {/* Comprehensive Detail Summary Card */}
            <div className="space-y-3 bg-black/60 p-4 rounded-2xl border border-neutral-800 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Withdrawal Request ID:</span>
                <span className="font-mono font-bold text-amber-300">{selectedForApproval.id}</span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Member:</span>
                <span className="font-bold text-white">
                  {selectedForApproval.username}{' '}
                  <span className="text-neutral-500 font-mono text-[10px]">({selectedForApproval.userId})</span>
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Withdrawal Amount (Gross):</span>
                <span className="font-mono font-bold text-white text-sm">{formatWdAmt(selectedForApproval.amount, selectedForApproval)}</span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Channel / Method:</span>
                <span className="px-2 py-0.5 rounded bg-[#DC2626]/20 text-[#FDE047] font-bold font-mono text-[11px] border border-[#DC2626]/30">
                  {isEtbWithdrawal(selectedForApproval)
                    ? selectedForApproval.payoutMethod === 'CRYPTO'
                      ? `ETB → Crypto USDT (${selectedForApproval.network || 'TRC20'})`
                      : `Ethiopian Bank (${selectedForApproval.bankName || 'CBE'})`
                    : (selectedForApproval.network ? `USDT (${selectedForApproval.network})` : (selectedForApproval.bankName || 'USDT TRC20/BEP20'))}
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Account Holder:</span>
                <span className="font-bold text-white">
                  {selectedForApproval.accountHolder || selectedForApproval.username}
                </span>
              </div>

              <div className="flex justify-between items-center pb-2 border-b border-neutral-850">
                <span className="text-neutral-400">Platform Service Fee:</span>
                <span className="font-mono font-bold text-red-400">
                  -{formatWdAmt(selectedForApproval.fee ?? selectedForApproval.amount * 0.05, selectedForApproval)}
                </span>
              </div>

              <div className="flex justify-between items-center pt-1 bg-[#DC2626]/10 p-2.5 rounded-xl border border-[#DC2626]/30">
                <span className="font-bold text-[#FDE047]">NET MEMBER PAYOUT:</span>
                <div className="text-right">
                  <span className="font-mono font-black text-[#E5A93C] text-base block">
                    {formatWdAmt(selectedForApproval.netAmount ?? selectedForApproval.amount - (selectedForApproval.fee ?? selectedForApproval.amount * 0.05), selectedForApproval)}
                  </span>
                  {isEtbWithdrawal(selectedForApproval) && selectedForApproval.payoutMethod === 'CRYPTO' && selectedForApproval.usdEquivalentAmount !== undefined && (
                    <span className="font-mono text-xs text-emerald-300 font-bold">
                      Dispatch: ${selectedForApproval.usdEquivalentAmount.toFixed(2)} USDT (@ {selectedForApproval.conversionRateUsed || 125} ETB/USDT)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* FULL UNTRUNCATED WALLET / ACCOUNT NUMBER VERIFICATION */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  {isEtbWithdrawal(selectedForApproval) && selectedForApproval.payoutMethod !== 'CRYPTO' ? (
                    <>
                      <Building2 size={14} className="text-emerald-400" /> Destination Bank Account Number:
                    </>
                  ) : (
                    <>
                      <Coins size={14} className="text-[#E5A93C]" /> Destination Crypto Wallet Address:
                    </>
                  )}
                </span>
                <button
                  onClick={() => handleCopy(selectedForApproval.accountNumber || selectedForApproval.walletAddress || '', 'modal-wallet')}
                  className="text-xs text-neutral-400 hover:text-white flex items-center gap-1"
                >
                  {copiedKey === 'modal-wallet' ? (
                    <span className="text-[#E5A93C] font-bold">✓ Copied</span>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-black border-2 border-[#DC2626]/60 text-white font-mono text-sm break-all select-all font-semibold leading-relaxed">
                {selectedForApproval.payoutMethod === 'CRYPTO'
                  ? (selectedForApproval.walletAddress || selectedForApproval.accountNumber)
                  : (selectedForApproval.accountNumber || selectedForApproval.walletAddress)}
              </div>
            </div>

            {/* Admin Audit Operator Notes */}
            <div className="space-y-1.5 text-xs">
              <label className="text-neutral-400 block font-semibold">Admin Verification Note (Optional):</label>
              <input
                type="text"
                placeholder="e.g. Verified transfer via CBE mobile banking / blockchain TXID"
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                className="w-full px-3 py-2 bg-black border border-neutral-800 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            {/* Warning notice */}
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-300 flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
              <span>
                By confirming, the frozen balance of <strong>{formatWdAmt(selectedForApproval.amount, selectedForApproval)}</strong> will be finalized and marked as completed in the member&apos;s {isEtbWithdrawal(selectedForApproval) ? 'ETB' : 'USD'} ledger.
              </span>
            </div>

            {/* Modal Actions */}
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
                className="flex-2 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] hover:from-[#EF4444] hover:to-[#DC2626] text-white font-extrabold text-xs shadow-lg shadow-[#DC2626]/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 active:scale-98 border border-[#E5A93C]/40"
              >
                {processingAction ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                <span>{processingAction ? 'Processing Payout...' : 'Confirm & Complete Withdrawal'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* REJECT & REFUND MODAL */}
      {/* ========================================================================= */}
      {selectedForRejection && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#11131a] border border-red-500/40 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl shadow-red-950/50 space-y-4 text-neutral-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400">
                  <XCircle size={22} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white tracking-wide">REJECT WITHDRAWAL REQUEST</h3>
                  <p className="text-[11px] text-neutral-400">Funds will be immediately refunded to member&apos;s {isEtbWithdrawal(selectedForRejection) ? 'ETB' : 'USD'} Available Balance</p>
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

            <div className="bg-black/50 p-3.5 rounded-xl border border-neutral-850 text-xs space-y-1.5">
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
                  +{formatWdAmt(selectedForRejection.amount, selectedForRejection)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="text-neutral-300 block font-semibold">Rejection Reason (Visible to Member):</label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="State clearly why this payout was rejected..."
                className="w-full p-3 bg-black border border-neutral-800 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="text-neutral-400 block font-semibold">Internal Admin Note (Optional):</label>
              <input
                type="text"
                placeholder="e.g. Member requested cancellation / Invalid address"
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                className="w-full px-3 py-2 bg-black border border-neutral-800 rounded-xl text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-red-500"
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
                className="flex-2 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs shadow-lg shadow-red-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 active:scale-98"
              >
                {processingAction ? <RefreshCw size={15} className="animate-spin" /> : <XCircle size={15} />}
                <span>{processingAction ? 'Refunding...' : 'Confirm Rejection & Refund Funds'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
