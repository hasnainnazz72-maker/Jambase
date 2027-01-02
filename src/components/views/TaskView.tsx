import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Gift,
  CheckCircle2,
  Clock,
  Lock,
  Copy,
  Check,
  Award,
  AlertCircle,
  Sparkles,
  RefreshCw,
  ArrowRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { TaskItem, User, TaskReferralSummary } from '../../types';
import { api } from '../../services/api';
import { getCanonicalSiteUrl } from '../../utils/siteUrl';
import { TeamAchievementSection } from '../tasks/TeamAchievementSection';

interface TaskViewProps {
  tasks: TaskItem[];
  user: User | null;
  onRefresh: () => void;
  onNavigateTab?: (tab: any) => void;
}

const FALLBACK_MILESTONES: TaskItem[] = [
  {
    id: 'task-invite-5',
    title: 'Invite 5 Verified Direct Members',
    description: 'Invite 5 unique registered members who complete ETB verification.',
    rewardAmount: 2000,
    rewardType: 'balance',
    currency: 'ETB',
    progress: 0,
    maxProgress: 5,
    isCompleted: false,
    isClaimed: false,
    icon: 'Users',
    category: 'growth',
    status: 'pending',
    remainingMembers: 5
  },
  {
    id: 'task-invite-10',
    title: 'Invite 10 Verified Direct Members',
    description: 'Grow your direct team to 10 verified unique members to unlock 5,000 ETB.',
    rewardAmount: 5000,
    rewardType: 'balance',
    currency: 'ETB',
    progress: 0,
    maxProgress: 10,
    isCompleted: false,
    isClaimed: false,
    icon: 'Users',
    category: 'growth',
    status: 'pending',
    remainingMembers: 10
  },
  {
    id: 'task-invite-20',
    title: 'Invite 20 Verified Direct Members',
    description: 'Reach 20 verified unique direct members for a 20,000 ETB milestone bonus.',
    rewardAmount: 20000,
    rewardType: 'balance',
    currency: 'ETB',
    progress: 0,
    maxProgress: 20,
    isCompleted: false,
    isClaimed: false,
    icon: 'Users',
    category: 'growth',
    status: 'pending',
    remainingMembers: 20
  },
  {
    id: 'task-invite-50',
    title: 'Invite 50 Verified Direct Members',
    description: 'Build an elite network of 50 verified direct members for 50,000 ETB.',
    rewardAmount: 50000,
    rewardType: 'balance',
    currency: 'ETB',
    progress: 0,
    maxProgress: 50,
    isCompleted: false,
    isClaimed: false,
    icon: 'Users',
    category: 'growth',
    status: 'pending',
    remainingMembers: 50
  }
];

export const TaskView: React.FC<TaskViewProps> = ({
  tasks: initialTasks,
  user,
  onRefresh,
  onNavigateTab
}) => {
  const [sectionTab, setSectionTab] = useState<'team_abc' | 'direct'>('team_abc');
  const [tasks, setTasks] = useState<TaskItem[]>(
    initialTasks && initialTasks.length > 0 ? initialTasks : FALLBACK_MILESTONES
  );
  const [summary, setSummary] = useState<TaskReferralSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const dash = await api.getTasksDashboard();
      if (dash?.tasks?.length) {
        setTasks(dash.tasks);
      }
      if (dash?.summary) {
        setSummary(dash.summary);
      }
    } catch {
      try {
        const list = await api.getTasks();
        if (list?.length) setTasks(list);
      } catch {}
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, user?.id, user?.etbBalance]);

  const referralCode = user?.referralCode || 'MNG888';
  const inviteOrigin = getCanonicalSiteUrl();
  const inviteLink = `${inviteOrigin}?ref=${referralCode}`;

  const verifiedDirect = summary?.verifiedDirectReferrals ?? user?.validDirectMembersCount ?? 0;
  const totalDirect = summary?.totalDirectReferrals ?? verifiedDirect;

  const computedAvailable = tasks
    .filter((t) => (t.isCompleted || verifiedDirect >= t.maxProgress) && !t.isClaimed)
    .reduce((sum, t) => sum + t.rewardAmount, 0);
  const computedClaimed = tasks.filter((t) => t.isClaimed).reduce((sum, t) => sum + t.rewardAmount, 0);

  const availableRewards = summary?.availableRewardsEtb ?? computedAvailable;
  const claimedRewards = summary?.claimedRewardsEtb ?? computedClaimed;

  const sortedTasks = [...tasks].sort((a, b) => a.maxProgress - b.maxProgress);
  const nextMilestone =
    sortedTasks.find((t) => verifiedDirect < t.maxProgress) ||
    sortedTasks.find((t) => !t.isClaimed) ||
    sortedTasks[sortedTasks.length - 1];

  const remainingForNext =
    summary?.remainingMembersForNextReward ??
    (nextMilestone ? Math.max(0, nextMilestone.maxProgress - verifiedDirect) : 0);

  const nextTarget = nextMilestone?.maxProgress || 50;
  const overallProgressPct = Math.min(100, Math.round((verifiedDirect / nextTarget) * 100));
  const maxMilestoneTarget = sortedTasks[sortedTasks.length - 1]?.maxProgress || 50;
  const ladderProgressPct = Math.min(100, Math.round((verifiedDirect / maxMilestoneTarget) * 100));

  const formatEtb = (val: number) => `${Number(val || 0).toLocaleString()} ETB`;

  const handleCopy = (value: string, key: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleClaim = async (task: TaskItem) => {
    if (claimingId || task.isClaimed) return;
    setClaimingId(task.id);
    setFeedback(null);

    try {
      const res = await api.claimTask(task.id);
      confetti({
        particleCount: 95,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#D8B268', '#F0D395', '#10B981', '#34D399']
      });
      setFeedback({
        text: res.message || `Congratulations! ${formatEtb(task.rewardAmount)} credited directly to your ETB wallet.`
      });
      await loadDashboard();
      onRefresh();
    } catch (err: any) {
      setFeedback({
        text: err?.message || 'Unable to claim reward right now. Please verify referral eligibility.',
        isError: true
      });
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div id="task-view-container" className="pb-28 space-y-4">
      {/* Luxury Black & Gold Task Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#0b0d12] border border-[#D8B268]/30">
        <button
          type="button"
          id="task-tab-team-abc"
          onClick={() => setSectionTab('team_abc')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-[11px] font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
            sectionTab === 'team_abc'
              ? 'mng-gold-surface shadow-[0_4px_14px_rgba(216,178,104,0.22)]'
              : 'text-[#C5BDA9] hover:text-[#F8E5B6]'
          }`}
        >
          ABC Team Rewards
        </button>
        <button
          type="button"
          id="task-tab-direct"
          onClick={() => setSectionTab('direct')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-[11px] font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
            sectionTab === 'direct'
              ? 'mng-gold-surface shadow-[0_4px_14px_rgba(216,178,104,0.22)]'
              : 'text-[#C5BDA9] hover:text-[#F8E5B6]'
          }`}
        >
          Direct Milestones
        </button>
      </div>

      {sectionTab === 'team_abc' ? (
        <TeamAchievementSection
          user={user}
          onRefresh={onRefresh}
          onNavigateTab={onNavigateTab}
        />
      ) : (
      <>
      {/* 1. Hero Header Card */}
      <section className="relative overflow-hidden rounded-3xl mng-card-gold border border-[#D8B268]/40 p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)]">
        <div
          className="absolute -top-20 -right-20 w-52 h-52 rounded-full pointer-events-none opacity-35"
          style={{
            background: 'radial-gradient(circle, rgba(16,185,129,0.5), rgba(216,178,104,0.2) 55%, transparent 75%)'
          }}
        />
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#F0D395]">
              <Award size={12} className="text-[#D8B268]" />
              <span>MNG MUSIC · ETB Rewards</span>
            </div>
            <h1 className="font-display text-xl font-extrabold text-[#F7F3EA] leading-tight">
              Referral Task Center
            </h1>
            <p className="text-[11px] text-[#aeb6c6] leading-relaxed">
              Invite verified direct members to unlock up to <strong className="text-emerald-300">77,000 ETB</strong> in one-time milestone rewards.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            aria-label="Refresh Task Progress"
            className="w-9 h-9 rounded-xl bg-[#0b0f17]/80 border border-white/10 hover:border-[#D8B268]/50 text-[#D8B268] flex items-center justify-center shrink-0 transition-colors"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Invite Link & Code Copy Box */}
        <div className="relative z-10 mt-4 p-3 rounded-2xl bg-[#07090e]/85 border border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#9BA3B4] font-medium">Your Invitation Code</span>
            <button
              type="button"
              onClick={() => handleCopy(referralCode, 'code')}
              className="inline-flex items-center gap-1 font-mono font-bold text-[#F0D395] hover:text-white transition-colors"
            >
              <span>{referralCode}</span>
              {copiedKey === 'code' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 px-2.5 py-2 rounded-xl bg-[#0f141f] border border-white/[0.06] font-mono text-[10px] text-[#c9d0dc] truncate">
              {inviteLink}
            </div>
            <button
              type="button"
              id="task-copy-invite-link-btn"
              onClick={() => handleCopy(inviteLink, 'link')}
              className="px-3.5 py-2 rounded-xl mng-gold-surface text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
            >
              {copiedKey === 'link' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === 'link' ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
            feedback.isError
              ? 'bg-red-950/60 border-red-500/45 text-red-200'
              : 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
          }`}
        >
          {feedback.isError ? (
            <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed font-medium">{feedback.text}</span>
        </div>
      )}

      {/* 2. Referral Dashboard Stats */}
      <section className="rounded-3xl mng-card p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-[#F7F3EA] flex items-center gap-2">
            <Users size={16} className="text-emerald-400" />
            <span>Referral Dashboard</span>
          </h2>
          <span className="text-[10px] font-mono text-[#9BA3B4]">Live Verified Count</span>
        </div>

        {/* 4 Key KPI Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-2xl bg-[#0c1018] border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Total Direct Referrals</span>
            <span className="font-mono tabular-nums text-xl font-extrabold text-[#F7F3EA] mt-0.5 block">
              {totalDirect}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#071f17]/70 border border-emerald-500/30">
            <span className="text-[10px] text-emerald-300/90 block">Verified Direct Referrals</span>
            <span className="font-mono tabular-nums text-xl font-extrabold text-emerald-300 mt-0.5 block">
              {verifiedDirect}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#191510]/85 border border-[#D8B268]/35">
            <span className="text-[10px] text-[#E5C178] block">Available Rewards</span>
            <span className="font-mono tabular-nums text-base font-extrabold text-[#F0D395] mt-1 block truncate">
              {formatEtb(availableRewards)}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-[#0c1018] border border-white/[0.07]">
            <span className="text-[10px] text-[#9BA3B4] block">Claimed Rewards</span>
            <span className="font-mono tabular-nums text-base font-extrabold text-emerald-400 mt-1 block truncate">
              {formatEtb(claimedRewards)}
            </span>
          </div>
        </div>

        {/* Current Milestone Progress & Remaining Needed */}
        <div className="p-3.5 rounded-2xl bg-[#090d14] border border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#F7F3EA]">Current Milestone Progress</span>
            <span className="font-mono tabular-nums font-bold text-emerald-300">
              {verifiedDirect} / {nextTarget} Verified
            </span>
          </div>

          <div className="h-2.5 rounded-full bg-[#171d2a] overflow-hidden border border-white/[0.05]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-[#F0D395] transition-all duration-500"
              style={{ width: `${overallProgressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#9BA3B4]">
              {remainingForNext > 0 ? (
                <>
                  Need <strong className="text-[#F0D395] font-mono">{remainingForNext}</strong> more verified{' '}
                  {remainingForNext === 1 ? 'member' : 'members'} for next reward
                </>
              ) : (
                <span className="text-emerald-300 font-semibold">All referral milestones reached!</span>
              )}
            </span>
            <span className="font-mono font-bold text-[#D8B268]">{overallProgressPct}%</span>
          </div>

          {/* Mini 5 / 10 / 20 / 50 Step Ladder */}
          <div className="pt-1">
            <div className="relative h-1 rounded-full bg-[#171d2a]">
              <div
                className="h-full rounded-full bg-emerald-500/70 transition-all duration-500"
                style={{ width: `${ladderProgressPct}%` }}
              />
            </div>
            <div className="grid grid-cols-4 mt-2 text-center text-[10px] font-mono">
              {sortedTasks.map((m) => {
                const done = verifiedDirect >= m.maxProgress;
                return (
                  <div key={m.id} className={m.isClaimed ? 'text-emerald-400 font-bold' : done ? 'text-[#F0D395] font-bold' : 'text-[#6c7587]'}>
                    <div>{m.maxProgress}</div>
                    <div className="text-[9px] font-sans opacity-85">{(m.rewardAmount / 1000).toFixed(0)}k ETB</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Direct Referral Milestone Reward Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-sm font-bold text-[#F7F3EA] flex items-center gap-2">
            <Gift size={16} className="text-[#D8B268]" />
            <span>Direct Referral Milestones</span>
          </h2>
          <span className="text-[10px] text-[#9BA3B4]">One-Time ETB Payout</span>
        </div>

        <div className="space-y-3">
          {sortedTasks.map((task) => {
            const current = Math.min(verifiedDirect, task.maxProgress);
            const pct = Math.min(100, Math.round((verifiedDirect / task.maxProgress) * 100));
            const remaining = Math.max(0, task.maxProgress - verifiedDirect);
            const isClaimed = Boolean(task.isClaimed);
            const isEligible = !isClaimed && (task.isCompleted || verifiedDirect >= task.maxProgress);
            const isClaiming = claimingId === task.id;

            return (
              <article
                key={task.id}
                id={`milestone-card-${task.maxProgress}`}
                className={`rounded-3xl p-4 border transition-all space-y-3 shadow-[0_10px_28px_rgba(0,0,0,0.45)] ${
                  isClaimed
                    ? 'bg-[#0a1a15] border-emerald-500/35'
                    : isEligible
                    ? 'bg-gradient-to-br from-[#191610] via-[#12171d] to-[#0b1c17] border-[#D8B268]/60'
                    : 'bg-[#0d111a] border-white/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl border flex flex-col items-center justify-center shrink-0 font-mono ${
                        isClaimed
                          ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300'
                          : isEligible
                          ? 'mng-gold-surface border-[#F0D395]/60'
                          : 'bg-[#151a26] border-white/10 text-[#9BA3B4]'
                      }`}
                    >
                      <span className="text-sm font-extrabold leading-none">{task.maxProgress}</span>
                      <span className="text-[8px] font-sans font-bold uppercase tracking-wider mt-0.5">Direct</span>
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-display text-[13px] font-bold text-[#F7F3EA] leading-snug">
                        {task.maxProgress} Direct Members Invited
                      </h3>
                      <p className="text-[11px] text-[#9BA3B4] mt-0.5 leading-snug">
                        {task.description}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono tabular-nums text-base font-extrabold block ${
                        isClaimed ? 'text-emerald-400' : isEligible ? 'text-[#F0D395]' : 'text-[#F7F3EA]'
                      }`}
                    >
                      {task.rewardAmount.toLocaleString()}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-400/90">ETB</span>
                  </div>
                </div>

                {/* Progress Bar & Status */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-[#c9d0dc] tabular-nums">
                      {current} / {task.maxProgress} Verified ({pct}%)
                    </span>
                    {isClaimed ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                        <CheckCircle2 size={12} /> Claimed
                      </span>
                    ) : isEligible ? (
                      <span className="inline-flex items-center gap-1 text-[#F0D395] font-bold">
                        <Sparkles size={12} /> Ready to Claim
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#9BA3B4]">
                        <Clock size={12} /> {remaining} remaining
                      </span>
                    )}
                  </div>

                  <div className="h-2 rounded-full bg-[#181e2c] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isClaimed
                          ? 'bg-emerald-500'
                          : isEligible
                          ? 'bg-gradient-to-r from-[#D8B268] to-[#F0D395]'
                          : 'bg-emerald-600/70'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Action Button */}
                {isClaimed ? (
                  <div className="w-full py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
                    <CheckCircle2 size={14} />
                    <span>Reward Claimed ({formatEtb(task.rewardAmount)})</span>
                  </div>
                ) : isEligible ? (
                  <button
                    type="button"
                    id={`claim-task-${task.id}`}
                    onClick={() => handleClaim(task)}
                    disabled={isClaiming}
                    className="w-full py-3 rounded-xl mng-gold-surface border border-[#F8E5B6]/60 font-extrabold text-xs tracking-wide shadow-[0_10px_24px_rgba(216,178,104,0.28)] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-60"
                  >
                    <Sparkles size={14} />
                    <span>{isClaiming ? 'Verifying & Crediting...' : `Claim Reward · ${formatEtb(task.rewardAmount)}`}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 rounded-xl bg-[#151a26] border border-white/[0.06] text-[#7e8799] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed"
                  >
                    <Lock size={13} />
                    <span>Invite {remaining} more verified direct {remaining === 1 ? 'member' : 'members'}</span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. Reward Conditions */}
      <section className="rounded-3xl mng-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xs font-bold text-[#F7F3EA]">Important Reward Conditions</h3>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('finance')}
              className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
            >
              <span>ETB Wallet</span>
              <ArrowRight size={12} />
            </button>
          )}
        </div>
        <ul className="space-y-1.5 text-[11px] text-[#9BA3B4] leading-relaxed list-disc list-inside">
          <li>Only <strong className="text-[#F7F3EA]">verified direct referrals</strong> (unique registered members) count toward milestones.</li>
          <li>Each milestone reward can be <strong className="text-[#F7F3EA]">claimed once</strong> and is verified server-side against duplicate accounts.</li>
          <li>Claimed rewards are credited <strong className="text-emerald-300">directly to your ETB wallet</strong> immediately upon verification.</li>
        </ul>
      </section>
      </>
      )}
    </div>
  );
};
