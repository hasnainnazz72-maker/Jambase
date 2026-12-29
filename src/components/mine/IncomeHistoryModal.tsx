import React, { useState } from 'react';
import { X, TrendingUp } from 'lucide-react';
import { IncomeRecord, User } from '../../types';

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

  if (!isOpen) return null;

  const safeRecords = (records || []).filter((r) => (r.currency || 'ETB').toUpperCase() === 'ETB');

  const filtered = safeRecords.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'vip_profit') return r.categoryType === 'vip_profit' || r.categoryType === 'ticket';
    if (filter === 'task_commission') return r.categoryType === 'task_commission';
    if (filter === 'team_commission') return r.categoryType === 'team_commission' || r.categoryType === 'task_commission';
    return true;
  });

  const vipProfitTotal = safeRecords
    .filter((r) => r.categoryType === 'vip_profit' || r.categoryType === 'ticket')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const taskCommissionTotal = safeRecords
    .filter((r) => r.categoryType === 'task_commission')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const teamCommissionTotal = safeRecords
    .filter((r) => r.categoryType === 'team_commission' || r.categoryType === 'task_commission')
    .reduce((sum, r) => sum + (r.incomeAmount || 0), 0);

  const displayTotalAssets = user?.etbTotalAssets ?? (user?.etbBalance || 0);
  const displayAvailable = user?.etbBalance ?? 0;
  const displayDailyProfit = user?.todayEtbProfit ?? 0;
  const displayTotalEarned = user?.etbTotalEarnedIncome ?? vipProfitTotal + teamCommissionTotal;
  const displayTotalVipProfit = user?.etbTotalVipProfit ?? vipProfitTotal;
  const displayTotalTaskComm = user?.etbTotalTaskCommission ?? taskCommissionTotal;
  const displayTotalTeamComm = user?.etbTotalTeamCommission ?? teamCommissionTotal;
  const displayVip = user?.etbVipLevel ?? 1;

  const fmt = (val: number) =>
    `${Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="income-history-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center font-bold">
              <TrendingUp size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Daily Profit & Income History</h2>
              <p className="text-[10px] text-neutral-400">ETB VIP Profits & Level A/B/C Task Commissions</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <div className="p-4 rounded-2xl border space-y-3 bg-gradient-to-br from-[#071f17] to-[#0b1312] border-emerald-500/40">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] text-neutral-400 block font-medium">Accumulated ETB Income</span>
                <span className="text-2xl font-extrabold text-emerald-300">{fmt(displayTotalEarned)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-neutral-400 block font-medium">Active Tier</span>
                <span className="text-xs font-black px-2 py-0.5 rounded border bg-emerald-500/20 text-emerald-200 border-emerald-500/40">
                  ETB VIP {displayVip}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-800/80 text-xs">
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Total ETB Assets:</span>
                <span className="font-extrabold text-white">{fmt(displayTotalAssets)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Available ETB Balance:</span>
                <span className="font-extrabold text-white">{fmt(displayAvailable)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">Today's ETB Profit:</span>
                <span className="font-extrabold text-emerald-300">+{fmt(displayDailyProfit)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800">
                <span className="text-[10px] text-neutral-400 block">VIP / Task Comm:</span>
                <span className="font-bold text-neutral-200 text-[10px] block">
                  {fmt(displayTotalVipProfit)} / {fmt(displayTotalTaskComm || displayTotalTeamComm)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-semibold scrollbar-none">
            {[
              { id: 'all', label: 'All Ledgers' },
              { id: 'vip_profit', label: 'VIP Profit Yields' },
              { id: 'task_commission', label: 'Task Commissions' },
              { id: 'team_commission', label: 'Team Commissions' }
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors ${
                  filter === f.id
                    ? 'bg-emerald-600 text-white font-bold shadow-sm'
                    : 'bg-neutral-900 text-neutral-400 border border-neutral-800 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 bg-neutral-900/40 rounded-2xl border border-neutral-800">
              No ETB income records found for this category.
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
                    className="p-4 rounded-2xl bg-[#14161f] border border-emerald-500/30 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-white leading-tight">{record.ticketName}</h4>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${
                              isCommission
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {isTaskComm
                              ? `Level ${levelLetter} Task Comm`
                              : isCommission
                              ? `Tier ${record.commissionTier || 1} Rebate`
                              : `ETB VIP ${record.vipLevel}`}
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-400 mt-0.5 block">
                          Rate: {(record.dailyRate * 100).toFixed(1)}% {isTaskComm ? 'Task Commission' : isCommission ? 'Rebate Dividend' : 'Daily Compound Rate'}
                        </span>
                      </div>
                      <span className="text-base font-extrabold text-emerald-300">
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
                        New Balance: <strong className="text-emerald-300">{fmt(record.newBalance)}</strong>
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
