import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Edit3,
  FileText,
  GitBranch,
  LayoutTemplate,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { DocumentDetail } from '../types/provenance';
import { LayoutDocumentRenderer } from './LayoutDocumentRenderer';

interface DocumentReaderPaneProps {
  doc: DocumentDetail;
  highlightedMarker: string | null;
  onSelectCitationMarker: (marker: string) => void;
  onSaveSource: (updates: { title: string; abstract: string; contentText: string }) => Promise<void>;
  onCreateRevision: (reason: string) => Promise<void>;
}

type ReaderViewMode = 'layout' | 'pdf' | 'clean';

export const DocumentReaderPane: React.FC<DocumentReaderPaneProps> = ({
  doc,
  highlightedMarker,
  onSelectCitationMarker,
  onSaveSource,
  onCreateRevision,
}) => {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [viewMode, setViewMode] = useState<ReaderViewMode>('layout');
  const [editTitle, setEditTitle] = useState(doc.title);
  const [editAbstract, setEditAbstract] = useState(doc.abstract);
  const [editContent, setEditContent] = useState(doc.content_text);
  const [isSaving, setIsSaving] = useState(false);
  const [revisionPromptOpen, setRevisionPromptOpen] = useState(false);
  const [revisionReason, setRevisionReason] = useState('Post-review manuscript correction');

  const isPdfWithSource =
    Boolean(doc.has_source_file) && doc.source_mime === 'application/pdf';

  useEffect(() => {
    setEditTitle(doc.title);
    setEditAbstract(doc.abstract);
    setEditContent(doc.content_text);
    setIsEditing(false);
    setRevisionPromptOpen(false);
    setViewMode('layout');
  }, [doc.id, doc.title, doc.abstract, doc.content_text]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveSource({
        title: editTitle,
        abstract: editAbstract,
        contentText: editContent,
      });
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const layoutStats = doc.layout?.stats;
  const pageCount = doc.layout?.pageCount || doc.page_count || 0;
  const layoutSummaryParts: string[] = [];
  if (pageCount > 1) layoutSummaryParts.push(`${pageCount} ${t('pages', 'hal')}`);
  if (doc.layout?.mode === 'two-column') layoutSummaryParts.push(t('2-col', '2-kolom'));
  if (layoutStats?.tables) {
    layoutSummaryParts.push(`${layoutStats.tables} ${layoutStats.tables === 1 ? t('table', 'tabel') : t('tables', 'tabel')}`);
  }
  if (layoutStats?.images) {
    layoutSummaryParts.push(`${layoutStats.images} ${t('fig', 'gbr')}`);
  }
  if (layoutStats?.footnotes) {
    layoutSummaryParts.push(`${layoutStats.footnotes} ${t('notes', 'catatan')}`);
  }

  return (
    <section className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] flex flex-col min-w-0">
      <div className="px-6 py-3.5 border-b border-neutral-200 dark:border-[#262626] flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70 dark:bg-[#0f0f0f] rounded-t-[8px]">
        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-[#a1a1a1] font-mono tabular-nums min-w-0">
          <span>v{doc.version}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[165px]" title={doc.source_filename}>
            {doc.source_filename}
          </span>
          {layoutSummaryParts.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-neutral-600 dark:text-[#d4d4d4] whitespace-nowrap">
                {layoutSummaryParts.join(' · ')}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {doc.has_source_file && (
            <a
              href={`/api/documents/${encodeURIComponent(doc.id)}/source-file?download=1`}
              download
              title={t('Download exact original uploaded file', 'Unduh berkas asli yang diunggah')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-[#d4d4d4] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Original', 'Asli')}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setRevisionPromptOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] transition-colors whitespace-nowrap cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{t('New Revision', 'Revisi Baru')}</span>
          </button>

          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t('Edit Source', 'Sunting Sumber')}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditTitle(doc.title);
                  setEditAbstract(doc.abstract);
                  setEditContent(doc.content_text);
                  setIsEditing(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white rounded-[6px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('Cancel', 'Batal')}</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? t('Saving...', 'Menyimpan...') : t('Save Changes', 'Simpan Perubahan')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* View Mode Bar (only when not editing) */}
      {!isEditing && (doc.layout || isPdfWithSource) && (
        <div className="px-6 py-2 border-b border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
            <button
              type="button"
              onClick={() => setViewMode('layout')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'layout'
                  ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                  : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              <LayoutTemplate className="w-3 h-3" />
              <span>{t('Original Layout', 'Tata Letak Asli')}</span>
            </button>
            {isPdfWithSource && (
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'pdf'
                    ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                    : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>{t('Original PDF', 'PDF Asli')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('clean')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'clean'
                  ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                  : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              <span>{t('Clean Reading', 'Baca Bersih')}</span>
            </button>
          </div>
          {doc.source_sha256 && (
            <span
              className="text-[11px] font-mono text-neutral-400 dark:text-[#737373] tabular-nums"
              title={`Original file SHA-256: ${doc.source_sha256}`}
            >
              {t('File', 'Berkas')} {doc.source_sha256.slice(0, 8)}…
            </span>
          )}
        </div>
      )}

      {doc.ingestion_warnings && doc.ingestion_warnings.length > 0 && (
        <div className="px-6 py-2.5 bg-amber-50 dark:bg-[#241f09] border-b border-amber-200 dark:border-[#594b0e] flex items-start gap-2 text-xs text-amber-900 dark:text-[#fdc700]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {doc.ingestion_warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}

      {doc.signature_check.tampered && (
        <div className="px-6 py-3 bg-red-50 dark:bg-[#231213] border-b border-red-200 dark:border-[#5b2325] flex items-start gap-2.5 text-xs text-red-900 dark:text-[#ff9ea0]">
          <ShieldAlert className="w-4 h-4 text-red-600 dark:text-[#ff6467] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">
              {t('Cryptographic Tamper Alert:', 'Peringatan Manipulasi Kriptografis:')}
            </span>{' '}
            {doc.signature_check.reason}{' '}
            {t(
              'Re-sign the manifest in the Inspector once edits are intentional.',
              'Tandatangani ulang manifes di Inspektur jika penyuntingan memang disengaja.',
            )}
          </div>
        </div>
      )}

      {revisionPromptOpen && (
        <div className="px-6 py-3.5 bg-neutral-50 dark:bg-[#0f0f0f] border-b border-neutral-200 dark:border-[#262626] flex flex-wrap items-center gap-3">
          <label htmlFor="rev-reason" className="text-xs font-medium text-neutral-700 dark:text-[#d4d4d4] whitespace-nowrap">
            {t(`Revision Note (v${doc.version + 1}):`, `Catatan Revisi (v${doc.version + 1}):`)}
          </label>
          <input
            id="rev-reason"
            type="text"
            value={revisionReason}
            onChange={(e) => setRevisionReason(e.target.value)}
            className="flex-1 min-w-[200px] text-xs px-3 py-1.5 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
          />
          <button
            type="button"
            onClick={async () => {
              await onCreateRevision(revisionReason);
              setRevisionPromptOpen(false);
            }}
            className="px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px] whitespace-nowrap cursor-pointer"
          >
            {t(`Create v${doc.version + 1} Draft`, `Buat Draf v${doc.version + 1}`)}
          </button>
        </div>
      )}

      <div className="p-6 lg:p-8 overflow-y-auto">
        {isEditing ? (
          <div className="space-y-4">
            <div className="p-3 bg-amber-50 dark:bg-[#241f09] border border-amber-200 dark:border-[#594b0e] rounded-[6px] text-xs text-amber-900 dark:text-[#fdc700]">
              {t(
                'Saving edits will flag this version as changed until an editor re-seals it, and will switch off the extracted layout view. Your archived original file remains untouched.',
                'Menyimpan suntingan akan menandai versi ini telah berubah hingga editor menyegel ulang, serta menonaktifkan tampilan tata letak ekstrak. Berkas asli yang diarsipkan tetap utuh.',
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-[#d4d4d4] mb-1">
                {t('Title', 'Judul')}
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full text-sm px-3 py-2 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-[#d4d4d4] mb-1">
                {t('Abstract', 'Abstrak')}
              </label>
              <textarea
                rows={3}
                value={editAbstract}
                onChange={(e) => setEditAbstract(e.target.value)}
                className="w-full text-sm px-3 py-2 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-[#d4d4d4] mb-1">
                {t('Manuscript Body & References', 'Isi Naskah & Daftar Pustaka')}
              </label>
              <textarea
                rows={18}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full text-xs font-mono leading-relaxed p-3 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
              />
            </div>
          </div>
        ) : viewMode === 'pdf' && isPdfWithSource ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-[#a1a1a1]">
              <span>
                {t(
                  'Viewing exact archived PDF source. Switch to Original Layout for interactive citation markers.',
                  'Menampilkan berkas PDF asli yang diarsipkan. Beralih ke Tata Letak Asli untuk penanda sitasi interaktif.',
                )}
              </span>
              <a
                href={`/api/documents/${encodeURIComponent(doc.id)}/source-file?download=1`}
                download
                className="text-[#008a52] dark:text-[#00dc82] font-medium hover:underline whitespace-nowrap"
              >
                {t('Download PDF', 'Unduh PDF')}
              </a>
            </div>
            <iframe
              src={`/api/documents/${encodeURIComponent(doc.id)}/source-file`}
              title={doc.title}
              className="w-full h-[760px] rounded-[6px] border border-neutral-200 dark:border-[#262626] bg-neutral-100 dark:bg-[#0a0a0a]"
            />
          </div>
        ) : (
          <article className={viewMode === 'layout' && doc.layout && (doc.layout.mode === 'two-column' || doc.layout.pages.length > 1) ? 'w-full' : 'max-w-prose'}>
            <div className="text-xs font-mono text-neutral-500 dark:text-[#737373] tabular-nums mb-2.5">
              SHA-256 {doc.sha256_hash.slice(0, 12)}…{doc.sha256_hash.slice(-8)} · {doc.citations.length}{' '}
              {t('References', 'Referensi')}
            </div>

            {viewMode === 'clean' || !doc.layout || doc.layout.stats.headings === 0 ? (
              <>
                <h1 className="font-display text-2xl lg:text-3xl font-medium text-neutral-950 dark:text-white leading-tight tracking-[-0.02em]">
                  {doc.title}
                </h1>

                {doc.contributors.length > 0 && (
                  <div className="mt-3 text-sm text-neutral-600 dark:text-[#a1a1a1]">
                    {doc.contributors.map((c, idx) => (
                      <React.Fragment key={c.id}>
                        <span className="font-medium text-neutral-900 dark:text-[#e5e5e5]">{c.name}</span>
                        {c.affiliation ? <span className="text-neutral-500 dark:text-[#737373]"> ({c.affiliation})</span> : null}
                        {idx < doc.contributors.length - 1 ? <span aria-hidden="true"> · </span> : null}
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {doc.abstract && (
                  <div className="mt-6 py-4 border-y border-neutral-200 dark:border-[#262626]">
                    <div className="text-xs font-medium text-neutral-500 dark:text-[#737373] mb-1.5">
                      {t('Abstract', 'Abstrak')}
                    </div>
                    <p className="text-sm leading-relaxed text-neutral-700 dark:text-[#d4d4d4]">{doc.abstract}</p>
                  </div>
                )}
              </>
            ) : (
              doc.contributors.length > 0 && (
                <div className="mb-4 pb-3 border-b border-neutral-200 dark:border-[#262626] text-xs text-neutral-600 dark:text-[#a1a1a1]">
                  {doc.contributors.map((c, idx) => (
                    <React.Fragment key={c.id}>
                      <span className="font-medium text-neutral-900 dark:text-[#e5e5e5]">{c.name}</span>
                      {c.orcid ? <span className="font-mono text-[11px] text-[#008a52] dark:text-[#00dc82] ml-1">({c.orcid})</span> : null}
                      {c.affiliation ? <span className="text-neutral-500 dark:text-[#737373]">, {c.affiliation}</span> : null}
                      {idx < doc.contributors.length - 1 ? <span aria-hidden="true"> · </span> : null}
                    </React.Fragment>
                  ))}
                </div>
              )
            )}

            <div className="mt-4">
              <LayoutDocumentRenderer
                docId={doc.id}
                layout={doc.layout}
                fallbackText={doc.content_text}
                preserveLayout={viewMode === 'layout'}
                citations={doc.citations}
                highlightedMarker={highlightedMarker}
                onSelectCitationMarker={onSelectCitationMarker}
              />
            </div>
          </article>
        )}
      </div>
    </section>
  );
};
