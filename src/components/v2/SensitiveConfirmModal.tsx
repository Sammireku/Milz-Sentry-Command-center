import React from 'react';
import { Eye, AlertTriangle } from 'lucide-react';
import { useSentryStore } from '../../store/useSentryStore';

export const SensitiveConfirmModal: React.FC = () => {
  const { showSensitiveModal, confirmSensitiveAck, cancelSensitiveModal } = useSentryStore();
  if (!showSensitiveModal) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-4 shadow-2xl">
        <div className="flex items-center gap-2.5 text-amber-400">
          <AlertTriangle size={20} />
          <h3 className="text-base font-semibold text-slate-100">Enable Sensitive Event Layer</h3>
        </div>
        <p className="text-sm text-slate-300 leading-relaxed">
          Items marked sensitive may include graphic conflict casualty reports or unverified crisis media. Thumbnails remain blurred until you click to inspect individual records.
        </p>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={cancelSensitiveModal}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300"
          >
            Cancel
          </button>
          <button
            onClick={confirmSensitiveAck}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
          >
            <Eye size={14} />
            <span>I understand</span>
          </button>
        </div>
      </div>
    </div>
  );
};
