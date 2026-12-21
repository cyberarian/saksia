import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Globe, RefreshCw, Search } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type {
  DocumentDetail,
  DocumentIndonesiaAuditReport,
  IndonesiaEcosystemStatus,
  IndonesianJournalMatch,
  IndonesianLookupResult,
  OjsVerificationResult,
} from '../../types/provenance';

interface IndonesiaTabProps {
  doc: DocumentDetail;
}

const ISSN_INPUT_RE = /^(?:\d{4}-\d{3}[\dX]|\d{7}[\dX])$/i;

const JournalCard: React.FC<{ match: IndonesianJournalMatch; t: (en: string, id: string) => string }> = ({
  match,
  t,
}) => {
  const sourceLabel = (match.sources && match.sources.length > 0 ? match.sources : [match.source]).join(' + ');
  return (
    <div className="p-3 bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px] space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-neutral-950 dark:text-white leading-snug">
            {match.title}
          </div>
          {(match.publisher || match.countryCode) && (
            <div className="text-[11px] text-neutral-500 dark:text-[#a1a1a1] truncate mt-0.5">
              {[match.publisher, match.countryCode].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded-[4px] border border-neutral-200 dark:border-[#262626] bg-neutral-50 dark:bg-[#0a0a0a] text-neutral-700 dark:text-[#d4d4d4] shrink-0">
          {sourceLabel}
          {match.isIndonesian ? ' · ID' : ''}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-neutral-600 dark:text-[#a1a1a1] tabular-nums">
        {match.issnList.length > 0 && <span>ISSN: {match.issnList.join(', ')}</span>}
        {match.isOpenAccess && (
          <span className="text-[#006b40] dark:text-[#00dc82]">Open Access</span>
        )}
        {match.isInDoaj && (
          <span className="text-[#006b40] dark:text-[#00dc82]">DOAJ</span>
        )}
        {match.license && <span>{match.license}</span>}
        {match.hasApc !== null && (
          <span>{match.hasApc ? 'APC' : t('No APC', 'Tanpa APC')}</span>
        )}
        {match.worksCount !== null && (
          <span>
            {match.worksCount.toLocaleString()} {t('works', 'karya')}
          </span>
        )}
        {match.citedByCount !== null && (
          <span>
            {match.citedByCount.toLocaleString()} {t('cited', 'sitasi')}
          </span>
        )}
      </div>

    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-medium">
      <a
        href={match.portalLinks.sinta}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
      >
        <span>SINTA</span>
        <ExternalLink className="w-3 h-3" />
      </a>
      <a
        href={match.portalLinks.garuda}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
      >
        <span>GARUDA</span>
        <ExternalLink className="w-3 h-3" />
      </a>
      <a
        href={match.portalLinks.arjuna}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white hover:underline"
      >
        <span>ARJUNA</span>
        <ExternalLink className="w-3 h-3" />
      </a>
      {match.homepageUrl && (
        <a
          href={match.homepageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white hover:underline"
        >
          <span>{t('Journal', 'Jurnal')}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  </div>
  );
};

export const IndonesiaTab: React.FC<IndonesiaTabProps> = ({ doc }) => {
  const { t } = useLanguage();
  const [status, setStatus] = useState<IndonesiaEcosystemStatus | null>(null);
  const [query, setQuery] = useState('');
  const [idOnly, setIdOnly] = useState(true);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<IndonesianLookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [auditLoading, setAuditLoading] = useState(false);
  const [report, setReport] = useState<DocumentIndonesiaAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [ojsUrl, setOjsUrl] = useState('');
  const [ojsLoading, setOjsLoading] = useState(false);
  const [ojsResult, setOjsResult] = useState<OjsVerificationResult | null>(null);
  const [ojsError, setOjsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/indonesia/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: IndonesiaEcosystemStatus | null) => {
        if (active && data) setStatus(data);
      })
      .catch(() => {
        // Leave status empty on network issue
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setReport(null);
    setAuditError(null);
  }, [doc.id]);

  const executeLookup = async (rawQuery: string, onlyIndonesian: boolean) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    setLookupLoading(true);
    setLookupError(null);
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
        setLookupError(data?.error || t('Lookup failed.', 'Pencarian gagal.'));
        return;
      }
      setLookupResult(data as IndonesianLookupResult);
    } catch {
      setLookupError(t('Unable to reach server lookup endpoint.', 'Tidak dapat menghubungi server.'));
    } finally {
      setLookupLoading(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeLookup(query, idOnly);
  };

  const handleRunDocumentAudit = async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/check-indonesia`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setAuditError(data?.error || t('Cross-check failed.', 'Pemeriksaan lintas registri gagal.'));
        return;
      }
      setReport(data.report as DocumentIndonesiaAuditReport);
    } catch {
      setAuditError(t('Unable to reach Indonesian ecosystem check.', 'Gagal menghubungi pemeriksaan ekosistem Indonesia.'));
    } finally {
      setAuditLoading(false);
    }
  };

  const handleVerifyOjs = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ojsUrl.trim();
    if (!trimmed) return;
    setOjsLoading(true);
    setOjsError(null);
    setOjsResult(null);
    try {
      const res = await fetch('/api/indonesia/verify-ojs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOjsError(data?.error || t('OJS verification failed.', 'Verifikasi OJS gagal.'));
        return;
      }
      setOjsResult(data.result as OjsVerificationResult);
    } catch {
      setOjsError(t('Unable to reach OJS verifier endpoint.', 'Tidak dapat menghubungi server verifikasi OJS.'));
    } finally {
      setOjsLoading(false);
    }
  };

  const verifiedJournalCount = new Set(
    doc.citations
      .map((c) => (c.matched_journal || '').trim().toLowerCase())
      .filter((j) => j && !j.startsWith('arxiv:')),
  ).size;

  const garudaDocUrl = `https://garuda.kemdiktisaintek.go.id/documents?q=${encodeURIComponent(doc.title.slice(0, 140))}`;
  const sintaDocUrl = `https://sinta.kemdiktisaintek.go.id/journals?q=${encodeURIComponent(doc.title.slice(0, 140))}`;
  const arjunaUrl = 'https://arjuna.kemdiktisaintek.go.id/';

  return (
    <div className="space-y-5">
      {/* Service Status Cards */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('Indonesian Journal Ecosystem', 'Ekosistem Jurnal Indonesia')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
              {t(
                'SINTA, ARJUNA & GARUDA connectors paired with live DOAJ, OpenAlex & Crossref verification',
                'Konektor SINTA, ARJUNA & GARUDA dengan verifikasi langsung DOAJ, OpenAlex & Crossref',
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(status?.services || [
            {
              key: 'sinta',
              label: 'SINTA',
              configured: false,
              mode: 'portal_link',
              portalUrl: 'https://sinta.kemdiktisaintek.go.id/journals',
              note: '',
            },
            {
              key: 'arjuna',
              label: 'ARJUNA',
              configured: false,
              mode: 'portal_link',
              portalUrl: arjunaUrl,
              note: '',
            },
            {
              key: 'garuda',
              label: 'GARUDA',
              configured: false,
              mode: 'portal_link',
              portalUrl: 'https://garuda.kemdiktisaintek.go.id/',
              note: '',
            },
          ]).map((svc) => (
            <a
              key={svc.key}
              href={svc.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 bg-neutral-50/50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] hover:border-neutral-300 dark:hover:border-[#404040] rounded-[8px] transition-colors block"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-neutral-950 dark:text-white">
                  {svc.label}
                </span>
                <ExternalLink className="w-3 h-3 text-neutral-400 dark:text-[#737373]" />
              </div>
              <div
                className={`text-[11px] mt-1 font-medium ${
                  svc.configured
                    ? 'text-[#006b40] dark:text-[#00dc82]'
                    : 'text-amber-700 dark:text-[#fdc700]'
                }`}
              >
                {svc.configured
                  ? t('API Connected', 'API Terhubung')
                  : t('Portal + Live Index', 'Portal + Indeks Aktif')}
              </div>
            </a>
          ))}
        </div>

        <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-[#737373]">
          {t(
            'SINTA, ARJUNA, and GARUDA restrict unauthenticated REST access. Live journal metadata is queried directly from DOAJ, OpenAlex, and Crossref Journals (no API key required), with direct links to official Kemdiktisaintek portals. Institutional API keys can be configured server-side via environment variables.',
            'SINTA, ARJUNA, dan GARUDA membatasi akses REST tanpa otorisasi. Metadata jurnal aktif diambil langsung dari DOAJ, OpenAlex, dan Crossref Journals (tanpa kunci API), dilengkapi tautan resmi portal Kemdiktisaintek. Kredensial API institusi dapat dikonfigurasi di server melalui variabel lingkungan.',
          )}
        </p>
      </div>

      {/* Interactive Live Journal Lookup */}
      <div className="pt-4 border-t border-neutral-200 dark:border-[#262626] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-neutral-950 dark:text-white">
            {t('Lookup Journal / ISSN / DOI', 'Cari Jurnal / ISSN / DOI')}
          </h4>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 dark:text-[#a1a1a1] cursor-pointer">
            <input
              type="checkbox"
              checked={idOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setIdOnly(next);
                if (lookupResult && query.trim()) {
                  void executeLookup(query, next);
                }
              }}
              className="accent-[#00dc82]"
            />
            <span>{t('Indonesia only (ID)', 'Khusus Indonesia (ID)')}</span>
          </label>
        </div>

        <form onSubmit={handleLookup} className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              'e.g. Jurnal Teknologi Informasi or 2502-471X',
              'mis. Jurnal Teknologi Informasi atau 2502-471X',
            )}
            className="flex-1 text-xs px-3 py-2 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
          />
          <button
            type="submit"
            disabled={lookupLoading || !query.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 rounded-[6px] cursor-pointer shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{lookupLoading ? t('Checking...', 'Mencari...') : t('Check', 'Cek')}</span>
          </button>
        </form>

        {lookupError && (
          <div className="text-xs text-red-700 dark:text-[#ff6467] bg-red-50 dark:bg-[#231010] border border-red-200 dark:border-[#5b1d1d] rounded-[6px] px-3 py-2">
            {lookupError}
          </div>
        )}

        {lookupResult && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium px-3 py-2 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
              <span className="text-neutral-500 dark:text-[#737373]">
                {t('Direct official portals:', 'Portal resmi langsung:')}
              </span>
              <a
                href={lookupResult.portalLinks.sintaJournals}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
              >
                <span>SINTA Journals</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={lookupResult.portalLinks.garudaDocuments}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
              >
                <span>GARUDA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={lookupResult.portalLinks.arjunaPortal}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:underline"
              >
                <span>ARJUNA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {lookupResult.institutionalResults
              .filter((r) => r.queried && r.records.length > 0)
              .map((inst) => (
                <div
                  key={inst.service}
                  className="p-3 bg-[#e6fbf2]/50 dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px] space-y-1.5"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#006b40] dark:text-[#75edae]">
                    {inst.service} API
                  </div>
                  {inst.records.map((rec, i) => (
                    <div key={`${rec.identifier}-${i}`} className="text-xs text-neutral-900 dark:text-[#e5e5e5]">
                      <span className="font-medium">{rec.title}</span>
                      {rec.accreditation && (
                        <span className="ml-2 font-mono text-[11px] text-[#006b40] dark:text-[#00dc82]">
                          [{rec.accreditation}]
                        </span>
                      )}
                      {rec.subtitle && (
                        <span className="text-neutral-500 dark:text-[#a1a1a1]"> · {rec.subtitle}</span>
                      )}
                    </div>
                  ))}
                </div>
              ))}

            {lookupResult.resolvedFromDoi && (
              <div className="px-3 py-2 text-[11px] bg-[#e6fbf2]/50 dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px] text-neutral-800 dark:text-[#d4d4d4] space-y-0.5">
                <div className="font-medium text-[#006b40] dark:text-[#75edae]">
                  {t('DOI resolved to journal:', 'DOI mengarah ke jurnal:')} {lookupResult.resolvedFromDoi.journalTitle || t('Unknown journal', 'Jurnal tidak dikenal')}
                </div>
                {lookupResult.resolvedFromDoi.issnList.length > 0 && (
                  <div className="font-mono text-[10px] text-neutral-600 dark:text-[#a1a1a1] tabular-nums">
                    ISSN: {lookupResult.resolvedFromDoi.issnList.join(', ')}
                  </div>
                )}
              </div>
            )}

            {(() => {
              const merged = lookupResult.mergedMatches ?? [
                ...lookupResult.doajMatches,
                ...lookupResult.openAlexMatches,
                ...(lookupResult.crossrefMatches ?? []),
              ];
              if (merged.length === 0) {
                return (
                  <div className="p-3 text-xs text-neutral-600 dark:text-[#a1a1a1] bg-neutral-50/50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                    {t(
                      'No matching journals returned by DOAJ, OpenAlex, or Crossref. Try toggling off "Indonesia only" or check the official SINTA/GARUDA links above.',
                      'Tidak ada jurnal cocok dari DOAJ, OpenAlex, atau Crossref. Coba nonaktifkan "Khusus Indonesia" atau cek tautan resmi SINTA/GARUDA di atas.',
                    )}
                  </div>
                );
              }
              const totalLabel =
                typeof lookupResult.totalCandidates === 'number' && lookupResult.totalCandidates > merged.length
                  ? t(
                      `Showing ${merged.length} of ${lookupResult.totalCandidates.toLocaleString()} matches (deduplicated & ranked across DOAJ, OpenAlex & Crossref)`,
                      `Menampilkan ${merged.length} dari ${lookupResult.totalCandidates.toLocaleString()} kecocokan (digabung & diurutkan dari DOAJ, OpenAlex & Crossref)`,
                    )
                  : t(
                      `${merged.length} matching journal(s) from DOAJ, OpenAlex & Crossref`,
                      `${merged.length} jurnal cocok dari DOAJ, OpenAlex & Crossref`,
                    );
              return (
                <div className="space-y-2">
                  <div className="text-[11px] text-neutral-500 dark:text-[#a1a1a1] tabular-nums">
                    {totalLabel}
                  </div>
                  <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                    {merged.map((m, idx) => (
                      <JournalCard key={`merged-${m.issnList.join('-')}-${m.title}-${idx}`} match={m} t={t} />
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Document Ecosystem Cross-Check */}
      <div className="pt-4 border-t border-neutral-200 dark:border-[#262626] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold text-neutral-950 dark:text-white">
              {t('Manuscript Ecosystem Cross-Check', 'Cek Lintas Ekosistem Naskah')}
            </h4>
            <p className="text-[11px] text-neutral-500 dark:text-[#a1a1a1] tabular-nums">
              {t(
                `${verifiedJournalCount} cited journal(s) available from citation audit`,
                `${verifiedJournalCount} jurnal terdeteksi dari audit sitasi`,
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={auditLoading}
            onClick={handleRunDocumentAudit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] disabled:opacity-50 rounded-[6px] cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
            <span>
              {auditLoading
                ? t('Checking...', 'Memeriksa...')
                : t('Run Ecosystem Check', 'Jalankan Cek Ekosistem')}
            </span>
          </button>
        </div>

        {/* Always-available Manuscript & Author Quick Links */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium px-3 py-2 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
          <span className="text-neutral-500 dark:text-[#737373]">
            {t('Check this manuscript:', 'Cek naskah ini:')}
          </span>
          <a
            href={garudaDocUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
          >
            <span>GARUDA</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={sintaDocUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
          >
            <span>SINTA</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={arjunaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:underline"
          >
            <span>ARJUNA</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {auditError && (
          <div className="text-xs text-red-700 dark:text-[#ff6467] bg-red-50 dark:bg-[#231010] border border-red-200 dark:border-[#5b1d1d] rounded-[6px] px-3 py-2">
            {auditError}
          </div>
        )}

        {report && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                <div className="text-[11px] text-neutral-500 dark:text-[#737373]">
                  {t('Checked', 'Dicek')}
                </div>
                <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                  {report.summary.journalsChecked}
                </div>
              </div>
              <div className="p-2.5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                <div className="text-[11px] text-neutral-500 dark:text-[#737373]">
                  {t('ID Journals', 'Jurnal RI')}
                </div>
                <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                  {report.summary.indonesianJournals}
                </div>
              </div>
              <div className="p-2.5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                <div className="text-[11px] text-neutral-500 dark:text-[#737373]">
                  DOAJ
                </div>
                <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                  {report.summary.doajIndexed}
                </div>
              </div>
              <div className="p-2.5 bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                <div className="text-[11px] text-neutral-500 dark:text-[#737373]">
                  Open Access
                </div>
                <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
                  {report.summary.openAccessJournals}
                </div>
              </div>
            </div>

            {report.authorLinks.length > 0 && (
              <div className="p-3 bg-neutral-50/50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px] space-y-1.5">
                <div className="text-[11px] font-semibold text-neutral-700 dark:text-[#d4d4d4]">
                  {t('Verify Authors on SINTA', 'Verifikasi Penulis di SINTA')}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {report.authorLinks.map((a, idx) => (
                    <a
                      key={`${a.name}-${idx}`}
                      href={a.sintaAuthorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#008a52] dark:text-[#00dc82] hover:underline"
                    >
                      <span>{a.name}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {report.journalChecks.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
                {t(
                  'No resolved journal names yet. Run the Live Registry Audit in the Citations tab first to populate journal names.',
                  'Belum ada nama jurnal terverifikasi. Jalankan Audit Registri di tab Sitasi terlebih dahulu.',
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {report.journalChecks.map((jc) => (
                  <div
                    key={jc.journalQuery}
                    className="p-3 bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-950 dark:text-white leading-snug">
                          {jc.journalQuery}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-500 dark:text-[#737373]">
                          {jc.citationMarkers.join(', ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono">
                        {(jc.openAlexMatch?.isIndonesian || jc.doajMatch?.isIndonesian) && (
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#e6fbf2] dark:bg-[#091f16] text-[#006b40] dark:text-[#75edae] border border-[#9be9c6] dark:border-[#083e28]">
                            ID
                          </span>
                        )}
                        {(jc.doajMatch || jc.openAlexMatch?.isInDoaj) && (
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#e6fbf2] dark:bg-[#091f16] text-[#006b40] dark:text-[#75edae] border border-[#9be9c6] dark:border-[#083e28]">
                            DOAJ
                          </span>
                        )}
                      </div>
                    </div>

                    {jc.openAlexMatch && (
                      <div className="text-[11px] text-neutral-600 dark:text-[#a1a1a1] font-mono tabular-nums">
                        {jc.openAlexMatch.issnList.length > 0 && `ISSN ${jc.openAlexMatch.issnList[0]} · `}
                        {jc.openAlexMatch.worksCount !== null &&
                          `${jc.openAlexMatch.worksCount.toLocaleString()} ${t('works', 'karya')}`}
                        {jc.openAlexMatch.isOpenAccess && ' · OA'}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
                      <a
                        href={jc.portalLinks.sinta}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
                      >
                        <span>SINTA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={jc.portalLinks.garuda}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
                      >
                        <span>GARUDA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={jc.portalLinks.arjuna}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:underline"
                      >
                        <span>ARJUNA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* OJS 3.x & OAI-PMH v2.0 GARUDA Readiness Verifier */}
      <div className="pt-4 border-t border-neutral-200 dark:border-[#262626] space-y-3">
        <div>
          <h4 className="text-xs font-semibold text-neutral-950 dark:text-white flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#008a52] dark:text-[#00dc82]" />
            <span>{t('OJS 3.x & OAI-PMH v2.0 Verifier', 'Verifikator OJS 3.x & OAI-PMH v2.0')}</span>
          </h4>
          <p className="text-[11px] text-neutral-500 dark:text-[#a1a1a1] mt-0.5">
            {t(
              'Check any Indonesian OJS journal, article page, or /oai endpoint for GARUDA harvesting readiness and citation_* metadata.',
              'Periksa URL jurnal OJS Indonesia, halaman artikel, atau endpoint /oai untuk kesiapan panen GARUDA dan metadata citation_*.',
            )}
          </p>
        </div>

        <form onSubmit={handleVerifyOjs} className="flex gap-2">
          <input
            type="text"
            value={ojsUrl}
            onChange={(e) => setOjsUrl(e.target.value)}
            placeholder={t(
              'e.g. https://journal.ugm.ac.id/jkn/oai',
              'mis. https://journal.ugm.ac.id/jkn/oai',
            )}
            className="flex-1 text-xs font-mono px-3 py-2 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
          />
          <button
            type="submit"
            disabled={ojsLoading || !ojsUrl.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 rounded-[6px] cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${ojsLoading ? 'animate-spin' : ''}`} />
            <span>{ojsLoading ? t('Checking...', 'Memeriksa...') : t('Verify OJS', 'Verifikasi OJS')}</span>
          </button>
        </form>

        {ojsError && (
          <div className="text-xs text-red-700 dark:text-[#ff6467] bg-red-50 dark:bg-[#231010] border border-red-200 dark:border-[#5b1d1d] rounded-[6px] px-3 py-2">
            {ojsError}
          </div>
        )}

        {ojsResult && (
          <div className="p-3.5 bg-neutral-50/50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[8px] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-950 dark:text-white truncate">
                  {ojsResult.oai.repositoryName || ojsResult.metadata.journalTitle || ojsResult.metadata.title || ojsResult.normalizedUrl}
                </div>
                <div className="text-[11px] font-mono text-neutral-500 dark:text-[#737373] truncate">
                  {ojsResult.mode === 'oai_pmh' ? 'OAI-PMH v2.0' : `HTTP ${ojsResult.httpStatus || '—'}`}
                  {ojsResult.oai.earliestDatestamp ? ` · since ${ojsResult.oai.earliestDatestamp.slice(0, 10)}` : ''}
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-[4px] border shrink-0 ${
                  ojsResult.oai.garudaReady
                    ? 'bg-[#e6fbf2] dark:bg-[#091f16] text-[#006b40] dark:text-[#00dc82] border-[#9be9c6] dark:border-[#083e28]'
                    : 'bg-amber-50 dark:bg-[#241f09] text-amber-800 dark:text-[#fdc700] border-amber-200 dark:border-[#594b0e]'
                }`}
              >
                {ojsResult.oai.garudaReady
                  ? t('GARUDA-Ready', 'Siap GARUDA')
                  : t('Review Needed', 'Perlu Tinjauan')}
              </span>
            </div>

            {ojsResult.checks.length > 0 && (
              <div className="divide-y divide-neutral-200 dark:divide-[#262626] border border-neutral-200 dark:border-[#262626] rounded-[6px] bg-white dark:bg-[#111111]">
                {ojsResult.checks.map((chk) => (
                  <div key={chk.id} className="px-3 py-2 flex items-start gap-2 text-xs">
                    {chk.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82] shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-[#fdc700] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium text-neutral-950 dark:text-[#e5e5e5]">{chk.label}</div>
                      <div className="text-[11px] text-neutral-500 dark:text-[#a1a1a1] break-all">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(ojsResult.metadata.journalTitle || ojsResult.metadata.doi || ojsResult.metadata.issn || ojsResult.metadata.authors.length > 0) && (
              <div className="p-2.5 bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px] space-y-1 text-[11px] font-mono text-neutral-600 dark:text-[#a1a1a1]">
                {ojsResult.metadata.title && (
                  <div className="font-sans text-xs font-medium text-neutral-900 dark:text-white">
                    {ojsResult.metadata.title}
                  </div>
                )}
                {ojsResult.metadata.authors.length > 0 && (
                  <div className="font-sans text-neutral-600 dark:text-[#d4d4d4]">
                    {ojsResult.metadata.authors.slice(0, 6).join(', ')}
                  </div>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  {ojsResult.metadata.journalTitle && <span>{ojsResult.metadata.journalTitle}</span>}
                  {ojsResult.metadata.issn && <span>ISSN: {ojsResult.metadata.issn}</span>}
                  {ojsResult.metadata.doi && <span>DOI: {ojsResult.metadata.doi}</span>}
                  {ojsResult.metadata.publicationDate && <span>{ojsResult.metadata.publicationDate}</span>}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
              <a
                href={ojsResult.portalLinks.sinta}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
              >
                <span>SINTA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={ojsResult.portalLinks.garuda}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#008a52] dark:text-[#00dc82] hover:underline"
              >
                <span>GARUDA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={ojsResult.portalLinks.arjuna}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:underline"
              >
                <span>ARJUNA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              {ojsResult.metadata.pdfUrl && /^https?:\/\//i.test(ojsResult.metadata.pdfUrl) && (
                <a
                  href={ojsResult.metadata.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-neutral-600 dark:text-[#a1a1a1] hover:underline"
                >
                  <span>PDF</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
