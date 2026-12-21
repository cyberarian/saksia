import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export const LanguageToggle: React.FC = () => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      role="group"
      aria-label="Language toggle"
    >
      <Globe className="w-3.5 h-3.5 text-neutral-500 dark:text-[#737373] shrink-0" aria-hidden="true" />
      <div className="inline-flex p-0.5 bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          className={`px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
            lang === 'en'
              ? 'bg-white dark:bg-[#171717] text-[#171717] dark:text-white border border-neutral-300 dark:border-[#404040]'
              : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLang('id')}
          aria-pressed={lang === 'id'}
          className={`px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
            lang === 'id'
              ? 'bg-white dark:bg-[#171717] text-[#171717] dark:text-white border border-neutral-300 dark:border-[#404040]'
              : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
          }`}
        >
          ID
        </button>
      </div>
    </div>
  );
};
