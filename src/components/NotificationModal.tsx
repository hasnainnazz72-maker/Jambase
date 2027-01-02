import React from 'react';
import { X, Bell } from 'lucide-react';
import { PlatformNotice } from '../types';
import { formatUtcDate } from '../utils/utcTime';

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  notices: PlatformNotice[];
}

export const NotificationModal: React.FC<NotificationModalProps> = ({ isOpen, onClose, notices }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        id="notification-modal"
        className="w-full max-w-md bg-[#0c0f16] border-t sm:border border-[#d8b268]/25 rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col p-5 pb-8 animate-in slide-in-from-bottom-6 duration-300 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-[#d8b268]" />
            <h3 className="text-sm font-extrabold text-white font-display">MNG MUSIC Official Notices</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 space-y-3 overflow-y-auto">
          {notices.map((notice) => (
            <div
              key={notice.id}
              className="p-4 rounded-2xl bg-[#121621] border border-white/10 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-white flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#d8b268]"></span>
                  {notice.title}
                </span>
                <span className="text-[10px] text-neutral-500 font-mono shrink-0">{formatUtcDate(notice.date, notice.date)}</span>
              </div>
              <p className="text-neutral-400 text-[11px] leading-relaxed">
                {notice.content}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
