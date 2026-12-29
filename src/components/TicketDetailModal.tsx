import React from 'react';
import { X, Calendar, MapPin, Music, ShieldCheck, Crown, ArrowRight } from 'lucide-react';
import { Ticket, User } from '../types';
import { resolveTicketImage, getTicketTierAccent } from '../data/mngMedia';

interface TicketDetailModalProps {
  ticket: Ticket | null;
  user: User | null;
  onClose: () => void;
  onPurchaseSuccess?: (updatedUser: User, purchaseMsg: string) => void;
  onPlayTrack: (ticket: Ticket) => void;
  onNavigateTab?: (tab: any) => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  ticket,
  onClose,
  onPlayTrack,
  onNavigateTab
}) => {
  if (!ticket) return null;

  const artwork = resolveTicketImage(ticket);
  const tierAccent = getTicketTierAccent(ticket);

  return (
    <div className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="ticket-detail-modal"
        className="w-full max-w-md bg-[#10141f] border-t sm:border border-[#D8B268]/30 rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto pb-7 shadow-2xl"
      >
        {/* Top Hero Image with Scrim */}
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-t-3xl bg-[#090b10]">
          <img
            src={artwork}
            alt={ticket.name}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#10141f] via-[#10141f]/35 to-black/30" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Event Details"
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-[#F7F3EA] flex items-center justify-center transition-colors backdrop-blur-sm"
          >
            <X size={16} />
          </button>

          <button
            type="button"
            onClick={() => onPlayTrack(ticket)}
            className="absolute bottom-4 right-4 w-11 h-11 rounded-full mng-gold-surface flex items-center justify-center shadow-lg transition-transform active:scale-95"
            title="Preview Music"
            aria-label="Preview Music"
          >
            <Music size={18} />
          </button>

          <div className="absolute bottom-4 left-4 right-16">
            <div className="text-[11px] text-[#E5C178] font-medium">
              {tierAccent.label} · {ticket.category}
            </div>
            <h3 className="font-display text-xl font-bold text-[#F7F3EA] leading-snug mt-0.5">
              {ticket.name}
            </h3>
            <p className="text-xs text-[#C5CCD8] mt-0.5">{ticket.artist}</p>
          </div>
        </div>

        {/* Perforated Pass Seam */}
        <div className="relative flex items-center px-5 py-1">
          <span className="mng-ticket-notch-l" />
          <div className="w-full border-t border-dashed border-[#D8B268]/30" />
          <span className="mng-ticket-notch-r" />
        </div>

        <div className="px-5 pt-3 space-y-4">
          {/* Meta Details */}
          <div className="grid grid-cols-2 gap-2.5 text-xs text-[#d6dce6]">
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#151a28] border border-white/[0.07]">
              <Calendar size={14} className="text-[#D8B268] shrink-0" />
              <span className="truncate font-mono tabular-nums text-[11px]">{ticket.eventDate}</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#151a28] border border-white/[0.07]">
              <MapPin size={14} className="text-[#D8B268] shrink-0" />
              <span className="truncate text-[11px]">{ticket.venue}</span>
            </div>
          </div>

          <p className="text-xs text-[#9BA3B4] leading-relaxed">{ticket.description}</p>

          {/* Valuation & Status Card */}
          <div className="p-4 rounded-2xl bg-[#0b0d14] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#9BA3B4]">Official Pass Valuation</span>
              <span className="font-mono tabular-nums text-base font-bold text-[#F0D395]">
                {`${ticket.price.toLocaleString()} ETB`}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06]">
              <span className="text-[#9BA3B4]">Voucher Quantity</span>
              <span className="font-mono tabular-nums text-[#F7F3EA] font-semibold">
                {ticket.voucherQty} · {ticket.location}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#141824] border border-white/[0.06] text-xs space-y-1">
              <span className="font-semibold flex items-center gap-1.5 text-[#E5C178]">
                <ShieldCheck size={14} /> Official MNG MUSIC Pass
              </span>
              <p className="text-[11px] text-[#9BA3B4] leading-relaxed">
                Live concert and tour showcase by MNG MUSIC. Ticket purchase option is closed.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#191510] border border-[#D8B268]/25 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#F0D395]">
                <Crown size={14} />
                <span>Exclusive Member Income via Grab</span>
              </div>
              <p className="text-[11px] text-[#b9c1d0] leading-relaxed">
                Members earn daily compound income exclusively through the{' '}
                <strong className="text-[#F7F3EA]">Grab</strong> feature based on active balance and VIP tier.
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-2 pt-1">
            {onNavigateTab && (
              <button
                id="modal-goto-grab-btn"
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateTab('grab');
                }}
                className="w-full py-3.5 rounded-xl mng-gold-surface font-extrabold text-sm tracking-wide transition-transform flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
              >
                <Crown size={17} />
                <span>Go to Daily Grab to Earn Income</span>
                <ArrowRight size={16} />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl text-xs font-semibold text-[#9BA3B4] hover:text-[#F7F3EA] bg-[#161b28] border border-white/[0.08] hover:border-white/[0.16] transition-colors"
            >
              Close Event Details
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
