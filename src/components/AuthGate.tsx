import React, { useState } from 'react';
import { Lock, ShieldCheck, Sparkles, KeyRound, ArrowRight } from 'lucide-react';
import { MonthlyThemeStyle } from '../themes/monthlyThemes';

interface AuthGateProps {
  theme: MonthlyThemeStyle;
  ownerName: string;
  cfAccessEmail: string | null;
  onAuthenticated: (userLabel: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  theme,
  ownerName,
  cfAccessEmail,
  onAuthenticated,
}) => {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode.trim()) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });

      const data = await res.json();
      if (res.ok && data.authenticated) {
        onAuthenticated(data.user || ownerName);
      } else {
        setError(data.error || 'Incorrect passcode. Please try again.');
      }
    } catch {
      setError('Unable to reach Cloudflare Worker. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative floating stickers */}
      <div className="pointer-events-none select-none fixed inset-0 overflow-hidden opacity-45">
        <span className="absolute top-12 left-8 text-3xl animate-bounce [animation-duration:4s]">
          {theme.stickers[0]}
        </span>
        <span className="absolute top-20 right-10 text-3xl animate-pulse">
          {theme.stickers[1]}
        </span>
        <span className="absolute bottom-16 left-12 text-3xl animate-pulse">
          {theme.stickers[2]}
        </span>
        <span className="absolute bottom-20 right-10 text-3xl animate-bounce [animation-duration:5s]">
          {theme.stickers[3]}
        </span>
      </div>

      {/* Cute Diary Cover Card */}
      <div className="relative w-full max-w-md bg-white/95 backdrop-blur-md rounded-3xl p-7 sm:p-9 shadow-2xl border border-black/5 text-center">
        {/* Washi Tape Accent */}
        <div className="washi-tape w-28 h-6 mx-auto -mt-10 mb-5 opacity-95" />

        <div
          style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
          className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center shadow-xs"
        >
          <Lock className="w-7 h-7" />
        </div>

        <span
          style={{ backgroundColor: theme.accentSoft, color: theme.text }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold mb-3"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Protected by Cloudflare Edge Auth
        </span>

        <h1 className="font-serif-display text-3xl font-bold mb-1">
          {ownerName || 'Little Moments'}
        </h1>
        <p className="font-handwriting text-2xl opacity-80 mb-6">
          “A private space for your monthly memories”
        </p>

        {cfAccessEmail ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
              Verified via Cloudflare Zero Trust Access as{' '}
              <span className="underline">{cfAccessEmail}</span>
            </div>
            <button
              type="button"
              onClick={() => onAuthenticated(cfAccessEmail)}
              style={{ backgroundColor: theme.accent }}
              className="w-full py-3.5 rounded-full text-sm font-bold text-white shadow-md hover:opacity-95 inline-flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <span>Open My Scrapbook</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-bold mb-1.5 opacity-80">
                Diary Passcode
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45" />
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter your secret diary passcode..."
                  className="w-full pl-10 pr-4 py-3 rounded-2xl border border-black/15 text-sm font-semibold focus:outline-none focus:ring-2"
                  style={{ '--tw-ring-color': theme.accent } as React.CSSProperties}
                  autoFocus
                />
              </div>
              <p className="text-[11px] opacity-55 mt-1.5">
                Default local passcode is <code className="font-bold">1234</code> (configure via Cloudflare Worker Secret).
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: theme.accent }}
              className="w-full py-3.5 rounded-full text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>{submitting ? 'Unlocking...' : 'Unlock Scrapbook'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
