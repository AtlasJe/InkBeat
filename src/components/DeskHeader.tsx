import { type ReactNode, useState } from 'react';
import { Languages } from 'lucide-react';
import appIconImg from '../assets/images/inkbeat_unified_icon_1795813270245.jpg';
import { useLanguage } from '../lib/i18n';
import { BrandIcon } from './BrandIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface DeskHeaderProps {
  onBackToMenu: () => void;
  extraAction?: ReactNode;
}

export function DeskHeader({ onBackToMenu, extraAction }: DeskHeaderProps) {
  const [iconError, setIconError] = useState(false);
  const { lang, toggleLang, tr } = useLanguage();

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-3">
      <button
        type="button"
        onClick={onBackToMenu}
        className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FAF8F2]"
      >
        <span className="inline-flex h-9 w-9 items-center justify-center overflow-hidden border border-[#FAF8F2]/40 bg-[#FAF8F2] shadow-sm [border-radius:3px_6px_4px_5px]">
          {iconError ? (
            <BrandIcon className="h-6 w-6 text-[#171513]" />
          ) : (
            <img
              src={appIconImg}
              alt="InkBeat"
              referrerPolicy="no-referrer"
              onError={() => setIconError(true)}
              className="h-full w-full scale-[1.24] object-cover"
            />
          )}
        </span>
        <span className="font-display text-3xl leading-none font-bold tracking-tight text-[#FAF8F2]">
          InkBeat
        </span>
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <PWAInstallButton compact theme="desk" />
        {extraAction}
        <button
          type="button"
          onClick={toggleLang}
          title={tr('Switch to Spanish', 'Cambiar a inglés')}
          aria-label={tr('Language: English. Switch to Spanish', 'Idioma: Español. Cambiar a inglés')}
          className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#171513]/20 bg-[#E6DFCE]/90 px-2.5 text-[14px] font-semibold text-[#171513] whitespace-nowrap shrink-0 cursor-pointer shadow-sm transition-colors [border-radius:3px_5px_4px_3px] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAF8F2]"
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{lang === 'en' ? 'EN' : 'ES'}</span>
        </button>
      </div>
    </header>
  );
}
