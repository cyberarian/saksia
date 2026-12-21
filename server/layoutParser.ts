import JSZip from 'jszip';
import { extractLinkItems, extractTextItems, getDocumentProxy, getMeta, inspectPages } from 'unpdf';
import {
  isValidOrcid,
  normalizeOrcid,
  type ExtractedAuthorHint,
  type FootnoteBlock,
  type InlineRun,
  type LayoutBlock,
  type LayoutMode,
  type LayoutPage,
  type ListItemBlock,
  type ManuscriptLayout,
  type TableCellBlock,
  type TableRowBlock,
  type TextAlign,
} from '../src/types/provenance.ts';

const MAX_DOCX_ENTRIES = 2000;
const MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_COUNT = 30;
const MAX_SINGLE_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_XML_NODES = 120_000;
const MAX_XML_DEPTH = 96;
const MAX_PDF_PAGES = 150;
const MAX_EXTRACTED_TEXT_CHARS = 500_000;

export interface StoredAssetInput {
  id: string;
  mimeType: string;
  data: Buffer;
}

export interface StructuredCitationHint {
  inline_marker: string;
  raw_text: string;
  doi: string;
  arxiv_id: string;
  parsed_title: string;
  parsed_authors: string;
  parsed_year: string;
  journal?: string;
}

export interface ExtractedManuscriptMeta {
  title?: string;
  abstract?: string;
  authors: ExtractedAuthorHint[];
  keywords: string[];
  journal?: string;
  doi?: string;
}

export interface LayoutExtractionResult {
  contentText: string;
  layout: ManuscriptLayout;
  assets: StoredAssetInput[];
  extractedMeta: ExtractedManuscriptMeta;
  structuredCitations: StructuredCitationHint[];
  warnings: string[];
}

const ALLOWED_RASTER_MIMES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  shy: '',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  sbquo: '\u201A',
  bdquo: '\u201E',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00B7',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  deg: '\u00B0',
  plusmn: '\u00B1',
  times: '\u00D7',
  divide: '\u00F7',
  minus: '\u2212',
  le: '\u2264',
  ge: '\u2265',
  ne: '\u2260',
  approx: '\u2248',
  equiv: '\u2261',
  infin: '\u221E',
  micro: '\u00B5',
  para: '\u00B6',
  sect: '\u00A7',
  euro: '\u20AC',
  pound: '\u00A3',
  yen: '\u00A5',
  cent: '\u00A2',
  laquo: '\u00AB',
  raquo: '\u00BB',
  frac12: '\u00BD',
  frac14: '\u00BC',
  frac34: '\u00BE',
  sup2: '\u00B2',
  sup3: '\u00B3',
  sup1: '\u00B9',
  larr: '\u2190',
  rarr: '\u2192',
  harr: '\u2194',
  alpha: '\u03B1',
  beta: '\u03B2',
  gamma: '\u03B3',
  delta: '\u03B4',
  epsilon: '\u03B5',
  theta: '\u03B8',
  lambda: '\u03BB',
  mu: '\u03BC',
  pi: '\u03C0',
  sigma: '\u03C3',
  tau: '\u03C4',
  phi: '\u03C6',
  omega: '\u03C9',
  Delta: '\u0394',
  Sigma: '\u03A3',
  Omega: '\u03A9',
  aacute: '\u00E1',
  eacute: '\u00E9',
  iacute: '\u00ED',
  oacute: '\u00F3',
  uacute: '\u00FA',
  agrave: '\u00E0',
  egrave: '\u00E8',
  acirc: '\u00E2',
  ecirc: '\u00EA',
  ocirc: '\u00F4',
  auml: '\u00E4',
  euml: '\u00EB',
  ouml: '\u00F6',
  uuml: '\u00FC',
  ntilde: '\u00F1',
  ccedil: '\u00E7',
};

export function decodeEntities(raw: string): string {
  if (!raw || !raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (full, ent: string) => {
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const code = Number.parseInt(ent.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    if (ent.startsWith('#')) {
      const code = Number.parseInt(ent.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, ent) ? NAMED_ENTITIES[ent] : full;
  });
}

export function sanitizeHref(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = decodeEntities(raw).trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.href;
    }
  } catch {
    if (/^10\.\d{4,9}\//.test(trimmed)) {
      return `https://doi.org/${trimmed}`;
    }
  }
  return undefined;
}

function sanitizeHexColor(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) return `#${clean.toLowerCase()}`;
  return undefined;
}

function isNearWhiteOrBlack(hex: string | undefined): boolean {
  if (!hex) return true;
  const norm = hex.replace('#', '');
  const full =
    norm.length === 3
      ? norm
          .split('')
          .map((c) => c + c)
          .join('')
      : norm;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.12 || lum > 0.94;
}

function mergeAdjacentRuns(runs: InlineRun[]): InlineRun[] {
  const out: InlineRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.bold === run.bold &&
      prev.italic === run.italic &&
      prev.underline === run.underline &&
      prev.strike === run.strike &&
      prev.superscript === run.superscript &&
      prev.subscript === run.subscript &&
      prev.code === run.code &&
      prev.href === run.href &&
      prev.color === run.color &&
      prev.footnoteRef === run.footnoteRef
    ) {
      prev.text += run.text;
    } else {
      out.push({ ...run });
    }
  }
  return out;
}

function runsToText(runs: InlineRun[]): string {
  return runs.map((r) => r.text).join('');
}

function trimRuns(runs: InlineRun[]): InlineRun[] {
  const merged = mergeAdjacentRuns(runs);
  while (merged.length > 0 && /^\s+$/.test(merged[0].text)) merged.shift();
  while (merged.length > 0 && /^\s+$/.test(merged[merged.length - 1].text)) merged.pop();
  if (merged.length > 0) merged[0] = { ...merged[0], text: merged[0].text.replace(/^\s+/, '') };
  if (merged.length > 0) {
    const last = merged[merged.length - 1];
    merged[merged.length - 1] = { ...last, text: last.text.replace(/\s+$/, '') };
  }
  return merged.filter((r) => r.text.length > 0);
}

function computeStats(pages: LayoutPage[]): ManuscriptLayout['stats'] {
  const stats = {
    headings: 0,
    paragraphs: 0,
    tables: 0,
    lists: 0,
    images: 0,
    footnotes: 0,
  };
  const visit = (blocks: LayoutBlock[]) => {
    for (const b of blocks) {
      if (b.type === 'heading') stats.headings += 1;
      else if (b.type === 'paragraph' || b.type === 'blockquote') stats.paragraphs += 1;
      else if (b.type === 'table') stats.tables += 1;
      else if (b.type === 'list') stats.lists += 1;
      else if (b.type === 'image') stats.images += 1;
      else if (b.type === 'footnotes') stats.footnotes += b.items.length;
    }
  };
  for (const p of pages) {
    visit(p.blocks);
  }
  return stats;
}

function blocksToPlainText(blocks: LayoutBlock[]): string {
  const chunks: string[] = [];
  for (const block of blocks) {
    if (block.type === 'heading') {
      const prefix = '#'.repeat(Math.min(6, Math.max(1, block.level)));
      const text = runsToText(block.runs).trim();
      if (text) chunks.push(`${prefix} ${text}`);
    } else if (block.type === 'paragraph') {
      const text = runsToText(block.runs).trim();
      if (text) chunks.push(text);
    } else if (block.type === 'blockquote') {
      const text = runsToText(block.runs).trim();
      if (text) chunks.push(`> ${text}`);
    } else if (block.type === 'code') {
      if (block.text.trim()) chunks.push(block.text.trim());
    } else if (block.type === 'list') {
      const lines = block.items
        .map((item, idx) => {
          const indent = '  '.repeat(Math.min(4, item.level));
          const marker = item.marker || (item.ordered ? `${idx + 1}.` : '-');
          return `${indent}${marker} ${runsToText(item.runs).trim()}`;
        })
        .filter((l) => l.trim().length > 0);
      if (lines.length > 0) chunks.push(lines.join('\n'));
    } else if (block.type === 'table') {
      if (block.caption?.trim()) chunks.push(block.caption.trim());
      const rows = block.rows.map((r) =>
        r.cells.map((c) => runsToText(c.runs).replace(/\s+/g, ' ').trim()).join(' | '),
      );
      if (rows.length > 0) chunks.push(rows.join('\n'));
    } else if (block.type === 'image') {
      if (block.caption?.trim()) chunks.push(block.caption.trim());
      else if (block.alt?.trim()) chunks.push(`[Figure: ${block.alt.trim()}]`);
    } else if (block.type === 'footnotes') {
      const notes = block.items.map((fn) => `[fn:${fn.label}] ${runsToText(fn.runs).trim()}`);
      if (notes.length > 0) chunks.push(`### Footnotes\n${notes.join('\n')}`);
    }
  }
  return chunks.join('\n\n');
}

export function layoutToPlainText(layout: ManuscriptLayout): string {
  const parts: string[] = [];
  for (const page of layout.pages) {
    const pageText = blocksToPlainText(page.blocks);
    if (pageText.trim()) parts.push(pageText.trim());
  }
  return parts.join('\n\n').slice(0, MAX_EXTRACTED_TEXT_CHARS);
}

// ---------- Safe Lightweight XML DOM Parser (No DTD / Entity Expansion) ----------

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: Array<XmlNode | string>;
}

function parseXmlAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(raw)) !== null) {
    const key = match[1];
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeEntities(val);
  }
  return attrs;
}

const VOID_HTML_TAGS: ReadonlySet<string> = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function parseMarkupTree(input: string, options?: { htmlMode?: boolean }): XmlNode {
  const htmlMode = Boolean(options?.htmlMode);
  const root: XmlNode = { tag: '#root', attrs: {}, children: [] };
  const stack: XmlNode[] = [root];
  let nodeCount = 0;
  let i = 0;
  const len = input.length;

  while (i < len && nodeCount < MAX_XML_NODES) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      const tail = input.slice(i);
      if (tail) stack[stack.length - 1].children.push(decodeEntities(tail));
      break;
    }

    if (lt > i) {
      const text = input.slice(i, lt);
      if (text) stack[stack.length - 1].children.push(decodeEntities(text));
    }

    // Comments
    if (input.startsWith('<!--', lt)) {
      const end = input.indexOf('-->', lt + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }

    // CDATA
    if (input.startsWith('<![CDATA[', lt)) {
      const end = input.indexOf(']]>', lt + 9);
      const data = end === -1 ? input.slice(lt + 9) : input.slice(lt + 9, end);
      if (data) stack[stack.length - 1].children.push(data);
      i = end === -1 ? len : end + 3;
      continue;
    }

    // Processing instructions / DOCTYPE / ENTITY (ignored safely)
    if (input.startsWith('<?', lt) || input.startsWith('<!', lt)) {
      const end = input.indexOf('>', lt + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Find tag end respecting quoted attribute values
    let gt = lt + 1;
    let inQuote: '"' | "'" | null = null;
    while (gt < len) {
      const ch = input[gt];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        break;
      }
      gt += 1;
    }
    if (gt >= len) break;

    const tagContent = input.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (!tagContent) continue;

    // Closing tag
    if (tagContent.startsWith('/')) {
      const rawName = tagContent.slice(1).trim().split(/\s+/)[0] || '';
      const closeName = htmlMode ? rawName.toLowerCase() : rawName;
      for (let s = stack.length - 1; s >= 1; s -= 1) {
        if (stack[s].tag === closeName) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = tagContent.endsWith('/');
    const inner = selfClosing ? tagContent.slice(0, -1).trim() : tagContent;
    const spaceIdx = inner.search(/[\s\r\n\t]/);
    const rawName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
    const tagName = htmlMode ? rawName.toLowerCase() : rawName;
    const attrRaw = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);
    const attrs = attrRaw ? parseXmlAttributes(attrRaw) : {};

    // Skip raw text content of dangerous/non-content tags in HTML mode
    if (
      htmlMode &&
      (tagName === 'script' || tagName === 'style' || tagName === 'noscript' || tagName === 'svg')
    ) {
      if (!selfClosing) {
        const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
        const rest = input.slice(i);
        const match = closeRe.exec(rest);
        i = match ? i + match.index + match[0].length : len;
      }
      continue;
    }

    const node: XmlNode = { tag: tagName, attrs, children: [] };
    nodeCount += 1;
    stack[stack.length - 1].children.push(node);

    const isVoid = selfClosing || (htmlMode && VOID_HTML_TAGS.has(tagName));
    if (!isVoid && stack.length < MAX_XML_DEPTH) {
      stack.push(node);
    }
  }

  return root;
}

function isXmlNode(child: XmlNode | string): child is XmlNode {
  return typeof child !== 'string';
}

function findChild(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  if (!node) return undefined;
  return node.children.find((c): c is XmlNode => isXmlNode(c) && c.tag === tag);
}

function findChildren(node: XmlNode | undefined, tag: string): XmlNode[] {
  if (!node) return [];
  return node.children.filter((c): c is XmlNode => isXmlNode(c) && c.tag === tag);
}

function findAllDescendants(node: XmlNode | undefined, tag: string, out: XmlNode[] = []): XmlNode[] {
  if (!node) return out;
  for (const child of node.children) {
    if (isXmlNode(child)) {
      if (child.tag === tag) out.push(child);
      findAllDescendants(child, tag, out);
    }
  }
  return out;
}

function getNodeText(node: XmlNode | undefined): string {
  if (!node) return '';
  let text = '';
  for (const child of node.children) {
    if (typeof child === 'string') text += child;
    else text += getNodeText(child);
  }
  return text;
}

// ---------- DOCX Structured OOXML Parser ----------

interface DocxStyleDef {
  styleId: string;
  name: string;
  basedOn?: string;
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  isTitle?: boolean;
  isSubtitle?: boolean;
  isQuote?: boolean;
  align?: TextAlign;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  indentLeftPt?: number;
  firstLineIndentPt?: number;
}

interface DocxRelTarget {
  type: string;
  target: string;
  external: boolean;
}

function twipsToPt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? Math.round((n / 20) * 10) / 10 : undefined;
}

function emuToPx(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n / 9525) : undefined;
}

function parseDocxAlign(val: string | undefined): TextAlign | undefined {
  if (!val) return undefined;
  if (val === 'center') return 'center';
  if (val === 'right' || val === 'end') return 'right';
  if (val === 'both' || val === 'distribute' || val === 'justify') return 'justify';
  if (val === 'left' || val === 'start') return 'left';
  return undefined;
}

function parseToggleProp(el: XmlNode | undefined): boolean | undefined {
  if (!el) return undefined;
  const val = el.attrs['w:val'];
  if (val === '0' || val === 'false' || val === 'off' || val === 'none') return false;
  return true;
}

function detectHeadingLevelFromStyle(styleId: string, name: string): 1 | 2 | 3 | 4 | 5 | 6 | undefined {
  const combined = `${styleId} ${name}`.toLowerCase();
  const match = combined.match(/\b(?:heading|judul|bab|subbab|head)\s*([1-6])\b/);
  if (match) return Number(match[1]) as 1 | 2 | 3 | 4 | 5 | 6;
  const compact = styleId.match(/^[hH]([1-6])$/);
  if (compact) return Number(compact[1]) as 1 | 2 | 3 | 4 | 5 | 6;
  return undefined;
}

function parseDocxStyles(stylesXml: string): Map<string, DocxStyleDef> {
  const map = new Map<string, DocxStyleDef>();
  if (!stylesXml) return map;
  const tree = parseMarkupTree(stylesXml);
  const stylesRoot = findChild(tree, 'w:styles');
  if (!stylesRoot) return map;

  for (const styleEl of findChildren(stylesRoot, 'w:style')) {
    const styleId = styleEl.attrs['w:styleId'];
    if (!styleId) continue;
    const name = findChild(styleEl, 'w:name')?.attrs['w:val'] || styleId;
    const basedOn = findChild(styleEl, 'w:basedOn')?.attrs['w:val'];
    const pPr = findChild(styleEl, 'w:pPr');
    const rPr = findChild(styleEl, 'w:rPr');
    const outlineLvlRaw = findChild(pPr, 'w:outlineLvl')?.attrs['w:val'];
    const outlineLvl = outlineLvlRaw !== undefined ? Number.parseInt(outlineLvlRaw, 10) : NaN;
    const spacing = findChild(pPr, 'w:spacing');
    const ind = findChild(pPr, 'w:ind');

    let headingLevel = detectHeadingLevelFromStyle(styleId, name);
    if (!headingLevel && Number.isInteger(outlineLvl) && outlineLvl >= 0 && outlineLvl <= 5) {
      headingLevel = (outlineLvl + 1) as 1 | 2 | 3 | 4 | 5 | 6;
    }
    const lowerName = `${styleId} ${name}`.toLowerCase();

    map.set(styleId, {
      styleId,
      name,
      basedOn,
      headingLevel,
      isTitle: lowerName === 'title' || lowerName.includes('title ') || styleId.toLowerCase() === 'title',
      isSubtitle: lowerName.includes('subtitle'),
      isQuote: lowerName.includes('quote') || lowerName.includes('blockquote'),
      align: parseDocxAlign(findChild(pPr, 'w:jc')?.attrs['w:val']),
      bold: parseToggleProp(findChild(rPr, 'w:b')),
      italic: parseToggleProp(findChild(rPr, 'w:i')),
      underline: parseToggleProp(findChild(rPr, 'w:u')),
      strike: parseToggleProp(findChild(rPr, 'w:strike')),
      spaceBeforePt: twipsToPt(spacing?.attrs['w:before']),
      spaceAfterPt: twipsToPt(spacing?.attrs['w:after']),
      indentLeftPt: twipsToPt(ind?.attrs['w:left'] || ind?.attrs['w:start']),
      firstLineIndentPt: twipsToPt(ind?.attrs['w:firstLine']),
    });
  }
  return map;
}

function resolveDocxStyle(
  styles: Map<string, DocxStyleDef>,
  styleId: string | undefined,
): Partial<DocxStyleDef> {
  if (!styleId) return {};
  const chain: DocxStyleDef[] = [];
  const seen = new Set<string>();
  let currId: string | undefined = styleId;
  while (currId && !seen.has(currId) && chain.length < 12) {
    seen.add(currId);
    const def = styles.get(currId);
    if (!def) break;
    chain.unshift(def);
    currId = def.basedOn;
  }
  const merged: Partial<DocxStyleDef> = {};
  for (const s of chain) {
    if (s.headingLevel !== undefined) merged.headingLevel = s.headingLevel;
    if (s.isTitle) merged.isTitle = true;
    if (s.isSubtitle) merged.isSubtitle = true;
    if (s.isQuote) merged.isQuote = true;
    if (s.align !== undefined) merged.align = s.align;
    if (s.bold !== undefined) merged.bold = s.bold;
    if (s.italic !== undefined) merged.italic = s.italic;
    if (s.underline !== undefined) merged.underline = s.underline;
    if (s.strike !== undefined) merged.strike = s.strike;
    if (s.spaceBeforePt !== undefined) merged.spaceBeforePt = s.spaceBeforePt;
    if (s.spaceAfterPt !== undefined) merged.spaceAfterPt = s.spaceAfterPt;
    if (s.indentLeftPt !== undefined) merged.indentLeftPt = s.indentLeftPt;
    if (s.firstLineIndentPt !== undefined) merged.firstLineIndentPt = s.firstLineIndentPt;
  }
  return merged;
}

function parseDocxNumbering(numXml: string): Map<string, Map<number, { ordered: boolean; fmt: string }>> {
  const result = new Map<string, Map<number, { ordered: boolean; fmt: string }>>();
  if (!numXml) return result;
  const tree = parseMarkupTree(numXml);
  const root = findChild(tree, 'w:numbering');
  if (!root) return result;

  const abstractMap = new Map<string, Map<number, { ordered: boolean; fmt: string }>>();
  for (const abs of findChildren(root, 'w:abstractNum')) {
    const absId = abs.attrs['w:abstractNumId'];
    if (!absId) continue;
    const levels = new Map<number, { ordered: boolean; fmt: string }>();
    for (const lvl of findChildren(abs, 'w:lvl')) {
      const ilvl = Number.parseInt(lvl.attrs['w:ilvl'] || '0', 10);
      const fmt = findChild(lvl, 'w:numFmt')?.attrs['w:val'] || 'bullet';
      const ordered = fmt !== 'bullet' && fmt !== 'none';
      levels.set(ilvl, { ordered, fmt });
    }
    abstractMap.set(absId, levels);
  }

  for (const num of findChildren(root, 'w:num')) {
    const numId = num.attrs['w:numId'];
    const absId = findChild(num, 'w:abstractNumId')?.attrs['w:val'];
    if (numId && absId && abstractMap.has(absId)) {
      result.set(numId, abstractMap.get(absId)!);
    }
  }
  return result;
}

function parseDocxRels(relsXml: string): Map<string, DocxRelTarget> {
  const map = new Map<string, DocxRelTarget>();
  if (!relsXml) return map;
  const tree = parseMarkupTree(relsXml);
  const root = findChild(tree, 'Relationships');
  if (!root) return map;
  for (const rel of findChildren(root, 'Relationship')) {
    const id = rel.attrs['Id'];
    const target = rel.attrs['Target'] || '';
    const type = rel.attrs['Type'] || '';
    const external = (rel.attrs['TargetMode'] || '').toLowerCase() === 'external';
    if (id && target) map.set(id, { type, target, external });
  }
  return map;
}

function mimeFromImagePath(filePath: string): string | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return null;
}

async function readZipTextSafe(zip: JSZip, entryPath: string): Promise<string> {
  const entry = zip.file(entryPath);
  if (!entry) return '';
  const declared = (entry as unknown as { _data?: { uncompressedSize?: number } })._data
    ?.uncompressedSize;
  if (typeof declared === 'number' && declared > MAX_DOCX_UNCOMPRESSED_BYTES) {
    throw new Error(`DOCX entry ${entryPath} exceeds the 25 MB uncompressed limit.`);
  }
  const text = await entry.async('string');
  if (text.length > MAX_DOCX_UNCOMPRESSED_BYTES) {
    throw new Error(`DOCX entry ${entryPath} exceeds the 25 MB uncompressed limit.`);
  }
  return text;
}

function parseDocxRunNode(
  runEl: XmlNode,
  styleDefaults: Partial<DocxStyleDef>,
  href?: string,
): { runs: InlineRun[]; hasPageBreak: boolean; drawingRid?: string; drawingWidthPx?: number; drawingHeightPx?: number; alt?: string } {
  const rPr = findChild(runEl, 'w:rPr');
  const bold = parseToggleProp(findChild(rPr, 'w:b')) ?? styleDefaults.bold;
  const italic = parseToggleProp(findChild(rPr, 'w:i')) ?? styleDefaults.italic;
  const underline = parseToggleProp(findChild(rPr, 'w:u')) ?? styleDefaults.underline;
  const strike = parseToggleProp(findChild(rPr, 'w:strike')) ?? styleDefaults.strike;
  const vertAlign = findChild(rPr, 'w:vertAlign')?.attrs['w:val'];
  const superscript = vertAlign === 'superscript';
  const subscript = vertAlign === 'subscript';
  const fontRaw = findChild(rPr, 'w:rFonts')?.attrs['w:ascii'] || '';
  const code = /consolas|courier|mono|menlo|fira code|jetbrains/i.test(fontRaw);
  const rawColor = findChild(rPr, 'w:color')?.attrs['w:val'];
  const hexColor = sanitizeHexColor(rawColor);
  const color = !isNearWhiteOrBlack(hexColor) ? hexColor : undefined;

  const runs: InlineRun[] = [];
  let hasPageBreak = false;
  let drawingRid: string | undefined;
  let drawingWidthPx: number | undefined;
  let drawingHeightPx: number | undefined;
  let alt: string | undefined;

  const makeStyle = (): Omit<InlineRun, 'text'> => ({
    ...(bold ? { bold: true } : {}),
    ...(italic ? { italic: true } : {}),
    ...(underline ? { underline: true } : {}),
    ...(strike ? { strike: true } : {}),
    ...(superscript ? { superscript: true } : {}),
    ...(subscript ? { subscript: true } : {}),
    ...(code ? { code: true } : {}),
    ...(href ? { href } : {}),
    ...(color ? { color } : {}),
  });

  for (const child of runEl.children) {
    if (!isXmlNode(child)) continue;
    if (child.tag === 'w:t') {
      const txt = getNodeText(child);
      if (txt) runs.push({ text: txt, ...makeStyle() });
    } else if (child.tag === 'w:tab') {
      runs.push({ text: '\t', ...makeStyle() });
    } else if (child.tag === 'w:br') {
      if (child.attrs['w:type'] === 'page') hasPageBreak = true;
      else runs.push({ text: '\n', ...makeStyle() });
    } else if (child.tag === 'w:noBreakHyphen') {
      runs.push({ text: '-', ...makeStyle() });
    } else if (child.tag === 'w:footnoteReference') {
      const fnId = child.attrs['w:id'];
      if (fnId && Number(fnId) > 0) {
        runs.push({ text: `[fn:${fnId}]`, superscript: true, footnoteRef: fnId });
      }
    } else if (child.tag === 'w:endnoteReference') {
      const enId = child.attrs['w:id'];
      if (enId && Number(enId) > 0) {
        runs.push({ text: `[en:${enId}]`, superscript: true, footnoteRef: `en_${enId}` });
      }
    } else if (child.tag === 'w:drawing' || child.tag === 'w:pict') {
      const blips = findAllDescendants(child, 'a:blip');
      const rid = blips[0]?.attrs['r:embed'];
      if (rid) {
        drawingRid = rid;
        const ext = findAllDescendants(child, 'wp:extent')[0];
        drawingWidthPx = emuToPx(ext?.attrs['cx']);
        drawingHeightPx = emuToPx(ext?.attrs['cy']);
        const docPr = findAllDescendants(child, 'wp:docPr')[0];
        alt = docPr?.attrs['descr'] || docPr?.attrs['name'] || undefined;
      }
    }
  }

  return { runs, hasPageBreak, drawingRid, drawingWidthPx, drawingHeightPx, alt };
}

function parseDocxFootnotesXml(xml: string, prefix = ''): FootnoteBlock[] {
  if (!xml) return [];
  const tree = parseMarkupTree(xml);
  const root = findChild(tree, prefix === 'en_' ? 'w:endnotes' : 'w:footnotes');
  if (!root) return [];
  const itemTag = prefix === 'en_' ? 'w:endnote' : 'w:footnote';
  const notes: FootnoteBlock[] = [];
  for (const el of findChildren(root, itemTag)) {
    const id = el.attrs['w:id'];
    const type = el.attrs['w:type'];
    if (!id || type === 'separator' || type === 'continuationSeparator' || Number(id) <= 0) {
      continue;
    }
    const runs: InlineRun[] = [];
    for (const p of findChildren(el, 'w:p')) {
      for (const r of findChildren(p, 'w:r')) {
        runs.push(...parseDocxRunNode(r, {}).runs);
      }
      runs.push({ text: ' ' });
    }
    const cleaned = trimRuns(runs);
    if (cleaned.length > 0) {
      notes.push({
        id: `${prefix}${id}`,
        label: prefix ? `e${id}` : id,
        runs: cleaned,
      });
    }
  }
  return notes;
}

export async function parseDocxLayout(buffer: Buffer): Promise<LayoutExtractionResult> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files);
  if (entries.length > MAX_DOCX_ENTRIES) {
    throw new Error('Invalid DOCX archive: too many embedded entries.');
  }
  if (!zip.file('word/document.xml')) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }

  const [docXml, stylesXml, numXml, relsXml, coreXml, footnotesXml, endnotesXml] = await Promise.all([
    readZipTextSafe(zip, 'word/document.xml'),
    readZipTextSafe(zip, 'word/styles.xml'),
    readZipTextSafe(zip, 'word/numbering.xml'),
    readZipTextSafe(zip, 'word/_rels/document.xml.rels'),
    readZipTextSafe(zip, 'docProps/core.xml'),
    readZipTextSafe(zip, 'word/footnotes.xml'),
    readZipTextSafe(zip, 'word/endnotes.xml'),
  ]);

  const styles = parseDocxStyles(stylesXml);
  const numbering = parseDocxNumbering(numXml);
  const rels = parseDocxRels(relsXml);
  const warnings: string[] = [];

  // Core metadata
  const extractedMeta: ExtractedManuscriptMeta = { authors: [], keywords: [] };
  if (coreXml) {
    const coreTree = parseMarkupTree(coreXml);
    const props = findChild(coreTree, 'cp:coreProperties');
    const dcTitle = getNodeText(findChild(props, 'dc:title')).trim();
    const dcCreator = getNodeText(findChild(props, 'dc:creator')).trim();
    const dcDesc = getNodeText(findChild(props, 'dc:description')).trim();
    const cpKeywords = getNodeText(findChild(props, 'cp:keywords')).trim();
    if (dcTitle) extractedMeta.title = dcTitle.slice(0, 240);
    if (dcDesc) extractedMeta.abstract = dcDesc.slice(0, 2000);
    if (dcCreator) {
      for (const name of dcCreator.split(/;|,\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean)) {
        if (name.length <= 120) extractedMeta.authors.push({ name, orcid: '', affiliation: '' });
      }
    }
    if (cpKeywords) {
      extractedMeta.keywords = cpKeywords
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);
    }
  }

  // Safely load raster images referenced by relationships
  const assets: StoredAssetInput[] = [];
  const ridToAsset = new Map<string, { assetId: string; mimeType: string }>();
  let totalImageBytes = 0;

  for (const [rid, rel] of rels.entries()) {
    if (!rel.type.includes('/image') || rel.external) continue;
    if (assets.length >= MAX_IMAGE_COUNT) {
      warnings.push(`Embedded images capped at ${MAX_IMAGE_COUNT}; remaining images omitted.`);
      break;
    }
    const cleanTarget = rel.target.replace(/^\/+/, '').replace(/^word\//i, '');
    if (cleanTarget.includes('..')) continue;
    const entryPath = `word/${cleanTarget}`;
    const mimeType = mimeFromImagePath(entryPath);
    if (!mimeType || !ALLOWED_RASTER_MIMES.has(mimeType)) {
      continue;
    }
    const imgEntry = zip.file(entryPath);
    if (!imgEntry) continue;
    const imgBuf = await imgEntry.async('nodebuffer');
    if (imgBuf.byteLength > MAX_SINGLE_IMAGE_BYTES) continue;
    if (totalImageBytes + imgBuf.byteLength > MAX_TOTAL_IMAGE_BYTES) {
      warnings.push('Total embedded image size reached the 8 MB archival limit.');
      break;
    }
    const assetId = `img_${assets.length + 1}`;
    totalImageBytes += imgBuf.byteLength;
    assets.push({ id: assetId, mimeType, data: imgBuf });
    ridToAsset.set(rid, { assetId, mimeType });
  }

  const docTree = parseMarkupTree(docXml);
  const body = findChild(findChild(docTree, 'w:document'), 'w:body');
  if (!body) {
    throw new Error('Invalid DOCX archive: missing w:body element.');
  }

  // Page size & margins from sectPr
  const sectPr = findChild(body, 'w:sectPr');
  const pgSz = findChild(sectPr, 'w:pgSz');
  const pgMar = findChild(sectPr, 'w:pgMar');
  const widthPt = twipsToPt(pgSz?.attrs['w:w']) ?? 595;
  const heightPt = twipsToPt(pgSz?.attrs['w:h']) ?? 842;
  const marginsPt = {
    top: twipsToPt(pgMar?.attrs['w:top']) ?? 72,
    right: twipsToPt(pgMar?.attrs['w:right']) ?? 72,
    bottom: twipsToPt(pgMar?.attrs['w:bottom']) ?? 72,
    left: twipsToPt(pgMar?.attrs['w:left']) ?? 72,
  };
  const colsEl = findChild(sectPr, 'w:cols');
  const colCount = Number.parseInt(colsEl?.attrs['w:num'] || '1', 10);

  const pages: LayoutPage[] = [];
  let currentBlocks: LayoutBlock[] = [];
  let pendingList: { ordered: boolean; items: ListItemBlock[] } | null = null;
  const listCounters = new Map<string, number>();

  const flushList = () => {
    if (pendingList && pendingList.items.length > 0) {
      currentBlocks.push({
        type: 'list',
        ordered: pendingList.ordered,
        items: pendingList.items,
      });
    }
    pendingList = null;
  };

  const pushPageBreak = () => {
    flushList();
    if (currentBlocks.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        widthPt,
        heightPt,
        marginsPt,
        columnLayout: colCount === 2 ? 'two-column' : 'single',
        blocks: currentBlocks,
      });
      currentBlocks = [];
    }
  };

  const parseParagraphEl = (pEl: XmlNode): {
    runs: InlineRun[];
    styleId?: string;
    resolved: Partial<DocxStyleDef>;
    align?: TextAlign;
    spaceBeforePt?: number;
    spaceAfterPt?: number;
    indentLeftPt?: number;
    firstLineIndentPt?: number;
    pageBreakBefore: boolean;
    hasBottomBorder: boolean;
    numId?: string;
    ilvl: number;
    images: Array<{ assetId: string; mimeType: string; widthPx?: number; heightPx?: number; alt?: string }>;
    splitAfterBreak: boolean;
  } => {
    const pPr = findChild(pEl, 'w:pPr');
    const styleId = findChild(pPr, 'w:pStyle')?.attrs['w:val'];
    const resolved = resolveDocxStyle(styles, styleId);
    const align = parseDocxAlign(findChild(pPr, 'w:jc')?.attrs['w:val']) ?? resolved.align;
    const spacing = findChild(pPr, 'w:spacing');
    const ind = findChild(pPr, 'w:ind');
    const numPr = findChild(pPr, 'w:numPr');
    const numId = findChild(numPr, 'w:numId')?.attrs['w:val'];
    const ilvl = Number.parseInt(findChild(numPr, 'w:ilvl')?.attrs['w:val'] || '0', 10) || 0;
    const pageBreakBefore = Boolean(findChild(pPr, 'w:pageBreakBefore'));
    const hasBottomBorder = Boolean(findChild(findChild(pPr, 'w:pBdr'), 'w:bottom'));

    const runs: InlineRun[] = [];
    const images: Array<{ assetId: string; mimeType: string; widthPx?: number; heightPx?: number; alt?: string }> = [];
    let splitAfterBreak = false;

    const handleRunOrHyperlink = (child: XmlNode, href?: string) => {
      const parsed = parseDocxRunNode(child, resolved, href);
      runs.push(...parsed.runs);
      if (parsed.hasPageBreak) splitAfterBreak = true;
      if (parsed.drawingRid && ridToAsset.has(parsed.drawingRid)) {
        const asset = ridToAsset.get(parsed.drawingRid)!;
        images.push({
          assetId: asset.assetId,
          mimeType: asset.mimeType,
          widthPx: parsed.drawingWidthPx,
          heightPx: parsed.drawingHeightPx,
          alt: parsed.alt,
        });
      }
    };

    for (const child of pEl.children) {
      if (!isXmlNode(child)) continue;
      if (child.tag === 'w:r') {
        handleRunOrHyperlink(child);
      } else if (child.tag === 'w:hyperlink') {
        const rid = child.attrs['r:id'];
        const rel = rid ? rels.get(rid) : undefined;
        const href = rel?.external ? sanitizeHref(rel.target) : undefined;
        for (const r of findChildren(child, 'w:r')) {
          handleRunOrHyperlink(r, href);
        }
      } else if (child.tag === 'w:ins' || child.tag === 'w:smartTag' || child.tag === 'w:sdt') {
        for (const r of findAllDescendants(child, 'w:r')) {
          handleRunOrHyperlink(r);
        }
      }
    }

    return {
      runs: trimRuns(runs),
      styleId,
      resolved,
      align,
      spaceBeforePt: twipsToPt(spacing?.attrs['w:before']) ?? resolved.spaceBeforePt,
      spaceAfterPt: twipsToPt(spacing?.attrs['w:after']) ?? resolved.spaceAfterPt,
      indentLeftPt: twipsToPt(ind?.attrs['w:left'] || ind?.attrs['w:start']) ?? resolved.indentLeftPt,
      firstLineIndentPt: twipsToPt(ind?.attrs['w:firstLine']) ?? resolved.firstLineIndentPt,
      pageBreakBefore,
      hasBottomBorder,
      numId,
      ilvl,
      images,
      splitAfterBreak,
    };
  };

  for (const child of body.children) {
    if (!isXmlNode(child)) continue;

    if (child.tag === 'w:p') {
      const p = parseParagraphEl(child);
      if (p.pageBreakBefore) pushPageBreak();

      // Emit inline images in order
      for (const img of p.images) {
        flushList();
        currentBlocks.push({
          type: 'image',
          assetId: img.assetId,
          mimeType: img.mimeType,
          alt: img.alt,
          widthPx: img.widthPx,
          heightPx: img.heightPx,
          align: p.align || 'center',
        });
      }

      const plainText = runsToText(p.runs).trim();
      if (!plainText) {
        if (p.hasBottomBorder) {
          flushList();
          currentBlocks.push({ type: 'hr' });
        }
        if (p.splitAfterBreak) pushPageBreak();
        continue;
      }

      // List item
      if (p.numId && p.numId !== '0') {
        const levelDef = numbering.get(p.numId)?.get(p.ilvl) || { ordered: false, fmt: 'bullet' };
        const key = `${p.numId}:${p.ilvl}`;
        const nextCount = (listCounters.get(key) || 0) + 1;
        listCounters.set(key, nextCount);
        const marker = levelDef.ordered ? `${nextCount}.` : undefined;

        if (!pendingList || pendingList.ordered !== levelDef.ordered) {
          flushList();
          pendingList = { ordered: levelDef.ordered, items: [] };
        }
        pendingList.items.push({
          level: Math.min(4, Math.max(0, p.ilvl)),
          ordered: levelDef.ordered,
          marker,
          runs: p.runs,
        });
        if (p.splitAfterBreak) pushPageBreak();
        continue;
      }

      flushList();

      if (p.resolved.isTitle) {
        if (!extractedMeta.title) extractedMeta.title = plainText.slice(0, 240);
        currentBlocks.push({
          type: 'heading',
          level: 1,
          align: p.align,
          spaceBeforePt: p.spaceBeforePt,
          runs: p.runs,
        });
      } else if (p.resolved.isSubtitle) {
        currentBlocks.push({
          type: 'heading',
          level: 2,
          align: p.align,
          spaceBeforePt: p.spaceBeforePt,
          runs: p.runs,
        });
      } else if (p.resolved.headingLevel) {
        currentBlocks.push({
          type: 'heading',
          level: p.resolved.headingLevel,
          align: p.align,
          spaceBeforePt: p.spaceBeforePt,
          runs: p.runs,
        });
      } else if (p.resolved.isQuote) {
        currentBlocks.push({
          type: 'blockquote',
          runs: p.runs,
        });
      } else {
        currentBlocks.push({
          type: 'paragraph',
          align: p.align,
          indentLeftPt: p.indentLeftPt,
          firstLineIndentPt: p.firstLineIndentPt,
          spaceBeforePt: p.spaceBeforePt,
          spaceAfterPt: p.spaceAfterPt,
          runs: p.runs,
        });
      }

      if (p.hasBottomBorder) currentBlocks.push({ type: 'hr' });
      if (p.splitAfterBreak) pushPageBreak();
    } else if (child.tag === 'w:tbl') {
      flushList();
      const rows: TableRowBlock[] = [];
      const rowEls = findChildren(child, 'w:tr');
      for (let rIdx = 0; rIdx < rowEls.length; rIdx += 1) {
        const trEl = rowEls[rIdx];
        const trPr = findChild(trEl, 'w:trPr');
        const isHeader = Boolean(findChild(trPr, 'w:tblHeader')) || rIdx === 0;
        const cells: TableCellBlock[] = [];

        for (const tcEl of findChildren(trEl, 'w:tc')) {
          const tcPr = findChild(tcEl, 'w:tcPr');
          const vMerge = findChild(tcPr, 'w:vMerge');
          if (vMerge && (!vMerge.attrs['w:val'] || vMerge.attrs['w:val'] === 'continue')) {
            // Track vertical merge continuation by extending cell above when possible
            for (let up = rows.length - 1; up >= 0; up -= 1) {
              const aboveCell = rows[up].cells[cells.length];
              if (aboveCell) {
                aboveCell.rowSpan = (aboveCell.rowSpan || 1) + 1;
                break;
              }
            }
            continue;
          }
          const spanRaw = findChild(tcPr, 'w:gridSpan')?.attrs['w:val'];
          const colSpan = spanRaw ? Math.max(1, Number.parseInt(spanRaw, 10) || 1) : undefined;
          const shdFill = sanitizeHexColor(findChild(tcPr, 'w:shd')?.attrs['w:fill']);
          const bgColor = shdFill && shdFill !== '#ffffff' && shdFill !== '#auto' ? shdFill : undefined;

          const cellParagraphs: Array<{ align?: TextAlign; runs: InlineRun[] }> = [];
          const combinedRuns: InlineRun[] = [];
          for (const innerP of findChildren(tcEl, 'w:p')) {
            const parsedP = parseParagraphEl(innerP);
            if (parsedP.runs.length > 0) {
              cellParagraphs.push({ align: parsedP.align, runs: parsedP.runs });
              if (combinedRuns.length > 0) combinedRuns.push({ text: ' ' });
              combinedRuns.push(...parsedP.runs);
            }
          }
          cells.push({
            runs: trimRuns(combinedRuns),
            paragraphs: cellParagraphs.length > 1 ? cellParagraphs : undefined,
            colSpan,
            isHeader,
            align: cellParagraphs[0]?.align,
            bgColor,
          });
        }

        if (cells.length > 0) {
          rows.push({ cells, isHeader });
        }
      }

      if (rows.length > 0) {
        currentBlocks.push({ type: 'table', rows });
      }
    }
  }

  flushList();

  // Attach footnotes & endnotes to final page
  const footnotes = [
    ...parseDocxFootnotesXml(footnotesXml, ''),
    ...parseDocxFootnotesXml(endnotesXml, 'en_'),
  ];
  if (footnotes.length > 0) {
    currentBlocks.push({ type: 'footnotes', items: footnotes });
  }

  if (currentBlocks.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: pages.length + 1,
      widthPt,
      heightPt,
      marginsPt,
      columnLayout: colCount === 2 ? 'two-column' : 'single',
      blocks: currentBlocks,
    });
  }

  const mode: LayoutMode =
    pages.length > 1 ? 'paginated' : colCount === 2 ? 'two-column' : 'structured';
  const layout: ManuscriptLayout = {
    version: 1,
    format: 'docx',
    mode,
    pageCount: pages.length,
    stats: computeStats(pages),
    pages,
  };

  return {
    contentText: layoutToPlainText(layout),
    layout,
    assets,
    extractedMeta,
    structuredCitations: [],
    warnings,
  };
}

// ---------- PDF Layout-Aware Parser (unpdf coordinate & font analysis) ----------

interface PdfSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  code: boolean;
  href?: string;
}

interface PdfLine {
  y: number;
  xMin: number;
  xMax: number;
  fontSize: number;
  spans: PdfSpan[];
  text: string;
}

function isBoldFont(fontFamily: string): boolean {
  return /bold|black|heavy|semibold|demi|\b-b\b|bx\d/i.test(fontFamily);
}

function isItalicFont(fontFamily: string): boolean {
  return /italic|oblique|\bsl\b|\bit\b|slant/i.test(fontFamily);
}

function isMonoFont(fontFamily: string): boolean {
  return /courier|mono|consolas|tt\d|cmtt|menlo/i.test(fontFamily);
}

function median(values: number[]): number {
  if (values.length === 0) return 10;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function groupSpansIntoLines(spans: PdfSpan[], medianFont: number): PdfLine[] {
  if (spans.length === 0) return [];
  const yTol = Math.max(2.5, medianFont * 0.38);
  const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfLine[] = [];

  for (const span of sorted) {
    if (!span.str) continue;
    let bestLine: PdfLine | undefined;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 5); i -= 1) {
      if (Math.abs(lines[i].y - span.y) <= yTol) {
        bestLine = lines[i];
        break;
      }
    }
    if (!bestLine) {
      bestLine = {
        y: span.y,
        xMin: span.x,
        xMax: span.x + span.width,
        fontSize: span.fontSize || medianFont,
        spans: [span],
        text: span.str,
      };
      lines.push(bestLine);
    } else {
      bestLine.spans.push(span);
      bestLine.xMin = Math.min(bestLine.xMin, span.x);
      bestLine.xMax = Math.max(bestLine.xMax, span.x + span.width);
      if (span.str.trim().length > 0 && span.fontSize > 0) {
        bestLine.fontSize = Math.max(bestLine.fontSize, span.fontSize);
      }
    }
  }

  for (const line of lines) {
    line.spans.sort((a, b) => a.x - b.x);
    let combined = '';
    for (let i = 0; i < line.spans.length; i += 1) {
      const s = line.spans[i];
      if (i > 0) {
        const prev = line.spans[i - 1];
        const gap = s.x - (prev.x + prev.width);
        const spaceThresh = Math.max(1.2, (prev.fontSize || medianFont) * 0.18);
        if (gap > spaceThresh && !prev.str.endsWith(' ') && !s.str.startsWith(' ')) {
          combined += ' ';
        }
      }
      combined += s.str;
    }
    line.text = combined.replace(/\s+/g, ' ').trim();
  }

  return lines.filter((l) => l.text.length > 0).sort((a, b) => b.y - a.y);
}

function spansToRuns(spans: PdfSpan[], medianFont: number): InlineRun[] {
  const runs: InlineRun[] = [];
  for (let i = 0; i < spans.length; i += 1) {
    const s = spans[i];
    if (!s.str) continue;
    if (i > 0) {
      const prev = spans[i - 1];
      const gap = s.x - (prev.x + prev.width);
      const spaceThresh = Math.max(1.2, (prev.fontSize || medianFont) * 0.18);
      if (gap > spaceThresh && !prev.str.endsWith(' ') && !s.str.startsWith(' ')) {
        runs.push({ text: ' ' });
      }
    }
    const isSup =
      s.fontSize > 0 &&
      s.fontSize < medianFont * 0.82 &&
      s.str.trim().length <= 8 &&
      i > 0 &&
      s.y - spans[i - 1].y > medianFont * 0.18;
    const isSub =
      s.fontSize > 0 &&
      s.fontSize < medianFont * 0.82 &&
      s.str.trim().length <= 8 &&
      i > 0 &&
      spans[i - 1].y - s.y > medianFont * 0.18;

    runs.push({
      text: s.str,
      ...(s.bold ? { bold: true } : {}),
      ...(s.italic ? { italic: true } : {}),
      ...(s.code ? { code: true } : {}),
      ...(isSup ? { superscript: true } : {}),
      ...(isSub ? { subscript: true } : {}),
      ...(s.href ? { href: s.href } : {}),
    });
  }
  return trimRuns(runs);
}

function detectPdfColumnSplit(lines: PdfLine[], pageWidth: number): number | null {
  if (lines.length < 14 || pageWidth < 300) return null;
  const midMin = pageWidth * 0.42;
  const midMax = pageWidth * 0.58;
  const narrowLeft = lines.filter((l) => l.xMax <= pageWidth * 0.52 && l.xMin < pageWidth * 0.25);
  const narrowRight = lines.filter((l) => l.xMin >= pageWidth * 0.46 && l.xMax > pageWidth * 0.72);
  if (narrowLeft.length < 5 || narrowRight.length < 5) return null;

  // Check there is meaningful vertical overlap between left and right columns
  const leftMinY = Math.min(...narrowLeft.map((l) => l.y));
  const leftMaxY = Math.max(...narrowLeft.map((l) => l.y));
  const rightMinY = Math.min(...narrowRight.map((l) => l.y));
  const rightMaxY = Math.max(...narrowRight.map((l) => l.y));
  const overlap = Math.min(leftMaxY, rightMaxY) - Math.max(leftMinY, rightMinY);
  if (overlap < 100) return null;

  const leftEdge = Math.max(...narrowLeft.map((l) => l.xMax));
  const rightEdge = Math.min(...narrowRight.map((l) => l.xMin));
  if (rightEdge - leftEdge < 6) {
    // Allow slight noise; use median midpoint
    const mid = pageWidth / 2;
    return mid >= midMin && mid <= midMax ? mid : null;
  }
  const gutter = (leftEdge + rightEdge) / 2;
  return gutter >= midMin && gutter <= midMax ? gutter : pageWidth / 2;
}

function splitPdfLineAtGutter(line: PdfLine, gutterX: number, medianFont: number): [PdfLine | null, PdfLine | null] {
  const leftSpans = line.spans.filter((s) => s.x + s.width * 0.5 < gutterX);
  const rightSpans = line.spans.filter((s) => s.x + s.width * 0.5 >= gutterX);
  const toLine = (subset: PdfSpan[]): PdfLine | null => {
    if (subset.length === 0) return null;
    const grouped = groupSpansIntoLines(subset, medianFont);
    return grouped[0] || null;
  };
  return [toLine(leftSpans), toLine(rightSpans)];
}

function appendDehyphenatedRuns(target: InlineRun[], nextRuns: InlineRun[]): void {
  if (nextRuns.length === 0) return;
  if (target.length === 0) {
    target.push(...nextRuns);
    return;
  }
  const last = target[target.length - 1];
  const firstNext = nextRuns[0];
  if (/[a-zA-Z]-\s*$/.test(last.text) && /^[a-z]/.test(firstNext.text.trim())) {
    last.text = last.text.replace(/-\s*$/, '');
    target.push(...nextRuns);
  } else {
    target.push({ text: ' ' }, ...nextRuns);
  }
}

function linesToBlocks(lines: PdfLine[], medianFont: number, colWidth: number): LayoutBlock[] {
  if (lines.length === 0) return [];
  const blocks: LayoutBlock[] = [];
  let currentParaRuns: InlineRun[] = [];
  let lastLine: PdfLine | null = null;
  let pendingList: { ordered: boolean; items: ListItemBlock[] } | null = null;

  const flushPara = () => {
    const cleaned = trimRuns(currentParaRuns);
    if (cleaned.length > 0) {
      blocks.push({ type: 'paragraph', runs: cleaned });
    }
    currentParaRuns = [];
  };

  const flushList = () => {
    if (pendingList && pendingList.items.length > 0) {
      blocks.push({
        type: 'list',
        ordered: pendingList.ordered,
        items: pendingList.items,
      });
    }
    pendingList = null;
  };

  for (const line of lines) {
    const text = line.text;
    const runs = spansToRuns(line.spans, medianFont);
    if (!text || runs.length === 0) continue;

    // Heading detection via font size ratio or bold short section headers
    const allBold = line.spans.filter((s) => s.str.trim()).every((s) => s.bold);
    const ratio = medianFont > 0 ? line.fontSize / medianFont : 1;
    const isNumberedSection =
      /^(?:\d+(?:\.\d+){0,2}|[IVX]+)\.\s+[A-Z]/.test(text) && text.length < 110;
    const isKnownHeading =
      /^(abstract|abstrak|ringkasan|intisari|introduction|pendahuluan|methods?|metode|metodologi|results?|hasil|discussion|pembahasan|conclusions?|kesimpulan|simpulan|acknowledgments?|ucapan terima kasih|references|daftar pustaka|referensi|bibliography|lampiran|appendix)\s*:?$/i.test(
        text,
      );

    if (ratio >= 1.48 && text.length < 220) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: 1, runs });
      lastLine = line;
      continue;
    }
    if (ratio >= 1.24 && text.length < 180) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: 2, runs });
      lastLine = line;
      continue;
    }
    if ((ratio >= 1.12 || (allBold && (isNumberedSection || text.length < 95)) || isKnownHeading) && text.length < 140 && !/[.!?]$/.test(text)) {
      flushPara();
      flushList();
      blocks.push({ type: 'heading', level: isKnownHeading || isNumberedSection ? 2 : 3, runs });
      lastLine = line;
      continue;
    }

    // Bullet / numbered list item
    const bulletMatch = text.match(/^([•▪◦‣–—\-*])\s+(.+)/);
    const orderedMatch = text.match(/^(\[\d+\]|\d+[.)])\s+(.+)/);
    const isListLike = bulletMatch || (orderedMatch && orderedMatch[1].length <= 5 && text.length < 220);

    if (isListLike && !/^\[DOI-/i.test(text)) {
      flushPara();
      const ordered = Boolean(orderedMatch);
      const marker = orderedMatch ? orderedMatch[1] : undefined;
      if (!pendingList || pendingList.ordered !== ordered) {
        flushList();
        pendingList = { ordered, items: [] };
      }
      pendingList.items.push({
        level: 0,
        ordered,
        marker,
        runs,
      });
      lastLine = line;
      continue;
    }

    // Paragraph break heuristic (vertical gap, short prior line, or first-line indent)
    const yGap = lastLine ? Math.abs(lastLine.y - line.y) : 0;
    const normalLineStep = Math.max(medianFont * 1.2, 11);
    const hasBigGap = lastLine !== null && yGap > normalLineStep * 1.48;
    const prevWasShort = lastLine !== null && lastLine.xMax - lastLine.xMin < colWidth * 0.65 && /[.!?:"']$/.test(lastLine.text);
    const startsNewRef = /^\[\d+\]\s+/.test(text);

    if (hasBigGap || prevWasShort || startsNewRef) {
      flushPara();
      flushList();
    }

    if (pendingList) {
      // Continuation line of last list item if tight spacing
      if (!hasBigGap && yGap <= normalLineStep * 1.35) {
        const lastItem = pendingList.items[pendingList.items.length - 1];
        appendDehyphenatedRuns(lastItem.runs, runs);
        lastLine = line;
        continue;
      }
      flushList();
    }

    appendDehyphenatedRuns(currentParaRuns, runs);
    lastLine = line;
  }

  flushPara();
  flushList();
  return blocks;
}

export async function parsePdfLayout(buffer: Buffer): Promise<LayoutExtractionResult> {
  const uint8 = new Uint8Array(buffer);
  const proxy = await getDocumentProxy(uint8);
  const warnings: string[] = [];
  const extractedMeta: ExtractedManuscriptMeta = { authors: [], keywords: [] };

  try {
    const [metaRes, textRes, linkRes, inspectRes] = await Promise.all([
      getMeta(proxy).catch(() => null),
      extractTextItems(proxy),
      extractLinkItems(proxy).catch(() => ({ totalPages: 0, links: [] as Array<Array<{ url: string | null; bounds: { x: number; y: number; width: number; height: number } }>> })),
      inspectPages(proxy).catch(() => ({ totalPages: 0, pages: [] as Array<{ textLength: number; imageCoverage: number }> })),
    ]);

    if (metaRes?.info) {
      if (metaRes.info.Title && metaRes.info.Title.trim().length > 2) {
        extractedMeta.title = metaRes.info.Title.trim().slice(0, 240);
      }
      if (metaRes.info.Author && metaRes.info.Author.trim().length > 1) {
        for (const name of metaRes.info.Author.split(/;|,\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean)) {
          if (name.length <= 120) extractedMeta.authors.push({ name, orcid: '', affiliation: '' });
        }
      }
      if (metaRes.info.Subject && metaRes.info.Subject.trim().length > 20) {
        extractedMeta.abstract = metaRes.info.Subject.trim().slice(0, 2000);
      }
      if (metaRes.info.Keywords) {
        extractedMeta.keywords = metaRes.info.Keywords.split(/[;,]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
      }
    }

    const totalPages = Math.min(textRes.totalPages || textRes.items.length, MAX_PDF_PAGES);
    if (textRes.totalPages > MAX_PDF_PAGES) {
      warnings.push(`PDF has ${textRes.totalPages} pages; parsed the first ${MAX_PDF_PAGES} pages.`);
    }

    let scannedPages = 0;
    for (let i = 0; i < Math.min(inspectRes.pages.length, totalPages); i += 1) {
      const info = inspectRes.pages[i];
      if (info.imageCoverage > 0.65 && info.textLength < 40) {
        scannedPages += 1;
      }
    }
    if (scannedPages > 0) {
      warnings.push(
        `${scannedPages} page${scannedPages > 1 ? 's appear' : ' appears'} to be image-only/scanned. Use Original PDF view to inspect visually or run OCR before auditing citations.`,
      );
    }

    // Collect median body font size across all pages
    const fontSamples: number[] = [];
    for (let pIdx = 0; pIdx < totalPages; pIdx += 1) {
      for (const item of textRes.items[pIdx] || []) {
        if (item.str.trim().length >= 4 && item.fontSize > 4 && item.fontSize < 36) {
          fontSamples.push(item.fontSize);
        }
      }
    }
    const medianFont = median(fontSamples);

    const pages: LayoutPage[] = [];
    let twoColumnPageCount = 0;

    for (let pIdx = 0; pIdx < totalPages; pIdx += 1) {
      let widthPt = 595;
      let heightPt = 842;
      try {
        const pageObj = await proxy.getPage(pIdx + 1);
        const vp = pageObj.getViewport({ scale: 1 });
        widthPt = Math.round(vp.width);
        heightPt = Math.round(vp.height);
      } catch {
        // default A4
      }

      const pageLinks = (linkRes.links[pIdx] || []).filter((l) => Boolean(l.url && sanitizeHref(l.url)));
      const rawItems = textRes.items[pIdx] || [];
      const spans: PdfSpan[] = rawItems.map((item) => {
        const fam = item.fontFamily || '';
        const cx = item.x + item.width / 2;
        const cy = item.y + item.height / 2;
        let href: string | undefined;
        for (const lk of pageLinks) {
          if (
            cx >= lk.bounds.x - 2 &&
            cx <= lk.bounds.x + lk.bounds.width + 2 &&
            cy >= lk.bounds.y - 2 &&
            cy <= lk.bounds.y + lk.bounds.height + 2
          ) {
            href = sanitizeHref(lk.url);
            break;
          }
        }
        return {
          str: item.str,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          fontSize: item.fontSize || medianFont,
          fontFamily: fam,
          bold: isBoldFont(fam),
          italic: isItalicFont(fam),
          code: isMonoFont(fam),
          href,
        };
      });

      const allLines = groupSpansIntoLines(spans, medianFont);
      const gutterX = detectPdfColumnSplit(allLines, widthPt);

      if (gutterX !== null) {
        twoColumnPageCount += 1;
        const fullTop: PdfLine[] = [];
        const leftCol: PdfLine[] = [];
        const rightCol: PdfLine[] = [];
        const fullBottom: PdfLine[] = [];

        // Classify full-width lines vs split column lines
        const columnYValues: number[] = [];
        for (const line of allLines) {
          const crossesGutter = line.xMin < gutterX - 18 && line.xMax > gutterX + 18;
          if (!crossesGutter) {
            columnYValues.push(line.y);
          }
        }
        const firstColY = columnYValues.length > 0 ? Math.max(...columnYValues) : heightPt;
        const lastColY = columnYValues.length > 0 ? Math.min(...columnYValues) : 0;

        for (const line of allLines) {
          const crossesGutter = line.xMin < gutterX - 18 && line.xMax > gutterX + 18;
          if (crossesGutter && line.y >= firstColY - 6) {
            fullTop.push(line);
          } else if (crossesGutter && line.y <= lastColY + 6) {
            fullBottom.push(line);
          } else {
            const [leftPart, rightPart] = splitPdfLineAtGutter(line, gutterX, medianFont);
            if (leftPart) leftCol.push(leftPart);
            if (rightPart) rightCol.push(rightPart);
          }
        }

        const topBlocks = linesToBlocks(fullTop, medianFont, widthPt * 0.85);
        const leftBlocks = linesToBlocks(leftCol, medianFont, widthPt * 0.42);
        const rightBlocks = linesToBlocks(rightCol, medianFont, widthPt * 0.42);
        const bottomBlocks = linesToBlocks(fullBottom, medianFont, widthPt * 0.85);

        pages.push({
          pageNumber: pIdx + 1,
          widthPt,
          heightPt,
          columnLayout: 'two-column',
          blocks: [...topBlocks, ...leftBlocks, ...rightBlocks, ...bottomBlocks],
          columnBlocks: {
            fullWidthTop: topBlocks,
            left: leftBlocks,
            right: rightBlocks,
            fullWidthBottom: bottomBlocks,
          },
        });
      } else {
        pages.push({
          pageNumber: pIdx + 1,
          widthPt,
          heightPt,
          columnLayout: 'single',
          blocks: linesToBlocks(allLines, medianFont, widthPt * 0.82),
        });
      }
    }

    const mode: LayoutMode = twoColumnPageCount > 0 ? 'two-column' : 'paginated';
    const layout: ManuscriptLayout = {
      version: 1,
      format: 'pdf',
      mode,
      pageCount: pages.length,
      stats: computeStats(pages),
      pages,
    };

    return {
      contentText: layoutToPlainText(layout),
      layout,
      assets: [],
      extractedMeta,
      structuredCitations: [],
      warnings,
    };
  } finally {
    try {
      const destroyable = proxy as unknown as { destroy?: () => Promise<void> | void };
      await destroyable.destroy?.();
    } catch {
      // ignore cleanup error
    }
  }
}

// ---------- JATS XML Structured Parser (OJS / SINTA / PMC Standard) ----------

function extractInlineRunsFromXmlNode(
  node: XmlNode,
  opts?: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; sup?: boolean; sub?: boolean; code?: boolean; href?: string },
): InlineRun[] {
  const runs: InlineRun[] = [];
  for (const child of node.children) {
    if (typeof child === 'string') {
      const cleaned = child.replace(/[\r\n\t]+/g, ' ');
      if (cleaned) {
        runs.push({
          text: cleaned,
          ...(opts?.bold ? { bold: true } : {}),
          ...(opts?.italic ? { italic: true } : {}),
          ...(opts?.underline ? { underline: true } : {}),
          ...(opts?.strike ? { strike: true } : {}),
          ...(opts?.sup ? { superscript: true } : {}),
          ...(opts?.sub ? { subscript: true } : {}),
          ...(opts?.code ? { code: true } : {}),
          ...(opts?.href ? { href: opts.href } : {}),
        });
      }
    } else {
      const t = child.tag.toLowerCase();
      if (t === 'br') {
        runs.push({ text: '\n' });
      } else if (t === 'bold' || t === 'strong' || t === 'b') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, bold: true }));
      } else if (t === 'italic' || t === 'em' || t === 'i') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, italic: true }));
      } else if (t === 'underline' || t === 'u') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, underline: true }));
      } else if (t === 'sc' || t === 's' || t === 'del' || t === 'strike') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, strike: t !== 'sc' }));
      } else if (t === 'sup') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, sup: true }));
      } else if (t === 'sub') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, sub: true }));
      } else if (t === 'monospace' || t === 'code') {
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, code: true }));
      } else if (t === 'ext-link' || t === 'uri' || t === 'a') {
        const href = sanitizeHref(
          child.attrs['xlink:href'] || child.attrs['href'] || getNodeText(child),
        );
        runs.push(...extractInlineRunsFromXmlNode(child, { ...opts, href }));
      } else if (t === 'xref') {
        const txt = getNodeText(child).trim();
        if (txt) runs.push({ text: txt, ...(opts?.sup ? { superscript: true } : {}) });
      } else {
        runs.push(...extractInlineRunsFromXmlNode(child, opts));
      }
    }
  }
  return mergeAdjacentRuns(runs);
}

function parseGenericHtmlTable(tableNode: XmlNode): TableRowBlock[] {
  const rows: TableRowBlock[] = [];
  const collectRows = (container: XmlNode, forceHeader: boolean) => {
    for (const child of container.children) {
      if (!isXmlNode(child)) continue;
      const t = child.tag.toLowerCase();
      if (t === 'thead') collectRows(child, true);
      else if (t === 'tbody' || t === 'tfoot') collectRows(child, false);
      else if (t === 'tr') {
        const cells: TableCellBlock[] = [];
        let allTh = true;
        for (const c of child.children) {
          if (!isXmlNode(c)) continue;
          const ct = c.tag.toLowerCase();
          if (ct !== 'th' && ct !== 'td') continue;
          if (ct !== 'th') allTh = false;
          const colSpan = Number.parseInt(c.attrs['colspan'] || '1', 10) || 1;
          const rowSpan = Number.parseInt(c.attrs['rowspan'] || '1', 10) || 1;
          const align = parseInlineStyleAlign(c.attrs['style'] || c.attrs['align']);
          const runs = trimRuns(extractInlineRunsFromXmlNode(c));
          cells.push({
            runs,
            isHeader: forceHeader || ct === 'th',
            colSpan: colSpan > 1 ? Math.min(20, colSpan) : undefined,
            rowSpan: rowSpan > 1 ? Math.min(20, rowSpan) : undefined,
            align,
          });
        }
        if (cells.length > 0) {
          rows.push({ cells, isHeader: forceHeader || allTh });
        }
      }
    }
  };
  collectRows(tableNode, false);
  return rows;
}

function parseInlineStyleAlign(styleOrAlign: string | undefined): TextAlign | undefined {
  if (!styleOrAlign) return undefined;
  const m = styleOrAlign.match(/(?:text-align\s*:\s*)?(left|center|right|justify)\b/i);
  return m ? (m[1].toLowerCase() as TextAlign) : undefined;
}

export function parseJatsXmlLayout(xmlStr: string): LayoutExtractionResult {
  const tree = parseMarkupTree(xmlStr);
  const article = findChild(tree, 'article') || tree;
  const front = findChild(article, 'front');
  const articleMeta = findChild(front, 'article-meta');
  const journalMeta = findChild(front, 'journal-meta');
  const body = findChild(article, 'body');
  const back = findChild(article, 'back');

  const blocks: LayoutBlock[] = [];
  const extractedMeta: ExtractedManuscriptMeta = { authors: [], keywords: [] };
  const structuredCitations: StructuredCitationHint[] = [];

  const journalTitle = getNodeText(findAllDescendants(journalMeta, 'journal-title')[0]).trim();
  if (journalTitle) extractedMeta.journal = journalTitle.slice(0, 200);

  const titleEl = findAllDescendants(articleMeta, 'article-title')[0];
  if (titleEl) {
    const title = getNodeText(titleEl).replace(/\s+/g, ' ').trim();
    extractedMeta.title = title.slice(0, 240);
    blocks.push({ type: 'heading', level: 1, runs: trimRuns(extractInlineRunsFromXmlNode(titleEl)) });
  }

  for (const aid of findChildren(articleMeta, 'article-id')) {
    if (aid.attrs['pub-id-type'] === 'doi') {
      extractedMeta.doi = getNodeText(aid).trim().replace(/^https?:\/\/doi\.org\//i, '');
    }
  }

  // Extract contributors & ORCIDs
  const affMap = new Map<string, string>();
  for (const aff of findAllDescendants(articleMeta, 'aff')) {
    const affId = aff.attrs['id'];
    const txt = getNodeText(aff).replace(/\s+/g, ' ').trim();
    if (affId && txt) affMap.set(affId, txt);
  }
  for (const contrib of findAllDescendants(articleMeta, 'contrib')) {
    if (contrib.attrs['contrib-type'] && contrib.attrs['contrib-type'] !== 'author') continue;
    const given = getNodeText(findAllDescendants(contrib, 'given-names')[0]).trim();
    const surname = getNodeText(findAllDescendants(contrib, 'surname')[0]).trim();
    const fullName = [given, surname].filter(Boolean).join(' ').trim();
    if (!fullName) continue;
    let orcid = '';
    for (const cid of findAllDescendants(contrib, 'contrib-id')) {
      if ((cid.attrs['contrib-id-type'] || '').toLowerCase() === 'orcid') {
        const norm = normalizeOrcid(getNodeText(cid));
        if (isValidOrcid(norm)) orcid = norm;
      }
    }
    const xrefAff = findAllDescendants(contrib, 'xref').find((x) => x.attrs['ref-type'] === 'aff');
    const inlineAff = getNodeText(findAllDescendants(contrib, 'aff')[0]).replace(/\s+/g, ' ').trim();
    const affiliation = (xrefAff?.attrs['rid'] ? affMap.get(xrefAff.attrs['rid']) : '') || inlineAff || '';
    extractedMeta.authors.push({ name: fullName, orcid, affiliation });
  }

  const abstractEl = findChild(articleMeta, 'abstract');
  if (abstractEl) {
    const absText = getNodeText(abstractEl).replace(/\s+/g, ' ').trim();
    extractedMeta.abstract = absText.slice(0, 2000);
    blocks.push({ type: 'heading', level: 2, runs: [{ text: 'Abstract' }] });
    for (const p of findChildren(abstractEl, 'p')) {
      const runs = trimRuns(extractInlineRunsFromXmlNode(p));
      if (runs.length > 0) blocks.push({ type: 'paragraph', runs });
    }
    if (findChildren(abstractEl, 'p').length === 0 && absText) {
      blocks.push({ type: 'paragraph', runs: [{ text: absText }] });
    }
  }

  for (const kwd of findAllDescendants(articleMeta, 'kwd')) {
    const kw = getNodeText(kwd).trim();
    if (kw) extractedMeta.keywords.push(kw);
  }

  const walkBodyNode = (node: XmlNode, depth: number) => {
    for (const child of node.children) {
      if (!isXmlNode(child)) continue;
      const t = child.tag.toLowerCase();
      if (t === 'sec') {
        const secTitle = findChild(child, 'title');
        if (secTitle) {
          const level = Math.min(6, Math.max(2, depth)) as 2 | 3 | 4 | 5 | 6;
          blocks.push({ type: 'heading', level, runs: trimRuns(extractInlineRunsFromXmlNode(secTitle)) });
        }
        walkBodyNode(child, depth + 1);
      } else if (t === 'p') {
        const runs = trimRuns(extractInlineRunsFromXmlNode(child));
        if (runs.length > 0) blocks.push({ type: 'paragraph', runs });
      } else if (t === 'disp-quote') {
        const runs = trimRuns(extractInlineRunsFromXmlNode(child));
        if (runs.length > 0) blocks.push({ type: 'blockquote', runs });
      } else if (t === 'preformat') {
        const txt = getNodeText(child);
        if (txt.trim()) blocks.push({ type: 'code', text: txt.trim() });
      } else if (t === 'list') {
        const ordered = child.attrs['list-type'] === 'order' || child.attrs['list-type'] === 'alpha-lower';
        const items: ListItemBlock[] = findChildren(child, 'list-item').map((li) => ({
          level: 0,
          ordered,
          runs: trimRuns(extractInlineRunsFromXmlNode(li)),
        }));
        if (items.length > 0) blocks.push({ type: 'list', ordered, items });
      } else if (t === 'table-wrap') {
        const label = getNodeText(findChild(child, 'label')).trim();
        const caption = getNodeText(findChild(child, 'caption')).replace(/\s+/g, ' ').trim();
        const tableEl = findChild(child, 'table');
        if (tableEl) {
          const rows = parseGenericHtmlTable(tableEl);
          if (rows.length > 0) {
            blocks.push({
              type: 'table',
              caption: [label, caption].filter(Boolean).join(' — ') || undefined,
              rows,
            });
          }
        }
      } else if (t === 'fig') {
        const label = getNodeText(findChild(child, 'label')).trim();
        const caption = getNodeText(findChild(child, 'caption')).replace(/\s+/g, ' ').trim();
        if (label || caption) {
          blocks.push({
            type: 'blockquote',
            runs: [{ text: [label, caption].filter(Boolean).join(': '), italic: true }],
          });
        }
      }
    }
  };

  if (body) walkBodyNode(body, 2);

  // Structured references from <ref-list>
  const refList = findAllDescendants(back, 'ref-list')[0];
  if (refList) {
    const refs = findChildren(refList, 'ref');
    if (refs.length > 0) {
      blocks.push({ type: 'heading', level: 2, runs: [{ text: 'References' }] });
      const listItems: ListItemBlock[] = [];
      refs.forEach((ref, idx) => {
        const label = getNodeText(findChild(ref, 'label')).trim() || `[${idx + 1}]`;
        const marker = label.startsWith('[') ? label : `[${label.replace(/\.$/, '')}]`;
        const citEl = findChild(ref, 'element-citation') || findChild(ref, 'mixed-citation') || ref;
        const articleTitle = getNodeText(findAllDescendants(citEl, 'article-title')[0])
          .replace(/\s+/g, ' ')
          .trim();
        const journal = getNodeText(findAllDescendants(citEl, 'source')[0])
          .replace(/\s+/g, ' ')
          .trim();
        const year = getNodeText(findAllDescendants(citEl, 'year')[0]).trim();
        let doi = '';
        for (const pid of findAllDescendants(citEl, 'pub-id')) {
          if (pid.attrs['pub-id-type'] === 'doi') {
            doi = getNodeText(pid).trim().replace(/^https?:\/\/doi\.org\//i, '');
          }
        }
        const authorNames = findAllDescendants(citEl, 'name')
          .map((n) => {
            const s = getNodeText(findChild(n, 'surname')).trim();
            const g = getNodeText(findChild(n, 'given-names')).trim();
            return [s, g].filter(Boolean).join(', ');
          })
          .filter(Boolean);
        const authorsStr = authorNames.join('; ');
        const rawText = getNodeText(citEl).replace(/\s+/g, ' ').trim();
        const display =
          rawText.length > 10
            ? rawText
            : [authorsStr, year ? `(${year})` : '', articleTitle, journal, doi ? `https://doi.org/${doi}` : '']
                .filter(Boolean)
                .join('. ');

        listItems.push({
          level: 0,
          ordered: true,
          marker,
          runs: [{ text: display }],
        });
        structuredCitations.push({
          inline_marker: marker,
          raw_text: display.slice(0, 400),
          doi,
          arxiv_id: '',
          parsed_title: articleTitle.slice(0, 300),
          parsed_authors: authorsStr.slice(0, 240),
          parsed_year: year.slice(0, 16),
          journal: journal.slice(0, 200),
        });
      });
      blocks.push({ type: 'list', ordered: true, items: listItems });
    }
  }

  // Footnotes
  const fnNotes: FootnoteBlock[] = findAllDescendants(back, 'fn').map((fn, i) => ({
    id: fn.attrs['id'] || String(i + 1),
    label: getNodeText(findChild(fn, 'label')).trim() || String(i + 1),
    runs: trimRuns(extractInlineRunsFromXmlNode(fn)),
  })).filter((n) => n.runs.length > 0);
  if (fnNotes.length > 0) {
    blocks.push({ type: 'footnotes', items: fnNotes });
  }

  const pages: LayoutPage[] = [{ pageNumber: 1, columnLayout: 'single', blocks }];
  const layout: ManuscriptLayout = {
    version: 1,
    format: 'jats-xml',
    mode: 'structured',
    pageCount: 1,
    stats: computeStats(pages),
    pages,
  };

  return {
    contentText: layoutToPlainText(layout),
    layout,
    assets: [],
    extractedMeta,
    structuredCitations,
    warnings: [],
  };
}

// ---------- HTML Structured Parser ----------

export function parseHtmlLayout(htmlStr: string): LayoutExtractionResult {
  const tree = parseMarkupTree(htmlStr, { htmlMode: true });
  const extractedMeta: ExtractedManuscriptMeta = { authors: [], keywords: [] };

  // Extract Highwire Press / Google Scholar / OpenGraph meta tags used by OJS & SINTA
  for (const meta of findAllDescendants(tree, 'meta')) {
    const name = (meta.attrs['name'] || meta.attrs['property'] || '').toLowerCase();
    const content = (meta.attrs['content'] || '').trim();
    if (!content) continue;
    if (name === 'citation_title' || name === 'dc.title') extractedMeta.title = content.slice(0, 240);
    else if (name === 'citation_author' || name === 'dc.creator') {
      extractedMeta.authors.push({ name: content.slice(0, 120), orcid: '', affiliation: '' });
    } else if (name === 'citation_abstract' || name === 'dc.description' || name === 'description') {
      if (!extractedMeta.abstract) extractedMeta.abstract = content.slice(0, 2000);
    } else if (name === 'citation_journal_title') extractedMeta.journal = content.slice(0, 200);
    else if (name === 'citation_doi' || name === 'dc.identifier.doi') {
      extractedMeta.doi = content.replace(/^https?:\/\/doi\.org\//i, '').slice(0, 180);
    } else if (name === 'citation_keywords' || name === 'keywords') {
      extractedMeta.keywords.push(
        ...content.split(/[;,]/).map((k) => k.trim()).filter(Boolean),
      );
    }
  }

  const contentRoot =
    findAllDescendants(tree, 'article')[0] ||
    findAllDescendants(tree, 'main')[0] ||
    findAllDescendants(tree, 'body')[0] ||
    tree;

  const blocks: LayoutBlock[] = [];

  const collectListItems = (listNode: XmlNode, ordered: boolean, level: number, out: ListItemBlock[]) => {
    for (const child of listNode.children) {
      if (!isXmlNode(child) || child.tag !== 'li') continue;
      const inlineRuns: InlineRun[] = [];
      const nestedLists: XmlNode[] = [];
      for (const liChild of child.children) {
        if (isXmlNode(liChild) && (liChild.tag === 'ul' || liChild.tag === 'ol')) {
          nestedLists.push(liChild);
        } else if (typeof liChild === 'string') {
          inlineRuns.push({ text: liChild.replace(/[\r\n\t]+/g, ' ') });
        } else {
          inlineRuns.push(...extractInlineRunsFromXmlNode(liChild));
        }
      }
      const cleaned = trimRuns(inlineRuns);
      if (cleaned.length > 0) out.push({ level: Math.min(4, level), ordered, runs: cleaned });
      for (const nested of nestedLists) {
        collectListItems(nested, nested.tag === 'ol', level + 1, out);
      }
    }
  };

  const walk = (node: XmlNode) => {
    for (const child of node.children) {
      if (!isXmlNode(child)) continue;
      const t = child.tag;
      if (t === 'head' || t === 'nav' || t === 'iframe' || t === 'object' || t === 'embed' || t === 'form') {
        continue;
      }
      const hMatch = t.match(/^h([1-6])$/);
      if (hMatch) {
        const runs = trimRuns(extractInlineRunsFromXmlNode(child));
        if (runs.length > 0) {
          blocks.push({
            type: 'heading',
            level: Number(hMatch[1]) as 1 | 2 | 3 | 4 | 5 | 6,
            align: parseInlineStyleAlign(child.attrs['style'] || child.attrs['align']),
            runs,
          });
        }
      } else if (t === 'p') {
        const runs = trimRuns(extractInlineRunsFromXmlNode(child));
        if (runs.length > 0) {
          blocks.push({
            type: 'paragraph',
            align: parseInlineStyleAlign(child.attrs['style'] || child.attrs['align']),
            runs,
          });
        }
      } else if (t === 'blockquote') {
        const runs = trimRuns(extractInlineRunsFromXmlNode(child));
        if (runs.length > 0) blocks.push({ type: 'blockquote', runs });
      } else if (t === 'pre') {
        const txt = getNodeText(child).trim();
        if (txt) blocks.push({ type: 'code', text: txt });
      } else if (t === 'hr') {
        blocks.push({ type: 'hr' });
      } else if (t === 'ul' || t === 'ol') {
        const items: ListItemBlock[] = [];
        collectListItems(child, t === 'ol', 0, items);
        if (items.length > 0) blocks.push({ type: 'list', ordered: t === 'ol', items });
      } else if (t === 'table') {
        const caption = getNodeText(findChild(child, 'caption')).replace(/\s+/g, ' ').trim();
        const rows = parseGenericHtmlTable(child);
        if (rows.length > 0) {
          blocks.push({ type: 'table', caption: caption || undefined, rows });
        }
      } else if (t === 'figure') {
        const caption = getNodeText(findChild(child, 'figcaption')).replace(/\s+/g, ' ').trim();
        if (caption) {
          blocks.push({ type: 'blockquote', runs: [{ text: caption, italic: true }] });
        }
      } else {
        walk(child);
      }
    }
  };

  walk(contentRoot);
  const pages: LayoutPage[] = [{ pageNumber: 1, columnLayout: 'single', blocks }];
  const layout: ManuscriptLayout = {
    version: 1,
    format: 'html',
    mode: 'structured',
    pageCount: 1,
    stats: computeStats(pages),
    pages,
  };

  return {
    contentText: layoutToPlainText(layout),
    layout,
    assets: [],
    extractedMeta,
    structuredCitations: [],
    warnings: [],
  };
}

// ---------- Markdown & Plain Text Structured Parser ----------

export function parseInlineMarkdown(line: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const tokenRe =
    /(\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|_([^_\n]+)_|~~([^~]+)~~|<sup>([^<]+)<\/sup>|<sub>([^<]+)<\/sub>)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      runs.push({ text: line.slice(lastIdx, match.index) });
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      const href = sanitizeHref(match[3]);
      runs.push({ text: match[2], ...(href ? { href } : {}) });
    } else if (match[4] !== undefined) {
      runs.push({ text: match[4], code: true });
    } else if (match[5] !== undefined) {
      runs.push({ text: match[5], bold: true, italic: true });
    } else if (match[6] !== undefined || match[7] !== undefined) {
      runs.push({ text: match[6] ?? match[7], bold: true });
    } else if (match[8] !== undefined || match[9] !== undefined) {
      runs.push({ text: match[8] ?? match[9], italic: true });
    } else if (match[10] !== undefined) {
      runs.push({ text: match[10], strike: true });
    } else if (match[11] !== undefined) {
      runs.push({ text: match[11], superscript: true });
    } else if (match[12] !== undefined) {
      runs.push({ text: match[12], subscript: true });
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < line.length) {
    runs.push({ text: line.slice(lastIdx) });
  }
  return mergeAdjacentRuns(runs);
}

function splitMarkdownTableRow(row: string): string[] {
  const cleaned = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return cleaned.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): TextAlign[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return null;
  const parts = splitMarkdownTableRow(trimmed);
  if (parts.length === 0) return null;
  const aligns: TextAlign[] = [];
  for (const part of parts) {
    if (!/^:?-{2,}:?$/.test(part.replace(/\s/g, ''))) return null;
    const p = part.replace(/\s/g, '');
    if (p.startsWith(':') && p.endsWith(':')) aligns.push('center');
    else if (p.endsWith(':')) aligns.push('right');
    else aligns.push('left');
  }
  return aligns;
}

export function parseMarkdownOrTextLayout(
  rawText: string,
  format: 'markdown' | 'text' = 'markdown',
): LayoutExtractionResult {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: LayoutBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || undefined;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language: lang, text: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Markdown heading
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        runs: parseInlineMarkdown(headingMatch[2]),
      });
      i += 1;
      continue;
    }

    // Plain-text academic section headings
    if (
      format === 'text' &&
      trimmed.length < 110 &&
      (/^(ABSTRACT|ABSTRAK|RINGKASAN|INTISARI|INTRODUCTION|PENDAHULUAN|METHODS?|METODE|METODOLOGI|RESULTS?|HASIL|DISCUSSION|PEMBAHASAN|CONCLUSIONS?|KESIMPULAN|SIMPULAN|ACKNOWLEDGMENTS?|UCAPAN TERIMA KASIH|REFERENCES|DAFTAR PUSTAKA|REFERENSI|BIBLIOGRAPHY)\s*:?$/i.test(
        trimmed,
      ) ||
        (/^[A-Z0-9][A-Z0-9\s.&,:–-]{4,70}$/.test(trimmed) && /[A-Z]{3}/.test(trimmed)))
    ) {
      blocks.push({ type: 'heading', level: 2, runs: [{ text: trimmed }] });
      i += 1;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length) {
      const aligns = isTableSeparatorLine(lines[i + 1]);
      if (aligns) {
        const headerCells = splitMarkdownTableRow(trimmed).map((cell, cIdx): TableCellBlock => ({
          runs: parseInlineMarkdown(cell),
          isHeader: true,
          align: aligns[cIdx] || 'left',
        }));
        const rows: TableRowBlock[] = [{ cells: headerCells, isHeader: true }];
        i += 2;
        while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 0) {
          const dataCells = splitMarkdownTableRow(lines[i]).map((cell, cIdx): TableCellBlock => ({
            runs: parseInlineMarkdown(cell),
            align: aligns[cIdx] || 'left',
          }));
          rows.push({ cells: dataCells, isHeader: false });
          i += 1;
        }
        blocks.push({ type: 'table', rows });
        continue;
      }
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', runs: parseInlineMarkdown(quoteLines.join(' ')) });
      continue;
    }

    // Ordered / unordered list
    const listMatch = line.match(/^(\s*)([-*+]|(\d+)[.)])\s+(.+)$/);
    if (listMatch) {
      const ordered = Boolean(listMatch[3]);
      const items: ListItemBlock[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|(\d+)[.)])\s+(.+)$/);
        if (!m) break;
        const itemOrdered = Boolean(m[3]);
        const level = Math.min(4, Math.floor((m[1] || '').length / 2));
        items.push({
          level,
          ordered: itemOrdered,
          marker: itemOrdered ? `${m[3]}.` : undefined,
          runs: parseInlineMarkdown(m[4]),
        });
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (join contiguous non-empty lines cleanly)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      const nt = next.trim();
      if (
        !nt ||
        /^#{1,6}\s/.test(nt) ||
        /^```/.test(nt) ||
        /^>/.test(nt) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nt) ||
        /^(\s*)([-*+]|(\d+)[.)])\s+/.test(next) ||
        /^\[\d+\]\s+/.test(nt) ||
        (nt.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]) !== null)
      ) {
        break;
      }
      paraLines.push(nt);
      i += 1;
    }
    const joined = paraLines.reduce((acc, curr) => {
      if (!acc) return curr;
      if (/[a-zA-Z]-$/.test(acc) && /^[a-z]/.test(curr)) {
        return acc.slice(0, -1) + curr;
      }
      return `${acc} ${curr}`;
    }, '');
    blocks.push({ type: 'paragraph', runs: parseInlineMarkdown(joined) });
  }

  const pages: LayoutPage[] = [{ pageNumber: 1, columnLayout: 'single', blocks }];
  const layout: ManuscriptLayout = {
    version: 1,
    format,
    mode: 'structured',
    pageCount: 1,
    stats: computeStats(pages),
    pages,
  };

  return {
    contentText: normalized.trim().slice(0, MAX_EXTRACTED_TEXT_CHARS),
    layout,
    assets: [],
    extractedMeta: { authors: [], keywords: [] },
    structuredCitations: [],
    warnings: [],
  };
}
