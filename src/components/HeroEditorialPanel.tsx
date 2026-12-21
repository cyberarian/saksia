import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type {
  IndonesianJournalMatch,
  IndonesianLookupResult,
  PrivacyMode,
} from '../types/provenance';

interface HeroEditorialPanelProps {
  onIngested: (docId: string, meta: { engine: string; redactions: number }) => void;
}

const ISSN_INPUT_RE = /^(?:\d{4}-\d{3}[\dX]|\d{7}[\dX])$/i;

export const HeroEditorialPanel: React.FC<HeroEditorialPanelProps> = ({ onIngested }) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'upload' | 'checklist'>('upload');

  const [filename, setFilename] = useState('');
  const [mimeType, setMimeType] = useState('application/octet-stream');
  const [fileSize, setFileSize] = useState(0);
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('local');
  const [runRegistryAudit, setRunRegistryAudit] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSelectedFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(
        t(
          'This file is larger than 10 MB. Please choose a smaller manuscript file.',
          'Ukuran berkas melebihi 10 MB. Silakan pilih berkas naskah yang lebih kecil.',
        ),
      );
      setBase64Data(undefined);
      setFilename('');
      setFileSize(0);
      return;
    }
    setError(null);
    setFilename(file.name);
    setFileSize(file.size);
    setMimeType(file.type || 'application/octet-stream');

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      setBase64Data(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(file);
  };

  const clearFile = () => {
    setBase64Data(undefined);
    setFilename('');
    setFileSize(0);
    setError(null);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!base64Data || !filename) {
      setError(
        t(
          'Choose a Word (.docx), PDF, XML, HTML, Markdown, or text file first.',
          'Pilih berkas Word (.docx), PDF, XML, HTML, Markdown, atau teks terlebih dahulu.',
        ),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/documents/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename,
          mimeType,
          base64Data,
          privacyMode,
          runRegistryAudit,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (res.status === 404) {
          throw new Error(
            t(
              'Manuscript review requires the full Node.js server (server.ts). This static/serverless deployment does not include /api/documents/ingest.',
              'Pemeriksaan naskah memerlukan server Node.js penuh (server.ts). Deployment ini tidak menyediakan endpoint /api/documents/ingest.',
            ),
          );
        }
        if (res.status === 413) {
          throw new Error(
            t(
              'This file exceeds the server upload size limit. Please upload a smaller file.',
              'Ukuran berkas melebihi batas unggah server. Silakan unggah berkas yang lebih kecil.',
            ),
          );
        }
        throw new Error(
          t(
            `Server returned an unexpected response (HTTP ${res.status}).`,
            `Server mengembalikan respons yang tidak valid (HTTP ${res.status}).`,
          ),
        );
      }
      const data = (await res.json()) as {
        error?: string;
        document?: { id: string };
        extractionEngine?: string;
        piiRedactionCount?: number;
      };
      if (!res.ok || !data.document) {
        throw new Error(
          data.error || t('Could not process this manuscript.', 'Gagal memproses naskah ini.'),
        );
      }
      onIngested(data.document.id, {
        engine: data.extractionEngine || privacyMode,
        redactions: data.piiRedactionCount || 0,
      });
      clearFile();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Upload failed. Please try again.', 'Unggahan gagal. Silakan coba lagi.'),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const checklistItems = [
    {
      step: '01',
      title: t('References & Journals', 'Referensi & Jurnal'),
      weight: t('45 pts', '45 poin'),
      detail: t(
        'Checks cited DOIs and articles in Crossref, OpenAlex, and arXiv, plus Indonesian journal listings.',
        'Memeriksa DOI dan artikel rujukan di Crossref, OpenAlex, dan arXiv, serta direktori jurnal Indonesia.',
      ),
    },
    {
      step: '02',
      title: t('Authors & ORCID', 'Penulis & ORCID'),
      weight: t('25 pts', '25 poin'),
      detail: t(
        'Records who contributed what (CRediT roles) and verifies author ORCID profiles and affiliations.',
        'Mencatat pembagian peran penulis (CRediT) serta memverifikasi profil ORCID dan afiliasi.',
      ),
    },
    {
      step: '03',
      title: t('AI Use Disclosure', 'Pernyataan Penggunaan AI'),
      weight: t('15 pts', '15 poin'),
      detail: t(
        'Builds a clear, ready-to-publish AI statement in English and Bahasa Indonesia (DIKTI/BRIN).',
        'Menyusun pernyataan AI siap terbit dalam Bahasa Inggris dan Indonesia (DIKTI/BRIN).',
      ),
    },
    {
      step: '04',
      title: t('Approval Seal', 'Segel Persetujuan'),
      weight: t('15 pts', '15 poin'),
      detail: t(
        'Locks the approved draft and alerts editors if text or details change after sign-off.',
        'Mengunci draf yang disetujui dan memberi peringatan bila teks atau rincian berubah setelah disegel.',
      ),
    },
  ];

  return (
    <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[12px] overflow-hidden">
      {/* Segmented Panel Header */}
      <div className="px-5 py-3 border-b border-neutral-200 dark:border-[#262626] bg-neutral-50/70 dark:bg-[#0f0f0f] flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-0.5 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'upload'
                ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
            }`}
          >
            {t('Quick Upload', 'Unggah Cepat')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('checklist')}
            className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'checklist'
                ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
            }`}
          >
            {t('What Gets Checked', 'Yang Diperiksa')}
          </button>
        </div>
        <span className="text-[11px] text-neutral-500 dark:text-[#737373] whitespace-nowrap">
          {t('Max 10 MB', 'Maks. 10 MB')}
        </span>
      </div>

      {activeTab === 'upload' ? (
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {!base64Data ? (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                loadSelectedFile(e.dataTransfer.files?.[0]);
              }}
              className={`block border border-dashed rounded-[8px] px-5 py-7 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#00dc82] bg-[#e6fbf2] dark:bg-[#091f16]'
                  : 'border-neutral-300 dark:border-[#404040] hover:border-[#00a663] dark:hover:border-[#00dc82] bg-neutral-50/70 dark:bg-[#0a0a0a]'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.docx,.md,.markdown,.html,.htm,.xml,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && file.size > 10 * 1024 * 1024) e.target.value = '';
                  loadSelectedFile(file);
                }}
                className="sr-only"
              />
              <FileUp className="w-6 h-6 text-[#00a663] dark:text-[#00dc82] mx-auto mb-2.5" />
              <div className="text-sm font-medium text-neutral-950 dark:text-white">
                {t(
                  'Drop your manuscript here, or click to browse',
                  'Letakkan naskah Anda di sini, atau klik untuk memilih berkas',
                )}
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#a1a1a1] mt-1.5">
                {t(
                  'Word (.docx), PDF, Journal XML, HTML, Markdown, or Text',
                  'Word (.docx), PDF, XML Jurnal, HTML, Markdown, atau Teks',
                )}
              </div>
            </label>
          ) : (
            <div className="p-4 rounded-[8px] border border-[#9be9c6] dark:border-[#083e28] bg-[#e6fbf2]/70 dark:bg-[#091f16] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-[#00a663] dark:text-[#00dc82] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-neutral-950 dark:text-white truncate">
                    {filename}
                  </div>
                  <div className="text-xs text-neutral-600 dark:text-[#a1a1a1] tabular-nums">
                    {formatBytes(fileSize)} · {t('Original layout preserved', 'Tata letak asli dijaga')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearFile}
                aria-label={t('Remove file', 'Hapus berkas')}
                className="p-1.5 text-neutral-500 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white rounded-[6px] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Privacy Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPrivacyMode('local')}
              className={`px-3 py-2.5 text-left rounded-[6px] border transition-colors cursor-pointer ${
                privacyMode === 'local'
                  ? 'border-[#00a663] dark:border-[#083e28] bg-[#e6fbf2]/60 dark:bg-[#091f16]'
                  : 'border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#0a0a0a] hover:border-neutral-300 dark:hover:border-[#404040]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-950 dark:text-white">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82] shrink-0" />
                <span>{t('Private Local Check', 'Pemeriksaan Lokal Privat')}</span>
              </div>
              <p className="text-[11px] text-neutral-600 dark:text-[#a1a1a1] mt-0.5 leading-snug">
                {t('Draft stays strictly on this server.', 'Draf tetap berada di server ini.')}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPrivacyMode('gemini')}
              className={`px-3 py-2.5 text-left rounded-[6px] border transition-colors cursor-pointer ${
                privacyMode === 'gemini'
                  ? 'border-[#00a663] dark:border-[#083e28] bg-[#e6fbf2]/60 dark:bg-[#091f16]'
                  : 'border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#0a0a0a] hover:border-neutral-300 dark:hover:border-[#404040]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-950 dark:text-white">
                <Sparkles className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82] shrink-0" />
                <span>{t('AI-Assisted Reading', 'Bantuan AI + Sensor Data')}</span>
              </div>
              <p className="text-[11px] text-neutral-600 dark:text-[#a1a1a1] mt-0.5 leading-snug">
                {t('Hides emails, IDs & phones first.', 'Menyembunyikan email, NIK & telepon dulu.')}
              </p>
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-[#d4d4d4] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={runRegistryAudit}
              onChange={(e) => setRunRegistryAudit(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#00a663] dark:accent-[#00dc82] rounded"
            />
            <span>
              {t(
                'Check references in Crossref, OpenAlex, and arXiv right away',
                'Langsung periksa referensi di Crossref, OpenAlex, dan arXiv',
              )}
            </span>
          </label>

          {error && (
            <div className="px-3 py-2 text-xs text-red-900 dark:text-[#ff9ea0] bg-red-50 dark:bg-[#231213] border border-red-200 dark:border-[#5b2325] rounded-[6px]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !base64Data}
            className="w-full px-4 py-2.5 text-sm font-medium text-[#171717] bg-[#00dc82] hover:bg-[#3ee89e] disabled:opacity-45 disabled:cursor-not-allowed rounded-[6px] transition-colors cursor-pointer"
          >
            {isSubmitting
              ? t('Reading & Checking Manuscript...', 'Membaca & Memeriksa Naskah...')
              : t('Start Editorial Review', 'Mulai Pemeriksaan Naskah')}
          </button>
        </form>
      ) : (
        <div className="p-5 space-y-4">
          <div className="divide-y divide-neutral-200 dark:divide-[#262626]">
            {checklistItems.map((item) => (
              <div key={item.step} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-medium text-neutral-950 dark:text-white">
                    <span className="font-mono text-xs text-[#008a52] dark:text-[#00dc82] mr-2 tabular-nums">
                      {item.step}.
                    </span>
                    {item.title}
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-[#a1a1a1] leading-relaxed pl-6">
                    {item.detail}
                  </p>
                </div>
                <span className="text-xs font-mono text-neutral-500 dark:text-[#737373] tabular-nums whitespace-nowrap shrink-0 mt-0.5">
                  {item.weight}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-neutral-200 dark:border-[#262626] flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-[#a1a1a1]">
            <span>{t('1. Upload manuscript · 2. Review findings · 3. Download certificate', '1. Unggah naskah · 2. Tinjau hasil · 3. Unduh sertifikat')}</span>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className="font-medium text-[#008a52] dark:text-[#00dc82] hover:underline cursor-pointer"
            >
              {t('Upload now', 'Unggah sekarang')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const QuickJournalChecker: React.FC = () => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [idOnly, setIdOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IndonesianLookupResult | null>(null);

  const executeCheck = async (rawQuery: string, onlyIndonesian: boolean) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const params = new URLSearchParams();
      if (ISSN_INPUT_RE.test(trimmed)) {
        params.set('issn', trimmed);
      } else if (/^10\.\d{4,9}\//i.test(trimmed)) {
        params.set('doi', trimmed);
      } else {
        params.set('q', trimmed);
      }
      if (onlyIndonesian) params.set('idOnly', 'true');
      params.set('limit', '15');

      const res = await fetch(`/api/indonesia/lookup?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || t('Could not check this journal right now.', 'Tidak dapat memeriksa jurnal saat ini.'));
        return;
      }
      setResult(data as IndonesianLookupResult);
    } catch {
      setError(t('Unable to reach the journal directory lookup.', 'Tidak dapat menghubungi layanan pencarian jurnal.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCheck(query, idOnly);
  };

  const matches: IndonesianJournalMatch[] = result
    ? result.mergedMatches ?? [
        ...result.doajMatches,
        ...result.openAlexMatches,
        ...(result.crossrefMatches ?? []),
      ]
    : [];

  return (
    <div className="max-w-xl space-y-2.5">
      <form
        onSubmit={handleCheck}
        className="flex items-center gap-2 p-1.5 bg-neutral-50 dark:bg-[#111111] border border-neutral-300 dark:border-[#404040] rounded-[8px] focus-within:border-[#00a663] dark:focus-within:border-[#00dc82] transition-colors"
      >
        <Search className="w-4 h-4 text-neutral-400 dark:text-[#737373] ml-2 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(
            'Journal name, ISSN (2502-471X), or DOI',
            'Nama jurnal, ISSN (2502-471X), atau DOI',
          )}
          aria-label={t('Journal name, ISSN, or DOI lookup', 'Pencarian nama jurnal, ISSN, atau DOI')}
          className="flex-1 min-w-0 text-xs sm:text-sm bg-transparent text-neutral-950 dark:text-white placeholder:text-neutral-500 dark:placeholder:text-[#737373] py-1.5 focus:outline-none"
        />
        {result && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setError(null);
              setQuery('');
            }}
            aria-label={t('Clear search', 'Bersihkan pencarian')}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-[4px] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-45 rounded-[6px] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {loading ? t('Checking...', 'Mencari...') : t('Check Journal', 'Cek Jurnal')}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-[#737373] px-0.5">
        <span>
          {t('Live lookup via DOAJ, OpenAlex & Crossref', 'Pencarian langsung via DOAJ, OpenAlex & Crossref')}
        </span>
        <label className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-[#a1a1a1] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={idOnly}
            onChange={(e) => {
              const next = e.target.checked;
              setIdOnly(next);
              if (result && query.trim()) {
                void executeCheck(query, next);
              }
            }}
            className="w-3.5 h-3.5 accent-[#00a663] dark:accent-[#00dc82]"
          />
          <span>{t('Indonesia only (ID)', 'Khusus Indonesia (ID)')}</span>
        </label>
      </div>

      {error && (
        <div className="text-xs text-red-800 dark:text-[#ff9ea0]">{error}</div>
      )}

      {result && (
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] overflow-hidden text-xs">
          {result.resolvedFromDoi && (
            <div className="px-3.5 py-2 border-b border-neutral-200 dark:border-[#262626] bg-[#e6fbf2]/50 dark:bg-[#091f16] text-[11px] text-neutral-800 dark:text-[#d4d4d4]">
              <span className="font-medium text-[#006b40] dark:text-[#75edae]">
                {t('DOI resolved to:', 'DOI mengarah ke:')}
              </span>{' '}
              <span>{result.resolvedFromDoi.journalTitle || result.resolvedFromDoi.doi}</span>
              {result.resolvedFromDoi.issnList.length > 0 && (
                <span className="font-mono text-neutral-600 dark:text-[#a1a1a1] ml-1.5 tabular-nums">
                  (ISSN {result.resolvedFromDoi.issnList.join(', ')})
                </span>
              )}
            </div>
          )}

          {matches.length > 0 ? (
            <>
              <div className="px-3.5 py-2 border-b border-neutral-200 dark:border-[#262626] bg-neutral-50/70 dark:bg-[#0f0f0f] flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-[#a1a1a1] tabular-nums">
                <span>
                  {typeof result.totalCandidates === 'number' && result.totalCandidates > matches.length
                    ? t(
                        `Showing ${matches.length} of ${result.totalCandidates.toLocaleString()} matching journals from DOAJ, OpenAlex & Crossref`,
                        `Menampilkan ${matches.length} dari ${result.totalCandidates.toLocaleString()} jurnal cocok dari DOAJ, OpenAlex & Crossref`,
                      )
                    : t(
                        `${matches.length} matching journal(s) from DOAJ, OpenAlex & Crossref`,
                        `${matches.length} jurnal cocok dari DOAJ, OpenAlex & Crossref`,
                      )}
                </span>
              </div>

              <div className="max-h-[340px] overflow-y-auto divide-y divide-neutral-200 dark:divide-[#262626]">
                {matches.map((match, idx) => {
                  const sourceText = (
                    match.sources && match.sources.length > 0 ? match.sources : [match.source]
                  ).join(' + ');
                  const metaParts = [
                    match.issnList.length > 0 ? `ISSN ${match.issnList.join(', ')}` : '',
                    match.isInDoaj ? 'DOAJ' : '',
                    match.isOpenAccess ? 'Open Access' : '',
                    match.worksCount !== null
                      ? `${match.worksCount.toLocaleString()} ${t('works', 'karya')}`
                      : '',
                    sourceText,
                  ].filter(Boolean);

                  return (
                    <div
                      key={`${match.issnList.join('-')}-${match.title}-${idx}`}
                      className="px-3.5 py-3 space-y-1 hover:bg-neutral-50/60 dark:hover:bg-[#141414] transition-colors"
                    >
                      <div className="font-semibold text-neutral-950 dark:text-white leading-snug">
                        {match.title}
                      </div>
                      {(match.publisher || match.countryCode) && (
                        <div className="text-[11px] text-neutral-600 dark:text-[#a1a1a1]">
                          {[match.publisher, match.countryCode].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {metaParts.length > 0 && (
                        <div className="text-[11px] font-mono text-neutral-500 dark:text-[#737373] tabular-nums leading-relaxed">
                          {metaParts.join(' · ')}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] font-medium">
                        <a
                          href={match.portalLinks.sinta}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#008a52] dark:text-[#00dc82] hover:underline"
                        >
                          <span>SINTA</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <span className="text-neutral-300 dark:text-[#333333]" aria-hidden="true">·</span>
                        <a
                          href={match.portalLinks.garuda}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#008a52] dark:text-[#00dc82] hover:underline"
                        >
                          <span>GARUDA</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <span className="text-neutral-300 dark:text-[#333333]" aria-hidden="true">·</span>
                        <a
                          href={match.portalLinks.arjuna}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white hover:underline"
                        >
                          <span>ARJUNA</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        {match.homepageUrl && (
                          <>
                            <span className="text-neutral-300 dark:text-[#333333]" aria-hidden="true">·</span>
                            <a
                              href={match.homepageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white hover:underline"
                            >
                              <span>{t('Journal Site', 'Situs Jurnal')}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="p-3.5 space-y-2">
              <div className="text-neutral-600 dark:text-[#a1a1a1]">
                {t(
                  'No matching journals found in DOAJ, OpenAlex, or Crossref. Try turning off "Indonesia only (ID)" or open the official portals below.',
                  'Tidak ditemukan jurnal cocok di DOAJ, OpenAlex, atau Crossref. Coba matikan "Khusus Indonesia (ID)" atau buka portal resmi di bawah.',
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-medium">
                <span className="text-neutral-500 dark:text-[#737373]">
                  {t('Check officially:', 'Buka portal resmi:')}
                </span>
                <a
                  href={result.portalLinks.sintaJournals}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
                >
                  <span>SINTA</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={result.portalLinks.garudaDocuments}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
                >
                  <span>GARUDA</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={result.portalLinks.arjunaPortal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white hover:underline"
                >
                  <span>ARJUNA</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
