import React, { useState } from 'react';
import {
  X,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  XCircle,
  Copy,
  Check
} from 'lucide-react';
import { DepositRequest, CurrencyCode } from '../../types';

interface DepositHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  deposits: DepositRequest[];
}

export const DepositHistoryModal: React.FC<DepositHistoryModalProps> = ({
  isOpen,
  onClose,
  deposits
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filtered = (deposits || []).filter(d =>
    currencyFilter === 'ALL' ? true : (d.currency || 'USD').toUpperCase() === currencyFilter
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="deposit-history-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#DC2626]/20 to-[#B91C1C]/10 border border-[#DC2626]/40 text-[#FDE047] flex items-center justify-center font-bold">
              <ArrowDownLeft size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Deposit History</h2>
              <p className="text-[10px] text-neutral-400">USD (USDT) & ETB (CBE) Deposit Records</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 bg-neutral-900 rounded-xl border border-neutral-800 text-[11px] font-bold">
            {(['ALL', 'USD', 'ETB'] as const).map(c => (
              <button
                key={c}
                onClick={() => setCurrencyFilter(c)}
                className={`py-1 rounded-lg transition-colors ${
                  currencyFilter === c
                    ? c === 'ETB'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#DC2626] text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {c === 'ALL' ? 'All Deposits' : c}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 bg-neutral-900/40 rounded-2xl border border-neutral-800">
              No deposit records found.
            </div>
          ) : (
            filtered.map((dep) => {
              const isEtb = (dep.currency || 'USD').toUpperCase() === 'ETB';
              const isPending = dep.status === 'Pending';
              const isRejected = dep.status === 'Rejected';
              const amtFormatted = dep.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

              return (
                <div
                  key={dep.id}
                  className={`p-4 rounded-2xl bg-[#14161f] border space-y-2 text-xs ${
                    isEtb ? 'border-emerald-500/30' : 'border-neutral-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`font-extrabold text-sm font-mono ${isEtb ? 'text-emerald-400' : 'text-[#E5A93C]'}`}>
                        +{!isEtb && '$'}{amtFormatted} {isEtb ? 'ETB' : 'USDT'}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300">
                        {dep.bankName || dep.network || (isEtb ? 'CBE' : 'USDT')}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 ${
                        isPending
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : isRejected
                          ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                          : 'bg-[#DC2626]/15 text-[#FDE047] border border-[#DC2626]/30'
                      }`}
                    >
                      {isPending ? <Clock size={10} /> : isRejected ? <XCircle size={10} /> : <CheckCircle2 size={10} />}
                      {dep.status}
                    </span>
                  </div>

                  {(dep.referenceNumber || dep.txHash) && (
                    <div className="p-2 rounded-xl bg-black/60 border border-neutral-800/80 flex items-center justify-between text-[10px] font-mono text-neutral-400">
                      <span className="truncate max-w-[240px]">
                        Ref: {dep.referenceNumber || dep.txHash}
                        {dep.depositDate ? ` • Date: ${dep.depositDate}` : ''}
                      </span>
                      <button
                        onClick={() => handleCopy((dep.referenceNumber || dep.txHash)!, dep.id)}
                        className="text-neutral-400 hover:text-white shrink-0 ml-1"
                      >
                        {copiedId === dep.id ? <Check size={11} className="text-[#E5A93C]" /> : <Copy size={11} />}
                      </button>
                    </div>
                  )}

                  {dep.rejectReason && (
                    <div className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-[10px]">
                      Reason: {dep.rejectReason}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-neutral-500 pt-1 border-t border-neutral-800/60">
                    <span>ID: {dep.id}</span>
                    <span>{new Date(dep.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
