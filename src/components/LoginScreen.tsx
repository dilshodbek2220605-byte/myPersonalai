import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { WorkspaceId } from '../types/kyvra';
import { KyvraLogo } from './ui/KyvraLogo';
import { SafeImage } from './ui/SafeImage';

export const LoginScreen: React.FC = () => {
  const { requiresSetup, setupMasterKey, login } = useAuth();
  const [accessKey, setAccessKey] = useState('');
  const [confirmKey, setConfirmKey] = useState('');
  const [defaultWorkspace, setDefaultWorkspace] = useState<WorkspaceId>('ENG');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!accessKey.trim()) {
      setError('Enter your private access key to continue.');
      return;
    }

    if (requiresSetup) {
      if (accessKey.trim().length < 6) {
        setError('Access key must be at least 6 characters.');
        return;
      }
      if (accessKey !== confirmKey) {
        setError('Access keys do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (requiresSetup) {
        await setupMasterKey(accessKey.trim(), defaultWorkspace);
      } else {
        await login(accessKey.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify access key.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-[#070B14] px-4 py-12 transition-colors relative overflow-hidden">
      {/* Subtle ambient light without decorative noise */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(113,56,232,0.09),transparent_55%)] dark:bg-[radial-gradient(circle_at_50%_0%,rgba(32,228,196,0.08),transparent_55%)]"
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[408px] relative z-10"
      >
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0E1525] p-8 shadow-[0_16px_40px_-16px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_50px_-15px_rgba(0,0,0,0.6)]">
          {/* Minimal Brand Identity */}
          <div className="flex flex-col items-center text-center mb-8">
            <div className="relative w-16 h-16 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950 mb-5 flex items-center justify-center shadow-xs">
              <SafeImage
                src="/src/assets/images/kyvra_vault_emblem_1797075968972.jpg"
                alt="KYVRA"
                width={64}
                height={64}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                fallback={
                  <div className="text-white flex items-center justify-center w-full h-full">
                    <KyvraLogo size={36} accentColor="#20E4C4" secondaryColor="#7138E8" />
                  </div>
                }
              />
            </div>
            <div className="flex items-center justify-center text-slate-900 dark:text-white">
              <KyvraLogo size={26} accentColor="#20E4C4" secondaryColor="#7138E8" showWordmark />
            </div>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              One Key. Every Intelligence.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {requiresSetup && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/40 p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Initial workspace setup: claim your private master access key. It is hashed with scrypt on the server and never stored in plaintext.
              </div>
            )}

            <div>
              <label htmlFor="kyvra-access-key" className="sr-only">
                Access Key
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="kyvra-access-key"
                  type={showKey ? 'text' : 'password'}
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder={requiresSetup ? 'Create master access key (min 6 chars)' : 'Enter access key'}
                  autoComplete="current-password"
                  autoFocus
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 pl-10 pr-10 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-200 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={showKey ? 'Hide access key' : 'Show access key'}
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {requiresSetup && (
              <>
                <div>
                  <label htmlFor="kyvra-confirm-key" className="sr-only">
                    Confirm Access Key
                  </label>
                  <input
                    id="kyvra-confirm-key"
                    type={showKey ? 'text' : 'password'}
                    value={confirmKey}
                    onChange={(e) => setConfirmKey(e.target.value)}
                    placeholder="Confirm master access key"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-200 transition"
                  />
                </div>
                <div>
                  <label htmlFor="kyvra-default-ws" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Initial Workspace
                  </label>
                  <select
                    id="kyvra-default-ws"
                    value={defaultWorkspace}
                    onChange={(e) => setDefaultWorkspace(e.target.value as WorkspaceId)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-200"
                  >
                    <option value="ENG">ENG — English Workspace</option>
                    <option value="CODE">CODE — Development Workspace</option>
                    <option value="BIZ">BIZ — Business Workspace</option>
                    <option value="RESEARCH">RESEARCH — Research Workspace</option>
                  </select>
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 py-3 px-4 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <span>{submitting ? 'Verifying...' : requiresSetup ? 'Claim Access Key & Enter' : 'Enter'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
