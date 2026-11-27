import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export function PWAInstallButton({ compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          isInstallable
            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
            : 'border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
        } ${
          compact
            ? 'h-9 px-2.5 text-xs'
            : fullWidth
              ? 'min-h-[44px] w-full px-4 py-2.5 text-xs'
              : 'min-h-[40px] px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install app'}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0A0A0A]/45 p-3 sm:items-center sm:p-4">
          <div className="sumi-sheet w-full max-w-md border border-[#0A0A0A] bg-[#FFFFFF] p-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#F0F0F0] pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#0A0A0A]" />
                <h3 className="font-display text-base font-bold text-[#0A0A0A]">
                  Install InkBeat on mobile or tablet
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center text-[#525252] cursor-pointer hover:text-[#0A0A0A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-xs leading-relaxed text-[#525252]">
              {isIOS ? (
                <div className="border border-[#0A0A0A] bg-[#FAFAFA] p-3.5 text-[#0A0A0A]">
                  <div className="font-display text-xs font-bold uppercase tracking-wide">
                    iPhone / iPad (Safari)
                  </div>
                  <ol className="mt-2 space-y-1.5 text-xs">
                    <li className="flex items-center gap-1.5">
                      <span>1. Tap</span>
                      <Share className="inline h-3.5 w-3.5 shrink-0" />
                      <strong>Share</strong>
                      <span>in Safari toolbar.</span>
                    </li>
                    <li>
                      2. Choose <strong>Add to Home Screen</strong> and confirm.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="border border-[#0A0A0A] bg-[#FAFAFA] p-3.5 text-[#0A0A0A]">
                  <div className="font-display text-xs font-bold uppercase tracking-wide">
                    Android (Chrome / Edge)
                  </div>
                  <ol className="mt-2 space-y-1.5 text-xs">
                    <li className="flex items-center gap-1.5">
                      <span>1. Tap the menu</span>
                      <MoreVertical className="inline h-3.5 w-3.5 shrink-0" />
                      <span>in the top-right corner.</span>
                    </li>
                    <li>
                      2. Tap <strong>Install app</strong> or{' '}
                      <strong>Add to Home screen</strong>.
                    </li>
                  </ol>
                </div>
              )}

              {!isIOS && (
                <div className="border border-[#E5E5E5] bg-[#FFFFFF] p-3 text-[11px] text-[#525252]">
                  <strong className="text-[#0A0A0A]">Using iPhone or iPad?</strong> In Safari tap{' '}
                  <strong className="text-[#0A0A0A]">Share</strong> and then{' '}
                  <strong className="text-[#0A0A0A]">Add to Home Screen</strong>.
                </div>
              )}

              <p className="text-[11px] text-[#737373]">
                If you opened InkBeat inside an embedded preview, open it directly in a mobile browser tab first to install it for offline use.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 min-h-[44px] w-full rounded-md bg-[#0A0A0A] py-2.5 text-xs font-semibold text-[#FFFFFF] cursor-pointer hover:bg-[#262626]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 border border-[#0A0A0A] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] whitespace-nowrap shadow-sm">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline mode · Local levels active</span>
    </div>
  );
}
