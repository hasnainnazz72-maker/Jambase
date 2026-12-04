import React, { useState, useEffect } from 'react';
import { Clock, Headphones } from 'lucide-react';
import { User, TabType, CurrencyCode } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface HeaderProps {
  user: User | null;
  currentTab: TabType;
  onOpenNotifications: () => void;
  onOpenVIPModal?: () => void;
  onOpenLanguageModal: () => void;
  onOpenCustomerService?: () => void;
  onSwitchCurrency?: (currency: CurrencyCode) => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  currentTab,
  onOpenNotifications,
  onOpenVIPModal,
  onOpenLanguageModal,
  onOpenCustomerService,
  onSwitchCurrency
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
  const activeCurrency: CurrencyCode = user?.activeCurrency === 'ETB' ? 'ETB' : 'USD';
  const isEtb = activeCurrency === 'ETB';
  const displayVipLevel = isEtb ? (user?.etbVipLevel ?? 1) : (user?.vipLevel ?? 1);
  const displayBalance = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? user?.balance ?? 0);

  const getTabTitle = () => {
    switch (currentTab) {
      case 'grab':
        return isEtb ? 'ETB VIP Grab' : 'VIP Exclusive Grab';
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
    <header id="app-header" className="sticky top-0 z-30 bg-[#0a0a0d]/95 backdrop-blur-md border-b border-neutral-800/80 px-3 py-2.5">
      <div className="max-w-md mx-auto flex items-center justify-between gap-1.5">
        {/* Left Side: Brand Logo ONLY on Home Page */}
        {isHomePage ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-red-700 to-amber-900 border border-amber-500/70 flex items-center justify-center shadow-lg shadow-red-950/40 shrink-0">
              <span className="font-extrabold text-amber-300 text-xs tracking-tighter">JB</span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-col">
                <div className="flex items-baseline leading-none">
                  <span className="font-black text-xs text-red-600 tracking-tight">HBO</span>
                  <span className="font-extrabold text-xs text-[#E5A93C] tracking-wide ml-1">JAMBASE</span>
                </div>
                <div className="flex items-center gap-1 my-0.5">
                  <div className="h-[0.5px] w-2.5 bg-[#E5A93C]/60"></div>
                  <span className="font-bold text-[7px] text-[#E5A93C] tracking-[0.18em] leading-none">MUSIC</span>
                  <div className="h-[0.5px] w-2.5 bg-[#E5A93C]/60"></div>
                </div>
              </div>
              {utcTime && (
                <div className="flex items-center gap-1 text-[8px] font-mono text-neutral-400 leading-none mt-0.5">
                  <Clock size={8} className="text-[#E5A93C]" />
                  <span>{utcTime}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Non-Home Pages: Shows Tab Title */
          <div className="flex items-center gap-2">
            <div className="text-left">
              <h2 className="text-sm font-extrabold text-white tracking-wide">{getTabTitle()}</h2>
              {utcTime && (
                <div className="flex items-center gap-1 text-[10px] font-mono text-neutral-400">
                  <Clock size={9} className="text-amber-400" />
                  <span>{utcTime}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right Side: Currency Toggle, VIP Level, Language Switcher, Balance, Support */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Compact Independent USD | ETB Workspace Switcher */}
          {onSwitchCurrency && (
            <div
              className="flex items-center p-0.5 rounded-lg bg-neutral-900 border border-neutral-800 text-[9px] font-black"
              title="Switch Independent Currency System (USD or ETB)"
            >
              <button
                type="button"
                id="header-currency-usd-btn"
                onClick={() => onSwitchCurrency('USD')}
                className={`px-1.5 py-0.5 rounded-md transition-colors ${
                  !isEtb ? 'bg-[#DC2626] text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                USD
              </button>
              <button
                type="button"
                id="header-currency-etb-btn"
                onClick={() => onSwitchCurrency('ETB')}
                className={`px-1.5 py-0.5 rounded-md transition-colors ${
                  isEtb ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                ETB
              </button>
            </div>
          )}

          {/* VIP Level Badge */}
          <button
            onClick={onOpenVIPModal}
            className={`px-1.5 py-1 rounded-lg border text-[10px] font-bold transition-colors whitespace-nowrap ${
              isEtb
                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300 hover:border-emerald-400'
                : 'bg-[#3b080b] border-[#E5A93C]/60 text-[#E5A93C] hover:border-[#E5A93C]'
            }`}
          >
            {isEtb ? `ETB V${displayVipLevel}` : `VIP ${displayVipLevel}`}
          </button>

          {/* Language Selector Button */}
          <button
            id="language-selector-btn"
            onClick={onOpenLanguageModal}
            title="Switch Language"
            className="flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-neutral-900 border border-neutral-700/70 hover:border-amber-400/50 text-[10px] font-semibold text-neutral-200 transition-colors"
          >
            <span className="text-xs">{currentLanguageOption.flag}</span>
          </button>

          {/* Active Wallet Balance Pill */}
          <div
            onClick={onOpenVIPModal}
            className={`cursor-pointer flex items-center gap-0.5 px-2 py-1 rounded-lg bg-neutral-900 border text-[11px] font-bold transition-colors whitespace-nowrap ${
              isEtb
                ? 'border-emerald-600/60 text-emerald-300 hover:border-emerald-400'
                : 'border-neutral-700/60 text-[#E5A93C] hover:border-amber-400/50'
            }`}
            title={isEtb ? 'Active: Ethiopian Birr (ETB) Wallet' : 'Active: USD / USDT Wallet'}
          >
            {!isEtb && <span>$</span>}
            <span>
              {displayBalance.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
            </span>
            <span className="text-[9px] text-neutral-400">{isEtb ? 'ETB' : 'USDT'}</span>
          </div>

          {/* 24/7 VIP Customer Support / Service Button with Red Notification Dot */}
          <button
            id="customer-support-header-btn"
            onClick={onOpenCustomerService || onOpenNotifications}
            title="Customer Support"
            className="relative w-7 h-7 rounded-full bg-neutral-900 border border-neutral-700 hover:border-amber-400/50 flex items-center justify-center text-neutral-300 hover:text-amber-300 transition-colors shrink-0"
          >
            <Headphones size={13} />
            <span className="absolute top-0 right-0 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
          </button>
        </div>
      </div>
    </header>
  );
};
