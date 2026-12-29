import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Sparkles, RefreshCw, AlertCircle, CheckCircle2, Landmark, Gift } from 'lucide-react';
import confetti from 'canvas-confetti';
import { IncomeResponse, api } from '../../services/api';
import { TicketPurchase } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';

interface IncomeViewProps {
  incomeData: IncomeResponse | null;
  purchases: TicketPurchase[];
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
}

export const IncomeView: React.FC<IncomeViewProps> = ({
  incomeData,
  onRefresh
}) => {
  const { t } = useLanguage();
  const [scopedIncome, setScopedIncome] = useState<IncomeResponse | null>(incomeData);
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [utcCountdown, setUtcCountdown] = useState('');

  useEffect(() => {
    setScopedIncome(incomeData);
  }, [incomeData]);

  const loadEtbIncome = useCallback(async () => {
    try {
      const res = await api.getIncome('ETB');
      setScopedIncome(res);
    } catch {}
  }, []);

  const activeUser = scopedIncome?.user;
  const summary = scopedIncome?.summary;
  const records = (scopedIncome?.records || []).filter((r) => (r.currency || 'ETB').toUpperCase() === 'ETB');

  const availableBalance = activeUser?.etbBalance ?? 0;
  const frozenAssets = activeUser?.etbFrozenBalance ?? 0;
  const totalAssets = activeUser?.etbTotalAssets ?? (availableBalance + frozenAssets);

  const currentVipLevel = activeUser?.etbVipLevel ?? 1;
  const minRequired = 2000;

  const getRate = (lvl: number) => {
    switch (lvl) {
      case 2: return 0.025;
      case 3: return 0.03;
      case 4: return 0.04;
      case 5: return 0.05;
      default: return 0.02;
    }
  };
  const currentRate = getRate(currentVipLevel);

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isClaimedToday = activeUser?.lastProfitClaimDate_ETB === todayUtc;

  const todayVipProfit = activeUser?.todayEtbProfit ?? 0;
  const totalVipProfit = activeUser?.etbTotalVipProfit ?? 0;
  const todayTeamComm = activeUser?.todayEtbTaskCommission ?? activeUser?.todayEtbTeamCommission ?? 0;
  const totalTeamComm = activeUser?.etbTotalTaskCommission ?? activeUser?.etbTotalTeamCommission ?? 0;
  const totalEarnedIncome = activeUser?.etbTotalEarnedIncome ?? summary?.totalIncome ?? 0;

  const availablePercent = totalAssets > 0 ? Math.round((availableBalance / totalAssets) * 100) : 100;

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const nextUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
      const diffMs = nextUtc.getTime() - now.getTime();
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diffMs % (1000 * 60)) / 1000);
      setUtcCountdown(`${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleClaimProfit = async () => {
    if (claiming) return;
    setClaiming(true);
    setClaimMsg(null);
    try {
      const res = await api.claimDailyVipIncome('ETB');
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 }, colors: ['#10b981', '#D8B268', '#F0D395'] });
      setClaimMsg({ text: res.message });
      await loadEtbIncome();
      onRefresh();
    } catch (err: any) {
      setClaimMsg({ text: err.message || 'Failed to claim Grab income', isError: true });
    } finally {
      setClaiming(false);
    }
  };

  const fmt = (val: number) =>
    `${Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  return (
    <div id="income-view-container" className="space-y-4 pb-28">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shadow-md border bg-emerald-700 text-white border-emerald-400/50">
            <Landmark size={17} />
          </div>
          <div>
            <h2 className="text-base font-black text-white font-display">{t('income.title', 'Member Income Hub')}</h2>
            <p className="text-[10px] text-neutral-400">Ethiopian Birr (ETB) Compound Earnings</p>
          </div>
        </div>
        <button
          onClick={() => { loadEtbIncome(); onRefresh(); }}
          className="p-2 rounded-xl bg-[#0c0f16] border border-white/10 text-neutral-400 hover:text-white transition-colors"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Daily ETB Grab Card */}
      <div className="rounded-3xl p-4 sm:p-5 border shadow-xl space-y-4 bg-gradient-to-br from-[#071f17] via-[#0b1514] to-[#080c0d] border-emerald-500/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl flex items-center justify-center border bg-emerald-600/30 text-emerald-300 border-emerald-400/40">
              <Gift size={18} />
            </span>
            <div>
              <h3 className="font-extrabold text-white text-sm font-display">Daily ETB Compound Yield</h3>
              <span className="text-[11px] text-neutral-400">
                ETB VIP {currentVipLevel} • {(currentRate * 100).toFixed(1)}% Daily
              </span>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-neutral-400 block">Reset</span>
            <span className="text-xs font-mono font-extrabold tabular-nums text-emerald-300">{utcCountdown || '00:00:00'}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs p-3 rounded-2xl bg-black/40 border border-white/10">
          <div>
            <span className="text-[10px] text-neutral-400 block">Available ETB</span>
            <span className="font-black text-white tabular-nums">{fmt(availableBalance)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-400 block">Estimated Daily Profit</span>
            <span className="font-black tabular-nums text-emerald-400">
              +{fmt(Math.min(availableBalance, 5000000) * currentRate)}
            </span>
          </div>
        </div>

        {!isClaimedToday && availableBalance >= minRequired ? (
          <button
            onClick={handleClaimProfit}
            disabled={claiming}
            className="w-full py-3 rounded-2xl font-extrabold text-xs flex items-center justify-center gap-2 border transition-transform active:scale-[0.98] bg-emerald-600 text-white border-emerald-400/50"
          >
            <Sparkles size={15} />
            <span>{claiming ? 'Crediting...' : `Claim Today's ETB Yield (${(currentRate * 100).toFixed(1)}%)`}</span>
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-black/50 border border-white/10 text-center text-xs text-neutral-300">
            {isClaimedToday
              ? `Already claimed today for ETB. Next cycle in ${utcCountdown}.`
              : `Requires at least ${minRequired.toLocaleString()} ETB in your balance.`}
          </div>
        )}

        {claimMsg && (
          <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
            claimMsg.isError ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
          }`}>
            {claimMsg.isError ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{claimMsg.text}</span>
          </div>
        )}
      </div>

      {/* Asset Summary */}
      <div className="p-4 rounded-3xl bg-[#0c0f16] border border-white/10 flex items-center justify-between">
        <div>
          <span className="text-xs text-neutral-400 block">Total ETB Assets</span>
          <span className="text-xl font-black font-display tabular-nums text-emerald-300">
            {fmt(totalAssets)}
          </span>
        </div>
        <span className="text-xs font-bold text-neutral-300 tabular-nums">{availablePercent}% Available</span>
      </div>

      {/* Ledgers */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-[#0c0f16] border border-white/10 space-y-1">
          <span className="text-[10px] text-neutral-400 block">Today's ETB VIP Profit</span>
          <span className="font-black block tabular-nums text-emerald-300">+{fmt(todayVipProfit)}</span>
          <span className="text-[10px] text-neutral-500 block tabular-nums">Accumulated: {fmt(totalVipProfit)}</span>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#0c0f16] border border-white/10 space-y-1">
          <span className="text-[10px] text-neutral-400 block">Today's ETB Task Commission</span>
          <span className="font-black block tabular-nums text-emerald-300">+{fmt(todayTeamComm)}</span>
          <span className="text-[10px] text-neutral-500 block tabular-nums">Accumulated: {fmt(totalTeamComm)}</span>
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-[#0c0f16] border border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText size={15} className="text-emerald-400" />
          <span className="text-xs font-bold text-white">Total Accumulated ETB Income</span>
        </div>
        <span className="text-sm font-black tabular-nums text-emerald-300">
          {fmt(totalEarnedIncome)}
        </span>
      </div>

      {/* Filtered Yield Audit Logs */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-neutral-300 px-1">ETB Daily Profit History</h4>
        {records.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 bg-[#0c0f16] rounded-2xl border border-white/10">
            No ETB profit history yet.
          </div>
        ) : (
          records.slice(0, 10).map((rec) => (
            <div key={rec.id} className="p-3 rounded-xl bg-[#0c0f16] border border-white/10 text-[11px]">
              <div className="flex justify-between items-center text-neutral-300">
                <span className="font-semibold text-white">{rec.ticketName}</span>
                <span className="font-extrabold tabular-nums text-emerald-400">
                  +{fmt(rec.incomeAmount)}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-neutral-500 text-[10px]">
                <span>TX: {rec.transactionId}</span>
                <span>VIP {rec.vipLevel} ({(rec.dailyRate * 100).toFixed(1)}%)</span>
                <span>{new Date(rec.timestamp).toUTCString().slice(0, 16)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
