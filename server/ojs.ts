import dns from 'node:dns/promises';
import net from 'node:net';
import type { OjsVerificationCheck, OjsVerificationResult } from '../src/types/provenance.ts';
import {
  buildArjunaPortalUrl,
  buildGarudaSearchUrl,
  buildSintaJournalUrl,
} from './indonesia.ts';

const USER_AGENT = 'Saksia/1.0 (+https://saksia.org; OAI-PMH/OJS verifier)';
const MAX_BODY_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8000;

function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : '';
    });
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // link-local
    }
    if (lower.startsWith('ff')) return true; // multicast
    const v4Mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) return isPrivateOrReservedIpv4(v4Mapped[1]);
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded URL credentials are not permitted.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Only standard ports (80, 443) are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname: ${host}`);
  }
  if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new Error('Target hostname resolves to a non-public IP address.');
  }
  return parsed;
}

async function safeFetchText(
  initialUrl: string,
  accept: string,
): Promise<{ status: number; finalUrl: string; contentType: string; body: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const validated = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(validated.toString(), {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: accept,
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects or missing redirect target.');
        }
        currentUrl = new URL(location, validated.toString()).toString();
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      const reader = res.body?.getReader();
      let received = 0;
      const chunks: Uint8Array[] = [];

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            received += value.byteLength;
            if (received > MAX_BODY_BYTES) {
              await reader.cancel();
              break;
            }
            chunks.push(value);
          }
        }
      }

      const decoder = new TextDecoder('utf-8');
      const total = new Uint8Array(chunks.reduce((sum, c) => sum + c.byteLength, 0));
      let offset = 0;
      for (const c of chunks) {
        total.set(c, offset);
        offset += c.byteLength;
      }

      return {
        status: res.status,
        finalUrl: validated.toString(),
        contentType,
        body: decoder.decode(total),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Exceeded redirect limit.');
}

function extractXmlTag(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
}

function parseMetaTags(html: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const metaRe = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaRe.exec(html)) !== null) {
    const tag = match[0];
    const nameMatch = tag.match(/\bname\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!nameMatch || !contentMatch) continue;
    const key = (nameMatch[1] || nameMatch[2] || nameMatch[3] || '').trim().toLowerCase();
    const val = decodeEntities((contentMatch[1] ?? contentMatch[2] ?? contentMatch[3] ?? '').trim());
    if (!key || !val) continue;
    const list = map.get(key) || [];
    list.push(val);
    map.set(key, list);
  }

  return map;
}

function deriveOaiCandidateUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const path = parsed.pathname.replace(/\/+$/, '');
    if (/\/oai$/i.test(path)) {
      return `${parsed.origin}${path}`;
    }
    const articleIdx = path.search(/\/article\/(view|download)\b/i);
    if (articleIdx >= 0) {
      return `${parsed.origin}${path.slice(0, articleIdx)}/oai`;
    }
    const issueIdx = path.search(/\/issue\/(view|archive|current)\b/i);
    if (issueIdx >= 0) {
      return `${parsed.origin}${path.slice(0, issueIdx)}/oai`;
    }
    const aboutIdx = path.search(/\/about(\/|$)/i);
    if (aboutIdx >= 0) {
      return `${parsed.origin}${path.slice(0, aboutIdx)}/oai`;
    }
    return `${parsed.origin}${path}/oai`;
  } catch {
    return '';
  }
}

async function probeOaiEndpoint(oaiBaseUrl: string): Promise<OjsVerificationResult['oai']> {
  const empty: OjsVerificationResult['oai'] = {
    detected: false,
    endpointUrl: oaiBaseUrl,
    garudaReady: false,
    repositoryName: '',
    protocolVersion: '',
    baseUrl: '',
    adminEmailPresent: false,
    earliestDatestamp: '',
    deletedRecord: '',
    granularity: '',
    hasSampleRecords: null,
  };

  if (!oaiBaseUrl) return empty;

  try {
    const identifyUrl = `${oaiBaseUrl}?verb=Identify`;
    const res = await safeFetchText(identifyUrl, 'application/xml, text/xml, */*;q=0.5');
    if (res.status < 200 || res.status >= 300) return empty;

    const xml = res.body;
    if (!/<OAI-PMH\b/i.test(xml) || !/<Identify\b/i.test(xml)) {
      return empty;
    }

    const repositoryName = extractXmlTag(xml, 'repositoryName');
    const protocolVersion = extractXmlTag(xml, 'protocolVersion');
    const baseUrl = extractXmlTag(xml, 'baseURL');
    const adminEmailPresent = Boolean(extractXmlTag(xml, 'adminEmail'));
    const earliestDatestamp = extractXmlTag(xml, 'earliestDatestamp');
    const deletedRecord = extractXmlTag(xml, 'deletedRecord');
    const granularity = extractXmlTag(xml, 'granularity');

    let hasSampleRecords: boolean | null = null;
    try {
      const listRes = await safeFetchText(
        `${oaiBaseUrl}?verb=ListIdentifiers&metadataPrefix=oai_dc`,
        'application/xml, text/xml, */*;q=0.5',
      );
      if (listRes.status >= 200 && listRes.status < 300 && /<OAI-PMH\b/i.test(listRes.body)) {
        hasSampleRecords = /<header\b/i.test(listRes.body) && !/<error\s+code="noRecordsMatch"/i.test(listRes.body);
      }
    } catch {
      hasSampleRecords = null;
    }

    const garudaReady =
      protocolVersion === '2.0' &&
      repositoryName.length > 0 &&
      earliestDatestamp.length > 0 &&
      hasSampleRecords !== false;

    return {
      detected: true,
      endpointUrl: oaiBaseUrl,
      garudaReady,
      repositoryName,
      protocolVersion,
      baseUrl,
      adminEmailPresent,
      earliestDatestamp,
      deletedRecord,
      granularity,
      hasSampleRecords,
    };
  } catch {
    return empty;
  }
}

export async function verifyOjsEndpoint(rawInput: string): Promise<OjsVerificationResult> {
  const inputUrl = rawInput.trim();
  const checkedAt = new Date().toISOString();

  const normalizedUrl = /^https?:\/\//i.test(inputUrl) ? inputUrl : `https://${inputUrl}`;
  const isDirectOai = /\/oai(\?|$)/i.test(normalizedUrl) || /[?&]verb=Identify\b/i.test(normalizedUrl);

  const emptyMetadata: OjsVerificationResult['metadata'] = {
    title: '',
    authors: [],
    journalTitle: '',
    issn: '',
    doi: '',
    publicationDate: '',
    volume: '',
    issue: '',
    pdfUrl: '',
    publisher: '',
  };

  const baseResult: OjsVerificationResult = {
    inputUrl,
    normalizedUrl,
    mode: isDirectOai ? 'oai_pmh' : 'article_or_journal',
    reachable: false,
    httpStatus: 0,
    checkedAt,
    oai: {
      detected: false,
      endpointUrl: '',
      garudaReady: false,
      repositoryName: '',
      protocolVersion: '',
      baseUrl: '',
      adminEmailPresent: false,
      earliestDatestamp: '',
      deletedRecord: '',
      granularity: '',
      hasSampleRecords: null,
    },
    metadata: emptyMetadata,
    checks: [],
    portalLinks: {
      sinta: buildSintaJournalUrl(''),
      garuda: buildGarudaSearchUrl(''),
      arjuna: buildArjunaPortalUrl(),
    },
  };

  let validatedUrl: URL;
  try {
    validatedUrl = await assertSafePublicUrl(normalizedUrl);
  } catch (err) {
    return {
      ...baseResult,
      error: err instanceof Error ? err.message : 'Invalid or blocked URL.',
    };
  }

  const isHttps = validatedUrl.protocol === 'https:';

  if (isDirectOai) {
    const cleanOaiBase = `${validatedUrl.origin}${validatedUrl.pathname.replace(/\/+$/, '')}`;
    const oai = await probeOaiEndpoint(cleanOaiBase);
    const checks: OjsVerificationCheck[] = [
      {
        id: 'https',
        label: 'HTTPS Transport',
        passed: isHttps,
        detail: isHttps
          ? 'Endpoint uses TLS/HTTPS.'
          : 'Endpoint uses plain HTTP; HTTPS is recommended for national indexing.',
      },
      {
        id: 'oai_v2',
        label: 'OAI-PMH v2.0 Identify',
        passed: oai.detected && oai.protocolVersion === '2.0',
        detail: oai.detected
          ? `Detected protocol version ${oai.protocolVersion || 'unknown'} (${oai.repositoryName || 'unnamed'}).`
          : 'No valid OAI-PMH Identify XML response received.',
      },
      {
        id: 'admin_contact',
        label: 'Admin Contact Email',
        passed: oai.adminEmailPresent,
        detail: oai.adminEmailPresent
          ? 'Repository publishes an administrative contact email.'
          : 'Missing <adminEmail> in OAI-PMH Identify response.',
      },
      {
        id: 'oai_records',
        label: 'Harvestable Dublin Core Records',
        passed: oai.hasSampleRecords === true,
        detail:
          oai.hasSampleRecords === true
            ? 'Sample oai_dc identifiers are available for GARUDA harvesting.'
            : oai.hasSampleRecords === false
              ? 'No harvestable oai_dc identifiers returned.'
              : 'Could not confirm oai_dc record listing.',
      },
    ];

    const lookupTerm = oai.repositoryName || validatedUrl.hostname;
    return {
      ...baseResult,
      normalizedUrl: cleanOaiBase,
      reachable: oai.detected,
      httpStatus: oai.detected ? 200 : 0,
      oai,
      checks,
      portalLinks: {
        sinta: buildSintaJournalUrl(lookupTerm),
        garuda: buildGarudaSearchUrl(lookupTerm),
        arjuna: buildArjunaPortalUrl(),
      },
    };
  }

  let pageRes: { status: number; finalUrl: string; contentType: string; body: string };
  try {
    pageRes = await safeFetchText(
      validatedUrl.toString(),
      'text/html, application/xhtml+xml, application/xml;q=0.9, */*;q=0.5',
    );
  } catch (err) {
    return {
      ...baseResult,
      error: err instanceof Error ? err.message : 'Unable to reach target journal URL.',
    };
  }

  const metas = parseMetaTags(pageRes.body);
  const first = (...keys: string[]) => {
    for (const k of keys) {
      const vals = metas.get(k);
      if (vals && vals[0]) return vals[0];
    }
    return '';
  };

  const titleTag =
    decodeEntities((pageRes.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim());

  const metadata: OjsVerificationResult['metadata'] = {
    title: first('citation_title', 'dc.title', 'og:title') || titleTag,
    authors: metas.get('citation_author') || metas.get('dc.creator.personalname') || [],
    journalTitle: first('citation_journal_title', 'dc.source', 'citation_conference_title'),
    issn: first('citation_issn', 'dc.source.issn'),
    doi: first('citation_doi', 'dc.identifier.doi').replace(/^https?:\/\/doi\.org\//i, ''),
    publicationDate: first('citation_publication_date', 'citation_date', 'dc.date.issued'),
    volume: first('citation_volume', 'dc.source.volume'),
    issue: first('citation_issue', 'dc.source.issue'),
    pdfUrl: first('citation_pdf_url'),
    publisher: first('citation_publisher', 'dc.publisher'),
  };

  const candidateOai = deriveOaiCandidateUrl(pageRes.finalUrl);
  const oai = await probeOaiEndpoint(candidateOai);

  const checks: OjsVerificationCheck[] = [
    {
      id: 'https',
      label: 'HTTPS Transport',
      passed: pageRes.finalUrl.startsWith('https://'),
      detail: pageRes.finalUrl.startsWith('https://')
        ? 'Journal URL uses HTTPS.'
        : 'Journal URL does not use HTTPS.',
    },
    {
      id: 'oai_v2',
      label: 'GARUDA OAI-PMH v2.0',
      passed: oai.garudaReady,
      detail: oai.garudaReady
        ? `OAI-PMH v2.0 active at ${oai.endpointUrl}.`
        : oai.detected
          ? `OAI-PMH detected (${oai.protocolVersion || 'unknown'}), but some readiness fields are missing.`
          : `No OAI-PMH v2.0 interface detected at ${candidateOai}.`,
    },
    {
      id: 'scholar_meta',
      label: 'Citation Metadata Tags',
      passed: Boolean(metadata.title && (metadata.journalTitle || metadata.issn)),
      detail:
        metadata.title && (metadata.journalTitle || metadata.issn)
          ? 'Found OJS/Google Scholar citation_* metadata tags.'
          : 'Limited citation_* meta tags (expected on journal homepages; full tags appear on article pages).',
    },
    {
      id: 'doi_issn',
      label: 'Persistent Identifier (DOI / ISSN)',
      passed: Boolean(metadata.doi || metadata.issn),
      detail:
        metadata.doi || metadata.issn
          ? [metadata.issn ? `ISSN ${metadata.issn}` : '', metadata.doi ? `DOI ${metadata.doi}` : '']
              .filter(Boolean)
              .join(' · ')
          : 'No DOI or ISSN meta tag found on this page.',
    },
  ];

  const sintaQuery = metadata.issn || metadata.journalTitle || oai.repositoryName || validatedUrl.hostname;
  const garudaQuery = metadata.doi || metadata.title || metadata.issn || oai.repositoryName || validatedUrl.hostname;

  return {
    ...baseResult,
    normalizedUrl: pageRes.finalUrl,
    reachable: pageRes.status >= 200 && pageRes.status < 400,
    httpStatus: pageRes.status,
    oai,
    metadata,
    checks,
    portalLinks: {
      sinta: buildSintaJournalUrl(sintaQuery),
      garuda: buildGarudaSearchUrl(garudaQuery),
      arjuna: buildArjunaPortalUrl(),
    },
  };
}
