/**
 * Saksia Institutional Registry Sidecar (SINTA / ARJUNA / GARUDA)
 * ---------------------------------------------------------------
 * Standalone lightweight HTTP adapter designed to run on an authorized
 * Indonesian university, publisher, or LLDIKTI network. Point Saksia's
 * SINTA_API_URL, ARJUNA_API_URL, and GARUDA_API_URL environment variables
 * at this sidecar's HTTPS endpoints:
 *   - GET /sinta?q=<issn-or-title>
 *   - GET /arjuna?q=<issn-or-title>
 *   - GET /garuda?q=<doi-or-title>
 *
 * Security & Concurrency:
 * - Zero external dependencies (Node.js built-ins only)
 * - Optional Bearer token auth via SIDECAR_API_TOKEN
 * - Bounded in-memory TTL cache + per-IP sliding-window rate limiter
 * - Strict HTTPS upstream URL checks + request timeout
 *
 * Run with:
 *   npx tsx sidecar/server.ts
 */

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.SIDECAR_PORT || 4040);
const SIDECAR_API_TOKEN = (process.env.SIDECAR_API_TOKEN || '').trim();
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 60;

type ServiceKey = 'sinta' | 'arjuna' | 'garuda';

interface NormalizedRecord {
  title: string;
  publisher: string;
  issn: string;
  accreditation?: string;
  url?: string;
}

interface CacheEntry {
  expiresAt: number;
  data: NormalizedRecord[];
}

const cache = new Map<string, CacheEntry>();
const rateHits = new Map<string, number[]>();

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cache) {
    if (now > v.expiresAt) cache.delete(k);
  }
  const cutoff = now - RATE_WINDOW_MS;
  for (const [ip, tsList] of rateHits) {
    const recent = tsList.filter((t) => t > cutoff);
    if (recent.length === 0) rateHits.delete(ip);
    else rateHits.set(ip, recent);
  }
}, 60_000);
cleanup.unref();

function safeCompareToken(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (rateHits.get(ip) || []).filter((t) => t > cutoff);
  if (recent.length >= RATE_MAX_REQ) return false;
  recent.push(now);
  rateHits.set(ip, recent);
  return true;
}

function getUpstreamConfig(service: ServiceKey): { url: string; token: string } {
  const upper = service.toUpperCase();
  const url = (process.env[`UPSTREAM_${upper}_URL`] || '').trim();
  const token = (process.env[`UPSTREAM_${upper}_TOKEN`] || '').trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1')) {
      return { url: '', token: '' };
    }
    return { url: url.replace(/\/$/, ''), token };
  } catch {
    return { url: '', token: '' };
  }
}

function normalizeUpstreamRecords(payload: unknown): NormalizedRecord[] {
  const obj = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(obj?.data)
      ? obj.data
      : Array.isArray(obj?.results)
        ? obj.results
        : Array.isArray(obj?.items)
          ? obj.items
          : [];

  return rawList.slice(0, 10).map((item) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      title: String(row.title || row.name || row.journal || '').trim().slice(0, 200),
      publisher: String(row.publisher || row.affiliation || row.institution || '').trim().slice(0, 160),
      issn: String(row.issn || row.eissn || row.pissn || row.sinta_id || row.id || '').trim().slice(0, 80),
      accreditation:
        row.accreditation || row.rank || row.sinta_rank
          ? String(row.accreditation || row.rank || row.sinta_rank).trim().slice(0, 40)
          : undefined,
      url: typeof row.url === 'string' && /^https?:\/\//i.test(row.url) ? row.url : undefined,
    };
  }).filter((r) => r.title.length > 0);
}

async function queryUpstream(service: ServiceKey, query: string): Promise<{ status: number; data: NormalizedRecord[]; note?: string }> {
  const cacheKey = `${service}:${query.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return { status: 200, data: cached.data };
  }

  const cfg = getUpstreamConfig(service);
  if (!cfg.url) {
    return {
      status: 503,
      data: [],
      note: `UPSTREAM_${service.toUpperCase()}_URL is not configured on this sidecar.`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const targetUrl = `${cfg.url}?q=${encodeURIComponent(query)}`;
    const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'SaksiaSidecar/1.0' };
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;

    const res = await fetch(targetUrl, { headers, signal: controller.signal });
    if (!res.ok) {
      return {
        status: 502,
        data: [],
        note: `Upstream ${service.toUpperCase()} endpoint responded with HTTP ${res.status}.`,
      };
    }

    const payload = await res.json();
    const normalized = normalizeUpstreamRecords(payload);
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: normalized });
    return { status: 200, data: normalized };
  } catch (err) {
    return {
      status: 502,
      data: [],
      note: err instanceof Error ? err.message : 'Upstream fetch failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  if (reqUrl.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'saksia-indonesia-sidecar',
      configured: {
        sinta: Boolean(getUpstreamConfig('sinta').url),
        arjuna: Boolean(getUpstreamConfig('arjuna').url),
        garuda: Boolean(getUpstreamConfig('garuda').url),
      },
    });
    return;
  }

  const clientIp = req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(clientIp)) {
    sendJson(res, 429, { error: 'Rate limit exceeded.' });
    return;
  }

  if (SIDECAR_API_TOKEN) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !safeCompareToken(token, SIDECAR_API_TOKEN)) {
      sendJson(res, 401, { error: 'Unauthorized' });
      return;
    }
  }

  const serviceMatch = reqUrl.pathname.match(/^\/(sinta|arjuna|garuda)$/);
  if (!serviceMatch || req.method !== 'GET') {
    sendJson(res, 404, { error: 'Not found. Use GET /sinta?q=..., /arjuna?q=..., or /garuda?q=...' });
    return;
  }

  const service = serviceMatch[1] as ServiceKey;
  const query = (reqUrl.searchParams.get('q') || '').trim().slice(0, 160);
  if (!query) {
    sendJson(res, 400, { error: 'Missing required query parameter: q' });
    return;
  }

  const result = await queryUpstream(service, query);
  sendJson(res, result.status, {
    service,
    query,
    data: result.data,
    ...(result.note ? { note: result.note } : {}),
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Saksia Indonesian registry sidecar listening on http://127.0.0.1:${PORT}`);
});
