import React, { useState, useRef } from 'react';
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
  Info,
  Landmark,
  Calendar,
  Loader2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { FinanceResponse, api } from '../../services/api';
import { formatUtcDateTime, getUtcDateKey } from '../../utils/utcTime';
import { PlatformCurrencyConfig } from '../../types';
import { ETB_CBE_BANK_INFO, ETB_TELEBIRR_INFO, ETHIOPIAN_BANKS, DEFAULT_CURRENCY_CONFIG } from '../../data/seedData';

interface FinanceViewProps {
  financeData: FinanceResponse | null;
  currencyConfig?: PlatformCurrencyConfig;
  onRefresh: () => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  financeData,
  currencyConfig: propCurrencyConfig,
  onRefresh
}) => {
  const user = financeData?.user;
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'deposit' | 'withdraw' | 'history'>('overview');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'deposits' | 'withdrawals'>('all');

  const cfg: PlatformCurrencyConfig = financeData?.currencyConfig || propCurrencyConfig || DEFAULT_CURRENCY_CONFIG;
  const cbeInfo = financeData?.cbeBankInfo || ETB_CBE_BANK_INFO;
  const telebirrInfo = financeData?.telebirrInfo || ETB_TELEBIRR_INFO;
  const bankList = financeData?.ethiopianBanks?.length ? financeData.ethiopianBanks : ETHIOPIAN_BANKS;

  const minEtbDeposit = cfg.etbMinDeposit || cbeInfo.minDeposit || 2000;
  const minEtbWithdrawal = cfg.etbMinWithdrawal || 500;
  const etbFeeRate = cfg.etbWithdrawalFeeRate ?? 0.05;

  // ETB Deposit state
  const [selectedDepositMethod, setSelectedDepositMethod] = useState<'telebirr' | 'cbe'>('telebirr');
  const activeDepositInfo = selectedDepositMethod === 'telebirr' ? telebirrInfo : cbeInfo;
  const [etbDepositAmount, setEtbDepositAmount] = useState<string>('2000');
  const [etbDepositDate, setEtbDepositDate] = useState<string>(() => getUtcDateKey());
  const [etbReferenceNumber, setEtbReferenceNumber] = useState<string>('');
  const [paymentSlipUrl, setPaymentSlipUrl] = useState<string>('');
  const [slipFileName, setSlipFileName] = useState<string>('');
  const [slipProcessing, setSlipProcessing] = useState(false);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const depositInFlightRef = useRef(false);

  // ETB Local Bank Withdrawal state
  const [etbWithdrawAmount, setEtbWithdrawAmount] = useState<string>('1000');
  const [etbSelectedBank, setEtbSelectedBank] = useState<string>(bankList[0] || 'Commercial Bank of Ethiopia (CBE)');
  const [etbCustomBankName, setEtbCustomBankName] = useState<string>('');
  const [etbAccountHolder, setEtbAccountHolder] = useState<string>('');
  const [etbAccountNumber, setEtbAccountNumber] = useState<string>('');
  const [withdrawLoading, setWithdrawLoading] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const withdrawInFlightRef = useRef(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Strict ETB-only ledger views
  const transactions = (financeData?.transactions || []).filter((t) => (t.currency || 'ETB').toUpperCase() === 'ETB');
  const withdrawals = (financeData?.withdrawals || []).filter((w) => (w.currency || 'ETB').toUpperCase() === 'ETB');
  const deposits = (financeData?.deposits || []).filter((d) => (d.currency || 'ETB').toUpperCase() === 'ETB');

  const etbAvailable = user?.etbBalance ?? 0;
  const etbFrozen = user?.etbFrozenBalance ?? 0;
  const etbTotalAssets = user?.etbTotalAssets ?? (etbAvailable + etbFrozen);

  const handleCopy = (text: string, key = 'default') => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSlipFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setDepositMsg({ text: 'Please upload an image file (PNG, JPG, or JPEG).', isError: true });
      return;
    }

    if (file.size > 64 * 1024 * 1024) {
      setDepositMsg({ text: 'The selected image file exceeds the 64MB limit. Please choose a smaller photo.', isError: true });
      return;
    }

    setSlipFileName(file.name);
    setSlipProcessing(true);
    setDepositMsg(null);

    const reader = new FileReader();
    reader.onerror = () => {
      setSlipProcessing(false);
      setDepositMsg({ text: 'Failed to read receipt image. Please try another photo.', isError: true });
    };
    reader.onload = (event) => {
      const rawResult = event.target?.result as string;
      if (!rawResult) {
        setSlipProcessing(false);
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 960;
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
            setPaymentSlipUrl(canvas.toDataURL('image/jpeg', 0.72));
          } else {
            setPaymentSlipUrl(rawResult);
          }
        } catch {
          setPaymentSlipUrl(rawResult);
        } finally {
          setSlipProcessing(false);
        }
      };
      img.onerror = () => {
        setPaymentSlipUrl(rawResult);
        setSlipProcessing(false);
      };
      img.src = rawResult;
    };
    reader.readAsDataURL(file);
  };

  const handleExecuteEtbDeposit = async () => {
    if (depositInFlightRef.current || depositLoading) return;

    if (slipProcessing) {
      setDepositMsg({ text: 'Please wait a moment while your receipt image finishes preparing.', isError: true });
      return;
    }

    const amt = parseFloat(etbDepositAmount);
    if (!Number.isFinite(amt) || amt < minEtbDeposit) {
      setDepositMsg({
        text: `Minimum ETB deposit amount is ${minEtbDeposit.toLocaleString()} ETB (ETB VIP 1 qualifying requirement).`,
        isError: true
      });
      return;
    }

    if (!etbReferenceNumber.trim()) {
      setDepositMsg({
        text: `Please enter your ${activeDepositInfo.bankName} Transaction / Reference ID.`,
        isError: true
      });
      return;
    }

    if (!etbDepositDate.trim()) {
      setDepositMsg({
        text: `Please select the date of your ${activeDepositInfo.bankName} deposit transfer.`,
        isError: true
      });
      return;
    }

    if (!paymentSlipUrl.trim()) {
      setDepositMsg({
        text: `Please upload your ${activeDepositInfo.bankName} transfer payment screenshot before submitting.`,
        isError: true
      });
      return;
    }

    depositInFlightRef.current = true;
    setDepositLoading(true);
    setDepositMsg(null);

    try {
      const res = await api.deposit({
        amount: amt,
        currency: 'ETB',
        referenceNumber: etbReferenceNumber.trim(),
        depositDate: etbDepositDate.trim(),
        paymentSlipUrl: paymentSlipUrl.trim(),
        network: selectedDepositMethod === 'telebirr' ? 'Telebirr' : 'CBE Bank Transfer',
        bankName: activeDepositInfo.bankName,
        accountHolder: activeDepositInfo.accountHolder,
        accountNumber: activeDepositInfo.accountNumber
      });
      setDepositMsg({ text: res.message || 'Deposit request submitted successfully!' });
      setEtbReferenceNumber('');
      setPaymentSlipUrl('');
      setSlipFileName('');
      try {
        confetti({ particleCount: 50, spread: 50, origin: { y: 0.6 }, colors: ['#10b981', '#d8b268', '#f0d395'] });
      } catch {}
      void onRefresh();
    } catch (err: any) {
      setDepositMsg({ text: err?.message || 'ETB deposit request submission failed. Please try again.', isError: true });
    } finally {
      depositInFlightRef.current = false;
      setDepositLoading(false);
    }
  };

  const handleExecuteEtbWithdrawal = async () => {
    if (withdrawInFlightRef.current || withdrawLoading) return;

    const amt = parseFloat(etbWithdrawAmount);
    if (!Number.isFinite(amt) || amt < minEtbWithdrawal) {
      setWithdrawMsg({ text: `Minimum ETB withdrawal is ${minEtbWithdrawal.toLocaleString()} ETB.`, isError: true });
      return;
    }

    if (etbAvailable < amt) {
      setWithdrawMsg({ text: `Insufficient ETB balance (${etbAvailable.toLocaleString()} ETB available).`, isError: true });
      return;
    }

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

    withdrawInFlightRef.current = true;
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
      setWithdrawMsg({ text: res.message || 'Withdrawal request submitted successfully!' });
      setEtbAccountNumber('');
      void onRefresh();
    } catch (err: any) {
      setWithdrawMsg({ text: err?.message || 'ETB bank withdrawal request failed. Please try again.', isError: true });
    } finally {
      withdrawInFlightRef.current = false;
      setWithdrawLoading(false);
    }
  };

  const etbWdNum = parseFloat(etbWithdrawAmount) || 0;
  const calcEtbFee = etbWdNum * etbFeeRate;
  const calcEtbNet = Math.max(0, etbWdNum - calcEtbFee);
  const remainingIfEtbWd = etbAvailable - etbWdNum;

  const formatEtb = (val: number) =>
    `${Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;

  const renderStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'approved' || s === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 size={10} /> {status}
        </span>
      );
    }
    if (s === 'rejected' || s === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/30">
          <XCircle size={10} /> {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
        <Clock size={10} /> {status}
      </span>
    );
  };

  return (
    <div id="finance-view-container" className="pb-28 space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#0c0f16] border border-emerald-500/25 p-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
            <Landmark size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white font-display truncate">Ethiopian Birr (ETB) Finance</h2>
            <p className="text-[10px] text-neutral-400 truncate">Official CBE deposits & local Ethiopian bank payouts</p>
          </div>
        </div>
        <span className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/35 text-emerald-300 shrink-0">
          ETB ONLY
        </span>
      </div>

      {/* Sub Tabs Navigation */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-[#0c0f16] rounded-2xl border border-white/10 text-xs font-bold">
        {[
          { id: 'overview', label: 'Wallet' },
          { id: 'deposit', label: 'Deposit' },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'history', label: 'Records' }
        ].map((tab) => (
          <button
            key={tab.id}
            id={`finance-subtab-${tab.id}`}
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`py-2 rounded-xl transition-all ${
              activeSubTab === tab.id
                ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 text-white shadow-md border border-emerald-400/40'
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
          <div className="relative overflow-hidden rounded-3xl p-5 border shadow-2xl bg-gradient-to-br from-[#071f17] via-[#0b1514] to-[#080c0d] border-emerald-500/45 shadow-emerald-950/40">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl border flex items-center justify-center bg-emerald-500/20 text-emerald-300 border-emerald-400/40 shadow-inner">
                  <Landmark size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-black text-white text-base font-display">ETB Wallet</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border bg-emerald-500/20 text-emerald-300 border-emerald-500/40">
                      ETB VIP {user?.etbVipLevel ?? 1}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-400">CBE Local Deposit & Bank Payout</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-neutral-400 block">Status</span>
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Active
                </span>
              </div>
            </div>

            <div className="mt-5">
              <span className="text-[11px] uppercase font-bold text-neutral-400 tracking-wider block">
                Available ETB Balance
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-white tracking-tight font-display tabular-nums">
                  {etbAvailable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-sm font-extrabold text-emerald-400">ETB</span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                <span className="text-[10px] text-neutral-400 block">Frozen In Transit</span>
                <span className="text-sm font-bold text-neutral-200 mt-0.5 block tabular-nums">
                  {formatEtb(etbFrozen)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                <span className="text-[10px] text-neutral-400 block">Total ETB Assets</span>
                <span className="text-sm font-bold mt-0.5 block tabular-nums text-emerald-400">
                  {formatEtb(etbTotalAssets)}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                onClick={() => setActiveSubTab('deposit')}
                className="py-3 rounded-2xl font-black text-xs flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all border bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 text-white border-emerald-400/40"
              >
                <ArrowDownLeft size={16} /> Deposit ETB (CBE)
              </button>
              <button
                onClick={() => setActiveSubTab('withdraw')}
                className="py-3 rounded-2xl bg-[#121621] hover:bg-white/10 border border-white/15 text-white font-black text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
              >
                <ArrowUpRight size={16} /> Withdraw ETB
              </button>
            </div>
          </div>

          {deposits.filter((d) => d.status === 'Pending').length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="animate-spin" /> Pending ETB Deposit ({deposits.filter((d) => d.status === 'Pending').length})
                </span>
                <span>{formatEtb(deposits.find((d) => d.status === 'Pending')?.amount || 0)}</span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-1 font-mono">
                Ref: {deposits.find((d) => d.status === 'Pending')?.referenceNumber || deposits.find((d) => d.status === 'Pending')?.id} •{' '}
                {deposits.find((d) => d.status === 'Pending')?.bankName || 'CBE'} •{' '}
                <span className="text-amber-400 font-bold">Pending Admin Verification</span>
              </p>
            </div>
          )}

          {withdrawals.filter((w) => w.status === 'Pending').length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} /> Pending ETB Withdrawal
                </span>
                <span>{formatEtb(withdrawals.find((w) => w.status === 'Pending')?.amount || 0)}</span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-1">
                Ref: {withdrawals.find((w) => w.status === 'Pending')?.id} •{' '}
                {withdrawals.find((w) => w.status === 'Pending')?.bankName} •{' '}
                <span className="text-amber-400 font-semibold">Pending Admin Audit</span>
              </p>
            </div>
          )}

          <div className="bg-[#0c0f16] rounded-2xl border border-white/10 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-300">
                Recent ETB Activity
              </h3>
              <button
                onClick={() => setActiveSubTab('history')}
                className="text-xs text-[#d8b268] font-semibold hover:underline"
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
                  <div key={tx.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-[#121621]/80 border border-white/5">
                    <div className="min-w-0 flex-1 pr-2">
                      <span className="font-semibold text-white block truncate">{tx.title}</span>
                      <span className="text-[10px] text-neutral-500 font-mono">{formatUtcDateTime(tx.createdAt)}</span>
                    </div>
                    <span className={`font-extrabold whitespace-nowrap tabular-nums ${isCredit ? 'text-emerald-400' : 'text-neutral-300'}`}>
                      {isCredit ? '+' : '-'}{formatEtb(tx.amount)}
                    </span>
                  </div>
                );
              })}
              {transactions.length === 0 && (
                <p className="text-center text-neutral-500 text-xs py-4">No recent ETB transactions</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. ETB DEPOSIT TAB — TELEBIRR & CBE */}
      {activeSubTab === 'deposit' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#0b1815] border border-emerald-500/40 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-2.5 border-b border-emerald-900/60">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Landmark size={18} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white">Official ETB Deposit Methods</h4>
                  <p className="text-[10px] text-emerald-300">Min. Deposit: {minEtbDeposit.toLocaleString()} ETB (ETB VIP 1)</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold border border-emerald-500/30 shrink-0">
                Tap to select
              </span>
            </div>

            {/* Both Official Payment Methods */}
            <div className="space-y-3">
              {[
                {
                  id: 'telebirr' as const,
                  title: 'Telebirr',
                  badge: 'Mobile Money',
                  accountNumber: telebirrInfo.accountNumber,
                  accountHolder: telebirrInfo.accountHolder,
                  accent: 'border-[#d8b268]/60 bg-[#d8b268]/10'
                },
                {
                  id: 'cbe' as const,
                  title: 'Commercial Bank of Ethiopia (CBE)',
                  badge: 'Bank Transfer',
                  accountNumber: cbeInfo.accountNumber,
                  accountHolder: cbeInfo.accountHolder,
                  accent: 'border-emerald-400/60 bg-emerald-500/10'
                }
              ].map((method) => {
                const isSelected = selectedDepositMethod === method.id;
                return (
                  <div
                    key={method.id}
                    onClick={() => setSelectedDepositMethod(method.id)}
                    className={`rounded-2xl border p-3.5 space-y-2.5 text-xs transition-all cursor-pointer ${
                      isSelected ? method.accent : 'bg-black/45 border-neutral-800 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-emerald-400' : 'border-neutral-600'
                          }`}
                        >
                          {isSelected && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
                        </span>
                        <span className="font-extrabold text-white text-sm truncate">{method.title}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-black/50 border border-white/10 text-[10px] font-bold text-neutral-300 shrink-0">
                        {isSelected ? 'Selected' : method.badge}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase font-bold text-neutral-400 block">Account Number</span>
                        <span className="font-mono font-black text-emerald-300 text-base tracking-wider select-all break-all">
                          {method.accountNumber}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(method.accountNumber, `${method.id}-acct`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedKey === `${method.id}-acct` ? <Check size={14} /> : <Copy size={14} />}
                        {copiedKey === `${method.id}-acct` ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div className="p-2.5 rounded-xl bg-black/60 border border-neutral-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase font-bold text-neutral-400 block">Full Account Name</span>
                        <span className="font-extrabold text-white text-sm select-all break-words">
                          {method.accountHolder}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(method.accountHolder, `${method.id}-holder`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedKey === `${method.id}-holder` ? <Check size={14} /> : <Copy size={14} />}
                        {copiedKey === `${method.id}-holder` ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-200 space-y-1">
              <p className="font-semibold flex items-center gap-1 text-emerald-300">
                <Info size={12} /> Verification Rule:
              </p>
              <p>
                Transfer ETB directly to <strong>{activeDepositInfo.bankName}</strong> ({activeDepositInfo.accountHolder}) and upload
                your receipt below. All ETB deposits remain <strong>Pending</strong> until manually verified and
                approved by Admin.
              </p>
            </div>
          </div>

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
                      : 'bg-[#121621] border border-white/10 text-neutral-300 hover:border-emerald-500/40'
                  }`}
                >
                  {Number(amt).toLocaleString()} ETB
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-neutral-300 mb-1 block">Deposit Amount (ETB) *</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400 font-bold text-xs">ETB</span>
              <input
                type="number"
                min={minEtbDeposit}
                step="1"
                value={etbDepositAmount}
                onChange={(e) => setEtbDepositAmount(e.target.value)}
                className="w-full pl-14 pr-4 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-white text-sm font-bold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <span className="text-[10px] text-neutral-400 mt-1 block">
              Minimum deposit is {minEtbDeposit.toLocaleString()} ETB (qualifies for ETB VIP 1 at 3% daily compound profit).
            </span>
          </div>

          <div>
            <label className="text-xs font-bold text-emerald-300 mb-1 block">
              {selectedDepositMethod === 'telebirr' ? 'Telebirr' : 'CBE'} Transaction / Reference ID *
            </label>
            <input
              type="text"
              value={etbReferenceNumber}
              onChange={(e) => setEtbReferenceNumber(e.target.value)}
              placeholder={selectedDepositMethod === 'telebirr' ? 'e.g. BL72ABC123' : 'e.g. FT25012ABCDE'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-emerald-300 mb-1 flex items-center gap-1.5">
              <Calendar size={12} /> Transfer Date (UTC) *
            </label>
            <input
              type="date"
              value={etbDepositDate}
              onChange={(e) => setEtbDepositDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-emerald-300">
                Upload {selectedDepositMethod === 'telebirr' ? 'Telebirr' : 'CBE'} Transfer Receipt *
              </label>
              <span className="text-[10px] text-neutral-400 font-mono">Mandatory</span>
            </div>

            <div className="p-4 rounded-2xl bg-[#121621]/90 border border-white/15 border-dashed hover:border-emerald-500/50 transition-colors">
              <input
                type="file"
                id="slip-upload-input"
                accept="image/*"
                onChange={handleSlipFileUpload}
                className="hidden"
              />

              {!paymentSlipUrl ? (
                <label htmlFor="slip-upload-input" className="flex flex-col items-center justify-center cursor-pointer py-3 text-center">
                  <UploadCloud size={32} className="text-emerald-400 mb-2" />
                  <span className="text-xs font-bold text-white">
                    Click to upload {selectedDepositMethod === 'telebirr' ? 'Telebirr' : 'CBE'} payment receipt
                  </span>
                  <span className="text-[11px] text-neutral-400 mt-0.5">Supports PNG, JPG, JPEG (Max 64MB)</span>
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden max-h-48 border border-white/15 bg-black flex items-center justify-center">
                    <img src={paymentSlipUrl} alt="CBE Receipt Preview" className="max-h-48 object-contain" />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-300 truncate max-w-[200px]">{slipFileName || 'cbe_receipt.jpg'}</span>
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
                depositMsg.isError
                  ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                  : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/35'
              }`}
            >
              {depositMsg.isError ? <AlertTriangle size={15} className="shrink-0" /> : <CheckCircle2 size={15} className="shrink-0" />}
              <span>{depositMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-deposit-btn"
            type="button"
            onClick={handleExecuteEtbDeposit}
            disabled={depositLoading || slipProcessing}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 text-white font-extrabold text-sm shadow-lg border border-emerald-400/40 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {(depositLoading || slipProcessing) && <Loader2 size={16} className="animate-spin shrink-0" />}
            <span>
              {slipProcessing
                ? 'Preparing Receipt...'
                : depositLoading
                ? 'Submitting ETB Deposit...'
                : `Submit ETB Deposit (${Number(etbDepositAmount || 0).toLocaleString()} ETB)`}
            </span>
          </button>
        </div>
      )}

      {/* 3. ETB LOCAL BANK WITHDRAWAL TAB */}
      {activeSubTab === 'withdraw' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#0c0f16] border border-emerald-500/30 p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-neutral-400 block">Available to Withdraw</span>
              <span className="text-xl font-black text-emerald-300 font-display tabular-nums">
                {formatEtb(etbAvailable)}
              </span>
            </div>
            <div className="text-right text-[10px] text-neutral-400">
              <div>Min: <strong className="text-white">{minEtbWithdrawal.toLocaleString()} ETB</strong></div>
              <div>Fee: <strong className="text-[#d8b268]">{(etbFeeRate * 100).toFixed(0)}%</strong></div>
            </div>
          </div>

          <div className="rounded-3xl bg-[#0c0f16] border border-white/10 p-4 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-white/10">
              <Landmark size={16} className="text-emerald-400" />
              <span className="text-xs font-black text-white">Ethiopian Local Bank Payout</span>
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-300 mb-1 block">Withdrawal Amount (ETB) *</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400 font-bold text-xs">ETB</span>
                <input
                  type="number"
                  min={minEtbWithdrawal}
                  step="1"
                  value={etbWithdrawAmount}
                  onChange={(e) => setEtbWithdrawAmount(e.target.value)}
                  className="w-full pl-14 pr-16 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-white text-sm font-bold focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setEtbWithdrawAmount(String(Math.floor(etbAvailable)))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold"
                >
                  MAX
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-300 mb-1 block">Select Ethiopian Bank *</label>
              <select
                value={etbSelectedBank}
                onChange={(e) => setEtbSelectedBank(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {bankList.map((bank) => (
                  <option key={bank} value={bank}>{bank}</option>
                ))}
                <option value="OTHER">Other Ethiopian Bank</option>
              </select>
            </div>

            {etbSelectedBank === 'OTHER' && (
              <div>
                <label className="text-xs font-bold text-neutral-300 mb-1 block">Enter Bank Name *</label>
                <input
                  type="text"
                  value={etbCustomBankName}
                  onChange={(e) => setEtbCustomBankName(e.target.value)}
                  placeholder="Enter your bank name"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-neutral-300 mb-1 block">Account Holder Full Name *</label>
              <input
                type="text"
                value={etbAccountHolder}
                onChange={(e) => setEtbAccountHolder(e.target.value)}
                placeholder="Full name as registered with your bank"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-300 mb-1 block">Bank Account Number *</label>
              <input
                type="text"
                value={etbAccountNumber}
                onChange={(e) => setEtbAccountNumber(e.target.value)}
                placeholder="e.g. 1000XXXXXXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#121621] border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Fee & Net Payout Summary */}
            <div className="p-3 rounded-2xl bg-black/45 border border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between text-neutral-400">
                <span>Requested Amount</span>
                <span className="font-mono text-white">{formatEtb(etbWdNum)}</span>
              </div>
              <div className="flex justify-between text-neutral-400">
                <span>Processing Fee ({(etbFeeRate * 100).toFixed(0)}%)</span>
                <span className="font-mono text-amber-300">-{formatEtb(calcEtbFee)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-white/10 font-black">
                <span className="text-white">Net Payout Amount</span>
                <span className="font-mono text-emerald-400">{formatEtb(calcEtbNet)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-neutral-500">
                <span>Remaining Balance After Request</span>
                <span className={`font-mono ${remainingIfEtbWd < 0 ? 'text-red-400' : 'text-neutral-300'}`}>
                  {formatEtb(remainingIfEtbWd)}
                </span>
              </div>
            </div>
          </div>

          {withdrawMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                withdrawMsg.isError
                  ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                  : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/35'
              }`}
            >
              {withdrawMsg.isError ? <AlertTriangle size={15} className="shrink-0" /> : <CheckCircle2 size={15} className="shrink-0" />}
              <span>{withdrawMsg.text}</span>
            </div>
          )}

          <button
            id="confirm-withdraw-btn"
            type="button"
            onClick={handleExecuteEtbWithdrawal}
            disabled={withdrawLoading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-600 text-white font-extrabold text-sm shadow-lg border border-emerald-400/40 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {withdrawLoading && <Loader2 size={16} className="animate-spin shrink-0" />}
            <span>
              {withdrawLoading
                ? 'Submitting Withdrawal...'
                : `Request ETB Withdrawal (${Number(etbWithdrawAmount || 0).toLocaleString()} ETB)`}
            </span>
          </button>
        </div>
      )}

      {/* 4. ETB RECORDS TAB */}
      {activeSubTab === 'history' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0c0f16] rounded-2xl border border-white/10 text-[11px] font-bold">
            {[
              { id: 'all', label: `All (${transactions.length})` },
              { id: 'deposits', label: `Deposits (${deposits.length})` },
              { id: 'withdrawals', label: `Withdrawals (${withdrawals.length})` }
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setHistoryFilter(f.id as any)}
                className={`py-2 rounded-xl transition-all ${
                  historyFilter === f.id
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {historyFilter === 'all' && (
            <div className="space-y-2">
              {transactions.map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'daily_income' ||
                  tx.type === 'vip_profit' ||
                  tx.type === 'team_commission' ||
                  tx.type === 'task_commission' ||
                  tx.type === 'referral_commission' ||
                  tx.type === 'task_reward';
                return (
                  <div key={tx.id} className="p-3 rounded-2xl bg-[#0c0f16] border border-white/10 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white truncate">{tx.title}</div>
                      <div className="text-[10px] text-neutral-400 truncate mt-0.5">{tx.description}</div>
                      <div className="text-[9px] text-neutral-500 mt-1 flex items-center gap-2">
                        <span className="font-mono">{formatUtcDateTime(tx.createdAt)}</span>
                        {renderStatusBadge(tx.status)}
                      </div>
                    </div>
                    <span className={`font-black font-mono whitespace-nowrap ${isCredit ? 'text-emerald-400' : 'text-neutral-300'}`}>
                      {isCredit ? '+' : '-'}{formatEtb(tx.amount)}
                    </span>
                  </div>
                );
              })}
              {transactions.length === 0 && (
                <div className="text-center py-8 text-xs text-neutral-500 bg-[#0c0f16] rounded-2xl border border-white/10">
                  No ETB ledger transactions yet.
                </div>
              )}
            </div>
          )}

          {historyFilter === 'deposits' && (
            <div className="space-y-2">
              {deposits.map((dep) => (
                <div key={dep.id} className="p-3.5 rounded-2xl bg-[#0c0f16] border border-white/10 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-white">{dep.bankName || 'Commercial Bank of Ethiopia'}</span>
                    <span className="font-black font-mono text-emerald-400">+{formatEtb(dep.amount)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400">
                    <span className="font-mono">Ref: {dep.referenceNumber || dep.id}</span>
                    {renderStatusBadge(dep.status)}
                  </div>
                  <div className="text-[10px] text-neutral-500 font-mono">{formatUtcDateTime(dep.createdAt)}</div>
                  {dep.rejectReason && (
                    <div className="text-[10px] text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-2 py-1">
                      Reason: {dep.rejectReason}
                    </div>
                  )}
                </div>
              ))}
              {deposits.length === 0 && (
                <div className="text-center py-8 text-xs text-neutral-500 bg-[#0c0f16] rounded-2xl border border-white/10">
                  No ETB deposits submitted yet.
                </div>
              )}
            </div>
          )}

          {historyFilter === 'withdrawals' && (
            <div className="space-y-2">
              {withdrawals.map((wd) => (
                <div key={wd.id} className="p-3.5 rounded-2xl bg-[#0c0f16] border border-white/10 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-white">{wd.bankName}</span>
                    <span className="font-black font-mono text-amber-300">-{formatEtb(wd.amount)}</span>
                  </div>
                  <div className="text-[10px] text-neutral-400 font-mono truncate">
                    {wd.accountHolder} • {wd.accountNumber}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400">
                    <span>Net: {formatEtb(wd.netAmount || wd.amount)}</span>
                    {renderStatusBadge(wd.status)}
                  </div>
                  <div className="text-[10px] text-neutral-500 font-mono">{formatUtcDateTime(wd.createdAt)}</div>
                  {wd.rejectReason && (
                    <div className="text-[10px] text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-2 py-1">
                      Reason: {wd.rejectReason}
                    </div>
                  )}
                </div>
              ))}
              {withdrawals.length === 0 && (
                <div className="text-center py-8 text-xs text-neutral-500 bg-[#0c0f16] rounded-2xl border border-white/10">
                  No ETB withdrawals submitted yet.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
