import React, { useState } from 'react';
import {
  Crown,
  Clock,
  Shield,
  CheckCircle2,
  AlertCircle,
  Award,
  RefreshCw,
  Wallet
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { User, VIPTier, PlatformCurrencyConfig } from '../../types';
import { api, IncomeResponse } from '../../services/api';
import { ETB_VIP_TIERS, DEFAULT_CURRENCY_CONFIG } from '../../data/seedData';
import { MNG_MEDIA } from '../../data/mngMedia';
import { UtcCountdown, getUtcCountdownString } from '../UtcClock';
import { getUtcDateKey } from '../../utils/utcTime';

interface GrabViewProps {
  user: User | null;
  incomeData: IncomeResponse | null;
  etbVipTiers?: VIPTier[];
  currencyConfig?: PlatformCurrencyConfig;
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
}

export const GrabView: React.FC<GrabViewProps> = ({
  user,
  etbVipTiers = ETB_VIP_TIERS,
  currencyConfig = DEFAULT_CURRENCY_CONFIG,
  onRefresh,
  onNavigateTab
}) => {
  const [grabbing, setGrabbing] = useState(false);
  const [grabProgress, setGrabProgress] = useState(0);
  const [grabStatusText, setGrabStatusText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; profit?: number } | null>(null);

  const workingBalance = user?.etbBalance ?? 0;
  const minRequiredBalance = currencyConfig.etbMinDeposit || 2000;
  const currentVipLevel = user?.etbVipLevel ?? 1;
  const activeTierList = etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS;
  const matchedTier = activeTierList.find((t) => t.level === currentVipLevel) || activeTierList[0];
  const dailyRate = matchedTier?.dailyRate ?? 0.03;

  // ETB VIP 5 yield base caps at 5,000,000 ETB per spec
  const eligibleBalance = Math.min(workingBalance, 5000000);
  const estimatedDailyProfit = Number((eligibleBalance * dailyRate).toFixed(2));

  const todayUtc = getUtcDateKey();
  const isClaimedToday = user?.lastProfitClaimDate_ETB === todayUtc;
  const todayProfit = user?.todayEtbProfit ?? (isClaimedToday ? estimatedDailyProfit : 0);
  const totalAccumulatedProfit = user?.etbTotalVipProfit ?? user?.totalVipProfit ?? 0;
  const nextCycleEligibleBase = Math.min(workingBalance, 5000000);
  const nextCycleRate = (activeTierList.find((t) => workingBalance >= t.minBalance && (t.level === 5 || workingBalance < t.maxBalance)) || matchedTier)?.dailyRate ?? dailyRate;
  const nextCycleEstimatedProfit = Number((nextCycleEligibleBase * nextCycleRate).toFixed(2));

  const formatVal = (val: number) =>
    `${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  const handleStartGrab = async () => {
    if (grabbing) return;

    if (isClaimedToday) {
      setFeedback({
        type: 'error',
        message: `You have already completed today's ETB Grab (UTC ${todayUtc}). Next Grab unlocks in ${getUtcCountdownString()} (at 00:00:00 UTC).`
      });
      return;
    }

    if (workingBalance < minRequiredBalance) {
      setFeedback({
        type: 'error',
        message: `Minimum balance required to perform ETB Grab is ${minRequiredBalance.toLocaleString()} ETB (ETB VIP 1). Please deposit ETB.`
      });
      return;
    }

    setGrabbing(true);
    setGrabProgress(15);
    setGrabStatusText('Connecting to live concert ETB revenue pool...');
    setFeedback(null);

    await new Promise((r) => setTimeout(r, 450));
    setGrabProgress(45);
    setGrabStatusText(`Matching ETB VIP ${currentVipLevel} revenue order (${(dailyRate * 100).toFixed(1)}%)...`);

    await new Promise((r) => setTimeout(r, 450));
    setGrabProgress(80);
    setGrabStatusText('Allocating daily compound yield to your ETB balance...');

    try {
      const res = await api.grab('ETB');
      setGrabProgress(100);
      setGrabStatusText('Grab completed successfully!');

      confetti({
        particleCount: 100,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#10B981', '#34D399', '#D8B268', '#F0D395']
      });

      const profitEarned = res.totalProfit || estimatedDailyProfit;
      setFeedback({
        type: 'success',
        profit: profitEarned,
        message: `Grab Order Completed! Earned +${profitEarned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB daily ETB VIP ${currentVipLevel} income. Your ETB balance has been compounded!`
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

  const canGrab = workingBalance >= minRequiredBalance && !isClaimedToday;

  return (
    <div id="grab-view-container" className="pb-28 space-y-4">
      {/* 1. MNG MUSIC ETB VIP Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border p-5 shadow-[0_18px_40px_rgba(0,0,0,0.65)] bg-gradient-to-br from-[#082018] via-[#0d171a] to-[#0a0d14] border-emerald-500/40">
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl overflow-hidden border shrink-0 bg-[#080a0f] border-emerald-400/50">
              <img
                src={MNG_MEDIA.logo}
                alt="MNG MUSIC"
                className="w-full h-full object-cover scale-105"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#F7F3EA] tracking-wide truncate">
                ETB VIP Grab
              </h2>
              <p className="text-[11px] text-[#a8b0bf] mt-0.5 truncate">
                ETB VIP {currentVipLevel} · Daily Compound Yield
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-[10px] text-[#9BA3B4] block">Daily Rate</span>
            <span className="font-mono tabular-nums text-lg font-bold text-emerald-300">
              {(dailyRate * 100).toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-2xl bg-[#07090e]/75 border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Compound Balance</span>
            <span className="font-mono tabular-nums text-[15px] font-bold mt-1 block truncate text-emerald-300">
              {formatVal(workingBalance)}
            </span>
            <span className="text-[10px] text-[#7e8799] mt-0.5 block">
              Min: {minRequiredBalance.toLocaleString()} ETB
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#07090e]/75 border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Daily Profit Rate</span>
            <span className="font-mono tabular-nums text-[15px] font-bold mt-1 block truncate text-[#F0D395]">
              {(dailyRate * 100).toFixed(1)}% / day
            </span>
            <span className="text-[10px] text-[#7e8799] mt-0.5 block">
              ETB VIP {currentVipLevel} Auto-Compound
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#07090e]/75 border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Today's Profit</span>
            <span className={`font-mono tabular-nums text-[15px] font-bold mt-1 block truncate ${todayProfit > 0 ? 'text-emerald-400' : 'text-[#9BA3B4]'}`}>
              {todayProfit > 0 ? `+${formatVal(todayProfit)}` : formatVal(0)}
            </span>
            <span className="text-[10px] text-[#7e8799] mt-0.5 block">
              {isClaimedToday ? `Next est. +${formatVal(nextCycleEstimatedProfit)}` : `Est. +${formatVal(estimatedDailyProfit)}`}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#07090e]/75 border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Total Accumulated Profit</span>
            <span className={`font-mono tabular-nums text-[15px] font-bold mt-1 block truncate ${totalAccumulatedProfit > 0 ? 'text-[#F0D395]' : 'text-[#9BA3B4]'}`}>
              +{formatVal(totalAccumulatedProfit)}
            </span>
            <span className="text-[10px] text-[#7e8799] mt-0.5 block">
              All-time VIP yield
            </span>
          </div>
        </div>
      </section>

      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
              : 'bg-red-950/60 border-red-500/45 text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-red-400 shrink-0 mt-0.5" />
          )}
          <p className="font-medium leading-relaxed">{feedback.message}</p>
        </div>
      )}

      {/* 2. PREMIUM PROFIT GRAB MEDALLION */}
      <section className="relative overflow-hidden rounded-3xl mng-card px-5 py-7 text-center shadow-[0_18px_46px_rgba(0,0,0,0.65)]">
        <div
          className="absolute inset-x-0 -top-24 h-48 pointer-events-none opacity-35"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(16,185,129,0.5), transparent 70%)'
          }}
        />

        <div className="relative z-10 max-w-xs mx-auto space-y-5">
          <div className="inline-flex items-center gap-2 text-xs text-[#9BA3B4]">
            <Clock size={13} className="text-emerald-400" />
            <span>UTC Reset in</span>
            <UtcCountdown className="font-mono tabular-nums font-bold text-emerald-300" />
          </div>

          <div className="py-3 flex flex-col items-center justify-center">
            {isClaimedToday ? (
              <div className="flex flex-col items-center">
                <div className="relative w-44 h-44 rounded-full flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border border-emerald-500/35" />
                  <div className="w-36 h-36 rounded-full border-2 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-b from-[#0f2920] to-[#081210] border-emerald-400/55">
                    <CheckCircle2 size={36} className="text-emerald-400 mb-1.5" />
                    <span className="font-display text-xs font-bold text-[#F7F3EA]">ETB Completed</span>
                    <span className="font-mono tabular-nums text-[11px] font-semibold mt-1 text-emerald-300">
                      +{formatVal(todayProfit || estimatedDailyProfit)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[#9BA3B4] mt-3">
                  Daily ETB quota 1/1 finished · Unlocks at 00:00 UTC
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="relative flex items-center justify-center w-52 h-52">
                  {canGrab && (
                    <span className="absolute inset-2 rounded-full pointer-events-none mng-ring-breathe bg-emerald-500/15 border border-emerald-400/30" />
                  )}

                  <svg
                    viewBox="0 0 200 200"
                    className={`absolute inset-0 w-full h-full pointer-events-none ${canGrab || grabbing ? 'mng-orbit-slow' : 'opacity-30'}`}
                    aria-hidden="true"
                  >
                    <circle cx="100" cy="100" r="92" fill="none" stroke="#34d399" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 7" />
                    <circle cx="100" cy="100" r="83" fill="none" stroke="#d8b268" strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="48 160" strokeLinecap="round" />
                  </svg>

                  <button
                    id="main-grab-action-btn"
                    type="button"
                    onClick={handleStartGrab}
                    disabled={grabbing || workingBalance < minRequiredBalance}
                    className={`group relative w-40 h-40 rounded-full p-[3px] transition-transform duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0D395] ${
                      workingBalance < minRequiredBalance
                        ? 'bg-[#2a2f3d] opacity-75 cursor-not-allowed'
                        : grabbing
                        ? 'bg-gradient-to-br from-emerald-300 via-emerald-500 to-teal-700 cursor-wait scale-[0.98]'
                        : 'bg-gradient-to-br from-[#F0D395] via-emerald-500 to-emerald-800 shadow-[0_18px_42px_rgba(16,185,129,0.35)] hover:scale-[1.04] active:scale-[0.96] cursor-pointer'
                    }`}
                  >
                    <div
                      className={`relative w-full h-full rounded-full overflow-hidden flex flex-col items-center justify-center px-3 ${
                        workingBalance < minRequiredBalance
                          ? 'bg-[#121620] text-[#7e8799]'
                          : 'bg-[radial-gradient(circle_at_30%_25%,#144d3b_0%,#0b261e_55%,#061310_100%)] text-white'
                      }`}
                    >
                      <span className="absolute inset-2.5 rounded-full border border-white/[0.08] pointer-events-none" aria-hidden="true" />
                      <span className="absolute inset-5 rounded-full border border-white/[0.05] pointer-events-none" aria-hidden="true" />

                      <div className="relative z-10 flex flex-col items-center">
                        {grabbing ? (
                          <>
                            <RefreshCw size={28} className="text-emerald-300 animate-spin mb-1.5" />
                            <span className="font-display text-xs font-bold tracking-[0.08em] text-[#F7F3EA]">Processing</span>
                            <span className="font-mono tabular-nums text-[11px] font-bold mt-0.5 text-emerald-300">{grabProgress}%</span>
                          </>
                        ) : (
                          <>
                            <Crown
                              size={28}
                              strokeWidth={2}
                              className={`mb-1.5 transition-transform duration-200 group-hover:scale-110 ${
                                workingBalance < minRequiredBalance ? 'text-[#6c7587]' : 'text-[#F0D395]'
                              }`}
                            />
                            <span className="font-display text-[15px] font-extrabold tracking-[0.06em] leading-none">
                              GRAB ETB
                            </span>
                            <span
                              className={`font-mono tabular-nums text-[11px] font-semibold mt-1.5 ${
                                workingBalance < minRequiredBalance ? 'text-[#6c7587]' : 'text-emerald-300'
                              }`}
                            >
                              {(dailyRate * 100).toFixed(1)}% Daily
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                </div>

                {grabbing && grabStatusText && (
                  <p className="mt-2 text-xs font-medium text-emerald-300">{grabStatusText}</p>
                )}

                {workingBalance < minRequiredBalance && (
                  <div className="mt-3 space-y-2.5">
                    <p className="text-xs text-[#d6b2b2] font-medium leading-snug">
                      Balance ({formatVal(workingBalance)}) is below the {minRequiredBalance.toLocaleString()} ETB minimum.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('finance')}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 mx-auto shadow-md active:scale-95 transition-transform bg-emerald-600 text-white"
                    >
                      <Wallet size={14} />
                      <span>Deposit ETB (CBE)</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-[11px] text-[#9BA3B4] leading-relaxed">
            Profit is calculated strictly on your <strong className="text-[#F7F3EA]">ETB</strong> balance at your ETB VIP rate and compounds daily in <strong className="text-[#F7F3EA]">ETB</strong>.
          </p>
        </div>
      </section>

      {/* 3. ETB VIP Earning Tiers Table */}
      <section className="rounded-3xl mng-card p-4 space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-emerald-400" />
            <h3 className="font-display text-sm font-bold text-[#F7F3EA]">ETB VIP Package Ranges</h3>
          </div>
          <span className="text-[10px] text-[#9BA3B4]">Daily Compounding</span>
        </div>

        <div className="space-y-2">
          {activeTierList.map((tier, idx) => {
            const isCurrent = tier.level === currentVipLevel;
            const rangeStr =
              idx < activeTierList.length - 1
                ? `${tier.minBalance.toLocaleString()} – ${(tier.maxBalance - 1).toLocaleString()} ETB`
                : `${tier.minBalance.toLocaleString()} – ${tier.maxBalance.toLocaleString()} ETB`;

            return (
              <div
                key={tier.level}
                className={`p-3 rounded-2xl flex items-center justify-between border transition-colors ${
                  isCurrent
                    ? 'bg-[#0b231b] border-emerald-500/50'
                    : 'bg-[#0c0f17] border-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                      isCurrent ? 'bg-emerald-600 text-white' : 'bg-[#161b29] text-[#9BA3B4]'
                    }`}
                  >
                    {tier.level}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#F7F3EA]">{tier.name}</span>
                      {isCurrent && <span className="text-[10px] font-semibold text-emerald-300">· Active</span>}
                    </div>
                    <span className="text-[10px] text-[#9BA3B4] block mt-0.5 truncate">
                      {rangeStr} · {tier.minDirectMembers > 0 ? `${tier.minDirectMembers} valid direct` : 'Auto by balance'}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <span className={`font-mono tabular-nums text-sm font-bold ${isCurrent ? 'text-emerald-300' : 'text-[#d6dce6]'}`}>
                    {(tier.dailyRate * 100).toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-[#7e8799] block">Daily</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Platform Rules */}
      <section className="rounded-3xl mng-card p-4 space-y-2.5 text-xs text-[#c9d0dc]">
        <div className="flex items-center gap-2 text-[#F7F3EA] font-bold pb-2 border-b border-white/[0.07]">
          <Shield size={15} className="text-emerald-400" />
          <span className="font-display">Ethiopian Birr (ETB) VIP Grab Rules</span>
        </div>
        <ul className="space-y-1.5 text-[11px] text-[#9BA3B4] leading-relaxed list-disc list-inside">
          <li><strong className="text-[#F7F3EA]">ETB Exclusive System:</strong> All balances, deposits, daily profits, commissions, and withdrawals operate in Ethiopian Birr (ETB).</li>
          <li><strong className="text-[#F7F3EA]">Non-Overlapping ETB VIP Boundaries:</strong> VIP 1 (2k–99.9k @ 3%), VIP 2 (100k–249.9k @ 4%), VIP 3 (250k–499.9k @ 5%), VIP 4 (500k–1.99M @ 6%), VIP 5 (2M–5M ETB @ 7%).</li>
          <li><strong className="text-[#F7F3EA]">Automatic Daily Compounding:</strong> Credited once every 24-hour UTC cycle directly to your investment balance so the next day earns profit on profit.</li>
          <li><strong className="text-[#F7F3EA]">Team Task Commission:</strong> Level A (16%), Level B (8%), Level C (4%) credit automatically in ETB on completed tasks.</li>
        </ul>
      </section>
    </div>
  );
};
