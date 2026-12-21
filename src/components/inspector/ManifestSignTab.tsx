import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileKey2,
  GitBranch,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { DocumentDetail, DocumentStatus } from '../../types/provenance';
import { DocumentStatusLabel } from '../StatusIndicator';

interface ManifestSignTabProps {
  doc: DocumentDetail;
  onSignManifest: (signedBy: string) => Promise<void>;
  onUpdateStatus: (status: DocumentStatus, reason: string) => Promise<void>;
  onVerifySignature: () => Promise<void>;
  onSelectDocument: (docId: string) => void;
}

export const ManifestSignTab: React.FC<ManifestSignTabProps> = ({
  doc,
  onSignManifest,
  onUpdateStatus,
  onVerifySignature,
  onSelectDocument,
}) => {
  const { t } = useLanguage();
  const [signedBy, setSignedBy] = useState('Editorial Verification Board');
  const [isSigning, setIsSigning] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [govStatus, setGovStatus] = useState<DocumentStatus>(doc.status);
  const [govReason, setGovReason] = useState(doc.status_reason);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    setGovStatus(doc.status);
    setGovReason(doc.status_reason);
  }, [doc.id, doc.status, doc.status_reason]);

  const handleSign = async () => {
    setIsSigning(true);
    try {
      await onSignManifest(signedBy.trim() || 'Editorial Verification Board');
    } finally {
      setIsSigning(false);
    }
  };

  const handleVerify = async () => {
    setIsVerifying(true);
    try {
      await onVerifySignature();
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopyJson = async () => {
    if (!doc.manifest?.jsonld_manifest) return;
    await navigator.clipboard.writeText(doc.manifest.jsonld_manifest);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Cryptographic Status */}
      <div className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            {doc.signature_check.isValid ? (
              <CheckCircle2 className="w-4 h-4 text-[#00a663] dark:text-[#00dc82] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-[#fdc700] shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('Digital Approval Seal', 'Segel Persetujuan Digital')}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleVerify}
            disabled={isVerifying}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isVerifying ? 'animate-spin' : ''}`} />
            <span>{t('Re-verify', 'Verifikasi Ulang')}</span>
          </button>
        </div>

        <p
          className={`text-xs leading-relaxed ${
            doc.signature_check.tampered
              ? 'text-red-700 dark:text-[#ff6467] font-medium'
              : doc.signature_check.isValid
                ? 'text-[#008a52] dark:text-[#00dc82]'
                : 'text-neutral-600 dark:text-[#a1a1a1]'
          }`}
        >
          {doc.signature_check.reason}
        </p>

        <div className="space-y-1.5 text-[11px] font-mono bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px] p-3">
          <div className="flex justify-between gap-2">
            <span className="text-neutral-500 dark:text-[#737373]">{t('Current SHA-256:', 'SHA-256 Terkini:')}</span>
            <span className="text-neutral-950 dark:text-[#e5e5e5] truncate max-w-[260px]" title={doc.signature_check.currentHash}>
              {doc.signature_check.currentHash}
            </span>
          </div>
          {doc.signature_check.expectedHash && (
            <div className="flex justify-between gap-2">
              <span className="text-neutral-500 dark:text-[#737373]">{t('Signed SHA-256:', 'SHA-256 Tersegel:')}</span>
              <span className="text-neutral-950 dark:text-[#e5e5e5] truncate max-w-[260px]" title={doc.signature_check.expectedHash}>
                {doc.signature_check.expectedHash}
              </span>
            </div>
          )}
          {doc.manifest && (
            <>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500 dark:text-[#737373]">{t('Signed By:', 'Penandatangan:')}</span>
                <span className="text-neutral-950 dark:text-[#e5e5e5] truncate">{doc.manifest.signed_by}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500 dark:text-[#737373]">{t('Timestamp:', 'Stempel Waktu:')}</span>
                <span className="text-neutral-950 dark:text-[#e5e5e5] tabular-nums">
                  {new Date(doc.manifest.signed_at).toLocaleString()}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="pt-1 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={signedBy}
            onChange={(e) => setSignedBy(e.target.value)}
            placeholder={t('Signer Name / Authority', 'Nama Penandatangan / Otoritas')}
            className="flex-1 min-w-[180px] text-xs px-3 py-2 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
          />
          <button
            type="button"
            disabled={isSigning}
            onClick={handleSign}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] whitespace-nowrap cursor-pointer"
          >
            <FileKey2 className="w-3.5 h-3.5" />
            <span>
              {isSigning
                ? t('Sealing...', 'Menyegel...')
                : doc.manifest
                  ? t('Re-Seal Document', 'Segel Ulang Dokumen')
                  : t('Apply Approval Seal', 'Pasang Segel Persetujuan')}
            </span>
          </button>
        </div>
      </div>

      {/* Post-Publication Status Governance (Crossmark-style) */}
      <div className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
            {t('Post-Publication Status Governance', 'Tata Kelola Status Pasca-Publikasi')}
          </h3>
          <DocumentStatusLabel status={doc.status} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            value={govStatus}
            onChange={(e) => setGovStatus(e.target.value as DocumentStatus)}
            className="text-xs px-2.5 py-2 border border-neutral-300 dark:border-[#404040] rounded-[6px] bg-white dark:bg-[#111111] text-neutral-950 dark:text-white"
          >
            <option value="draft">{t('Draft', 'Draf')}</option>
            <option value="active">{t('Active & Verified', 'Aktif & Terverifikasi')}</option>
            <option value="updated">{t('Updated / Corrected', 'Diperbarui / Dikoreksi')}</option>
            <option value="retracted">{t('Retracted', 'Dicabut')}</option>
            <option value="superseded">{t('Superseded', 'Digantikan')}</option>
          </select>
          <input
            type="text"
            value={govReason}
            onChange={(e) => setGovReason(e.target.value)}
            placeholder={t('Editorial notice or retraction reason...', 'Catatan redaksi atau alasan pencabutan...')}
            className="sm:col-span-2 text-xs px-2.5 py-2 bg-white dark:bg-[#111111] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px]"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            disabled={isUpdatingStatus}
            onClick={async () => {
              setIsUpdatingStatus(true);
              try {
                await onUpdateStatus(govStatus, govReason);
              } finally {
                setIsUpdatingStatus(false);
              }
            }}
            className="px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] cursor-pointer"
          >
            {isUpdatingStatus ? t('Updating...', 'Memperbarui...') : t('Update Live Status', 'Perbarui Status')}
          </button>
        </div>
      </div>

      {/* Lineage (wasRevisionOf) */}
      {doc.lineage.length > 0 && (
        <div className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-2.5">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-neutral-500 dark:text-[#a1a1a1]" />
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('Revision History', 'Riwayat Revisi')}
            </h3>
          </div>
          <div className="divide-y divide-neutral-200 dark:divide-[#262626] border border-neutral-200 dark:border-[#262626] rounded-[6px] overflow-hidden">
            {doc.lineage.map((node) => {
              const isCurrent = node.id === doc.id;
              return (
                <div
                  key={node.id}
                  className={`px-3 py-2.5 flex items-center justify-between gap-3 text-xs ${
                    isCurrent
                      ? 'bg-[#e6fbf2] dark:bg-[#091f16]'
                      : 'bg-white dark:bg-[#111111]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-neutral-950 dark:text-white">v{node.version}</span>
                      <DocumentStatusLabel status={node.status} />
                      {isCurrent && (
                        <span className="text-neutral-500 dark:text-[#737373]">· {t('Current', 'Aktif')}</span>
                      )}
                    </div>
                    <div className="text-neutral-600 dark:text-[#a1a1a1] truncate mt-0.5">{node.status_reason || node.title}</div>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => onSelectDocument(node.id)}
                      className="text-xs font-medium text-[#008a52] dark:text-[#00dc82] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t(`Inspect v${node.version}`, `Periksa v${node.version}`)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RO-Crate / W3C PROV JSON-LD + Archival Download */}
      <div className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('Shareable Archive Package', 'Paket Arsip Siap Bagikan')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-[#737373]">
              {t(
                'Includes the original file, extracted text (Word/PDF), printable audit report with QR code, and archival records',
                'Berisi berkas asli, teks ekstrak (Word/PDF), laporan audit cetak ber-QR, dan catatan arsip standar',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/documents/${encodeURIComponent(doc.id)}/export-crate`}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Download Archive (.zip)', 'Unduh Arsip (.zip)')}</span>
            </a>
          </div>
        </div>

        {doc.manifest ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                aria-expanded={showRawJson}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white cursor-pointer"
              >
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showRawJson ? 'rotate-180' : ''}`} />
                <span>
                  {showRawJson
                    ? t('Hide technical record (JSON-LD)', 'Sembunyikan catatan teknis (JSON-LD)')
                    : t('Show technical record (For IT / Archivists)', 'Lihat catatan teknis (Tim IT / Arsiparis)')}
                </span>
              </button>
              {showRawJson && (
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#222222] rounded-[6px] cursor-pointer"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedJson ? t('Copied', 'Tersalin') : t('Copy JSON', 'Salin JSON')}</span>
                </button>
              )}
            </div>
            {showRawJson && (
              <pre className="text-[11px] font-mono leading-relaxed bg-[#111111] text-[#e5e5e5] border border-[#262626] p-3.5 rounded-[8px] overflow-x-auto max-h-64">
                {doc.manifest.jsonld_manifest}
              </pre>
            )}
          </div>
        ) : (
          <div className="p-4 text-xs text-neutral-600 dark:text-[#a1a1a1] bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
            {t(
              'Apply the approval seal above to lock this version before exporting a final archive package.',
              'Pasang segel persetujuan di atas untuk mengunci versi ini sebelum mengekspor paket arsip akhir.',
            )}
          </div>
        )}
      </div>
    </div>
  );
};
