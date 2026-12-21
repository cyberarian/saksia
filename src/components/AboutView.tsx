import React from 'react';
import { ArrowRight, BookOpenCheck, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { SaksiaLogo } from './SaksiaLogo';

interface AboutViewProps {
  onOpenWorkbench: () => void;
  onOpenStandards: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({
  onOpenWorkbench,
  onOpenStandards,
}) => {
  const { t } = useLanguage();

  const pillars = [
    {
      code: t('01 · 45 pts', '01 · 45 poin'),
      title: t('References & Indonesian Journals', 'Referensi & Jurnal Indonesia'),
      detail: t(
        'Cross-checks cited articles in Crossref, OpenAlex, and arXiv to flag missing DOIs, mismatched details, or retractions—paired with DOAJ lookups, SINTA/ARJUNA/GARUDA links, and OJS indexing checks.',
        'Memeriksa artikel rujukan di Crossref, OpenAlex, dan arXiv untuk menandai DOI yang tidak ditemukan, rincian yang tidak cocok, atau retraksi—dilengkapi pencarian DOAJ, tautan SINTA/ARJUNA/GARUDA, serta cek kesiapan OJS.',
      ),
    },
    {
      code: t('02 · 25 pts', '02 · 25 poin'),
      title: t('Author Roles & ORCID Profiles', 'Peran Penulis & Profil ORCID'),
      detail: t(
        'Records clear contribution roles for each author (CRediT) and checks ORCID author IDs and university affiliations—importing authors automatically from journal XML files when available.',
        'Mencatat pembagian peran setiap penulis (CRediT) serta memeriksa ID ORCID dan afiliasi universitas—termasuk impor otomatis dari berkas XML jurnal jika tersedia.',
      ),
    },
    {
      code: t('03 · 15 pts', '03 · 15 poin'),
      title: t('AI Use Disclosure', 'Pernyataan Penggunaan AI'),
      detail: t(
        'Helps authors record how AI tools assisted writing or editing and creates a clear, ready-to-publish disclosure statement in English and Bahasa Indonesia (DIKTI/BRIN).',
        'Membantu penulis mencatat bagaimana alat AI membantu penulisan atau penyuntingan dan menyusun pernyataan siap terbit dalam Bahasa Inggris dan Indonesia (DIKTI/BRIN).',
      ),
    },
    {
      code: t('04 · 15 pts', '04 · 15 poin'),
      title: t('Layout Preservation & Approval Seal', 'Tata Letak Asli & Segel Persetujuan'),
      detail: t(
        'Accepts Word (.docx), PDF, XML, HTML, Markdown, and text files (up to 10 MB) while keeping the original file and layout intact. Editors can lock approved versions, track revisions, and download a shareable audit package.',
        'Menerima berkas Word (.docx), PDF, XML, HTML, Markdown, dan teks (maks. 10 MB) dengan berkas dan tata letak asli terjaga. Editor dapat mengunci versi yang disetujui, melacak revisi, dan mengunduh paket audit siap bagikan.',
      ),
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-8 py-12 space-y-12">
      {/* Hero / Mission Section */}
      <section className="space-y-6 pb-10 border-b border-neutral-200 dark:border-[#262626]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs font-medium text-[#008a52] dark:text-[#00dc82]">
            {t('About Saksia', 'Tentang Saksia')}
          </div>
          <SaksiaLogo
            markClassName="w-6 h-6"
            textClassName="font-display text-lg font-medium tracking-[-0.02em] text-neutral-950 dark:text-white"
          />
        </div>

        <h1 className="font-display text-4xl lg:text-5xl font-medium text-neutral-950 dark:text-white leading-[1.08] tracking-[-0.025em] max-w-3xl text-balance">
          <span className="block">
            {t('Clear Verification Tools', 'Alat Verifikasi yang Mudah')}
          </span>
          <span className="block text-[#00a663] dark:text-[#00dc82]">
            {t('for Journals, Editors & Authors.', 'untuk Jurnal, Editor & Penulis.')}
          </span>
        </h1>

        <p className="text-base lg:text-lg text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-3xl">
          {t(
            'Named from the Indonesian words Saksi (witness) and Ilmiah (scholarly), Saksia helps editorial teams review manuscripts with confidence—keeping the original layout intact, checking references and Indonesian journal listings, and sealing approved records without requiring technical setup.',
            'Berasal dari kata Saksi dan Ilmiah, Saksia membantu tim redaksi memeriksa naskah dengan yakin—menjaga tata letak asli, memeriksa daftar pustaka serta direktori jurnal Indonesia, dan menyegel catatan yang disetujui tanpa perlu keahlian teknis.',
          )}
        </p>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenWorkbench}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] transition-colors cursor-pointer"
          >
            <span>{t('Open Workbench', 'Buka Meja Kerja')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenStandards}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-900 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200/70 dark:hover:bg-[#222222] rounded-[6px] transition-colors cursor-pointer"
          >
            <BookOpenCheck className="w-4 h-4" />
            <span>{t('How It Works', 'Cara Kerja')}</span>
          </button>
        </div>
      </section>

      {/* Maintainer & Stewardship Record */}
      <section className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-7 lg:p-8 space-y-5">
        <div className="flex items-center gap-2 text-xs font-mono font-medium text-neutral-500 dark:text-[#737373]">
          <UserCheck className="w-4 h-4 text-[#00a663] dark:text-[#00dc82]" />
          <span>{t('Project Stewardship & Maintainer', 'Pengelola & Penanggung Jawab Proyek')}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-7 space-y-2.5">
            <h2 className="font-display text-2xl font-medium text-neutral-950 dark:text-white tracking-[-0.02em]">
              Adnuri Mohamidi
            </h2>
            <div className="text-xs font-mono text-[#008a52] dark:text-[#00dc82]">
              {t('Creator & Lead Maintainer', 'Pencipta & Pengelola Utama')}
            </div>
            <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed pt-1">
              {t(
                'Saksia is conceived, curated, and maintained by Adnuri Mohamidi—built with AI-assisted software engineering to support transparent scholarly publishing, UU PDP data sovereignty, and open archival verification.',
                'Saksia digagas, dikurasi, dan dikelola oleh Adnuri Mohamidi—dibangun dengan rekayasa perangkat lunak berbantuan AI untuk mendukung publikasi ilmiah yang transparan, kedaulatan data sesuai UU PDP, serta verifikasi arsip terbuka.',
              )}
            </p>
          </div>

          <div className="md:col-span-5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-[#262626]">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Maintainer', 'Pengelola')}</span>
              <span className="font-medium text-neutral-950 dark:text-white">Adnuri Mohamidi</span>
            </div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-[#262626]">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Contact', 'Kontak')}</span>
              <a
                href="mailto:abahgnu@gmail.com"
                className="inline-flex items-center gap-1 font-mono text-[#008a52] dark:text-[#00dc82] hover:underline"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>abahgnu@gmail.com</span>
              </a>
            </div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-[#262626]">
              <span className="text-neutral-500 dark:text-[#737373]">{t('License', 'Lisensi')}</span>
              <span className="font-mono text-neutral-950 dark:text-[#e5e5e5]">Apache-2.0</span>
            </div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-neutral-200 dark:border-[#262626]">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Accepted Files', 'Format Berkas')}</span>
              <span className="text-neutral-950 dark:text-[#e5e5e5]">Word, PDF, XML, HTML, MD, TXT</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Indonesian Portals', 'Portal Indonesia')}</span>
              <span className="text-neutral-950 dark:text-[#e5e5e5]">SINTA · ARJUNA · GARUDA</span>
            </div>
          </div>
        </div>
      </section>

      {/* Four Verification Pillars */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-mono font-medium text-neutral-500 dark:text-[#737373]">
          <ShieldCheck className="w-4 h-4 text-[#00a663] dark:text-[#00dc82]" />
          <span>{t('Core Capabilities', 'Kapabilitas Utama')}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {pillars.map((item) => (
            <div
              key={item.code}
              className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-2"
            >
              <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#00dc82] tabular-nums">{item.code}</div>
              <h3 className="text-base font-semibold text-neutral-950 dark:text-white">{item.title}</h3>
              <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
