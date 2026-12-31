import React from 'react';
import { Home, ClipboardList, Crown, Wallet, User } from 'lucide-react';
import { TabType } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface BottomNavProps {
  currentTab: TabType;
  onChangeTab: (tab: TabType) => void;
  pendingTasksCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = React.memo(({
  currentTab,
  onChangeTab,
  pendingTasksCount = 0
}) => {
  const { t } = useLanguage();

  const tabs = [
    { id: 'home' as TabType, label: t('nav.home', 'Home'), icon: Home },
    {
      id: 'task' as TabType,
      label: t('nav.task', 'Task'),
      icon: ClipboardList,
      badge: pendingTasksCount > 0 ? pendingTasksCount : undefined
    },
    { id: 'grab' as TabType, label: t('nav.grab', 'Grab'), icon: Crown, isCenter: true },
    { id: 'finance' as TabType, label: t('nav.finance', 'Finance'), icon: Wallet },
    { id: 'mine' as TabType, label: t('nav.mine', 'Mine'), icon: User }
  ];

  return (
    <nav
      id="bottom-navigation-bar"
      className="fixed bottom-0 left-0 right-0 z-40 bg-[#080a0f]/94 backdrop-blur-xl border-t border-white/[0.08] pb-safe"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 h-16 relative">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;

          if (tab.isCenter) {
            return (
              <button
                key={tab.id}
                id={`tab-btn-${tab.id}`}
                onClick={() => onChangeTab(tab.id)}
                className="relative flex flex-col items-center justify-center -top-3.5 focus:outline-none group"
                aria-label={tab.label}
              >
                <div
                  className={`w-14 h-14 rounded-full p-[2px] transition-transform duration-200 active:scale-95 ${
                    isActive
                      ? 'bg-gradient-to-br from-[#F7E3B1] via-[#D8B268] to-[#8C6726] shadow-[0_10px_28px_rgba(216,178,104,0.35)] scale-105'
                      : 'bg-gradient-to-br from-[#D8B268]/90 via-[#9C7632] to-[#5E4518] shadow-[0_8px_22px_rgba(0,0,0,0.75)] group-hover:scale-105'
                  }`}
                >
                  <div
                    className={`w-full h-full rounded-full flex flex-col items-center justify-center transition-colors ${
                      isActive
                        ? 'bg-gradient-to-b from-[#231b11] to-[#0e0c0a]'
                        : 'bg-gradient-to-b from-[#171820] to-[#0b0d13]'
                    }`}
                  >
                    <Icon size={20} className="text-[#F0D395]" strokeWidth={2.2} />
                    <span className="font-display text-[9px] font-bold tracking-[0.06em] uppercase text-[#F0D395] leading-none mt-0.5 whitespace-nowrap">
                      {tab.label}
                    </span>
                  </div>
                </div>
              </button>
            );
          }

          return (
            <button
              key={tab.id}
              id={`tab-btn-${tab.id}`}
              onClick={() => onChangeTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                isActive ? 'text-[#E5C178]' : 'text-[#8b94a6] hover:text-[#F7F3EA]'
              }`}
            >
              <div className="relative">
                <Icon
                  size={20}
                  strokeWidth={isActive ? 2.2 : 1.8}
                  className={`transition-transform duration-150 ${isActive ? 'scale-105 text-[#E5C178]' : ''}`}
                />
                {tab.badge && (
                  <span className="absolute -top-1.5 -right-2 mng-gold-surface text-[9px] font-extrabold w-4 h-4 rounded-full flex items-center justify-center ring-2 ring-[#080a0f] tabular-nums">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] tracking-tight whitespace-nowrap ${
                  isActive ? 'font-bold text-[#F0D395]' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
              {isActive && (
                <span className="absolute bottom-1 w-5 h-[2px] rounded-full bg-gradient-to-r from-[#B58C42] via-[#F0D395] to-[#B58C42]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
});
