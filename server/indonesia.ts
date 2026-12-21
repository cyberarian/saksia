import type {
  DocumentDetail,
  DocumentIndonesiaAuditReport,
  DocumentIndonesiaCitationCheck,
  IndonesiaEcosystemStatus,
  IndonesiaServiceKey,
  IndonesiaServiceStatus,
  IndonesianJournalMatch,
  IndonesianLookupResult,
  InstitutionalApiResult,
  JournalRegistrySource,
} from '../src/types/provenance.ts';

const USER_AGENT = 'Saksia/1.0 (mailto:provenance@saksia.org)';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const MAX_JOURNALS_PER_AUDIT = 15;
const ISSN_RE = /^\d{4}-\d{3}[\dX]$/i;
const ISSN_COMPACT_RE = /^(\d{4})(\d{3}[\dX])$/i;

const SINTA_PORTAL_BASE = 'https://sinta.kemdiktisaintek.go.id';
const GARUDA_PORTAL_BASE = 'https://garuda.kemdiktisaintek.go.id';
const ARJUNA_PORTAL_BASE = 'https://arjuna.kemdiktisaintek.go.id';

const STOP_WORDS = new Set([
  'of', 'and', 'the', 'in', 'for', 'on', 'to', 'a', 'an', 'by', 'at', 'with',
  'dan', 'di', 'ke', 'dari', 'yang', 'untuk', 'pada', 'dalam', 'serta', 'atau',
]);

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const lookupCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | undefined {
  const entry = lookupCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    lookupCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (lookupCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = lookupCache.keys().next().value;
    if (oldest) lookupCache.delete(oldest);
  }
  lookupCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function getSafeExternalUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeIssn(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (ISSN_RE.test(cleaned)) return cleaned;
  const compact = cleaned.match(ISSN_COMPACT_RE);
  if (compact) return `${compact[1]}-${compact[2]}`;
  return '';
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(raw: string): string[] {
  const all = normalizeText(raw).split(' ').filter((t) => t.length >= 2);
  const meaningful = all.filter((t) => !STOP_WORDS.has(t));
  return meaningful.length > 0 ? meaningful : all;
}

function getEnvConfig(key: IndonesiaServiceKey): { url: string; token: string } {
  const prefix = key.toUpperCase();
  const rawUrl = (process.env[`${prefix}_API_URL`] || '').trim();
  const token = (process.env[`${prefix}_API_TOKEN`] || '').trim();
  return {
    url: isSafeHttpsUrl(rawUrl) ? rawUrl.replace(/\/$/, '') : '',
    token,
  };
}

export function buildSintaJournalUrl(query: string): string {
  const clean = query.trim().slice(0, 140);
  return clean
    ? `${SINTA_PORTAL_BASE}/journals?q=${encodeURIComponent(clean)}`
    : `${SINTA_PORTAL_BASE}/journals`;
}

export function buildSintaAuthorUrl(name: string): string {
  const clean = name.trim().slice(0, 120);
  return clean
    ? `${SINTA_PORTAL_BASE}/authors?q=${encodeURIComponent(clean)}`
    : `${SINTA_PORTAL_BASE}/authors`;
}

export function buildGarudaSearchUrl(query: string): string {
  const clean = query.trim().slice(0, 140);
  return clean
    ? `${GARUDA_PORTAL_BASE}/documents?q=${encodeURIComponent(clean)}`
    : `${GARUDA_PORTAL_BASE}/`;
}

export function buildArjunaPortalUrl(): string {
  return `${ARJUNA_PORTAL_BASE}/`;
}

function buildPortalLinks(query: string) {
  return {
    sinta: buildSintaJournalUrl(query),
    garuda: buildGarudaSearchUrl(query),
    arjuna: buildArjunaPortalUrl(),
  };
}

export function getIndonesiaEcosystemStatus(): IndonesiaEcosystemStatus {
  const sintaCfg = getEnvConfig('sinta');
  const arjunaCfg = getEnvConfig('arjuna');
  const garudaCfg = getEnvConfig('garuda');

  const services: IndonesiaServiceStatus[] = [
    {
      key: 'sinta',
      label: 'SINTA',
      configured: Boolean(sintaCfg.url),
      mode: sintaCfg.url ? 'institutional_api' : 'portal_link',
      portalUrl: `${SINTA_PORTAL_BASE}/journals`,
      note: sintaCfg.url
        ? 'Institutional API endpoint configured via server environment.'
        : 'Official public API requires Kemdiktisaintek/BIMA credentials; portal deep-links and live OpenAlex, DOAJ & Crossref checks are active.',
    },
    {
      key: 'arjuna',
      label: 'ARJUNA',
      configured: Boolean(arjunaCfg.url),
      mode: arjunaCfg.url ? 'institutional_api' : 'portal_link',
      portalUrl: buildArjunaPortalUrl(),
      note: arjunaCfg.url
        ? 'Institutional API endpoint configured via server environment.'
        : 'No open public REST API; portal access and live OpenAlex, DOAJ & Crossref readiness verification are active.',
    },
    {
      key: 'garuda',
      label: 'GARUDA',
      configured: Boolean(garudaCfg.url),
      mode: garudaCfg.url ? 'institutional_api' : 'portal_link',
      portalUrl: `${GARUDA_PORTAL_BASE}/`,
      note: garudaCfg.url
        ? 'Institutional API endpoint configured via server environment.'
        : 'Portal blocks unauthenticated automated queries; direct search deep-links and live OpenAlex, DOAJ & Crossref checks are active.',
    },
  ];

  return {
    services,
    liveRegistries: {
      openAlexSources: true,
      doaj: true,
      crossrefJournals: true,
    },
  };
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8000,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function dedupeIssns(items: Array<string | undefined | null>): string[] {
  const set = new Set<string>();
  for (const raw of items) {
    const norm = normalizeIssn(raw);
    if (norm) set.add(norm);
  }
  return [...set];
}

// ---------- Live DOI -> Journal Resolution ----------

async function resolveDoiToJournal(doi: string): Promise<{
  doi: string;
  journalTitle: string;
  articleTitle: string;
  issnList: string[];
} | null> {
  const cleanDoi = doi.trim().replace(/^https?:\/\/doi\.org\//i, '');
  if (!/^10\.\d{4,9}\//i.test(cleanDoi)) return null;

  const cacheKey = `id:doi:${cleanDoi.toLowerCase()}`;
  const cached = getCached<{
    doi: string;
    journalTitle: string;
    articleTitle: string;
    issnList: string[];
  } | null>(cacheKey);
  if (cached !== undefined) return cached;

  const [crRes, oaRes] = await Promise.all([
    fetchJsonWithTimeout(`https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`, {}, 6500),
    fetchJsonWithTimeout(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(cleanDoi)}`, {}, 6500),
  ]);

  let journalTitle = '';
  let articleTitle = '';
  const issns: Array<string | undefined | null> = [];

  if (crRes.ok && crRes.data && typeof crRes.data === 'object') {
    const msg = (crRes.data as { message?: Record<string, unknown> }).message;
    if (msg) {
      const ct = Array.isArray(msg['container-title']) ? msg['container-title'][0] : '';
      const t = Array.isArray(msg.title) ? msg.title[0] : '';
      if (typeof ct === 'string' && ct.trim()) journalTitle = ct.trim();
      if (typeof t === 'string' && t.trim()) articleTitle = t.trim();
      if (Array.isArray(msg.ISSN)) {
        for (const i of msg.ISSN) {
          if (typeof i === 'string') issns.push(i);
        }
      }
    }
  }

  if (oaRes.ok && oaRes.data && typeof oaRes.data === 'object') {
    const work = oaRes.data as {
      title?: string;
      primary_location?: {
        source?: {
          display_name?: string;
          issn_l?: string;
          issn?: string[];
        };
      };
    };
    const src = work.primary_location?.source;
    if (!journalTitle && src?.display_name) journalTitle = src.display_name.trim();
    if (!articleTitle && work.title) articleTitle = work.title.trim();
    if (src?.issn_l) issns.push(src.issn_l);
    if (Array.isArray(src?.issn)) issns.push(...src.issn);
  }

  const issnList = dedupeIssns(issns);
  const resolved = journalTitle || issnList.length > 0
    ? { doi: cleanDoi, journalTitle, articleTitle, issnList }
    : null;
  setCached(cacheKey, resolved);
  return resolved;
}

// ---------- OpenAlex Sources ----------

interface OpenAlexSourceItem {
  display_name?: string;
  issn_l?: string | null;
  issn?: string[] | null;
  country_code?: string | null;
  host_organization_name?: string | null;
  is_oa?: boolean;
  is_in_doaj?: boolean;
  works_count?: number;
  cited_by_count?: number;
  homepage_url?: string | null;
}

function mapOpenAlexSource(s: OpenAlexSourceItem): IndonesianJournalMatch {
  const title = (s.display_name || '').trim();
  const issnList = dedupeIssns([s.issn_l, ...(Array.isArray(s.issn) ? s.issn : [])]);
  const countryCode = (s.country_code || '').toUpperCase();
  const lookupTerm = issnList[0] || title;

  return {
    source: 'OpenAlex',
    sources: ['OpenAlex'],
    title,
    publisher: (s.host_organization_name || '').trim(),
    countryCode,
    isIndonesian: countryCode === 'ID',
    issnList,
    isOpenAccess: Boolean(s.is_oa),
    isInDoaj: Boolean(s.is_in_doaj),
    license: '',
    hasApc: null,
    worksCount: typeof s.works_count === 'number' ? s.works_count : null,
    citedByCount: typeof s.cited_by_count === 'number' ? s.cited_by_count : null,
    homepageUrl: getSafeExternalUrl(s.homepage_url),
    portalLinks: buildPortalLinks(lookupTerm),
  };
}

export async function lookupOpenAlexSources(params: {
  query?: string;
  issn?: string;
  indonesianOnly?: boolean;
  perPage?: number;
}): Promise<{ matches: IndonesianJournalMatch[]; total: number }> {
  const cleanIssn = normalizeIssn(params.issn);
  const cleanQuery = (params.query || '').trim().slice(0, 140);
  const perPage = Math.min(25, Math.max(1, params.perPage ?? 12));

  if (!cleanIssn && cleanQuery.length < 3) return { matches: [], total: 0 };

  const cacheKey = cleanIssn
    ? `id:oa2:issn:${cleanIssn}`
    : `id:oa2:q:${cleanQuery.toLowerCase()}:${params.indonesianOnly ? 'id' : 'all'}:${perPage}`;
  const cached = getCached<{ matches: IndonesianJournalMatch[]; total: number }>(cacheKey);
  if (cached !== undefined) return cached;

  let matches: IndonesianJournalMatch[] = [];
  let total = 0;

  if (cleanIssn) {
    const res = await fetchJsonWithTimeout(
      `https://api.openalex.org/sources/issn:${encodeURIComponent(cleanIssn)}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const item = res.data as OpenAlexSourceItem;
      if (item.display_name) {
        matches = [mapOpenAlexSource(item)];
        total = 1;
      }
    }
  } else if (cleanQuery.length >= 3) {
    const filterPart = params.indonesianOnly ? '&filter=country_code:ID' : '';
    const res = await fetchJsonWithTimeout(
      `https://api.openalex.org/sources?search=${encodeURIComponent(cleanQuery)}${filterPart}&per-page=${perPage}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const payload = res.data as {
        meta?: { count?: number };
        results?: OpenAlexSourceItem[];
      };
      total = typeof payload.meta?.count === 'number' ? payload.meta.count : 0;
      if (Array.isArray(payload.results)) {
        matches = payload.results
          .filter((s) => typeof s.display_name === 'string' && s.display_name.trim())
          .map(mapOpenAlexSource);
      }
    }
  }

  const out = { matches, total };
  setCached(cacheKey, out);
  return out;
}

// ---------- DOAJ Journals ----------

interface DoajJournalItem {
  bibjson?: {
    title?: string;
    pissn?: string;
    eissn?: string;
    publisher?: { name?: string; country?: string };
    apc?: { has_apc?: boolean };
    license?: Array<{ type?: string }>;
    ref?: { journal?: string };
  };
}

function mapDoajJournal(item: DoajJournalItem): IndonesianJournalMatch | null {
  const b = item.bibjson;
  if (!b || !b.title?.trim()) return null;

  const issnList = dedupeIssns([b.pissn, b.eissn]);
  const countryCode = (b.publisher?.country || '').toUpperCase();
  const lookupTerm = issnList[0] || b.title.trim();

  return {
    source: 'DOAJ',
    sources: ['DOAJ'],
    title: b.title.trim(),
    publisher: (b.publisher?.name || '').trim(),
    countryCode,
    isIndonesian: countryCode === 'ID',
    issnList,
    isOpenAccess: true,
    isInDoaj: true,
    license: (b.license?.[0]?.type || '').trim(),
    hasApc: typeof b.apc?.has_apc === 'boolean' ? b.apc.has_apc : null,
    worksCount: null,
    citedByCount: null,
    homepageUrl: getSafeExternalUrl(b.ref?.journal),
    portalLinks: buildPortalLinks(lookupTerm),
  };
}

function sanitizeDoajToken(raw: string): string {
  return raw.replace(/[:"'()\\/*?[\]{}~^+-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function lookupDoajJournals(params: {
  query?: string;
  issn?: string;
  indonesianOnly?: boolean;
  pageSize?: number;
}): Promise<{ matches: IndonesianJournalMatch[]; total: number }> {
  const cleanIssn = normalizeIssn(params.issn);
  const cleanQuery = (params.query || '').trim().slice(0, 120);
  const pageSize = Math.min(25, Math.max(1, params.pageSize ?? 12));

  if (!cleanIssn && cleanQuery.length < 3) return { matches: [], total: 0 };

  const cacheKey = cleanIssn
    ? `id:doaj2:issn:${cleanIssn}`
    : `id:doaj2:q:${cleanQuery.toLowerCase()}:${params.indonesianOnly ? 'id' : 'all'}:${pageSize}`;
  const cached = getCached<{ matches: IndonesianJournalMatch[]; total: number }>(cacheKey);
  if (cached !== undefined) return cached;

  let matches: IndonesianJournalMatch[] = [];
  let total = 0;

  const runSearch = async (searchExpr: string) => {
    const res = await fetchJsonWithTimeout(
      `https://doaj.org/api/search/journals/${encodeURIComponent(searchExpr)}?pageSize=${pageSize}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const payload = res.data as { total?: number; results?: DoajJournalItem[] };
      const list = Array.isArray(payload.results)
        ? payload.results.map(mapDoajJournal).filter((m): m is IndonesianJournalMatch => m !== null)
        : [];
      return {
        matches: list,
        total: typeof payload.total === 'number' ? payload.total : list.length,
      };
    }
    return { matches: [], total: 0 };
  };

  if (cleanIssn) {
    const r = await runSearch(`issn:${cleanIssn}`);
    matches = r.matches;
    total = r.total;
  } else {
    const safePhrase = sanitizeDoajToken(cleanQuery);
    const tokens = tokenizeQuery(safePhrase).filter((tok) => tok.length >= 2).slice(0, 8);
    if (tokens.length === 0) return { matches: [], total: 0 };

    const countryClause = params.indonesianOnly ? ' AND bibjson.publisher.country:ID' : '';
    // Primary: require all meaningful tokens inside the journal title for high precision
    const strictExpr = `bibjson.title:(${tokens.join(' AND ')})${countryClause}`;
    const strictRes = await runSearch(strictExpr);
    if (strictRes.matches.length > 0) {
      matches = strictRes.matches;
      total = strictRes.total;
    } else if (tokens.length > 1) {
      // Fallback: broader match across title & publisher name (e.g. acronym or publisher queries)
      const broadExpr = `(bibjson.title:(${tokens.join(' OR ')}) OR bibjson.publisher.name:(${tokens.join(' AND ')}))${countryClause}`;
      const broadRes = await runSearch(broadExpr);
      matches = broadRes.matches;
      total = broadRes.total;
    }
  }

  const out = { matches, total };
  setCached(cacheKey, out);
  return out;
}

// ---------- Crossref Journals (fills real university/LPPM publishers & p-ISSN/e-ISSN) ----------

interface CrossrefJournalItem {
  title?: string;
  publisher?: string;
  ISSN?: string[];
  counts?: {
    'total-dois'?: number;
  };
}

function mapCrossrefJournal(item: CrossrefJournalItem): IndonesianJournalMatch | null {
  const title = (item.title || '').trim();
  if (!title) return null;
  const issnList = dedupeIssns(Array.isArray(item.ISSN) ? item.ISSN : []);
  const lookupTerm = issnList[0] || title;
  const totalDois =
    typeof item.counts?.['total-dois'] === 'number' ? item.counts['total-dois'] : null;

  return {
    source: 'Crossref',
    sources: ['Crossref'],
    title,
    publisher: (item.publisher || '').trim(),
    countryCode: '',
    isIndonesian: false,
    issnList,
    isOpenAccess: false,
    isInDoaj: false,
    license: '',
    hasApc: null,
    worksCount: totalDois,
    citedByCount: null,
    homepageUrl: '',
    portalLinks: buildPortalLinks(lookupTerm),
  };
}

export async function lookupCrossrefJournals(params: {
  query?: string;
  issn?: string;
  rows?: number;
}): Promise<{ matches: IndonesianJournalMatch[]; total: number }> {
  const cleanIssn = normalizeIssn(params.issn);
  const cleanQuery = (params.query || '').trim().slice(0, 140);
  const rows = Math.min(25, Math.max(1, params.rows ?? 12));

  if (!cleanIssn && cleanQuery.length < 3) return { matches: [], total: 0 };

  const cacheKey = cleanIssn
    ? `id:cr:issn:${cleanIssn}`
    : `id:cr:q:${cleanQuery.toLowerCase()}:${rows}`;
  const cached = getCached<{ matches: IndonesianJournalMatch[]; total: number }>(cacheKey);
  if (cached !== undefined) return cached;

  let matches: IndonesianJournalMatch[] = [];
  let total = 0;

  if (cleanIssn) {
    const res = await fetchJsonWithTimeout(
      `https://api.crossref.org/journals/${encodeURIComponent(cleanIssn)}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const msg = (res.data as { message?: CrossrefJournalItem }).message;
      const mapped = msg ? mapCrossrefJournal(msg) : null;
      if (mapped) {
        matches = [mapped];
        total = 1;
      }
    }
  } else if (cleanQuery.length >= 3) {
    const res = await fetchJsonWithTimeout(
      `https://api.crossref.org/journals?query=${encodeURIComponent(cleanQuery)}&rows=${rows}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const msg = (res.data as { message?: { 'total-results'?: number; items?: CrossrefJournalItem[] } }).message;
      total = typeof msg?.['total-results'] === 'number' ? msg['total-results'] : 0;
      if (Array.isArray(msg?.items)) {
        matches = msg.items
          .map(mapCrossrefJournal)
          .filter((m): m is IndonesianJournalMatch => m !== null);
      }
    }
  }

  const out = { matches, total };
  setCached(cacheKey, out);
  return out;
}

// ---------- Cross-Registry Deduplication, Merging & Relevance Ranking ----------

function findExistingGroupIndex(
  groups: IndonesianJournalMatch[],
  candidate: IndonesianJournalMatch,
): number {
  const candIssns = new Set(candidate.issnList);
  const candTitleNorm = normalizeText(candidate.title);
  const candPubNorm = normalizeText(candidate.publisher);

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    // 1. Primary factual key: shared ISSN (print or electronic)
    if (candIssns.size > 0 && g.issnList.some((issn) => candIssns.has(issn))) {
      return i;
    }
    // 2. Fallback key only when titles match exactly AND publishers match (or one is missing)
    if (candTitleNorm && candTitleNorm === normalizeText(g.title)) {
      const gPubNorm = normalizeText(g.publisher);
      if (candPubNorm && gPubNorm && candPubNorm === gPubNorm) {
        return i;
      }
      if (candIssns.size === 0 && g.issnList.length === 0 && (!candPubNorm || !gPubNorm)) {
        return i;
      }
    }
  }
  return -1;
}

function mergeTwoMatches(
  base: IndonesianJournalMatch,
  incoming: IndonesianJournalMatch,
): IndonesianJournalMatch {
  const sourcesSet = new Set<JournalRegistrySource>([
    ...(base.sources || [base.source]),
    ...(incoming.sources || [incoming.source]),
  ]);
  const sources = [...sourcesSet];
  // Prefer DOAJ/OpenAlex title casing unless Crossref has a longer descriptive title matching prefix
  const title =
    base.source === 'DOAJ'
      ? base.title
      : incoming.source === 'DOAJ'
        ? incoming.title
        : base.title.length >= incoming.title.length
          ? base.title
          : incoming.title;

  // Prefer the most informative publisher (Crossref/DOAJ typically carry full university/LPPM names)
  const publisher =
    base.publisher && incoming.publisher
      ? incoming.publisher.length > base.publisher.length && incoming.source !== 'OpenAlex'
        ? incoming.publisher
        : base.publisher
      : base.publisher || incoming.publisher;

  const countryCode = base.countryCode || incoming.countryCode;
  const issnList = dedupeIssns([...base.issnList, ...incoming.issnList]);
  const isInDoaj = base.isInDoaj || incoming.isInDoaj;
  const isOpenAccess = base.isOpenAccess || incoming.isOpenAccess || isInDoaj;
  const worksCount =
    base.worksCount !== null && incoming.worksCount !== null
      ? Math.max(base.worksCount, incoming.worksCount)
      : base.worksCount ?? incoming.worksCount;
  const citedByCount =
    base.citedByCount !== null && incoming.citedByCount !== null
      ? Math.max(base.citedByCount, incoming.citedByCount)
      : base.citedByCount ?? incoming.citedByCount;

  const lookupTerm = issnList[0] || title;
  const primarySource: JournalRegistrySource = sourcesSet.has('DOAJ')
    ? 'DOAJ'
    : sourcesSet.has('OpenAlex')
      ? 'OpenAlex'
      : 'Crossref';

  return {
    source: primarySource,
    sources,
    title,
    publisher,
    countryCode,
    isIndonesian: countryCode === 'ID',
    issnList,
    isOpenAccess,
    isInDoaj,
    license: base.license || incoming.license,
    hasApc: base.hasApc ?? incoming.hasApc,
    worksCount,
    citedByCount,
    homepageUrl: base.homepageUrl || incoming.homepageUrl,
    portalLinks: buildPortalLinks(lookupTerm),
  };
}

function scoreJournalMatch(
  match: IndonesianJournalMatch,
  query: string,
  targetIssns: Set<string>,
): { score: number; relevant: boolean } {
  let score = 0;
  let relevant = false;

  if (targetIssns.size > 0 && match.issnList.some((issn) => targetIssns.has(issn))) {
    score += 200;
    relevant = true;
  }

  const normQuery = normalizeText(query);
  const normTitle = normalizeText(match.title);
  const normPub = normalizeText(match.publisher);

  if (normQuery.length >= 2) {
    if (normTitle === normQuery) {
      score += 120;
      relevant = true;
    } else if (normTitle.startsWith(normQuery)) {
      score += 75;
      relevant = true;
    } else if (normTitle.includes(normQuery)) {
      score += 55;
      relevant = true;
    }

    const tokens = tokenizeQuery(normQuery);
    if (tokens.length > 0) {
      const titleTokens = new Set(normTitle.split(' ').filter(Boolean));
      const pubTokens = new Set(normPub.split(' ').filter(Boolean));
      let titleHits = 0;
      let pubHits = 0;
      for (const tok of tokens) {
        if (titleTokens.has(tok) || normTitle.includes(tok)) titleHits += 1;
        else if (pubTokens.has(tok) || normPub.includes(tok)) pubHits += 1;
      }

      if (titleHits > 0) {
        const ratio = titleHits / tokens.length;
        score += Math.round(ratio * 40);
        if (titleHits === tokens.length) score += 25;
        relevant = true;
      }
      if (pubHits > 0) {
        score += Math.round((pubHits / tokens.length) * 20);
        relevant = true;
      }
    }
  }

  if (!relevant) return { score: 0, relevant: false };

  // Corroboration across multiple live registries increases factual confidence
  const sourceCount = match.sources?.length || 1;
  if (sourceCount > 1) score += (sourceCount - 1) * 10;

  // Mild tie-breakers for journal activity and explicit Indonesian registry tag
  if (match.isIndonesian) score += 6;
  if (match.isInDoaj) score += 3;
  if (match.worksCount && match.worksCount > 0) {
    score += Math.min(8, Math.round(Math.log10(match.worksCount + 1) * 2));
  }

  return { score, relevant: true };
}

function mergeAndRankMatches(params: {
  doaj: IndonesianJournalMatch[];
  openAlex: IndonesianJournalMatch[];
  crossref: IndonesianJournalMatch[];
  query: string;
  targetIssns: string[];
  indonesianOnly?: boolean;
  limit: number;
}): IndonesianJournalMatch[] {
  const groups: IndonesianJournalMatch[] = [];
  const all = [...params.doaj, ...params.openAlex, ...params.crossref];

  for (const cand of all) {
    const idx = findExistingGroupIndex(groups, cand);
    if (idx >= 0) {
      groups[idx] = mergeTwoMatches(groups[idx], cand);
    } else {
      groups.push({ ...cand, sources: cand.sources || [cand.source] });
    }
  }

  const issnSet = new Set(params.targetIssns.map(normalizeIssn).filter(Boolean));
  const scored: Array<{ match: IndonesianJournalMatch; score: number }> = [];

  for (const g of groups) {
    // When Indonesia-only is enabled, exclude records explicitly tagged to another country
    if (params.indonesianOnly && g.countryCode && g.countryCode !== 'ID') {
      continue;
    }
    const { score, relevant } = scoreJournalMatch(g, params.query, issnSet);
    if (relevant) {
      scored.push({ match: { ...g, matchScore: score }, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.match.worksCount || 0) - (a.match.worksCount || 0);
  });

  return scored.slice(0, params.limit).map((item) => item.match);
}

// ---------- Institutional API Connectors ----------

async function queryInstitutionalApi(
  key: IndonesiaServiceKey,
  query: string,
  issn: string,
): Promise<InstitutionalApiResult> {
  const cfg = getEnvConfig(key);
  if (!cfg.url) {
    return {
      service: key,
      queried: false,
      ok: false,
      statusNote: 'Not configured (portal deep-link mode active).',
      records: [],
    };
  }

  const qParam = encodeURIComponent(issn || query);
  const endpoint = `${cfg.url}?q=${qParam}`;
  const headers: Record<string, string> = {};
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }

  const res = await fetchJsonWithTimeout(endpoint, headers, 7000);
  if (!res.ok) {
    return {
      service: key,
      queried: true,
      ok: false,
      statusNote: `Institutional API returned ${res.status || 'network error'}.`,
      records: [],
    };
  }

  const payload = res.data as Record<string, unknown> | unknown[];
  const rawItems = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.results)
        ? payload.results
        : Array.isArray(payload?.items)
          ? payload.items
          : [];

  const records = rawItems.slice(0, 6).map((raw) => {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
      title: String(obj.title || obj.name || obj.journal || 'Record').slice(0, 200),
      subtitle: String(obj.publisher || obj.affiliation || obj.institution || '').slice(0, 160),
      identifier: String(obj.issn || obj.eissn || obj.pissn || obj.sinta_id || obj.id || '').slice(0, 80),
      accreditation: obj.accreditation || obj.rank || obj.sinta_rank
        ? String(obj.accreditation || obj.rank || obj.sinta_rank).slice(0, 40)
        : undefined,
      url: getSafeExternalUrl(typeof obj.url === 'string' ? obj.url : undefined) || undefined,
    };
  });

  return {
    service: key,
    queried: true,
    ok: true,
    statusNote: `Retrieved ${records.length} record(s) from institutional endpoint.`,
    records,
  };
}

// ---------- Main Multi-Registry Journal Lookup ----------

export async function performIndonesianLookup(params: {
  query?: string;
  issn?: string;
  doi?: string;
  indonesianOnly?: boolean;
  limit?: number;
}): Promise<IndonesianLookupResult> {
  let cleanIssn = normalizeIssn(params.issn);
  const cleanDoi = (params.doi || '').trim().replace(/^https?:\/\/doi\.org\//i, '');
  let cleanQuery = (params.query || '').trim().slice(0, 140);
  const limit = Math.min(25, Math.max(1, params.limit ?? 15));

  // If user pasted an ISSN inside q, auto-promote it
  if (!cleanIssn && cleanQuery) {
    const asIssn = normalizeIssn(cleanQuery);
    if (asIssn) {
      cleanIssn = asIssn;
      cleanQuery = '';
    }
  }

  let resolvedFromDoi: IndonesianLookupResult['resolvedFromDoi'] = null;
  const targetIssns: string[] = cleanIssn ? [cleanIssn] : [];

  if (cleanDoi) {
    resolvedFromDoi = await resolveDoiToJournal(cleanDoi);
    if (resolvedFromDoi) {
      if (!cleanIssn && resolvedFromDoi.issnList[0]) {
        cleanIssn = resolvedFromDoi.issnList[0];
      }
      if (!cleanQuery && resolvedFromDoi.journalTitle) {
        cleanQuery = resolvedFromDoi.journalTitle;
      }
      for (const issn of resolvedFromDoi.issnList) {
        if (!targetIssns.includes(issn)) targetIssns.push(issn);
      }
    }
  }

  const effectiveQuery = cleanQuery || cleanDoi || cleanIssn;
  const fetchCount = Math.min(20, Math.max(12, limit));

  const [oaRes, doajRes, crRes, sintaRes, arjunaRes, garudaRes] = await Promise.all([
    lookupOpenAlexSources({
      query: cleanQuery || undefined,
      issn: cleanIssn || undefined,
      indonesianOnly: params.indonesianOnly,
      perPage: fetchCount,
    }),
    lookupDoajJournals({
      query: cleanQuery || undefined,
      issn: cleanIssn || undefined,
      indonesianOnly: params.indonesianOnly,
      pageSize: fetchCount,
    }),
    lookupCrossrefJournals({
      query: cleanQuery || undefined,
      issn: cleanIssn || undefined,
      rows: fetchCount,
    }),
    queryInstitutionalApi('sinta', effectiveQuery, cleanIssn),
    queryInstitutionalApi('arjuna', effectiveQuery, cleanIssn),
    queryInstitutionalApi('garuda', effectiveQuery, cleanIssn),
  ]);

  const mergedMatches = mergeAndRankMatches({
    doaj: doajRes.matches,
    openAlex: oaRes.matches,
    crossref: crRes.matches,
    query: cleanQuery,
    targetIssns,
    indonesianOnly: params.indonesianOnly,
    limit,
  });

  const totalCandidates = Math.max(
    mergedMatches.length,
    oaRes.total,
    doajRes.total,
    crRes.total,
  );

  return {
    query: cleanQuery,
    issn: cleanIssn,
    doi: cleanDoi,
    resolvedFromDoi,
    totalCandidates,
    mergedMatches,
    openAlexMatches: oaRes.matches,
    doajMatches: doajRes.matches,
    crossrefMatches: crRes.matches,
    institutionalResults: [sintaRes, arjunaRes, garudaRes],
    portalLinks: {
      sintaJournals: buildSintaJournalUrl(cleanIssn || cleanQuery),
      sintaAuthors: buildSintaAuthorUrl(cleanQuery),
      garudaDocuments: buildGarudaSearchUrl(cleanDoi || cleanQuery || cleanIssn),
      arjunaPortal: buildArjunaPortalUrl(),
    },
  };
}

// ---------- Document Ecosystem Cross-Check ----------

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, () => worker()));
  return results;
}

export async function auditDocumentForIndonesia(
  doc: DocumentDetail,
): Promise<DocumentIndonesiaAuditReport> {
  const status = getIndonesiaEcosystemStatus();

  const journalMap = new Map<string, string[]>();
  for (const cit of doc.citations) {
    const label = (cit.matched_journal || '').trim();
    if (!label || /^arXiv:/i.test(label)) continue;
    const key = label.toLowerCase();
    const list = journalMap.get(key) || [];
    list.push(cit.inline_marker || 'Ref');
    journalMap.set(key, list);
  }

  const journalEntries = [...journalMap.entries()]
    .slice(0, MAX_JOURNALS_PER_AUDIT)
    .map(([lower, markers]) => {
      const original =
        doc.citations.find((c) => (c.matched_journal || '').trim().toLowerCase() === lower)
          ?.matched_journal || lower;
      return { journalQuery: original.trim(), citationMarkers: [...new Set(markers)] };
    });

  const journalChecks: DocumentIndonesiaCitationCheck[] = await mapWithConcurrency(
    journalEntries,
    3,
    async (entry) => {
      const [oaRes, doajRes] = await Promise.all([
        lookupOpenAlexSources({ query: entry.journalQuery, perPage: 5 }),
        lookupDoajJournals({ query: entry.journalQuery, pageSize: 5 }),
      ]);
      const oaMatch = mergeAndRankMatches({
        doaj: [],
        openAlex: oaRes.matches,
        crossref: [],
        query: entry.journalQuery,
        targetIssns: [],
        limit: 1,
      })[0] || null;
      const doajMatch = mergeAndRankMatches({
        doaj: doajRes.matches,
        openAlex: [],
        crossref: [],
        query: entry.journalQuery,
        targetIssns: [],
        limit: 1,
      })[0] || null;
      const linkTerm = oaMatch?.issnList[0] || doajMatch?.issnList[0] || entry.journalQuery;
      return {
        journalQuery: entry.journalQuery,
        citationMarkers: entry.citationMarkers,
        openAlexMatch: oaMatch,
        doajMatch,
        portalLinks: buildPortalLinks(linkTerm),
      };
    },
  );

  const [sintaRes, arjunaRes, garudaRes] = await Promise.all([
    queryInstitutionalApi('sinta', doc.title, ''),
    queryInstitutionalApi('arjuna', doc.title, ''),
    queryInstitutionalApi('garuda', doc.title, ''),
  ]);

  const openAlexMatched = journalChecks.filter((j) => j.openAlexMatch !== null).length;
  const indonesianJournals = journalChecks.filter(
    (j) => j.openAlexMatch?.isIndonesian || j.doajMatch?.isIndonesian,
  ).length;
  const doajIndexed = journalChecks.filter(
    (j) => j.doajMatch !== null || j.openAlexMatch?.isInDoaj,
  ).length;
  const openAccessJournals = journalChecks.filter(
    (j) => j.openAlexMatch?.isOpenAccess || j.doajMatch !== null,
  ).length;

  return {
    docId: doc.id,
    checkedAt: new Date().toISOString(),
    services: status.services,
    manuscriptLinks: {
      garuda: buildGarudaSearchUrl(doc.title),
      sinta: buildSintaJournalUrl(doc.title),
      arjuna: buildArjunaPortalUrl(),
    },
    authorLinks: doc.contributors
      .filter((c) => c.name.trim().length > 0)
      .map((c) => ({
        name: c.name,
        orcid: c.orcid,
        sintaAuthorUrl: buildSintaAuthorUrl(c.name),
      })),
    journalChecks,
    institutionalResults: [sintaRes, arjunaRes, garudaRes],
    summary: {
      journalsChecked: journalChecks.length,
      openAlexMatched,
      indonesianJournals,
      doajIndexed,
      openAccessJournals,
    },
  };
}
