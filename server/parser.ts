import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import type { CitationRecord, PrivacyMode } from '../src/types/provenance.ts';

const MAX_DECODED_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_DOCX_ENTRIES = 2000;
const MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_EXTRACTED_TEXT_CHARS = 500_000;

export interface ParsedManuscriptResult {
  title: string;
  abstract: string;
  contentText: string;
  citations: Array<Omit<CitationRecord, 'doc_id'>>;
  piiRedactionCount: number;
  extractionEngine: 'local-deterministic' | 'gemini-4-hydrogen';
}

export async function extractRawTextFromFile(params: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  rawText?: string;
}): Promise<string> {
  const { filename, mimeType, base64Data, rawText } = params;
  if (rawText && rawText.trim().length > 0 && !base64Data) {
    return rawText.slice(0, MAX_EXTRACTED_TEXT_CHARS);
  }

  if (!base64Data) {
    return (rawText || '').slice(0, MAX_EXTRACTED_TEXT_CHARS);
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength > MAX_DECODED_FILE_BYTES) {
    throw new Error('Uploaded file exceeds the 10 MB maximum size limit.');
  }

  const lower = filename.toLowerCase();

  if (lower.endsWith('.pdf') || mimeType.includes('pdf')) {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text || '');
    return text.trim().slice(0, MAX_EXTRACTED_TEXT_CHARS);
  }

  if (lower.endsWith('.docx') || mimeType.includes('wordprocessingml')) {
    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files);
    if (entries.length > MAX_DOCX_ENTRIES) {
      throw new Error('Invalid DOCX archive: too many embedded entries.');
    }

    const docEntry = zip.file('word/document.xml');
    if (!docEntry) {
      throw new Error('Invalid DOCX archive: missing word/document.xml');
    }

    // Guard against compressed zip bombs before inflating XML into memory
    const declaredSize = (docEntry as unknown as { _data?: { uncompressedSize?: number } })._data
      ?.uncompressedSize;
    if (typeof declaredSize === 'number' && declaredSize > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new Error('DOCX document content exceeds the 25 MB uncompressed limit.');
    }

    const docXml = await docEntry.async('string');
    if (docXml.length > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new Error('DOCX document content exceeds the 25 MB uncompressed limit.');
    }

    const paragraphs = docXml
      .replace(/<w:p\b[^>]*>/g, '\n')
      .replace(/<w:tab\b[^>]*\/>/g, ' ')
      .replace(/<w:br\b[^>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return paragraphs.slice(0, MAX_EXTRACTED_TEXT_CHARS);
  }

  if (
    lower.endsWith('.html') ||
    lower.endsWith('.htm') ||
    lower.endsWith('.xml') ||
    mimeType.includes('html') ||
    mimeType.includes('xml')
  ) {
    const xmlStr = buffer.toString('utf8');
    return xmlStr
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(p|div|h1|h2|h3|h4|li|ref|sec|abstract|article-title)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_EXTRACTED_TEXT_CHARS);
  }

  return buffer.toString('utf8').trim().slice(0, MAX_EXTRACTED_TEXT_CHARS);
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

function findClaimExcerpt(bodyText: string, marker: string, doi: string): string {
  const sentences = bodyText
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (marker) {
    const found = sentences.find((s) => s.includes(marker));
    if (found) return found.slice(0, 260);
  }
  if (doi) {
    const found = sentences.find((s) => s.toLowerCase().includes(doi.toLowerCase()));
    if (found) return found.slice(0, 260);
  }
  return '';
}

export function parseManuscriptLocally(
  rawContent: string,
  fallbackTitle: string,
): ParsedManuscriptResult {
  const normalized = rawContent.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n').map((l) => l.trim());

  let title = fallbackTitle.replace(/\.(md|txt|pdf|docx|html|xml)$/i, '').slice(0, 240);
  const firstHeading = lines.find(
    (l) => l.startsWith('# ') || (l.length > 10 && l.length < 180 && !l.startsWith('[')),
  );
  if (firstHeading) {
    title = firstHeading.replace(/^#+\s*/, '').trim().slice(0, 240);
  }

  let abstract = '';
  const abstractMatch = normalized.match(
    /(?:^|\n)(?:#+\s*)?abstract\s*[:\n]+([\s\S]{30,900}?)(?=\n#+\s|\n1\.|\nIntroduction|\n\n)/i,
  );
  if (abstractMatch) {
    abstract = abstractMatch[1].trim();
  } else {
    const bodyParagraph = lines.find(
      (l) => l.length > 80 && !l.startsWith('#') && !l.startsWith('['),
    );
    if (bodyParagraph) {
      abstract = bodyParagraph.slice(0, 420);
    }
  }

  const refSectionMatch = normalized.match(
    /(?:^|\n)(?:#+\s*)?(?:references|bibliography|daftar pustaka|works cited)\s*\n([\s\S]+)$/i,
  );
  const bodyPart = refSectionMatch ? normalized.slice(0, refSectionMatch.index) : normalized;
  const refBlock = refSectionMatch ? refSectionMatch[1].trim() : '';

  const citations: Array<Omit<CitationRecord, 'doc_id'>> = [];
  const seenKeys = new Set<string>();

  const parseReferenceLine = (line: string, index: number) => {
    const doiMatch = line.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
    const arxivMatch = line.match(/arXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)/i);
    const markerMatch = line.match(/^(\[\d+\]|\d+\.)\s*/);
    const yearMatch = line.match(/\b(19\d{2}|20[0-2]\d)\b/);

    const marker = markerMatch ? markerMatch[1].replace(/\.$/, '') : `[${index + 1}]`;
    const doi = doiMatch ? doiMatch[1].replace(/[.,;)\]]+$/, '') : '';
    const arxivId = arxivMatch ? arxivMatch[1] : '';

    const cleaned = line
      .replace(/^(\[\d+\]|\d+\.)\s*/, '')
      .replace(/https?:\/\/doi\.org\/\S+/gi, '')
      .trim();
    let parsedTitle = '';
    const afterYear = cleaned.match(/\(\d{4}[a-z]?\)\.\s*([^.]+(?:\.[^.]{5,80})?)/);
    if (afterYear) {
      parsedTitle = afterYear[1].trim();
    } else {
      const quoted = cleaned.match(/["“]([^"”]{10,180})["”]/);
      if (quoted) {
        parsedTitle = quoted[1].trim();
      } else {
        const parts = cleaned.split(/\.\s+/);
        parsedTitle = parts.length > 1 ? parts[1].trim() : cleaned.slice(0, 120);
      }
    }

    const parsedAuthors = cleaned.split(/\(\d{4}\)/)[0]?.split(/\.\s+/)[0]?.slice(0, 120) || '';
    const key = doi || arxivId || parsedTitle.toLowerCase();
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);

    citations.push({
      id: `cit_${crypto.randomUUID().slice(0, 12)}`,
      raw_text: line.slice(0, 400),
      inline_marker: marker.startsWith('[') ? marker : `[${marker}]`,
      doi,
      arxiv_id: arxivId,
      parsed_title: parsedTitle.replace(/[.,]+$/, ''),
      parsed_authors: parsedAuthors.trim(),
      parsed_year: yearMatch ? yearMatch[1] : '',
      status: 'pending',
      registry_source: '',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      claim_excerpt: findClaimExcerpt(bodyPart, marker, doi),
      verification_notes:
        'Extracted locally. Click "Run Live Registry Audit" to verify against Crossref, OpenAlex, and arXiv.',
    });
  };

  if (refBlock) {
    const refLines = refBlock
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 15)
      .slice(0, 200);
    refLines.forEach((line, idx) => parseReferenceLine(line, idx));
  }

  const allDois = [...normalized.matchAll(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/g)];
  allDois.slice(0, 200).forEach((m) => {
    const doi = m[1].replace(/[.,;)\]]+$/, '');
    if (!seenKeys.has(doi)) {
      seenKeys.add(doi);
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
    }
  });

  return {
    title,
    abstract,
    contentText: normalized,
    citations,
    piiRedactionCount: 0,
    extractionEngine: 'local-deterministic',
  };
}

export async function parseManuscript(params: {
  rawContent: string;
  fallbackTitle: string;
  privacyMode: PrivacyMode;
}): Promise<ParsedManuscriptResult> {
  const { rawContent, fallbackTitle, privacyMode } = params;
  const localResult = parseManuscriptLocally(rawContent, fallbackTitle);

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
    piiRedactionCount: redactionCount,
    extractionEngine: 'gemini-4-hydrogen',
  };
}
