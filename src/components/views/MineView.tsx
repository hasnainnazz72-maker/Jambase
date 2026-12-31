import React, { useState } from 'react';
import {
  ChevronRight,
  Headphones,
  Users,
  Building2,
  Clock,
  UserPlus,
  Crown,
  Globe,
  TrendingUp,
  Gift,
  Download
} from 'lucide-react';
import { User, VIPTier, PlatformNotice } from '../../types';
import { api, TeamResponse, FinanceResponse, IncomeResponse } from '../../services/api';
import { ETB_VIP_TIERS } from '../../data/seedData';
import { resolveMemberAvatar } from '../../data/mngMedia';
import { TeamReportModal } from '../mine/TeamReportModal';
import { TransactionHistoryModal } from '../mine/TransactionHistoryModal';
import { IncomeHistoryModal } from '../mine/IncomeHistoryModal';
import { SupportModal } from '../mine/SupportModals';
import { WelfareCenterModal } from '../mine/WelfareCenterModal';
import { MembershipLevelModal } from '../mine/MembershipLevelModal';
import { CompanyProfileModal } from '../mine/CompanyProfileModal';
import { InviteFriendsModal } from '../mine/InviteFriendsModal';
import { AuthModal } from '../auth/AuthModal';
import { LanguageSelectorModal } from '../LanguageSelectorModal';
import { useLanguage } from '../../i18n/LanguageContext';

interface MineViewProps {
  user: User | null;
  teamData: TeamResponse | null;
  financeData: FinanceResponse | null;
  incomeData: IncomeResponse | null;
  etbVipTiers?: VIPTier[];
  notices: PlatformNotice[];
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
  onOpenDownloadApp?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
  onLogout?: () => void;
}

export const MineView: React.FC<MineViewProps> = ({
  user,
  teamData,
  financeData,
  incomeData,
  etbVipTiers = ETB_VIP_TIERS,
  notices,
  onRefresh,
  onNavigateTab,
  onOpenDownloadApp,
  onOpenAuthModal,
  onLogout
}) => {
  const { t, currentLanguageOption } = useLanguage();

  const [showWelfareModal, setShowWelfareModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showAccountChangeModal, setShowAccountChangeModal] = useState(false);
  const [showIncomeHistoryModal, setShowIncomeHistoryModal] = useState(false);
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [showCustomerServiceModal, setShowCustomerServiceModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showMembershipModal, setShowMembershipModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);

  const activeTiers = etbVipTiers && etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS;
  const currentLevel = user?.etbVipLevel || 1;
  const currentTier = activeTiers.find((tier) => tier.level === currentLevel) || activeTiers[0];
  const etbBal = user?.etbBalance ?? 0;
  const etbTotal = user?.etbTotalAssets ?? (etbBal + (user?.etbFrozenBalance ?? 0));

  const menuRows = [
    {
      label: t('mine.welfareCenter', 'Welfare center'),
      icon: Gift,
      onClick: () => setShowWelfareModal(true)
    },
    {
      label: 'Daily profit history',
      icon: TrendingUp,
      onClick: () => setShowIncomeHistoryModal(true)
    },
    {
      label: t('mine.teamReport', "Team's income"),
      icon: Users,
      onClick: () => setShowTeamModal(true)
    },
    {
      label: t('mine.accountChange', 'Account change record'),
      icon: Clock,
      onClick: () => setShowAccountChangeModal(true)
    },
    {
      label: t('mine.companyProfile', 'Company Profile'),
      icon: Building2,
      onClick: () => setShowCompanyModal(true)
    },
    {
      label: t('mine.customerService', 'Customer service'),
      icon: Headphones,
      onClick: () => setShowCustomerServiceModal(true)
    },
    {
      label: t('mine.inviteFriends', 'Invite friends'),
      icon: UserPlus,
      onClick: () => setShowInviteModal(true)
    },
    ...(onOpenDownloadApp
      ? [
          {
            label: 'Download Android App',
            icon: Download,
            onClick: onOpenDownloadApp
          }
        ]
      : [])
  ];

  return (
    <div id="mine-view-container" className="pb-28 space-y-4 pt-1">
      {/* 1. VIP MEMBER PROFILE CARD (ETB) */}
      <section className="rounded-3xl border p-4 shadow-[0_14px_36px_rgba(0,0,0,0.6)] bg-gradient-to-br from-[#082018] via-[#0d171a] to-[#0a0d14] border-emerald-500/35">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setShowMembershipModal(true)}
              className="w-12 h-12 rounded-2xl p-[2px] bg-gradient-to-br from-[#F0D395] to-[#8C6726] shrink-0 overflow-hidden shadow-md"
            >
              <img
                src={resolveMemberAvatar(user?.avatar)}
                alt={user?.username || 'VIP Member'}
                className="w-full h-full rounded-[14px] object-cover bg-[#090b10]"
                referrerPolicy="no-referrer"
              />
            </button>
            <div className="min-w-0">
              <div className="font-display text-base font-bold text-[#F7F3EA] truncate">
                {user?.username || 'Member'}
              </div>
              <div className="text-[11px] text-[#9BA3B4] mt-0.5 truncate">
                <span className="text-emerald-300 font-semibold">
                  ETB VIP {currentLevel}
                </span>
                <span aria-hidden="true"> · </span>
                {`${(currentTier.dailyRate * 100).toFixed(1)}% daily`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMembershipModal(true)}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 transition-transform active:scale-95 bg-emerald-600 text-white"
          >
            <Crown size={12} />
            <span>{t('income.more', 'Tiers')}</span>
          </button>
        </div>

        {/* Balance Metrics */}
        <div className="grid grid-cols-2 gap-2.5 mt-4">
          <div className="p-3 rounded-2xl bg-[#07090e]/70 border border-white/[0.07]">
            <div className="font-mono tabular-nums text-lg font-bold tracking-tight truncate text-emerald-300">
              {etbBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              <span className="text-[11px] ml-1">ETB</span>
            </div>
            <div className="text-[10px] text-[#9BA3B4] mt-0.5">Available ETB</div>
          </div>

          <div className="p-3 rounded-2xl bg-[#07090e]/70 border border-white/[0.07]">
            <div className="font-mono tabular-nums text-lg font-bold text-[#F7F3EA] tracking-tight truncate">
              {etbTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              <span className="text-[11px] ml-1">ETB</span>
            </div>
            <div className="text-[10px] text-[#9BA3B4] mt-0.5">Total ETB Assets</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 mt-3">
          <button
            type="button"
            onClick={() => onNavigateTab('finance')}
            className="py-2.5 rounded-xl font-bold text-xs transition-transform active:scale-[0.98] bg-emerald-600 hover:bg-emerald-500 text-white"
          >
            Deposit ETB
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('finance')}
            className="py-2.5 rounded-xl border border-white/[0.14] bg-[#141824] hover:border-[#D8B268]/50 text-[#F7F3EA] font-bold text-xs transition-colors active:scale-[0.98]"
          >
            Withdraw ETB
          </button>
        </div>
      </section>

      {/* Menu List (clean hairline dividers, single card container) */}
      <section className="rounded-3xl mng-card divide-y divide-white/[0.06] overflow-hidden">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.label}
              type="button"
              onClick={row.onClick}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/[0.03] transition-colors text-left group min-h-[54px]"
            >
              <div className="flex items-center gap-3.5">
                <span className="w-9 h-9 rounded-xl bg-[#181d2b] border border-[#D8B268]/25 text-[#E5C178] flex items-center justify-center shrink-0">
                  <Icon size={16} />
                </span>
                <span className="text-[13px] font-medium text-[#F7F3EA] group-hover:text-[#F0D395] transition-colors">
                  {row.label}
                </span>
              </div>
              <ChevronRight size={17} className="text-[#7e8799] group-hover:text-[#F0D395] transition-colors" />
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowLanguageModal(true)}
          className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/[0.03] transition-colors text-left group min-h-[54px]"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-9 h-9 rounded-xl bg-[#181d2b] border border-[#D8B268]/25 text-[#E5C178] flex items-center justify-center shrink-0">
              <Globe size={16} />
            </span>
            <div>
              <span className="text-[13px] font-medium text-[#F7F3EA] group-hover:text-[#F0D395] transition-colors block">
                {t('mine.changeLanguage', 'Change Language')}
              </span>
              <span className="text-[10px] text-[#9BA3B4]">
                {currentLanguageOption.flag} {currentLanguageOption.nativeName}
              </span>
            </div>
          </div>
          <ChevronRight size={17} className="text-[#7e8799] group-hover:text-[#F0D395] transition-colors" />
        </button>
      </section>

      {/* Sign Out */}
      <div className="pt-2 pb-2 text-center">
        <button
          type="button"
          onClick={() => {
            if (onLogout) {
              onLogout();
            } else if (onOpenAuthModal) {
              api.logoutUser();
              onOpenAuthModal('login');
            } else {
              api.logoutUser();
            }
          }}
          className="text-xs font-semibold text-[#9BA3B4] hover:text-[#F7F3EA] transition-colors py-2.5 px-8 rounded-xl border border-white/[0.08] hover:border-white/[0.16] bg-[#10141f]"
        >
          {t('mine.logout', 'Sign out')}
        </button>
      </div>

      {/* All Existing Modals */}
      <WelfareCenterModal
        isOpen={showWelfareModal}
        onClose={() => setShowWelfareModal(false)}
        user={user}
        onRefresh={onRefresh}
      />

      <IncomeHistoryModal
        isOpen={showIncomeHistoryModal}
        onClose={() => setShowIncomeHistoryModal(false)}
        records={incomeData?.records || []}
        user={user}
      />

      <TeamReportModal
        isOpen={showTeamModal}
        onClose={() => setShowTeamModal(false)}
        teamData={teamData}
        user={user}
        onRefresh={onRefresh}
      />

      <TransactionHistoryModal
        isOpen={showAccountChangeModal}
        onClose={() => setShowAccountChangeModal(false)}
        transactions={financeData?.transactions || []}
      />

      <CompanyProfileModal
        isOpen={showCompanyModal}
        onClose={() => setShowCompanyModal(false)}
      />

      <SupportModal
        isOpen={showCustomerServiceModal}
        onClose={() => setShowCustomerServiceModal(false)}
        type="contact"
        modalType="contact"
        notices={notices}
      />

      <InviteFriendsModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        user={user}
      />

      <MembershipLevelModal
        isOpen={showMembershipModal}
        onClose={() => setShowMembershipModal(false)}
        user={user}
        etbVipTiers={etbVipTiers}
        onNavigateTab={onNavigateTab}
      />

      <LanguageSelectorModal
        isOpen={showLanguageModal}
        onClose={() => setShowLanguageModal(false)}
      />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          onRefresh();
        }}
        initialMode="register"
      />
    </div>
  );
};
