import React, { useState } from 'react';
import {
  ChevronRight,
  Headphones,
  Users,
  Building2,
  Clock,
  UserPlus,
  CircleDot,
  Globe,
  TrendingUp
} from 'lucide-react';
import { User, VIPTier, PlatformNotice, CurrencyCode } from '../../types';
import { api, TeamResponse, FinanceResponse, IncomeResponse } from '../../services/api';
import { VIP_TIERS, ETB_VIP_TIERS } from '../../data/seedData';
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
  vipTiers: VIPTier[];
  etbVipTiers?: VIPTier[];
  notices: PlatformNotice[];
  onSwitchCurrency?: (currency: CurrencyCode) => void;
  onRefresh: () => void;
  onNavigateTab: (tab: any) => void;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
  onLogout?: () => void;
}

export const MineView: React.FC<MineViewProps> = ({
  user,
  teamData,
  financeData,
  incomeData,
  vipTiers = VIP_TIERS,
  etbVipTiers = ETB_VIP_TIERS,
  notices,
  onSwitchCurrency,
  onRefresh,
  onNavigateTab,
  onOpenAuthModal,
  onLogout
}) => {
  const { t, currentLanguageOption } = useLanguage();

  // Modal states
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

  const isEtb = user?.activeCurrency === 'ETB';
  const activeTiers = isEtb
    ? (etbVipTiers && etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS)
    : (vipTiers && vipTiers.length > 0 ? vipTiers : VIP_TIERS);
  const currentLevel = isEtb ? (user?.etbVipLevel || 1) : (user?.vipLevel || 1);
  const currentTier = activeTiers.find(t => t.level === currentLevel) || activeTiers[0];
  const validCount = user?.validDirectMembersCount || 0;
  const requiredCount = currentTier?.minDirectMembers ?? 0;

  const usdBal = user?.usdBalance ?? 0;
  const usdTotal = user?.usdTotalAssets ?? (usdBal + (user?.usdFrozenBalance ?? 0));
  const etbBal = user?.etbBalance ?? 0;
  const etbTotal = user?.etbTotalAssets ?? (etbBal + (user?.etbFrozenBalance ?? 0));

  const primaryBalance = isEtb ? etbBal : usdBal;
  const primaryAssets = isEtb ? etbTotal : usdTotal;
  const secondaryBalance = isEtb ? usdBal : etbBal;

  return (
    <div id="mine-view-container" className="pb-28 space-y-4 pt-1 font-sans">
      {/* 1. TOP BAR: VIP Level & Invite progress + Avatar */}
      <div className="flex items-center justify-between px-1 py-1">
        <div className="flex items-center gap-2">
          <span className={`text-sm font-black tracking-wide ${isEtb ? 'text-emerald-300' : 'text-white'}`}>
            {isEtb ? `ETB VIP ${currentLevel}` : `VIP ${currentLevel}`}
          </span>
          <span className="text-xs text-neutral-400 font-medium">
            {isEtb
              ? `Daily Rate: ${(currentTier.dailyRate * 100).toFixed(1)}% ETB`
              : `Next level: ${validCount}/${requiredCount} (Invite friends)`}
          </span>
        </div>

        {/* Profile Group Badge */}
        <div
          onClick={() => setShowMembershipModal(true)}
          className="w-10 h-10 rounded-full p-0.5 bg-gradient-to-tr from-[#DC2626] via-[#B91C1C] to-[#E5A93C] shadow-md shadow-[#DC2626]/30 cursor-pointer overflow-hidden flex items-center justify-center shrink-0"
        >
          <img
            src={user?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400&auto=format&fit=crop&q=80'}
            alt="VIP Member"
            className="w-full h-full rounded-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>

      {/* Independent Currency Workspace Toggle */}
      {onSwitchCurrency && (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#111317] border border-neutral-800 text-xs font-black">
          <button
            type="button"
            id="mine-currency-usd-btn"
            onClick={() => onSwitchCurrency('USD')}
            className={`py-2 rounded-xl transition-all ${
              !isEtb ? 'bg-[#DC2626] text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            USD System (VIP {user?.vipLevel || 1})
          </button>
          <button
            type="button"
            id="mine-currency-etb-btn"
            onClick={() => onSwitchCurrency('ETB')}
            className={`py-2 rounded-xl transition-all ${
              isEtb ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            ETB System (ETB VIP {user?.etbVipLevel || 1})
          </button>
        </div>
      )}

      {/* 2. STATS SECTION: Available Balance & Total Assets for Active Workspace */}
      <div className="grid grid-cols-2 gap-3 py-1 px-1">
        <div className="p-3.5 rounded-2xl bg-[#111317] border border-neutral-800 text-center">
          <div className={`text-xl font-black tracking-tight ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
            {!isEtb && '$'}
            {primaryBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            {isEtb && <span className="text-xs ml-1">ETB</span>}
          </div>
          <div className="text-[11px] text-neutral-300 font-semibold mt-0.5">
            Available {isEtb ? 'ETB' : 'USD'} Balance
          </div>
          <span className="text-[9px] text-neutral-400 block mt-0.5">
            {isEtb ? 'CBE & Local Ethiopian Bank' : 'USDT (TRC20 / BEP20)'}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#111317] border border-neutral-800 text-center">
          <div className="text-xl font-black text-green-400 tracking-tight">
            {!isEtb && '$'}
            {primaryAssets.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            {isEtb && <span className="text-xs ml-1">ETB</span>}
          </div>
          <div className="text-[11px] text-neutral-300 font-semibold mt-0.5">
            Total {isEtb ? 'ETB' : 'USD'} Assets
          </div>
          <span className="text-[9px] text-neutral-400 block mt-0.5">
            {isEtb ? 'ETB VIP Tier Base' : 'USD VIP Tier Base'}
          </span>
        </div>
      </div>

      {/* Independent Secondary Wallet Summary Strip (Read-Only Separation Notice) */}
      <div className="px-3.5 py-2.5 rounded-2xl bg-[#111317]/80 border border-neutral-800/80 flex items-center justify-between text-[11px]">
        <span className="text-neutral-400">
          {isEtb ? 'Separate USD (USDT) Wallet:' : 'Separate Ethiopian Birr (ETB) Wallet:'}
        </span>
        <span className={`font-extrabold ${isEtb ? 'text-[#E5A93C]' : 'text-emerald-300'}`}>
          {isEtb
            ? `$${secondaryBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
            : `${secondaryBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`}
        </span>
      </div>

      {/* 3. MEMBERSHIP LEVEL CARD */}
      <div className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 flex items-center justify-between shadow-lg">
        <span className="text-sm font-extrabold text-white">
          {t('mine.membershipLevel', 'Membership level')}
        </span>
        <button
          onClick={() => setShowMembershipModal(true)}
          className="px-5 py-1.5 rounded-full bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] hover:to-[#DC2626] text-white font-extrabold text-xs shadow-md shadow-[#DC2626]/20 transition-transform active:scale-95 border border-[#E5A93C]/40"
        >
          {t('income.more', 'More')}
        </button>
      </div>

      {/* 4. ACTION BUTTONS: Recharge & Withdraw */}
      <div className="grid grid-cols-2 gap-3.5 pt-1">
        <button
          onClick={() => onNavigateTab('finance')}
          className="py-3 rounded-full border border-neutral-700 bg-transparent hover:border-[#DC2626] hover:text-[#E5A93C] text-white font-extrabold text-sm transition-all shadow-md text-center active:scale-98"
        >
          {t('home.quickDeposit', 'Recharge')}
        </button>

        <button
          onClick={() => onNavigateTab('finance')}
          className="py-3 rounded-full border border-neutral-700 bg-transparent hover:border-[#DC2626] hover:text-[#E5A93C] text-white font-extrabold text-sm transition-all shadow-md text-center active:scale-98"
        >
          {t('home.quickWithdraw', 'Withdraw')}
        </button>
      </div>

      {/* 5. MENU ITEMS LIST */}
      <div className="space-y-2.5 pt-2">
        {/* 1. welfare center */}
        <div
          onClick={() => setShowWelfareModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <CircleDot size={18} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.welfareCenter', 'Welfare center')}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 2. Daily Profit & Income Ledgers */}
        <div
          onClick={() => setShowIncomeHistoryModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <TrendingUp size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              Daily profit history
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 3. Team's income */}
        <div
          onClick={() => setShowTeamModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <Users size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.teamReport', "Team's income")}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 4. Account change record */}
        <div
          onClick={() => setShowAccountChangeModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <Clock size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.accountChange', 'Account change record')}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 5. Company Profile */}
        <div
          onClick={() => setShowCompanyModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <Building2 size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.companyProfile', 'Company Profile')}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 6. Customer service */}
        <div
          onClick={() => setShowCustomerServiceModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <Headphones size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.customerService', 'Customer service')}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 7. Invite friends */}
        <div
          onClick={() => setShowInviteModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <UserPlus size={16} className="text-[#FDE047]" />
            </span>
            <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors">
              {t('mine.inviteFriends', 'Invite friends')}
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>

        {/* 8. Language Switcher Row */}
        <div
          onClick={() => setShowLanguageModal(true)}
          className="p-4 rounded-2xl bg-[#111317] border border-neutral-850 hover:border-neutral-700 flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] group shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] border border-[#E5A93C]/30 flex items-center justify-center font-black shrink-0 shadow-sm">
              <Globe size={16} className="text-[#FDE047]" />
            </span>
            <div>
              <span className="text-sm font-semibold text-white group-hover:text-[#E5A93C] transition-colors block">
                {t('mine.changeLanguage', 'Change Language')}
              </span>
              <span className="text-[11px] text-neutral-400">
                {currentLanguageOption.flag} {currentLanguageOption.nativeName} ({currentLanguageOption.name})
              </span>
            </div>
          </div>
          <ChevronRight size={18} className="text-neutral-500 group-hover:text-white transition-colors" />
        </div>
      </div>

      {/* SIGN OUT BUTTON */}
      <div className="pt-6 pb-2 text-center flex flex-col items-center gap-2">
        <button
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
          className="text-sm font-bold text-neutral-300 hover:text-white transition-colors py-2 px-6 rounded-xl hover:bg-neutral-900"
        >
          {t('mine.logout', 'Sign out')}
        </button>
      </div>

      {/* ALL ATTACHED MODALS */}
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
        vipTiers={vipTiers}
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
