import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookMarked,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { getAppsScriptUrl } from '../services/storage';

interface VaultLockScreenProps {
  onUnlock: (key: string, customScriptUrl?: string) => Promise<void>;
  onContinueLocal: () => void;
}

export const VaultLockScreen: React.FC<VaultLockScreenProps> = ({
  onUnlock,
  onContinueLocal,
}) => {
  const [accessKey, setAccessKey] = useState('');
  const [scriptUrl, setScriptUrl] = useState(() => getAppsScriptUrl());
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
      await onUnlock(trimmed, scriptUrl.trim() || undefined);
    } catch (err: any) {
      const msg = String(err?.message || 'Failed to verify access key');
      if (msg.toLowerCase().includes('unauthorized')) {
        setErrorMsg('Invalid access key. Double-check API_KEY in your Apps Script Properties.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center bg-parchment-100 dark:bg-espresso-950 text-ink dark:text-[#F5EDE2] px-4 py-8 relative overflow-hidden">
      {/* Subtle warm editorial glows */}
      <div className="pointer-events-none absolute -top-28 -right-24 w-80 h-80 rounded-full bg-terracotta/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-24 w-80 h-80 rounded-full bg-amberbook/15 blur-3xl" />

      <div className="w-full max-w-sm space-y-6 relative z-10 animate-fadeUp">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-espresso-900 dark:bg-espresso-800 border-2 border-amberbook/60 flex items-center justify-center text-amberbook-light shadow-book">
            <BookMarked className="w-7 h-7" />
          </div>
          <span className="text-[11px] font-mono font-semibold tracking-widest text-ink-soft uppercase block pt-1">
            Personal Library Vault
          </span>
          <h1 className="font-serif text-3xl font-bold tracking-tight">
            Shelf
          </h1>
          <p className="text-xs text-ink-muted dark:text-[#A89989]">
            Enter your access key to sync with your private Google Sheet
          </p>
        </div>

        {/* Unlock Form */}
        <form onSubmit={handleSubmit} className="shelf-card p-6 space-y-4 shadow-book">
          <input
            type="text"
            name="username"
            autoComplete="username"
            value="shelf-vault"
            readOnly
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />

          <div className="space-y-1.5">
            <label
              htmlFor="shelf-vault-key"
              className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted dark:text-[#C5B7A7] flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-terracotta dark:text-terracotta-light" />
              <span>Access Key</span>
            </label>
            <div className="relative flex items-center">
              <input
                id="shelf-vault-key"
                name="password"
                type={showKey ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={accessKey}
                onChange={(e) => {
                  setAccessKey(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="shelf_..."
                disabled={isSubmitting}
                className="shelf-input pr-11 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2.5 p-1.5 rounded-lg text-ink-soft hover:text-terracotta transition-colors"
                aria-label={showKey ? 'Hide access key' : 'Show access key'}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!getAppsScriptUrl() && (
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold uppercase tracking-wider text-ink-muted">
                Apps Script URL
              </label>
              <input
                type="url"
                value={scriptUrl}
                onChange={(e) => setScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="shelf-input font-mono text-xs"
              />
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !accessKey.trim()}
            className="shelf-btn-primary w-full py-3"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Unlocking Library...</span>
              </>
            ) : (
              <>
                <span>Unlock & Sync Sheet</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="pt-1 flex items-center justify-center gap-1.5 text-[11px] font-mono text-ink-soft text-center">
            <ShieldCheck className="w-3.5 h-3.5 text-sage dark:text-sage-light shrink-0" />
            <span>Key stays on this device • Never bundled in app</span>
          </div>
        </form>

        <button
          type="button"
          onClick={onContinueLocal}
          className="w-full py-2.5 px-4 rounded-xl text-xs font-medium text-ink-muted hover:text-ink dark:text-[#A89989] dark:hover:text-[#F5EDE2] flex items-center justify-center gap-2 transition-colors"
        >
          <HardDrive className="w-3.5 h-3.5" />
          <span>Continue locally on this device instead</span>
        </button>
      </div>
    </div>
  );
};
