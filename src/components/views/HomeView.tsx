import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Volume2,
  Ticket as TicketIcon,
  Zap,
  Star,
  BarChart3,
  ChevronRight,
  Radio,
  Play,
  Pause,
  X,
  Crown,
  LayoutGrid,
  GalleryHorizontal,
  MapPin,
  Calendar,
  Download
} from 'lucide-react';
import { Ticket, Artist, Category, PlatformNotice, User } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';
import { MNG_MEDIA, resolveTicketImage, getTicketTierAccent } from '../../data/mngMedia';
import { INITIAL_TICKETS, INITIAL_CATEGORIES } from '../../data/seedData';
import { UtcCountdown } from '../UtcClock';

interface HomeViewProps {
  tickets: Ticket[];
  artists: Artist[];
  categories: Category[];
  notices: PlatformNotice[];
  user: User | null;
  onSelectTicket: (ticket: Ticket) => void;
  onPlayTrack: (ticket: Ticket) => void;
  onNavigateTab: (tab: any) => void;
  onOpenDownloadApp?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = React.memo(({
  tickets = [],
  categories = [],
  notices = [],
  user,
  onSelectTicket,
  onPlayTrack,
  onNavigateTab,
  onOpenDownloadApp
}) => {
  const { t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [ticketLayout, setTicketLayout] = useState<'grid' | 'carousel'>('grid');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [voiceLoop, setVoiceLoop] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const safeTickets = useMemo(
    () => (tickets && tickets.length > 0 ? tickets : INITIAL_TICKETS),
    [tickets]
  );
  const categoriesList = useMemo(
    () =>
      categories && categories.length >= INITIAL_CATEGORIES.length
        ? categories.filter((cat) => cat.isActive !== false)
        : INITIAL_CATEGORIES,
    [categories]
  );

  // Voice Announcement Play/Stop function using Web Speech API
  const handleToggleVoice = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.36);
      }
    } catch {}

    const textToSpeak =
      notices[0]?.content ||
      'Official MNG MUSIC announcement: Ethiopian Birr (ETB) local bank deposits via Commercial Bank of Ethiopia (CBE) and ETB withdrawals are active. Daily ETB VIP Grab income is live.';

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.lang = 'en-US';

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => {
      if (voiceLoop) {
        setTimeout(() => {
          if (voiceLoop) {
            window.speechSynthesis.speak(utterance);
          } else {
            setIsSpeaking(false);
          }
        }, 3000);
      } else {
        setIsSpeaking(false);
      }
    };
    utterance.onerror = () => setIsSpeaking(false);

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Filter tickets by category and search term
  const filteredTickets = useMemo(() => {
    const sel = selectedCategory.toLowerCase();
    const q = searchQuery.trim().toLowerCase();
    return safeTickets.filter((ticket) => {
      const ticketCat = (ticket.category || '').toLowerCase();
      const matchesCat =
        sel === 'all' ||
        ticketCat === sel ||
        (sel === 'concert' && ticketCat.includes('concert')) ||
        (sel === 'festival' && ticketCat.includes('festival')) ||
        (sel === 'live-show' && ticketCat.includes('live')) ||
        (sel === 'premium' && ticketCat.includes('premium')) ||
        (sel === 'vip-event' && ticketCat.includes('vip')) ||
        (sel === 'international' && ticketCat.includes('international'));

      const matchesSearch =
        !q ||
        (ticket.name || '').toLowerCase().includes(q) ||
        (ticket.artist || '').toLowerCase().includes(q) ||
        (ticket.venue || '').toLowerCase().includes(q) ||
        (ticket.location || '').toLowerCase().includes(q) ||
        ticketCat.includes(q);

      return matchesCat && matchesSearch;
    });
  }, [safeTickets, selectedCategory, searchQuery]);

  const featuredTicket = filteredTickets[0] || safeTickets[0];

  const renderTicketCard = (ticket: Ticket, index: number, compact = false) => {
    const artwork = resolveTicketImage(ticket);
    const tierAccent = getTicketTierAccent(ticket);
    const isAboveFold = index < 2;

    return (
      <article
        key={ticket.id}
        id={`ticket-card-${ticket.id}`}
        onClick={() => onSelectTicket(ticket)}
        className={`${
          compact ? 'w-[186px] shrink-0 snap-start' : 'w-full mng-ticket-cv'
        } group relative rounded-2xl bg-[#111520] border border-white/[0.08] hover:border-[#D8B268]/50 overflow-hidden flex flex-col cursor-pointer transition-colors duration-200 shadow-[0_10px_28px_rgba(0,0,0,0.45)]`}
      >
        {/* Concert Visual */}
        <div className="relative aspect-[4/3] w-full bg-[#090b10] overflow-hidden">
          <img
            src={artwork}
            alt={ticket.name}
            loading={isAboveFold ? 'eager' : 'lazy'}
            decoding="async"
            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${tierAccent.imageClass}`}
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111520] via-black/20 to-transparent" />

          {/* Audio Preview Trigger */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayTrack(ticket);
            }}
            aria-label={`Preview ${ticket.name}`}
            className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[#090b10]/85 border border-[#D8B268]/50 text-[#F0D395] hover:bg-[#D8B268] hover:text-[#090b10] flex items-center justify-center transition-colors backdrop-blur-sm"
          >
            <Play size={12} fill="currentColor" className="ml-0.5" />
          </button>
        </div>

        {/* Perforated Ticket Divider */}
        <div className="relative flex items-center px-3 py-0.5">
          <span className="mng-ticket-notch-l" />
          <div className="w-full border-t border-dashed border-[#D8B268]/25" />
          <span className="mng-ticket-notch-r" />
        </div>

        {/* Ticket Body */}
        <div className="p-3 pt-2 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] text-[#9BA3B4] truncate">
              <span className="text-[#D8B268] font-medium">{tierAccent.label}</span>
              <span aria-hidden="true">·</span>
              <span>{ticket.category}</span>
            </div>
            <h4 className="font-display text-[13px] font-semibold text-[#F7F3EA] leading-snug line-clamp-1 group-hover:text-[#F0D395] transition-colors">
              {ticket.name}
            </h4>
            <p className="text-[11px] text-[#9BA3B4] truncate">{ticket.artist}</p>
            {!compact && (
              <div className="space-y-1 text-[10px] text-[#7e8799] pt-0.5 min-w-0">
                <div className="flex items-center gap-1 truncate">
                  <Calendar size={10} className="text-[#D8B268]/80 shrink-0" />
                  <span className="truncate font-mono tabular-nums">{ticket.eventDate}</span>
                </div>
                <div className="flex items-center gap-1 truncate">
                  <MapPin size={10} className="text-[#D8B268]/80 shrink-0" />
                  <span className="truncate">{ticket.location || ticket.venue}</span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1 border-t border-white/[0.06]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] text-[#8d96a8]">
                Voucher {ticket.voucherQty}
              </span>
              <span className="font-mono tabular-nums text-[12px] font-bold text-[#F0D395] whitespace-nowrap">
                {`${ticket.price.toLocaleString()} ETB`}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTicket(ticket);
              }}
              className="w-full py-2 rounded-xl bg-[#181d2b] hover:bg-[#D8B268] border border-white/[0.09] hover:border-[#D8B268] text-[#F7F3EA] hover:text-[#090b10] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98]"
            >
              <TicketIcon size={12} />
              <span>View Pass</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div id="home-view-container" className="pb-28 space-y-4">
      {/* 1. MNG MUSIC HERO BANNER */}
      <section className="relative overflow-hidden rounded-3xl border border-[#D8B268]/35 bg-[#090b10] shadow-[0_18px_48px_rgba(0,0,0,0.75)]">
        <div className="relative min-h-[228px] flex flex-col justify-between p-5">
          <img
            src={MNG_MEDIA.heroBanner}
            alt="MNG MUSIC Stadium Stage"
            loading="eager"
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07080b] via-[#07080b]/68 to-[#07080b]/35" />

          {/* Top Emblem & Wordmark */}
          <div className="relative z-10 flex flex-col items-center text-center pt-1">
            <div className="w-14 h-14 rounded-2xl overflow-hidden border border-[#D8B268]/60 bg-[#08090d] shadow-[0_10px_28px_rgba(0,0,0,0.7)] mb-2.5">
              <img
                src={MNG_MEDIA.logo}
                alt="MNG MUSIC Logo"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="w-full h-full object-cover scale-105"
                referrerPolicy="no-referrer"
              />
            </div>

            <h1 className="font-display text-[32px] font-extrabold tracking-[0.08em] leading-none text-[#F7F3EA]">
              MNG <span className="mng-gold-text">MUSIC</span>
            </h1>

            <div className="flex items-center justify-center gap-2.5 mt-2">
              <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#D8B268]/80" />
              <span className="text-[11px] font-medium tracking-[0.14em] text-[#E5D2AE] whitespace-nowrap">
                Live Tours · Concerts · VIP
              </span>
              <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#D8B268]/80" />
            </div>
          </div>

          {/* 3 Clean Feature Pillars */}
          <div className="relative z-10 grid grid-cols-3 gap-2 pt-4 mt-4 border-t border-white/[0.12]">
            <div className="flex flex-col items-center text-center">
              <div className="w-9 h-9 rounded-xl bg-[#0e1118]/85 border border-[#D8B268]/40 flex items-center justify-center mb-1.5 backdrop-blur-sm">
                <TicketIcon size={16} className="text-[#E5C178]" />
              </div>
              <span className="text-[11px] font-semibold text-[#F7F3EA] leading-tight">Stadium Tours</span>
              <span className="text-[10px] text-[#C8B287] mt-0.5">VIP Access</span>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="w-9 h-9 rounded-xl bg-[#0e1118]/85 border border-[#D8B268]/40 flex items-center justify-center mb-1.5 backdrop-blur-sm">
                <Star size={16} className="text-[#E5C178]" />
              </div>
              <span className="text-[11px] font-semibold text-[#F7F3EA] leading-tight">Live Concerts</span>
              <span className="text-[10px] text-[#C8B287] mt-0.5">Global Artists</span>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="w-9 h-9 rounded-xl bg-[#0e1118]/85 border border-[#D8B268]/40 flex items-center justify-center mb-1.5 backdrop-blur-sm">
                <BarChart3 size={16} className="text-[#E5C178]" />
              </div>
              <span className="text-[11px] font-semibold text-[#F7F3EA] leading-tight">Daily Yield</span>
              <span className="text-[10px] text-[#C8B287] mt-0.5">VIP Grab</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. METRIC / ACTION STRIP */}
      <section className="rounded-2xl mng-card px-3.5 py-3 flex items-center justify-between gap-2 shadow-lg">
        <div className="flex items-center gap-2 min-w-0">
          <Zap size={18} className="text-[#D8B268] shrink-0" />
          <div className="min-w-0">
            <div className="font-display text-xs font-bold text-[#F7F3EA] leading-none whitespace-nowrap">
              1-Min
            </div>
            <div className="text-[10px] text-[#9BA3B4] mt-1 whitespace-nowrap">Fast Settle</div>
          </div>
        </div>

        <div className="border-l border-white/[0.08] pl-3 min-w-0">
          <div className="font-mono tabular-nums text-xs font-bold text-[#F0D395] leading-none whitespace-nowrap">
            3.0%–7.0%
          </div>
          <div className="text-[10px] text-[#9BA3B4] mt-1 whitespace-nowrap">Daily ETB Rate</div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('grab')}
          className="mng-gold-surface px-3.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 shadow-md active:scale-95 transition-transform whitespace-nowrap shrink-0"
        >
          <Crown size={13} />
          <span>VIP Grab</span>
        </button>
      </section>

      {/* 2B. OFFICIAL ANDROID APP DOWNLOAD LINK */}
      {onOpenDownloadApp && (
        <button
          type="button"
          onClick={onOpenDownloadApp}
          className="w-full rounded-2xl bg-[#101420] hover:bg-[#151a2a] border border-emerald-500/25 hover:border-emerald-500/50 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors group text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-950/70 border border-emerald-500/35 flex items-center justify-center text-emerald-300 shrink-0">
              <Download size={14} />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F7F3EA] group-hover:text-emerald-200 transition-colors truncate">
                Get MNG MUSIC Android App
              </div>
              <div className="text-[10px] text-[#9BA3B4] truncate">
                Direct Chrome download &amp; instant install
              </div>
            </div>
          </div>
          <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-0.5 shrink-0">
            Download
            <ChevronRight size={14} />
          </span>
        </button>
      )}

      {/* 3. 24-HOUR ANNOUNCEMENT & VOICE BROADCAST BAR */}
      <div
        onClick={() => setShowNoticeModal(true)}
        className="rounded-2xl mng-card hover:border-[#D8B268]/35 px-3 py-2.5 flex items-center justify-between cursor-pointer transition-colors group"
      >
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            title={isSpeaking ? 'Pause Voice Broadcast' : 'Listen to 24-Hour Voice Announcement'}
            onClick={handleToggleVoice}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors border ${
              isSpeaking
                ? 'mng-gold-surface border-[#F0D395]'
                : 'bg-[#171c2a] hover:bg-[#1e2538] text-[#D8B268] border-white/[0.08]'
            }`}
          >
            <Volume2 size={15} />
          </button>
          <span className="text-[#D8B268] font-bold text-[11px]">Notice</span>
        </div>

        <div className="flex-1 overflow-hidden mx-2.5 relative">
          <div className="whitespace-nowrap text-[11px] text-[#d6dce6] font-medium inline-block animate-marquee">
            {notices[0]?.title || 'MNG MUSIC — Ethiopian Birr (ETB) Local Bank System Active'} ·
            Daily ETB VIP Income: 3.0%–7.0% Auto-Compounding ·
            Direct Referral Milestone Rewards up to 50,000 ETB · 24/7 VIP Support · Reset at 00:00 UTC
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 text-[10px] font-mono tabular-nums text-[#9BA3B4]">
          <UtcCountdown className="hidden sm:inline" />
          <ChevronRight size={15} className="text-[#7e8799] group-hover:text-[#F0D395] transition-colors" />
        </div>
      </div>

      {/* 4. FEATURED CONCERT PASS HIGHLIGHT */}
      {featuredTicket && selectedCategory === 'all' && !searchQuery && (
        <section
          onClick={() => onSelectTicket(featuredTicket)}
          className="relative overflow-hidden rounded-2xl border border-[#D8B268]/30 bg-[#0d1018] cursor-pointer group"
        >
          <div className="relative h-32 w-full">
            <img
              src={resolveTicketImage(featuredTicket)}
              alt={featuredTicket.name}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#07080b]/95 via-[#07080b]/70 to-transparent" />
            <div className="relative z-10 h-full p-4 flex flex-col justify-between">
              <div className="text-[10px] text-[#D8B268] font-semibold">
                Featured Pass · {featuredTicket.location}
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#F7F3EA] leading-tight line-clamp-1">
                  {featuredTicket.name}
                </h3>
                <div className="flex items-center gap-2 text-[11px] text-[#C5CCD8] mt-1">
                  <span>{featuredTicket.artist}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#F0D395] font-semibold">
                    {`${featuredTicket.price.toLocaleString()} ETB`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. SEARCH & TICKETS HEADER */}
      <section id="popular-events-section" className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#F7F3EA] tracking-tight">
              VIP Concert Tickets
            </h2>
            <p className="text-[11px] text-[#9BA3B4]">
              {filteredTickets.length} curated events · Viewing showcase
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111520] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setTicketLayout('grid')}
              title="Grid View"
              aria-label="Grid View"
              className={`p-1.5 rounded-lg transition-colors ${
                ticketLayout === 'grid'
                  ? 'mng-gold-surface'
                  : 'text-[#9BA3B4] hover:text-[#F7F3EA]'
              }`}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              onClick={() => setTicketLayout('carousel')}
              title="Carousel View"
              aria-label="Carousel View"
              className={`p-1.5 rounded-lg transition-colors ${
                ticketLayout === 'carousel'
                  ? 'mng-gold-surface'
                  : 'text-[#9BA3B4] hover:text-[#F7F3EA]'
              }`}
            >
              <GalleryHorizontal size={14} />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative rounded-2xl bg-[#111520] border border-white/[0.08] focus-within:border-[#D8B268]/50 transition-colors">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7e8799]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tickets, artists, venues..."
            className="w-full bg-transparent pl-10 pr-14 py-2.5 text-xs text-[#F7F3EA] placeholder-[#7e8799] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[#D8B268] hover:text-[#F0D395]"
            >
              Clear
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {categoriesList.map((cat) => {
            const isActive = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`px-3.5 py-2 rounded-xl text-[11px] whitespace-nowrap shrink-0 font-semibold transition-all border ${
                  isActive
                    ? 'mng-gold-surface border-[#F0D395]/60 font-bold'
                    : 'bg-[#111520] text-[#9BA3B4] border-white/[0.07] hover:text-[#F7F3EA] hover:border-white/[0.15]'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        {/* Tickets Collection: Grid or Carousel */}
        {filteredTickets.length === 0 ? (
          <div className="rounded-2xl mng-card p-8 text-center space-y-2">
            <TicketIcon size={24} className="text-[#D8B268]/60 mx-auto" />
            {safeTickets.length === 0 ? (
              <>
                <p className="text-xs font-semibold text-[#F7F3EA]">Fresh Launch — No Events Published Yet</p>
                <p className="text-[11px] text-[#9BA3B4]">
                  New VIP concert passes will appear here once published from the Admin Console.
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-semibold text-[#F7F3EA]">No matching events found</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                  className="text-xs text-[#D8B268] hover:text-[#F0D395] font-semibold"
                >
                  Reset Filters
                </button>
              </>
            )}
          </div>
        ) : ticketLayout === 'grid' ? (
          <div className="grid grid-cols-2 gap-3">
            {filteredTickets.map((ticket, index) => renderTicketCard(ticket, index, false))}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none snap-x">
            {filteredTickets.map((ticket, index) => renderTicketCard(ticket, index, true))}
          </div>
        )}
      </section>

      {/* 6. 24-HOUR OFFICIAL ANNOUNCEMENT & VOICE BROADCAST MODAL */}
      {showNoticeModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#111520] border border-[#D8B268]/30 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-display text-sm font-bold text-[#F7F3EA]">
                MNG MUSIC Voice Announcement
              </h3>
              <button
                type="button"
                onClick={() => setShowNoticeModal(false)}
                className="w-8 h-8 rounded-full bg-[#1a2030] hover:bg-[#232b40] text-[#9BA3B4] hover:text-[#F7F3EA] flex items-center justify-center"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-[#161a26] border border-[#D8B268]/25 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-[#e6dfd1]">
                <Radio size={15} className="text-[#D8B268]" />
                <span>24-Hour Broadcast</span>
              </div>
              <UtcCountdown className="font-mono tabular-nums font-bold text-[#F0D395]" />
            </div>

            <div className="space-y-2.5 max-h-60 overflow-y-auto p-1 text-xs leading-relaxed text-[#c9d0dc]">
              <h4 className="font-bold text-[#F7F3EA] text-sm">
                {notices[0]?.title || 'Official MNG MUSIC ETB Payment Channel Active'}
              </h4>
              <p className="text-[#9BA3B4]">
                {notices[0]?.content ||
                  'Members deposit in Ethiopian Birr (ETB) via Commercial Bank of Ethiopia (CBE) and withdraw directly to Ethiopian local banks. Fast admin verification upon reference submission.'}
              </p>

              <div className="p-3 rounded-xl bg-[#0d1018] border border-white/[0.07] space-y-1">
                <span className="font-bold text-[#E5C178] flex items-center gap-1.5">
                  <Crown size={13} /> ETB VIP Member Income Rules
                </span>
                <p className="text-[11px] text-[#9BA3B4]">
                  Ticket purchase is closed. Daily VIP compound income is earned exclusively through the{' '}
                  <strong className="text-[#F7F3EA]">Grab</strong> feature. Maintain at least{' '}
                  <strong className="text-[#F7F3EA]">2,000 ETB</strong> to qualify for ETB VIP 1 daily compound profits (3.0%–7.0%).
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
              <button
                type="button"
                onClick={() => handleToggleVoice()}
                className={`w-full py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                  isSpeaking
                    ? 'bg-[#2a2216] border border-[#D8B268] text-[#F0D395]'
                    : 'mng-gold-surface shadow-lg'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <Pause size={15} />
                    <span>Pause Voice Broadcast</span>
                  </>
                ) : (
                  <>
                    <Play size={15} />
                    <span>Play Audible Announcement</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between px-1 text-[11px] text-[#9BA3B4]">
                <span>Continuous 24h Loop</span>
                <button
                  type="button"
                  onClick={() => setVoiceLoop(!voiceLoop)}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors border ${
                    voiceLoop
                      ? 'bg-[#D8B268]/15 text-[#F0D395] border-[#D8B268]/45'
                      : 'bg-[#171c2a] text-[#9BA3B4] border-white/[0.07]'
                  }`}
                >
                  {voiceLoop ? 'Enabled' : 'Single Play'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
