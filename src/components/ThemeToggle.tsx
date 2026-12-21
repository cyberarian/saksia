import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';

export const ThemeToggle: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { t } = useLanguage();

  return (
    <div
      className="inline-flex p-0.5 bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px] shrink-0"
      role="group"
      aria-label={t('Theme toggle', 'Ganti tema')}
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        aria-pressed={theme === 'light'}
        title={t('Day theme', 'Tema terang')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
          theme === 'light'
            ? 'bg-white text-[#171717] border border-neutral-300'
            : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
        }`}
      >
        <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('Day', 'Terang')}</span>
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        aria-pressed={theme === 'dark'}
        title={t('Night theme', 'Tema malam')}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
          theme === 'dark'
            ? 'bg-[#171717] text-white border border-[#404040]'
            : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
        }`}
      >
        <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('Night', 'Malam')}</span>
      </button>
    </div>
  );
};
