import React, { useState } from 'react';
import { Lock, KeyRound, Eye, EyeOff, ArrowRight, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';

interface VaultLockScreenProps {
  onUnlock: (key: string) => Promise<void>;
}

export const VaultLockScreen: React.FC<VaultLockScreenProps> = ({ onUnlock }) => {
  const [accessKey, setAccessKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = accessKey.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your Apps Script access key.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onUnlock(trimmed);
    } catch (err: any) {
      const msg = String(err?.message || 'Failed to verify access key');
      if (msg.toLowerCase().includes('unauthorized')) {
        setErrorMsg('Invalid access key. Please double-check your Apps Script API_KEY.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center bg-[#1A1735] text-[#F5F3FF] px-4 py-8 relative overflow-hidden">
      {/* Subtle ambient background glow */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FBD8B3]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl" />

      <div className="w-full max-w-sm space-y-6 relative z-10 animate-fadeIn">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#232044] border-2 border-[#FBD8B3]/70 flex items-center justify-center text-[#FBD8B3] shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
            <Lock className="w-6 h-6" />
          </div>
          <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase font-mono block pt-1">
            Penne Vault
          </span>
          <h1 className="text-2xl font-black tracking-tight text-white">
            Bill & <span className="text-[#FBD8B3]">Budget</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono">
            Enter your access key to unlock your Google Sheets tracker
          </p>
        </div>

        {/* Unlock Card */}
        <form onSubmit={handleSubmit} className="velvet-card p-5 space-y-4 shadow-2xl border border-white/10">
          {/* Hidden username field so password managers can save/autofill cleanly */}
          <input
            type="text"
            name="username"
            autoComplete="username"
            value="penne-vault"
            readOnly
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />

          <div className="space-y-2">
            <label
              htmlFor="vault-access-key"
              className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#FBD8B3]" />
              <span>Access Key</span>
            </label>
            <div className="relative flex items-center">
              <input
                id="vault-access-key"
                name="password"
                type={showKey ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={accessKey}
                onChange={(e) => {
                  setAccessKey(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="penne_..."
                disabled={isSubmitting}
                className="w-full pl-3.5 pr-11 py-3 bg-[#1A1835] border border-white/15 focus:border-[#FBD8B3] rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none transition-colors disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2.5 p-1.5 rounded-lg text-slate-400 hover:text-[#FBD8B3] transition-colors cursor-pointer"
                aria-label={showKey ? 'Hide access key' : 'Show access key'}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-200 text-xs font-mono">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !accessKey.trim()}
            className="w-full py-3 px-4 rounded-xl bg-[#FBD8B3] hover:bg-[#f7c495] text-[#1A1835] font-black font-mono text-xs tracking-wide shadow-lg hover:scale-[1.01] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying Key...</span>
              </>
            ) : (
              <>
                <span>Unlock Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="pt-1 flex items-center justify-center gap-1.5 text-[10px] font-mono text-slate-400 text-center">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Stored only on this device • Never bundled in app</span>
          </div>
        </form>
      </div>
    </div>
  );
};
