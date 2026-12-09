import React, { useState, useEffect } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  UploadCloud,
  DollarSign,
  Info,
  Landmark,
  Coins,
  Calendar
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { FinanceResponse, api } from '../../services/api';
import { CurrencyCode, PlatformCurrencyConfig } from '../../types';
import { ETB_CBE_BANK_INFO, ETHIOPIAN_BANKS, DEFAULT_CURRENCY_CONFIG } from '../../data/seedData';

interface FinanceViewProps {
  financeData: FinanceResponse | null;
  currencyConfig?: PlatformCurrencyConfig;
  onSwitchCurrency?: (currency: CurrencyCode) => void;
  onRefresh: () => void;
}

export const CRYPTO_DEPOSIT_INFO = {
  BEP20: {
    network: 'BNB Smart Chain (BEP20)',
    currency: 'USDT',
    address: '0xbd63907b714a667f5052c432cdc4ad3dc0d73658',
    minDeposit: 10,
    qrUrl: 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=0xbd63907b714a667f5052c432cdc4ad3dc0d73658'
  },
  TRC20: {
    network: 'Tron (TRC20)',
    currency: 'USDT',
    address: 'TETttTRj6ZX5gAm79RgDgDm6WHeMrnDjdy',
    minDeposit: 10,
    qrUrl: 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=TETttTRj6ZX5gAm79RgDgDm6WHeMrnDjdy'
  }
};

export const FinanceView: React.FC<FinanceViewProps> = ({
  financeData,
  currencyConfig: propCurrencyConfig,
  onSwitchCurrency,
  onRefresh
}) => {
  const user = financeData?.user;
  const activeCurrencyFromUser: CurrencyCode = user?.activeCurrency === 'ETB' ? 'ETB' : 'USD';
  const [currencyMode, setCurrencyMode] = useState<CurrencyCode>(activeCurrencyFromUser);

  useEffect(() => {
    if (user?.activeCurrency === 'ETB' || user?.activeCurrency === 'USD') {
      setCurrencyMode(user.activeCurrency);
    }
  }, [user?.activeCurrency]);

  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'deposit' | 'withdraw' | 'history'>('overview');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'deposits' | 'withdrawals'>('all');

  // Config from server / financeData / defaults
  const cfg: PlatformCurrencyConfig = financeData?.currencyConfig || propCurrencyConfig || DEFAULT_CURRENCY_CONFIG;
  const cbeInfo = financeData?.cbeBankInfo || ETB_CBE_BANK_INFO;
  const bankList = financeData?.ethiopianBanks?.length ? financeData.ethiopianBanks : ETHIOPIAN_BANKS;

  const isEtb = currencyMode === 'ETB';
  const minUsdDeposit = cfg.usdMinDeposit || 10;
  const minUsdWithdrawal = cfg.usdMinWithdrawal || 6;
  const usdFeeRate = cfg.usdWithdrawalFeeRate ?? 0.05;

  const minEtbDeposit = cfg.etbMinDeposit || cbeInfo.minDeposit || 2000;
  const minEtbWithdrawal = cfg.etbMinWithdrawal || 500;
  const etbFeeRate = cfg.etbWithdrawalFeeRate ?? 0.05;
  const etbCryptoEnabled = Boolean(cfg.etbCryptoWithdrawEnabled);
  const etbToUsdRate = cfg.etbToUsdRate > 0 ? cfg.etbToUsdRate : 125;

  // USD Deposit & Withdrawal state
  const [depositNetwork, setDepositNetwork] = useState<'BEP20' | 'TRC20'>('BEP20');
  const [withdrawNetwork, setWithdrawNetwork] = useState<'BEP20' | 'TRC20'>('TRC20');
  const [depositAmount, setDepositAmount] = useState<string>('10');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [paymentSlipUrl, setPaymentSlipUrl] = useState<string>('');
  const [slipFileName, setSlipFileName] = useState<string>('');
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // ETB Deposit specific fields
  const [etbDepositAmount, setEtbDepositAmount] = useState<string>('2000');
  const [etbDepositDate, setEtbDepositDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [etbReferenceNumber, setEtbReferenceNumber] = useState<string>('');

  // USD Withdrawal state
  const [withdrawAmount, setWithdrawAmount] = useState<string>('30');
  const [withdrawCryptoAddress, setWithdrawCryptoAddress] = useState<string>('');
  const [withdrawLoading, setWithdrawLoading] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // ETB Withdrawal specific state (Bank vs Crypto Payout)
  const [etbWithdrawMethod, setEtbWithdrawMethod] = useState<'BANK' | 'CRYPTO'>('BANK');
  const [etbWithdrawAmount, setEtbWithdrawAmount] = useState<string>('1000');
  const [etbSelectedBank, setEtbSelectedBank] = useState<string>(bankList[0] || 'Commercial Bank of Ethiopia (CBE)');
  const [etbCustomBankName, setEtbCustomBankName] = useState<string>('');
  const [etbAccountHolder, setEtbAccountHolder] = useState<string>('');
  const [etbAccountNumber, setEtbAccountNumber] = useState<string>('');
  const [etbCryptoNetwork, setEtbCryptoNetwork] = useState<'TRC20' | 'BEP20'>('TRC20');
  const [etbCryptoAddress, setEtbCryptoAddress] = useState<string>('');

  // Copy helper
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Strict System Isolation: filter all ledger lists to the selected system (USD vs ETB)
  const allTransactions = financeData?.transactions || [];
  const allWithdrawals = financeData?.withdrawals || [];
  const allDeposits = financeData?.deposits || [];

  const transactions = allTransactions.filter(t => (t.currency || 'USD').toUpperCase() === currencyMode);
  const withdrawals = allWithdrawals.filter(w => (w.currency || 'USD').toUpperCase() === currencyMode);
  const deposits = allDeposits.filter(d => (d.currency || 'USD').toUpperCase() === currencyMode);

  // Wallet Balances
  const usdAvailable = user?.usdBalance ?? 0;
  const usdFrozen = user?.usdFrozenBalance ?? 0;
  const usdTotalAssets = user?.usdTotalAssets ?? (usdAvailable + usdFrozen);

  const etbAvailable = user?.etbBalance ?? 0;
  const etbFrozen = user?.etbFrozenBalance ?? 0;
  const etbTotalAssets = user?.etbTotalAssets ?? (etbAvailable + etbFrozen);

  const availableBalance = isEtb ? etbAvailable : usdAvailable;
  const frozenBalance = isEtb ? etbFrozen : usdFrozen;
  const totalAssets = isEtb ? etbTotalAssets : usdTotalAssets;

  const handleCurrencyToggle = (next: CurrencyCode) => {
    setCurrencyMode(next);
    setDepositMsg(null);
    setWithdrawMsg(null);
    if (next === 'ETB' && etbWithdrawMethod === 'CRYPTO' && !etbCryptoEnabled) {
      setEtbWithdrawMethod('BANK');
    }
    if (onSwitchCurrency) {
      onSwitchCurrency(next);
    }
  };

  const handleCopy = (text: string, key = 'default') => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Handle Payment Slip Upload with client-side image compression
  const handleSlipFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setDepositMsg({ text: 'Please upload an image file (PNG, JPG, or JPEG)', isError: true });
      return;
    }

    if (file.size > 64 * 1024 * 1024) {
      setDepositMsg({ text: 'The selected image file is too large (exceeds 64MB limit). Please select a smaller photo.', isError: true });
      return;
    }

    setSlipFileName(file.name);
    setDepositMsg(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawResult = event.target?.result as string;
      if (!rawResult) return;

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 1280;
          let w = img.width;
          let h = img.height;

          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }

          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/jpeg', 0.82);
            setPaymentSlipUrl(compressed);
          } else {
            setPaymentSlipUrl(rawResult);
          }
        } catch {
          setPaymentSlipUrl(rawResult);
        }
      };
      img.onerror = () => {
        setPaymentSlipUrl(rawResult);
      };
      img.src = rawResult;
    };
    reader.readAsDataURL(file);
  };

  // Execute USD/USDT Deposit Request
  const handleExecuteUsdDeposit = async () => {
    const amt = parseFloat(depositAmount);
    if (isNaN(amt) || amt < minUsdDeposit) {
      setDepositMsg({ text: `Minimum recharge amount is $${minUsdDeposit.toFixed(2)} USDT (VIP 1 qualifying requirement)`, isError: true });
      return;
    }

    if (!referenceNumber.trim()) {
      setDepositMsg({
        text: `Please enter your blockchain transaction hash (TxID) from your ${depositNetwork} transfer`,
        isError: true
      });
      return;
    }

    if (!paymentSlipUrl.trim()) {
      setDepositMsg({ text: 'Please upload your transfer screenshot or payment receipt before submitting', isError: true });
      return;
    }

    setDepositLoading(true);
    setDepositMsg(null);

    try {
      const res = await api.deposit({
        amount: amt,
        referenceNumber: referenceNumber.trim(),
        paymentSlipUrl: paymentSlipUrl.trim(),
        currency: 'USD',
        network: depositNetwork,
        bankName: `USDT (${depositNetwork})`,
        accountHolder: 'Crypto Member',
        accountNumber: CRYPTO_DEPOSIT_INFO[depositNetwork].address,
        txHash: referenceNumber.trim()
      });
      confetti({ particleCount: 50, spread: 50, origin: { y: 0.6 } });
      setDepositMsg({ text: res.message });
      setReferenceNumber('');
      setPaymentSlipUrl('');
      setSlipFileName('');
      onRefresh();
    } catch (err: any) {
      setDepositMsg({ text: err.message || 'Recharge request submission failed', isError: true });
    } finally {
      setDepositLoading(false);
    }
  };

  // Execute ETB CBE Bank Deposit Request
  const handleExecuteEtbDeposit = async () => {
    const amt = parseFloat(etbDepositAmount);
    if (isNaN(amt) || amt < minEtbDeposit) {
      setDepositMsg({
        text: `Minimum ETB deposit amount is ${minEtbDeposit.toLocaleString()} ETB (ETB VIP 1 qualifying requirement).`,
        isError: true
      });
      return;
    }

    if (!etbReferenceNumber.trim()) {
      setDepositMsg({
        text: 'Please enter your Commercial Bank of Ethiopia (CBE) Transaction / Reference ID.',
        isError: true
      });
      return;
    }

    if (!etbDepositDate.trim()) {
      setDepositMsg({
        text: 'Please select the date of your CBE deposit transfer.',
        isError: true
      });
      return;
    }

    if (!paymentSlipUrl.trim()) {
      setDepositMsg({
        text: 'Please upload your CBE transfer payment screenshot before submitting.',
        isError: true
      });
      return;
    }

    setDepositLoading(true);
    setDepositMsg(null);

    try {
      const res = await api.deposit({
        amount: amt,
        currency: 'ETB',
        referenceNumber: etbReferenceNumber.trim(),
        depositDate: etbDepositDate.trim(),
        paymentSlipUrl: paymentSlipUrl.trim(),
        network: 'CBE Bank Transfer',
        bankName: cbeInfo.bankName,
        accountHolder: cbeInfo.accountHolder,
        accountNumber: cbeInfo.accountNumber
      });
      confetti({ particleCount: 50, spread: 50, origin: { y: 0.6 } });
      setDepositMsg({ text: res.message });
      setEtbReferenceNumber('');
      setPaymentSlipUrl('');
      setSlipFileName('');
      onRefresh();
    } catch (err: any) {
      setDepositMsg({ text: err.message || 'ETB deposit request submission failed', isError: true });
    } finally {
      setDepositLoading(false);
    }
  };

  // Execute USD/USDT Withdrawal Request
  const handleExecuteUsdWithdrawal = async () => {
    const amt = parseFloat(withdrawAmount);

    if (isNaN(amt) || amt < minUsdWithdrawal) {
      setWithdrawMsg({ text: `Minimum withdrawal is $${minUsdWithdrawal.toFixed(2)} USDT`, isError: true });
      return;
    }

    if (usdAvailable < amt) {
      setWithdrawMsg({ text: `Insufficient USD balance ($${usdAvailable.toFixed(2)} USDT available)`, isError: true });
      return;
    }

    if (!withdrawCryptoAddress.trim()) {
      setWithdrawMsg({ text: `Please enter your ${withdrawNetwork} USDT destination wallet address`, isError: true });
      return;
    }

    if (withdrawNetwork === 'BEP20' && !withdrawCryptoAddress.startsWith('0x')) {
      setWithdrawMsg({ text: 'BEP20 address must begin with "0x"', isError: true });
      return;
    }

    if (withdrawNetwork === 'TRC20' && !withdrawCryptoAddress.startsWith('T')) {
      setWithdrawMsg({ text: 'TRC20 address must begin with "T"', isError: true });
      return;
    }

    setWithdrawLoading(true);
    setWithdrawMsg(null);

    try {
      const res = await api.withdraw({
        amount: amt,
        currency: 'USD',
        payoutMethod: 'CRYPTO',
        network: withdrawNetwork,
        bankName: `USDT (${withdrawNetwork})`,
        accountHolder: 'Crypto Wallet',
        accountNumber: withdrawCryptoAddress.trim(),
        walletAddress: withdrawCryptoAddress.trim()
      });
      setWithdrawMsg({ text: res.message });
      onRefresh();
    } catch (err: any) {
      setWithdrawMsg({ text: err.message || 'Withdrawal request failed', isError: true });
    } finally {
      setWithdrawLoading(false);
    }
  };

  // Execute ETB Withdrawal Request (Ethiopian Bank OR Admin-Enabled Crypto Payout)
  const handleExecuteEtbWithdrawal = async () => {
    const amt = parseFloat(etbWithdrawAmount);
    if (isNaN(amt) || amt < minEtbWithdrawal) {
      setWithdrawMsg({ text: `Minimum ETB withdrawal is ${minEtbWithdrawal.toLocaleString()} ETB`, isError: true });
      return;
    }

    if (etbAvailable < amt) {
      setWithdrawMsg({ text: `Insufficient ETB balance (${etbAvailable.toLocaleString()} ETB available)`, isError: true });
      return;
    }

    if (etbWithdrawMethod === 'CRYPTO') {
      if (!etbCryptoEnabled) {
        setWithdrawMsg({ text: 'Crypto USDT payout for ETB accounts is currently disabled by Administrator.', isError: true });
        return;
      }
      if (!etbCryptoAddress.trim()) {
        setWithdrawMsg({ text: `Please enter your ${etbCryptoNetwork} USDT destination wallet address`, isError: true });
        return;
      }
      if (etbCryptoNetwork === 'BEP20' && !etbCryptoAddress.startsWith('0x')) {
        setWithdrawMsg({ text: 'BEP20 address must begin with "0x"', isError: true });
        return;
      }
      if (etbCryptoNetwork === 'TRC20' && !etbCryptoAddress.startsWith('T')) {
        setWithdrawMsg({ text: 'TRC20 address must begin with "T"', isError: true });
        return;
      }

      setWithdrawLoading(true);
      setWithdrawMsg(null);
      try {
        const res = await api.withdraw({
          amount: amt,
          currency: 'ETB',
          payoutMethod: 'CRYPTO',
          network: etbCryptoNetwork,
          walletAddress: etbCryptoAddress.trim(),
          accountNumber: etbCryptoAddress.trim()
        });
        setWithdrawMsg({ text: res.message });
        onRefresh();
      } catch (err: any) {
        setWithdrawMsg({ text: err.message || 'ETB crypto payout request failed', isError: true });
      } finally {
        setWithdrawLoading(false);
      }
      return;
    }

    // BANK payout
    const resolvedBankName = etbSelectedBank === 'OTHER' ? etbCustomBankName.trim() : etbSelectedBank.trim();
    if (!resolvedBankName) {
      setWithdrawMsg({ text: 'Please select or enter your Ethiopian bank name.', isError: true });
      return;
    }
    if (!etbAccountHolder.trim()) {
      setWithdrawMsg({ text: 'Please enter the bank account holder full name.', isError: true });
      return;
    }
    if (!etbAccountNumber.trim()) {
      setWithdrawMsg({ text: 'Please enter your bank account number.', isError: true });
      return;
    }

    setWithdrawLoading(true);
    setWithdrawMsg(null);
    try {
      const res = await api.withdraw({
        amount: amt,
        currency: 'ETB',
        payoutMethod: 'BANK',
        bankName: resolvedBankName,
        accountHolder: etbAccountHolder.trim(),
        accountNumber: etbAccountNumber.trim()
      });
      setWithdrawMsg({ text: res.message });
      onRefresh();
    } catch (err: any) {
      setWithdrawMsg({ text: err.message || 'ETB bank withdrawal request failed', isError: true });
    } finally {
      setWithdrawLoading(false);
    }
  };

  // Calculations for withdrawal preview cards
  const usdWdNum = parseFloat(withdrawAmount) || 0;
  const calcUsdFee = usdWdNum * usdFeeRate;
  const calcUsdNet = Math.max(0, usdWdNum - calcUsdFee);
  const remainingIfUsdWd = usdAvailable - usdWdNum;

  const etbWdNum = parseFloat(etbWithdrawAmount) || 0;
  const calcEtbFee = etbWdNum * etbFeeRate;
  const calcEtbNet = Math.max(0, etbWdNum - calcEtbFee);
  const calcEtbUsdEquivalent = etbToUsdRate > 0 ? calcEtbNet / etbToUsdRate : 0;
  const remainingIfEtbWd = etbAvailable - etbWdNum;

  const formatMoney = (val: number, cur: CurrencyCode = currencyMode) => {
    const formatted = Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return cur === 'ETB' ? `${formatted} ETB` : `$${formatted} USDT`;
  };

  return (
    <div id="finance-view-container" className="pb-28 space-y-4">
      {/* Strict Independent System Switcher */}
      <div className="rounded-2xl bg-[#111218] border border-neutral-800 p-2 space-y-2">
        <div className="grid grid-cols-2 gap-1.5 text-xs font-black">
          <button
            type="button"
            id="finance-system-usd-btn"
            onClick={() => handleCurrencyToggle('USD')}
            className={`py-2.5 px-3 rounded-xl transition-all border flex flex-col items-center ${
              !isEtb
                ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white border-[#E5A93C]/60 shadow-lg shadow-[#DC2626]/20'
                : 'bg-neutral-900/80 border-neutral-800 text-neutral-400 hover:text-white'
            }`}
          >
            <span>System A • USD</span>
            <span className="text-[10px] font-semibold opacity-80">
              ${usdAvailable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
            </span>
          </button>

          <button
            type="button"
            id="finance-system-etb-btn"
            onClick={() => handleCurrencyToggle('ETB')}
            className={`py-2.5 px-3 rounded-xl transition-all border flex flex-col items-center ${
              isEtb
                ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white border-emerald-400/60 shadow-lg shadow-emerald-950/30'
                : 'bg-neutral-900/80 border-neutral-800 text-neutral-400 hover:text-white'
            }`}
          >
            <span>System B • ETB</span>
            <span className="text-[10px] font-semibold opacity-80">
              {etbAvailable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
            </span>
          </button>
        </div>

        <div className="px-2 pb-0.5 flex items-center gap-1.5 text-[10px] text-neutral-400">
          <Info size={12} className={isEtb ? 'text-emerald-400 shrink-0' : 'text-[#E5A93C] shrink-0'} />
          <span>USD and ETB wallets are 100% independent. No auto-conversion or cross-currency transfers.</span>
        </div>
      </div>

      {/* Sub Tabs Navigation */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-neutral-900/90 rounded-2xl border border-neutral-800 text-xs font-bold">
        {[
          { id: 'overview', label: 'Wallet' },
          { id: 'deposit', label: isEtb ? 'Deposit ETB' : 'Recharge' },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'history', label: 'Records' }
        ].map((tab) => (
          <button
            key={tab.id}
            id={`finance-subtab-${tab.id}`}
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`py-2 rounded-xl transition-all ${
              activeSubTab === tab.id
                ? isEtb
                  ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white shadow-md border border-emerald-400/40'
                  : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white shadow-md shadow-[#DC2626]/20 border border-[#E5A93C]/40'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeSubTab === 'overview' && (
        <div className="space-y-4">
          <div
            className={`relative overflow-hidden rounded-3xl p-5 border shadow-2xl ${
              isEtb
                ? 'bg-gradient-to-br from-[#071f17] via-[#0b1514] to-[#0c0d12] border-emerald-500/50 shadow-emerald-950/40'
                : 'bg-gradient-to-br from-[#1b0808] via-[#140a0f] to-[#0c0d12] border-amber-500/50 shadow-red-950/40'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center font-black text-sm shadow-inner ${
                    isEtb
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : 'bg-gradient-to-tr from-amber-500/30 to-red-600/30 text-amber-400 border-amber-500/40'
                  }`}
                >
                  {isEtb ? <Landmark size={20} /> : <DollarSign size={20} />}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-black text-white text-base">
                      {isEtb ? 'Ethiopian Birr (ETB) Wallet' : 'USD / USDT Wallet'}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        isEtb
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {isEtb ? `ETB VIP ${user?.etbVipLevel ?? 1}` : `VIP ${user?.vipLevel ?? 1}`}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-400">
                    {isEtb ? 'CBE Local Deposit & Bank/Crypto Payout' : 'BEP20 & TRC20 Supported'}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-neutral-400 block">Status</span>
                <span className="text-xs font-bold text-green-400 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" /> Active
                </span>
              </div>
            </div>

            {/* Available Balance */}
            <div className="mt-5">
              <span className="text-[11px] uppercase font-bold text-neutral-400 tracking-wider block">
                Available {isEtb ? 'ETB' : 'USD'} Balance
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-white tracking-tight">
                  {!isEtb && '$'}
                  {availableBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className={`text-sm font-extrabold ${isEtb ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {isEtb ? 'ETB' : 'USDT'}
                </span>
              </div>
            </div>

            {/* Details Row */}
            <div className="mt-4 pt-3 border-t border-neutral-800/80 grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800/60">
                <span className="text-[10px] text-neutral-400 block">Frozen In Transit</span>
                <span className="text-sm font-bold text-neutral-200 mt-0.5 block">
                  {formatMoney(frozenBalance)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-neutral-800/60">
                <span className="text-[10px] text-neutral-400 block">Total {isEtb ? 'ETB' : 'USD'} Assets</span>
                <span className="text-sm font-bold text-green-400 mt-0.5 block">
                  {formatMoney(totalAssets)}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                onClick={() => setActiveSubTab('deposit')}
                className={`py-3 rounded-2xl text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all border ${
                  isEtb
                    ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 border-emerald-400/40'
                    : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] shadow-[#DC2626]/25 border-[#E5A93C]/40'
                }`}
              >
                <ArrowDownLeft size={16} /> {isEtb ? 'Deposit ETB (CBE)' : 'Recharge USDT'}
              </button>
              <button
                onClick={() => setActiveSubTab('withdraw')}
                className="py-3 rounded-2xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white font-black text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
              >
                <ArrowUpRight size={16} /> {isEtb ? 'Withdraw ETB' : 'Withdraw USDT'}
              </button>
            </div>
          </div>

          {/* Pending Recharges Watcher */}
          {deposits.filter(d => d.status === 'Pending').length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="animate-spin" /> Pending {currencyMode} Deposit ({deposits.filter(d => d.status === 'Pending').length})
                </span>
                <span>
                  {formatMoney(deposits.find(d => d.status === 'Pending')?.amount || 0)}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-1 font-mono">
                Ref: {deposits.find(d => d.status === 'Pending')?.referenceNumber || deposits.find(d => d.status === 'Pending')?.id} •{' '}
                {deposits.find(d => d.status === 'Pending')?.bankName || deposits.find(d => d.status === 'Pending')?.network} •{' '}
                <span className="text-amber-400 font-bold">Pending Admin Verification</span>
              </p>
            </div>
          )}

          {/* Pending Withdrawals Watcher */}
          {withdrawals.filter(w => w.status === 'Pending').length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} /> Pending {currencyMode} Withdrawal
                </span>
                <span>
                  {formatMoney(withdrawals.find(w => w.status === 'Pending')?.amount || 0)}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-1">
                Ref: {withdrawals.find(w => w.status === 'Pending')?.id} •{' '}
                {withdrawals.find(w => w.status === 'Pending')?.bankName} •{' '}
                <span className="text-amber-400 font-semibold">Pending Admin Audit</span>
              </p>
            </div>
          )}

          {/* Quick Recent Transactions */}
          <div className="bg-[#12131a] rounded-2xl border border-neutral-800 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-300">
                Recent {currencyMode} Activity
              </h3>
              <button
                onClick={() => setActiveSubTab('history')}
                className="text-xs text-[#E5A93C] font-semibold hover:underline"
              >
                View All
              </button>
            </div>
            <div className="space-y-2.5">
              {transactions.slice(0, 5).map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'daily_income' ||
                  tx.type === 'vip_profit' ||
                  tx.type === 'team_commission' ||
                  tx.type === 'task_commission' ||
                  tx.type === 'referral_commission' ||
                  tx.type === 'task_reward';
                return (
                  <div key={tx.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-neutral-900/50">
                    <div className="min-w-0 flex-1 pr-2">
                      <span className="font-semibold text-white block truncate">{tx.title}</span>
                      <span className="text-[10px] text-neutral-500">{new Date(tx.createdAt).toLocaleDateString()}</span>
                    </div>
                    <span className={`font-extrabold whitespace-nowrap ${isCredit ? (isEtb ? 'text-emerald-400' : 'text-[#E5A93C]') : 'text-neutral-300'}`}>
                      {isCredit ? '+' : '-'}{formatMoney(tx.amount)}
                    </span>
                  </div>
                );
              })}
              {transactions.length === 0 && (
                <p className="text-center text-neutral-500 text-xs py-4">No recent {currencyMode} transactions</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. DEPOSIT / RECHARGE TAB */}
      {activeSubTab === 'deposit' && !isEtb && (
        <div className="space-y-4">
          {/* Network Selection Tabs */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1.5 block">Select Recharge Network</label>
            <div className="grid grid-cols-2 gap-2">
              {(['BEP20', 'TRC20'] as const).map((net) => (
                <button
                  key={net}
                  onClick={() => setDepositNetwork(net)}
                  className={`py-3 px-3 rounded-2xl text-xs font-extrabold flex flex-col items-center gap-1 transition-all border ${
                    depositNetwork === net
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white border-[#E5A93C]/40 shadow-lg shadow-[#DC2626]/20'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="text-sm font-black">USDT ({net})</span>
                  <span className="text-[10px] font-normal opacity-80">{CRYPTO_DEPOSIT_INFO[net].network}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Crypto Deposit Info Card */}
          <div className="rounded-3xl bg-[#121319] border border-neutral-800/90 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
              <div>
                <h4 className="text-xs font-black text-white">Official {CRYPTO_DEPOSIT_INFO[depositNetwork].network} Deposit</h4>
                <p className="text-[10px] text-amber-300">Min. Deposit: ${minUsdDeposit.toFixed(2)} USDT (VIP 1)</p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-300 text-[10px] font-extrabold border border-green-500/30">
                Verified Address
              </span>
            </div>

            <div className="flex flex-col items-center justify-center pt-1 pb-2">
              <div className="p-3 bg-white rounded-2xl shadow-xl border-2 border-amber-400/40">
                <img
                  src={CRYPTO_DEPOSIT_INFO[depositNetwork].qrUrl}
                  alt={`${depositNetwork} QR Code`}
                  className="w-40 h-40 object-contain rounded-lg"
                />
              </div>
              <span className="text-[10px] text-neutral-400 mt-2 font-mono">Scan QR code or copy deposit address below</span>
            </div>

            <div>
              <span className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">
                Your Unique {depositNetwork} Deposit Address
              </span>
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-black/60 border border-neutral-800 font-mono text-xs">
                <span className="flex-1 break-all text-white font-bold select-all">
                  {CRYPTO_DEPOSIT_INFO[depositNetwork].address}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(CRYPTO_DEPOSIT_INFO[depositNetwork].address, 'crypto-addr')}
                  className="p-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 shrink-0 transition-colors"
                >
                  {copiedKey === 'crypto-addr' ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200 space-y-1">
              <p className="font-semibold flex items-center gap-1 text-amber-300">
                <Info size={12} /> Important Warning:
              </p>
              <p>
                Send only <strong>USDT</strong> via <strong>{CRYPTO_DEPOSIT_INFO[depositNetwork].network}</strong>. Sending any other asset or using the wrong network may result in permanent loss.
              </p>
            </div>
          </div>

          {/* Amount Presets */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1.5 block">Select Amount (USDT)</label>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {['10', '30', '50', '100', '500', '2000', '5000'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDepositAmount(amt)}
                  className={`py-2 rounded-xl text-xs font-black transition-all ${
                    depositAmount === amt
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white shadow-md border border-[#E5A93C]/40'
                      : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  ${Number(amt).toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Amount Input */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1 block">Custom Amount (USDT)</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 font-bold text-xs">
                USDT $
              </span>
              <input
                type="number"
                min={minUsdDeposit}
                step="1"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                className="w-full pl-20 pr-4 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-sm font-bold focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <span className="text-[10px] text-neutral-400 mt-1 block">
              Minimum recharge is ${minUsdDeposit.toFixed(2)} USDT (qualifies for VIP 1 daily earnings)
            </span>
          </div>

          {/* TxID Hash Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-amber-300">
                Blockchain Transaction Hash (TxID) *
              </label>
              <span className="text-[10px] text-neutral-400 font-mono">Mandatory</span>
            </div>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="e.g. 0x... (BEP20) or Tron TxID (TRC20)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          {/* Payment Slip Upload */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-amber-300">Upload Transfer Screenshot *</label>
              <span className="text-[10px] text-neutral-400 font-mono">Mandatory</span>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-900/90 border border-neutral-800 border-dashed hover:border-neutral-700 transition-colors">
              <input
                type="file"
                id="slip-upload-input"
                accept="image/*"
                onChange={handleSlipFileUpload}
                className="hidden"
              />

              {!paymentSlipUrl ? (
                <label
                  htmlFor="slip-upload-input"
                  className="flex flex-col items-center justify-center cursor-pointer py-3 text-center"
                >
                  <UploadCloud size={32} className="text-[#E5A93C] mb-2" />
                  <span className="text-xs font-bold text-white">Click to upload payment screenshot</span>
                  <span className="text-[11px] text-neutral-400 mt-0.5">Supports PNG, JPG, JPEG (Max 64MB)</span>
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden max-h-48 border border-neutral-700 bg-black flex items-center justify-center">
                    <img
                      src={paymentSlipUrl}
                      alt="Payment Slip Preview"
                      className="max-h-48 object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-300 truncate max-w-[200px]">
                      {slipFileName || 'transfer_receipt.jpg'}
                    </span>
                    <label
                      htmlFor="slip-upload-input"
                      className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-bold cursor-pointer"
                    >
                      Change Screenshot
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {depositMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                depositMsg.isError ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-[#DC2626]/15 text-[#FDE047] border border-[#DC2626]/30'
              }`}
            >
              {depositMsg.isError ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
              <span>{depositMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-deposit-btn"
            onClick={handleExecuteUsdDeposit}
            disabled={depositLoading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] text-white font-extrabold text-sm shadow-lg shadow-[#DC2626]/20 transition-all active:scale-[0.98] disabled:opacity-50 border border-[#E5A93C]/40"
          >
            {depositLoading ? 'Submitting Recharge Request...' : `Submit Recharge Request ($${depositAmount || 0} USDT)`}
          </button>
        </div>
      )}

      {/* 2B. ETB CBE LOCAL BANK DEPOSIT TAB */}
      {activeSubTab === 'deposit' && isEtb && (
        <div className="space-y-4">
          {/* Official Commercial Bank of Ethiopia Card */}
          <div className="rounded-3xl bg-[#0b1815] border border-emerald-500/40 p-5 space-y-3.5 shadow-xl">
            <div className="flex items-center justify-between pb-2.5 border-b border-emerald-900/60">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center justify-center">
                  <Landmark size={18} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white">Ethiopian Local Bank Deposit (ETB)</h4>
                  <p className="text-[10px] text-emerald-300">Min. Deposit: {minEtbDeposit.toLocaleString()} ETB (ETB VIP 1)</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold border border-emerald-500/30">
                Official CBE
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-black/50 border border-neutral-800">
                <span className="text-[10px] uppercase font-bold text-neutral-400 block">Bank Name</span>
                <span className="font-extrabold text-white text-sm mt-0.5 block">{cbeInfo.bankName}</span>
              </div>

              <div className="p-3 rounded-2xl bg-black/50 border border-neutral-800 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Account Number</span>
                  <span className="font-mono font-black text-emerald-300 text-base tracking-wider select-all">
                    {cbeInfo.accountNumber}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(cbeInfo.accountNumber, 'cbe-acct')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'cbe-acct' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === 'cbe-acct' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-black/50 border border-neutral-800 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Account Holder</span>
                  <span className="font-extrabold text-white text-sm">{cbeInfo.accountHolder}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(cbeInfo.accountHolder, 'cbe-holder')}
                  className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'cbe-holder' ? <Check size={14} /> : <Copy size={14} />}
                  Copy
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-200 space-y-1">
              <p className="font-semibold flex items-center gap-1 text-emerald-300">
                <Info size={12} /> Verification Rule:
              </p>
              <p>
                Transfer ETB directly to <strong>{cbeInfo.bankName}</strong> ({cbeInfo.accountHolder}) and upload your receipt below. All ETB deposits remain <strong>Pending</strong> until manually verified and approved by Admin.
              </p>
            </div>
          </div>

          {/* ETB Amount Presets */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1.5 block">Select Deposit Amount (ETB)</label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {['2000', '5000', '10000', '50000', '100000', '250000', '500000', '2000000'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setEtbDepositAmount(amt)}
                  className={`py-2 px-1 rounded-xl text-[11px] font-black transition-all ${
                    etbDepositAmount === amt
                      ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white shadow-md border border-emerald-400/40'
                      : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  {Number(amt).toLocaleString()} ETB
                </button>
              ))}
            </div>
          </div>

          {/* Custom ETB Amount */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1 block">Deposit Amount (ETB) *</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400 font-bold text-xs">
                ETB
              </span>
              <input
                type="number"
                min={minEtbDeposit}
                step="1"
                value={etbDepositAmount}
                onChange={(e) => setEtbDepositAmount(e.target.value)}
                className="w-full pl-14 pr-4 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-sm font-bold focus:outline-none focus:border-emerald-400"
              />
            </div>
            <span className="text-[10px] text-neutral-400 mt-1 block">
              Minimum ETB deposit is {minEtbDeposit.toLocaleString()} ETB (qualifies for ETB VIP 1: 2.0% daily compound yield)
            </span>
          </div>

          {/* Deposit Date */}
          <div>
            <label className="text-xs font-bold text-emerald-300 mb-1 flex items-center gap-1.5">
              <Calendar size={13} /> Deposit Date *
            </label>
            <input
              type="date"
              value={etbDepositDate}
              onChange={(e) => setEtbDepositDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
            />
          </div>

          {/* CBE Reference ID */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-emerald-300">
                Bank Transaction / Reference ID *
              </label>
              <span className="text-[10px] text-neutral-400 font-mono">Unique CBE Ref</span>
            </div>
            <input
              type="text"
              value={etbReferenceNumber}
              onChange={(e) => setEtbReferenceNumber(e.target.value)}
              placeholder="e.g. FT24339CBE123456"
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-emerald-400"
            />
          </div>

          {/* Payment Screenshot Upload */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-emerald-300">Upload CBE Payment Screenshot *</label>
              <span className="text-[10px] text-neutral-400 font-mono">Mandatory</span>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-900/90 border border-neutral-800 border-dashed hover:border-emerald-500/40 transition-colors">
              <input
                type="file"
                id="etb-slip-upload-input"
                accept="image/*"
                onChange={handleSlipFileUpload}
                className="hidden"
              />

              {!paymentSlipUrl ? (
                <label
                  htmlFor="etb-slip-upload-input"
                  className="flex flex-col items-center justify-center cursor-pointer py-3 text-center"
                >
                  <UploadCloud size={32} className="text-emerald-400 mb-2" />
                  <span className="text-xs font-bold text-white">Click to upload CBE receipt screenshot</span>
                  <span className="text-[11px] text-neutral-400 mt-0.5">Supports PNG, JPG, JPEG (Max 64MB)</span>
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden max-h-48 border border-neutral-700 bg-black flex items-center justify-center">
                    <img
                      src={paymentSlipUrl}
                      alt="CBE Payment Slip Preview"
                      className="max-h-48 object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-300 truncate max-w-[200px]">
                      {slipFileName || 'cbe_receipt.jpg'}
                    </span>
                    <label
                      htmlFor="etb-slip-upload-input"
                      className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-bold cursor-pointer"
                    >
                      Change Screenshot
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {depositMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                depositMsg.isError ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
              }`}
            >
              {depositMsg.isError ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
              <span>{depositMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-etb-deposit-btn"
            onClick={handleExecuteEtbDeposit}
            disabled={depositLoading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 text-white font-extrabold text-sm shadow-lg transition-all active:scale-[0.98] disabled:opacity-50 border border-emerald-400/40"
          >
            {depositLoading
              ? 'Submitting ETB Deposit...'
              : `Submit ETB Deposit (${Number(etbDepositAmount || 0).toLocaleString()} ETB)`}
          </button>
        </div>
      )}

      {/* 3A. USD WITHDRAWAL TAB */}
      {activeSubTab === 'withdraw' && !isEtb && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 to-red-950/30 border border-amber-500/30 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-semibold text-neutral-400 block">Available USD Withdrawal</span>
              <span className="text-xl font-black text-[#E5A93C]">
                ${usdAvailable.toFixed(2)} USDT
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-semibold text-neutral-400 block">Service Fee</span>
              <span className="text-xs font-extrabold text-amber-300">{(usdFeeRate * 100).toFixed(1).replace(/\.0$/, '')}% Platform Fee</span>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1.5 block">Select Payout Network</label>
            <div className="grid grid-cols-2 gap-2">
              {(['TRC20', 'BEP20'] as const).map((net) => (
                <button
                  key={net}
                  onClick={() => setWithdrawNetwork(net)}
                  className={`py-3 px-3 rounded-2xl text-xs font-extrabold flex flex-col items-center gap-1 transition-all border ${
                    withdrawNetwork === net
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white border-[#E5A93C]/40 shadow-lg shadow-[#DC2626]/20'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="text-sm font-black">USDT ({net})</span>
                  <span className="text-[10px] font-normal opacity-80">{net === 'TRC20' ? 'Tron Network' : 'BNB Chain'}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1 block">
              Recipient {withdrawNetwork} USDT Wallet Address *
            </label>
            <input
              type="text"
              value={withdrawCryptoAddress}
              onChange={(e) => setWithdrawCryptoAddress(e.target.value)}
              placeholder={withdrawNetwork === 'BEP20' ? 'e.g. 0x...' : 'e.g. T...'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-neutral-300 mb-1.5 block">
              Quick Select Amount (Min ${minUsdWithdrawal} USDT)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {['6', '10', '30', '50', '100'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setWithdrawAmount(amt)}
                  className={`py-1.5 rounded-xl text-xs font-bold transition-all ${
                    withdrawAmount === amt
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white shadow-md border border-[#E5A93C]/40'
                      : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  ${amt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-neutral-300 mb-1 block">
              Withdrawal Amount (USDT)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 font-bold text-xs">USDT</span>
              <input
                type="number"
                min={minUsdWithdrawal}
                step="1"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="w-full pl-16 pr-16 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-sm font-bold focus:outline-none focus:border-[#E5A93C]"
              />
              <button
                type="button"
                onClick={() => setWithdrawAmount(String(Math.floor(usdAvailable)))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-extrabold text-[#E5A93C] hover:underline"
              >
                MAX
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#0c0d12] border border-neutral-800 space-y-2 text-xs">
            <div className="flex justify-between text-neutral-400">
              <span>Withdrawal Amount</span>
              <span className="font-semibold text-neutral-200">${usdWdNum.toFixed(2)} USDT</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>Platform Service Fee ({(usdFeeRate * 100).toFixed(1).replace(/\.0$/, '')}%)</span>
              <span className="font-semibold text-neutral-200">-${calcUsdFee.toFixed(2)} USDT</span>
            </div>
            <div className="pt-2 border-t border-neutral-800 flex justify-between font-bold">
              <span className="text-white">Net Payout Received</span>
              <span className="text-base text-[#E5A93C]">
                ${calcUsdNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
              </span>
            </div>
          </div>

          {remainingIfUsdWd < minUsdDeposit && (
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-amber-400 mt-0.5" />
              <div>
                <span className="font-extrabold block">Notice: VIP 1 Balance Threshold</span>
                <p className="mt-0.5 text-neutral-400">
                  After this withdrawal, your remaining USD balance will be ${Math.max(0, remainingIfUsdWd).toFixed(2)} USDT. Daily USD Grab earnings require at least ${minUsdDeposit.toFixed(2)} USDT.
                </p>
              </div>
            </div>
          )}

          {withdrawMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                withdrawMsg.isError ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-[#DC2626]/15 text-[#FDE047] border border-[#DC2626]/30'
              }`}
            >
              {withdrawMsg.isError ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
              <span>{withdrawMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-withdraw-btn"
            onClick={handleExecuteUsdWithdrawal}
            disabled={withdrawLoading || usdAvailable < usdWdNum}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] text-white font-extrabold text-sm transition-all disabled:opacity-40 shadow-lg shadow-[#DC2626]/20 border border-[#E5A93C]/40"
          >
            {withdrawLoading ? 'Processing Withdrawal...' : `Submit Withdrawal Request ($${withdrawAmount || 0} USDT)`}
          </button>
        </div>
      )}

      {/* 3B. ETB WITHDRAWAL TAB (Ethiopian Local Bank + Admin-Enabled Crypto Payout) */}
      {activeSubTab === 'withdraw' && isEtb && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 to-neutral-900 border border-emerald-500/30 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-semibold text-neutral-400 block">Available ETB Balance</span>
              <span className="text-xl font-black text-emerald-300">
                {etbAvailable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-semibold text-neutral-400 block">ETB Service Fee</span>
              <span className="text-xs font-extrabold text-emerald-300">{(etbFeeRate * 100).toFixed(1).replace(/\.0$/, '')}% Fee</span>
            </div>
          </div>

          {/* Payout Method Selection */}
          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1.5 block">Select ETB Payout Channel</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEtbWithdrawMethod('BANK')}
                className={`py-3 px-3 rounded-2xl text-xs font-extrabold flex flex-col items-center gap-1 transition-all border ${
                  etbWithdrawMethod === 'BANK'
                    ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white border-emerald-400/50 shadow-lg'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1 text-xs font-black"><Landmark size={14} /> Ethiopian Bank</span>
                <span className="text-[10px] font-normal opacity-80">Direct Local ETB Payout</span>
              </button>

              <button
                type="button"
                disabled={!etbCryptoEnabled}
                onClick={() => etbCryptoEnabled && setEtbWithdrawMethod('CRYPTO')}
                className={`py-3 px-3 rounded-2xl text-xs font-extrabold flex flex-col items-center gap-1 transition-all border ${
                  !etbCryptoEnabled
                    ? 'bg-neutral-900/40 border-neutral-800/60 text-neutral-600 cursor-not-allowed'
                    : etbWithdrawMethod === 'CRYPTO'
                    ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white border-emerald-400/50 shadow-lg'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1 text-xs font-black"><Coins size={14} /> Crypto (USDT)</span>
                <span className="text-[10px] font-normal opacity-80">
                  {etbCryptoEnabled ? `1 USDT = ${etbToUsdRate} ETB` : 'Disabled by Admin'}
                </span>
              </button>
            </div>
          </div>

          {etbWithdrawMethod === 'BANK' ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-neutral-300 mb-1 block">Select Ethiopian Bank *</label>
                <select
                  value={etbSelectedBank}
                  onChange={(e) => setEtbSelectedBank(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white font-semibold focus:outline-none focus:border-emerald-400"
                >
                  {bankList.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  <option value="OTHER">Other Ethiopian Bank...</option>
                </select>
              </div>

              {etbSelectedBank === 'OTHER' && (
                <div>
                  <label className="text-xs font-bold text-neutral-300 mb-1 block">Enter Bank Name *</label>
                  <input
                    type="text"
                    value={etbCustomBankName}
                    onChange={(e) => setEtbCustomBankName(e.target.value)}
                    placeholder="e.g. Oromia Bank"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-neutral-300 mb-1 block">Bank Account Holder Name *</label>
                <input
                  type="text"
                  value={etbAccountHolder}
                  onChange={(e) => setEtbAccountHolder(e.target.value)}
                  placeholder="Full legal name matching your bank account"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 mb-1 block">Bank Account Number *</label>
                <input
                  type="text"
                  value={etbAccountNumber}
                  onChange={(e) => setEtbAccountNumber(e.target.value)}
                  placeholder="e.g. 1000..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200">
                Crypto Payout Rate: <strong>1 USDT = {etbToUsdRate} ETB</strong> (Admin-configured). Deductions are taken strictly from your <strong>ETB balance</strong>.
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['TRC20', 'BEP20'] as const).map((net) => (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setEtbCryptoNetwork(net)}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border ${
                      etbCryptoNetwork === net
                        ? 'bg-emerald-700 text-white border-emerald-400'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                    }`}
                  >
                    USDT ({net})
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 mb-1 block">
                  Destination {etbCryptoNetwork} USDT Address *
                </label>
                <input
                  type="text"
                  value={etbCryptoAddress}
                  onChange={(e) => setEtbCryptoAddress(e.target.value)}
                  placeholder={etbCryptoNetwork === 'BEP20' ? 'e.g. 0x...' : 'e.g. T...'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
          )}

          {/* ETB Amount Presets */}
          <div>
            <label className="text-xs font-semibold text-neutral-300 mb-1.5 block">
              Quick Select Amount (Min {minEtbWithdrawal.toLocaleString()} ETB)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {['500', '1000', '2000', '5000', '10000'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setEtbWithdrawAmount(amt)}
                  className={`py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                    etbWithdrawAmount === amt
                      ? 'bg-emerald-700 text-white shadow-md border border-emerald-400/50'
                      : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  {Number(amt).toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-neutral-300 mb-1 block">
              Withdrawal Amount (ETB)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400 font-bold text-xs">ETB</span>
              <input
                type="number"
                min={minEtbWithdrawal}
                step="1"
                value={etbWithdrawAmount}
                onChange={(e) => setEtbWithdrawAmount(e.target.value)}
                className="w-full pl-14 pr-16 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-sm font-bold focus:outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                onClick={() => setEtbWithdrawAmount(String(Math.floor(etbAvailable)))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-extrabold text-emerald-400 hover:underline"
              >
                MAX
              </button>
            </div>
          </div>

          {/* ETB Fee & Net Payout Summary */}
          <div className="p-3.5 rounded-2xl bg-[#0c0d12] border border-neutral-800 space-y-2 text-xs">
            <div className="flex justify-between text-neutral-400">
              <span>Withdrawal Amount</span>
              <span className="font-semibold text-neutral-200">{etbWdNum.toLocaleString()} ETB</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>ETB Service Fee ({(etbFeeRate * 100).toFixed(1).replace(/\.0$/, '')}%)</span>
              <span className="font-semibold text-neutral-200">-{calcEtbFee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB</span>
            </div>
            <div className="pt-2 border-t border-neutral-800 flex justify-between font-bold">
              <span className="text-white">Net ETB Payout</span>
              <span className="text-base text-emerald-300">
                {calcEtbNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
              </span>
            </div>
            {etbWithdrawMethod === 'CRYPTO' && etbCryptoEnabled && (
              <div className="flex justify-between text-[11px] text-amber-300 pt-1">
                <span>Estimated Crypto Equivalent (@ {etbToUsdRate} ETB/USDT)</span>
                <span className="font-black">${calcEtbUsdEquivalent.toFixed(2)} USDT</span>
              </div>
            )}
          </div>

          {remainingIfEtbWd < minEtbDeposit && (
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-amber-400 mt-0.5" />
              <div>
                <span className="font-extrabold block">Notice: ETB VIP 1 Balance Threshold</span>
                <p className="mt-0.5 text-neutral-400">
                  After this withdrawal, your remaining ETB balance will be {Math.max(0, remainingIfEtbWd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB. Daily ETB compound earnings require at least {minEtbDeposit.toLocaleString()} ETB.
                </p>
              </div>
            </div>
          )}

          {withdrawMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                withdrawMsg.isError ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30'
              }`}
            >
              {withdrawMsg.isError ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
              <span>{withdrawMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-etb-withdraw-btn"
            onClick={handleExecuteEtbWithdrawal}
            disabled={withdrawLoading || etbAvailable < etbWdNum}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 text-white font-extrabold text-sm transition-all disabled:opacity-40 shadow-lg border border-emerald-400/40"
          >
            {withdrawLoading
              ? 'Submitting ETB Withdrawal...'
              : `Submit ETB Withdrawal (${etbWdNum.toLocaleString()} ETB)`}
          </button>
        </div>
      )}

      {/* 4. HISTORY TAB */}
      {activeSubTab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 p-1 bg-neutral-900 rounded-xl border border-neutral-800 text-[11px] font-semibold">
            {(['all', 'deposits', 'withdrawals'] as const).map((filter) => (
              <button
                key={filter}
                onClick={() => setHistoryFilter(filter)}
                className={`flex-1 py-1 rounded-lg capitalize transition-colors ${
                  historyFilter === filter
                    ? isEtb
                      ? 'bg-emerald-700 text-white font-bold border border-emerald-400/40'
                      : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold border border-[#E5A93C]/40'
                    : 'text-neutral-400'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {transactions
              .filter(t => {
                if (historyFilter === 'deposits') return t.type === 'deposit';
                if (historyFilter === 'withdrawals') return t.type === 'withdrawal';
                return true;
              })
              .map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'daily_income' ||
                  tx.type === 'vip_profit' ||
                  tx.type === 'team_commission' ||
                  tx.type === 'task_commission' ||
                  tx.type === 'referral_commission' ||
                  tx.type === 'task_reward';
                const txCur: CurrencyCode = tx.currency === 'ETB' ? 'ETB' : 'USD';
                return (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-2xl bg-[#12131a] border border-neutral-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white truncate">{tx.title}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase ${
                            tx.status === 'completed'
                              ? 'bg-[#DC2626]/15 text-[#FDE047] border border-[#DC2626]/30'
                              : tx.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{tx.description}</p>
                      <span className="text-[10px] text-neutral-500 mt-1 block">
                        {new Date(tx.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-sm font-extrabold whitespace-nowrap ${
                          isCredit ? (txCur === 'ETB' ? 'text-emerald-400' : 'text-[#E5A93C]') : 'text-neutral-200'
                        }`}
                      >
                        {isCredit ? '+' : '-'}{formatMoney(tx.amount, txCur)}
                      </span>
                    </div>
                  </div>
                );
              })}
            {transactions.length === 0 && (
              <p className="text-center text-neutral-500 text-xs py-8">No {currencyMode} records found</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
