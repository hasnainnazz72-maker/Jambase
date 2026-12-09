import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Sparkles, RefreshCw, AlertCircle, CheckCircle2, DollarSign, Gift } from 'lucide-react';
import confetti from 'canvas-confetti';
import { IncomeResponse, api } from '../../services/api';
import { TicketPurchase, CurrencyCode } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';

interface IncomeViewProps {
  incomeData: IncomeResponse | null;
  purchases: TicketPurchase[];
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
}

export const IncomeView: React.FC<IncomeViewProps> = ({
  incomeData,
  purchases,
  onRefresh,
  onNavigateTab
}) => {
  const { t } = useLanguage();
  const user = incomeData?.user;
  const [currencyMode, setCurrencyMode] = useState<CurrencyCode>(
    user?.activeCurrency === 'ETB' ? 'ETB' : 'USD'
  );
  const [scopedIncome, setScopedIncome] = useState<IncomeResponse | null>(incomeData);
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [utcCountdown, setUtcCountdown] = useState('');

  useEffect(() => {
    setScopedIncome(incomeData);
  }, [incomeData]);

  const loadForCurrency = useCallback(async (cur: CurrencyCode) => {
    try {
      const res = await api.getIncome(cur);
      setScopedIncome(res);
    } catch {}
  }, []);

  const handleToggleCurrency = (cur: CurrencyCode) => {
    setCurrencyMode(cur);
    setClaimMsg(null);
    loadForCurrency(cur);
  };

  const isEtb = currencyMode === 'ETB';
  const activeUser = scopedIncome?.user || user;
  const summary = scopedIncome?.summary;
  const records = (scopedIncome?.records || []).filter(
    r => (r.currency || 'USD').toUpperCase() === currencyMode
  );

  const availableBalance = isEtb ? (activeUser?.etbBalance ?? 0) : (activeUser?.usdBalance ?? activeUser?.balance ?? 0);
  const frozenAssets = isEtb ? (activeUser?.etbFrozenBalance ?? 0) : (activeUser?.usdFrozenBalance ?? activeUser?.frozenBalance ?? 0);
  const totalAssets = isEtb ? (activeUser?.etbTotalAssets ?? availableBalance + frozenAssets) : (activeUser?.usdTotalAssets ?? availableBalance + frozenAssets);

  const currentVipLevel = isEtb ? (activeUser?.etbVipLevel ?? 1) : (activeUser?.vipLevel ?? 1);
  const minRequired = isEtb ? 2000 : 10;

  const getRate = (lvl: number) => {
    if (isEtb) {
      switch (lvl) {
        case 2: return 0.025;
        case 3: return 0.03;
        case 4: return 0.04;
        case 5: return 0.05;
        default: return 0.02;
      }
    }
    switch (lvl) {
      case 2: return 0.025;
      case 3: return 0.03;
      case 4: return 0.04;
      case 5: return 0.05;
      case 6: return 0.06;
      default: return 0.019;
    }
  };
  const currentRate = getRate(currentVipLevel);

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isClaimedToday = isEtb
    ? activeUser?.lastProfitClaimDate_ETB === todayUtc
    : activeUser?.lastProfitClaimDate_USD === todayUtc;

  const todayVipProfit = isEtb ? (activeUser?.todayEtbProfit ?? 0) : (activeUser?.todayUsdProfit ?? activeUser?.todayVipProfit ?? 0);
  const totalVipProfit = isEtb ? (activeUser?.etbTotalVipProfit ?? 0) : (activeUser?.usdTotalVipProfit ?? activeUser?.totalVipProfit ?? 0);
  const todayTeamComm = isEtb
    ? (activeUser?.todayEtbTaskCommission ?? activeUser?.todayEtbTeamCommission ?? 0)
    : (activeUser?.todayUsdTaskCommission ?? activeUser?.todayUsdTeamCommission ?? activeUser?.todayTeamCommission ?? 0);
  const totalTeamComm = isEtb
    ? (activeUser?.etbTotalTaskCommission ?? activeUser?.etbTotalTeamCommission ?? 0)
    : (activeUser?.usdTotalTaskCommission ?? activeUser?.usdTotalTeamCommission ?? activeUser?.totalTeamCommission ?? 0);
  const totalEarnedIncome = isEtb ? (activeUser?.etbTotalEarnedIncome ?? summary?.totalIncome ?? 0) : (activeUser?.usdTotalEarnedIncome ?? activeUser?.totalEarnedIncome ?? summary?.totalIncome ?? 0);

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
      const res = await api.claimDailyVipIncome(currencyMode);
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      setClaimMsg({ text: res.message });
      await loadForCurrency(currencyMode);
      onRefresh();
    } catch (err: any) {
      setClaimMsg({ text: err.message || 'Failed to claim Grab income', isError: true });
    } finally {
      setClaiming(false);
    }
  };

  const fmt = (val: number) => {
    const str = Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return isEtb ? `${str} ETB` : `$${str} USDT`;
  };

  return (
    <div id="income-view-container" className="space-y-4 pb-28">
      {/* Header & Refresh */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shadow-md border ${
            isEtb
              ? 'bg-emerald-700 text-white border-emerald-400/50'
              : 'bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border-[#E5A93C]/40'
          }`}>
            <DollarSign size={16} />
          </div>
          <div>
            <h2 className="text-base font-black text-white">{t('income.title', 'Member Income Hub')}</h2>
            <p className="text-[10px] text-neutral-400">Independent USD & ETB Compound Earnings</p>
          </div>
        </div>
        <button
          onClick={() => { loadForCurrency(currencyMode); onRefresh(); }}
          className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {/* System Toggle */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-900 rounded-2xl border border-neutral-800 text-xs font-black">
        <button
          type="button"
          onClick={() => handleToggleCurrency('USD')}
          className={`py-2 rounded-xl ${!isEtb ? 'bg-[#DC2626] text-white' : 'text-neutral-400 hover:text-white'}`}
        >
          System A • USD
        </button>
        <button
          type="button"
          onClick={() => handleToggleCurrency('ETB')}
          className={`py-2 rounded-xl ${isEtb ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'}`}
        >
          System B • ETB
        </button>
      </div>

      {/* Daily Grab Card */}
      <div className="rounded-3xl p-4 sm:p-5 border bg-gradient-to-br from-[#1c080a] via-[#140b0e] to-[#0c0d12] border-amber-500/40 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#DC2626] to-[#B91C1C] text-[#FDE047] flex items-center justify-center border border-[#E5A93C]/50">
              <Gift size={18} />
            </span>
            <div>
              <h3 className="font-extrabold text-white text-sm">
                {isEtb ? 'Daily ETB Compound Yield' : 'Daily Grab Yield System'}
              </h3>
              <span className="text-[11px] text-neutral-400">
                {isEtb ? `ETB VIP ${currentVipLevel}` : `VIP ${currentVipLevel}`} • {(currentRate * 100).toFixed(1)}% Daily
              </span>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-neutral-400 block">Reset</span>
            <span className="text-xs font-mono font-extrabold text-amber-300">{utcCountdown || '00:00:00'}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs p-3 rounded-2xl bg-black/40 border border-neutral-800">
          <div>
            <span className="text-[10px] text-neutral-400 block">Available {currencyMode}</span>
            <span className="font-black text-white">{fmt(availableBalance)}</span>
          </div>
          <div>
            <span className="text-[10px] text-neutral-400 block">Estimated Daily Profit</span>
            <span className={`font-black ${isEtb ? 'text-emerald-400' : 'text-[#E5A93C]'}`}>
              +{fmt((isEtb ? Math.min(availableBalance, 5000000) : availableBalance) * currentRate)}
            </span>
          </div>
        </div>

        {!isClaimedToday && availableBalance >= minRequired ? (
          <button
            onClick={handleClaimProfit}
            disabled={claiming}
            className={`w-full py-3 rounded-2xl text-white font-extrabold text-xs flex items-center justify-center gap-2 border ${
              isEtb ? 'bg-emerald-600 border-emerald-400/50' : 'bg-[#DC2626] border-[#E5A93C]/40'
            }`}
          >
            <Sparkles size={15} />
            <span>{claiming ? 'Crediting...' : `Claim Today's ${currencyMode} Yield (${(currentRate * 100).toFixed(1)}%)`}</span>
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-black/50 border border-neutral-800 text-center text-xs text-neutral-300">
            {isClaimedToday
              ? `Already claimed today for ${currencyMode}. Next cycle in ${utcCountdown}.`
              : `Requires at least ${isEtb ? `${minRequired.toLocaleString()} ETB` : `$${minRequired} USDT`} in your ${currencyMode} balance.`}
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
      <div className="p-4 rounded-3xl bg-[#10121a] border border-neutral-800 flex items-center justify-between">
        <div>
          <span className="text-xs text-neutral-400 block">Total {currencyMode} Investment / Assets</span>
          <span className={`text-xl font-black ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
            {fmt(totalAssets)}
          </span>
        </div>
        <span className="text-xs font-bold text-neutral-300">{availablePercent}% Available</span>
      </div>

      {/* Ledgers */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-[#14161f] border border-neutral-800 space-y-1">
          <span className="text-[10px] text-neutral-400 block">Today's {currencyMode} VIP Profit</span>
          <span className="font-black text-[#E5A93C] block">+{fmt(todayVipProfit)}</span>
          <span className="text-[10px] text-neutral-500 block">Accumulated: {fmt(totalVipProfit)}</span>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#14161f] border border-neutral-800 space-y-1">
          <span className="text-[10px] text-neutral-400 block">Today's {currencyMode} Team Rebate</span>
          <span className="font-black text-amber-400 block">+{fmt(todayTeamComm)}</span>
          <span className="text-[10px] text-neutral-500 block">Accumulated: {fmt(totalTeamComm)}</span>
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-[#12131a] border border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText size={15} className="text-[#E5A93C]" />
          <span className="text-xs font-bold text-white">Total Accumulated {currencyMode} Income</span>
        </div>
        <span className={`text-sm font-black ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
          {fmt(totalEarnedIncome)}
        </span>
      </div>

      {/* Filtered Yield Audit Logs */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-neutral-300 px-1">{currencyMode} Daily Profit History</h4>
        {records.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 bg-[#12131a] rounded-2xl border border-neutral-800">
            No {currencyMode} profit history yet.
          </div>
        ) : (
          records.slice(0, 10).map((rec) => (
            <div key={rec.id} className="p-3 rounded-xl bg-neutral-900/70 border border-neutral-800 text-[11px]">
              <div className="flex justify-between items-center text-neutral-300">
                <span className="font-semibold text-white">{rec.ticketName}</span>
                <span className={`font-extrabold ${isEtb ? 'text-emerald-400' : 'text-[#E5A93C]'}`}>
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
