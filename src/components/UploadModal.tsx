import React, { useState } from 'react';
import { FileUp, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { PrivacyMode } from '../types/provenance';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onIngested: (docId: string, meta: { engine: string; redactions: number }) => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onIngested,
}) => {
  const { t } = useLanguage();
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [filename, setFilename] = useState('manuscript_draft.md');
  const [mimeType, setMimeType] = useState('text/markdown');
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [rawText, setRawText] = useState('');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('local');
  const [runRegistryAudit, setRunRegistryAudit] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const loadSelectedFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(
        t(
          'File exceeds the 10 MB maximum upload limit.',
          'Ukuran berkas melebihi batas maksimum unggahan 10 MB.',
        ),
      );
      setBase64Data(undefined);
      return;
    }
    setError(null);
    setFilename(file.name);
    setMimeType(file.type || 'application/octet-stream');

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      const b64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      setBase64Data(b64);
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      e.target.value = '';
    }
    loadSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (inputMode === 'file' && !base64Data) {
      setError(
        t(
          'Please select a PDF, DOCX, Markdown, HTML, JATS XML, or TXT file.',
          'Silakan pilih berkas PDF, DOCX, Markdown, HTML, JATS XML, atau TXT.',
        ),
      );
      return;
    }
    if (inputMode === 'paste' && rawText.trim().length < 20) {
      setError(
        t(
          'Please paste at least 20 characters of manuscript text.',
          'Harap tempelkan minimal 20 karakter teks naskah.',
        ),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/documents/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename,
          mimeType,
          base64Data: inputMode === 'file' ? base64Data : undefined,
          rawText: inputMode === 'paste' ? rawText : undefined,
          privacyMode,
          runRegistryAudit,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (res.status === 404) {
          throw new Error(
            t(
              'Manuscript review requires the full Node.js server (server.ts). This static/serverless deployment does not include /api/documents/ingest.',
              'Pemeriksaan naskah memerlukan server Node.js penuh (server.ts). Deployment ini tidak menyediakan endpoint /api/documents/ingest.',
            ),
          );
        }
        if (res.status === 413) {
          throw new Error(
            t(
              'This file exceeds the server upload size limit. Please upload a smaller file.',
              'Ukuran berkas melebihi batas unggah server. Silakan unggah berkas yang lebih kecil.',
            ),
          );
        }
        throw new Error(
          t(
            `Server returned an unexpected response (HTTP ${res.status}).`,
            `Server mengembalikan respons yang tidak valid (HTTP ${res.status}).`,
          ),
        );
      }
      const data = (await res.json()) as {
        error?: string;
        document?: { id: string };
        extractionEngine?: string;
        piiRedactionCount?: number;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || t('Failed to ingest document', 'Gagal memproses naskah'));
      }
      onIngested(data.document.id, {
        engine: data.extractionEngine || privacyMode,
        redactions: data.piiRedactionCount || 0,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Ingestion failed', 'Ingesti gagal'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="bg-white dark:bg-[#111111] border border-neutral-200 dark:border-[#262626] rounded-[12px] w-full max-w-2xl shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#262626] flex items-center justify-between bg-neutral-50/70 dark:bg-[#0f0f0f]">
          <div>
            <h2 id="upload-modal-title" className="font-display text-lg font-medium text-neutral-950 dark:text-white">
              {t('Ingest Manuscript for Provenance Audit', 'Unggah Naskah untuk Audit Provenans')}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-[#a1a1a1] mt-0.5">
              {t(
                'Accepts Word (.docx), PDF, Journal XML, HTML, Markdown, and text (up to 10 MB)',
                'Menerima berkas Word (.docx), PDF, XML Jurnal, HTML, Markdown, dan teks (maks. 10 MB)',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close modal', 'Tutup jendela')}
            className="p-2 text-neutral-500 dark:text-[#a1a1a1] hover:text-neutral-950 dark:hover:text-white rounded-[6px] hover:bg-neutral-100 dark:hover:bg-[#171717] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="inline-flex p-1 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                  inputMode === 'file'
                    ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                    : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                {t('Upload File', 'Unggah Berkas')}
              </button>
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                  inputMode === 'paste'
                    ? 'bg-white dark:bg-[#171717] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040]'
                    : 'text-neutral-600 dark:text-[#a1a1a1] border border-transparent hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                {t('Paste Draft Text', 'Tempel Teks Draf')}
              </button>
            </div>
          </div>

          {inputMode === 'file' ? (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                loadSelectedFile(e.dataTransfer.files?.[0]);
              }}
              className={`block border border-dashed rounded-[8px] p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#00dc82] bg-[#e6fbf2] dark:bg-[#091f16]'
                  : 'border-neutral-300 dark:border-[#404040] hover:border-[#00a663] dark:hover:border-[#00dc82] bg-neutral-50/70 dark:bg-[#0a0a0a]'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.docx,.md,.markdown,.html,.htm,.xml,.txt"
                onChange={handleFileChange}
                className="sr-only"
              />
              <FileUp className="w-6 h-6 text-neutral-500 dark:text-[#a1a1a1] mx-auto mb-2" />
              <div className="text-sm font-medium text-neutral-950 dark:text-white">
                {base64Data
                  ? filename
                  : t(
                      'Drop or select PDF, DOCX, JATS XML, HTML, Markdown, or TXT',
                      'Seret atau pilih PDF, DOCX, JATS XML, HTML, Markdown, atau TXT',
                    )}
              </div>
              <div className="text-xs text-neutral-500 dark:text-[#737373] mt-1">
                {base64Data
                  ? t(`Ready to extract with layout preserved (${mimeType})`, `Siap diekstrak dengan tata letak terjaga (${mimeType})`)
                  : t(
                      'Preserves original file, columns, tables, figures, footnotes, and bibliography',
                      'Menjaga berkas asli, kolom, tabel, gambar, catatan kaki, dan daftar pustaka',
                    )}
              </div>
            </label>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="paste-filename" className="text-xs font-medium text-neutral-700 dark:text-[#d4d4d4]">
                  {t('Document Filename', 'Nama Berkas Dokumen')}
                </label>
                <input
                  id="paste-filename"
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="text-xs font-mono px-2.5 py-1 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white border border-neutral-300 dark:border-[#404040] rounded-[6px] w-56 focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
                />
              </div>
              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={t(
                  'Paste Markdown, JATS XML, or plain text manuscript including References...',
                  'Tempelkan teks Markdown, JATS XML, atau teks biasa beserta Daftar Pustaka...',
                )}
                className="w-full text-sm font-mono p-3 border border-neutral-300 dark:border-[#404040] rounded-[6px] bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]"
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-medium text-neutral-700 dark:text-[#d4d4d4]">
              {t('Privacy Setting', 'Pengaturan Privasi')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPrivacyMode('local')}
                className={`p-3.5 text-left border rounded-[8px] transition-colors cursor-pointer ${
                  privacyMode === 'local'
                    ? 'border-[#00a663] dark:border-[#083e28] bg-[#e6fbf2] dark:bg-[#091f16]'
                    : 'border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#0a0a0a] hover:border-neutral-300 dark:hover:border-[#404040]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-[#00a663] dark:text-[#00dc82] shrink-0" />
                  <span>{t('Private Local Check', 'Pemeriksaan Lokal Privat')}</span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-[#a1a1a1] mt-1">
                  {t(
                    'No external AI calls. Unpublished drafts stay strictly on this server.',
                    'Tanpa layanan AI eksternal. Draf belum terbit tetap berada di server ini.',
                  )}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPrivacyMode('gemini')}
                className={`p-3.5 text-left border rounded-[8px] transition-colors cursor-pointer ${
                  privacyMode === 'gemini'
                    ? 'border-[#00a663] dark:border-[#083e28] bg-[#e6fbf2] dark:bg-[#091f16]'
                    : 'border-neutral-200 dark:border-[#262626] bg-white dark:bg-[#0a0a0a] hover:border-neutral-300 dark:hover:border-[#404040]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white">
                  <Sparkles className="w-4 h-4 text-[#00a663] dark:text-[#00dc82] shrink-0" />
                  <span>{t('AI-Assisted + Privacy Filter', 'Bantuan AI + Filter Privasi')}</span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-[#a1a1a1] mt-1">
                  {t(
                    'Hides emails, ID numbers (NIK), phone numbers, and network addresses first.',
                    'Menyembunyikan email, NIK, nomor telepon, dan alamat jaringan terlebih dahulu.',
                  )}
                </p>
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-neutral-700 dark:text-[#d4d4d4] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={runRegistryAudit}
              onChange={(e) => setRunRegistryAudit(e.target.checked)}
              className="w-4 h-4 accent-[#00a663] dark:accent-[#00dc82] rounded"
            />
            <span>
              {t(
                'Run live Crossref, OpenAlex, and arXiv citation audit immediately',
                'Jalankan audit sitasi langsung Crossref, OpenAlex, dan arXiv sekarang',
              )}
            </span>
          </label>

          {error && (
            <div className="p-3 text-xs text-red-900 dark:text-[#ff9ea0] bg-red-50 dark:bg-[#231213] border border-red-200 dark:border-[#5b2325] rounded-[6px]">
              {error}
            </div>
          )}

          <div className="pt-3 border-t border-neutral-200 dark:border-[#262626] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-neutral-700 dark:text-[#e5e5e5] bg-transparent hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] transition-colors cursor-pointer"
            >
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] hover:bg-[#008a52] dark:hover:bg-[#3ee89e] disabled:opacity-50 rounded-[6px] transition-colors cursor-pointer"
            >
              {isSubmitting
                ? t('Extracting & Auditing...', 'Mengekstrak & Mengaudit...')
                : t('Ingest Manuscript', 'Proses Naskah')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
