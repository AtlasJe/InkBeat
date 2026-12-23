import { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { usePWAInstall } from '../lib/usePWAInstall';
import { InkStrokeRule } from './InkSketchPrimitives';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
  theme?: 'desk' | 'classic';
}

export function PWAInstallButton({
  compact = false,
  fullWidth = false,
  theme = 'classic',
}: PWAInstallButtonProps) {
  const isDesk = theme === 'desk';
  const { tr } = useLanguage();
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
    setShowGuideModal((prev) => !prev);
  };

  return (
    <div className={fullWidth ? 'relative w-full' : 'relative'}>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-1.5 border font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          isDesk
            ? isInstallable
              ? 'border-[#171513]/25 bg-[#FAF8F2] text-[#171513] shadow-sm [border-radius:3px_5px_4px_3px] hover:bg-[#EFECE2]'
              : 'border-[#171513]/20 bg-[#E6DFCE]/90 text-[#171513] shadow-sm [border-radius:3px_5px_4px_3px] hover:bg-[#FAF8F2]'
            : isInstallable
              ? 'rounded-md border-[#0A0A0A] bg-[#0A0A0A] text-[#FFFFFF] hover:bg-[#262626]'
              : 'rounded-md border-[#0A0A0A] bg-[#FFFFFF] text-[#0A0A0A] hover:bg-[#F5F5F5]'
        } ${
          compact
            ? isDesk
              ? 'min-h-[38px] px-3 text-[14px]'
              : 'h-9 px-3 text-xs'
            : fullWidth
              ? 'min-h-[44px] w-full px-4 py-2.5 text-xs'
              : 'min-h-[40px] px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>
          {compact ? tr('Install', 'Instalar') : tr('Install app', 'Instalar app')}
        </span>
      </button>

      {showGuideModal &&
        (isDesk ? (
          /* Tucked desk sticky note anchored right beneath the Install tab — no dark floating screen lock */
          <div
            role="region"
            aria-label={tr('Install InkBeat note', 'Nota de instalación de InkBeat')}
            className="paper-sheet paper-stack fixed inset-x-4 top-20 z-30 mx-auto max-w-sm p-5 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-80"
          >
            <div
              aria-hidden="true"
              className="desk-tape pointer-events-none absolute -top-2.5 left-1/2 h-5 w-14 -translate-x-1/2 -rotate-[2deg]"
            />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#171513]" />
                <h3 className="font-display text-2xl leading-none font-bold text-[#171513]">
                  {tr('Save on device', 'Guardar en el dispositivo')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label={tr('Close', 'Cerrar')}
                className="inline-flex h-7 w-7 items-center justify-center text-[#57524C] cursor-pointer hover:text-[#171513]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <InkStrokeRule className="my-2.5" />

            <div className="space-y-3 text-[15px] leading-snug text-[#44403C]">
              {isIOS ? (
                <div className="ink-sketch-box-light bg-[#F3EFE4]/70 p-3 text-[#171513]">
                  <div className="font-display text-lg font-bold">iPhone / iPad (Safari)</div>
                  <ol className="mt-1.5 space-y-1">
                    <li className="flex items-center gap-1.5">
                      <span>{tr('1. Tap', '1. Toca')}</span>
                      <Share className="inline h-3.5 w-3.5 shrink-0" />
                      <strong>{tr('Share', 'Compartir')}</strong>
                      <span>{tr('in Safari.', 'en Safari.')}</span>
                    </li>
                    <li>
                      {tr('2. Choose ', '2. Elige ')}
                      <strong>{tr('Add to Home Screen', 'Añadir a pantalla de inicio')}</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="ink-sketch-box-light bg-[#F3EFE4]/70 p-3 text-[#171513]">
                  <div className="font-display text-lg font-bold">Android (Chrome / Edge)</div>
                  <ol className="mt-1.5 space-y-1">
                    <li className="flex items-center gap-1.5">
                      <span>{tr('1. Tap the menu', '1. Toca el menú')}</span>
                      <MoreVertical className="inline h-3.5 w-3.5 shrink-0" />
                      <span>{tr('top-right.', 'arriba a la derecha.')}</span>
                    </li>
                    <li>
                      {tr('2. Tap ', '2. Toca ')}
                      <strong>{tr('Install app', 'Instalar aplicación')}</strong>{' '}
                      {tr('or', 'o')}{' '}
                      <strong>{tr('Add to Home screen', 'Añadir a pantalla de inicio')}</strong>.
                    </li>
                  </ol>
                </div>
              )}

              <p className="text-[13px] text-[#57524C]">
                {tr(
                  'If opened inside an embedded preview, open InkBeat directly in a mobile browser tab first.',
                  'Si abriste InkBeat en una vista incrustada, ábrelo primero en una pestaña directa del navegador móvil.'
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="ink-btn-fill mt-4 min-h-[40px] w-full py-2 text-[15px] font-semibold cursor-pointer"
            >
              {tr('Got it', 'Entendido')}
            </button>
          </div>
        ) : (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0A0A0A]/45 p-3 sm:items-center sm:p-4">
            <div className="sumi-sheet w-full max-w-md border border-[#0A0A0A] bg-[#FFFFFF] p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#F0F0F0] pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#0A0A0A]" />
                  <h3 className="font-display text-base font-bold text-[#0A0A0A]">
                    {tr('Install InkBeat on mobile or tablet', 'Instalar InkBeat en móvil o tablet')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label={tr('Close', 'Cerrar')}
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
                        <span>{tr('1. Tap', '1. Toca')}</span>
                        <Share className="inline h-3.5 w-3.5 shrink-0" />
                        <strong>{tr('Share', 'Compartir')}</strong>
                        <span>{tr('in Safari toolbar.', 'en la barra de Safari.')}</span>
                      </li>
                      <li>
                        {tr('2. Choose ', '2. Elige ')}
                        <strong>{tr('Add to Home Screen', 'Añadir a pantalla de inicio')}</strong>{' '}
                        {tr('and confirm.', 'y confirma.')}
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
                        <span>{tr('1. Tap the menu', '1. Toca el menú')}</span>
                        <MoreVertical className="inline h-3.5 w-3.5 shrink-0" />
                        <span>{tr('in the top-right corner.', 'en la esquina superior derecha.')}</span>
                      </li>
                      <li>
                        {tr('2. Tap ', '2. Toca ')}
                        <strong>{tr('Install app', 'Instalar aplicación')}</strong>{' '}
                        {tr('or', 'o')}{' '}
                        <strong>{tr('Add to Home screen', 'Añadir a pantalla de inicio')}</strong>.
                      </li>
                    </ol>
                  </div>
                )}

                {!isIOS && (
                  <div className="border border-[#E5E5E5] bg-[#FFFFFF] p-3 text-[11px] text-[#525252]">
                    <strong className="text-[#0A0A0A]">
                      {tr('Using iPhone or iPad?', '¿Usas iPhone o iPad?')}
                    </strong>{' '}
                    {tr('In Safari tap ', 'En Safari toca ')}
                    <strong className="text-[#0A0A0A]">{tr('Share', 'Compartir')}</strong>{' '}
                    {tr('and then ', 'y luego ')}
                    <strong className="text-[#0A0A0A]">
                      {tr('Add to Home Screen', 'Añadir a pantalla de inicio')}
                    </strong>.
                  </div>
                )}

                <p className="text-[11px] text-[#737373]">
                  {tr(
                    'If you opened InkBeat inside an embedded preview, open it directly in a mobile browser tab first to install it for offline use.',
                    'Si abriste InkBeat dentro de una vista previa incrustada, ábrelo primero en una pestaña directa del navegador móvil para instalarlo sin conexión.'
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="mt-4 min-h-[44px] w-full rounded-md bg-[#0A0A0A] py-2.5 text-xs font-semibold text-[#FFFFFF] cursor-pointer hover:bg-[#262626]"
              >
                {tr('Got it', 'Entendido')}
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

export function OfflineIndicator() {
  const { tr } = useLanguage();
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
      <span>{tr('Offline mode · Local levels active', 'Modo sin conexión · Niveles locales activos')}</span>
    </div>
  );
}
