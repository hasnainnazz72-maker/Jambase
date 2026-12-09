import React, { useState } from 'react';
import { X, TrendingUp } from 'lucide-react';
import { IncomeRecord, User, CurrencyCode } from '../../types';

interface IncomeHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: IncomeRecord[];
  user: User | null;
}

export const IncomeHistoryModal: React.FC<IncomeHistoryModalProps> = ({
  isOpen,
  onClose,
  records = [],
  user
}) => {
  const [filter, setFilter] = useState<'all' | 'vip_profit' | 'task_commission' | 'team_commission'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<CurrencyCode>(
    user?.activeCurrency === 'ETB' ? 'ETB' : 'USD'
  );

  if (!isOpen) return null;

  const isEtb = currencyFilter === 'ETB';
  const safeRecords = (records || []).filter(
    r => (r.currency || 'USD').toUpperCase() === currencyFilter
  );

  const filtered = safeRecords.filter(r => {
    if (filter === 'all') return true;
    if (filter === 'vip_profit') return r.categoryType === 'vip_profit' || r.categoryType === 'ticket';
    if (filter === 'task_commission') return r.categoryType === 'task_commission';
    if (filter === 'team_commission') return r.categoryType === 'team_commission' || r.categoryType === 'task_commission';
    return true;
  });

  const vipProfitTotal = safeRecords
    .filter(r => r.categoryType === 'vip_profit' || r.categoryType === 'ticket')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const taskCommissionTotal = safeRecords
    .filter(r => r.categoryType === 'task_commission')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const teamCommissionTotal = safeRecords
    .filter(r => r.categoryType === 'team_commission' || r.categoryType === 'task_commission')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const displayTotalAssets = isEtb ? (user?.etbTotalAssets ?? (user?.etbBalance || 0)) : (user?.usdTotalAssets ?? user?.totalAssets ?? 0);
  const displayAvailable = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? user?.balance ?? 0);
  const displayDailyProfit = isEtb ? (user?.todayEtbProfit ?? 0) : (user?.todayUsdProfit ?? user?.todayVipProfit ?? 0);
  const displayTotalEarned = isEtb
    ? (user?.etbTotalEarnedIncome ?? vipProfitTotal + teamCommissionTotal)
    : (user?.usdTotalEarnedIncome ?? user?.totalEarnedIncome ?? vipProfitTotal + teamCommissionTotal);
  const displayTotalVipProfit = isEtb ? (user?.etbTotalVipProfit ?? vipProfitTotal) : (user?.usdTotalVipProfit ?? user?.totalVipProfit ?? vipProfitTotal);
  const displayTotalTaskComm = isEtb ? (user?.etbTotalTaskCommission ?? taskCommissionTotal) : (user?.usdTotalTaskCommission ?? user?.totalTaskCommission ?? taskCommissionTotal);
  const displayTotalTeamComm = isEtb ? (user?.etbTotalTeamCommission ?? teamCommissionTotal) : (user?.usdTotalTeamCommission ?? user?.totalTeamCommission ?? teamCommissionTotal);
  const displayVip = isEtb ? (user?.etbVipLevel ?? 1) : (user?.vipLevel ?? 1);

  const fmt = (val: number) => {
    const str = Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return isEtb ? `${str} ETB` : `$${str} USDT`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="income-history-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#DC2626]/20 to-[#B91C1C]/10 border border-[#DC2626]/40 text-[#FDE047] flex items-center justify-center font-bold">
              <TrendingUp size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Daily Profit & Income History</h2>
              <p className="text-[10px] text-neutral-400">Strict {currencyFilter} VIP Profits & Team Commissions</p>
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
          {/* Currency Selector */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-900 rounded-xl border border-neutral-800 text-xs font-black">
            <button
              type="button"
              onClick={() => setCurrencyFilter('USD')}
              className={`py-1.5 rounded-lg transition-colors ${!isEtb ? 'bg-[#DC2626] text-white' : 'text-neutral-400 hover:text-white'}`}
            >
              USD (USDT) Ledger
            </button>
            <button
              type="button"
              onClick={() => setCurrencyFilter('ETB')}
              className={`py-1.5 rounded-lg transition-colors ${isEtb ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'}`}
            >
              Ethiopian Birr (ETB) Ledger
            </button>
          </div>

          {/* Summary Box with Separate Totals */}
          <div className={`p-4 rounded-2xl border space-y-3 ${
            isEtb
              ? 'bg-gradient-to-br from-[#071f17] to-[#0b1312] border-emerald-500/40'
              : 'bg-gradient-to-br from-[#2a0808] to-[#12080a] border-[#DC2626]/40'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] text-neutral-400 block font-medium">
                  Accumulated {currencyFilter} Income
                </span>
                <span className={`text-2xl font-extrabold ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
                  {fmt(displayTotalEarned)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-neutral-400 block font-medium">Active Tier</span>
                <span className={`text-xs font-black px-2 py-0.5 rounded border ${
                  isEtb
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                    : 'bg-[#DC2626]/20 text-[#FDE047] border-[#DC2626]/30'
                }`}>
                  {isEtb ? `ETB VIP ${displayVip}` : `VIP ${displayVip}`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-800/80 text-xs">
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Total {currencyFilter} Investment:</span>
                <span className="font-extrabold text-white">{fmt(displayTotalAssets)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Available {currencyFilter} Balance:</span>
                <span className="font-extrabold text-white">{fmt(displayAvailable)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Today's {currencyFilter} Profit:</span>
                <span className={`font-extrabold ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
                  +{fmt(displayDailyProfit)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">VIP / Task Comm:</span>
                <span className="font-bold text-neutral-200 text-[10px] block">
                  {fmt(displayTotalVipProfit)} / {fmt(displayTotalTaskComm || displayTotalTeamComm)}
                </span>
              </div>
            </div>
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-semibold scrollbar-none">
            {[
              { id: 'all', label: 'All Ledgers' },
              { id: 'vip_profit', label: 'VIP Profit Yields' },
              { id: 'task_commission', label: 'Task Commissions' },
              { id: 'team_commission', label: 'Team Commissions' }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors ${
                  filter === f.id
                    ? isEtb
                      ? 'bg-emerald-600 text-white font-bold shadow-sm'
                      : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold shadow-sm border border-[#E5A93C]/40'
                    : 'bg-neutral-900 text-neutral-400 border border-neutral-800 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 bg-neutral-900/40 rounded-2xl border border-neutral-800">
              No {currencyFilter} income records found for this category.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((record) => {
                const isTaskComm = record.categoryType === 'task_commission';
                const isCommission = isTaskComm || record.categoryType === 'team_commission';
                const levelLetter = record.taskLevel || (record.commissionTier === 2 ? 'B' : record.commissionTier === 3 ? 'C' : 'A');
                return (
                  <div
                    key={record.id}
                    className={`p-4 rounded-2xl bg-[#14161f] border space-y-2.5 text-xs ${
                      isEtb ? 'border-emerald-500/30' : isCommission ? 'border-amber-500/30' : 'border-[#DC2626]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-white leading-tight">{record.ticketName}</h4>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                              isCommission
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-[#DC2626]/20 text-[#FDE047] border border-[#DC2626]/30'
                            }`}
                          >
                            {isTaskComm
                              ? `Level ${levelLetter} Task Comm`
                              : isCommission
                              ? `Tier ${record.commissionTier || 1} Rebate`
                              : `${currencyFilter} VIP ${record.vipLevel}`}
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-400 mt-0.5 block">
                          Rate: {(record.dailyRate * 100).toFixed(1)}% {isTaskComm ? 'Task Commission' : isCommission ? 'Rebate Dividend' : 'Daily Compound Rate'}
                        </span>
                      </div>
                      <span className={`text-base font-extrabold ${isEtb ? 'text-emerald-300' : isCommission ? 'text-amber-400' : 'text-[#E5A93C]'}`}>
                        +{fmt(record.incomeAmount)}
                      </span>
                    </div>

                    {record.notes && (
                      <p className="text-[11px] text-neutral-300 bg-black/30 p-2 rounded-xl border border-neutral-800/80">
                        {record.notes}
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-neutral-400 pt-2 border-t border-neutral-800/80">
                      <div>
                        Previous: <strong className="text-neutral-300">{fmt(record.previousBalance)}</strong>
                      </div>
                      <div>
                        New Balance: <strong className={isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}>{fmt(record.newBalance)}</strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-neutral-500 pt-1 border-t border-neutral-800/60 font-mono">
                      <span>TX: {record.transactionId}</span>
                      <span>{new Date(record.timestamp).toLocaleDateString()} {new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} UTC</span>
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
