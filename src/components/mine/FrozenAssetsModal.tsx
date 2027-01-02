import React from 'react';
import { X, Lock } from 'lucide-react';
import { User, WithdrawalRequest } from '../../types';
import { formatUtcDateTime } from '../../utils/utcTime';

interface FrozenAssetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  withdrawals: WithdrawalRequest[];
}

export const FrozenAssetsModal: React.FC<FrozenAssetsModalProps> = ({
  isOpen,
  onClose,
  user,
  withdrawals = []
}) => {
  if (!isOpen) return null;

  const pendingWd = (withdrawals || []).filter(
    (w) => w.status === 'Pending' && (w.currency || 'ETB').toUpperCase() === 'ETB'
  );
  const etbFrozen = user?.etbFrozenBalance ?? 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="frozen-assets-modal"
        className="w-full max-w-lg bg-[#0f1015] border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center font-bold">
              <Lock size={16} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Frozen Assets Breakdown</h2>
              <p className="text-[10px] text-neutral-400">ETB Reserved Balances Pending Payout</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#071f17] to-[#12131a] border border-emerald-500/35">
            <span className="text-[10px] text-neutral-400 block font-medium">Total ETB Frozen</span>
            <span className="text-2xl font-extrabold text-emerald-300 mt-1 block">
              {etbFrozen.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
            </span>
          </div>

          <div className="space-y-2.5">
            <h4 className="font-extrabold text-white uppercase tracking-wider text-[11px]">Active Locks & Queues</h4>
            {pendingWd.length === 0 ? (
              <div className="p-4 rounded-2xl bg-neutral-900/50 border border-neutral-800 text-neutral-400 text-center">
                No active pending ETB withdrawals or locked orders.
              </div>
            ) : (
              pendingWd.map((w) => {
                const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                return (
                  <div key={w.id} className="p-3.5 rounded-2xl bg-[#14161f] border border-neutral-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">Withdrawal Hold (#{w.txId || w.id})</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        Pending Audit
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-neutral-400 text-[11px]">
                      <span>Hold Amount: <strong className="text-white">{fmt(w.amount)} ETB</strong></span>
                      <span>Net Payout: <strong className="text-emerald-300 font-mono">{fmt(w.netAmount)} ETB</strong></span>
                    </div>
                    <span className="text-[10px] text-neutral-500 block font-mono">Submitted: {formatUtcDateTime(w.createdAt)}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
