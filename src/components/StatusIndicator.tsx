import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  GitBranch,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { CitationStatus, DocumentStatus } from '../types/provenance';

export const DocumentStatusLabel: React.FC<{ status: DocumentStatus }> = ({ status }) => {
  const { t } = useLanguage();
  switch (status) {
    case 'active':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#008a52] dark:text-[#00dc82] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Active & Verified', 'Aktif & Terverifikasi')}</span>
        </span>
      );
    case 'updated':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-[#fdc700] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Updated / Corrected', 'Diperbarui / Dikoreksi')}</span>
        </span>
      );
    case 'retracted':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-[#ff6467] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Retracted', 'Dicabut')}</span>
        </span>
      );
    case 'superseded':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 dark:text-[#a684ff] whitespace-nowrap">
          <GitBranch className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Superseded', 'Digantikan')}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-[#a1a1a1] whitespace-nowrap">
          <FileEdit className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Draft', 'Draf')}</span>
        </span>
      );
  }
};

export const CitationStatusLabel: React.FC<{ status: CitationStatus }> = ({ status }) => {
  const { t } = useLanguage();
  switch (status) {
    case 'verified':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#008a52] dark:text-[#00dc82] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Verified', 'Terverifikasi')}</span>
        </span>
      );
    case 'mismatch':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-[#fdc700] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Metadata Mismatch', 'Metadata Tidak Cocok')}</span>
        </span>
      );
    case 'retracted':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-[#ff6467] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Retracted', 'Dicabut')}</span>
        </span>
      );
    case 'not_found':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-[#ff6467] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Not Found', 'Tidak Ditemukan')}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-[#a1a1a1] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{t('Pending Audit', 'Menunggu Audit')}</span>
        </span>
      );
  }
};
