import React, { useEffect } from 'react';
import { Cookie, ShieldCheck } from 'lucide-react';

export interface ConsentPreferences {
  essential: true;
  analytics: boolean;
  decidedAt: string;
}

interface CookieConsentBannerProps {
  open: boolean;
  initialAnalytics: boolean;
  onSave: (analyticsOptIn: boolean) => Promise<void>;
  onOpenPrivacy: () => void;
  onClose?: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  open,
  initialAnalytics,
  onSave,
  onOpenPrivacy,
  onClose,
}) => {
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside
      role="region"
      aria-label="Cookie and privacy consent"
      className="fixed bottom-[72px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-40 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl p-3.5 sm:p-4 space-y-2.5"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-[#2B6BF3] shrink-0">
          <Cookie className="w-4 h-4" />
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            Privacy preferences
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          </p>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-snug">
            Essential storage keeps sessions secure. Optional diagnostics stay off unless you opt in.{' '}
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-[#2B6BF3] font-semibold underline hover:text-blue-700"
            >
              Privacy Policy
            </button>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
        <button
          type="button"
          onClick={() => void onSave(false)}
          className="min-h-[44px] px-4 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => void onSave(true)}
          className="min-h-[44px] px-4 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
        >
          {initialAnalytics ? 'Keep On' : 'Accept Optional'}
        </button>
      </div>
    </aside>
  );
};
