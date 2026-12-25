import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'row';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide completely once installed and launched from the home screen
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          data-testid="install-app-button"
          onClick={handleClick}
          aria-label="Install Apex Metro app"
          className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm font-display text-[11px] font-bold uppercase tracking-wider text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: 'rgba(12, 18, 29, 0.92)',
            border: '1px solid rgba(245, 158, 11, 0.72)',
          }}
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Install App</span>
        </button>
      ) : (
        <button
          type="button"
          data-testid="pause-install-app-button"
          onClick={handleClick}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-sm bg-amber-500/12 hover:bg-amber-500/20 border border-amber-400/50 text-amber-300 cursor-pointer transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            Install App on Phone
          </span>
          <Smartphone className="w-4 h-4 opacity-80 shrink-0" aria-hidden="true" />
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center safe-pad-screen pointer-events-auto"
          style={{ backgroundColor: 'rgba(5, 8, 14, 0.78)' }}
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Apex Metro"
            className="w-full max-w-sm rounded-sm p-5 sm:p-6 text-slate-100"
            style={{
              backgroundColor: 'rgba(11, 16, 24, 0.98)',
              border: '1px solid rgba(148, 163, 184, 0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Apex Metro icon"
                  className="w-11 h-11 rounded-md border border-amber-500/40 shrink-0"
                />
                <div>
                  <h2 className="font-display text-lg font-bold uppercase tracking-wider text-white leading-tight">
                    Install Apex Metro
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Add to your home screen for full-screen play
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-sm cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-200 leading-relaxed">
              {isIOS ? (
                <div className="p-3 rounded-sm bg-white/5 border border-white/10 space-y-2">
                  <div className="font-semibold text-amber-300 uppercase tracking-wider text-[10px]">
                    iPhone / iPad (Safari)
                  </div>
                  <p className="flex items-center gap-2">
                    <span className="font-display font-bold text-slate-400">1.</span>
                    <span>
                      Tap the <strong>Share</strong> icon{' '}
                      <Share className="inline w-3.5 h-3.5 text-amber-400 -mt-0.5" /> in Safari.
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-display font-bold text-slate-400">2.</span>
                    <span>
                      Scroll down and choose <strong>Add to Home Screen</strong>.
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-display font-bold text-slate-400">3.</span>
                    <span>
                      Tap <strong>Add</strong> to launch Apex Metro like a native app.
                    </span>
                  </p>
                </div>
              ) : isAndroid ? (
                <div className="p-3 rounded-sm bg-white/5 border border-white/10 space-y-2">
                  <div className="font-semibold text-amber-300 uppercase tracking-wider text-[10px]">
                    Android (Chrome)
                  </div>
                  <p className="flex items-center gap-2">
                    <span className="font-display font-bold text-slate-400">1.</span>
                    <span>
                      Open the link directly in Chrome, then tap{' '}
                      <MoreVertical className="inline w-3.5 h-3.5 text-amber-400 -mt-0.5" />{' '}
                      <strong>Menu</strong>.
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-display font-bold text-slate-400">2.</span>
                    <span>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-sm bg-white/5 border border-white/10 space-y-1.5">
                    <div className="font-semibold text-amber-300 uppercase tracking-wider text-[10px]">
                      Android (Chrome)
                    </div>
                    <p>
                      Open the shared app link in Chrome, tap{' '}
                      <MoreVertical className="inline w-3.5 h-3.5 text-amber-400 -mt-0.5" />{' '}
                      <strong>Menu</strong>, then select <strong>Install app</strong>.
                    </p>
                  </div>
                  <div className="p-3 rounded-sm bg-white/5 border border-white/10 space-y-1.5">
                    <div className="font-semibold text-amber-300 uppercase tracking-wider text-[10px]">
                      iPhone / iPad (Safari)
                    </div>
                    <p>
                      Open the shared app link in Safari, tap{' '}
                      <Share className="inline w-3.5 h-3.5 text-amber-400 -mt-0.5" />{' '}
                      <strong>Share</strong>, then select <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                </>
              )}
              <p className="text-[11px] text-slate-400">
                Solo races, customization, and saved times remain playable offline once installed.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full py-2.5 font-display text-xs font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 rounded-sm cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
