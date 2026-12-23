import { useState } from 'react';
import { BookOpen, Languages, Library, PenTool, Plus, PlusCircle } from 'lucide-react';
import appIconImg from '../assets/images/inkbeat_unified_icon_1795813270245.jpg';
import { useLanguage } from '../lib/i18n';
import type { AppView } from '../types/game';
import { BrandIcon } from './BrandIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  onNavigateHome: () => void;
  onCreateNew: () => void;
}

export function TopBar({ onNavigateHome, onCreateNew }: TopBarProps) {
  const [iconError, setIconError] = useState(false);
  const { lang, toggleLang, tr } = useLanguage();

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3">
        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A]"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#FFFFFF]">
            {iconError ? (
              <BrandIcon className="h-6 w-6 text-[#0A0A0A]" />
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
          <span>InkBeat</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleLang}
            title={tr('Switch to Spanish', 'Cambiar a inglés')}
            aria-label={tr('Language: English. Switch to Spanish', 'Idioma: Español. Cambiar a inglés')}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-[#D4D4D4] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#0A0A0A] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F5F5F5]"
          >
            <Languages className="h-3.5 w-3.5" />
            <span>{lang === 'en' ? 'EN' : 'ES'}</span>
          </button>
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex h-9 items-center gap-1 rounded-md bg-[#0A0A0A] px-3 text-xs font-medium text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tr('New', 'Nuevo')}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

interface BottomNavProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
}

export function BottomNav({ currentView, onNavigate }: BottomNavProps) {
  const { tr } = useLanguage();

  const navItems: Array<{
    id: AppView;
    label: string;
    Icon: typeof Library;
  }> = [
    { id: 'LIBRARY', label: tr('Library', 'Biblioteca'), Icon: Library },
    { id: 'PEN_STUDIO', label: tr('Brush', 'Pincel'), Icon: PenTool },
    { id: 'CREATE', label: tr('Compose', 'Componer'), Icon: PlusCircle },
    { id: 'GUIDE', label: tr('Tutorial', 'Tutorial'), Icon: BookOpen },
  ];

  return (
    <nav
      aria-label={tr('Main navigation', 'Navegación principal')}
      className="fixed bottom-0 left-1/2 z-30 w-full max-w-[840px] -translate-x-1/2 border-t border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4">
        {navItems.map(({ id, label, Icon }) => {
          const active = currentView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? 'text-[#0A0A0A] font-semibold'
                  : 'text-[#737373] hover:text-[#0A0A0A]'
              }`}
            >
              {active && (
                <span className="absolute top-0 left-1/2 h-0.5 w-10 -translate-x-1/2 bg-[#0A0A0A]" />
              )}
              <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
              <span className="leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
