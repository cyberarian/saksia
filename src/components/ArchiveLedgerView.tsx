import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, Search, Trash2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { DocumentStatus, DocumentSummary } from '../types/provenance';
import { DocumentStatusLabel } from './StatusIndicator';

interface ArchiveLedgerViewProps {
  onOpenInWorkbench: (docId: string) => void;
  onOpenPublicVerify: (docId: string) => void;
  onOpenUpload: () => void;
  onDocumentsChanged?: () => void | Promise<void>;
}

export const ArchiveLedgerView: React.FC<ArchiveLedgerViewProps> = ({
  onOpenInWorkbench,
  onOpenPublicVerify,
  onOpenUpload,
  onDocumentsChanged,
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  const loadDocs = async (q: string, st: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqSeq = ++reqSeqRef.current;

    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (st !== 'all') params.set('status', st);
      const res = await fetch(`/api/documents?${params.toString()}`, {
        signal: controller.signal,
      });
      if (reqSeq !== reqSeqRef.current) return;
      if (!res.ok) {
        setDocs([]);
        return;
      }
      const data = (await res.json()) as { documents?: DocumentSummary[] };
      if (reqSeq !== reqSeqRef.current) return;
      setDocs(data.documents || []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      if (reqSeq === reqSeqRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDocs(query, statusFilter);
    }, 180);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, statusFilter]);

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) {
      await loadDocs(query, statusFilter);
      await onDocumentsChanged?.();
    }
  };

  return (
    <div className="max-w-[1376px] mx-auto px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl lg:text-4xl font-medium tracking-[-0.025em] text-neutral-950 dark:text-white">
            {t('Institutional Provenance Ledger', 'Buku Besar Provenans Institusi')}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] mt-1.5">
            {t(
              'Full-text SQLite FTS5 archive of manuscripts, citation audits, and signed RO-Crate manifests',
              'Arsip pencarian teks penuh SQLite FTS5 untuk naskah, audit sitasi, dan manifes RO-Crate tersegel',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="px-4 py-2 text-sm font-medium text-[#171717] bg-[#00dc82] hover:bg-[#3ee89e] rounded-[6px] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {t('Upload New Manuscript', 'Unggah Naskah Baru')}
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-400 dark:text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search manuscripts, titles, or text (FTS5)...', 'Cari naskah, judul, atau isi teks (FTS5)...')}
            className="w-full text-sm pl-9 pr-3 py-2 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
          {(
            [
              { id: 'all', label: t('All', 'Semua') },
              { id: 'active', label: t('Active', 'Aktif') },
              { id: 'updated', label: t('Updated', 'Diperbarui') },
              { id: 'draft', label: t('Draft', 'Draf') },
              { id: 'retracted', label: t('Retracted', 'Dicabut') },
              { id: 'superseded', label: t('Superseded', 'Digantikan') },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st.id
                  ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                  : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-neutral-500 dark:text-[#a1a1a1]">
            {t('Loading provenance ledger...', 'Memuat buku besar provenans...')}
          </div>
        ) : docs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            {query.trim() || statusFilter !== 'all' ? (
              <>
                <p className="text-sm text-neutral-600 dark:text-[#a1a1a1]">
                  {t(
                    'No manuscripts match your current search or filter.',
                    'Tidak ada naskah yang sesuai dengan pencarian atau filter.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] rounded-[6px] hover:bg-neutral-50 dark:hover:bg-[#171717] cursor-pointer"
                >
                  {t('Reset Filters', 'Atur Ulang Filter')}
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-neutral-600 dark:text-[#a1a1a1]">
                  {t(
                    'The provenance ledger is currently empty. Upload your first manuscript to begin auditing.',
                    'Buku besar provenans masih kosong. Unggah naskah pertama Anda untuk memulai audit.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="px-4 py-2 text-xs font-medium text-[#171717] bg-white dark:bg-white border border-neutral-300 dark:border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-200 rounded-[6px] cursor-pointer"
                >
                  {t('Upload Manuscript', 'Unggah Naskah')}
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#262626] bg-neutral-50 dark:bg-[#0f0f0f] text-xs font-medium text-neutral-600 dark:text-[#a1a1a1]">
                  <th className="py-3 px-4">{t('Manuscript', 'Naskah')}</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">PDS</th>
                  <th className="py-3 px-4 text-right">{t('Citations', 'Sitasi')}</th>
                  <th className="py-3 px-4">{t('SHA-256 Digest', 'Digest SHA-256')}</th>
                  <th className="py-3 px-4 text-right">{t('Actions', 'Tindakan')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-[#262626] text-sm">
                {docs.map((d) => (
                  <tr key={d.id} className="hover:bg-neutral-50 dark:hover:bg-[#171717]/70 transition-colors">
                    <td className="py-3.5 px-4 max-w-md">
                      <button
                        type="button"
                        onClick={() => onOpenInWorkbench(d.id)}
                        className="font-medium text-neutral-950 dark:text-white hover:text-[#008a52] dark:hover:text-[#00dc82] text-left leading-snug cursor-pointer"
                      >
                        {d.title}
                      </button>
                      <div className="text-xs text-neutral-500 dark:text-[#737373] font-mono mt-0.5 tabular-nums">
                        v{d.version} · {d.source_filename} · {new Date(d.updated_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <DocumentStatusLabel status={d.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-neutral-950 dark:text-white tabular-nums">
                      {d.provenance_density_score}/100
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-neutral-700 dark:text-[#d4d4d4] tabular-nums">
                      {d.citation_counts
                        ? `${d.citation_counts.verified}/${d.citation_counts.total} ${t('verified', 'terverifikasi')}`
                        : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-neutral-500 dark:text-[#737373] tabular-nums">
                      {d.sha256_hash.slice(0, 12)}…
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenInWorkbench(d.id)}
                          className="px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] cursor-pointer"
                        >
                          {t('Workbench', 'Meja Kerja')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPublicVerify(d.id)}
                          title={t('Open Public Verification Certificate', 'Buka Sertifikat Verifikasi Publik')}
                          className="p-1.5 text-neutral-600 dark:text-[#a1a1a1] hover:text-[#008a52] dark:hover:text-[#00dc82] rounded-[6px] hover:bg-neutral-100 dark:hover:bg-[#171717] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={`/api/documents/${encodeURIComponent(d.id)}/export-crate`}
                          download
                          title={t('Export RO-Crate ZIP', 'Ekspor ZIP RO-Crate')}
                          className="p-1.5 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white rounded-[6px] hover:bg-neutral-100 dark:hover:bg-[#171717]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDelete(d.id)}
                          title={t('Delete document', 'Hapus dokumen')}
                          className="p-1.5 text-neutral-400 dark:text-[#737373] hover:text-red-700 dark:hover:text-[#ff6467] rounded-[6px] hover:bg-red-50 dark:hover:bg-[#231213] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
