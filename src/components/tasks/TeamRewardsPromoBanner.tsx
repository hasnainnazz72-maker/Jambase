import React, { useState } from 'react';
import { Award, Crown, Gift, Check, Copy, ArrowRight, Trophy } from 'lucide-react';
import { TeamRewardMilestone } from '../../types';
import { DEFAULT_TEAM_REWARD_MILESTONES } from '../../data/teamRewardsDefaults';
import { MngBrandMark } from '../MngBrandMark';
import { TeamRewardsTrophyGraphic } from './TeamRewardsTrophyGraphic';

interface TeamRewardsPromoBannerProps {
  milestones?: TeamRewardMilestone[];
  inviteLink?: string;
  onJoinAction?: () => void;
}

export const TeamRewardsPromoBanner: React.FC<TeamRewardsPromoBannerProps> = ({
  milestones,
  inviteLink,
  onJoinAction
}) => {
  const [copied, setCopied] = useState(false);
  const displayMilestones = (milestones && milestones.length > 0
    ? milestones.filter((m) => m.enabled !== false)
    : DEFAULT_TEAM_REWARD_MILESTONES
  )
    .slice()
    .sort((a, b) => a.requiredMembers - b.requiredMembers);

  const handleCopy = () => {
    if (inviteLink) {
      navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
    if (onJoinAction) {
      onJoinAction();
    }
  };

  return (
    <section
      id="team-rewards-promo-banner"
      className="relative overflow-hidden rounded-3xl border border-[#D8B268]/55 bg-[#050608] shadow-[0_24px_56px_rgba(0,0,0,0.8)]"
    >
      {/* Subtle diagonal champagne light rays */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 78% 14%, rgba(240,211,149,0.22), transparent 45%), radial-gradient(ellipse at 14% 8%, rgba(216,178,104,0.14), transparent 40%), linear-gradient(155deg, rgba(24,19,11,0.98) 0%, rgba(7,8,11,0.99) 46%, rgba(16,13,9,1) 100%)'
        }}
      />

      <div className="relative z-10 p-4 sm:p-5 space-y-4">
        {/* Top Flex Brand Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D8B268]/25">
          <div className="flex items-center gap-2 min-w-0">
            <MngBrandMark size="xs" showWordmark={false} />
            <div className="min-w-0">
              <div className="font-display text-xs font-extrabold tracking-[0.16em] text-[#F0D395] leading-none">
                MNG MUSIC
              </div>
              <div className="text-[10px] text-[#C9C1B0] mt-0.5 truncate">
                Your Trust · Our Strength
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#F0D395]">
              <Crown size={12} className="text-[#D8B268]" />
              <span>A + B + C Levels</span>
            </span>
          </div>
        </div>

        {/* Hero Heading + Ornate Gold Trophy */}
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2 min-w-0 flex-1">
            <h2 className="font-display text-lg sm:text-xl font-extrabold leading-[1.12] tracking-tight text-[#F7F3EA]">
              MNG MUSIC
              <span className="block mng-gold-text mt-0.5">
                ABC MEMBER G&apos;S TEAM REWARDS
              </span>
            </h2>

            <div className="pt-0.5 space-y-1">
              <div className="font-display text-xs sm:text-sm font-extrabold tracking-wide text-[#F8E5B6]">
                MORE TEAM = MORE REWARDS
              </div>
              <p className="text-[11px] font-semibold text-[#D8B268] flex items-center gap-1.5">
                <Trophy size={13} className="text-[#F0D395] shrink-0" />
                <span>Start With Just 10 Active Members!</span>
              </p>
            </div>
          </div>

          <TeamRewardsTrophyGraphic
            className="w-28 h-24 sm:w-36 sm:h-32 shrink-0 drop-shadow-[0_10px_22px_rgba(216,178,104,0.3)]"
            ribbonText="ABC Member G's"
          />
        </div>

        {/* Complete 16-Tier ETB Reward Milestone Table */}
        <div className="rounded-2xl bg-[#0b0d12]/92 border border-[#D8B268]/35 overflow-hidden">
          <div className="flex items-center justify-center gap-2 py-2.5 px-3 bg-gradient-to-r from-transparent via-[#D8B268]/18 to-transparent border-b border-[#D8B268]/25">
            <Crown size={13} className="text-[#F0D395]" />
            <span className="font-display text-xs font-extrabold text-[#F8E5B6] tracking-wide">
              Complete ABC Team Reward Table
            </span>
            <Crown size={13} className="text-[#F0D395]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-[#D8B268]/15">
            {displayMilestones.map((m, idx) => (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 text-[11px] border-b border-[#D8B268]/12 ${
                  idx % 2 === 0 ? 'sm:border-r sm:border-r-[#D8B268]/15' : ''
                } hover:bg-[#D8B268]/[0.06] transition-colors`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Award size={13} className="text-[#D8B268] shrink-0" />
                  <span className="font-mono tabular-nums font-extrabold text-[#F8E5B6]">
                    {m.requiredMembers.toLocaleString()}
                  </span>
                  <span className="text-[#B8B2A4] text-[10px] truncate">Active</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                  <Gift size={12} className="text-[#D8B268]" />
                  <span className="font-extrabold text-[#F0D395]">
                    {Number(m.rewardAmount).toLocaleString()}
                  </span>
                  <span className="text-[9px] font-sans font-bold text-[#D8B268]">ETB</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Promotional Call-To-Action Strip */}
        <div className="rounded-2xl border border-[#D8B268]/40 bg-gradient-to-r from-[#17120a] via-[#101218] to-[#17120a] px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-xs font-extrabold text-[#F7F3EA]">
              Be a <span className="text-[#F0D395]">Team Leader</span> in MNG Music
            </div>
            <div className="text-[10px] text-[#C5BCA8] mt-0.5">
              Verified A + B + C active team members · Direct ETB wallet payout
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[40px] px-4 py-2 rounded-xl mng-gold-surface border border-[#FFF2CC]/45 text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap active:scale-[0.98] transition-transform cursor-pointer"
          >
            {copied ? <Check size={13} /> : inviteLink ? <Copy size={13} /> : <ArrowRight size={13} />}
            <span>{copied ? 'Link Copied' : inviteLink ? 'Invite Team' : 'Join Now'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
