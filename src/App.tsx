import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpenCheck } from 'lucide-react';
import { useLanguage } from './i18n/LanguageContext';
import { AboutView } from './components/AboutView';
import { ArchiveLedgerView } from './components/ArchiveLedgerView';
import { DocumentReaderPane } from './components/DocumentReaderPane';
import { HeroEditorialPanel, QuickJournalChecker } from './components/HeroEditorialPanel';
import { LanguageToggle } from './components/LanguageToggle';
import { ThemeToggle } from './components/ThemeToggle';
import {
  ProvenanceInspectorPane,
  type InspectorTab,
} from './components/ProvenanceInspectorPane';
import { PublicVerifyView } from './components/PublicVerifyView';
import { StandardsView } from './components/StandardsView';
import { TopBar, type AppView } from './components/TopBar';
import { UploadModal } from './components/UploadModal';
import type {
  AiDisclosureRecord,
  CitationRecord,
  ContributorRecord,
  DocumentDetail,
  DocumentStatus,
  DocumentSummary,
} from './types/provenance';

function parseVerifyPath(): string | null {
  const match = window.location.pathname.match(/^\/verify\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function parseInitialView(verifyId: string | null): AppView {
  if (verifyId) return 'verify';
  if (window.location.pathname === '/about') return 'about';
  return 'workbench';
}

export default function App() {
  const { t } = useLanguage();
  const initialVerifyId = parseVerifyPath();
  const [activeView, setActiveView] = useState<AppView>(() =>
    parseInitialView(initialVerifyId),
  );
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>(initialVerifyId || '');
  const [activeDoc, setActiveDoc] = useState<DocumentDetail | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(Boolean(initialVerifyId));
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('citations');
  const [highlightedMarker, setHighlightedMarker] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailReqSeqRef = useRef(0);

  const showNotice = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setNotice({ kind, text });
    setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const fetchDocumentList = useCallback(async () => {
    const res = await fetch('/api/documents');
    if (!res.ok) return [];
    const data = (await res.json()) as { documents?: DocumentSummary[] };
    const list = data.documents || [];
    setDocuments(list);
    return list;
  }, []);

  const fetchDocumentDetail = useCallback(async (docId: string) => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const reqSeq = ++detailReqSeqRef.current;

    setIsLoadingDoc(true);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
        signal: controller.signal,
      });
      if (reqSeq !== detailReqSeqRef.current) return;
      if (!res.ok) {
        setActiveDoc(null);
        return;
      }
      const data = (await res.json()) as { document?: DocumentDetail };
      if (reqSeq !== detailReqSeqRef.current) return;
      setActiveDoc(data.document || null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      if (reqSeq === detailReqSeqRef.current) {
        setIsLoadingDoc(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchDocumentList().then((list) => {
      if (!active || initialVerifyId) return;
      if (list.length > 0) {
        setSelectedDocId((curr) => (curr && list.some((d) => d.id === curr) ? curr : list[0].id));
      } else {
        setSelectedDocId('');
        setActiveDoc(null);
        setIsLoadingDoc(false);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchDocumentList, initialVerifyId]);

  useEffect(() => {
    if (selectedDocId) {
      fetchDocumentDetail(selectedDocId);
    } else {
      detailAbortRef.current?.abort();
      setActiveDoc(null);
      setIsLoadingDoc(false);
    }
    return () => {
      detailAbortRef.current?.abort();
    };
  }, [selectedDocId, fetchDocumentDetail]);

  useEffect(() => {
    const onPopState = () => {
      const vid = parseVerifyPath();
      if (vid) {
        setSelectedDocId(vid);
        setActiveView('verify');
      } else if (window.location.pathname === '/about') {
        setActiveView('about');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (view: AppView, docId?: string) => {
    if (docId) setSelectedDocId(docId);
    setActiveView(view);
    if (view === 'verify') {
      const targetId = docId || selectedDocId;
      window.history.pushState({}, '', `/verify/${encodeURIComponent(targetId)}`);
    } else if (view === 'about') {
      window.history.pushState({}, '', '/about');
    } else if (
      window.location.pathname.startsWith('/verify/') ||
      window.location.pathname === '/about'
    ) {
      window.history.pushState({}, '', '/');
    }
  };

  const handleSelectMarker = (marker: string) => {
    setHighlightedMarker(marker);
    setInspectorTab('citations');
  };

  const handleMutationResponse = (
    res: Response,
    data: { document?: DocumentDetail; error?: string; code?: string },
    fallbackError: string,
  ): DocumentDetail | null => {
    if (res.status === 409 && data.document) {
      setActiveDoc(data.document);
      fetchDocumentList();
      showNotice(
        t(
          'This manuscript was updated by another user. Reloaded the latest version — please review and reapply your change.',
          'Naskah ini baru saja diperbarui pengguna lain. Versi terbaru telah dimuat — silakan periksa lalu ulangi perubahan Anda.',
        ),
        'error',
      );
      return null;
    }
    if (!res.ok || !data.document) {
      showNotice(data.error || fallbackError, 'error');
      return null;
    }
    setActiveDoc(data.document);
    fetchDocumentList();
    return data.document;
  };

  const handleSaveSource = async (updates: {
    title: string;
    abstract: string;
    contentText: string;
  }) => {
    if (!activeDoc) return;
    const res = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updates, expectedRevisionSeq: activeDoc.revision_seq }),
    });
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Failed to update source', 'Gagal memperbarui sumber'),
    );
    if (!updated) return;
    showNotice(
      updated.signature_check.tampered
        ? t(
            'Manuscript updated — SHA-256 digest changed (post-signing modification detected).',
            'Naskah diperbarui — digest SHA-256 berubah (modifikasi pasca-penandatanganan terdeteksi).',
          )
        : t('Manuscript source saved.', 'Sumber naskah disimpan.'),
    );
  };

  const handleCreateRevision = async (reason: string) => {
    if (!activeDoc) return;
    const res = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}/revise`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, expectedRevisionSeq: activeDoc.revision_seq }),
    });
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    if (res.status === 409 && data.document) {
      handleMutationResponse(res, data, '');
      return;
    }
    if (!res.ok || !data.document) {
      showNotice(data.error || t('Failed to create revision', 'Gagal membuat revisi'), 'error');
      return;
    }
    await fetchDocumentList();
    setSelectedDocId(data.document.id);
    setActiveDoc(data.document);
    showNotice(
      t(
        `Created draft v${data.document.version} linked to the previous version.`,
        `Draf v${data.document.version} dibuat dan ditautkan ke versi sebelumnya.`,
      ),
    );
  };

  const handleRunCitationAudit = async () => {
    if (!activeDoc) return;
    const res = await fetch(
      `/api/documents/${encodeURIComponent(activeDoc.id)}/verify-citations`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedRevisionSeq: activeDoc.revision_seq }),
      },
    );
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Citation audit failed', 'Audit sitasi gagal'),
    );
    if (!updated) return;
    showNotice(
      t(
        'Live citation audit completed across Crossref, OpenAlex, and arXiv.',
        'Audit sitasi langsung selesai pada Crossref, OpenAlex, dan arXiv.',
      ),
    );
  };

  const handleSaveCitations = async (citations: CitationRecord[]) => {
    if (!activeDoc) return;
    const res = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}/citations`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ citations, expectedRevisionSeq: activeDoc.revision_seq }),
    });
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Failed to save citations', 'Gagal menyimpan sitasi'),
    );
    if (!updated) return;
    showNotice(t('Reference list updated.', 'Daftar referensi diperbarui.'));
  };

  const handleSaveContributors = async (contributors: ContributorRecord[]) => {
    if (!activeDoc) return;
    const res = await fetch(
      `/api/documents/${encodeURIComponent(activeDoc.id)}/contributors`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contributors, expectedRevisionSeq: activeDoc.revision_seq }),
      },
    );
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Failed to save contributors', 'Gagal menyimpan kontributor'),
    );
    if (!updated) return;
    showNotice(t('CRediT authorship roles saved.', 'Peran kepenulisan CRediT disimpan.'));
  };

  const handleSaveAiDisclosures = async (disclosures: AiDisclosureRecord[]) => {
    if (!activeDoc) return;
    const res = await fetch(
      `/api/documents/${encodeURIComponent(activeDoc.id)}/ai-disclosures`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disclosures, expectedRevisionSeq: activeDoc.revision_seq }),
      },
    );
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Failed to save AI delegation log', 'Gagal menyimpan log delegasi AI'),
    );
    if (!updated) return;
    showNotice(t('AI delegation disclosure updated.', 'Pengungkapan delegasi AI diperbarui.'));
  };

  const handleSignManifest = async (signedBy: string) => {
    if (!activeDoc) return;
    const res = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedBy, expectedRevisionSeq: activeDoc.revision_seq }),
    });
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Signing failed', 'Penyegelan gagal'),
    );
    if (!updated) return;
    showNotice(
      t(
        'Approval seal applied and document snapshot locked.',
        'Segel persetujuan dipasang dan cuplikan dokumen dikunci.',
      ),
    );
  };

  const handleUpdateStatus = async (status: DocumentStatus, reason: string) => {
    if (!activeDoc) return;
    const res = await fetch(`/api/documents/${encodeURIComponent(activeDoc.id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason, expectedRevisionSeq: activeDoc.revision_seq }),
    });
    const data = (await res.json()) as { document?: DocumentDetail; error?: string; code?: string };
    const updated = handleMutationResponse(
      res,
      data,
      t('Status update failed', 'Pembaruan status gagal'),
    );
    if (!updated) return;
    showNotice(
      t(
        `Live publication status updated to ${status.toUpperCase()}.`,
        `Status publikasi langsung diperbarui menjadi ${status.toUpperCase()}.`,
      ),
    );
  };

  const handleVerifySignature = async () => {
    if (!activeDoc) return;
    await fetchDocumentDetail(activeDoc.id);
    showNotice(
      t(
        'Cryptographic signature verification refreshed.',
        'Verifikasi tanda tangan kriptografis diperbarui.',
      ),
    );
  };

  const handleIngested = async (
    docId: string,
    meta: { engine: string; redactions: number },
  ) => {
    await fetchDocumentList();
    setSelectedDocId(docId);
    setActiveView('workbench');
    setInspectorTab('citations');
    showNotice(
      t(
        `Manuscript ready for review${
          meta.redactions > 0 ? ` (${meta.redactions} personal details hidden before reading)` : ''
        }.`,
        `Naskah siap ditinjau${
          meta.redactions > 0 ? ` (${meta.redactions} data pribadi disembunyikan sebelum diproses)` : ''
        }.`,
      ),
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0a0a0a] text-[#171717] dark:text-[#e5e5e5]">
      <TopBar
        activeView={activeView}
        onNavigate={(v) => navigateTo(v)}
        onOpenUpload={() => setUploadOpen(true)}
      />

      {/* Mobile Navigation Bar */}
      <div className="md:hidden bg-white dark:bg-[#0a0a0a] border-b border-neutral-200 dark:border-[#262626] px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'workbench', label: t('Workbench', 'Meja Kerja') },
            { id: 'ledger', label: t('Journal Archive', 'Arsip Jurnal') },
            { id: 'verify', label: t('Public Verify', 'Verifikasi Publik') },
            { id: 'standards', label: t('How It Works', 'Cara Kerja') },
            { id: 'about', label: t('About', 'Tentang') },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigateTo(item.id)}
            className={`px-3 py-1 text-xs font-medium rounded-[6px] whitespace-nowrap cursor-pointer ${
              activeView === item.id
                ? 'bg-[#171717] dark:bg-white text-white dark:text-[#171717]'
                : 'text-neutral-600 dark:text-[#a1a1a1] bg-neutral-100 dark:bg-[#171717] border border-transparent dark:border-[#262626]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Workspace Utility Strip with Theme & Bilingual Toggles */}
      <div className="border-b border-neutral-200 dark:border-[#262626] bg-neutral-50/80 dark:bg-[#0f0f0f] px-6 lg:px-8 py-2">
        <div className="max-w-[1376px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-neutral-500 dark:text-[#737373] truncate">
            <span className="font-medium text-neutral-900 dark:text-[#e5e5e5]">Saksia</span>
            <span aria-hidden="true" className="mx-1.5">/</span>
            <span className="text-neutral-600 dark:text-[#a1a1a1]">
              {activeView === 'workbench' && t('Editorial Review Desk', 'Meja Kerja Redaksi')}
              {activeView === 'ledger' && t('Journal Archive', 'Arsip Jurnal')}
              {activeView === 'verify' && t('Verification Certificate', 'Sertifikat Verifikasi')}
              {activeView === 'standards' && t('How It Works & Standards', 'Cara Kerja & Standar')}
              {activeView === 'about' && t('About Saksia', 'Tentang Saksia')}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </div>

      {notice && (
        <div className="max-w-[1376px] w-full mx-auto px-6 lg:px-8 pt-4">
          <div
            role="status"
            className={`px-4 py-2.5 text-xs font-medium rounded-[6px] border ${
              notice.kind === 'error'
                ? 'bg-red-50 dark:bg-[#231213] border-red-200 dark:border-[#5b2325] text-red-900 dark:text-[#ff9ea0]'
                : 'bg-[#e6fbf2] dark:bg-[#091f16] border-[#9be9c6] dark:border-[#083e28] text-[#006b40] dark:text-[#75edae]'
            }`}
          >
            {notice.text}
          </div>
        </div>
      )}

      <main className="flex-1 nuxt-hero-glow">
        {activeView === 'workbench' && (
          <div className="max-w-[1376px] mx-auto px-6 lg:px-8 py-8 space-y-6">
            {/* Workspace Document Switcher Bar */}
            {documents.length > 0 && (
              <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] px-5 py-3 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <label
                    htmlFor="doc-switcher"
                    className="text-xs font-medium text-neutral-500 dark:text-[#a1a1a1] whitespace-nowrap shrink-0"
                  >
                    {t('Active Manuscript', 'Naskah Aktif')}
                  </label>
                  <select
                    id="doc-switcher"
                    value={selectedDocId}
                    onChange={(e) => {
                      setHighlightedMarker(null);
                      setSelectedDocId(e.target.value);
                    }}
                    className="text-sm font-medium text-neutral-950 dark:text-white bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] rounded-[6px] px-3 py-1.5 max-w-xl w-full truncate focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
                  >
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        [v{d.version} · {d.status.toUpperCase()} · PDS {d.provenance_density_score}] {d.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateTo('verify')}
                    className="text-xs font-medium text-[#008a52] dark:text-[#00dc82] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    {t('View Public Certificate', 'Lihat Sertifikat Publik')}
                  </button>
                </div>
              </div>
            )}

            {isLoadingDoc ? (
              <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-12 text-center text-sm text-neutral-500 dark:text-[#a1a1a1]">
                {t('Loading manuscript and provenance manifest...', 'Memuat naskah dan manifes provenans...')}
              </div>
            ) : !activeDoc ? (
              <div className="py-10 lg:py-16 space-y-14">
                {/* Editorial Two-Column Hero: Plain-Language Mission + Direct Manuscript Dropzone */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                  <div className="lg:col-span-6 space-y-6">
                    <div className="text-xs font-medium text-[#008a52] dark:text-[#00dc82]">
                      {t(
                        'Editorial Integrity Check · SINTA · ARJUNA · GARUDA',
                        'Pemeriksaan Integritas Jurnal · SINTA · ARJUNA · GARUDA',
                      )}
                    </div>

                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-medium leading-[1.07] tracking-[-0.025em] text-neutral-950 dark:text-white text-balance">
                      <span className="block">
                        {t('Verify Every Claim.', 'Verifikasi Setiap Klaim.')}
                      </span>
                      <span className="block text-[#00a663] dark:text-[#00dc82]">
                        {t('Seal Every Source.', 'Segel Setiap Sumber.')}
                      </span>
                    </h1>

                    <p className="text-base lg:text-lg text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-xl">
                      {t(
                        'Upload your Word, PDF, or journal XML manuscript—we keep its original layout intact. Check references against Crossref and DOAJ, review author roles and AI disclosures, and download a shareable audit certificate.',
                        'Unggah naskah Word, PDF, atau XML jurnal—tata letak aslinya tetap terjaga. Periksa daftar pustaka di Crossref dan DOAJ, rapikan peran penulis serta pernyataan AI, lalu unduh sertifikat audit siap bagikan.',
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setUploadOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#171717] bg-[#00dc82] hover:bg-[#3ee89e] rounded-[6px] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>{t('Upload Manuscript', 'Unggah Naskah')}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('standards')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-neutral-900 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200/70 dark:hover:bg-[#222222] rounded-[6px] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <BookOpenCheck className="w-4 h-4" />
                        <span>{t('How It Works', 'Cara Kerja')}</span>
                      </button>
                    </div>

                    {/* Live Journal / ISSN Quick Checker */}
                    <div className="pt-2 space-y-2.5">
                      <QuickJournalChecker />
                      <p className="text-xs text-neutral-500 dark:text-[#737373]">
                        {t(
                          'No account or API key required · Unpublished drafts stay private · English & Bahasa Indonesia',
                          'Tanpa akun atau kunci API · Draf belum terbit tetap privat · Bahasa Indonesia & Inggris',
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Direct Manuscript Dropzone & Plain-Language Checklist */}
                  <div className="lg:col-span-6">
                    <HeroEditorialPanel onIngested={handleIngested} />
                  </div>
                </div>

                {/* 4-Column Hairline Feature Grid (Matches 45 + 25 + 15 + 15 Scoring) */}
                <div className="border-t border-neutral-200 dark:border-[#262626] pt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[
                    {
                      index: t('01. References · 45 pts', '01. Referensi · 45 poin'),
                      title: t('Citations & Journals', 'Sitasi & Jurnal'),
                      desc: t(
                        'Cross-checks cited papers in Crossref, OpenAlex, and arXiv, plus Indonesian journal checks via DOAJ, SINTA, ARJUNA, and GARUDA.',
                        'Memeriksa rujukan di Crossref, OpenAlex, dan arXiv, serta cek jurnal Indonesia melalui DOAJ, SINTA, ARJUNA, dan GARUDA.',
                      ),
                    },
                    {
                      index: t('02. Authors · 25 pts', '02. Penulis · 25 poin'),
                      title: t('Roles & ORCID Profiles', 'Peran & Profil ORCID'),
                      desc: t(
                        'Records each author’s contribution roles clearly and confirms ORCID author IDs and institutional affiliations.',
                        'Mencatat pembagian peran setiap penulis secara jelas serta mengonfirmasi ID ORCID dan afiliasi institusi.',
                      ),
                    },
                    {
                      index: t('03. Transparency · 15 pts', '03. Transparansi · 15 poin'),
                      title: t('AI Use Statements', 'Pernyataan Penggunaan AI'),
                      desc: t(
                        'Documents how AI tools assisted writing or editing and prepares ready-to-paste statements in English and Indonesian.',
                        'Mencatat bantuan alat AI dalam penulisan atau penyuntingan dan menyiapkan pernyataan siap tempel dalam EN & ID.',
                      ),
                    },
                    {
                      index: t('04. Trust · 15 pts', '04. Kepercayaan · 15 poin'),
                      title: t('Approval Seal & Archive', 'Segel & Paket Arsip'),
                      desc: t(
                        'Locks the approved version, tracks draft history, flags later edits, and exports a readable audit report with QR code.',
                        'Mengunci versi yang disetujui, melacak riwayat revisi, menandai perubahan, dan mengekspor laporan audit ber-QR.',
                      ),
                    },
                  ].map((item) => (
                    <div
                      key={item.index}
                      className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-5 space-y-2"
                    >
                      <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#00dc82] tabular-nums">
                        {item.index}
                      </div>
                      <h3 className="text-base font-semibold text-neutral-950 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-6">
                  <DocumentReaderPane
                    doc={activeDoc}
                    highlightedMarker={highlightedMarker}
                    onSelectCitationMarker={handleSelectMarker}
                    onSaveSource={handleSaveSource}
                    onCreateRevision={handleCreateRevision}
                  />
                </div>
                <div className="lg:col-span-6">
                  <ProvenanceInspectorPane
                    doc={activeDoc}
                    activeTab={inspectorTab}
                    onTabChange={setInspectorTab}
                    highlightedMarker={highlightedMarker}
                    onRunCitationAudit={handleRunCitationAudit}
                    onSaveCitations={handleSaveCitations}
                    onSaveContributors={handleSaveContributors}
                    onSaveAiDisclosures={handleSaveAiDisclosures}
                    onSignManifest={handleSignManifest}
                    onUpdateStatus={handleUpdateStatus}
                    onVerifySignature={handleVerifySignature}
                    onSelectDocument={(id) => setSelectedDocId(id)}
                    onOpenPublicVerify={() => navigateTo('verify')}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'ledger' && (
          <ArchiveLedgerView
            onOpenInWorkbench={(id) => navigateTo('workbench', id)}
            onOpenPublicVerify={(id) => navigateTo('verify', id)}
            onOpenUpload={() => setUploadOpen(true)}
            onDocumentsChanged={async () => {
              const list = await fetchDocumentList();
              if (!list.some((d) => d.id === selectedDocId)) {
                setSelectedDocId(list[0]?.id || '');
                if (list.length === 0) setActiveDoc(null);
              }
            }}
          />
        )}

        {activeView === 'verify' && (
          <PublicVerifyView
            doc={activeDoc}
            onBackToWorkbench={() => navigateTo('workbench')}
            onSelectDocument={(id) => {
              setSelectedDocId(id);
              window.history.pushState({}, '', `/verify/${encodeURIComponent(id)}`);
            }}
          />
        )}

        {activeView === 'standards' && <StandardsView />}

        {activeView === 'about' && (
          <AboutView
            onOpenWorkbench={() => navigateTo('workbench')}
            onOpenStandards={() => navigateTo('standards')}
          />
        )}
      </main>

      <footer className="border-t border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#0a0a0a] mt-12 py-6 px-6 lg:px-8">
        <div className="max-w-[1376px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-500 dark:text-[#737373]">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {t(
                'Saksia — Open-Standards Document Provenance & Citation Integrity',
                'Saksia — Provenans Dokumen & Integritas Sitasi Berbasis Standar Terbuka',
              )}
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigateTo('about')}
              className="text-neutral-700 dark:text-[#a1a1a1] hover:text-[#008a52] dark:hover:text-[#00dc82] hover:underline cursor-pointer"
            >
              {t('Maintained by Adnuri Mohamidi', 'Dikelola oleh Adnuri Mohamidi')}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-[#737373]">
            <span>{t('Open scholarly standards', 'Standar ilmiah terbuka')}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => navigateTo('standards')}
              className="hover:text-[#008a52] dark:hover:text-[#00dc82] hover:underline cursor-pointer"
            >
              {t('Technical Specs (For IT Teams)', 'Spesifikasi Teknis (Tim IT)')}
            </button>
          </div>
        </div>
      </footer>

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onIngested={handleIngested}
      />
    </div>
  );
}
