import React, { useState } from 'react';
import { Download, RefreshCw, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall, usePWAUpdate } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && (isIOS || isAndroid)) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  // Show direct button if native prompt ready, iOS, or Android
  if (!isInstallable && !isIOS && !isAndroid) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 sm:px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install KYVRA app"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Install App' : 'Install'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-3 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--ws-surface)] border border-[var(--ws-border)] p-5 shadow-2xl text-[var(--ws-text)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[var(--ws-secondary)]" />
                <h3 className="text-base font-semibold font-display">
                  {isIOS ? 'Install KYVRA on iPhone / iPad' : 'Install KYVRA App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 min-w-[36px] min-h-[36px] rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-[var(--ws-text-muted)] leading-relaxed list-decimal list-inside">
                <li>Tap the <strong>Share</strong> icon in the Safari toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch KYVRA in standalone mode.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-[var(--ws-text-muted)] leading-relaxed list-decimal list-inside">
                <li>Open your browser menu (<strong>⋮</strong> in Chrome or Edge).</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Confirm installation for instant home-screen launch and app shortcuts.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl py-2.5 min-h-[44px] text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const PWAUpdateBanner: React.FC = () => {
  const { needRefresh, applyUpdate, dismissUpdate } = usePWAUpdate();
  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 lg:bottom-4 right-3 sm:right-4 z-[65] max-w-sm rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] text-[var(--ws-text)] p-3.5 shadow-xl flex items-center gap-3"
    >
      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[var(--ws-secondary-soft)] text-[var(--ws-secondary)]">
        <RefreshCw className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold">KYVRA update ready</p>
        <p className="text-[11px] text-[var(--ws-text-muted)]">
          Refresh when ready to install the latest app version.
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={applyUpdate}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--ws-accent)', color: 'var(--ws-accent-fg)' }}
        >
          Update
        </button>
        <button
          type="button"
          onClick={dismissUpdate}
          className="p-1.5 rounded-lg text-[var(--ws-text-muted)] hover:bg-[var(--ws-surface-muted)] cursor-pointer"
          aria-label="Dismiss update notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 lg:bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-[65] flex items-center gap-2.5 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        Offline mode — cached shell available; AI responses and database sync require internet.
      </span>
    </div>
  );
};
