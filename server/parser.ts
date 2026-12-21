import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  CitationRecord,
  ExtractedAuthorHint,
  ManuscriptLayout,
  PrivacyMode,
} from '../src/types/provenance.ts';
import {
  decodeEntities,
  parseDocxLayout,
  parseHtmlLayout,
  parseJatsXmlLayout,
  parseMarkdownOrTextLayout,
  parsePdfLayout,
  type ExtractedManuscriptMeta,
  type StoredAssetInput,
  type StructuredCitationHint,
} from './layoutParser.ts';

const MAX_DECODED_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_EXTRACTED_TEXT_CHARS = 500_000;

export interface ParsedManuscriptResult {
  title: string;
  abstract: string;
  contentText: string;
  citations: Array<Omit<CitationRecord, 'doc_id'>>;
  authors: ExtractedAuthorHint[];
  keywords: string[];
  piiRedactionCount: number;
  extractionEngine: 'local-deterministic' | 'gemini-4-hydrogen';
}

export interface ExtractedManuscriptFile {
  contentText: string;
  layout: ManuscriptLayout;
  assets: StoredAssetInput[];
  extractedMeta: ExtractedManuscriptMeta;
  structuredCitations: StructuredCitationHint[];
  warnings: string[];
  sourceSha256: string;
  originalBuffer: Buffer | null;
  resolvedMime: string;
}

function resolveFileMime(filename: string, providedMime: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (lower.endsWith('.xml')) return 'application/xml';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.txt')) return 'text/plain';
  return providedMime || 'text/plain';
}

function looksLikeJatsXml(text: string): boolean {
  return /<article\b[^>]*>/i.test(text) && /<(?:front|article-meta|ref-list|contrib-group|sec)\b/i.test(text);
}

function looksLikeHtml(text: string): boolean {
  return /<!doctype\s+html|<html\b|<body\b|<article\b|<table\b|<h[1-3]\b/i.test(text);
}

export async function extractManuscriptFromFile(params: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  rawText?: string;
}): Promise<ExtractedManuscriptFile> {
  const { filename, mimeType, base64Data, rawText } = params;
  const resolvedMime = resolveFileMime(filename, mimeType);
  const lower = filename.toLowerCase();

  // Pasted text path
  if (rawText && rawText.trim().length > 0 && !base64Data) {
    const trimmed = rawText.slice(0, MAX_EXTRACTED_TEXT_CHARS);
    const buf = Buffer.from(trimmed, 'utf8');
    const sourceSha256 = crypto.createHash('sha256').update(buf).digest('hex');

    if (looksLikeJatsXml(trimmed)) {
      const res = parseJatsXmlLayout(trimmed);
      return { ...res, sourceSha256, originalBuffer: buf, resolvedMime: 'application/xml' };
    }
    if (lower.endsWith('.html') || lower.endsWith('.htm') || looksLikeHtml(trimmed)) {
      const res = parseHtmlLayout(trimmed);
      return { ...res, sourceSha256, originalBuffer: buf, resolvedMime: 'text/html' };
    }
    const format: 'markdown' | 'text' = lower.endsWith('.txt') ? 'text' : 'markdown';
    const res = parseMarkdownOrTextLayout(trimmed, format);
    return { ...res, sourceSha256, originalBuffer: buf, resolvedMime };
  }

  if (!base64Data) {
    const fallback = (rawText || '').slice(0, MAX_EXTRACTED_TEXT_CHARS);
    const buf = Buffer.from(fallback, 'utf8');
    const sourceSha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const res = parseMarkdownOrTextLayout(fallback, 'text');
    return { ...res, sourceSha256, originalBuffer: null, resolvedMime };
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength > MAX_DECODED_FILE_BYTES) {
    throw new Error('Uploaded file exceeds the 10 MB maximum size limit.');
  }
  const sourceSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  if (lower.endsWith('.pdf') || resolvedMime === 'application/pdf') {
    const res = await parsePdfLayout(buffer);
    return {
      ...res,
      sourceSha256,
      originalBuffer: buffer,
      resolvedMime: 'application/pdf',
    };
  }

  if (lower.endsWith('.docx') || resolvedMime.includes('wordprocessingml')) {
    const res = await parseDocxLayout(buffer);
    return {
      ...res,
      sourceSha256,
      originalBuffer: buffer,
      resolvedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (
    lower.endsWith('.xml') ||
    resolvedMime.includes('xml')
  ) {
    const xmlStr = buffer.toString('utf8').slice(0, MAX_EXTRACTED_TEXT_CHARS * 2);
    const res = looksLikeJatsXml(xmlStr) ? parseJatsXmlLayout(xmlStr) : parseHtmlLayout(xmlStr);
    return { ...res, sourceSha256, originalBuffer: buffer, resolvedMime: 'application/xml' };
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm') || resolvedMime.includes('html')) {
    const htmlStr = buffer.toString('utf8').slice(0, MAX_EXTRACTED_TEXT_CHARS * 2);
    const res = parseHtmlLayout(htmlStr);
    return { ...res, sourceSha256, originalBuffer: buffer, resolvedMime: 'text/html' };
  }

  const textStr = decodeEntities(buffer.toString('utf8')).slice(0, MAX_EXTRACTED_TEXT_CHARS);
  if (looksLikeJatsXml(textStr)) {
    const res = parseJatsXmlLayout(textStr);
    return { ...res, sourceSha256, originalBuffer: buffer, resolvedMime: 'application/xml' };
  }
  const format: 'markdown' | 'text' = lower.endsWith('.txt') ? 'text' : 'markdown';
  const res = parseMarkdownOrTextLayout(textStr, format);
  return { ...res, sourceSha256, originalBuffer: buffer, resolvedMime };
}

export async function extractRawTextFromFile(params: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  rawText?: string;
}): Promise<string> {
  const res = await extractManuscriptFromFile(params);
  return res.contentText;
}

export function sanitizePiiForExternalLookup(text: string): {
  sanitized: string;
  redactionCount: number;
} {
  let count = 0;
  let out = text;

  const patterns: Array<[RegExp, string]> = [
    [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[REDACTED_EMAIL]'],
    [/\b(?:\+62|62|0)8[1-9][0-9]{6,10}\b/g, '[REDACTED_PHONE]'],
    [/\b\d{16}\b/g, '[REDACTED_NIK_ID]'],
    [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_IP]'],
  ];

  for (const [regex, replacement] of patterns) {
    out = out.replace(regex, () => {
      count += 1;
      return replacement;
    });
  }

  return { sanitized: out, redactionCount: count };
}

function markerMatchesToken(citationNum: number, bracketContent: string): boolean {
  const cleaned = bracketContent.replace(/[\u2013\u2014]/g, '-');
  const parts = cleaned.split(',').map((p) => p.trim());
  for (const p of parts) {
    const rangeMatch = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (citationNum >= start && citationNum <= end && end - start <= 50) return true;
    } else if (/^\d+$/.test(p) && Number.parseInt(p, 10) === citationNum) {
      return true;
    }
  }
  return false;
}

function findClaimExcerpt(bodyText: string, marker: string, doi: string): string {
  const sentences = bodyText
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (marker) {
    const numMatch = marker.match(/^\[(\d+)\]$/);
    if (numMatch) {
      const num = Number.parseInt(numMatch[1], 10);
      const found = sentences.find((s) => {
        const brackets = s.matchAll(/\[([\d,\s\-\u2013\u2014]+)\]/g);
        for (const m of brackets) {
          if (markerMatchesToken(num, m[1])) return true;
        }
        return false;
      });
      if (found) return found.slice(0, 280);
    } else {
      const found = sentences.find((s) => s.includes(marker));
      if (found) return found.slice(0, 280);
    }
  }
  if (doi) {
    const found = sentences.find((s) => s.toLowerCase().includes(doi.toLowerCase()));
    if (found) return found.slice(0, 280);
  }
  return '';
}

function cleanExtractedDoi(raw: string): string {
  let doi = raw
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
  // Trim trailing punctuation without breaking balanced parentheses (e.g. Wiley/SICI DOIs)
  while (/[.,;\]]$/.test(doi)) {
    doi = doi.slice(0, -1);
  }
  while (doi.endsWith(')')) {
    const openCount = (doi.match(/\(/g) || []).length;
    const closeCount = (doi.match(/\)/g) || []).length;
    if (closeCount > openCount) doi = doi.slice(0, -1);
    else break;
  }
  return doi;
}

function reconstructReferenceEntries(refBlock: string): string[] {
  const rawLines = refBlock
    .replace(/-\n([a-z0-9])/g, '$1')
    .split('\n')
    .map((l) => l.trim());

  const entries: string[] = [];
  let current = '';

  const startsNewEntry = (line: string): boolean => {
    if (/^\[\d+\]\s+/.test(line)) return true;
    if (/^\d{1,3}\.\s+[A-Z]/.test(line)) return true;
    if (/^[-*•]\s+/.test(line)) return true;
    // APA / Harvard author-year start line when previous line looks finished
    if (
      current &&
      /(?:https?:\/\/\S+|doi\.org\/\S+|\.\s*|\d+[–\-]\d+\.?)$/i.test(current) &&
      /^[A-Z][a-zA-Z'’-]+,\s+[A-Z]\./.test(line)
    ) {
      return true;
    }
    return false;
  };

  for (const line of rawLines) {
    if (!line) {
      if (current.length > 15) {
        entries.push(current.trim());
      }
      current = '';
      continue;
    }
    if (current && startsNewEntry(line)) {
      if (current.length > 15) entries.push(current.trim());
      current = line;
    } else {
      current = current ? `${current} ${line}` : line;
    }
  }
  if (current.length > 15) entries.push(current.trim());
  return entries.slice(0, 200);
}

export function parseManuscriptLocally(
  rawContent: string,
  fallbackTitle: string,
  options?: {
    extractedMeta?: ExtractedManuscriptMeta;
    structuredCitations?: StructuredCitationHint[];
  },
): ParsedManuscriptResult {
  const normalized = rawContent.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n').map((l) => l.trim());
  const meta = options?.extractedMeta;

  let title =
    meta?.title?.trim() ||
    fallbackTitle.replace(/\.(md|markdown|txt|pdf|docx|html|htm|xml)$/i, '').slice(0, 240);
  if (!meta?.title) {
    const firstH1 = lines.find((l) => /^#\s+/.test(l));
    const firstCandidate =
      firstH1 ||
      lines.find((l) => l.length > 10 && l.length < 200 && !l.startsWith('[') && !l.startsWith('http'));
    if (firstCandidate) {
      title = firstCandidate.replace(/^#+\s*/, '').trim().slice(0, 240);
    }
  }

  let abstract = meta?.abstract?.trim() || '';
  if (!abstract) {
    const abstractMatch = normalized.match(
      /(?:^|\n)(?:#+\s*)?(?:\d+\.\s*)?(?:abstract|abstrak|ringkasan|intisari|summary)\s*[:\n]+([\s\S]{30,1500}?)(?=\n#+\s|\n(?:keywords|kata kunci|index terms)\b|\n\d+\.\s+[A-Z]|\n(?:introduction|pendahuluan)\b|\n\n)/i,
    );
    if (abstractMatch) {
      abstract = abstractMatch[1].replace(/\s+/g, ' ').trim();
    } else {
      const bodyParagraph = lines.find(
        (l) => l.length > 80 && !l.startsWith('#') && !l.startsWith('[') && !l.startsWith('|'),
      );
      if (bodyParagraph) {
        abstract = bodyParagraph.slice(0, 480);
      }
    }
  }

  const refSectionMatch = normalized.match(
    /(?:^|\n)(?:#+\s*)?(?:(?:\d+|[IVX]+)\.\s*)?(?:references|bibliography|daftar pustaka|referensi|pustaka acuan|sumber pustaka|works cited)\s*:?\s*\n([\s\S]+)$/i,
  );
  const bodyPart = refSectionMatch ? normalized.slice(0, refSectionMatch.index) : normalized;
  let refBlock = refSectionMatch ? refSectionMatch[1].trim() : '';
  if (refBlock) {
    const trailingCut = refBlock.match(
      /\n(?:#+\s+)?(?:footnotes?|catatan kaki|appendix|lampiran|supplementary material|author contributions|funding|competing interests|conflicts? of interest|acknowledgments?)\b/i,
    );
    if (trailingCut && trailingCut.index !== undefined) {
      refBlock = refBlock.slice(0, trailingCut.index).trim();
    }
    refBlock = refBlock
      .split('\n')
      .filter((l) => !/^\s*\[(?:fn|en):[^\]]+\]/i.test(l))
      .join('\n')
      .trim();
  }

  const citations: Array<Omit<CitationRecord, 'doc_id'>> = [];
  const seenKeys = new Set<string>();

  // Prefer structured citations when extracted directly from JATS XML <ref-list>
  if (options?.structuredCitations && options.structuredCitations.length > 0) {
    for (const sc of options.structuredCitations.slice(0, 200)) {
      const doi = cleanExtractedDoi(sc.doi || '');
      const key = doi.toLowerCase() || sc.parsed_title.toLowerCase() || sc.raw_text.toLowerCase();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      citations.push({
        id: `cit_${crypto.randomUUID().slice(0, 12)}`,
        raw_text: sc.raw_text.slice(0, 400),
        inline_marker: sc.inline_marker || `[${citations.length + 1}]`,
        doi,
        arxiv_id: sc.arxiv_id || '',
        parsed_title: sc.parsed_title.slice(0, 300),
        parsed_authors: sc.parsed_authors.slice(0, 240),
        parsed_year: sc.parsed_year.slice(0, 16),
        status: 'pending',
        registry_source: '',
        matched_title: '',
        matched_authors: '',
        matched_year: '',
        matched_journal: sc.journal || '',
        is_retracted: false,
        claim_excerpt: findClaimExcerpt(bodyPart, sc.inline_marker, doi),
        verification_notes:
          'Extracted from structured JATS XML bibliography. Click "Run Live Registry Audit" to verify.',
      });
    }
  }

  const parseReferenceLine = (line: string, index: number) => {
    const doiMatch = line.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
    const arxivMatch = line.match(/(?:arXiv:\s*|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    const markerMatch = line.match(/^(\[\d+\]|\d{1,3}\.)\s*/);
    const yearMatch = line.match(/(?<!\d)(19\d{2}|20[0-2]\d)(?!\d)/);

    const marker = markerMatch ? markerMatch[1].replace(/\.$/, '') : `[${index + 1}]`;
    const doi = doiMatch ? cleanExtractedDoi(doiMatch[1]) : '';
    const arxivId = arxivMatch ? arxivMatch[1] : '';

    const cleaned = line
      .replace(/^(\[\d+\]|\d{1,3}\.|[-*•])\s*/, '')
      .replace(/https?:\/\/(?:dx\.)?doi\.org\/\S+/gi, '')
      .replace(/\bdoi:\s*\S+/gi, '')
      .trim();

    let parsedTitle = '';
    const afterYear = cleaned.match(/\((?:19|20)\d{2}[a-z]?\)\.\s*([^.]+(?:\.[^.]{5,80})?)/);
    if (afterYear) {
      parsedTitle = afterYear[1].trim();
    } else {
      const quoted = cleaned.match(/["\u201C]([^"\u201D]{10,200})["\u201D]/);
      if (quoted) {
        parsedTitle = quoted[1].trim();
      } else {
        const parts = cleaned.split(/\.\s+/);
        parsedTitle =
          parts.length > 1
            ? parts.find((p, i) => i >= 1 && p.trim().length >= 12)?.trim() || parts[1].trim()
            : cleaned.slice(0, 140);
      }
    }

    const parsedAuthors = cleaned.split(/\((?:19|20)\d{2}/)[0]?.split(/\.\s+/)[0]?.slice(0, 140) || '';
    const key = doi.toLowerCase() || arxivId.toLowerCase() || parsedTitle.toLowerCase();
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);

    citations.push({
      id: `cit_${crypto.randomUUID().slice(0, 12)}`,
      raw_text: line.slice(0, 400),
      inline_marker: marker.startsWith('[') ? marker : `[${marker}]`,
      doi,
      arxiv_id: arxivId,
      parsed_title: parsedTitle.replace(/[.,]+$/, '').slice(0, 300),
      parsed_authors: parsedAuthors.trim(),
      parsed_year: yearMatch ? yearMatch[1] : '',
      status: 'pending',
      registry_source: '',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      claim_excerpt: findClaimExcerpt(bodyPart, marker.startsWith('[') ? marker : `[${marker}]`, doi),
      verification_notes:
        'Extracted locally. Click "Run Live Registry Audit" to verify against Crossref, OpenAlex, and arXiv.',
    });
  };

  if (citations.length === 0 && refBlock) {
    const entries = reconstructReferenceEntries(refBlock);
    entries.forEach((entry, idx) => parseReferenceLine(entry, idx));
  }

  // Catch standalone inline DOIs not already inside the reference list
  const allDois = [...normalized.matchAll(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/g)];
  allDois.slice(0, 200).forEach((m) => {
    const doi = cleanExtractedDoi(m[1]);
    const key = doi.toLowerCase();
    if (!key || seenKeys.has(key)) return;
    // Skip manuscript's own self-DOI if already recorded as paper identifier
    if (meta?.doi && meta.doi.toLowerCase() === key && citations.length > 0) return;
    seenKeys.add(key);
    citations.push({
      id: `cit_${crypto.randomUUID().slice(0, 12)}`,
      raw_text: `Inline DOI reference: ${doi}`,
      inline_marker: `[DOI-${citations.length + 1}]`,
      doi,
      arxiv_id: '',
      parsed_title: '',
      parsed_authors: '',
      parsed_year: '',
      status: 'pending',
      registry_source: '',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      claim_excerpt: findClaimExcerpt(bodyPart, '', doi),
      verification_notes: 'Standalone DOI extracted locally. Pending registry check.',
    });
  });

  return {
    title,
    abstract,
    contentText: normalized,
    citations,
    authors: meta?.authors || [],
    keywords: meta?.keywords || [],
    piiRedactionCount: 0,
    extractionEngine: 'local-deterministic',
  };
}

export async function parseManuscript(params: {
  rawContent: string;
  fallbackTitle: string;
  privacyMode: PrivacyMode;
  extractedMeta?: ExtractedManuscriptMeta;
  structuredCitations?: StructuredCitationHint[];
}): Promise<ParsedManuscriptResult> {
  const { rawContent, fallbackTitle, privacyMode, extractedMeta, structuredCitations } = params;
  const localResult = parseManuscriptLocally(rawContent, fallbackTitle, {
    extractedMeta,
    structuredCitations,
  });

  if (privacyMode === 'local') {
    return localResult;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in environment secrets. Switch to Local-Only Parsing or configure GEMINI_API_KEY.',
    );
  }

  const { sanitized, redactionCount } = sanitizePiiForExternalLookup(rawContent);
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const prompt = `Extract structured scholarly metadata and bibliographic references from the following manuscript excerpt. Return accurate title, abstract, and every bibliographic reference with its inline marker, DOI (if present), arXiv ID (if present), parsed title, authors, publication year, and the exact sentence/claim from the manuscript body that cites it.\n\nMANUSCRIPT:\n${sanitized.slice(0, 28000)}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    system_instruction:
      'You are a scholarly bibliography and provenance extractor. Extract only references and metadata explicitly present in the manuscript. Never invent DOIs or metadata.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          abstract: { type: 'string' },
          references: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                inline_marker: { type: 'string' },
                raw_text: { type: 'string' },
                doi: { type: 'string' },
                arxiv_id: { type: 'string' },
                parsed_title: { type: 'string' },
                parsed_authors: { type: 'string' },
                parsed_year: { type: 'string' },
                claim_excerpt: { type: 'string' },
              },
              required: ['raw_text', 'parsed_title'],
            },
          },
        },
        required: ['title', 'abstract', 'references'],
      },
    },
  });

  const jsonText = interaction.output_text?.trim();
  if (!jsonText) {
    return { ...localResult, piiRedactionCount: redactionCount };
  }

  const parsed = JSON.parse(jsonText) as {
    title?: string;
    abstract?: string;
    references?: Array<{
      inline_marker?: string;
      raw_text: string;
      doi?: string;
      arxiv_id?: string;
      parsed_title: string;
      parsed_authors?: string;
      parsed_year?: string;
      claim_excerpt?: string;
    }>;
  };

  const citations: Array<Omit<CitationRecord, 'doc_id'>> = (parsed.references || [])
    .slice(0, 200)
    .map((ref, idx) => ({
      id: `cit_${crypto.randomUUID().slice(0, 12)}`,
      raw_text: (ref.raw_text || ref.parsed_title).slice(0, 400),
      inline_marker: (ref.inline_marker || `[${idx + 1}]`).slice(0, 24),
      doi: (ref.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim().slice(0, 180),
      arxiv_id: (ref.arxiv_id || '').replace(/^arXiv:/i, '').trim().slice(0, 64),
      parsed_title: (ref.parsed_title || '').slice(0, 300),
      parsed_authors: (ref.parsed_authors || '').slice(0, 240),
      parsed_year: (ref.parsed_year || '').slice(0, 16),
      status: 'pending',
      registry_source: '',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      claim_excerpt: (
        ref.claim_excerpt || findClaimExcerpt(rawContent, ref.inline_marker || '', ref.doi || '')
      ).slice(0, 280),
      verification_notes:
        'Extracted via AI-assisted parser (UU PDP sanitized). Pending live registry audit.',
    }));

  return {
    title: (parsed.title || localResult.title).slice(0, 240),
    abstract: (parsed.abstract || localResult.abstract).slice(0, 2000),
    contentText: localResult.contentText,
    citations: citations.length > 0 ? citations : localResult.citations,
    authors: localResult.authors,
    keywords: localResult.keywords,
    piiRedactionCount: redactionCount,
    extractionEngine: 'gemini-4-hydrogen',
  };
}
