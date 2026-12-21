import React, { useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { SaksiaMark } from './SaksiaLogo';

export const StandardsView: React.FC = () => {
  const { t } = useLanguage();
  const [showTechSpecs, setShowTechSpecs] = useState(false);

  const layers = [
    {
      index: t('01. References & Journals · 45 pts', '01. Referensi & Jurnal · 45 poin'),
      title: t('Verify Every Source', 'Periksa Setiap Sumber'),
      standards: t('Crossref · OpenAlex · arXiv · DOAJ · SINTA / ARJUNA / GARUDA', 'Crossref · OpenAlex · arXiv · DOAJ · SINTA / ARJUNA / GARUDA'),
      description: t(
        'Checks cited DOIs, arXiv links, and journal references automatically—catching missing records, mismatched details, and retracted papers. Also checks Indonesian journals via DOAJ, links directly to SINTA/ARJUNA/GARUDA, and tests OJS indexing readiness.',
        'Memeriksa DOI, tautan arXiv, dan daftar pustaka secara otomatis untuk menangkap rujukan yang tidak ditemukan, rincian yang tidak cocok, maupun artikel yang dicabut. Dilengkapi pencarian jurnal Indonesia di DOAJ, tautan SINTA/ARJUNA/GARUDA, serta cek kesiapan indeks OJS.',
      ),
    },
    {
      index: t('02. Authors & Affiliations · 25 pts', '02. Penulis & Afiliasi · 25 poin'),
      title: t('Clear Author Accountability', 'Akuntabilitas Penulis yang Jelas'),
      standards: t('CRediT Roles (15 pts) · Verified ORCID (10 pts) · ROR', 'Peran CRediT (15 poin) · ORCID Terverifikasi (10 poin) · ROR'),
      description: t(
        'Documents who conceived, wrote, analyzed, or reviewed the manuscript using the 14-role CRediT checklist, paired with verified ORCID author IDs and university affiliations.',
        'Mencatat siapa yang merancang, menulis, menganalisis, atau meninjau naskah menggunakan 14 peran CRediT, dilengkapi verifikasi ID ORCID penulis dan afiliasi institusi.',
      ),
    },
    {
      index: t('03. AI Use Disclosure · 15 pts', '03. Pernyataan AI · 15 poin'),
      title: t('Honest AI Transparency', 'Transparansi Penggunaan AI'),
      standards: t('ICMJE · COPE · GAIDeT · DIKTI / BRIN', 'ICMJE · COPE · GAIDeT · DIKTI / BRIN'),
      description: t(
        'Replaces unreliable "AI detector" guesses with a simple record of which AI tools assisted which tasks and how human authors reviewed the output—ready to copy in English and Bahasa Indonesia.',
        'Menggantikan tebakan detektor AI dengan catatan sederhana mengenai alat AI yang dipakai, tugas yang dibantu, dan tinjauan penulis—siap disalin dalam Bahasa Inggris maupun Indonesia.',
      ),
    },
    {
      index: t('04. Approval Seal · 15 pts', '04. Segel Persetujuan · 15 poin'),
      title: t('Protected Record & History', 'Catatan Terlindungi & Riwayat'),
      standards: t('Digital Seal · Revision History · Shareable Audit Package', 'Segel Digital · Riwayat Revisi · Paket Audit Siap Bagikan'),
      description: t(
        'Locks the approved draft with a tamper-evident digital seal, alerts editors if text or details change afterward, tracks corrections or retractions, and keeps linked version history across drafts.',
        'Mengunci draf yang disetujui dengan segel digital, memberi peringatan bila teks atau rincian berubah setelahnya, mengelola status koreksi atau pencabutan, serta menautkan riwayat antar draf.',
      ),
    },
  ];

  const manifestSnippet = `{
  "@context": "https://w3id.org/ro/crate/1.1/context",
  "conformsTo": "https://w3id.org/ro/crate/1.1",
  "pdsWeights": {
    "citations": 45,
    "authorship": 25,
    "aiDisclosure": 15,
    "cryptographicSeal": 15
  },
  "ecosystem": ["Crossref", "OpenAlex", "arXiv", "DOAJ", "SINTA/GARUDA"],
  "integrity": "Ed25519 + SHA-256",
  "prov:wasRevisionOf": "urn:saksia:revision-lineage"
}`;

  const apiSnippet = `# Manuscript ingestion, archival & citation audit
POST /api/documents/ingest
GET  /api/documents/:id/source-file
GET  /api/documents/:id/assets/:assetId
POST /api/documents/:id/verify-citations
POST /api/documents/:id/sign
GET  /api/documents/:id/verify-signature
GET  /api/documents/:id/export-crate

# Indonesian journal ecosystem & OJS verifier
GET  /api/indonesia/status
GET  /api/indonesia/lookup?issn=2502-471X
POST /api/documents/:id/check-indonesia
POST /api/indonesia/verify-ojs

# Public scholarly identity lookups (no API keys required)
GET  /api/lookup/orcid/:orcid
GET  /api/lookup/ror?q=institution`;

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-8 py-12 space-y-12">
      <div className="max-w-3xl space-y-4">
        <div className="text-xs font-medium text-[#008a52] dark:text-[#00dc82]">
          {t('How Saksia Works', 'Cara Kerja Saksia')}
        </div>
        <h1 className="font-display text-4xl lg:text-5xl font-medium text-neutral-950 dark:text-white leading-[1.08] tracking-[-0.025em] text-balance">
          <span className="block">{t('Four Simple Checks', 'Empat Pemeriksaan Utama')}</span>
          <span className="block text-[#00a663] dark:text-[#00dc82]">
            {t('for Every Manuscript.', 'untuk Setiap Naskah.')}
          </span>
        </h1>
        <p className="text-base text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-2xl">
          {t(
            'Instead of guessing whether text sounds AI-generated, Saksia helps editors and reviewers verify real evidence: references, journal records, author accountability, AI disclosure, and post-approval integrity.',
            'Alih-alih menebak apakah teks terdengar seperti buatan AI, Saksia membantu editor dan peninjau memeriksa bukti nyata: daftar pustaka, data jurnal, akuntabilitas penulis, pernyataan AI, dan keutuhan dokumen.',
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {layers.map((layer) => (
          <div key={layer.index} className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-2.5">
            <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#00dc82] tabular-nums">{layer.index}</div>
            <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">{layer.title}</h2>
            <div className="text-xs text-neutral-500 dark:text-[#737373]">{layer.standards}</div>
            <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed pt-1">{layer.description}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 lg:p-8 space-y-4">
        <h2 className="font-display text-2xl font-medium text-neutral-950 dark:text-white tracking-[-0.02em]">
          {t('Privacy, Indonesian Journals & Archiving', 'Privasi, Jurnal Indonesia & Pengarsipan')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-neutral-600 dark:text-[#a1a1a1]">
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">
              {t('Private by Default', 'Privat Secara Bawaan')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Unpublished manuscripts stay on your server in Private Local mode. If you choose AI-assisted reading, emails, phone numbers, ID numbers (NIK), and network addresses are hidden first.',
                'Naskah yang belum terbit tetap berada di server Anda pada mode Privat Lokal. Bila memilih bantuan AI, email, nomor telepon, NIK, dan alamat jaringan disembunyikan terlebih dahulu.',
              )}
            </p>
          </div>
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">
              {t('Indonesian Journal Support', 'Dukungan Jurnal Indonesia')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Combines live OpenAlex and DOAJ checks with direct links to SINTA, ARJUNA, and GARUDA, OJS indexing checks, and bilingual DIKTI/BRIN AI disclosure statements.',
                'Memadukan pencarian langsung OpenAlex dan DOAJ dengan tautan resmi ke SINTA, ARJUNA, dan GARUDA, cek kesiapan indeks OJS, serta pernyataan AI dwibahasa sesuai DIKTI/BRIN.',
              )}
            </p>
          </div>
          <div>
            <div className="font-semibold text-neutral-950 dark:text-white mb-1">
              {t('Downloadable Audit Package', 'Paket Arsip Siap Unduh')}
            </div>
            <p className="leading-relaxed">
              {t(
                'Every manuscript exports as a single ZIP containing the exact original file, extracted text (for Word and PDF), a readable audit report with QR code, and machine-readable archival records.',
                'Setiap naskah dapat diekspor sebagai satu berkas ZIP berisi berkas asli utuh, teks ekstrak (untuk Word dan PDF), laporan audit siap cetak ber-QR, serta catatan arsip standar.',
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Collapsible Technical Specs for IT Teams, Librarians & Developers */}
      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTechSpecs((open) => !open)}
          aria-expanded={showTechSpecs}
          className="w-full px-6 lg:px-8 py-5 flex items-center justify-between gap-4 text-left hover:bg-neutral-50/70 dark:hover:bg-[#171717]/60 transition-colors cursor-pointer"
        >
          <div>
            <h2 className="font-display text-lg font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">
              {t('Technical Specifications (For IT Teams & Librarians)', 'Spesifikasi Teknis (Untuk Tim IT & Pustakawan)')}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-[#a1a1a1] mt-0.5">
              {t(
                'Open standards, JSON-LD manifest schema, REST API endpoints, and security architecture',
                'Standar terbuka, skema manifes JSON-LD, endpoint REST API, dan arsitektur keamanan',
              )}
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-neutral-500 dark:text-[#a1a1a1] shrink-0 transition-transform ${
              showTechSpecs ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showTechSpecs && (
          <div className="px-6 lg:px-8 pb-8 pt-2 border-t border-neutral-200 dark:border-[#262626] space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-neutral-600 dark:text-[#a1a1a1]">
              <div className="space-y-1.5">
                <div className="font-semibold text-neutral-950 dark:text-white">
                  {t('Standards & Cryptography', 'Standar & Kriptografi')}
                </div>
                <p className="leading-relaxed">
                  {t(
                    'W3C PROV-O lineage (prov:wasRevisionOf), RO-Crate 1.1 JSON-LD manifests, Ed25519 digital signatures, canonical SHA-256 content and provenance-snapshot digests, ISO 15489 / 23081 archival packaging, and ISO 7064 ORCID checksum validation.',
                    'Silsilah W3C PROV-O (prov:wasRevisionOf), manifes JSON-LD RO-Crate 1.1, tanda tangan digital Ed25519, digest kanonik SHA-256 isi & snapshot provenans, paket arsip ISO 15489 / 23081, dan validasi checksum ORCID ISO 7064.',
                  )}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-neutral-950 dark:text-white">
                  {t('Ingestion, Search & Security', 'Ingesti, Pencarian & Keamanan')}
                </div>
                <p className="leading-relaxed">
                  {t(
                    'SQLite FTS5 full-text indexing; layout-preserving parsing for PDF (unpdf), DOCX (jszip OOXML), JATS XML, HTML, Markdown, and plain text up to 10 MB; pure-React rendering (no raw HTML injection); SSRF-safe OJS 3.x / OAI-PMH v2.0 verification; UU PDP PII redaction (emails, +62/08 phones, 16-digit NIK, IPv4); optional server-side SINTA/ARJUNA/GARUDA API env vars.',
                    'Indeks teks penuh SQLite FTS5; parsing tata letak untuk PDF (unpdf), DOCX (jszip OOXML), JATS XML, HTML, Markdown, dan teks biasa maks. 10 MB; rendering React murni; verifikasi OJS 3.x / OAI-PMH v2.0 aman SSRF; sensor PII UU PDP (email, telepon +62/08, NIK 16 digit, IPv4); dukungan opsional variabel lingkungan API SINTA/ARJUNA/GARUDA.',
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-neutral-500 dark:text-[#737373]">ro-crate-metadata.json</div>
                <pre className="p-4 text-[12px] font-mono leading-[1.6] text-[#e5e5e5] bg-[#111111] border border-[#262626] rounded-[8px] overflow-x-auto">
                  {manifestSnippet}
                </pre>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-neutral-500 dark:text-[#737373]">REST API Endpoints</div>
                <pre className="p-4 text-[12px] font-mono leading-[1.6] text-[#e5e5e5] bg-[#111111] border border-[#262626] rounded-[8px] overflow-x-auto">
                  {apiSnippet}
                </pre>
              </div>
            </div>

            <div className="text-xs text-neutral-500 dark:text-[#737373]">
              {t(
                'Exported ZIP files: original uploaded manuscript, manuscript-extracted.txt (for binary PDF/DOCX), ro-crate-metadata.json, signature.ed25519.json (when signed), and saksia-audit-report.html with embedded QR code.',
                'Isi berkas ZIP ekspor: berkas naskah asli, manuscript-extracted.txt (untuk PDF/DOCX), ro-crate-metadata.json, signature.ed25519.json (bila disegel), dan saksia-audit-report.html dengan kode QR.',
              )}
            </div>
          </div>
        )}
      </div>

      {/* Brand Identity */}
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
