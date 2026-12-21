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
} from '../src/types/provenance.ts';

const USER_AGENT = 'Saksia/1.0 (mailto:provenance@saksia.org)';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const MAX_JOURNALS_PER_AUDIT = 15;
const ISSN_RE = /^\d{4}-\d{3}[\dX]$/i;

const SINTA_PORTAL_BASE = 'https://sinta.kemdiktisaintek.go.id';
const GARUDA_PORTAL_BASE = 'https://garuda.kemdiktisaintek.go.id';
const ARJUNA_PORTAL_BASE = 'https://arjuna.kemdiktisaintek.go.id';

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
        : 'Official public API requires Kemdiktisaintek/BIMA credentials; portal deep-links and live OpenAlex/DOAJ checks are active.',
    },
    {
      key: 'arjuna',
      label: 'ARJUNA',
      configured: Boolean(arjunaCfg.url),
      mode: arjunaCfg.url ? 'institutional_api' : 'portal_link',
      portalUrl: buildArjunaPortalUrl(),
      note: arjunaCfg.url
        ? 'Institutional API endpoint configured via server environment.'
        : 'No open public REST API; portal access and live DOAJ/OpenAlex readiness verification are active.',
    },
    {
      key: 'garuda',
      label: 'GARUDA',
      configured: Boolean(garudaCfg.url),
      mode: garudaCfg.url ? 'institutional_api' : 'portal_link',
      portalUrl: `${GARUDA_PORTAL_BASE}/`,
      note: garudaCfg.url
        ? 'Institutional API endpoint configured via server environment.'
        : 'Portal blocks unauthenticated automated queries; direct search deep-links and live OpenAlex/DOAJ checks are active.',
    },
  ];

  return {
    services,
    liveRegistries: {
      openAlexSources: true,
      doaj: true,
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
  const issnSet = new Set<string>();
  if (s.issn_l) issnSet.add(s.issn_l);
  if (Array.isArray(s.issn)) {
    for (const i of s.issn) {
      if (typeof i === 'string' && i.trim()) issnSet.add(i.trim());
    }
  }
  const issnList = [...issnSet];
  const countryCode = (s.country_code || '').toUpperCase();
  const lookupTerm = issnList[0] || title;

  return {
    source: 'OpenAlex',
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
}): Promise<IndonesianJournalMatch[]> {
  const cleanIssn = (params.issn || '').trim().toUpperCase();
  const cleanQuery = (params.query || '').trim().slice(0, 140);
  const perPage = Math.min(8, Math.max(1, params.perPage ?? 4));

  if (!cleanIssn && cleanQuery.length < 3) return [];

  const cacheKey = cleanIssn
    ? `id:oa:issn:${cleanIssn}`
    : `id:oa:q:${cleanQuery.toLowerCase()}:${params.indonesianOnly ? 'id' : 'all'}:${perPage}`;
  const cached = getCached<IndonesianJournalMatch[]>(cacheKey);
  if (cached !== undefined) return cached;

  let matches: IndonesianJournalMatch[] = [];

  if (cleanIssn && ISSN_RE.test(cleanIssn)) {
    const res = await fetchJsonWithTimeout(
      `https://api.openalex.org/sources/issn:${encodeURIComponent(cleanIssn)}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const item = res.data as OpenAlexSourceItem;
      if (item.display_name) {
        matches = [mapOpenAlexSource(item)];
      }
    }
  } else if (cleanQuery.length >= 3) {
    const filterPart = params.indonesianOnly ? '&filter=country_code:ID' : '';
    const res = await fetchJsonWithTimeout(
      `https://api.openalex.org/sources?search=${encodeURIComponent(cleanQuery)}${filterPart}&per-page=${perPage}`,
    );
    if (res.ok && res.data && typeof res.data === 'object') {
      const results = (res.data as { results?: OpenAlexSourceItem[] }).results;
      if (Array.isArray(results)) {
        matches = results.filter((s) => typeof s.display_name === 'string' && s.display_name.trim()).map(mapOpenAlexSource);
      }
    }
  }

  // Prefer Indonesian sources first when mixing results
  matches.sort((a, b) => Number(b.isIndonesian) - Number(a.isIndonesian));
  setCached(cacheKey, matches);
  return matches;
}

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

  const issnList = [b.pissn, b.eissn]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  const countryCode = (b.publisher?.country || '').toUpperCase();
  const lookupTerm = issnList[0] || b.title.trim();

  return {
    source: 'DOAJ',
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

export async function lookupDoajJournals(params: {
  query?: string;
  issn?: string;
  indonesianOnly?: boolean;
  pageSize?: number;
}): Promise<IndonesianJournalMatch[]> {
  const cleanIssn = (params.issn || '').trim().toUpperCase();
  const cleanQuery = (params.query || '').trim().slice(0, 120);
  const pageSize = Math.min(8, Math.max(1, params.pageSize ?? 4));

  if (!cleanIssn && cleanQuery.length < 3) return [];

  const cacheKey = cleanIssn
    ? `id:doaj:issn:${cleanIssn}`
    : `id:doaj:q:${cleanQuery.toLowerCase()}:${params.indonesianOnly ? 'id' : 'all'}:${pageSize}`;
  const cached = getCached<IndonesianJournalMatch[]>(cacheKey);
  if (cached !== undefined) return cached;

  let searchExpr = '';
  if (cleanIssn && ISSN_RE.test(cleanIssn)) {
    searchExpr = `issn:${cleanIssn}`;
  } else {
    const safeTerm = cleanQuery.replace(/[:"'()\\/*?[\]{}~^+-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safeTerm.length < 3) return [];
    searchExpr = params.indonesianOnly
      ? `bibjson.title:${safeTerm} AND bibjson.publisher.country:ID`
      : `bibjson.title:${safeTerm}`;
  }

  const res = await fetchJsonWithTimeout(
    `https://doaj.org/api/search/journals/${encodeURIComponent(searchExpr)}?pageSize=${pageSize}`,
  );
  let matches: IndonesianJournalMatch[] = [];
  if (res.ok && res.data && typeof res.data === 'object') {
    const results = (res.data as { results?: DoajJournalItem[] }).results;
    if (Array.isArray(results)) {
      matches = results
        .map(mapDoajJournal)
        .filter((m): m is IndonesianJournalMatch => m !== null);
    }
  }

  matches.sort((a, b) => Number(b.isIndonesian) - Number(a.isIndonesian));
  setCached(cacheKey, matches);
  return matches;
}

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

export async function performIndonesianLookup(params: {
  query?: string;
  issn?: string;
  doi?: string;
  indonesianOnly?: boolean;
}): Promise<IndonesianLookupResult> {
  const cleanIssn = (params.issn || '').trim().toUpperCase();
  const cleanDoi = (params.doi || '').trim().replace(/^https?:\/\/doi\.org\//i, '');
  const cleanQuery = (params.query || '').trim().slice(0, 140);
  const effectiveQuery = cleanQuery || cleanDoi || cleanIssn;

  const [openAlexMatches, doajMatches, sintaRes, arjunaRes, garudaRes] = await Promise.all([
    lookupOpenAlexSources({
      query: cleanQuery,
      issn: ISSN_RE.test(cleanIssn) ? cleanIssn : undefined,
      indonesianOnly: params.indonesianOnly,
      perPage: 5,
    }),
    lookupDoajJournals({
      query: cleanQuery,
      issn: ISSN_RE.test(cleanIssn) ? cleanIssn : undefined,
      indonesianOnly: params.indonesianOnly,
      pageSize: 5,
    }),
    queryInstitutionalApi('sinta', effectiveQuery, cleanIssn),
    queryInstitutionalApi('arjuna', effectiveQuery, cleanIssn),
    queryInstitutionalApi('garuda', effectiveQuery, cleanIssn),
  ]);

  return {
    query: cleanQuery,
    issn: cleanIssn,
    doi: cleanDoi,
    openAlexMatches,
    doajMatches,
    institutionalResults: [sintaRes, arjunaRes, garudaRes],
    portalLinks: {
      sintaJournals: buildSintaJournalUrl(cleanIssn || cleanQuery),
      sintaAuthors: buildSintaAuthorUrl(cleanQuery),
      garudaDocuments: buildGarudaSearchUrl(cleanDoi || cleanQuery || cleanIssn),
      arjunaPortal: buildArjunaPortalUrl(),
    },
  };
}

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

  // Group citations by unique journal name (or fallback parsed_title if no journal matched yet)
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
      const [oaList, doajList] = await Promise.all([
        lookupOpenAlexSources({ query: entry.journalQuery, perPage: 2 }),
        lookupDoajJournals({ query: entry.journalQuery, pageSize: 2 }),
      ]);
      const oaMatch = oaList[0] || null;
      const doajMatch = doajList[0] || null;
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
