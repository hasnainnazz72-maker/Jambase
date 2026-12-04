import React, { useState } from 'react';
import {
  X,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  Copy,
  Check
} from 'lucide-react';
import { WithdrawalRequest, User, CurrencyCode } from '../../types';

interface WithdrawalHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  withdrawals: WithdrawalRequest[];
  user: User | null;
}

export const WithdrawalHistoryModal: React.FC<WithdrawalHistoryModalProps> = ({
  isOpen,
  onClose,
  withdrawals = []
}) => {
  const [filter, setFilter] = useState<'all' | 'Pending' | 'Completed' | 'Rejected'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const safeWithdrawals = withdrawals || [];
  const filtered = safeWithdrawals.filter(w => {
    const cur = (w.currency || 'USD').toUpperCase();
    if (currencyFilter !== 'ALL' && cur !== currencyFilter) return false;
    return filter === 'all' || w.status === filter || (filter === 'Completed' && w.status === 'Approved');
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="withdrawal-history-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#DC2626]/20 to-[#B91C1C]/10 border border-[#DC2626]/40 text-[#FDE047] flex items-center justify-center font-bold">
              <ArrowUpRight size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Withdrawal History</h2>
              <p className="text-[10px] text-neutral-400">USD & ETB Payouts, Fees & Statuses</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Currency Switch */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-neutral-900 rounded-xl border border-neutral-800 text-[11px] font-bold">
            {(['ALL', 'USD', 'ETB'] as const).map(c => (
              <button
                key={c}
                onClick={() => setCurrencyFilter(c)}
                className={`py-1 rounded-lg transition-colors ${
                  currencyFilter === c
                    ? c === 'ETB'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#DC2626] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {c === 'ALL' ? 'All Currencies' : c}
              </button>
            ))}
          </div>

          {/* Status Filter Chips */}
          <div className="flex items-center gap-1.5 p-1 bg-neutral-900 rounded-xl border border-neutral-800 text-xs font-semibold">
            {(['all', 'Pending', 'Completed', 'Rejected'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex-1 py-1.5 rounded-lg capitalize transition-colors ${
                  filter === f
                    ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold shadow-sm border border-[#E5A93C]/40'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 bg-neutral-900/40 rounded-2xl border border-neutral-800">
              No withdrawal records found.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((wd) => {
                const isPending = wd.status === 'Pending';
                const isCompleted = wd.status === 'Completed' || wd.status === 'Approved';
                const isRejected = wd.status === 'Rejected';
                const isEtb = (wd.currency || 'USD').toUpperCase() === 'ETB';
                const fmt = (n: number) =>
                  `${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

                return (
                  <div
                    key={wd.id}
                    className={`p-4 rounded-2xl bg-[#14161f] border space-y-2.5 text-xs ${
                      isEtb ? 'border-emerald-500/30' : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-extrabold text-sm ${isEtb ? 'text-emerald-300' : 'text-white'}`}>
                          {!isEtb && '$'}{fmt(wd.amount)} {isEtb ? 'ETB' : 'USDT'}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400">
                          {wd.bankName || wd.network || (isEtb ? 'ETB Bank' : 'USDT')}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 ${
                          isCompleted
                            ? 'bg-[#DC2626]/15 text-[#FDE047] border border-[#DC2626]/30'
                            : isPending
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-red-500/15 text-red-400 border border-red-500/30'
                        }`}
                      >
                        {isCompleted && <CheckCircle2 size={11} />}
                        {isPending && <Clock size={11} />}
                        {isRejected && <XCircle size={11} />}
                        {wd.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-neutral-400 pt-1 border-t border-neutral-800/80">
                      <div>
                        Fee: <strong className="text-neutral-200">{!isEtb && '$'}{fmt(wd.fee)} {isEtb ? 'ETB' : 'USDT'}</strong>
                      </div>
                      <div>
                        Net Payout: <strong className={`${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'} font-bold`}>{!isEtb && '$'}{fmt(wd.netAmount)} {isEtb ? 'ETB' : 'USDT'}</strong>
                      </div>
                    </div>

                    {isEtb && wd.payoutMethod === 'CRYPTO' && wd.usdEquivalentAmount !== undefined && (
                      <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-300">
                        Crypto USDT Equivalent: <strong>${wd.usdEquivalentAmount.toFixed(2)} USDT</strong> (@ {wd.conversionRateUsed || 125} ETB/USDT)
                      </div>
                    )}

                    <div className="p-2 rounded-xl bg-black/60 border border-neutral-800/80 flex items-center justify-between text-[10px] font-mono text-neutral-400">
                      <span className="truncate max-w-[240px]">Account: {wd.accountNumber || wd.walletAddress}</span>
                      <button
                        onClick={() => handleCopy(wd.accountNumber || wd.walletAddress || '', wd.id)}
                        className="text-neutral-400 hover:text-white shrink-0 ml-1"
                        title="Copy Account Number"
                      >
                        {copiedId === wd.id ? <Check size={11} className="text-[#E5A93C]" /> : <Copy size={11} />}
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-neutral-500">
                      <span>TXID: {wd.txId}</span>
                      <span>{new Date(wd.createdAt).toLocaleString()}</span>
                    </div>

                    {wd.rejectReason && (
                      <div className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-[10px]">
                        Reason: {wd.rejectReason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
