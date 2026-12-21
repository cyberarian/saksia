import type { CitationRecord, CitationStatus } from '../src/types/provenance.ts';

const USER_AGENT = 'Saksia/1.0 (mailto:provenance@saksia.org)';
const MAX_CITATIONS_PER_AUDIT = 60;
const REGISTRY_CONCURRENCY = 4;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

interface RegistryHit {
  source: string;
  title: string;
  authors: string;
  year: string;
  journal: string;
  doi: string;
  isRetracted: boolean;
}

interface LookupResult {
  hit: RegistryHit | null;
  hadError: boolean;
}

interface CacheEntry {
  expiresAt: number;
  value: RegistryHit | null;
}

const registryCache = new Map<string, CacheEntry>();

function extractYear(raw: string): number | null {
  const match = (raw || '').match(/(?<!\d)((?:19|20)\d{2})(?!\d)/);
  return match ? Number(match[1]) : null;
}

function getCached(key: string): RegistryHit | null | undefined {
  const entry = registryCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    registryCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached(key: string, value: RegistryHit | null): void {
  if (registryCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = registryCache.keys().next().value;
    if (oldestKey) registryCache.delete(oldestKey);
  }
  registryCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function isSafeDoi(doi: string): boolean {
  return /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/.test(doi);
}

function isSafeArxivId(arxivId: string): boolean {
  return /^(\d{4}\.\d{4,5}(v\d+)?|[a-z-]+(\.[A-Z]{2})?\/\d{7}(v\d+)?)$/i.test(arxivId);
}

function normalizeTokens(input: string): string[] {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

function titleSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeTokens(a));
  const tb = new Set(normalizeTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection += 1;
  }
  const union = new Set([...ta, ...tb]).size;
  return intersection / union;
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, application/atom+xml' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function lookupCrossrefByDoi(doi: string): Promise<LookupResult> {
  const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, '').trim();
  if (!isSafeDoi(cleanDoi)) return { hit: null, hadError: false };

  const cacheKey = `cr:doi:${cleanDoi.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached !== undefined) return { hit: cached, hadError: false };

  try {
    const res = await fetchWithTimeout(
      `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`,
    );
    if (res.status === 404) {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }
    if (!res.ok) return { hit: null, hadError: true };
    const json = (await res.json()) as {
      message?: {
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        'container-title'?: string[];
        published?: { 'date-parts'?: number[][] };
        'published-print'?: { 'date-parts'?: number[][] };
        'published-online'?: { 'date-parts'?: number[][] };
        'update-to'?: Array<{ type?: string }>;
      };
    };
    const m = json.message;
    if (!m) return { hit: null, hadError: false };

    const title = m.title?.[0] || '';
    const authors = (m.author || [])
      .slice(0, 5)
      .map((a) => [a.given, a.family].filter(Boolean).join(' '))
      .join(', ');
    const dateParts =
      m.published?.['date-parts']?.[0] ||
      m['published-print']?.['date-parts']?.[0] ||
      m['published-online']?.['date-parts']?.[0] ||
      [];
    const year = dateParts[0] ? String(dateParts[0]) : '';
    const journal = m['container-title']?.[0] || '';
    const isRetracted = Boolean(
      m['update-to']?.some((u) => (u.type || '').toLowerCase().includes('retract')),
    );

    const hit: RegistryHit = {
      source: 'Crossref',
      title,
      authors,
      year,
      journal,
      doi: cleanDoi,
      isRetracted,
    };
    setCached(cacheKey, hit);
    return { hit, hadError: false };
  } catch {
    return { hit: null, hadError: true };
  }
}

async function lookupOpenAlex(doi: string, titleQuery: string): Promise<LookupResult> {
  const cleanDoi = doi ? doi.replace(/^https?:\/\/doi\.org\//i, '').trim() : '';
  if (cleanDoi && !isSafeDoi(cleanDoi)) return { hit: null, hadError: false };
  const trimmedQuery = titleQuery.trim().slice(0, 200);
  if (!cleanDoi && trimmedQuery.length < 8) return { hit: null, hadError: false };

  const cacheKey = cleanDoi
    ? `oa:doi:${cleanDoi.toLowerCase()}`
    : `oa:q:${trimmedQuery.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached !== undefined) return { hit: cached, hadError: false };

  try {
    const url = cleanDoi
      ? `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(cleanDoi)}`
      : `https://api.openalex.org/works?search=${encodeURIComponent(trimmedQuery)}&per-page=1`;
    const res = await fetchWithTimeout(url);
    if (res.status === 404) {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }
    if (!res.ok) return { hit: null, hadError: true };
    const data = (await res.json()) as {
      title?: string;
      publication_year?: number;
      is_retracted?: boolean;
      doi?: string;
      primary_location?: { source?: { display_name?: string } };
      authorships?: Array<{ author?: { display_name?: string } }>;
      results?: Array<{
        title?: string;
        publication_year?: number;
        is_retracted?: boolean;
        doi?: string;
        primary_location?: { source?: { display_name?: string } };
        authorships?: Array<{ author?: { display_name?: string } }>;
      }>;
    };

    const work = cleanDoi ? data : data.results?.[0];
    if (!work || typeof work.title !== 'string' || !work.title.trim()) {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }

    const authors = (work.authorships || [])
      .slice(0, 5)
      .map((a) => a.author?.display_name)
      .filter(Boolean)
      .join(', ');

    const hit: RegistryHit = {
      source: 'OpenAlex',
      title: work.title,
      authors,
      year: work.publication_year ? String(work.publication_year) : '',
      journal: work.primary_location?.source?.display_name || '',
      doi: (work.doi || cleanDoi).replace(/^https?:\/\/doi\.org\//i, ''),
      isRetracted: Boolean(work.is_retracted),
    };
    setCached(cacheKey, hit);
    return { hit, hadError: false };
  } catch {
    return { hit: null, hadError: true };
  }
}

async function lookupArxiv(arxivId: string): Promise<LookupResult> {
  const cleanId = arxivId.replace(/^arXiv:/i, '').trim();
  if (!isSafeArxivId(cleanId)) return { hit: null, hadError: false };

  const cacheKey = `ax:${cleanId.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached !== undefined) return { hit: cached, hadError: false };

  try {
    const res = await fetchWithTimeout(
      `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(cleanId)}`,
    );
    if (!res.ok) return { hit: null, hadError: true };
    const xml = await res.text();
    const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
    if (!entryMatch) {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }
    const entry = entryMatch[1];
    const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, ' ').trim() || '';
    if (!title || title.toLowerCase() === 'error') {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }

    const authorMatches = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((m) =>
      m[1].trim(),
    );
    const published = entry.match(/<published>(\d{4})/)?.[1] || '';

    const hit: RegistryHit = {
      source: 'arXiv API',
      title,
      authors: authorMatches.slice(0, 5).join(', '),
      year: published,
      journal: `arXiv:${cleanId}`,
      doi: `10.48550/arXiv.${cleanId}`,
      isRetracted: false,
    };
    setCached(cacheKey, hit);
    return { hit, hadError: false };
  } catch {
    return { hit: null, hadError: true };
  }
}

async function lookupCrossrefSearch(query: string): Promise<LookupResult> {
  const trimmed = query.trim().slice(0, 200);
  if (trimmed.length < 8) return { hit: null, hadError: false };

  const cacheKey = `cr:q:${trimmed.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached !== undefined) return { hit: cached, hadError: false };

  try {
    const res = await fetchWithTimeout(
      `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(trimmed)}&rows=1`,
    );
    if (!res.ok) return { hit: null, hadError: true };
    const json = (await res.json()) as {
      message?: {
        items?: Array<{
          DOI?: string;
          title?: string[];
          author?: Array<{ given?: string; family?: string }>;
          'container-title'?: string[];
          published?: { 'date-parts'?: number[][] };
          'update-to'?: Array<{ type?: string }>;
        }>;
      };
    };
    const item = json.message?.items?.[0];
    if (!item || !item.title?.[0]) {
      setCached(cacheKey, null);
      return { hit: null, hadError: false };
    }

    const authors = (item.author || [])
      .slice(0, 5)
      .map((a) => [a.given, a.family].filter(Boolean).join(' '))
      .join(', ');
    const year = item.published?.['date-parts']?.[0]?.[0];

    const hit: RegistryHit = {
      source: 'Crossref Search',
      title: item.title[0],
      authors,
      year: year ? String(year) : '',
      journal: item['container-title']?.[0] || '',
      doi: item.DOI || '',
      isRetracted: Boolean(
        item['update-to']?.some((u) => (u.type || '').toLowerCase().includes('retract')),
      ),
    };
    setCached(cacheKey, hit);
    return { hit, hadError: false };
  } catch {
    return { hit: null, hadError: true };
  }
}

function hitsReferToSameWork(a: RegistryHit, b: RegistryHit): boolean {
  const normDoi = (d: string) => d.trim().replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
  if (a.doi && b.doi && normDoi(a.doi) === normDoi(b.doi)) return true;
  if (a.title && b.title && titleSimilarity(a.title, b.title) >= 0.7) return true;
  return false;
}

export async function verifySingleCitation(citation: CitationRecord): Promise<CitationRecord> {
  let hit: RegistryHit | null = null;
  let openAlexRetractionCheck: RegistryHit | null = null;
  let hadUpstreamError = false;

  if (citation.doi) {
    const [crRes, oaRes] = await Promise.all([
      lookupCrossrefByDoi(citation.doi),
      lookupOpenAlex(citation.doi, ''),
    ]);
    hadUpstreamError = hadUpstreamError || crRes.hadError || oaRes.hadError;
    hit = crRes.hit || oaRes.hit;
    openAlexRetractionCheck = oaRes.hit;
  }

  if (!hit && citation.arxiv_id) {
    const axRes = await lookupArxiv(citation.arxiv_id);
    hadUpstreamError = hadUpstreamError || axRes.hadError;
    hit = axRes.hit;
  }

  if (!hit && !citation.doi && (citation.parsed_title || citation.raw_text)) {
    const query = citation.parsed_title || citation.raw_text;
    const [oaRes, crRes] = await Promise.all([
      lookupOpenAlex('', query),
      lookupCrossrefSearch(query),
    ]);
    hadUpstreamError = hadUpstreamError || oaRes.hadError || crRes.hadError;
    hit = crRes.hit || oaRes.hit;
    if (hit && oaRes.hit && hitsReferToSameWork(hit, oaRes.hit)) {
      openAlexRetractionCheck = oaRes.hit;
    }
  }

  if (!hit) {
    if (hadUpstreamError) {
      return {
        ...citation,
        status: 'pending',
        registry_source: 'Crossref / OpenAlex / arXiv',
        matched_title: '',
        matched_authors: '',
        matched_year: '',
        matched_journal: '',
        is_retracted: false,
        verification_notes:
          'Registry verification temporarily unavailable due to upstream timeout or rate limiting. Retry audit to verify this reference.',
      };
    }

    return {
      ...citation,
      status: 'not_found',
      registry_source: 'Crossref / OpenAlex / arXiv',
      matched_title: '',
      matched_authors: '',
      matched_year: '',
      matched_journal: '',
      is_retracted: false,
      verification_notes: citation.doi
        ? `DOI ${citation.doi} could not be resolved in Crossref or OpenAlex. Flagged as potential hallucinated or broken reference.`
        : 'No matching record found in Crossref, OpenAlex, or arXiv registries.',
    };
  }

  const isRetracted = hit.isRetracted || Boolean(openAlexRetractionCheck?.isRetracted);
  let status: CitationStatus = 'verified';
  const notes: string[] = [];
  const claimedYear = extractYear(citation.parsed_year);
  const registryYear = extractYear(hit.year);
  const yearMismatch =
    claimedYear !== null && registryYear !== null && Math.abs(claimedYear - registryYear) > 1;

  if (isRetracted) {
    status = 'retracted';
    notes.push(
      `Registry alert: Work is flagged as RETRACTED in ${openAlexRetractionCheck?.isRetracted ? 'OpenAlex' : hit.source}.`,
    );
  } else if (citation.parsed_title) {
    const sim = titleSimilarity(citation.parsed_title, hit.title);

    if (sim < 0.35) {
      status = 'mismatch';
      notes.push(
        `Metadata mismatch: Claimed title "${citation.parsed_title}" diverges from registry title "${hit.title}" (similarity ${Math.round(sim * 100)}%).`,
      );
    } else if (yearMismatch) {
      status = 'mismatch';
      notes.push(
        `Year mismatch: Manuscript cites ${claimedYear}, registry records ${registryYear}.`,
      );
    } else {
      notes.push(
        `Verified via ${hit.source} (${Math.round(sim * 100)}% title overlap${hit.year ? `, ${hit.year}` : ''}).`,
      );
    }
  } else if (yearMismatch) {
    status = 'mismatch';
    notes.push(
      `Year mismatch: Manuscript cites ${claimedYear}, registry records ${registryYear}.`,
    );
  } else {
    notes.push(`Resolved via ${hit.source}: "${hit.title}".`);
  }

  return {
    ...citation,
    doi: citation.doi || hit.doi,
    status,
    registry_source: hit.source,
    matched_title: hit.title,
    matched_authors: hit.authors,
    matched_year: hit.year,
    matched_journal: hit.journal,
    is_retracted: isRetracted,
    verification_notes: notes.join(' '),
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export async function verifyAllCitations(citations: CitationRecord[]): Promise<CitationRecord[]> {
  const head = citations.slice(0, MAX_CITATIONS_PER_AUDIT);
  const tail = citations.slice(MAX_CITATIONS_PER_AUDIT);

  const audited = await mapWithConcurrency(head, REGISTRY_CONCURRENCY, (c) =>
    verifySingleCitation(c),
  );

  const skipped = tail.map((c) => ({
    ...c,
    verification_notes:
      c.verification_notes ||
      `Deferred: exceeded per-audit cap of ${MAX_CITATIONS_PER_AUDIT} references.`,
  }));

  return [...audited, ...skipped];
}
