import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type {
  AiDisclosureRecord,
  CitationRecord,
  ContributorRecord,
  DocumentDetail,
  DocumentStatus,
} from '../types/provenance';
import { DocumentStatusLabel } from './StatusIndicator';
import { AuthorshipAiTab } from './inspector/AuthorshipAiTab';
import { CitationsTab } from './inspector/CitationsTab';
import { IndonesiaTab } from './inspector/IndonesiaTab';
import { ManifestSignTab } from './inspector/ManifestSignTab';
import { TrustBadgeTab } from './inspector/TrustBadgeTab';

export type InspectorTab = 'citations' | 'authorship' | 'indonesia' | 'manifest' | 'badge';

interface ProvenanceInspectorPaneProps {
  doc: DocumentDetail;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  highlightedMarker: string | null;
  onRunCitationAudit: () => Promise<void>;
  onSaveCitations: (citations: CitationRecord[]) => Promise<void>;
  onSaveContributors: (contributors: ContributorRecord[]) => Promise<void>;
  onSaveAiDisclosures: (disclosures: AiDisclosureRecord[]) => Promise<void>;
  onSignManifest: (signedBy: string) => Promise<void>;
  onUpdateStatus: (status: DocumentStatus, reason: string) => Promise<void>;
  onVerifySignature: () => Promise<void>;
  onSelectDocument: (docId: string) => void;
  onOpenPublicVerify: () => void;
}

export const ProvenanceInspectorPane: React.FC<ProvenanceInspectorPaneProps> = ({
  doc,
  activeTab,
  onTabChange,
  highlightedMarker,
  onRunCitationAudit,
  onSaveCitations,
  onSaveContributors,
  onSaveAiDisclosures,
  onSignManifest,
  onUpdateStatus,
  onVerifySignature,
  onSelectDocument,
  onOpenPublicVerify,
}) => {
  const { t } = useLanguage();
  const { pds_breakdown: pds } = doc;

  const tabs: Array<{ id: InspectorTab; label: string }> = [
    { id: 'citations', label: `${t('Citations', 'Sitasi')} (${doc.citations.length})` },
    { id: 'authorship', label: t('Authorship & AI', 'Penulis & AI') },
    { id: 'indonesia', label: t('SINTA / Garuda', 'SINTA / Garuda') },
    { id: 'manifest', label: t('Manifest & Sign', 'Manifes & Segel') },
    { id: 'badge', label: t('Trust Badge', 'Lencana Kepercayaan') },
  ];

  return (
    <aside className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[8px] flex flex-col min-w-0">
      {/* Provenance Density Score (PDS) Summary Header */}
      <div className="p-5 border-b border-neutral-200 dark:border-[#262626] space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-neutral-500 dark:text-[#a1a1a1]">
              {t('Provenance Density Score (4-Layer Audit)', 'Skor Kepadatan Provenans (Audit 4-Lapis)')}
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-mono text-3xl font-semibold text-neutral-950 dark:text-white tabular-nums">
                {pds.totalScore}
              </span>
              <span className="font-mono text-sm text-neutral-500 dark:text-[#737373] tabular-nums">/ 100</span>
            </div>
          </div>
          <div className="text-right">
            <DocumentStatusLabel status={doc.status} />
            {doc.status_reason && (
              <div className="text-[11px] text-neutral-500 dark:text-[#737373] mt-1 max-w-[210px] truncate" title={doc.status_reason}>
                {doc.status_reason}
              </div>
            )}
          </div>
        </div>

        {/* 4 Transparent Sub-Scores */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-neutral-200 dark:border-[#262626] text-xs">
          <div>
            <div className="text-neutral-500 dark:text-[#a1a1a1]">{t('Citations', 'Sitasi')}</div>
            <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
              {pds.citationScore}/{pds.citationMax}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-[#737373] tabular-nums">
              {pds.verifiedCitations}/{pds.totalCitations} {t('verified', 'terverifikasi')}
            </div>
          </div>
          <div>
            <div className="text-neutral-500 dark:text-[#a1a1a1]">CRediT / ORCID</div>
            <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
              {pds.authorshipScore}/{pds.authorshipMax}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-[#737373] tabular-nums">
              {pds.contributorsWithOrcid}/{pds.totalContributors} ORCID
            </div>
          </div>
          <div>
            <div className="text-neutral-500 dark:text-[#a1a1a1]">{t('AI Delegation', 'Delegasi AI')}</div>
            <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
              {pds.aiDisclosureScore}/{pds.aiDisclosureMax}
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-[#737373]">
              {pds.hasAiDisclosure ? t('Logged', 'Tercatat') : t('Missing', 'Belum Ada')}
            </div>
          </div>
          <div>
            <div className="text-neutral-500 dark:text-[#a1a1a1]">{t('Signature', 'Tanda Tangan')}</div>
            <div className="font-mono font-semibold text-neutral-950 dark:text-white tabular-nums mt-0.5">
              {pds.cryptographicScore}/{pds.cryptographicMax}
            </div>
            <div
              className={`text-[11px] ${
                pds.hasValidSignature
                  ? 'text-[#006b40] dark:text-[#00dc82]'
                  : doc.signature_check.provenanceChanged
                    ? 'text-amber-700 dark:text-[#fdc700]'
                    : doc.signature_check.tampered
                      ? 'text-red-700 dark:text-[#ff6467]'
                      : 'text-neutral-500 dark:text-[#737373]'
              }`}
            >
              {pds.hasValidSignature
                ? t('Ed25519 Valid', 'Ed25519 Sah')
                : doc.signature_check.provenanceChanged
                  ? t('Needs Re-Sign', 'Perlu Segel Ulang')
                  : doc.signature_check.tampered
                    ? t('Tampered', 'Dimanipulasi')
                    : t('Unsigned', 'Belum Disegel')}
            </div>
          </div>
        </div>
      </div>

      {/* Inspector Segmented Navigation */}
      <div className="px-5 py-2.5 border-b border-neutral-200 dark:border-[#262626] bg-neutral-50/70 dark:bg-[#0f0f0f]">
        <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px] overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                    : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="p-5 overflow-y-auto flex-1">
        {activeTab === 'citations' && (
          <CitationsTab
            docId={doc.id}
            citations={doc.citations}
            highlightedMarker={highlightedMarker}
            onRunAudit={onRunCitationAudit}
            onSaveCitations={onSaveCitations}
          />
        )}
        {activeTab === 'authorship' && (
          <AuthorshipAiTab
            docId={doc.id}
            contributors={doc.contributors}
            aiDisclosures={doc.ai_disclosures}
            onSaveContributors={onSaveContributors}
            onSaveAiDisclosures={onSaveAiDisclosures}
          />
        )}
        {activeTab === 'indonesia' && <IndonesiaTab doc={doc} />}
        {activeTab === 'manifest' && (
          <ManifestSignTab
            doc={doc}
            onSignManifest={onSignManifest}
            onUpdateStatus={onUpdateStatus}
            onVerifySignature={onVerifySignature}
            onSelectDocument={onSelectDocument}
          />
        )}
        {activeTab === 'badge' && (
          <TrustBadgeTab doc={doc} onOpenPublicVerify={onOpenPublicVerify} />
        )}
      </div>
    </aside>
  );
};
