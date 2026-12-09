import React, { useState } from 'react';
import { X, FileText } from 'lucide-react';
import { Transaction, CurrencyCode } from '../../types';

interface TransactionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  initialCurrencyFilter?: 'ALL' | CurrencyCode;
}

export const TransactionHistoryModal: React.FC<TransactionHistoryModalProps> = ({
  isOpen,
  onClose,
  transactions = [],
  initialCurrencyFilter = 'ALL'
}) => {
  const [filter, setFilter] = useState<'all' | 'deposit' | 'withdrawal' | 'vip_profit' | 'task_commission' | 'team_commission' | 'task_reward'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>(initialCurrencyFilter);

  if (!isOpen) return null;

  const safeTransactions = transactions || [];
  const filtered = safeTransactions.filter(t => {
    const txCur = (t.currency || 'USD').toUpperCase();
    if (currencyFilter !== 'ALL' && txCur !== currencyFilter) return false;
    if (filter === 'all') return true;
    if (filter === 'vip_profit') return t.type === 'vip_profit' || t.category === 'vip_profit' || t.type === 'daily_income';
    if (filter === 'task_commission') return t.type === 'task_commission' || t.category === 'task_commission';
    if (filter === 'team_commission') return t.type === 'team_commission' || t.category === 'team_commission' || t.type === 'referral_commission';
    return t.type === filter || t.category === filter;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="transaction-history-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-neutral-800 border border-neutral-700 text-white flex items-center justify-center font-bold">
              <FileText size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Transaction History</h2>
              <p className="text-[10px] text-neutral-400">Independent USD & ETB Account Records</p>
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
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Currency Filter Switch */}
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

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-semibold scrollbar-none">
            {[
              { id: 'all', label: 'All' },
              { id: 'vip_profit', label: 'VIP Profit' },
              { id: 'task_commission', label: 'Task Commission' },
              { id: 'team_commission', label: 'Team Commission' },
              { id: 'deposit', label: 'Deposits' },
              { id: 'withdrawal', label: 'Withdrawals' },
              { id: 'task_reward', label: 'Rewards' }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors ${
                  filter === f.id
                    ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-[#FDE047] font-bold shadow border border-[#E5A93C]/30'
                    : 'bg-neutral-900 text-neutral-400 border border-neutral-800 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 bg-neutral-900/40 rounded-2xl border border-neutral-800">
              No transactions found.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((tx) => {
                const isTaskCommission = tx.type === 'task_commission' || tx.category === 'task_commission';
                const isCommission = isTaskCommission || tx.type === 'team_commission' || tx.category === 'team_commission' || tx.type === 'referral_commission';
                const isVipProfit = tx.type === 'vip_profit' || tx.category === 'vip_profit' || tx.type === 'daily_income';
                const isPositive = tx.type === 'deposit' || isVipProfit || tx.type === 'task_reward' || isCommission;
                const isEtb = (tx.currency || 'USD').toUpperCase() === 'ETB';
                const formattedAmount = `${Number(tx.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

                return (
                  <div
                    key={tx.id}
                    className={`p-3.5 rounded-2xl bg-[#14161f] border flex items-center justify-between gap-3 text-xs ${
                      isEtb
                        ? 'border-emerald-500/30'
                        : isCommission
                        ? 'border-amber-500/30'
                        : isVipProfit
                        ? 'border-[#E5A93C]/40'
                        : 'border-neutral-800'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-white truncate">{tx.title}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                            isEtb ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {isEtb ? 'ETB' : 'USD'}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase ${
                            tx.status === 'completed'
                              ? isCommission
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-[#DC2626]/20 text-[#E5A93C]'
                              : tx.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{tx.description}</p>
                      <div className="flex items-center justify-between text-[10px] text-neutral-500 mt-1 font-mono">
                        <span>ID: {tx.id}</span>
                        <span>{new Date(tx.createdAt).toLocaleString()}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-2">
                      <span
                        className={`text-sm font-extrabold font-mono whitespace-nowrap ${
                          isEtb
                            ? isPositive
                              ? 'text-emerald-400'
                              : 'text-neutral-200'
                            : isCommission
                            ? 'text-amber-400'
                            : isPositive
                            ? 'text-[#E5A93C]'
                            : 'text-neutral-200'
                        }`}
                      >
                        {isPositive ? '+' : '-'}{!isEtb && '$'}{formattedAmount} {isEtb ? 'ETB' : 'USDT'}
                      </span>
                    </div>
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
