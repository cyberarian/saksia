import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { verifyAllCitations } from './server/citations.ts';
import {
  ConflictError,
  NotFoundError,
  closeDatabase,
  createDocumentRecord,
  createRevisionFromDocument,
  deleteDocument,
  getCitations,
  getDocumentAsset,
  getDocumentDetail,
  getDocumentSource,
  getOrCreateSigningKey,
  listDocuments,
  replaceAiDisclosures,
  replaceCitations,
  replaceContributors,
  signAndPersistManifest,
  updateDocumentContent,
  updateDocumentStatus,
} from './server/db.ts';
import {
  buildRoCrateZipBundle,
  generateQrDataUrl,
  sanitizeArchiveFilename,
} from './server/exporter.ts';
import {
  auditDocumentForIndonesia,
  getIndonesiaEcosystemStatus,
  performIndonesianLookup,
} from './server/indonesia.ts';
import { verifyOjsEndpoint } from './server/ojs.ts';
import { extractManuscriptFromFile, parseManuscript } from './server/parser.ts';
import {
  isValidOrcid,
  normalizeOrcid,
  type AiDisclosureRecord,
  type CitationRecord,
  type CitationStatus,
  type ContributorRecord,
  type DocumentStatus,
  type PrivacyMode,
} from './src/types/provenance.ts';

const PORT = 3000;
const MAX_ARRAY_ITEMS = 200;
const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const ASSET_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const SAFE_RASTER_ASSET_MIMES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_STATUSES: ReadonlySet<string> = new Set([
  'draft',
  'active',
  'updated',
  'retracted',
  'superseded',
]);

const ALLOWED_CIT_STATUSES: ReadonlySet<string> = new Set([
  'verified',
  'mismatch',
  'retracted',
  'not_found',
  'pending',
]);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

// Security headers safe for embedded preview contexts
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Bounded in-memory per-IP sliding-window rate limiter
function createRateLimiter(options: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, timestamps] of hits) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) hits.delete(ip);
      else hits.set(ip, recent);
    }
  }, options.windowMs);
  cleanupTimer.unref();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(ip) || []).filter((ts) => ts > cutoff);
    if (recent.length >= options.max) {
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 240 });
const ingestLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
const auditLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
const lookupLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });
const exportLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

app.use('/api', apiLimiter);

// Ensure persistent institutional Ed25519 keypair exists on boot
getOrCreateSigningKey();

function getBaseUrl(req: express.Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const proto = rawProto === 'https' ? 'https' : 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
    .split(',')[0]
    .trim();
  const safeHost = SAFE_HOST_RE.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${safeHost}`;
}

function asTrimmedString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseExpectedRevision(body: unknown): number | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const val = (body as { expectedRevisionSeq?: unknown }).expectedRevisionSeq;
  if (typeof val === 'number' && Number.isInteger(val) && val > 0) return val;
  return undefined;
}

function validateDocId(req: express.Request, res: express.Response): string | null {
  const id = req.params.id;
  if (!id || !DOC_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid document identifier' });
    return null;
  }
  return id;
}

function handleMutationError(res: express.Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof ConflictError) {
    res.status(409).json({
      error: err.message,
      code: err.code,
      document: getDocumentDetail(err.docId),
    });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: err instanceof Error ? err.message : fallbackMessage });
}

function sanitizeContributorsInput(raw: unknown): Array<Omit<ContributorRecord, 'doc_id'>> {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ARRAY_ITEMS).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const roles = Array.isArray(obj.credit_roles)
      ? obj.credit_roles.filter((r): r is string => typeof r === 'string').slice(0, 14)
      : [];
    return {
      id: asTrimmedString(obj.id, 64),
      name: asTrimmedString(obj.name, 160),
      orcid: normalizeOrcid(asTrimmedString(obj.orcid, 64)),
      ror_id: asTrimmedString(obj.ror_id, 64),
      affiliation: asTrimmedString(obj.affiliation, 240),
      credit_roles: roles as ContributorRecord['credit_roles'],
    };
  });
}

function sanitizeAiDisclosuresInput(raw: unknown): Array<Omit<AiDisclosureRecord, 'doc_id'>> {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ARRAY_ITEMS).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: asTrimmedString(obj.id, 64),
      tool_name: asTrimmedString(obj.tool_name, 160),
      model_version: asTrimmedString(obj.model_version, 80),
      delegation_category: asTrimmedString(obj.delegation_category, 120),
      scope_note: asTrimmedString(obj.scope_note, 600),
      human_oversight_note: asTrimmedString(obj.human_oversight_note, 600),
      gaidet_level: asTrimmedString(obj.gaidet_level, 120),
    };
  });
}

function sanitizeCitationsInput(raw: unknown): Array<Omit<CitationRecord, 'doc_id'>> {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ARRAY_ITEMS).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const rawStatus = typeof obj.status === 'string' ? obj.status : 'pending';
    const status: CitationStatus = ALLOWED_CIT_STATUSES.has(rawStatus)
      ? (rawStatus as CitationStatus)
      : 'pending';
    return {
      id: asTrimmedString(obj.id, 64),
      raw_text: asTrimmedString(obj.raw_text, 600),
      inline_marker: asTrimmedString(obj.inline_marker, 32),
      doi: asTrimmedString(obj.doi, 180).replace(/^https?:\/\/doi\.org\//i, ''),
      arxiv_id: asTrimmedString(obj.arxiv_id, 64).replace(/^arXiv:/i, ''),
      parsed_title: asTrimmedString(obj.parsed_title, 320),
      parsed_authors: asTrimmedString(obj.parsed_authors, 240),
      parsed_year: asTrimmedString(obj.parsed_year, 16),
      status,
      registry_source: asTrimmedString(obj.registry_source, 80),
      matched_title: asTrimmedString(obj.matched_title, 320),
      matched_authors: asTrimmedString(obj.matched_authors, 240),
      matched_year: asTrimmedString(obj.matched_year, 16),
      matched_journal: asTrimmedString(obj.matched_journal, 200),
      is_retracted: Boolean(obj.is_retracted),
      claim_excerpt: asTrimmedString(obj.claim_excerpt, 400),
      verification_notes: asTrimmedString(obj.verification_notes, 600),
    };
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'saksia-provenance-engine', timestamp: new Date().toISOString() });
});

app.get('/api/documents', (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const docs = listDocuments(q, status);
    res.json({ documents: docs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list documents' });
  }
});

app.get('/api/documents/:id', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: doc });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load document' });
  }
});

app.post('/api/documents/ingest', ingestLimiter, async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const filename = sanitizeArchiveFilename(
      asTrimmedString(body.filename, 140) || 'manuscript.md',
      'manuscript.md',
    );
    const mimeType = asTrimmedString(body.mimeType, 120) || 'text/markdown';
    const base64Data = typeof body.base64Data === 'string' ? body.base64Data : undefined;
    const rawText = typeof body.rawText === 'string' ? body.rawText : undefined;
    const privacyMode: PrivacyMode = body.privacyMode === 'gemini' ? 'gemini' : 'local';
    const runRegistryAudit = body.runRegistryAudit !== false;

    const extracted = await extractManuscriptFromFile({
      filename,
      mimeType,
      base64Data,
      rawText,
    });

    if (!extracted.contentText || extracted.contentText.trim().length < 20) {
      res
        .status(400)
        .json({ error: 'Extracted document text is empty or too short (minimum 20 characters).' });
      return;
    }

    const parsed = await parseManuscript({
      rawContent: extracted.contentText,
      fallbackTitle: filename,
      privacyMode,
      extractedMeta: extracted.extractedMeta,
      structuredCitations: extracted.structuredCitations,
    });

    const docId = createDocumentRecord({
      title: parsed.title,
      abstract: parsed.abstract,
      contentText: parsed.contentText,
      sourceFilename: filename,
      sourceMime: extracted.resolvedMime,
      sourceSha256: extracted.sourceSha256,
      layout: extracted.layout,
      pageCount: extracted.layout.pageCount,
      layoutMode: extracted.layout.mode,
      ingestionWarnings: extracted.warnings,
      sourceFile: extracted.originalBuffer
        ? {
            filename,
            mimeType: extracted.resolvedMime,
            sha256: extracted.sourceSha256,
            data: extracted.originalBuffer,
          }
        : null,
      assets: extracted.assets,
      status: 'draft',
      statusReason: `Ingested via ${parsed.extractionEngine}`,
      privacyMode,
    });

    // Pre-populate contributors only when clearly extracted from structured metadata (JATS/HTML/DOCX/PDF)
    if (parsed.authors.length > 0) {
      const initialContribs = parsed.authors
        .filter((a) => a.name.trim().length > 1)
        .slice(0, 25)
        .map((a, idx) => ({
          id: `contrib_init_${idx + 1}`,
          name: a.name.trim().slice(0, 160),
          orcid: isValidOrcid(a.orcid) ? normalizeOrcid(a.orcid) : '',
          ror_id: (a.ror_id || '').slice(0, 64),
          affiliation: (a.affiliation || '').slice(0, 240),
          credit_roles: [],
        }));
      if (initialContribs.length > 0) {
        replaceContributors(docId, initialContribs);
      }
    }

    if (parsed.citations.length > 0) {
      replaceCitations(docId, parsed.citations, undefined, { trustIncomingAudit: true });
    }

    // Run upstream registry network calls outside any SQLite write transaction
    if (runRegistryAudit && parsed.citations.length > 0) {
      const savedDoc = getDocumentDetail(docId);
      if (savedDoc) {
        const verified = await verifyAllCitations(savedDoc.citations);
        replaceCitations(docId, verified, savedDoc.revision_seq, { trustIncomingAudit: true });
      }
    }

    const detail = getDocumentDetail(docId);
    res.status(201).json({
      document: detail,
      extractionEngine: parsed.extractionEngine,
      piiRedactionCount: parsed.piiRedactionCount,
      pageCount: extracted.layout.pageCount,
      layoutMode: extracted.layout.mode,
      warnings: extracted.warnings,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to ingest manuscript',
    });
  }
});

app.patch('/api/documents/:id', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const updates: { title?: string; abstract?: string; contentText?: string } = {};
    if (typeof body.title === 'string') updates.title = body.title.trim().slice(0, 300);
    if (typeof body.abstract === 'string') updates.abstract = body.abstract.slice(0, 5000);
    if (typeof body.contentText === 'string') updates.contentText = body.contentText.slice(0, 500_000);

    updateDocumentContent(id, updates, parseExpectedRevision(body));
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Failed to update document');
  }
});

app.post('/api/documents/:id/verify-citations', auditLimiter, async (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const snapshot = getDocumentDetail(id);
    if (!snapshot) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const expectedRevision = parseExpectedRevision(req.body) ?? snapshot.revision_seq;
    // Perform network I/O outside any SQLite transaction so concurrent readers/writers never block
    const verified = await verifyAllCitations(snapshot.citations);
    replaceCitations(id, verified, expectedRevision, { trustIncomingAudit: true });
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Citation verification failed');
  }
});

app.put('/api/documents/:id/citations', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    if (!Array.isArray(body.citations)) {
      res.status(400).json({ error: 'citations must be an array' });
      return;
    }
    replaceCitations(id, sanitizeCitationsInput(body.citations), parseExpectedRevision(body), {
      trustIncomingAudit: false,
    });
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Failed to save citations');
  }
});

app.put('/api/documents/:id/contributors', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    if (!Array.isArray(body.contributors)) {
      res.status(400).json({ error: 'contributors must be an array' });
      return;
    }
    replaceContributors(
      id,
      sanitizeContributorsInput(body.contributors),
      parseExpectedRevision(body),
    );
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Failed to update contributors');
  }
});

app.put('/api/documents/:id/ai-disclosures', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    if (!Array.isArray(body.disclosures)) {
      res.status(400).json({ error: 'disclosures must be an array' });
      return;
    }
    replaceAiDisclosures(
      id,
      sanitizeAiDisclosuresInput(body.disclosures),
      parseExpectedRevision(body),
    );
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Failed to update AI disclosures');
  }
});

app.post('/api/documents/:id/sign', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const signedBy =
      asTrimmedString(body.signedBy, 160) || 'Institutional Editorial Signer';
    const manifest = signAndPersistManifest(
      id,
      signedBy,
      getBaseUrl(req),
      parseExpectedRevision(body),
    );
    if (!manifest) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: getDocumentDetail(id), manifest });
  } catch (err) {
    handleMutationError(res, err, 'Failed to sign manifest');
  }
});

app.get('/api/documents/:id/verify-signature', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ signatureCheck: doc.signature_check });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Signature verification failed' });
  }
});

app.get('/api/documents/:id/pds', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({
      docId: doc.id,
      title: doc.title,
      version: doc.version,
      status: doc.status,
      pds_breakdown: doc.pds_breakdown,
      signature_check: doc.signature_check,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDS lookup failed' });
  }
});

app.post('/api/documents/:id/status', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const status = typeof body.status === 'string' ? body.status : '';
    const reason = asTrimmedString(body.reason, 500);
    if (!ALLOWED_DOC_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    updateDocumentStatus(id, status as DocumentStatus, reason, parseExpectedRevision(body));
    res.json({ document: getDocumentDetail(id) });
  } catch (err) {
    handleMutationError(res, err, 'Status update failed');
  }
});

app.post('/api/documents/:id/revise', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const reason = asTrimmedString(body.reason, 500) || 'Editorial revision';
    const newId = createRevisionFromDocument(id, {
      title: typeof body.title === 'string' ? body.title.trim().slice(0, 300) : undefined,
      abstract: typeof body.abstract === 'string' ? body.abstract.slice(0, 5000) : undefined,
      contentText:
        typeof body.contentText === 'string' ? body.contentText.slice(0, 500_000) : undefined,
      reason,
      expectedRevisionSeq: parseExpectedRevision(body),
    });
    if (!newId) {
      res.status(404).json({ error: 'Source document not found' });
      return;
    }
    res.status(201).json({ document: getDocumentDetail(newId) });
  } catch (err) {
    handleMutationError(res, err, 'Revision creation failed');
  }
});

app.get('/api/documents/:id/qr', async (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const verifyUrl = `${getBaseUrl(req)}/verify/${encodeURIComponent(doc.id)}`;
    const dataUrl = await generateQrDataUrl(verifyUrl);
    res.json({ dataUrl, verifyUrl });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'QR generation failed' });
  }
});

app.get('/api/documents/:id/source-file', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const source = getDocumentSource(id);
    if (!source) {
      res.status(404).json({ error: 'Original source file not archived for this document.' });
      return;
    }
    const safeName = sanitizeArchiveFilename(source.filename, 'manuscript.bin');
    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const isPdf = source.mime_type === 'application/pdf';
    // Only allow inline display for PDFs; force download + sandbox for HTML/XML/DOCX to prevent script execution
    const disposition = isPdf && !forceDownload ? 'inline' : 'attachment';
    res.setHeader('Content-Type', isPdf ? 'application/pdf' : source.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    if (!isPdf) {
      res.setHeader('Content-Security-Policy', 'sandbox');
    }
    res.send(source.data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to serve source file' });
  }
});

app.get('/api/documents/:id/assets/:assetId', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  const assetId = req.params.assetId;
  if (!assetId || !ASSET_ID_RE.test(assetId)) {
    res.status(400).json({ error: 'Invalid asset identifier' });
    return;
  }
  try {
    const asset = getDocumentAsset(id, assetId);
    if (!asset || !SAFE_RASTER_ASSET_MIMES.has(asset.mime_type)) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    res.setHeader('Content-Type', asset.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(asset.data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to serve asset' });
  }
});

app.get('/api/documents/:id/export-crate', exportLimiter, async (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const sourceFile = getDocumentSource(id);
    const verifyUrl = `${getBaseUrl(req)}/verify/${encodeURIComponent(doc.id)}`;
    const zipBuf = await buildRoCrateZipBundle(doc, verifyUrl, sourceFile);
    const safeDownloadName = sanitizeArchiveFilename(
      `saksia-rocrate-${doc.id}-v${doc.version}.zip`,
      'saksia-rocrate.zip',
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.send(zipBuf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
  }
});

app.delete('/api/documents/:id', (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const deleted = deleteDocument(id);
    if (!deleted) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

// Live ORCID & ROR lookup proxies with strict validation and timeouts
app.get('/api/lookup/orcid/:orcid', lookupLimiter, async (req, res) => {
  try {
    const clean = normalizeOrcid(req.params.orcid);
    if (!isValidOrcid(clean)) {
      res
        .status(400)
        .json({ error: 'Invalid ORCID format or checksum (expected valid 0000-0000-0000-000X)' });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`https://pub.orcid.org/v3.0/${encodeURIComponent(clean)}/person`, {
        headers: { Accept: 'application/json', 'User-Agent': 'Saksia/1.0' },
        signal: controller.signal,
      });
      if (!response.ok) {
        res.status(404).json({ error: 'ORCID record not found' });
        return;
      }
      const data = (await response.json()) as {
        name?: { 'given-names'?: { value?: string }; 'family-name'?: { value?: string } };
      };
      const given = data.name?.['given-names']?.value || '';
      const family = data.name?.['family-name']?.value || '';
      const fullName = [given, family].filter(Boolean).join(' ');
      res.json({ orcid: clean, name: fullName });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    res.status(502).json({ error: 'ORCID registry lookup unreachable' });
  }
});

app.get('/api/lookup/ror', lookupLimiter, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    if (!q) {
      res.json({ organizations: [] });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(
        `https://api.ror.org/v2/organizations?query=${encodeURIComponent(q)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'Saksia/1.0' },
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        res.json({ organizations: [] });
        return;
      }
      const data = (await response.json()) as {
        items?: Array<{
          id?: string;
          names?: Array<{ value?: string; types?: string[] }>;
        }>;
      };
      const organizations = (data.items || []).slice(0, 6).map((item) => {
        const displayName =
          item.names?.find((n) => n.types?.includes('ror_display'))?.value ||
          item.names?.[0]?.value ||
          'Unknown';
        return {
          rorId: (item.id || '').replace(/^https?:\/\/ror\.org\//i, ''),
          name: displayName,
        };
      });
      res.json({ organizations });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    res.json({ organizations: [] });
  }
});

// Indonesian Journal Ecosystem (SINTA, ARJUNA, GARUDA + live OpenAlex/DOAJ)
app.get('/api/indonesia/status', (_req, res) => {
  res.json(getIndonesiaEcosystemStatus());
});

app.get('/api/indonesia/lookup', lookupLimiter, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 140) : '';
    const issn = typeof req.query.issn === 'string' ? req.query.issn.trim().slice(0, 20) : '';
    const doi = typeof req.query.doi === 'string' ? req.query.doi.trim().slice(0, 180) : '';
    const indonesianOnly = req.query.idOnly === 'true' || req.query.idOnly === '1';
    const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 15;
    const limit = Number.isFinite(rawLimit) ? Math.min(25, Math.max(1, rawLimit)) : 15;

    if (!q && !issn && !doi) {
      res.status(400).json({ error: 'Provide at least one query parameter: q, issn, or doi.' });
      return;
    }

    const result = await performIndonesianLookup({
      query: q,
      issn,
      doi,
      indonesianOnly,
      limit,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Indonesian ecosystem lookup failed',
    });
  }
});

app.post('/api/documents/:id/check-indonesia', auditLimiter, async (req, res) => {
  const id = validateDocId(req, res);
  if (!id) return;
  try {
    const doc = getDocumentDetail(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const report = await auditDocumentForIndonesia(doc);
    res.json({ report });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Indonesian ecosystem check failed',
    });
  }
});

app.post('/api/indonesia/verify-ojs', lookupLimiter, async (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const rawUrl = asTrimmedString(body.url, 500);
    if (!rawUrl) {
      res.status(400).json({ error: 'Provide an OJS journal, article, or OAI-PMH URL.' });
      return;
    }
    const result = await verifyOjsEndpoint(rawUrl);
    if (result.error && !result.reachable && result.checks.length === 0) {
      res.status(400).json({ error: result.error, result });
      return;
    }
    res.json({ result });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'OJS / OAI-PMH verification failed',
    });
  }
});

// Return JSON 404 for unknown API routes instead of SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Malformed JSON / payload error handler
app.use(
  (err: Error & { status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err.status === 413) {
      res.status(413).json({ error: 'Request payload is too large (max 16 MB).' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  },
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Saksia server listening on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;

  const shutdown = () => {
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
    setTimeout(() => {
      closeDatabase();
      process.exit(1);
    }, 8_000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer();
