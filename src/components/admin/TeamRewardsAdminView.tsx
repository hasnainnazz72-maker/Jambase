import React, { useState, useEffect, useCallback } from 'react';
import {
  Trophy,
  CheckCircle2,
  XCircle,
  Clock,
  Save,
  RotateCcw,
  RefreshCw,
  Plus,
  Trash2,
  Search,
  Users,
  History,
  Sliders,
  ShieldCheck,
  ShieldAlert,
  AlertCircle
} from 'lucide-react';
import {
  TeamRewardMilestone,
  TeamRewardClaim,
  AdminTeamRewardMemberEligibility,
  AdminTeamRewardsOverviewResponse
} from '../../types';
import { api } from '../../services/api';
import { formatUtcDateTime } from '../../utils/utcTime';

interface TeamRewardsAdminViewProps {
  onRefreshOverview?: () => void;
  onSetActionMsg?: (msg: { text: string; isError?: boolean } | null) => void;
}

export const TeamRewardsAdminView: React.FC<TeamRewardsAdminViewProps> = ({
  onRefreshOverview,
  onSetActionMsg
}) => {
  const [subTab, setSubTab] = useState<'milestones' | 'claims' | 'eligibility' | 'history'>('milestones');
  const [data, setData] = useState<AdminTeamRewardsOverviewResponse | null>(null);
  const [draftMilestones, setDraftMilestones] = useState<TeamRewardMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pending' | 'claimed' | 'rejected'>('all');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const notify = useCallback(
    (msg: { text: string; isError?: boolean }) => {
      setFeedback(msg);
      if (onSetActionMsg) onSetActionMsg(msg);
    },
    [onSetActionMsg]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminTeamRewards();
      setData(res);
      setDraftMilestones(res.milestones.map((m) => ({ ...m })));
    } catch (err: any) {
      notify({ text: err?.message || 'Failed to load ABC Team Rewards management data.', isError: true });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateDraftField = <K extends keyof TeamRewardMilestone>(
    id: string,
    field: K,
    value: TeamRewardMilestone[K]
  ) => {
    setDraftMilestones((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  };

  const handleAddMilestone = () => {
    const maxReq = draftMilestones.reduce((max, m) => Math.max(max, m.requiredMembers || 0), 0);
    const maxReward = draftMilestones.reduce((max, m) => Math.max(max, m.rewardAmount || 0), 0);
    const newId = `abc-team-custom-${Date.now()}`;
    setDraftMilestones((prev) => [
      ...prev,
      {
        id: newId,
        order: prev.length + 1,
        title: 'Custom Team Milestone',
        requiredMembers: maxReq + 1000,
        rewardAmount: maxReward + 100000,
        enabled: true,
        requiresApproval: false
      }
    ]);
  };

  const handleRemoveMilestone = (id: string) => {
    if (draftMilestones.length <= 1) {
      notify({ text: 'At least one milestone must remain configured.', isError: true });
      return;
    }
    setDraftMilestones((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSaveMilestones = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await api.updateAdminTeamRewardMilestones(draftMilestones);
      setDraftMilestones(res.milestones.map((m) => ({ ...m })));
      notify({ text: res.message || 'ABC Team Reward milestones saved.' });
      await loadData();
    } catch (err: any) {
      notify({ text: err?.message || 'Failed to save milestone configuration.', isError: true });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await api.resetAdminTeamRewardMilestones();
      setDraftMilestones(res.milestones.map((m) => ({ ...m })));
      notify({ text: res.message || 'Default 16 milestones restored.' });
      await loadData();
    } catch (err: any) {
      notify({ text: err?.message || 'Failed to reset milestones.', isError: true });
    } finally {
      setResetting(false);
    }
  };

  const handleClaimAction = async (claim: TeamRewardClaim, action: 'Approve' | 'Reject') => {
    if (processingId) return;
    let rejectReason: string | undefined;
    if (action === 'Reject') {
      rejectReason = window.prompt(`Enter rejection reason for claim ${claim.id} (${claim.username}):`) || 'Eligibility verification did not pass review.';
    }
    setProcessingId(claim.id);
    try {
      const res = await api.processAdminTeamRewardClaim(claim.id, action, rejectReason);
      notify({ text: res.message });
      await loadData();
      if (onRefreshOverview) onRefreshOverview();
    } catch (err: any) {
      notify({ text: err?.message || `Failed to ${action.toLowerCase()} claim.`, isError: true });
    } finally {
      setProcessingId(null);
    }
  };

  const handleToggleEligibility = async (member: AdminTeamRewardMemberEligibility) => {
    if (processingId) return;
    const nextEligible = !member.eligible;
    let reason: string | undefined;
    if (!nextEligible) {
      reason = window.prompt(`Enter reason for pausing team rewards for ${member.username}:`) || 'Paused for Admin eligibility audit.';
    }
    setProcessingId(member.userId);
    try {
      const res = await api.setAdminTeamRewardEligibility(member.userId, nextEligible, reason);
      notify({ text: res.message });
      await loadData();
    } catch (err: any) {
      notify({ text: err?.message || 'Failed to update member eligibility.', isError: true });
    } finally {
      setProcessingId(null);
    }
  };

  const pendingClaims = (data?.claims || []).filter((c) => c.status === 'pending');
  const filteredHistory = (data?.claims || []).filter((c) => {
    if (historyFilter !== 'all' && c.status !== historyFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.username.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q) ||
      c.milestoneTitle.toLowerCase().includes(q) ||
      (c.transactionId || '').toLowerCase().includes(q)
    );
  });

  const filteredMembers = (data?.members || []).filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.username.toLowerCase().includes(q) ||
      m.userId.toLowerCase().includes(q) ||
      (m.phone || '').toLowerCase().includes(q) ||
      (m.referralCode || '').toLowerCase().includes(q)
    );
  });

  const totals = data?.totals;

  return (
    <div id="admin-team-rewards-panel" className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 rounded-2xl bg-[#0c0e13] border border-[#D8B268]/35">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl mng-gold-surface flex items-center justify-center shrink-0">
            <Trophy size={22} />
          </div>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#F7F3EA]">
              ABC Team Achievement &amp; Rewards Management
            </h2>
            <p className="text-xs text-[#B8AE98] mt-0.5">
              Configure milestones, ETB payouts, approval mode, member eligibility, and review complete reward claim history (UTC).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-[#141720] border border-[#D8B268]/30 hover:border-[#D8B268]/60 text-[#F0D395] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
            feedback.isError
              ? 'bg-red-950/60 border-red-500/45 text-red-200'
              : 'bg-[#1a150b] border-[#D8B268]/50 text-[#F8E5B6]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.isError ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-[11px] opacity-80 hover:opacity-100 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#0e1016] border border-[#D8B268]/25">
          <div className="text-[11px] text-[#B8AE98]">Configured Tiers</div>
          <div className="font-mono tabular-nums text-2xl font-extrabold text-[#F8E5B6] mt-1">
            {totals?.enabledMilestones ?? draftMilestones.filter((m) => m.enabled).length}
            <span className="text-xs text-[#9E9686] font-normal"> / {totals?.totalMilestones ?? draftMilestones.length}</span>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#0e1016] border border-[#D8B268]/25">
          <div className="text-[11px] text-[#B8AE98]">Pending Approvals</div>
          <div className="font-mono tabular-nums text-2xl font-extrabold text-[#F0D395] mt-1">
            {totals?.pendingClaimsCount ?? 0}
          </div>
          <div className="text-[10px] font-mono text-[#9E9686] mt-0.5">
            {(totals?.totalPendingEtb ?? 0).toLocaleString()} ETB queued
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#0e1016] border border-[#D8B268]/25">
          <div className="text-[11px] text-[#B8AE98]">Total Claims Paid</div>
          <div className="font-mono tabular-nums text-2xl font-extrabold text-[#F8E5B6] mt-1">
            {totals?.claimedCount ?? 0}
          </div>
          <div className="text-[10px] font-mono text-[#9E9686] mt-0.5">
            Total ledger entries
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#15110a] border border-[#D8B268]/40">
          <div className="text-[11px] text-[#D8B268]">Total ETB Paid Out</div>
          <div className="font-mono tabular-nums text-xl font-extrabold text-[#F0D395] mt-1">
            {(totals?.totalClaimedEtb ?? 0).toLocaleString()} ETB
          </div>
          <div className="text-[10px] text-[#9E9686] mt-0.5">Verified ABC payouts</div>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {[
          { id: 'milestones', label: 'Milestones & Amounts', icon: Sliders },
          { id: 'claims', label: `Pending Approvals (${pendingClaims.length})`, icon: Clock },
          { id: 'eligibility', label: 'Member Eligibility', icon: Users },
          { id: 'history', label: `Reward History (${data?.claims.length ?? 0})`, icon: History }
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'mng-gold-surface'
                  : 'bg-[#11131a] border border-white/10 text-[#C5BDA9] hover:text-white'
              }`}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: MILESTONE CONFIGURATION */}
      {subTab === 'milestones' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#B8AE98]">
              Changes take effect immediately on the member website, Android app, and promotional banner. Existing claims are never modified.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddMilestone}
                className="px-3 py-2 rounded-xl bg-[#141720] border border-[#D8B268]/35 text-[#F0D395] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Add Tier</span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                disabled={resetting}
                className="px-3 py-2 rounded-xl bg-[#141720] border border-white/15 text-[#C5BDA9] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={13} />
                <span>{resetting ? 'Restoring...' : 'Reset 16 Defaults'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveMilestones}
                disabled={saving}
                className="px-4 py-2 rounded-xl mng-gold-surface text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save size={13} />
                <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0c0e14] border border-[#D8B268]/30 overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[740px]">
              <thead className="bg-[#15120b] text-[#F0D395] border-b border-[#D8B268]/25">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Badge Title</th>
                  <th className="py-3 px-3">Required Active ABC</th>
                  <th className="py-3 px-3">ETB Reward</th>
                  <th className="py-3 px-3 text-center">Enabled</th>
                  <th className="py-3 px-3 text-center">Claim Mode</th>
                  <th className="py-3 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {draftMilestones.map((m, idx) => (
                  <tr key={m.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3 font-mono text-[#9E9686]">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={m.title}
                        onChange={(e) => updateDraftField(m.id, 'title', e.target.value)}
                        className="w-full min-w-[150px] px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/10 text-[#F7F3EA] text-xs focus:outline-none focus:border-[#D8B268]"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={m.requiredMembers}
                        onChange={(e) => updateDraftField(m.id, 'requiredMembers', Number(e.target.value))}
                        className="w-28 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/10 text-[#F8E5B6] font-mono text-xs focus:outline-none focus:border-[#D8B268]"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min={1}
                        step={100}
                        value={m.rewardAmount}
                        onChange={(e) => updateDraftField(m.id, 'rewardAmount', Number(e.target.value))}
                        className="w-32 px-2.5 py-1.5 rounded-lg bg-black/70 border border-[#D8B268]/30 text-[#F0D395] font-mono font-bold text-xs focus:outline-none focus:border-[#D8B268]"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => updateDraftField(m.id, 'enabled', !m.enabled)}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                          m.enabled
                            ? 'bg-[#D8B268]/20 text-[#F8E5B6] border-[#D8B268]/50'
                            : 'bg-neutral-900 text-neutral-500 border-neutral-700'
                        }`}
                      >
                        {m.enabled ? 'ON' : 'OFF'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => updateDraftField(m.id, 'requiresApproval', !m.requiresApproval)}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer whitespace-nowrap ${
                          m.requiresApproval
                            ? 'bg-amber-950/50 text-amber-300 border-amber-500/40'
                            : 'bg-[#121620] text-[#D8B268] border-[#D8B268]/35'
                        }`}
                      >
                        {m.requiresApproval ? 'Admin Approval' : 'Direct Claim'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveMilestone(m.id)}
                        title="Remove Milestone"
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: PENDING APPROVALS */}
      {subTab === 'claims' && (
        <div className="space-y-3">
          {pendingClaims.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0c0e14] border border-white/10 text-center text-xs text-[#9E9686]">
              No pending ABC Team Reward claims awaiting approval.
            </div>
          ) : (
            pendingClaims.map((claim) => (
              <div
                key={claim.id}
                className="p-4 rounded-2xl bg-[#111319] border border-[#D8B268]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#F7F3EA]">{claim.username}</span>
                    <span className="font-mono text-[10px] text-[#9E9686]">#{claim.id}</span>
                    <span className="text-[#F0D395] font-bold">
                      {claim.milestoneTitle} ({claim.requiredMembers.toLocaleString()} Active ABC)
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#C5BDA9]">
                    Verified Snapshot: A {claim.levelACountAtClaim} + B {claim.levelBCountAtClaim} + C {claim.levelCCountAtClaim} = <strong className="text-[#F8E5B6]">{claim.verifiedAbcCountAtClaim}</strong>
                  </div>
                  <div className="font-mono text-[10px] text-[#9E9686]">
                    Requested: {formatUtcDateTime(claim.createdAt)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono tabular-nums text-sm font-extrabold text-[#F0D395] mr-1">
                    {claim.rewardAmount.toLocaleString()} ETB
                  </span>
                  <button
                    type="button"
                    disabled={processingId === claim.id}
                    onClick={() => handleClaimAction(claim, 'Approve')}
                    className="px-3.5 py-2 rounded-xl mng-gold-surface text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={13} />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === claim.id}
                    onClick={() => handleClaimAction(claim, 'Reject')}
                    className="px-3 py-2 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={13} />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 3: MEMBER ELIGIBILITY */}
      {subTab === 'eligibility' && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9686]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search username, phone, ID, or referral code..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c0e14] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D8B268]"
            />
          </div>

          <div className="rounded-2xl bg-[#0c0e14] border border-[#D8B268]/25 overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[780px]">
              <thead className="bg-[#15120b] text-[#F0D395] border-b border-[#D8B268]/25">
                <tr>
                  <th className="py-3 px-3">Member</th>
                  <th className="py-3 px-3 text-center">Level A</th>
                  <th className="py-3 px-3 text-center">Level B</th>
                  <th className="py-3 px-3 text-center">Level C</th>
                  <th className="py-3 px-3 text-center">Total ABC Active</th>
                  <th className="py-3 px-3 text-right">Claimed ETB</th>
                  <th className="py-3 px-3 text-center">Eligibility</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#9E9686]">
                      No members found matching your filter.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => (
                    <tr key={m.userId} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#F7F3EA]">{m.username}</div>
                        <div className="font-mono text-[10px] text-[#9E9686]">{m.referralCode || m.userId}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#C5BDA9]">{m.levelAActive}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#C5BDA9]">{m.levelBActive}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#C5BDA9]">{m.levelCActive}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-extrabold text-[#F8E5B6]">
                        {m.totalAbcActive}
                        <span className="text-[10px] text-[#7e7769] font-normal"> / {m.totalAbcAll}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F0D395] font-bold">
                        {m.claimedEtb.toLocaleString()} ETB
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {m.eligible ? (
                          <span className="inline-flex items-center gap-1 text-[#F0D395] font-bold">
                            <ShieldCheck size={13} /> Eligible
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-300 font-bold" title={m.overrideReason}>
                            <ShieldAlert size={13} /> Paused
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          disabled={processingId === m.userId}
                          onClick={() => handleToggleEligibility(m)}
                          className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold border cursor-pointer disabled:opacity-50 ${
                            m.eligible
                              ? 'bg-red-950/40 text-red-200 border-red-500/35 hover:bg-red-950/70'
                              : 'bg-[#D8B268]/20 text-[#F8E5B6] border-[#D8B268]/50 hover:bg-[#D8B268]/30'
                          }`}
                        >
                          {m.eligible ? 'Pause' : 'Restore'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: COMPLETE REWARD HISTORY */}
      {subTab === 'history' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9686]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search member, claim ID, or transaction ID..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c0e14] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D8B268]"
              />
            </div>
            {(['all', 'claimed', 'pending', 'rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setHistoryFilter(status)}
                className={`px-3 py-2 rounded-xl text-[11px] font-bold capitalize cursor-pointer ${
                  historyFilter === status
                    ? 'mng-gold-surface'
                    : 'bg-[#11131a] border border-white/10 text-[#C5BDA9]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-[#0c0e14] border border-[#D8B268]/25 overflow-x-auto">
            <table className="w-full text-xs text-left min-w-[780px]">
              <thead className="bg-[#15120b] text-[#F0D395] border-b border-[#D8B268]/25">
                <tr>
                  <th className="py-3 px-3">Claim / TX</th>
                  <th className="py-3 px-3">Member</th>
                  <th className="py-3 px-3">Milestone</th>
                  <th className="py-3 px-3 text-center">ABC Snapshot</th>
                  <th className="py-3 px-3 text-right">Reward</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">UTC Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#9E9686]">
                      No reward claim records found yet.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 font-mono text-[10.5px]">
                        <div className="text-[#F7F3EA]">{c.id}</div>
                        {c.transactionId && <div className="text-[#9E9686]">{c.transactionId}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#F7F3EA]">{c.username}</td>
                      <td className="py-2.5 px-3">
                        <div className="text-[#F8E5B6] font-semibold">{c.milestoneTitle}</div>
                        <div className="text-[10px] text-[#9E9686] font-mono">
                          Req: {c.requiredMembers.toLocaleString()} Active
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[10.5px] text-[#C5BDA9]">
                        {c.levelACountAtClaim}/{c.levelBCountAtClaim}/{c.levelCCountAtClaim} ({c.verifiedAbcCountAtClaim})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-extrabold text-[#F0D395]">
                        {c.rewardAmount.toLocaleString()} ETB
                      </td>
                      <td className="py-2.5 px-3 text-center uppercase text-[10px] font-bold">
                        <span
                          className={
                            c.status === 'claimed'
                              ? 'text-[#F0D395]'
                              : c.status === 'pending'
                              ? 'text-amber-300'
                              : 'text-red-300'
                          }
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[10px] text-[#9E9686] whitespace-nowrap">
                        {formatUtcDateTime(c.processedAt || c.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
