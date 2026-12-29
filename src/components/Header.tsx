import React, { useState, useEffect } from 'react';
import { Clock, Headphones } from 'lucide-react';
import { User, TabType } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { MngBrandMark } from './MngBrandMark';

interface HeaderProps {
  user: User | null;
  currentTab: TabType;
  onOpenNotifications: () => void;
  onOpenVIPModal?: () => void;
  onOpenLanguageModal: () => void;
  onOpenCustomerService?: () => void;
  onOpenAuthModal?: (mode: 'login' | 'register') => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  currentTab,
  onOpenNotifications,
  onOpenVIPModal,
  onOpenLanguageModal,
  onOpenCustomerService,
  onOpenAuthModal
}) => {
  const [utcTime, setUtcTime] = useState('');
  const { t, currentLanguageOption } = useLanguage();

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getUTCHours()).padStart(2, '0');
      const mins = String(now.getUTCMinutes()).padStart(2, '0');
      const secs = String(now.getUTCSeconds()).padStart(2, '0');
      setUtcTime(`${hours}:${mins}:${secs} UTC`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const isHomePage = currentTab === 'home';
  const displayVipLevel = user?.etbVipLevel ?? 1;
  const displayBalance = user?.etbBalance ?? 0;

  const getTabTitle = () => {
    switch (currentTab) {
      case 'grab':
        return 'ETB VIP Grab';
      case 'task':
        return t('task.title', 'Task Center');
      case 'finance':
        return t('finance.title', 'Financial Management');
      case 'mine':
        return t('mine.title', 'Personal Center');
      default:
        return '';
    }
  };

  return (
    <header
      id="app-header"
      className="sticky top-0 z-30 bg-[#080a0f]/92 backdrop-blur-xl border-b border-white/[0.07] px-3 py-2.5"
    >
      <div className="max-w-md mx-auto flex items-center justify-between gap-2">
        {/* Left: MNG MUSIC Brand Mark on Home, or Tab Title */}
        {isHomePage ? (
          <div className="flex flex-col min-w-0">
            <MngBrandMark size="xs" showWordmark={true} className="text-[13px]" />
            {utcTime && (
              <div className="flex items-center gap-1 text-[9px] font-mono tabular-nums text-[#8d96a8] leading-none mt-1 pl-[38px]">
                <Clock size={8} className="text-[#D8B268] shrink-0" />
                <span className="truncate">{utcTime}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="text-left min-w-0">
            <h2 className="font-display text-sm font-bold text-[#F7F3EA] tracking-wide truncate">
              {getTabTitle()}
            </h2>
            {utcTime && (
              <div className="flex items-center gap-1 text-[10px] font-mono tabular-nums text-[#8d96a8]">
                <Clock size={9} className="text-[#D8B268]" />
                <span>{utcTime}</span>
              </div>
            )}
          </div>
        )}

        {/* Right: ETB VIP Tier / Balance (signed in) or Sign In / Register (guest), Language, Support */}
        <div className="flex items-center gap-1.5 shrink-0">
          {user ? (
            <button
              onClick={onOpenVIPModal}
              className="px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors whitespace-nowrap shrink-0 bg-emerald-950/70 border-emerald-500/45 text-emerald-300 hover:border-emerald-400"
            >
              ETB V{displayVipLevel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal?.('login')}
              className="px-2.5 py-1 rounded-lg mng-gold-surface text-[10px] font-extrabold transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          <button
            id="language-selector-btn"
            onClick={onOpenLanguageModal}
            title="Switch Language"
            className="flex items-center justify-center w-7 h-7 rounded-lg bg-[#121622] border border-white/[0.08] hover:border-[#D8B268]/45 transition-colors shrink-0"
          >
            <span className="text-xs leading-none">{currentLanguageOption.flag}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenVIPModal}
              className="cursor-pointer flex items-center gap-1 px-2 py-1 rounded-lg bg-[#121622] border border-emerald-500/35 text-emerald-300 hover:border-emerald-400 text-[10px] font-mono font-bold tabular-nums transition-colors whitespace-nowrap shrink-0"
              title="Ethiopian Birr (ETB) Wallet Balance"
            >
              <span>
                {displayBalance.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })}
              </span>
              <span className="text-[8px] font-sans text-emerald-400/90">ETB</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal?.('register')}
              className="px-2.5 py-1 rounded-lg bg-[#121622] border border-[#D8B268]/40 text-[#F0D395] hover:border-[#D8B268] text-[10px] font-bold transition-colors whitespace-nowrap shrink-0"
            >
              Register
            </button>
          )}

          <button
            id="customer-support-header-btn"
            onClick={onOpenCustomerService || onOpenNotifications}
            title="Customer Support"
            className="w-7 h-7 rounded-lg bg-[#121622] border border-white/[0.08] hover:border-[#D8B268]/50 flex items-center justify-center text-[#D8B268] hover:text-[#F0D395] transition-colors shrink-0"
          >
            <Headphones size={13} />
          </button>
        </div>
      </div>
    </header>
  );
};
