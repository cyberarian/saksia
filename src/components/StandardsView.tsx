import React from 'react';
import { Download } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { SaksiaMark } from './SaksiaLogo';

export const StandardsView: React.FC = () => {
  const { t } = useLanguage();

  const layers = [
    {
      index: t('01. Identity & Role', '01. Identitas & Peran'),
      title: t('Authorship Accountability', 'Akuntabilitas Kepenulisan'),
      standards: 'ORCID · ROR · CRediT (14 Roles)',
      description: t(
        'Captures granular human contributions across all 14 NISO CRediT roles and binds authors to persistent ORCID identifiers and institutional ROR records.',
        'Mencatat kontribusi spesifik penulis melalui 14 peran NISO CRediT serta menautkan penulis ke identitas persisten ORCID dan afiliasi ROR.',
      ),
    },
    {
      index: t('02. Delegation & Process', '02. Delegasi & Proses'),
      title: t('AI Transparency & GAIDeT', 'Transparansi AI & GAIDeT'),
      standards: 'ICMJE · COPE · GAIDeT · DIKTI / BRIN',
      description: t(
        'Replaces unreliable probabilistic "AI detectors" with structured, auditable delegation logs specifying which tools assisted which tasks and how human authors verified every output.',
        'Menggantikan detektor AI probabilistik dengan log delegasi terstruktur yang mencatat alat, ruang lingkup bantuan, dan verifikasi manusia.',
      ),
    },
    {
      index: t('03. Evidence & Lineage', '03. Bukti & Silsilah'),
      title: t('Bibliographic & Data Provenance', 'Provenans Bibliografi & Data'),
      standards: 'Crossref · OpenAlex · arXiv · RO-Crate · W3C PROV',
      description: t(
        'Cross-checks every extracted DOI, arXiv ID, and citation against open registries to detect hallucinated references, metadata mismatches, and retracted works, packaged as linked-data RO-Crates.',
        'Memeriksa setiap DOI, arXiv ID, dan sitasi terhadap registri terbuka untuk mendeteksi referensi fiktif, ketidaksesuaian metadata, dan karya yang dicabut.',
      ),
    },
    {
      index: t('04. Integrity & Status', '04. Integritas & Status'),
      title: t('Tamper-Evident Trustship', 'Kepercayaan Anti-Manipulasi'),
      standards: 'Ed25519 · SHA-256 · Crossmark Governance · ISO 15489',
      description: t(
        'Seals canonical manuscript text and audit snapshots with Ed25519 signatures, tracks post-publication corrections or retractions live, and preserves version lineage via prov:wasRevisionOf.',
        'Menyegel teks kanonik dan hasil audit dengan tanda tangan Ed25519, memantau koreksi/pencabutan pasca-publikasi, serta menjaga silsilah versi prov:wasRevisionOf.',
      ),
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-8 py-12 space-y-12">
      <div className="max-w-3xl space-y-4">
        <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px] inline-block px-2.5 py-1">
          {t('Open Provenance Architecture', 'Arsitektur Provenans Terbuka')}
        </div>
        <h1 className="font-display text-4xl lg:text-5xl font-medium text-neutral-950 dark:text-white leading-[1.08] tracking-[-0.025em]">
          <span className="block">{t('Four Independent Layers', 'Empat Lapisan Independen')}</span>
          <span className="block text-[#00a663] dark:text-[#00dc82]">
            {t('of Document Trust.', 'Kepercayaan Dokumen.')}
          </span>
        </h1>
        <p className="text-base text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-2xl">
          {t(
            'As fluent AI prose lowers the cost of generating plausible-looking citations, Saksia shifts verification from guessing authorship style to inspecting cryptographic lineage and primary evidence.',
            'Ketika prosa AI yang fasih menyamarkan sitasi fiktif, Saksia mengalihkan verifikasi dari sekadar menebak gaya bahasa menuju audit silsilah kriptografis dan bukti primer.',
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {layers.map((layer) => (
          <div key={layer.index} className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-2.5">
            <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#00dc82]">{layer.index}</div>
            <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">{layer.title}</h2>
            <div className="text-xs font-mono text-neutral-500 dark:text-[#737373]">{layer.standards}</div>
            <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed pt-1">{layer.description}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 lg:p-8 space-y-4">
        <h2 className="font-display text-2xl font-medium text-neutral-950 dark:text-white tracking-[-0.02em]">
          {t('Local-First Privacy & Indonesian Compliance Alignment', 'Privasi Lokal & Kepatuhan Regulasi Indonesia')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-neutral-600 dark:text-[#a1a1a1]">
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">
              {t('UU PDP (Law No. 27 / 2022)', 'UU PDP (UU No. 27 Tahun 2022)')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Supports Local-Only Deterministic Parsing so unpublished manuscripts never leave your institution, plus automatic PII redaction prior to optional AI-assisted extraction.',
                'Mendukung parsing deterministik lokal agar naskah belum terbit tetap berada di peladen institusi, dilengkapi sensor PII otomatis sebelum ekstraksi AI opsional.',
              )}
            </p>
          </div>
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">SINTA / ARJUNA &amp; DIKTI / BRIN</div>
            <p className="leading-relaxed">
              {t(
                'Generates bilingual (English and Bahasa Indonesia) AI delegation statements ready for journal submission portals and national accreditation audits.',
                'Menghasilkan pernyataan delegasi AI dwibahasa (Indonesia dan Inggris) siap pakai untuk portal jurnal dan akreditasi nasional.',
              )}
            </p>
          </div>
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">
              {t('ISO 15489 / 23081 Archival Export', 'Ekspor Arsip ISO 15489 / 23081')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Exports self-contained RO-Crate ZIP bundles containing the original manuscript, signed JSON-LD provenance graph, and printable audit report.',
                'Mengekspor bundel ZIP RO-Crate mandiri berisi naskah asli, graf provenans JSON-LD bertanda tangan, serta laporan audit siap cetak.',
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 lg:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-medium text-neutral-950 dark:text-white tracking-[-0.02em]">
              {t('Saksia Brand Identity & Vector Assets', 'Identitas Merek & Aset Vektor Saksia')}
            </h2>
            <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] mt-1">
              {t(
                'Derived from Saksi (witness) and Ilmiah (scholarly) — combining a manuscript folio mark with a mint verification seal.',
                'Berasal dari kata Saksi dan Ilmiah — memadukan siluet folio naskah dengan segel verifikasi hijau mint.',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/saksia-mark.svg"
              download="saksia-mark.svg"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200/70 dark:hover:bg-[#222222] rounded-[6px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Symbol SVG', 'Simbol SVG')}</span>
            </a>
            <a
              href="/saksia-logo.svg"
              download="saksia-logo.svg"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Full Logo SVG', 'Logo Lengkap SVG')}</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-6 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-white flex items-center justify-between">
            <span className="inline-flex items-center gap-3">
              <SaksiaMark className="w-9 h-9" keepLight />
              <span className="font-display text-2xl font-medium tracking-[-0.025em] text-[#171717]">Saksia</span>
            </span>
            <span className="text-xs font-mono text-neutral-500">{t('Light Surface', 'Versi Terang')}</span>
          </div>
          <div className="p-6 border border-[#262626] rounded-[8px] bg-[#0a0a0a] flex items-center justify-between">
            <span className="inline-flex items-center gap-3">
              <SaksiaMark className="w-9 h-9" keepDark />
              <span className="font-display text-2xl font-medium tracking-[-0.025em] text-white">Saksia</span>
            </span>
            <span className="text-xs font-mono text-[#a1a1a1]">{t('Dark Surface', 'Latar Gelap')}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
