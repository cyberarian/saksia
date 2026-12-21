import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { DocumentDetail } from '../../types/provenance';
import { DocumentStatusLabel } from '../StatusIndicator';

interface TrustBadgeTabProps {
  doc: DocumentDetail;
  onOpenPublicVerify: () => void;
}

function escapeAttr(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const TrustBadgeTab: React.FC<TrustBadgeTabProps> = ({
  doc,
  onOpenPublicVerify,
}) => {
  const { t } = useLanguage();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [verifyUrl, setVerifyUrl] = useState<string>(
    `${window.location.origin}/verify/${encodeURIComponent(doc.id)}`,
  );
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/documents/${encodeURIComponent(doc.id)}/qr`)
      .then((r) => r.json())
      .then((data: { dataUrl?: string; verifyUrl?: string }) => {
        if (!active) return;
        if (data.dataUrl) setQrDataUrl(data.dataUrl);
        if (data.verifyUrl && /^https?:\/\//i.test(data.verifyUrl)) {
          setVerifyUrl(data.verifyUrl);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc.id]);

  const safeHref = escapeAttr(verifyUrl);
  const safeStatus = escapeAttr(doc.status.toUpperCase());
  const embedSnippet = `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:10px;padding:8px 14px;border:1px solid #262626;border-radius:6px;font-family:system-ui,sans-serif;text-decoration:none;color:#e5e5e5;background:#111111;">
  <strong style="font-size:13px;color:#00dc82;">Saksia Verified</strong>
  <span style="font-size:12px;color:#a1a1a1;">PDS ${doc.pds_breakdown.totalScore}/100 · ${safeStatus}</span>
</a>`;

  const copyEmbed = async () => {
    await navigator.clipboard.writeText(embedSnippet);
    setCopiedEmbed(true);
    setTimeout(() => setCopiedEmbed(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="p-5 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="space-y-2 min-w-0">
          <div className="text-xs font-medium text-neutral-500 dark:text-[#737373]">
            {t('Live Trust & Status Credential', 'Kredensial Kepercayaan & Status Langsung')}
          </div>
          <DocumentStatusLabel status={doc.status} />
          <div className="text-sm font-semibold text-neutral-950 dark:text-white leading-snug">
            {t('Provenance Density:', 'Kepadatan Provenans:')}{' '}
            <span className="font-mono tabular-nums">{doc.pds_breakdown.totalScore}/100</span>
          </div>
          <div className="text-xs font-mono text-neutral-500 dark:text-[#a1a1a1] break-all">{verifyUrl}</div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenPublicVerify}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] rounded-[6px] transition-colors cursor-pointer"
            >
              <span>{t('Open Public Verification View', 'Buka Halaman Verifikasi Publik')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {qrDataUrl ? (
          <div className="shrink-0 p-2 border border-neutral-200 dark:border-[#404040] rounded-[8px] bg-white text-center">
            <img
              src={qrDataUrl}
              alt={t('Verification QR Code', 'Kode QR Verifikasi')}
              className="w-32 h-32 object-contain"
            />
            <div className="text-[10px] font-mono text-neutral-500 mt-1">
              {t('PDF Stamp QR', 'Stempel QR PDF')}
            </div>
          </div>
        ) : null}
      </div>

      <div className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
            {t('Website Badge (For Journal Managers)', 'Lencana Situs Web (Untuk Pengelola Jurnal)')}
          </h3>
          <button
            type="button"
            onClick={copyEmbed}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] cursor-pointer"
          >
            {copiedEmbed ? <Check className="w-3.5 h-3.5 text-[#00a663] dark:text-[#00dc82]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedEmbed ? t('Copied Snippet', 'Tersalin') : t('Copy Embed Code', 'Salin Kode')}</span>
          </button>
        </div>
        <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
          {t(
            'Paste this code on the article landing page. The badge shows the score at copy time and links readers to the live certificate.',
            'Tempelkan kode ini di halaman artikel jurnal. Lencana menampilkan skor saat disalin dan membuka sertifikat langsung.',
          )}
        </p>
        <pre className="text-[11px] font-mono bg-[#111111] text-[#e5e5e5] border border-[#262626] p-3 rounded-[8px] overflow-x-auto">
          {embedSnippet}
        </pre>
      </div>
    </div>
  );
};
