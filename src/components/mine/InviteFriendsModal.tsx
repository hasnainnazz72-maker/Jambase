import React, { useState } from 'react';
import { X, UserPlus, Copy, Check } from 'lucide-react';
import { User } from '../../types';
import { getCanonicalSiteUrl } from '../../utils/siteUrl';

interface InviteFriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
}

export const InviteFriendsModal: React.FC<InviteFriendsModalProps> = ({ isOpen, onClose, user }) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!isOpen) return null;

  const referralCode = user?.referralCode || 'MNG888';
  const referralLink = `${getCanonicalSiteUrl()}?ref=${referralCode}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-sm max-h-[85vh] rounded-3xl bg-[#0c0f16] border border-[#d8b268]/30 overflow-hidden shadow-2xl text-white flex flex-col">
        {/* Header */}
        <div className="relative p-5 bg-gradient-to-br from-[#161a26] via-[#0f131c] to-[#080a0f] border-b border-white/10 shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full bg-white/5 text-neutral-400 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl mng-gold-surface flex items-center justify-center font-black shadow-lg">
              <UserPlus size={22} />
            </span>
            <div>
              <h3 className="text-base font-black text-white font-display">Invite Friends</h3>
              <p className="text-[11px] text-[#d8b268] font-semibold">Earn 16% / 8% / 4% Team Rebates</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          <div className="p-4 rounded-2xl bg-[#121621] border border-white/10 text-center space-y-3">
            <span className="text-xs text-neutral-400 font-semibold block">My Exclusive Invitation Code</span>
            <div className="flex items-center justify-center gap-2">
              <span className="text-2xl font-black font-mono tracking-widest text-[#f0d395] bg-black/70 px-4 py-2 rounded-xl border border-[#d8b268]/40">
                {referralCode}
              </span>
              <button
                onClick={handleCopyCode}
                className="p-2.5 rounded-xl bg-white/5 hover:bg-[#d8b268]/20 text-neutral-300 hover:text-[#f0d395] border border-white/10 transition-colors"
                title="Copy Code"
              >
                {copiedCode ? <Check size={18} className="text-[#f0d395]" /> : <Copy size={18} />}
              </button>
            </div>

            <div className="pt-2">
              <div className="flex items-center gap-2 p-2 rounded-xl bg-black/60 border border-white/10">
                <span className="text-[11px] text-neutral-400 truncate flex-1 font-mono">{referralLink}</span>
                <button
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 rounded-lg mng-gold-surface font-bold text-xs shrink-0 flex items-center gap-1 shadow-md"
                >
                  {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#121621]/90 border border-white/10 space-y-2">
            <h4 className="font-extrabold text-white text-xs font-display">Subordinate Commission Rewards</h4>
            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              <div className="p-2 rounded-xl bg-black/50 border border-white/10">
                <span className="text-[10px] text-neutral-400 block">Level 1 (Direct)</span>
                <strong className="text-sm font-black text-[#f0d395] tabular-nums">16%</strong>
              </div>
              <div className="p-2 rounded-xl bg-black/50 border border-white/10">
                <span className="text-[10px] text-neutral-400 block">Level 2</span>
                <strong className="text-sm font-black text-[#f0d395] tabular-nums">8%</strong>
              </div>
              <div className="p-2 rounded-xl bg-black/50 border border-white/10">
                <span className="text-[10px] text-neutral-400 block">Level 3</span>
                <strong className="text-sm font-black text-[#f0d395] tabular-nums">4%</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#080a0f] border-t border-white/10 text-center">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl mng-gold-surface font-extrabold text-xs shadow-md transition-transform active:scale-[0.98]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
