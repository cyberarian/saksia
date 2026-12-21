import React, { useEffect, useState } from 'react';
import { Edit3, GitBranch, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { CitationRecord, DocumentDetail } from '../types/provenance';

interface DocumentReaderPaneProps {
  doc: DocumentDetail;
  highlightedMarker: string | null;
  onSelectCitationMarker: (marker: string) => void;
  onSaveSource: (updates: { title: string; abstract: string; contentText: string }) => Promise<void>;
  onCreateRevision: (reason: string) => Promise<void>;
}

export const DocumentReaderPane: React.FC<DocumentReaderPaneProps> = ({
  doc,
  highlightedMarker,
  onSelectCitationMarker,
  onSaveSource,
  onCreateRevision,
}) => {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(doc.title);
  const [editAbstract, setEditAbstract] = useState(doc.abstract);
  const [editContent, setEditContent] = useState(doc.content_text);
  const [isSaving, setIsSaving] = useState(false);
  const [revisionPromptOpen, setRevisionPromptOpen] = useState(false);
  const [revisionReason, setRevisionReason] = useState('Post-review manuscript correction');

  useEffect(() => {
    setEditTitle(doc.title);
    setEditAbstract(doc.abstract);
    setEditContent(doc.content_text);
    setIsEditing(false);
    setRevisionPromptOpen(false);
  }, [doc.id, doc.title, doc.abstract, doc.content_text]);

  const citationByMarker = new Map<string, CitationRecord>();
  for (const c of doc.citations) {
    if (c.inline_marker) citationByMarker.set(c.inline_marker, c);
  }

  const renderLineWithMarkers = (line: string) => {
    const parts = line.split(/(\[\d+\])/g);
    return parts.map((part, idx) => {
      if (/^\[\d+\]$/.test(part)) {
        const cit = citationByMarker.get(part);
        const isActive = highlightedMarker === part;
        let colorClass =
          'text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:border-[#00a663] dark:hover:border-[#00dc82]';
        if (cit?.status === 'verified') {
          colorClass = isActive
            ? 'text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] border border-transparent'
            : 'text-[#006b40] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] hover:border-[#00a663] dark:hover:border-[#00dc82]';
        } else if (cit?.status === 'mismatch') {
          colorClass = isActive
            ? 'text-white dark:text-[#171717] bg-amber-600 dark:bg-[#fdc700] border border-transparent'
            : 'text-amber-800 dark:text-[#fdc700] bg-amber-50 dark:bg-[#241f09] border border-amber-300 dark:border-[#594b0e] hover:border-amber-500';
        } else if (cit?.status === 'not_found' || cit?.status === 'retracted') {
          colorClass = isActive
            ? 'text-white dark:text-[#171717] bg-red-600 dark:bg-[#ff6467] border border-transparent'
            : 'text-red-800 dark:text-[#ff9ea0] bg-red-50 dark:bg-[#231213] border border-red-300 dark:border-[#5b2325] hover:border-red-500';
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectCitationMarker(part)}
            title={cit ? `${cit.status.toUpperCase()}: ${cit.parsed_title || cit.doi}` : part}
            className={`inline-block font-mono text-xs font-medium px-1.5 py-0.5 mx-0.5 rounded-[4px] transition-colors cursor-pointer ${colorClass}`}
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const renderFormattedContent = (text: string) => {
    const lines = text.split('\n');
    return lines.map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={i} className="h-3" />;
      if (trimmed.startsWith('# ')) {
        return null;
      }
      if (trimmed.startsWith('## ')) {
        return (
          <h3
            key={i}
            className="font-display text-xl font-medium tracking-[-0.015em] text-neutral-950 dark:text-white mt-7 mb-2.5 pt-4 border-t border-neutral-200 dark:border-[#262626]"
          >
            {trimmed.replace(/^##\s+/, '')}
          </h3>
        );
      }
      if (trimmed.startsWith('### ')) {
        return (
          <h4 key={i} className="font-sans text-sm font-semibold text-neutral-900 dark:text-[#e5e5e5] mt-5 mb-2">
            {trimmed.replace(/^###\s+/, '')}
          </h4>
        );
      }
      return (
        <p key={i} className="text-[15px] leading-[1.75] text-neutral-800 dark:text-[#e5e5e5] mb-3">
          {renderLineWithMarkers(trimmed)}
        </p>
      );
    });
  };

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

  return (
    <section className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] flex flex-col min-w-0">
      <div className="px-6 py-3.5 border-b border-neutral-200 dark:border-[#262626] flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70 dark:bg-[#0f0f0f] rounded-t-[8px]">
        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-[#a1a1a1] font-mono tabular-nums min-w-0">
          <span>v{doc.version}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[180px]" title={doc.source_filename}>
            {doc.source_filename}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {doc.privacy_mode === 'local'
              ? t('Local-Only Parse', 'Parsing Lokal')
              : t('PII-Sanitized AI Parse', 'Parsing AI + Filter PII')}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
                'Editing a signed manuscript changes its canonical SHA-256 hash—demonstrating deterministic post-signing tamper detection until re-signed.',
                'Menyunting naskah yang telah ditandatangani mengubah hash kanonik SHA-256—menunjukkan deteksi manipulasi deterministik hingga ditandatangani ulang.',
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
        ) : (
          <article className="max-w-prose">
            <div className="text-xs font-mono text-neutral-500 dark:text-[#737373] tabular-nums mb-2.5">
              SHA-256 {doc.sha256_hash.slice(0, 12)}…{doc.sha256_hash.slice(-8)} · {doc.citations.length}{' '}
              {t('References', 'Referensi')}
            </div>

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

            <div className="mt-6">{renderFormattedContent(doc.content_text)}</div>
          </article>
        )}
      </div>
    </section>
  );
};
