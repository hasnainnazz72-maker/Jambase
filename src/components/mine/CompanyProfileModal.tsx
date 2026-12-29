import React from 'react';
import { X, ShieldCheck, Globe, FileCheck } from 'lucide-react';
import { MngBrandMark } from '../MngBrandMark';

interface CompanyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CompanyProfileModal: React.FC<CompanyProfileModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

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
            <MngBrandMark size="md" showWordmark={false} />
            <div>
              <h3 className="text-base font-black text-white font-display tracking-tight">Company Profile</h3>
              <p className="text-[11px] text-[#d8b268] font-semibold">MNG MUSIC Group</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          <div className="p-4 rounded-2xl bg-[#121621] border border-[#d8b268]/20 space-y-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md mng-gold-surface font-black text-[10px] tracking-wider">MNG</span>
              <span className="font-extrabold text-white text-sm font-display">MNG MUSIC</span>
            </div>
            <p className="text-neutral-300 leading-relaxed text-[11px]">
              MNG MUSIC is a premier international concert ticketing, live music syndication, and digital entertainment asset management enterprise.
            </p>
          </div>

          <div className="space-y-2">
            <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-start gap-2.5">
              <ShieldCheck size={16} className="text-[#d8b268] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block font-bold">Exclusive Daily Grab System</strong>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Daily member yields are powered exclusively via the high-frequency VIP Grab protocol.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-start gap-2.5">
              <Globe size={16} className="text-[#d8b268] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block font-bold">Global Presence</strong>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Operating in North America, Europe, Asia Pacific, and Africa with over 500k+ active concert members.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-start gap-2.5">
              <FileCheck size={16} className="text-[#d8b268] shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block font-bold">Licensed & Audited</strong>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Compliant with digital entertainment asset protocols and institutional fund custody.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#080a0f] border-t border-white/10 text-center">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl mng-gold-surface font-bold text-xs transition-transform active:scale-[0.98]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
