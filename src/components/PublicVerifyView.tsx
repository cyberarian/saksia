import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { DocumentDetail } from '../types/provenance';
import { CitationStatusLabel, DocumentStatusLabel } from './StatusIndicator';

interface PublicVerifyViewProps {
  doc: DocumentDetail | null;
  onBackToWorkbench: () => void;
  onSelectDocument: (docId: string) => void;
}

export const PublicVerifyView: React.FC<PublicVerifyViewProps> = ({
  doc,
  onBackToWorkbench,
  onSelectDocument,
}) => {
  const { t } = useLanguage();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!doc) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    fetch(`/api/documents/${encodeURIComponent(doc.id)}/qr`)
      .then((r) => r.json())
      .then((data: { dataUrl?: string }) => {
        if (active && data.dataUrl) setQrDataUrl(data.dataUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc?.id]);

  if (!doc) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-medium text-neutral-950 dark:text-white">
          {t('Verification Record Not Found', 'Catatan Verifikasi Tidak Ditemukan')}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-[#a1a1a1]">
          {t(
            'Select a document from the Workbench or Archive Ledger to inspect its public verification certificate.',
            'Pilih dokumen dari Meja Kerja atau Buku Arsip untuk melihat sertifikat verifikasi publiknya.',
          )}
        </p>
        <button
          type="button"
          onClick={onBackToWorkbench}
          className="px-4 py-2 text-sm font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] cursor-pointer"
        >
          {t('Return to Workbench', 'Kembali ke Meja Kerja')}
        </button>
      </div>
    );
  }

  const { pds_breakdown: pds, signature_check: sig } = doc;

  const renderStatusBanner = () => {
    if (sig.tampered) {
      const isMetadataDrift = Boolean(sig.provenanceChanged);
      return (
        <div
          className={`p-5 rounded-[8px] flex items-start gap-3 border ${
            isMetadataDrift
              ? 'bg-amber-50 dark:bg-[#241f09] border-amber-200 dark:border-[#594b0e]'
              : 'bg-red-50 dark:bg-[#231213] border-red-200 dark:border-[#5b2325]'
          }`}
        >
          <ShieldAlert
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              isMetadataDrift
                ? 'text-amber-600 dark:text-[#fdc700]'
                : 'text-red-600 dark:text-[#ff6467]'
            }`}
          />
          <div>
            <div
              className={`text-sm font-semibold ${
                isMetadataDrift
                  ? 'text-amber-900 dark:text-[#fdc700]'
                  : 'text-red-900 dark:text-[#ff9ea0]'
              }`}
            >
              {isMetadataDrift
                ? t(
                    'Re-Sign Required — Provenance Metadata Changed After Signing',
                    'Perlu Segel Ulang — Metadata Provenans Berubah Pasca-Penandatanganan',
                  )
                : t(
                    'Integrity Alert — Post-Signing Modification Detected',
                    'Peringatan Integritas — Perubahan Pasca-Penandatanganan Terdeteksi',
                  )}
            </div>
            <p
              className={`text-xs mt-1 ${
                isMetadataDrift
                  ? 'text-amber-800 dark:text-[#fdc700]/90'
                  : 'text-red-800 dark:text-[#ff9ea0]/90'
              }`}
            >
              {sig.reason}
            </p>
          </div>
        </div>
      );
    }

    if (doc.status === 'retracted') {
      return (
        <div className="p-5 bg-red-50 dark:bg-[#231213] border border-red-200 dark:border-[#5b2325] rounded-[8px] flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-600 dark:text-[#ff6467] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-red-900 dark:text-[#ff9ea0]">
              {t('Notice of Retraction', 'Pemberitahuan Pencabutan (Retraksi)')}
            </div>
            <p className="text-xs text-red-800 dark:text-[#ff9ea0]/90 mt-1">
              {doc.status_reason ||
                t(
                  'This document has been retracted by the issuing editorial authority.',
                  'Dokumen ini telah dicabut oleh otoritas redaksi penerbit.',
                )}
            </p>
          </div>
        </div>
      );
    }

    if (doc.status === 'updated' || doc.status === 'superseded') {
      return (
        <div className="p-5 bg-amber-50 dark:bg-[#241f09] border border-amber-200 dark:border-[#594b0e] rounded-[8px] flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-[#fdc700] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-amber-900 dark:text-[#fdc700]">
              {doc.status === 'updated'
                ? t('Updated / Corrected Record', 'Catatan Diperbarui / Dikoreksi')
                : t('Superseded Version', 'Versi Telah Digantikan')}
            </div>
            <p className="text-xs text-amber-800 dark:text-[#fdc700]/90 mt-1">
              {doc.status_reason ||
                t(
                  'A newer correction or revision exists in the provenance lineage.',
                  'Terdapat koreksi atau revisi yang lebih baru pada silsilah provenans.',
                )}
            </p>
          </div>
        </div>
      );
    }

    if (sig.isValid) {
      return (
        <div className="p-5 bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[8px] flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#00a663] dark:text-[#00dc82] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-[#006b40] dark:text-[#75edae]">
              {t(
                'Verified Provenance Snapshot — Active Record',
                'Cuplikan Provenans Terverifikasi — Catatan Aktif',
              )}
            </div>
            <p className="text-xs text-[#006b40]/90 dark:text-[#75edae]/90 mt-1">
              {sig.reason} {t('Signed by', 'Disegel oleh')} {doc.manifest?.signed_by}{' '}
              {doc.manifest ? new Date(doc.manifest.signed_at).toLocaleString() : ''}.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="p-5 bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-neutral-600 dark:text-[#a1a1a1] shrink-0 mt-0.5" />
        <div>
          <div className="text-sm font-semibold text-neutral-950 dark:text-white">
            {t('Draft — Not Sealed Yet', 'Draf — Belum Disegel')}
          </div>
          <p className="text-xs text-neutral-600 dark:text-[#a1a1a1] mt-1">
            {t(
              'An editor has not yet applied a digital approval seal to this version.',
              'Editor belum memasang segel persetujuan digital pada versi ini.',
            )}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToWorkbench}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('Back to Workbench', 'Kembali ke Meja Kerja')}</span>
        </button>

        <a
          href={`/api/documents/${encodeURIComponent(doc.id)}/export-crate`}
          download
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('Download Archive Package (.zip)', 'Unduh Paket Arsip (.zip)')}</span>
        </a>
      </div>

      {renderStatusBanner()}

      {/* Header Card */}
      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 lg:p-8 flex flex-col md:flex-row justify-between gap-6">
        <div className="space-y-3 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <DocumentStatusLabel status={doc.status} />
            <span className="text-xs font-mono text-neutral-500 dark:text-[#737373]">· v{doc.version}</span>
            <span className="text-xs font-mono text-neutral-500 dark:text-[#737373]">· ID {doc.id}</span>
          </div>
          <h1 className="font-display text-2xl lg:text-3xl font-medium text-neutral-950 dark:text-white leading-tight tracking-[-0.02em]">
            {doc.title}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-[#a1a1a1] leading-relaxed max-w-prose">
            {doc.abstract}
          </p>
          <div className="pt-2 text-xs font-mono text-neutral-500 dark:text-[#737373] break-all">
            SHA-256: {doc.sha256_hash}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-start md:items-end justify-between gap-4">
          <div className="text-left md:text-right">
            <div className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
              {t('Provenance Density', 'Kepadatan Provenans')}
            </div>
            <div className="font-mono text-4xl font-semibold text-neutral-950 dark:text-white tabular-nums">
              {pds.totalScore}
              <span className="text-base text-neutral-400 dark:text-[#737373] font-normal">/100</span>
            </div>
          </div>
          {qrDataUrl && (
            <div className="p-2 border border-neutral-200 dark:border-[#404040] rounded-[8px] bg-white">
              <img
                src={qrDataUrl}
                alt={t('Verification QR Code', 'Kode QR Verifikasi')}
                className="w-24 h-24 object-contain"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4-Layer Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-4">
          <div className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
            {t('01. Authorship (CRediT / ORCID)', '01. Kepenulisan (CRediT / ORCID)')}
          </div>
          <div className="font-mono text-xl font-semibold text-neutral-950 dark:text-white tabular-nums mt-1">
            {pds.authorshipScore}/{pds.authorshipMax}
          </div>
          <div className="text-xs text-neutral-600 dark:text-[#737373] mt-1 tabular-nums">
            {pds.contributorsWithCredit} {t('of', 'dari')} {pds.totalContributors}{' '}
            {t('with CRediT roles', 'dengan peran CRediT')}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-4">
          <div className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
            {t('02. AI Delegation (GAIDeT)', '02. Delegasi AI (GAIDeT)')}
          </div>
          <div className="font-mono text-xl font-semibold text-neutral-950 dark:text-white tabular-nums mt-1">
            {pds.aiDisclosureScore}/{pds.aiDisclosureMax}
          </div>
          <div className="text-xs text-neutral-600 dark:text-[#737373] mt-1">
            {doc.ai_disclosures.length}{' '}
            {t('structured disclosure entries', 'entri pengungkapan terstruktur')}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-4">
          <div className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
            {t('03. Citation Integrity', '03. Integritas Sitasi')}
          </div>
          <div className="font-mono text-xl font-semibold text-neutral-950 dark:text-white tabular-nums mt-1">
            {pds.citationScore}/{pds.citationMax}
          </div>
          <div className="text-xs text-neutral-600 dark:text-[#737373] mt-1 tabular-nums">
            {pds.verifiedCitations} {t('of', 'dari')} {pds.totalCitations}{' '}
            {t('registry-verified', 'terverifikasi registri')}
          </div>
        </div>
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-4">
          <div className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
            {t('04. Approval Seal', '04. Segel Persetujuan')}
          </div>
          <div className="font-mono text-xl font-semibold text-neutral-950 dark:text-white tabular-nums mt-1">
            {pds.cryptographicScore}/{pds.cryptographicMax}
          </div>
          <div className="text-xs text-neutral-600 dark:text-[#737373] mt-1">
            {sig.isValid
              ? t('Sealed & Unchanged', 'Tersegel & Utuh')
              : sig.provenanceChanged
                ? t('Details Changed — Re-Seal', 'Rincian Berubah — Segel Ulang')
                : sig.tampered
                  ? t('Changed After Sealing', 'Berubah Setelah Disegel')
                  : t('Not Sealed Yet', 'Belum Disegel')}
          </div>
        </div>
      </div>

      {/* Verified References */}
      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#262626]">
          <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">
            {t('Verified References', 'Referensi Terverifikasi')} ({doc.citations.length})
          </h2>
        </div>
        <div className="divide-y divide-neutral-200 dark:divide-[#262626]">
          {doc.citations.length === 0 ? (
            <div className="px-6 py-6 text-xs text-neutral-500 dark:text-[#a1a1a1]">
              {t(
                'No references have been extracted or added for this document yet.',
                'Belum ada referensi yang diekstrak atau ditambahkan untuk dokumen ini.',
              )}
            </div>
          ) : (
            doc.citations.map((cit) => (
              <div key={cit.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                      {cit.inline_marker}
                    </span>
                    <CitationStatusLabel status={cit.status} />
                    {cit.registry_source && (
                      <span className="text-xs text-neutral-500 dark:text-[#737373]">· {cit.registry_source}</span>
                    )}
                  </div>
                  <div className="text-sm font-medium text-neutral-950 dark:text-[#e5e5e5]">
                    {cit.parsed_title || cit.matched_title || cit.raw_text}
                  </div>
                  <div className="text-xs text-neutral-600 dark:text-[#a1a1a1]">{cit.verification_notes}</div>
                </div>
                {cit.doi && /^10\.\d{4,9}\//.test(cit.doi) && (
                  <a
                    href={`https://doi.org/${encodeURI(cit.doi)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-mono text-[#008a52] dark:text-[#00dc82] hover:underline shrink-0"
                  >
                    <span>{cit.doi}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Authorship & AI Disclosure */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-3">
          <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">
            {t('Contributors & CRediT Roles', 'Kontributor & Peran CRediT')}
          </h2>
          <div className="divide-y divide-neutral-200 dark:divide-[#262626]">
            {doc.contributors.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
                {t('No contributors recorded yet.', 'Belum ada kontributor yang dicatat.')}
              </p>
            ) : (
              doc.contributors.map((c) => (
                <div key={c.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="text-sm font-semibold text-neutral-950 dark:text-white">{c.name}</div>
                  <div className="text-xs text-neutral-500 dark:text-[#737373]">
                    {c.affiliation}
                    {c.orcid ? ` · ORCID ${c.orcid}` : ''}
                  </div>
                  <div className="text-xs text-neutral-700 dark:text-[#d4d4d4] mt-1">
                    {c.credit_roles.join(', ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-3">
          <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">
            {t('AI Delegation Log (ICMJE / COPE)', 'Log Delegasi AI (ICMJE / COPE)')}
          </h2>
          <div className="divide-y divide-neutral-200 dark:divide-[#262626]">
            {doc.ai_disclosures.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
                {t('No AI delegation entries logged yet.', 'Belum ada catatan delegasi AI.')}
              </p>
            ) : (
              doc.ai_disclosures.map((d) => (
                <div key={d.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                    {d.tool_name} {d.model_version ? `(${d.model_version})` : ''}
                  </div>
                  <div className="text-xs font-medium text-neutral-600 dark:text-[#a1a1a1]">
                    {d.delegation_category} · {d.gaidet_level}
                  </div>
                  <div className="text-xs text-neutral-600 dark:text-[#737373]">{d.scope_note}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Lineage */}
      {doc.lineage.length > 1 && (
        <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-6 space-y-3">
          <h2 className="font-display text-xl font-medium text-neutral-950 dark:text-white tracking-[-0.015em]">
            {t('Revision History', 'Riwayat Revisi')}
          </h2>
          <div className="divide-y divide-neutral-200 dark:divide-[#262626]">
            {doc.lineage.map((node) => (
              <div key={node.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-mono font-semibold text-neutral-950 dark:text-white mr-2">v{node.version}</span>
                  <DocumentStatusLabel status={node.status} />
                  <span className="text-neutral-600 dark:text-[#a1a1a1] ml-2">{node.status_reason || node.title}</span>
                </div>
                {node.id !== doc.id && (
                  <button
                    type="button"
                    onClick={() => onSelectDocument(node.id)}
                    className="text-[#008a52] dark:text-[#00dc82] font-medium hover:underline cursor-pointer"
                  >
                    {t(`View v${node.version}`, `Lihat v${node.version}`)}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
