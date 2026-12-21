import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { SaksiaLogo } from './SaksiaLogo';

export type AppView = 'workbench' | 'ledger' | 'verify' | 'standards' | 'about';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenUpload: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  onOpenUpload,
}) => {
  const { t } = useLanguage();

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'workbench', label: t('Workbench', 'Meja Kerja') },
    { id: 'ledger', label: t('Journal Archive', 'Arsip Jurnal') },
    { id: 'verify', label: t('Public Verify', 'Verifikasi Publik') },
    { id: 'standards', label: t('How It Works', 'Cara Kerja') },
    { id: 'about', label: t('About', 'Tentang') },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/80 dark:bg-[#0a0a0a]/75 backdrop-blur-md border-b border-neutral-200 dark:border-[#262626] px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
      <button
        type="button"
        onClick={() => onNavigate('workbench')}
        aria-label={t('Saksia Home', 'Beranda Saksia')}
        className="whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00a663] dark:focus-visible:outline-[#00dc82] rounded-[6px]"
      >
        <SaksiaLogo />
      </button>

      <nav className="hidden md:flex items-center gap-6" aria-label="Primary">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-[6px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#00a663] dark:focus-visible:outline-[#00dc82] ${
                isActive
                  ? 'text-[#008a52] dark:text-[#00dc82]'
                  : 'text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenUpload}
          className="px-3.5 py-2 text-sm font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00a663] dark:focus-visible:outline-[#00dc82]"
        >
          {t('Upload Manuscript', 'Unggah Naskah')}
        </button>
      </div>
    </header>
  );
};
