import React, { useState, useEffect } from 'react';
import { Gift, Clock, Shield, Sparkles, CheckCircle2, AlertCircle, Award, RefreshCw, Wallet } from 'lucide-react';
import confetti from 'canvas-confetti';
import { User, VIPTier, CurrencyCode, PlatformCurrencyConfig } from '../../types';
import { api, IncomeResponse } from '../../services/api';
import { ETB_VIP_TIERS, VIP_TIERS, DEFAULT_CURRENCY_CONFIG } from '../../data/seedData';

interface GrabViewProps {
  user: User | null;
  incomeData: IncomeResponse | null;
  vipTiers?: VIPTier[];
  etbVipTiers?: VIPTier[];
  currencyConfig?: PlatformCurrencyConfig;
  onSwitchCurrency?: (currency: CurrencyCode) => void;
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
}

export const GrabView: React.FC<GrabViewProps> = ({
  user,
  vipTiers = VIP_TIERS,
  etbVipTiers = ETB_VIP_TIERS,
  currencyConfig = DEFAULT_CURRENCY_CONFIG,
  onSwitchCurrency,
  onRefresh,
  onNavigateTab
}) => {
  const activeCurrencyFromUser: CurrencyCode = user?.activeCurrency === 'ETB' ? 'ETB' : 'USD';
  const [currencyMode, setCurrencyMode] = useState<CurrencyCode>(activeCurrencyFromUser);

  useEffect(() => {
    if (user?.activeCurrency === 'ETB' || user?.activeCurrency === 'USD') {
      setCurrencyMode(user.activeCurrency);
    }
  }, [user?.activeCurrency]);

  const [grabbing, setGrabbing] = useState(false);
  const [grabProgress, setGrabProgress] = useState(0);
  const [grabStatusText, setGrabStatusText] = useState('');
  const [utcCountdown, setUtcCountdown] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; profit?: number } | null>(null);

  const isEtb = currencyMode === 'ETB';
  const workingBalance = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? 0);
  const minRequiredBalance = isEtb
    ? (currencyConfig.etbMinDeposit || 2000)
    : (currencyConfig.usdMinDeposit || 10);
  const currencyUnit = isEtb ? 'ETB' : 'USDT';

  const currentVipLevel = isEtb ? (user?.etbVipLevel ?? 1) : (user?.vipLevel ?? 1);
  const activeTierList = isEtb
    ? (etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS)
    : (vipTiers.length > 0 ? vipTiers : VIP_TIERS);
  const matchedTier = activeTierList.find(t => t.level === currentVipLevel) || activeTierList[0];
  const dailyRate = matchedTier?.dailyRate ?? (isEtb ? 0.02 : 0.019);

  // ETB VIP 5 yield base caps at 5,000,000 ETB per spec
  const eligibleBalance = isEtb ? Math.min(workingBalance, 5000000) : workingBalance;
  const estimatedDailyProfit = Number((eligibleBalance * dailyRate).toFixed(2));

  const todayUtc = new Date().toISOString().slice(0, 10);
  const isClaimedToday = isEtb
    ? user?.lastProfitClaimDate_ETB === todayUtc
    : user?.lastProfitClaimDate_USD === todayUtc;
  const todayProfit = isEtb
    ? (user?.todayEtbProfit ?? (isClaimedToday ? estimatedDailyProfit : 0))
    : (user?.todayUsdProfit ?? user?.todayVipProfit ?? (isClaimedToday ? estimatedDailyProfit : 0));

  const handleToggleCurrency = (next: CurrencyCode) => {
    setCurrencyMode(next);
    setFeedback(null);
    if (onSwitchCurrency) {
      onSwitchCurrency(next);
    }
  };

  const formatVal = (val: number) => {
    const str = val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return isEtb ? `${str} ETB` : `$${str} USDT`;
  };

  // Live UTC Countdown to next 00:00:00 UTC reset
  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const nextUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
      const diffMs = nextUtc.getTime() - now.getTime();
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diffMs % (1000 * 60)) / 1000);
      setUtcCountdown(`${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleStartGrab = async () => {
    if (grabbing) return;

    if (isClaimedToday) {
      setFeedback({
        type: 'error',
        message: `You have already completed today's ${currencyMode} Grab (UTC ${todayUtc}). Next ${currencyMode} Grab unlocks in ${utcCountdown} (at 00:00:00 UTC).`
      });
      return;
    }

    if (workingBalance < minRequiredBalance) {
      setFeedback({
        type: 'error',
        message: isEtb
          ? `Minimum balance required to perform ETB Grab is ${minRequiredBalance.toLocaleString()} ETB (ETB VIP 1). Please deposit ETB.`
          : `Minimum balance required to perform USD Grab is $${minRequiredBalance.toFixed(2)} USDT (VIP 1). Please recharge your USD wallet.`
      });
      return;
    }

    setGrabbing(true);
    setGrabProgress(15);
    setGrabStatusText(`Connecting to live concert ${currencyUnit} revenue pool...`);
    setFeedback(null);

    await new Promise(r => setTimeout(r, 450));
    setGrabProgress(45);
    setGrabStatusText(`Matching ${isEtb ? 'ETB ' : ''}VIP ${currentVipLevel} revenue order (${(dailyRate * 100).toFixed(1)}%)...`);

    await new Promise(r => setTimeout(r, 450));
    setGrabProgress(80);
    setGrabStatusText(`Allocating daily compound yield to your ${currencyUnit} balance...`);

    try {
      const res = await api.grab(currencyMode);
      setGrabProgress(100);
      setGrabStatusText('Grab completed successfully!');

      confetti({
        particleCount: 100,
        spread: 75,
        origin: { y: 0.6 },
        colors: isEtb
          ? ['#10B981', '#34D399', '#F59E0B', '#EAB308']
          : ['#F59E0B', '#10B981', '#EAB308', '#EF4444', '#FFD700']
      });

      const profitEarned = res.totalProfit || estimatedDailyProfit;
      setFeedback({
        type: 'success',
        profit: profitEarned,
        message: `Grab Order Completed! Earned +${profitEarned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currencyUnit} daily ${isEtb ? 'ETB ' : ''}VIP ${currentVipLevel} income. Your ${currencyUnit} balance has been compounded!`
      });

      onRefresh();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to complete Grab. Please try again or check your connection.'
      });
    } finally {
      setGrabbing(false);
      setGrabProgress(0);
    }
  };

  return (
    <div id="grab-view-container" className="pb-28 space-y-4">
      {/* Independent USD | ETB Currency Workspace Toggle */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-neutral-900 rounded-2xl border border-neutral-800 text-xs font-black">
        <button
          type="button"
          id="grab-system-usd-btn"
          onClick={() => handleToggleCurrency('USD')}
          className={`py-2 rounded-xl transition-all ${
            !isEtb
              ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white border border-[#E5A93C]/50'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          USD Grab (VIP {user?.vipLevel ?? 1})
        </button>
        <button
          type="button"
          id="grab-system-etb-btn"
          onClick={() => handleToggleCurrency('ETB')}
          className={`py-2 rounded-xl transition-all ${
            isEtb
              ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white border border-emerald-400/50'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          ETB Grab (ETB VIP {user?.etbVipLevel ?? 1})
        </button>
      </div>

      {/* 1. Top Header Banner */}
      <div
        className={`relative overflow-hidden rounded-3xl border p-5 shadow-2xl transition-all ${
          isEtb
            ? 'bg-gradient-to-br from-[#071f17] via-[#0b1514] to-[#0c0d12] border-emerald-500/50 shadow-emerald-950/40'
            : 'bg-gradient-to-br from-[#1c0808] via-[#140b0f] to-[#0c0d12] border-amber-500/50 shadow-red-950/40'
        }`}
      >
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shadow-lg ${
                isEtb
                  ? 'bg-gradient-to-tr from-emerald-700 to-emerald-500 border-emerald-300/60'
                  : 'bg-gradient-to-tr from-red-700 via-red-600 to-amber-600 border-amber-400/60 shadow-red-900/50'
              }`}
            >
              <Gift size={24} className="text-amber-200 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white tracking-wide">
                  {isEtb ? 'ETB VIP GRAB' : 'VIP EXCLUSIVE GRAB'}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${
                    isEtb
                      ? 'bg-emerald-900/80 border-emerald-400/60 text-emerald-200'
                      : 'bg-red-900/80 border-amber-500/60 text-amber-300'
                  }`}
                >
                  {isEtb ? `ETB VIP ${currentVipLevel}` : `VIP ${currentVipLevel}`}
                </span>
              </div>
              <p className="text-xs text-amber-200/80 mt-0.5 font-medium">
                {isEtb ? 'Independent Ethiopian Birr Daily Yield' : 'Exclusive daily USD member income system'}
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider block">Daily Rate</span>
            <span className={`text-sm font-black ${isEtb ? 'text-emerald-300' : 'text-amber-400'}`}>
              {(dailyRate * 100).toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Working Balance Display */}
        <div className="mt-4 grid grid-cols-2 gap-2 text-left">
          <div className="p-3 rounded-2xl bg-black/60 border border-neutral-800/80">
            <span className="text-[10px] font-semibold text-neutral-400 block">
              Active {currencyUnit} Working Balance
            </span>
            <span className={`text-base font-black mt-0.5 block ${isEtb ? 'text-emerald-300' : 'text-amber-300'}`}>
              {formatVal(workingBalance)}
            </span>
            <span className="text-[9px] text-neutral-400 mt-0.5 block">
              Min. Required: {isEtb ? `${minRequiredBalance.toLocaleString()} ETB` : `$${minRequiredBalance.toFixed(2)} USDT`}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-black/60 border border-neutral-800/80">
            <span className="text-[10px] font-semibold text-neutral-400 block">Today's {currencyMode} Income</span>
            <span className={`text-base font-black mt-0.5 block ${todayProfit > 0 ? 'text-green-400' : 'text-neutral-400'}`}>
              {todayProfit > 0 ? `+${formatVal(todayProfit)}` : formatVal(0)}
            </span>
            <span className="text-[9px] text-neutral-400 mt-0.5 block">
              Compounded to {currencyUnit} Balance
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center gap-3 animate-in fade-in duration-200 ${
            feedback.type === 'success'
              ? isEtb
                ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200'
                : 'bg-red-950/70 border-amber-500/60 text-amber-200 shadow-lg shadow-red-950/50'
              : 'bg-red-950/80 border-red-500/60 text-red-200 shadow-lg shadow-red-950/50'
          }`}
        >
          {feedback.type === 'success' ? (
            <Sparkles size={20} className="text-amber-400 shrink-0" />
          ) : (
            <AlertCircle size={20} className="text-red-400 shrink-0" />
          )}
          <div className="flex-1">
            <p className="font-semibold leading-relaxed">{feedback.message}</p>
          </div>
        </div>
      )}

      {/* 2. Interactive Main Grab Core Card */}
      <div className="relative overflow-hidden rounded-3xl bg-[#121319] border border-neutral-800/90 p-6 text-center shadow-xl">
        <div className="max-w-xs mx-auto space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-semibold text-neutral-300">
            <Clock size={13} className={isEtb ? 'text-emerald-400' : 'text-amber-400'} />
            <span>UTC Reset in: <strong className={`font-mono ${isEtb ? 'text-emerald-400' : 'text-amber-400'}`}>{utcCountdown}</strong></span>
          </div>

          <div className="py-2 flex flex-col items-center justify-center">
            {isClaimedToday ? (
              <div className="relative">
                <div className="w-36 h-36 rounded-full bg-gradient-to-tr from-red-950 via-neutral-900 to-amber-950/40 border-2 border-amber-500/40 flex flex-col items-center justify-center p-4 text-center shadow-inner">
                  <CheckCircle2 size={40} className={isEtb ? 'text-emerald-400 mb-1' : 'text-amber-400 mb-1'} />
                  <span className="text-xs font-black text-white">{currencyMode} Grab Completed</span>
                  <span className={`text-[10px] font-semibold mt-0.5 ${isEtb ? 'text-emerald-300' : 'text-amber-300'}`}>
                    +{formatVal(todayProfit || estimatedDailyProfit)}
                  </span>
                </div>
                <div className="mt-3">
                  <span className="text-xs text-neutral-400 block font-medium">Daily {currencyMode} Quota: 1/1 Completed</span>
                  <p className="text-[11px] text-neutral-500 mt-1">
                    Next {currencyMode} Grab unlocks at 00:00:00 UTC ({utcCountdown})
                  </p>
                </div>
              </div>
            ) : (
              <div className="relative flex flex-col items-center">
                <button
                  id="main-grab-action-btn"
                  onClick={handleStartGrab}
                  disabled={grabbing || workingBalance < minRequiredBalance}
                  className={`group relative w-36 h-36 rounded-full flex flex-col items-center justify-center transition-all duration-300 active:scale-95 shadow-2xl ${
                    workingBalance < minRequiredBalance
                      ? 'bg-neutral-800/80 border-2 border-neutral-700 opacity-80 cursor-not-allowed text-neutral-400'
                      : grabbing
                      ? 'bg-gradient-to-br from-red-800 to-amber-700 border-2 border-amber-400 animate-pulse text-white'
                      : isEtb
                      ? 'bg-gradient-to-br from-emerald-700 via-emerald-600 to-amber-500 border-4 border-emerald-300/80 hover:scale-105 text-white cursor-pointer'
                      : 'bg-gradient-to-br from-[#DC2626] via-[#B91C1C] to-[#E5A93C] border-4 border-amber-400/90 hover:border-amber-300 hover:scale-105 shadow-red-900/60 text-white cursor-pointer'
                  }`}
                >
                  <div className="relative z-10 flex flex-col items-center">
                    {grabbing ? (
                      <>
                        <RefreshCw size={32} className="text-amber-200 animate-spin mb-1" />
                        <span className="text-xs font-extrabold text-white">GRABBING...</span>
                        <span className="text-[10px] font-bold text-amber-200">{grabProgress}%</span>
                      </>
                    ) : (
                      <>
                        <Gift size={36} className="text-amber-200 mb-1 group-hover:scale-110 transition-transform" />
                        <span className="text-sm font-black tracking-wider text-white">GRAB {currencyMode}</span>
                        <span className="text-[10px] font-bold text-amber-200/90 mt-0.5">
                          {(dailyRate * 100).toFixed(1)}% Return
                        </span>
                      </>
                    )}
                  </div>
                </button>

                {grabbing && grabStatusText && (
                  <p className="mt-3 text-xs text-amber-300 font-semibold animate-pulse">
                    {grabStatusText}
                  </p>
                )}

                {workingBalance < minRequiredBalance && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-red-400 font-semibold leading-snug">
                      {currencyUnit} balance ({formatVal(workingBalance)}) is below the{' '}
                      {isEtb ? `${minRequiredBalance.toLocaleString()} ETB` : `$${minRequiredBalance.toFixed(2)} USDT`} minimum requirement.
                    </p>
                    <button
                      onClick={() => onNavigateTab('finance')}
                      className={`px-4 py-1.5 rounded-xl text-white text-xs font-bold shadow-md flex items-center gap-1.5 mx-auto ${
                        isEtb
                          ? 'bg-gradient-to-r from-emerald-700 to-emerald-600'
                          : 'bg-gradient-to-r from-red-700 to-red-600'
                      }`}
                    >
                      <Wallet size={13} />
                      {isEtb ? 'Deposit ETB (CBE)' : 'Recharge USDT'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-[11px] text-neutral-400 leading-relaxed">
            Profit is calculated strictly on your active <strong>{currencyUnit}</strong> balance according to your{' '}
            {isEtb ? 'ETB VIP' : 'USD VIP'} rate and compounds daily in <strong>{currencyUnit}</strong> only.
          </p>
        </div>
      </div>

      {/* 3. VIP Earning Tiers Table */}
      <div className="rounded-3xl bg-[#121319] border border-neutral-800/90 p-4 space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Award size={16} className={isEtb ? 'text-emerald-400' : 'text-amber-400'} />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              {isEtb ? 'ETB VIP Package Ranges' : 'USD VIP Daily Rate Rules'}
            </h3>
          </div>
          <span className="text-[10px] text-neutral-400 font-semibold">Daily Compounding</span>
        </div>

        <div className="space-y-2">
          {activeTierList.map((tier, idx) => {
            const isCurrent = tier.level === currentVipLevel;
            const rangeStr = isEtb
              ? idx < activeTierList.length - 1
                ? `${tier.minBalance.toLocaleString()} – ${(tier.maxBalance - 1).toLocaleString()} ETB`
                : `${tier.minBalance.toLocaleString()} – ${tier.maxBalance.toLocaleString()} ETB`
              : `$${tier.minBalance.toLocaleString()} – $${tier.maxBalance.toLocaleString()} USDT`;

            return (
              <div
                key={tier.level}
                className={`p-3 rounded-2xl flex items-center justify-between transition-all ${
                  isCurrent
                    ? isEtb
                      ? 'bg-gradient-to-r from-emerald-950/60 to-[#111816] border border-emerald-500/60 shadow-md'
                      : 'bg-gradient-to-r from-red-950/60 to-[#181116] border border-amber-500/60 shadow-md shadow-red-950/30'
                    : 'bg-neutral-900/60 border border-neutral-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black ${
                      isCurrent
                        ? isEtb
                          ? 'bg-emerald-600 text-white border border-emerald-300'
                          : 'bg-gradient-to-tr from-red-600 to-amber-600 text-white border border-amber-400'
                        : 'bg-neutral-800 text-neutral-300'
                    }`}
                  >
                    {tier.level}
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white">{tier.name}</span>
                      {isCurrent && (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase border ${
                            isEtb
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          Current Tier
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-neutral-400 block mt-0.5">
                      {rangeStr} • {tier.minDirectMembers > 0 ? `${tier.minDirectMembers} valid direct` : 'Automatic by ETB balance'}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className={`text-sm font-black ${isCurrent ? (isEtb ? 'text-emerald-300' : 'text-amber-400') : 'text-neutral-300'}`}>
                    {(tier.dailyRate * 100).toFixed(1)}%
                  </span>
                  <span className="text-[9px] text-neutral-500 block">Daily</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Platform Rules */}
      <div className="rounded-3xl bg-[#121319] border border-neutral-800/90 p-4 space-y-2.5 text-xs text-neutral-300">
        <div className="flex items-center gap-2 text-white font-bold pb-1 border-b border-neutral-800">
          <Shield size={15} className={isEtb ? 'text-emerald-400' : 'text-amber-400'} />
          <span>{isEtb ? 'Ethiopian Birr (ETB) VIP Grab Rules' : 'USD/USDT VIP Grab System Rules'}</span>
        </div>
        {isEtb ? (
          <ul className="space-y-1.5 text-[11px] text-neutral-400 leading-relaxed list-disc list-inside">
            <li><strong className="text-neutral-200">Strict ETB Isolation:</strong> ETB investments earn daily compound profit strictly in ETB and never mix with USD.</li>
            <li><strong className="text-neutral-200">Non-Overlapping ETB VIP Boundaries:</strong> VIP 1 (2k–99.9k), VIP 2 (100k–249.9k), VIP 3 (250k–499.9k), VIP 4 (500k–1.99M), VIP 5 (2M–5M ETB).</li>
            <li><strong className="text-neutral-200">Daily Cycle:</strong> 1 ETB Grab available per UTC day (resets 00:00:00 UTC).</li>
            <li><strong className="text-neutral-200">Team Commission:</strong> ETB Team rebates (16% Tier A, 8% Tier B, 4% Tier C) credit directly in ETB.</li>
          </ul>
        ) : (
          <ul className="space-y-1.5 text-[11px] text-neutral-400 leading-relaxed list-disc list-inside">
            <li><strong className="text-neutral-200">Exclusive Income:</strong> Grab is the ONLY source of daily VIP compound income.</li>
            <li><strong className="text-neutral-200">Crypto Operations:</strong> USD deposits and withdrawals operate exclusively via USDT (TRC20 / BEP20).</li>
            <li><strong className="text-neutral-200">VIP Thresholds:</strong> VIP 1 starts at $10 USDT (1.9% daily). Higher tiers require qualifying balance and valid direct members.</li>
            <li><strong className="text-neutral-200">Daily Cycle:</strong> 1 USD Grab task available per UTC day (resets 00:00:00 UTC).</li>
          </ul>
        )}
      </div>
    </div>
  );
};
