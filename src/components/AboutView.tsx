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
      code: '01',
      title: t('Verifiable Authorship', 'Kepenulisan Terverifikasi'),
      detail: t(
        'Granular 14-role NISO CRediT attribution connected directly to persistent ORCID and institutional ROR identifiers.',
        'Atribusi 14 peran NISO CRediT yang terhubung langsung ke identitas persisten ORCID dan afiliasi institusi ROR.',
      ),
    },
    {
      code: '02',
      title: t('Honest AI Delegation', 'Delegasi AI yang Transparan'),
      detail: t(
        'Structured ICMJE, COPE, and GAIDeT delegation logs with ready-to-publish English and Bahasa Indonesia (DIKTI/BRIN) statements.',
        'Log delegasi AI terstruktur sesuai ICMJE, COPE, dan GAIDeT lengkap dengan pernyataan siap terbit berbahasa Inggris dan Indonesia (DIKTI/BRIN).',
      ),
    },
    {
      code: '03',
      title: t('Live Registry Citation Audit', 'Audit Sitasi Registri Langsung'),
      detail: t(
        'Deterministic cross-checking against Crossref, OpenAlex, and arXiv to expose fabricated DOIs, metadata mismatches, and retractions.',
        'Pemeriksaan silang deterministik ke Crossref, OpenAlex, dan arXiv untuk mengungkap DOI fiktif, ketidaksesuaian metadata, serta karya yang dicabut.',
      ),
    },
    {
      code: '04',
      title: t('Tamper-Evident Archival Seal', 'Segel Arsip Anti-Manipulasi'),
      detail: t(
        'Canonical SHA-256 hashing, Ed25519 digital signatures, prov:wasRevisionOf lineage, and self-contained RO-Crate 1.1 ZIP exports.',
        'Hash kanonik SHA-256, tanda tangan digital Ed25519, silsilah prov:wasRevisionOf, dan ekspor bundel arsip RO-Crate 1.1 ZIP.',
      ),
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-8 py-12 space-y-12">
      {/* Hero / Mission Section */}
      <section className="space-y-6 pb-10 border-b border-neutral-200 dark:border-[#262626]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px] px-2.5 py-1">
            {t('About Saksia', 'Tentang Saksia')}
          </div>
          <SaksiaLogo
            markClassName="w-6 h-6"
            textClassName="font-display text-lg font-medium tracking-[-0.02em] text-neutral-950 dark:text-white"
          />
        </div>

        <h1 className="font-display text-4xl lg:text-5xl font-medium text-neutral-950 dark:text-white leading-[1.08] tracking-[-0.025em] max-w-3xl">
          <span className="block">
            {t('Open Provenance Verification', 'Verifikasi Provenans Terbuka')}
          </span>
          <span className="block text-[#00a663] dark:text-[#00dc82]">
            {t('for Scholarly & AI-Assisted Work.', 'untuk Karya Ilmiah & Berbantuan AI.')}
          </span>
        </h1>

        <p className="text-base lg:text-lg text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-3xl">
          {t(
            'Named from the Indonesian roots Saksi (witness) and Ilmiah (scholarly), Saksia provides researchers, journal editors, archivists, and readers with an open-standards verification workbench—moving beyond unreliable AI-text guessing toward cryptographically verifiable authorship, evidence, and post-publication status.',
            'Berasal dari kata Saksi dan Ilmiah, Saksia menyediakan meja kerja verifikasi berbasis standar terbuka bagi peneliti, editor jurnal, arsiparis, dan pembaca—beralih dari tebakan detektor AI yang rapuh menuju pembuktian kepenulisan, rujukan, dan status pasca-publikasi yang dapat diaudit secara kriptografis.',
          )}
        </p>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenWorkbench}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] transition-colors cursor-pointer"
          >
            <span>{t('Open Provenance Workbench', 'Buka Meja Kerja Provenans')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenStandards}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-900 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200/70 dark:hover:bg-[#222222] rounded-[6px] transition-colors cursor-pointer"
          >
            <BookOpenCheck className="w-4 h-4" />
            <span>{t('Explore Open Standards', 'Pelajari Standar Terbuka')}</span>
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Standards', 'Standar')}</span>
              <span className="font-mono text-neutral-950 dark:text-[#e5e5e5]">W3C PROV · RO-Crate 1.1</span>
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
