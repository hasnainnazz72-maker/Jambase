import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users,
  Gift,
  Crown,
  CheckCircle2,
  Clock,
  Lock,
  Copy,
  Check,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Trophy,
  Loader2,
  History
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  User,
  TeamRewardMilestoneView,
  TeamRewardClaim,
  TeamRewardsDashboardSummary
} from '../../types';
import { api } from '../../services/api';
import { DEFAULT_TEAM_REWARD_MILESTONES } from '../../data/teamRewardsDefaults';
import { getCanonicalSiteUrl } from '../../utils/siteUrl';
import { formatUtcDateTime } from '../../utils/utcTime';
import { TeamRewardsTrophyGraphic } from './TeamRewardsTrophyGraphic';
import { TeamRewardsPromoBanner } from './TeamRewardsPromoBanner';

interface TeamAchievementSectionProps {
  user: User | null;
  onRefresh: () => void;
  onNavigateTab?: (tab: any) => void;
}

const buildFallbackMilestones = (): TeamRewardMilestoneView[] =>
  DEFAULT_TEAM_REWARD_MILESTONES.map((m) => ({
    ...m,
    status: 'LOCKED' as const,
    progressMembers: 0,
    remainingMembers: m.requiredMembers,
    progressPercent: 0
  }));

export const TeamAchievementSection: React.FC<TeamAchievementSectionProps> = ({
  user,
  onRefresh,
  onNavigateTab
}) => {
  const [milestones, setMilestones] = useState<TeamRewardMilestoneView[]>(buildFallbackMilestones);
  const [claims, setClaims] = useState<TeamRewardClaim[]>([]);
  const [summary, setSummary] = useState<TeamRewardsDashboardSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const claimInFlightRef = useRef(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showAllClaims, setShowAllClaims] = useState(false);
  const promoRef = useRef<HTMLDivElement | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!user?.id) {
      setMilestones(buildFallbackMilestones());
      setClaims([]);
      setSummary(null);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getTeamRewardsDashboard();
      if (res?.milestones?.length) {
        setMilestones(res.milestones);
      }
      setClaims(Array.isArray(res?.claims) ? res.claims : []);
      if (res?.summary) {
        setSummary(res.summary);
      }
    } catch (err: any) {
      // Preserve clean fallback table if offline or unauthenticated
      setFeedback((prev) => prev || { text: err?.message || 'Unable to sync team reward data right now.', isError: true });
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, user?.etbBalance]);

  const referralCode = user?.referralCode || 'MNG888';
  const inviteLink = `${getCanonicalSiteUrl()}?ref=${referralCode}`;

  const totalAbcActive = summary?.totalAbcActiveMembers ?? 0;
  const levelAActive = summary?.levelAActiveMembers ?? 0;
  const levelBActive = summary?.levelBActiveMembers ?? 0;
  const levelCActive = summary?.levelCActiveMembers ?? 0;
  const currentAchievement = summary?.currentAchievementTitle ?? 'Starter Leader';
  const nextTarget = summary?.nextMilestoneTarget ?? (milestones[0]?.requiredMembers ?? 10);
  const nextReward = summary?.nextMilestoneReward ?? (milestones[0]?.rewardAmount ?? 5000);
  const progressPercent = summary?.progressPercent ?? 0;
  const totalEarnedEtb = summary?.totalRewardsEarnedEtb ?? 0;
  const totalClaimedEtb = summary?.totalRewardsClaimedEtb ?? 0;
  const allCompleted = summary ? summary.nextMilestoneTarget === null && totalAbcActive > 0 : false;

  // SVG progress ring geometry
  const ringSize = 62;
  const ringStroke = 6;
  const ringRadius = (ringSize - ringStroke) / 2;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (Math.min(100, Math.max(0, progressPercent)) / 100) * ringCircumference;

  const formatEtb = (val: number) => `${Number(val || 0).toLocaleString()} ETB`;

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleClaim = async (m: TeamRewardMilestoneView) => {
    if (!user?.id || claimInFlightRef.current || m.status !== 'AVAILABLE') return;
    claimInFlightRef.current = true;
    setClaimingId(m.id);
    setFeedback(null);

    try {
      const res = await api.claimTeamReward(m.id);
      if (res.milestones?.length) setMilestones(res.milestones);
      if (Array.isArray(res.claims)) setClaims(res.claims);
      if (res.summary) setSummary(res.summary);

      if (res.status === 'claimed') {
        confetti({
          particleCount: 100,
          spread: 74,
          origin: { y: 0.6 },
          colors: ['#D8B268', '#F0D395', '#FFF0C4', '#9C7432']
        });
      }
      setFeedback({
        text: res.message || `Reward processed for ${m.requiredMembers.toLocaleString()} active ABC members.`
      });
      onRefresh();
    } catch (err: any) {
      setFeedback({
        text: err?.message || 'Unable to claim this milestone reward right now.',
        isError: true
      });
    } finally {
      claimInFlightRef.current = false;
      setClaimingId(null);
    }
  };

  const visibleClaims = showAllClaims ? claims : claims.slice(0, 5);

  return (
    <div id="team-achievement-section" className="space-y-4">
      {/* 1. LUXURY HERO CARD — Matches attached MNG Music black-and-gold reference */}
      <section className="relative overflow-hidden rounded-3xl border border-[#D8B268]/50 bg-[#07080b] shadow-[0_20px_48px_rgba(0,0,0,0.75)]">
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 82% 28%, rgba(240,211,149,0.2), transparent 50%), radial-gradient(ellipse at 12% 15%, rgba(216,178,104,0.14), transparent 45%), linear-gradient(150deg, #1b150c 0%, #090b0f 48%, #0e0c09 100%)'
          }}
        />
        <div className="relative z-10 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-1.5 min-w-0 flex-1">
              <h1 className="font-display text-2xl sm:text-[26px] font-extrabold leading-[1.08] tracking-tight text-[#F7F3EA]">
                Team Achievement
                <span className="block mng-gold-text">&amp; Rewards</span>
              </h1>
              <div className="w-24 h-0.5 bg-gradient-to-r from-[#F0D395] via-[#D8B268] to-transparent rounded-full" />
              <p className="text-xs font-medium text-[#DED8C8] leading-snug pt-0.5">
                Grow Your Team, Unlock <strong className="text-[#F0D395]">Bigger Rewards!</strong>
              </p>
              <div className="text-[10px] text-[#B8AE98] flex items-center gap-1.5 pt-0.5">
                <span>A + B + C Verified Active</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => promoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="text-[#F0D395] hover:text-[#FFF0C4] font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Promo Chart
                </button>
              </div>
            </div>

            <div className="flex flex-col items-end shrink-0 gap-1">
              <TeamRewardsTrophyGraphic
                className="w-28 h-24 sm:w-36 sm:h-32 drop-shadow-[0_12px_26px_rgba(216,178,104,0.28)]"
                ribbonText="ABC Member G's"
              />
            </div>
          </div>

          {/* Invite Link & Code Copy Strip */}
          <div className="p-3 rounded-2xl bg-[#050609]/90 border border-[#D8B268]/25 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#B8AE98] font-medium">Your Invitation Code</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(referralCode, 'code')}
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#F0D395] hover:text-white transition-colors cursor-pointer"
                >
                  <span>{referralCode}</span>
                  {copiedKey === 'code' ? <Check size={12} className="text-[#F8E5B6]" /> : <Copy size={12} />}
                </button>
                <button
                  type="button"
                  onClick={loadDashboard}
                  disabled={loading}
                  aria-label="Refresh ABC Team Achievement Data"
                  className="p-1 text-[#D8B268] hover:text-[#FFF0C4] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-2.5 py-2 rounded-xl bg-[#0f1218] border border-white/[0.06] font-mono text-[10px] text-[#d5cfbf] truncate">
                {inviteLink}
              </div>
              <button
                type="button"
                id="abc-team-copy-link-btn"
                onClick={() => handleCopy(inviteLink, 'link')}
                className="min-h-[38px] px-3.5 py-2 rounded-xl mng-gold-surface text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-[0.98] transition-transform cursor-pointer"
              >
                {copiedKey === 'link' ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedKey === 'link' ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
            feedback.isError
              ? 'bg-[#1f0c0c]/90 border-red-500/45 text-red-200'
              : 'bg-[#18130a]/95 border-[#D8B268]/55 text-[#F8E5B6]'
          }`}
        >
          {feedback.isError ? (
            <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 size={16} className="text-[#F0D395] shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed font-medium">{feedback.text}</span>
        </div>
      )}

      {/* Eligibility Paused Notice */}
      {summary && !summary.isEligible && (
        <div className="p-3.5 rounded-2xl bg-[#1f120a] border border-[#D8B268]/45 text-xs text-[#F0D395] flex items-start gap-2.5">
          <Lock size={15} className="text-[#D8B268] shrink-0 mt-0.5" />
          <div>
            <strong className="block font-bold">Team Reward Claims Paused</strong>
            <span className="text-[#D6C7A9] text-[11px]">
              {summary.ineligibilityReason || 'Please contact official support for eligibility verification.'}
            </span>
          </div>
        </div>
      )}

      {/* 2. MEMBER DASHBOARD STATS STRIP — Exact luxury black-and-gold rhythm from screenshot */}
      <section className="rounded-3xl bg-[#0b0d12] border border-[#D8B268]/38 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.6)] space-y-3.5">
        <div className="grid grid-cols-[1.1fr_1.15fr_auto] items-center gap-2.5 sm:gap-4">
          {/* Your Team (ABC Active) */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D8B268]/12 border border-[#D8B268]/30 flex items-center justify-center shrink-0">
              <Users size={18} className="text-[#F0D395]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-[#C8C0AE] leading-tight">Your Team</div>
              <div className="font-mono tabular-nums text-xl sm:text-2xl font-extrabold text-[#F8E5B6] leading-tight">
                {totalAbcActive.toLocaleString()}
              </div>
              <div className="text-[9.5px] text-[#9E9686] leading-tight truncate">
                Active Members
              </div>
            </div>
          </div>

          {/* Next Reward */}
          <div className="flex items-center gap-2 min-w-0 pl-2.5 border-l border-[#D8B268]/20">
            <div className="w-9 h-9 rounded-xl bg-[#D8B268]/12 border border-[#D8B268]/30 flex items-center justify-center shrink-0">
              <Gift size={18} className="text-[#F0D395]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-[#C8C0AE] leading-tight">Next Reward</div>
              <div className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-[#F0D395] leading-tight truncate">
                {allCompleted ? 'All Unlocked' : formatEtb(nextReward)}
              </div>
              <div className="text-[9.5px] text-[#9E9686] leading-tight truncate">
                {allCompleted ? 'Top Rank Reached' : `at ${nextTarget.toLocaleString()} Members`}
              </div>
            </div>
          </div>

          {/* Progress Ring */}
          <div className="flex flex-col items-center pl-2 border-l border-[#D8B268]/20 shrink-0">
            <div className="relative" style={{ width: ringSize, height: ringSize }}>
              <svg width={ringSize} height={ringSize} className="-rotate-90">
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={ringRadius}
                  fill="none"
                  stroke="#22252d"
                  strokeWidth={ringStroke}
                />
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={ringRadius}
                  fill="none"
                  stroke="#F0D395"
                  strokeWidth={ringStroke}
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-500 ease-out"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center font-mono tabular-nums text-xs font-extrabold text-[#F7F3EA]">
                {progressPercent}%
              </span>
            </div>
            <span className="text-[9.5px] text-[#C8C0AE] mt-0.5">Progress</span>
          </div>
        </div>

        {/* Hairline Divider + Level A/B/C Breakdown & Totals */}
        <div className="pt-3 border-t border-[#D8B268]/18 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] text-[#C5BDA9]">
          <div className="font-mono tabular-nums">
            <span className="text-[#9E9686] font-sans">Levels: </span>
            <strong className="text-[#F8E5B6]">A {levelAActive}</strong>
            <span aria-hidden="true" className="mx-1 text-[#6e6759]">·</span>
            <strong className="text-[#F8E5B6]">B {levelBActive}</strong>
            <span aria-hidden="true" className="mx-1 text-[#6e6759]">·</span>
            <strong className="text-[#F8E5B6]">C {levelCActive}</strong>
          </div>
          <div className="font-mono tabular-nums">
            <span className="text-[#9E9686] font-sans">Rank: </span>
            <strong className="text-[#F0D395] font-sans">{currentAchievement}</strong>
          </div>
        </div>

        {/* Earned & Claimed Compact Summary Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="px-3 py-2.5 rounded-2xl bg-[#111319] border border-[#D8B268]/22">
            <span className="text-[10px] text-[#B8AE98] block">Total Rewards Earned</span>
            <span className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-[#F8E5B6] mt-0.5 block truncate">
              {formatEtb(totalEarnedEtb)}
            </span>
          </div>
          <div className="px-3 py-2.5 rounded-2xl bg-[#14110b] border border-[#D8B268]/32">
            <span className="text-[10px] text-[#D8B268] block">Total Rewards Claimed</span>
            <span className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-[#F0D395] mt-0.5 block truncate">
              {formatEtb(totalClaimedEtb)}
            </span>
          </div>
        </div>
      </section>

      {/* 3. TEAM REWARD MILESTONES PANEL — Direct luxury match of reference screenshot */}
      <section className="rounded-3xl bg-[#090b10] border border-[#D8B268]/42 overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.72)]">
        <div className="flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-transparent via-[#D8B268]/18 to-transparent border-b border-[#D8B268]/30">
          <Crown size={15} className="text-[#F0D395]" />
          <h2 className="font-display text-sm sm:text-base font-extrabold text-[#F8E5B6] tracking-wide">
            Team Reward Milestones
          </h2>
          <Crown size={15} className="text-[#F0D395]" />
        </div>

        <div className="divide-y divide-[#D8B268]/15">
          {milestones.map((m) => {
            const isClaimed = m.status === 'CLAIMED';
            const isAvailable = m.status === 'AVAILABLE';
            const isPending = m.status === 'PENDING';
            const isClaiming = claimingId === m.id;
            const isNextLocked = m.status === 'LOCKED' && summary?.nextMilestoneTarget === m.requiredMembers;

            return (
              <div
                key={m.id}
                id={`abc-milestone-row-${m.requiredMembers}`}
                className={`px-3 sm:px-4 py-3 transition-colors ${
                  isAvailable
                    ? 'bg-gradient-to-r from-[#241b0c]/85 via-[#18130a]/90 to-[#0e0d0a]'
                    : isClaimed
                    ? 'bg-[#12100a]/80'
                    : isNextLocked
                    ? 'bg-[#101217]/90'
                    : 'bg-transparent hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {/* Left: Target Active Members */}
                  <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
                    <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#F8E5B6] whitespace-nowrap">
                      {m.requiredMembers.toLocaleString()}
                    </span>
                    <span className="text-[10px] sm:text-xs text-[#C8C0AE] whitespace-nowrap">
                      Members
                    </span>
                    <ArrowRight size={12} className="text-[#D8B268]/70 shrink-0 hidden sm:inline" />
                  </div>

                  {/* Middle: ETB Reward Amount */}
                  <div className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#F0D395] whitespace-nowrap text-right flex-1 pr-1 sm:pr-2">
                    {formatEtb(m.rewardAmount)}
                  </div>

                  {/* Right: Action Button / Status */}
                  <div className="shrink-0">
                    {isClaimed ? (
                      <span className="min-h-[36px] min-w-[106px] sm:min-w-[122px] px-3 py-1.5 rounded-full bg-[#1a160d] border border-[#D8B268]/45 text-[#F0D395] text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap">
                        <CheckCircle2 size={12} className="text-[#F0D395]" />
                        <span>CLAIMED</span>
                      </span>
                    ) : isPending ? (
                      <span className="min-h-[36px] min-w-[106px] sm:min-w-[122px] px-3 py-1.5 rounded-full bg-[#1a150b] border border-[#D8B268]/35 text-[#E5C178] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap">
                        <Clock size={12} />
                        <span>PENDING</span>
                      </span>
                    ) : isAvailable ? (
                      <button
                        type="button"
                        id={`claim-abc-milestone-${m.requiredMembers}`}
                        onClick={() => handleClaim(m)}
                        disabled={isClaiming}
                        className="min-h-[40px] min-w-[112px] sm:min-w-[128px] px-3.5 py-2 rounded-full mng-gold-surface border border-[#FFF2CC]/55 text-[10.5px] sm:text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-[0_6px_18px_rgba(216,178,104,0.28)] active:scale-[0.97] transition-transform disabled:opacity-60 cursor-pointer"
                      >
                        {isClaiming ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Gift size={12} />
                        )}
                        <span>{isClaiming ? 'Claiming...' : 'Claim Reward'}</span>
                      </button>
                    ) : (
                      <span className="min-h-[36px] min-w-[106px] sm:min-w-[122px] px-3 py-1.5 rounded-full bg-[#14161c] border border-white/[0.08] text-[#8d9098] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap">
                        <Lock size={11} />
                        <span>LOCKED</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Secondary context line for Active, Available, Next Locked, or Rejected */}
                {(isNextLocked || isAvailable || m.rejectReason || isClaimed) && (
                  <div className="mt-1.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-[#9E9686]">
                      <span>
                        {isClaimed ? (
                          <span className="text-[#D8B268]">
                            {m.title}
                            {m.claimedAt ? ` · ${formatUtcDateTime(m.claimedAt)}` : ''}
                          </span>
                        ) : isAvailable ? (
                          <span className="text-[#F8E5B6] font-semibold">
                            AVAILABLE · {m.title} unlocked! Tap to credit ETB wallet
                          </span>
                        ) : m.rejectReason ? (
                          <span className="text-red-300">
                            Previous review: {m.rejectReason}
                          </span>
                        ) : (
                          <span>
                            {m.title} · {m.remainingMembers.toLocaleString()} more verified active ABC needed
                          </span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-[#C8C0AE] shrink-0 ml-2">
                        {m.progressPercent}%
                      </span>
                    </div>

                    {isNextLocked && (
                      <div className="h-1.5 rounded-full bg-[#1a1d24] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#9C7432] via-[#D8B268] to-[#F8E5B6] transition-all duration-500"
                          style={{ width: `${m.progressPercent}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. TEAM REWARD CLAIM & TRANSACTION HISTORY */}
      <section className="rounded-3xl bg-[#0b0d12] border border-[#D8B268]/28 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-xs sm:text-sm font-bold text-[#F7F3EA] flex items-center gap-2">
            <History size={15} className="text-[#D8B268]" />
            <span>Team Reward History</span>
          </h3>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('finance')}
              className="text-[11px] font-semibold text-[#F0D395] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ETB Wallet</span>
              <ArrowRight size={12} />
            </button>
          )}
        </div>

        {claims.length === 0 ? (
          <div className="py-5 px-3 text-center text-[11px] text-[#9E9686] border border-dashed border-[#D8B268]/20 rounded-2xl">
            <Trophy size={20} className="mx-auto text-[#D8B268]/60 mb-1.5" />
            <p>No team achievement rewards claimed yet. Reach 10 verified active A + B + C members to unlock your first 5,000 ETB reward.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {visibleClaims.map((c) => (
              <div key={c.id} className="py-2.5 flex items-start justify-between gap-3 text-[11px]">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold text-[#F7F3EA] truncate">
                    {c.requiredMembers.toLocaleString()} Active ABC · {c.milestoneTitle}
                  </div>
                  <div className="text-[10px] text-[#9E9686] font-mono tabular-nums">
                    A {c.levelACountAtClaim} + B {c.levelBCountAtClaim} + C {c.levelCCountAtClaim} = {c.verifiedAbcCountAtClaim}
                    {c.transactionId ? ` · TX ${c.transactionId}` : ''}
                  </div>
                  <div className="text-[10px] text-[#7e7769] font-mono">
                    {formatUtcDateTime(c.processedAt || c.createdAt)}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <div className="font-mono tabular-nums font-extrabold text-[#F0D395]">
                    +{formatEtb(c.rewardAmount)}
                  </div>
                  <div
                    className={`text-[9.5px] font-bold uppercase tracking-wider ${
                      c.status === 'claimed'
                        ? 'text-[#F0D395]'
                        : c.status === 'pending'
                        ? 'text-[#D8B268]'
                        : 'text-red-300'
                    }`}
                  >
                    {c.status}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {claims.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAllClaims((v) => !v)}
            className="w-full py-2 text-[11px] font-semibold text-[#F0D395] hover:text-white border-t border-white/[0.06] cursor-pointer"
          >
            {showAllClaims ? 'Show Less' : `View All ${claims.length} Records`}
          </button>
        )}
      </section>

      {/* 5. SEPARATE PROMOTIONAL FLEX BANNER */}
      <div ref={promoRef} className="pt-1">
        <TeamRewardsPromoBanner
          milestones={milestones}
          inviteLink={inviteLink}
        />
      </div>

      {/* 6. RULES & SAFETY DISCLOSURE */}
      <section className="rounded-3xl bg-[#0b0d12] border border-white/[0.08] p-4 space-y-2">
        <h3 className="font-display text-xs font-bold text-[#F7F3EA]">Team Achievement Conditions</h3>
        <ul className="space-y-1.5 text-[11px] text-[#A8A194] leading-relaxed list-disc list-inside">
          <li>Counts only <strong className="text-[#F7F3EA]">verified active members</strong> across your A + B + C downline levels combined.</li>
          <li>Each milestone reward is <strong className="text-[#F7F3EA]">claimable once</strong> and verified on the server to prevent duplicates.</li>
          <li>Approved rewards are credited directly to your existing <strong className="text-[#F0D395]">ETB wallet</strong>.</li>
        </ul>
      </section>
    </div>
  );
};
