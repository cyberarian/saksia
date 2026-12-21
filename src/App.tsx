import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpenCheck, Check, Copy, FileCode2, ShieldCheck } from 'lucide-react';
import { useLanguage } from './i18n/LanguageContext';
import { AboutView } from './components/AboutView';
import { ArchiveLedgerView } from './components/ArchiveLedgerView';
import { DocumentReaderPane } from './components/DocumentReaderPane';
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
  const [heroCodeTab, setHeroCodeTab] = useState<'manifest' | 'api'>('manifest');
  const [copiedCmd, setCopiedCmd] = useState(false);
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
        `Created v${data.document.version} linked via prov:wasRevisionOf.`,
        `Versi v${data.document.version} dibuat dan ditautkan melalui prov:wasRevisionOf.`,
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
        'Ed25519 manifest signed and SHA-256 digest sealed.',
        'Manifes Ed25519 ditandatangani dan digest SHA-256 disegel.',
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

  const manifestSnippet = `{
  "@context": "https://w3id.org/ro/crate/1.1/context",
  "conformsTo": "https://w3id.org/ro/crate/1.1",
  "trustLayers": {
    "authorship": ["ORCID", "ROR", "CRediT-14"],
    "aiDisclosure": ["ICMJE", "COPE", "GAIDeT"],
    "citations": ["Crossref", "OpenAlex", "arXiv"],
    "integrity": "Ed25519 + SHA-256"
  },
  "prov:wasRevisionOf": "urn:saksia:revision-lineage"
}`;

  const apiSnippet = `# No API keys required for citation cross-checking
POST /api/documents/ingest
POST /api/documents/:id/verify-citations
POST /api/documents/:id/sign
GET  /api/documents/:id/verify-signature
GET  /api/documents/:id/export-crate

# Live public scholarly lookups
GET  /api/lookup/orcid/:orcid
GET  /api/lookup/ror?q=institution`;

  const copyCommand = async () => {
    await navigator.clipboard.writeText('POST /api/documents/:id/verify-citations');
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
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
            { id: 'ledger', label: t('Archive Ledger', 'Buku Arsip') },
            { id: 'verify', label: t('Public Verify', 'Verifikasi Publik') },
            { id: 'standards', label: t('Standards', 'Standar') },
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
              {activeView === 'workbench' && t('Provenance Workbench', 'Meja Kerja Provenans')}
              {activeView === 'ledger' && t('Archive Ledger (FTS5)', 'Buku Arsip (FTS5)')}
              {activeView === 'verify' && t('Public Verification Certificate', 'Sertifikat Verifikasi Publik')}
              {activeView === 'standards' && t('Open Standards & Brand', 'Standar Terbuka & Identitas')}
              {activeView === 'about' && t('About & Maintainer', 'Tentang & Pengelola')}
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
                {/* Nuxt-inspired Two-Column Hero: Display Headline + Code Window */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                  <div className="lg:col-span-7 space-y-6">
                    <div className="text-xs font-mono font-medium text-[#008a52] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px] inline-block px-2.5 py-1">
                      {t('W3C PROV-O · RO-Crate 1.1 · Ed25519', 'W3C PROV-O · RO-Crate 1.1 · Ed25519')}
                    </div>

                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-medium leading-[1.06] tracking-[-0.025em] text-neutral-950 dark:text-white">
                      <span className="block">
                        {t('Verify Every Claim.', 'Verifikasi Setiap Klaim.')}
                      </span>
                      <span className="block text-[#00a663] dark:text-[#00dc82]">
                        {t('Seal Every Source.', 'Segel Setiap Sumber.')}
                      </span>
                    </h1>

                    <p className="text-base lg:text-lg text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-xl">
                      {t(
                        'Upload a PDF, DOCX, Markdown, HTML, or JATS XML manuscript to cross-check citations across Crossref, OpenAlex, and arXiv—with zero API keys—record CRediT roles and AI disclosures, and sign tamper-evident manifests.',
                        'Unggah naskah PDF, DOCX, Markdown, HTML, atau JATS XML untuk memeriksa silang sitasi di Crossref, OpenAlex, dan arXiv—tanpa kunci API—mencatat peran CRediT dan delegasi AI, serta menyegel manifes anti-manipulasi.',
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
                        <span>{t('Explore Standards', 'Lihat Standar')}</span>
                      </button>
                    </div>

                    {/* Nuxt-style Command Bar */}
                    <div className="inline-flex items-center gap-3 max-w-full px-3.5 py-2 bg-neutral-50 dark:bg-[#111111] border border-neutral-300 dark:border-[#404040] rounded-[6px]">
                      <span className="font-mono text-xs text-neutral-400 dark:text-[#737373] select-none">$</span>
                      <code className="font-mono text-xs text-neutral-800 dark:text-[#e5e5e5] truncate">
                        POST /api/documents/:id/verify-citations
                      </code>
                      <button
                        type="button"
                        onClick={copyCommand}
                        aria-label={t('Copy endpoint', 'Salin endpoint')}
                        className="p-1 text-neutral-500 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white rounded-[4px] cursor-pointer shrink-0"
                      >
                        {copiedCmd ? (
                          <Check className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Hero Code Window */}
                  <div className="lg:col-span-5">
                    <div className="bg-[#111111] border border-[#262626] rounded-[12px] overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-[#262626] bg-[#0f0f0f] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setHeroCodeTab('manifest')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-[6px] transition-colors cursor-pointer ${
                              heroCodeTab === 'manifest'
                                ? 'bg-[#171717] text-white border border-[#404040]'
                                : 'text-[#a1a1a1] border border-transparent hover:text-white'
                            }`}
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-[#00dc82]" />
                            <span>ro-crate-metadata.json</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setHeroCodeTab('api')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-[6px] transition-colors cursor-pointer ${
                              heroCodeTab === 'api'
                                ? 'bg-[#171717] text-white border border-[#404040]'
                                : 'text-[#a1a1a1] border border-transparent hover:text-white'
                            }`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-[#00dc82]" />
                            <span>endpoints</span>
                          </button>
                        </div>
                      </div>
                      <pre className="p-5 text-[12.5px] font-mono leading-[1.65] text-[#e5e5e5] overflow-x-auto">
                        {heroCodeTab === 'manifest' ? manifestSnippet : apiSnippet}
                      </pre>
                    </div>
                  </div>
                </div>

                {/* 4-Column Hairline Feature Grid */}
                <div className="border-t border-neutral-200 dark:border-[#262626] pt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[
                    {
                      index: '01',
                      title: t('CRediT & ORCID', 'CRediT & ORCID'),
                      desc: t(
                        '14-role authorship attribution verified against public ORCID and ROR registries.',
                        'Atribusi 14 peran penulis yang terverifikasi melalui registri publik ORCID dan ROR.',
                      ),
                    },
                    {
                      index: '02',
                      title: t('AI Delegation Log', 'Log Delegasi AI'),
                      desc: t(
                        'ICMJE, COPE, GAIDeT, and DIKTI/BRIN disclosure statements generated in EN & ID.',
                        'Pernyataan pengungkapan ICMJE, COPE, GAIDeT, dan DIKTI/BRIN dalam EN & ID.',
                      ),
                    },
                    {
                      index: '03',
                      title: t('Live Citation Audit', 'Audit Sitasi Langsung'),
                      desc: t(
                        'Real-time verification via Crossref, OpenAlex, and arXiv with zero API keys needed.',
                        'Verifikasi langsung ke Crossref, OpenAlex, dan arXiv tanpa perlu kunci API.',
                      ),
                    },
                    {
                      index: '04',
                      title: t('Ed25519 RO-Crate', 'RO-Crate Ed25519'),
                      desc: t(
                        'SHA-256 tamper detection, prov:wasRevisionOf lineage, and printable ZIP exports.',
                        'Deteksi manipulasi SHA-256, silsilah revisi, dan ekspor ZIP arsip mandiri.',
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
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span>W3C PROV-O · RO-Crate 1.1</span>
            <span aria-hidden="true">·</span>
            <span>ORCID / ROR / CRediT</span>
            <span aria-hidden="true">·</span>
            <span>Ed25519 + SHA-256</span>
          </div>
        </div>
      </footer>

      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onIngested={async (docId, meta) => {
          await fetchDocumentList();
          setSelectedDocId(docId);
          setActiveView('workbench');
          setInspectorTab('citations');
          showNotice(
            t(
              `Manuscript ingested via ${meta.engine}${
                meta.redactions > 0 ? ` (${meta.redactions} PII items redacted)` : ''
              }.`,
              `Naskah diproses melalui ${meta.engine}${
                meta.redactions > 0 ? ` (${meta.redactions} butir PII disensor)` : ''
              }.`,
            ),
          );
        }}
      />
    </div>
  );
}
