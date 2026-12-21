import React from 'react';
import type {
  CitationRecord,
  InlineRun,
  LayoutBlock,
  LayoutPage,
  ManuscriptLayout,
  TextAlign,
} from '../types/provenance';

interface LayoutDocumentRendererProps {
  docId: string;
  layout: ManuscriptLayout | null;
  fallbackText: string;
  preserveLayout: boolean;
  citations: CitationRecord[];
  highlightedMarker: string | null;
  onSelectCitationMarker: (marker: string) => void;
}

const SAFE_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function getSafeHref(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') {
      return u.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function alignClass(align: TextAlign | undefined): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  if (align === 'justify') return 'text-justify';
  return 'text-left';
}

function expandBracketMarkers(rawBracket: string): string[] {
  const inner = rawBracket.slice(1, -1).replace(/[\u2013\u2014]/g, '-');
  const markers: string[] = [];
  for (const part of inner.split(',')) {
    const p = part.trim();
    const range = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number.parseInt(range[1], 10);
      const end = Number.parseInt(range[2], 10);
      if (end >= start && end - start <= 25) {
        for (let n = start; n <= end; n += 1) markers.push(`[${n}]`);
      }
    } else if (/^\d+$/.test(p)) {
      markers.push(`[${p}]`);
    }
  }
  return markers;
}

function renderTextWithCitations(
  text: string,
  citationByMarker: Map<string, CitationRecord>,
  highlightedMarker: string | null,
  onSelectCitationMarker: (marker: string) => void,
  keyPrefix: string,
): React.ReactNode {
  const parts = text.split(/(\[\d+(?:\s*(?:,|-|\u2013|\u2014)\s*\d+)*\])/g);
  return parts.map((part, idx) => {
    if (/^\[\d+(?:\s*(?:,|-|\u2013|\u2014)\s*\d+)*\]$/.test(part)) {
      const expanded = expandBracketMarkers(part);
      const matchedCits = expanded
        .map((m) => citationByMarker.get(m))
        .filter((c): c is CitationRecord => Boolean(c));
      const primaryMarker = expanded[0] || part;
      const isActive =
        highlightedMarker === part || (highlightedMarker ? expanded.includes(highlightedMarker) : false);

      let status: CitationRecord['status'] | undefined;
      if (matchedCits.some((c) => c.status === 'retracted' || c.is_retracted)) status = 'retracted';
      else if (matchedCits.some((c) => c.status === 'not_found')) status = 'not_found';
      else if (matchedCits.some((c) => c.status === 'mismatch')) status = 'mismatch';
      else if (matchedCits.length > 0 && matchedCits.every((c) => c.status === 'verified')) {
        status = 'verified';
      }

      let colorClass =
        'text-neutral-800 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:border-[#00a663] dark:hover:border-[#00dc82]';
      if (status === 'verified') {
        colorClass = isActive
          ? 'text-white dark:text-[#171717] bg-[#00a663] dark:bg-[#00dc82] border border-transparent'
          : 'text-[#006b40] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] hover:border-[#00a663] dark:hover:border-[#00dc82]';
      } else if (status === 'mismatch') {
        colorClass = isActive
          ? 'text-white dark:text-[#171717] bg-amber-600 dark:bg-[#fdc700] border border-transparent'
          : 'text-amber-800 dark:text-[#fdc700] bg-amber-50 dark:bg-[#241f09] border border-amber-300 dark:border-[#594b0e] hover:border-amber-500';
      } else if (status === 'not_found' || status === 'retracted') {
        colorClass = isActive
          ? 'text-white dark:text-[#171717] bg-red-600 dark:bg-[#ff6467] border border-transparent'
          : 'text-red-800 dark:text-[#ff9ea0] bg-red-50 dark:bg-[#231213] border border-red-300 dark:border-[#5b2325] hover:border-red-500';
      }

      const citTitle = matchedCits[0]
        ? `${matchedCits[0].status.toUpperCase()}: ${matchedCits[0].parsed_title || matchedCits[0].doi}`
        : part;

      return (
        <button
          key={`${keyPrefix}-cit-${idx}`}
          type="button"
          onClick={() => onSelectCitationMarker(primaryMarker)}
          title={citTitle}
          className={`inline-block font-mono text-[11px] font-medium px-1 py-0.5 mx-0.5 rounded-[4px] transition-colors cursor-pointer align-baseline leading-none ${colorClass}`}
        >
          {part}
        </button>
      );
    }
    return <React.Fragment key={`${keyPrefix}-txt-${idx}`}>{part}</React.Fragment>;
  });
}

function renderInlineRuns(
  runs: InlineRun[],
  citationByMarker: Map<string, CitationRecord>,
  highlightedMarker: string | null,
  onSelectCitationMarker: (marker: string) => void,
  keyPrefix: string,
): React.ReactNode {
  return runs.map((run, idx) => {
    const rk = `${keyPrefix}-r-${idx}`;
    const safeHref = getSafeHref(run.href);
    const content: React.ReactNode = run.code ? (
      <code className="font-mono text-[0.875em] px-1 py-0.5 rounded-[4px] bg-neutral-100 dark:bg-[#171717] border border-neutral-200 dark:border-[#262626] text-neutral-900 dark:text-[#e5e5e5]">
        {run.text}
      </code>
    ) : (
      renderTextWithCitations(
        run.text,
        citationByMarker,
        highlightedMarker,
        onSelectCitationMarker,
        rk,
      )
    );

    let node: React.ReactNode = content;
    if (run.footnoteRef) {
      node = (
        <sup className="font-mono text-[10px] text-[#008a52] dark:text-[#00dc82] ml-0.5">
          [{run.footnoteRef.replace(/^en_/, 'e')}]
        </sup>
      );
    } else {
      if (run.bold) node = <strong className="font-semibold text-neutral-950 dark:text-white">{node}</strong>;
      if (run.italic) node = <em className="italic">{node}</em>;
      if (run.underline) node = <u className="underline underline-offset-2">{node}</u>;
      if (run.strike) node = <s className="line-through opacity-75">{node}</s>;
      if (run.superscript) node = <sup className="text-[0.75em] align-super">{node}</sup>;
      if (run.subscript) node = <sub className="text-[0.75em] align-sub">{node}</sub>;
      if (run.color && SAFE_HEX_RE.test(run.color)) {
        node = <span className="text-neutral-900 dark:text-[#e5e5e5]">{node}</span>;
      }
      if (safeHref) {
        node = (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#008a52] dark:text-[#00dc82] underline decoration-[#00a663]/40 dark:decoration-[#00dc82]/40 hover:decoration-current break-words"
          >
            {node}
          </a>
        );
      }
    }

    return <React.Fragment key={rk}>{node}</React.Fragment>;
  });
}

// Lightweight client-side Markdown fallback for legacy docs or newly edited source text
function parseClientFallbackBlocks(text: string): LayoutBlock[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: LayoutBlock[] = [];
  let i = 0;

  const inlineRuns = (raw: string): InlineRun[] => {
    const out: InlineRun[] = [];
    const re = /(`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      if (m.index > last) out.push({ text: raw.slice(last, m.index) });
      if (m[2] !== undefined) out.push({ text: m[2], code: true });
      else if (m[3] !== undefined) out.push({ text: m[3], bold: true });
      else if (m[4] !== undefined) out.push({ text: m[4], italic: true });
      last = m.index + m[0].length;
    }
    if (last < raw.length) out.push({ text: raw.slice(last) });
    return out;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      continue;
    }
    const hm = trimmed.match(/^(#{1,6})\s+(.+)/);
    if (hm) {
      blocks.push({
        type: 'heading',
        level: hm[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        runs: inlineRuns(hm[2]),
      });
      i += 1;
      continue;
    }
    if (trimmed.includes('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(lines[i + 1].trim())) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const rows = [
        {
          isHeader: true,
          cells: splitRow(trimmed).map((c) => ({ runs: inlineRuns(c), isHeader: true })),
        },
      ];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push({
          isHeader: false,
          cells: splitRow(lines[i]).map((c) => ({ runs: inlineRuns(c), isHeader: false })),
        });
        i += 1;
      }
      blocks.push({ type: 'table', rows });
      continue;
    }
    if (trimmed.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        q.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', runs: inlineRuns(q.join(' ')) });
      continue;
    }
    const lm = line.match(/^(\s*)([-*+]|(\d+)\.)\s+(.+)/);
    if (lm) {
      const ordered = Boolean(lm[3]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|(\d+)\.)\s+(.+)/);
        if (!m) break;
        items.push({
          level: Math.min(4, Math.floor((m[1] || '').length / 2)),
          ordered: Boolean(m[3]),
          marker: m[3] ? `${m[3]}.` : undefined,
          runs: inlineRuns(m[4]),
        });
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }
    blocks.push({ type: 'paragraph', runs: inlineRuns(trimmed) });
    i += 1;
  }
  return blocks;
}

export const LayoutDocumentRenderer: React.FC<LayoutDocumentRendererProps> = ({
  docId,
  layout,
  fallbackText,
  preserveLayout,
  citations,
  highlightedMarker,
  onSelectCitationMarker,
}) => {
  const citationByMarker = new Map<string, CitationRecord>();
  for (const c of citations) {
    if (c.inline_marker) citationByMarker.set(c.inline_marker, c);
  }

  const renderBlock = (block: LayoutBlock, key: string, compact = false): React.ReactNode => {
    switch (block.type) {
      case 'heading': {
        const cls = alignClass(block.align);
        const content = renderInlineRuns(
          block.runs,
          citationByMarker,
          highlightedMarker,
          onSelectCitationMarker,
          key,
        );
        if (block.level === 1) {
          return (
            <h2
              key={key}
              className={`font-display ${compact ? 'text-lg' : 'text-xl lg:text-2xl'} font-medium tracking-[-0.02em] text-neutral-950 dark:text-white mt-5 mb-2.5 leading-snug ${cls}`}
            >
              {content}
            </h2>
          );
        }
        if (block.level === 2) {
          return (
            <h3
              key={key}
              className={`font-display ${compact ? 'text-base' : 'text-lg lg:text-xl'} font-medium tracking-[-0.015em] text-neutral-950 dark:text-white mt-6 mb-2 pt-3 border-t border-neutral-200 dark:border-[#262626] ${cls}`}
            >
              {content}
            </h3>
          );
        }
        if (block.level === 3) {
          return (
            <h4
              key={key}
              className={`font-sans text-sm font-semibold text-neutral-900 dark:text-[#e5e5e5] mt-4 mb-1.5 ${cls}`}
            >
              {content}
            </h4>
          );
        }
        return (
          <h5
            key={key}
            className={`font-sans text-xs font-semibold uppercase tracking-wide text-neutral-700 dark:text-[#d4d4d4] mt-4 mb-1.5 ${cls}`}
          >
            {content}
          </h5>
        );
      }

      case 'paragraph': {
        const indentCls =
          preserveLayout && (block.indentLeftPt || 0) >= 18
            ? 'pl-5'
            : preserveLayout && (block.firstLineIndentPt || 0) >= 14
              ? 'indent-6'
              : '';
        return (
          <p
            key={key}
            className={`${compact ? 'text-[13px] leading-[1.6]' : 'text-[14.5px] leading-[1.72]'} text-neutral-800 dark:text-[#e5e5e5] mb-2.5 ${alignClass(preserveLayout ? block.align : 'left')} ${indentCls}`}
          >
            {renderInlineRuns(
              block.runs,
              citationByMarker,
              highlightedMarker,
              onSelectCitationMarker,
              key,
            )}
          </p>
        );
      }

      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="my-3 pl-4 border-l-2 border-[#00a663] dark:border-[#00dc82] text-sm italic text-neutral-700 dark:text-[#d4d4d4] leading-relaxed"
          >
            {renderInlineRuns(
              block.runs,
              citationByMarker,
              highlightedMarker,
              onSelectCitationMarker,
              key,
            )}
          </blockquote>
        );

      case 'code':
        return (
          <pre
            key={key}
            className="my-3 p-3.5 bg-neutral-100 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px] font-mono text-xs text-neutral-900 dark:text-[#e5e5e5] overflow-x-auto leading-relaxed"
          >
            <code>{block.text}</code>
          </pre>
        );

      case 'list':
        return (
          <div key={key} className="my-2.5 space-y-1.5">
            {block.items.map((item, idx) => {
              const padCls =
                item.level === 0
                  ? ''
                  : item.level === 1
                    ? 'pl-5'
                    : item.level === 2
                      ? 'pl-10'
                      : 'pl-14';
              return (
                <div
                  key={`${key}-li-${idx}`}
                  className={`flex items-start gap-2.5 ${compact ? 'text-[13px] leading-[1.55]' : 'text-[14.5px] leading-[1.65]'} text-neutral-800 dark:text-[#e5e5e5] ${padCls}`}
                >
                  <span className="shrink-0 font-mono text-xs text-neutral-500 dark:text-[#a1a1a1] mt-1 select-none min-w-[1.25rem]">
                    {item.ordered ? item.marker || `${idx + 1}.` : '•'}
                  </span>
                  <div className="min-w-0 flex-1">
                    {renderInlineRuns(
                      item.runs,
                      citationByMarker,
                      highlightedMarker,
                      onSelectCitationMarker,
                      `${key}-li-${idx}`,
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        );

      case 'table':
        return (
          <div key={key} className="my-4 space-y-1.5">
            {block.caption && (
              <div className="text-xs font-medium text-neutral-600 dark:text-[#a1a1a1]">
                {block.caption}
              </div>
            )}
            <div className="overflow-x-auto border border-neutral-200 dark:border-[#262626] rounded-[6px]">
              <table className="w-full border-collapse text-xs">
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={`${key}-r-${rIdx}`}
                      className={
                        row.isHeader
                          ? 'bg-neutral-100/90 dark:bg-[#171717] border-b border-neutral-300 dark:border-[#404040]'
                          : 'border-b last:border-b-0 border-neutral-200 dark:border-[#262626] hover:bg-neutral-50/70 dark:hover:bg-[#141414]'
                      }
                    >
                      {row.cells.map((cell, cIdx) => {
                        const Tag = cell.isHeader || row.isHeader ? 'th' : 'td';
                        return (
                          <Tag
                            key={`${key}-r-${rIdx}-c-${cIdx}`}
                            colSpan={cell.colSpan}
                            rowSpan={cell.rowSpan}
                            className={`px-3 py-2 align-top border-r last:border-r-0 border-neutral-200 dark:border-[#262626] ${
                              cell.isHeader || row.isHeader
                                ? 'font-semibold text-neutral-950 dark:text-white'
                                : 'text-neutral-800 dark:text-[#e5e5e5]'
                            } ${alignClass(cell.align)}`}
                          >
                            {cell.paragraphs && cell.paragraphs.length > 1
                              ? cell.paragraphs.map((p, pIdx) => (
                                  <div
                                    key={`${key}-r-${rIdx}-c-${cIdx}-p-${pIdx}`}
                                    className={`${alignClass(p.align)} mb-1 last:mb-0`}
                                  >
                                    {renderInlineRuns(
                                      p.runs,
                                      citationByMarker,
                                      highlightedMarker,
                                      onSelectCitationMarker,
                                      `${key}-r-${rIdx}-c-${cIdx}-p-${pIdx}`,
                                    )}
                                  </div>
                                ))
                              : renderInlineRuns(
                                  cell.runs,
                                  citationByMarker,
                                  highlightedMarker,
                                  onSelectCitationMarker,
                                  `${key}-r-${rIdx}-c-${cIdx}`,
                                )}
                          </Tag>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'image': {
        const imgUrl = `/api/documents/${encodeURIComponent(docId)}/assets/${encodeURIComponent(block.assetId)}`;
        return (
          <figure
            key={key}
            className={`my-4 flex flex-col ${
              block.align === 'left'
                ? 'items-start'
                : block.align === 'right'
                  ? 'items-end'
                  : 'items-center'
            }`}
          >
            <img
              src={imgUrl}
              alt={block.alt || block.caption || 'Embedded manuscript figure'}
              loading="lazy"
              className="max-w-full max-h-[420px] object-contain rounded-[6px] border border-neutral-200 dark:border-[#262626] bg-white"
            />
            {(block.caption || block.alt) && (
              <figcaption className="mt-1.5 text-xs text-neutral-500 dark:text-[#a1a1a1] text-center max-w-prose">
                {block.caption || block.alt}
              </figcaption>
            )}
          </figure>
        );
      }

      case 'hr':
        return <hr key={key} className="my-5 border-neutral-200 dark:border-[#262626]" />;

      case 'page_break':
        return null;

      case 'footnotes':
        return (
          <section
            key={key}
            className="mt-6 pt-4 border-t border-neutral-200 dark:border-[#262626] space-y-1.5"
          >
            <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#737373]">
              Footnotes &amp; Notes
            </div>
            {block.items.map((fn, idx) => (
              <div
                key={`${key}-fn-${idx}`}
                className="flex items-start gap-2 text-xs text-neutral-600 dark:text-[#a1a1a1] leading-relaxed"
              >
                <span className="font-mono text-[#008a52] dark:text-[#00dc82] shrink-0">
                  [{fn.label}]
                </span>
                <div className="min-w-0">
                  {renderInlineRuns(
                    fn.runs,
                    citationByMarker,
                    highlightedMarker,
                    onSelectCitationMarker,
                    `${key}-fn-${idx}`,
                  )}
                </div>
              </div>
            ))}
          </section>
        );

      default:
        return null;
    }
  };

  const renderPage = (page: LayoutPage, totalPages: number) => {
    const isTwoCol = preserveLayout && page.columnLayout === 'two-column' && page.columnBlocks;
    const bodyContent = isTwoCol && page.columnBlocks ? (
      <div className="space-y-4">
        {page.columnBlocks.fullWidthTop.length > 0 && (
          <div>
            {page.columnBlocks.fullWidthTop.map((b, i) =>
              renderBlock(b, `p${page.pageNumber}-top-${i}`, true),
            )}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <div className="min-w-0">
            {page.columnBlocks.left.map((b, i) =>
              renderBlock(b, `p${page.pageNumber}-left-${i}`, true),
            )}
          </div>
          <div className="min-w-0 md:border-l md:border-neutral-200 md:dark:border-[#262626] md:pl-6">
            {page.columnBlocks.right.map((b, i) =>
              renderBlock(b, `p${page.pageNumber}-right-${i}`, true),
            )}
          </div>
        </div>
        {page.columnBlocks.fullWidthBottom.length > 0 && (
          <div className="pt-2 border-t border-neutral-100 dark:border-[#1e1e1e]">
            {page.columnBlocks.fullWidthBottom.map((b, i) =>
              renderBlock(b, `p${page.pageNumber}-bot-${i}`, true),
            )}
          </div>
        )}
      </div>
    ) : (
      <div>
        {page.blocks.map((b, i) => renderBlock(b, `p${page.pageNumber}-b-${i}`, false))}
      </div>
    );

    if (preserveLayout && totalPages > 1) {
      return (
        <div
          key={`page-${page.pageNumber}`}
          className="bg-white dark:bg-[#0d0d0d] border border-neutral-200 dark:border-[#262626] rounded-[8px] p-5 lg:p-7 space-y-3"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 dark:text-[#737373] border-b border-neutral-100 dark:border-[#1e1e1e] pb-2 tabular-nums">
            <span>
              Page {page.pageNumber} / {totalPages}
            </span>
            {isTwoCol && <span>2-Column Layout</span>}
          </div>
          {bodyContent}
        </div>
      );
    }

    return (
      <div key={`page-${page.pageNumber}`} className={totalPages > 1 ? 'mb-6' : ''}>
        {bodyContent}
      </div>
    );
  };

  if (!layout || layout.pages.length === 0) {
    const fallbackBlocks = parseClientFallbackBlocks(fallbackText);
    return (
      <div className="max-w-prose">
        {fallbackBlocks.map((b, i) => renderBlock(b, `fb-${i}`, false))}
      </div>
    );
  }

  // Filter duplicate leading H1 in clean reading mode since title is already rendered above
  return (
    <div className={preserveLayout && layout.pages.length > 1 ? 'space-y-5' : preserveLayout && layout.mode === 'two-column' ? '' : 'max-w-prose'}>
      {layout.pages.map((page) => renderPage(page, layout.pages.length))}
    </div>
  );
};
