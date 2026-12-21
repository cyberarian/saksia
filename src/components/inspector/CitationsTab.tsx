import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { CitationRecord, CitationStatus } from '../../types/provenance';
import { CitationStatusLabel } from '../StatusIndicator';

interface CitationsTabProps {
  docId: string;
  citations: CitationRecord[];
  highlightedMarker: string | null;
  onRunAudit: () => Promise<void>;
  onSaveCitations: (citations: CitationRecord[]) => Promise<void>;
}

export const CitationsTab: React.FC<CitationsTabProps> = ({
  docId,
  citations,
  highlightedMarker,
  onRunAudit,
  onSaveCitations,
}) => {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<'all' | CitationStatus>('all');
  const [isAuditing, setIsAuditing] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newDoi, setNewDoi] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newYear, setNewYear] = useState('');
  const [newMarker, setNewMarker] = useState(`[${citations.length + 1}]`);

  useEffect(() => {
    setNewMarker(`[${citations.length + 1}]`);
  }, [docId, citations.length]);

  const counts = {
    all: citations.length,
    verified: citations.filter((c) => c.status === 'verified').length,
    mismatch: citations.filter((c) => c.status === 'mismatch').length,
    retracted: citations.filter((c) => c.status === 'retracted').length,
    not_found: citations.filter((c) => c.status === 'not_found').length,
  };

  const filtered =
    filter === 'all' ? citations : citations.filter((c) => c.status === filter);

  const handleAudit = async () => {
    setIsAuditing(true);
    try {
      await onRunAudit();
    } finally {
      setIsAuditing(false);
    }
  };

  const handleAddCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoi.trim() && !newTitle.trim()) return;
    const cleanDoi = newDoi.replace(/^https?:\/\/doi\.org\//i, '').trim();
    const added: CitationRecord = {
      id: `cit_${Date.now()}`,
      doc_id: docId,
      inline_marker: newMarker.trim() || `[${citations.length + 1}]`,
      raw_text: `${newTitle.trim()} ${cleanDoi ? `https://doi.org/${cleanDoi}` : ''}`.trim(),
      doi: cleanDoi,
      arxiv_id: '',
      parsed_title: newTitle.trim(),
      parsed_authors: '',
      parsed_year: newYear.trim(),
      status: 'pending',
      registry_source: '',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      claim_excerpt: '',
      verification_notes: 'Added manually. Run Live Registry Audit to verify.',
    };
    await onSaveCitations([...citations, added]);
    setNewDoi('');
    setNewTitle('');
    setNewYear('');
    setNewMarker(`[${citations.length + 2}]`);
    setShowAddForm(false);
  };

  const handleRemove = async (id: string) => {
    await onSaveCitations(citations.filter((c) => c.id !== id));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-neutral-600 dark:text-[#a1a1a1] tabular-nums">
          <span className="font-semibold text-neutral-950 dark:text-white">{counts.verified}</span> {t('of', 'dari')}{' '}
          <span className="font-semibold text-neutral-950 dark:text-white">{counts.all}</span>{' '}
          {t('verified against Crossref, OpenAlex & arXiv', 'terverifikasi di Crossref, OpenAlex & arXiv')}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('Add Ref', 'Tambah Ref')}</span>
          </button>
          <button
            type="button"
            disabled={isAuditing || citations.length === 0}
            onClick={handleAudit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] disabled:opacity-50 rounded-[6px] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
            <span>
              {isAuditing
                ? t('Auditing Registries...', 'Mengaudit Registri...')
                : t('Run Live Registry Audit', 'Jalankan Audit Registri')}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
        {(
          [
            { id: 'all', label: `${t('All', 'Semua')} (${counts.all})` },
            { id: 'verified', label: `${t('Verified', 'Sah')} (${counts.verified})` },
            { id: 'mismatch', label: `${t('Mismatch', 'Tidak Cocok')} (${counts.mismatch})` },
            { id: 'not_found', label: `${t('Not Found', 'Tidak Ditemukan')} (${counts.not_found})` },
            { id: 'retracted', label: `${t('Retracted', 'Dicabut')} (${counts.retracted})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
              filter === tab.id
                ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddCitation}
          className="p-3.5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[8px] space-y-2.5"
        >
          <div className="text-xs font-semibold text-neutral-900 dark:text-white">
            {t('Add Reference for Verification', 'Tambah Referensi untuk Verifikasi')}
          </div>
          <div className="grid grid-cols-4 gap-2">
            <input
              type="text"
              placeholder="[4]"
              value={newMarker}
              onChange={(e) => setNewMarker(e.target.value)}
              className="col-span-1 text-xs font-mono px-2.5 py-1.5 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px]"
            />
            <input
              type="text"
              placeholder={t('DOI (e.g. 10.1038/sdata.2016.18)', 'DOI (mis. 10.1038/sdata.2016.18)')}
              value={newDoi}
              onChange={(e) => setNewDoi(e.target.value)}
              className="col-span-2 text-xs font-mono px-2.5 py-1.5 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px]"
            />
            <input
              type="text"
              placeholder={t('Year', 'Tahun')}
              value={newYear}
              onChange={(e) => setNewYear(e.target.value)}
              className="col-span-1 text-xs font-mono px-2.5 py-1.5 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px]"
            />
          </div>
          <input
            type="text"
            placeholder={t('Claimed paper title', 'Judul makalah yang dikutip')}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="w-full text-xs px-2.5 py-1.5 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-2.5 py-1 text-xs text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white cursor-pointer"
            >
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px] cursor-pointer"
            >
              {t('Save Reference', 'Simpan Referensi')}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="p-6 text-center border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/50 dark:bg-[#0a0a0a]">
          <p className="text-xs text-neutral-600 dark:text-[#a1a1a1]">
            {citations.length === 0
              ? t(
                  'No references were extracted from this manuscript yet. Add a reference manually to verify it.',
                  'Belum ada referensi yang diekstrak dari naskah ini. Tambahkan referensi secara manual untuk diverifikasi.',
                )
              : t(
                  'No references match this filter. Try switching to All or run a live registry audit.',
                  'Tidak ada referensi yang cocok dengan filter ini. Pilih Semua atau jalankan audit registri.',
                )}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-[#262626] border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-white dark:bg-[#0a0a0a]">
          {filtered.map((cit) => {
            const isHighlighted =
              Boolean(highlightedMarker) && cit.inline_marker === highlightedMarker;
            return (
              <div
                key={cit.id}
                className={`p-4 transition-colors ${
                  isHighlighted
                    ? 'bg-[#e6fbf2] dark:bg-[#091f16]'
                    : 'hover:bg-neutral-50 dark:hover:bg-[#171717]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                      {cit.inline_marker || 'Ref'}
                    </span>
                    <CitationStatusLabel status={cit.status} />
                    {cit.registry_source && (
                      <span className="text-xs text-neutral-500 dark:text-[#737373]">· {cit.registry_source}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(cit.id)}
                    title={t('Remove citation', 'Hapus sitasi')}
                    className="p-1 text-neutral-400 dark:text-[#737373] hover:text-red-700 dark:hover:text-[#ff6467] transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-1.5 text-sm font-medium text-neutral-950 dark:text-[#e5e5e5] leading-snug">
                  {cit.parsed_title || cit.matched_title || cit.raw_text}
                </div>

                {(cit.doi || cit.arxiv_id) && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-600 dark:text-[#a1a1a1]">
                    <span className="truncate">{cit.doi ? `DOI: ${cit.doi}` : `arXiv: ${cit.arxiv_id}`}</span>
                    {cit.doi && /^10\.\d{4,9}\//.test(cit.doi) && (
                      <a
                        href={`https://doi.org/${encodeURI(cit.doi)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#008a52] dark:text-[#00dc82] hover:underline shrink-0"
                      >
                        <span>{t('Resolve', 'Buka DOI')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <a
                      href={`https://garuda.kemdiktisaintek.go.id/documents?q=${encodeURIComponent(
                        (cit.doi || cit.parsed_title || cit.raw_text).slice(0, 120),
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-neutral-500 dark:text-[#a1a1a1] hover:text-[#008a52] dark:hover:text-[#00dc82] hover:underline shrink-0"
                    >
                      <span>GARUDA</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {cit.matched_journal && !/^arXiv:/i.test(cit.matched_journal) && (
                      <a
                        href={`https://sinta.kemdiktisaintek.go.id/journals?q=${encodeURIComponent(
                          cit.matched_journal.slice(0, 120),
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-neutral-500 dark:text-[#a1a1a1] hover:text-[#008a52] dark:hover:text-[#00dc82] hover:underline shrink-0"
                      >
                        <span>SINTA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {cit.claim_excerpt && (
                  <div className="mt-2.5 text-xs text-neutral-600 dark:text-[#d4d4d4] bg-neutral-50 dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px] px-3 py-2">
                    <span className="font-semibold text-neutral-800 dark:text-white">
                      {t('Supporting claim in draft:', 'Klaim terkait dalam draf:')}{' '}
                    </span>
                    “{cit.claim_excerpt}”
                  </div>
                )}

                {cit.matched_title && cit.status === 'mismatch' && (
                  <div className="mt-2 text-xs text-amber-900 dark:text-[#fdc700] bg-amber-50 dark:bg-[#241f09] border border-amber-200 dark:border-[#594b0e] rounded-[6px] px-3 py-2">
                    <span className="font-semibold">{t('Registry record:', 'Catatan registri:')} </span>
                    {cit.matched_title} ({cit.matched_year || 'n.d.'})
                  </div>
                )}

                {cit.verification_notes && (
                  <p className="mt-2 text-xs text-neutral-600 dark:text-[#a1a1a1] leading-relaxed">
                    {cit.verification_notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
