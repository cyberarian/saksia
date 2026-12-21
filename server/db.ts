import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  VALID_CREDIT_ROLES,
  isValidOrcid,
  normalizeOrcid,
  type AiDisclosureRecord,
  type CitationRecord,
  type ContributorRecord,
  type CreditRole,
  type DocumentDetail,
  type DocumentStatus,
  type DocumentSummary,
  type LayoutMode,
  type ManifestRecord,
  type ManuscriptLayout,
  type PrivacyMode,
  type ProvenanceDensityBreakdown,
  type RevisionNode,
} from '../src/types/provenance.ts';
import {
  buildW3cProvRoCrateManifest,
  computeCanonicalContentHash,
  computeCanonicalProvenanceHash,
  generateEd25519KeyPair,
  signCanonicalManifest,
  verifyManifestSignature,
  type SigningKeyPair,
} from './crypto.ts';

const DB_PATH = path.resolve(process.cwd(), 'saksia.db');
const db = new DatabaseSync(DB_PATH);

export class ConflictError extends Error {
  readonly statusCode = 409;
  readonly code = 'CONFLICT';
  readonly docId: string;

  constructor(docId: string, message = 'Document was modified by another user. Reloading latest version.') {
    super(message);
    this.name = 'ConflictError';
    this.docId = docId;
  }
}

export class NotFoundError extends Error {
  readonly statusCode = 404;

  constructor(message = 'Document not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

// Configure SQLite for safe concurrent single-instance reads and writes
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
  PRAGMA wal_autocheckpoint = 1000;

  CREATE TABLE IF NOT EXISTS signing_keys (
    id TEXT PRIMARY KEY,
    public_key_pem TEXT NOT NULL,
    private_key_pem TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    abstract TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL,
    source_filename TEXT NOT NULL DEFAULT 'manuscript.txt',
    source_mime TEXT NOT NULL DEFAULT 'text/plain',
    sha256_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    status_reason TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1,
    revision_seq INTEGER NOT NULL DEFAULT 1,
    parent_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    provenance_density_score INTEGER NOT NULL DEFAULT 0,
    privacy_mode TEXT NOT NULL DEFAULT 'local',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
    doc_id UNINDEXED,
    title,
    abstract,
    content_text
  );

  CREATE TABLE IF NOT EXISTS contributors (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    orcid TEXT NOT NULL DEFAULT '',
    ror_id TEXT NOT NULL DEFAULT '',
    affiliation TEXT NOT NULL DEFAULT '',
    credit_roles TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS ai_disclosures (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    tool_name TEXT NOT NULL,
    model_version TEXT NOT NULL DEFAULT '',
    delegation_category TEXT NOT NULL,
    scope_note TEXT NOT NULL DEFAULT '',
    human_oversight_note TEXT NOT NULL DEFAULT '',
    gaidet_level TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS citations (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    raw_text TEXT NOT NULL,
    inline_marker TEXT NOT NULL DEFAULT '',
    doi TEXT NOT NULL DEFAULT '',
    arxiv_id TEXT NOT NULL DEFAULT '',
    parsed_title TEXT NOT NULL DEFAULT '',
    parsed_authors TEXT NOT NULL DEFAULT '',
    parsed_year TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    registry_source TEXT NOT NULL DEFAULT '',
    matched_title TEXT NOT NULL DEFAULT '',
    matched_authors TEXT NOT NULL DEFAULT '',
    matched_year TEXT NOT NULL DEFAULT '',
    matched_journal TEXT NOT NULL DEFAULT '',
    is_retracted INTEGER NOT NULL DEFAULT 0,
    claim_excerpt TEXT NOT NULL DEFAULT '',
    verification_notes TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS manifests (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    sha256_hash TEXT NOT NULL,
    jsonld_manifest TEXT NOT NULL,
    signature_b64 TEXT NOT NULL,
    public_key_pem TEXT NOT NULL,
    signed_at TEXT NOT NULL,
    signed_by TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS document_sources (
    doc_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    sha256_hash TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS document_assets (
    id TEXT NOT NULL,
    doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY (doc_id, id)
  );

  CREATE INDEX IF NOT EXISTS idx_documents_updated_at ON documents(updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_status_updated ON documents(status, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_parent_id ON documents(parent_id);
  CREATE INDEX IF NOT EXISTS idx_contributors_doc_id ON contributors(doc_id);
  CREATE INDEX IF NOT EXISTS idx_ai_disclosures_doc_id ON ai_disclosures(doc_id);
  CREATE INDEX IF NOT EXISTS idx_citations_doc_id ON citations(doc_id);
  CREATE INDEX IF NOT EXISTS idx_manifests_doc_lookup ON manifests(doc_id, version DESC, signed_at DESC);
`);

// Idempotent schema migrations for pre-existing databases
const docColumns = new Set(
  (db.prepare('PRAGMA table_info(documents)').all() as Array<{ name: string }>).map((c) => c.name),
);
if (!docColumns.has('revision_seq')) {
  db.exec('ALTER TABLE documents ADD COLUMN revision_seq INTEGER NOT NULL DEFAULT 1;');
}
if (!docColumns.has('layout_json')) {
  db.exec('ALTER TABLE documents ADD COLUMN layout_json TEXT;');
}
if (!docColumns.has('source_sha256')) {
  db.exec("ALTER TABLE documents ADD COLUMN source_sha256 TEXT NOT NULL DEFAULT '';");
}
if (!docColumns.has('page_count')) {
  db.exec('ALTER TABLE documents ADD COLUMN page_count INTEGER NOT NULL DEFAULT 0;');
}
if (!docColumns.has('layout_mode')) {
  db.exec("ALTER TABLE documents ADD COLUMN layout_mode TEXT NOT NULL DEFAULT 'flow';");
}
if (!docColumns.has('ingestion_warnings')) {
  db.exec("ALTER TABLE documents ADD COLUMN ingestion_warnings TEXT NOT NULL DEFAULT '[]';");
}

export function closeDatabase(): void {
  try {
    db.close();
  } catch {
    // ignore if already closed
  }
}

function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors if transaction was already closed
    }
    throw err;
  }
}

function assertRevisionMatches(docId: string, expectedRevisionSeq?: number): number {
  const row = db
    .prepare('SELECT revision_seq FROM documents WHERE id = ?')
    .get(docId) as { revision_seq: number } | undefined;
  if (!row) {
    throw new NotFoundError();
  }
  if (
    typeof expectedRevisionSeq === 'number' &&
    Number.isInteger(expectedRevisionSeq) &&
    expectedRevisionSeq > 0 &&
    row.revision_seq !== expectedRevisionSeq
  ) {
    throw new ConflictError(docId);
  }
  return row.revision_seq;
}

function safeParseRoles(raw: string): CreditRole[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? (parsed.filter((r) => typeof r === 'string') as CreditRole[]) : [];
  } catch {
    return [];
  }
}

export function getOrCreateSigningKey(): SigningKeyPair {
  return runInTransaction(() => {
    const existing = db
      .prepare('SELECT id, public_key_pem, private_key_pem, created_at FROM signing_keys LIMIT 1')
      .get() as
      | { id: string; public_key_pem: string; private_key_pem: string; created_at: string }
      | undefined;

    if (existing) {
      return {
        id: existing.id,
        publicKeyPem: existing.public_key_pem,
        privateKeyPem: existing.private_key_pem,
        createdAt: existing.created_at,
      };
    }

    const kp = generateEd25519KeyPair();
    db.prepare(
      'INSERT OR IGNORE INTO signing_keys (id, public_key_pem, private_key_pem, created_at) VALUES (?, ?, ?, ?)',
    ).run(kp.id, kp.publicKeyPem, kp.privateKeyPem, kp.createdAt);

    const saved = db
      .prepare('SELECT id, public_key_pem, private_key_pem, created_at FROM signing_keys LIMIT 1')
      .get() as { id: string; public_key_pem: string; private_key_pem: string; created_at: string };

    return {
      id: saved.id,
      publicKeyPem: saved.public_key_pem,
      privateKeyPem: saved.private_key_pem,
      createdAt: saved.created_at,
    };
  });
}

export function computePdsBreakdown(params: {
  citations: CitationRecord[];
  contributors: ContributorRecord[];
  aiDisclosures: AiDisclosureRecord[];
  hasValidSignature: boolean;
}): ProvenanceDensityBreakdown {
  const { citations, contributors, aiDisclosures, hasValidSignature } = params;

  const totalCitations = citations.length;
  const verifiedCitations = citations.filter(
    (c) => c.status === 'verified' && !c.is_retracted,
  ).length;
  const citationMax = 45;
  const citationScore =
    totalCitations > 0 ? Math.round((verifiedCitations / totalCitations) * citationMax) : 0;

  const totalContributors = contributors.length;
  const contributorsWithCredit = contributors.filter(
    (c) => c.name.trim().length > 0 && c.credit_roles.some((r) => VALID_CREDIT_ROLES.has(r)),
  ).length;
  const contributorsWithOrcid = contributors.filter(
    (c) => c.name.trim().length > 0 && isValidOrcid(c.orcid),
  ).length;
  const authorshipMax = 25;
  let authorshipScore = 0;
  if (totalContributors > 0) {
    const creditRatio = contributorsWithCredit / totalContributors;
    const orcidRatio = contributorsWithOrcid / totalContributors;
    authorshipScore = Math.round(creditRatio * 15 + orcidRatio * 10);
  }

  const hasAiDisclosure = aiDisclosures.some((d) => {
    const category = d.delegation_category.trim();
    if (!category) return false;
    if (category.startsWith('None')) return true;
    return (
      d.tool_name.trim().length > 0 &&
      (d.scope_note.trim().length > 0 || d.human_oversight_note.trim().length > 0)
    );
  });
  const aiDisclosureMax = 15;
  const aiDisclosureScore = hasAiDisclosure ? aiDisclosureMax : 0;

  const cryptographicMax = 15;
  const cryptographicScore = hasValidSignature ? cryptographicMax : 0;

  const rawTotal = citationScore + authorshipScore + aiDisclosureScore + cryptographicScore;
  const totalScore = Number.isFinite(rawTotal)
    ? Math.max(0, Math.min(100, Math.round(rawTotal)))
    : 0;

  return {
    totalScore,
    citationScore,
    citationMax,
    verifiedCitations,
    totalCitations,
    authorshipScore,
    authorshipMax,
    contributorsWithCredit,
    contributorsWithOrcid,
    totalContributors,
    aiDisclosureScore,
    aiDisclosureMax,
    hasAiDisclosure,
    cryptographicScore,
    cryptographicMax,
    hasValidSignature,
  };
}

function syncFts(docId: string, title: string, abstract: string, contentText: string): void {
  db.prepare('DELETE FROM documents_fts WHERE doc_id = ?').run(docId);
  db.prepare(
    'INSERT INTO documents_fts (doc_id, title, abstract, content_text) VALUES (?, ?, ?, ?)',
  ).run(docId, title, abstract, contentText);
}

export function getContributors(docId: string): ContributorRecord[] {
  const rows = db
    .prepare(
      'SELECT id, doc_id, name, orcid, ror_id, affiliation, credit_roles FROM contributors WHERE doc_id = ?',
    )
    .all(docId) as Array<{
    id: string;
    doc_id: string;
    name: string;
    orcid: string;
    ror_id: string;
    affiliation: string;
    credit_roles: string;
  }>;

  return rows.map((r) => ({
    ...r,
    credit_roles: safeParseRoles(r.credit_roles),
  }));
}

export function getAiDisclosures(docId: string): AiDisclosureRecord[] {
  return db
    .prepare(
      'SELECT id, doc_id, tool_name, model_version, delegation_category, scope_note, human_oversight_note, gaidet_level FROM ai_disclosures WHERE doc_id = ?',
    )
    .all(docId) as unknown as AiDisclosureRecord[];
}

export function getCitations(docId: string): CitationRecord[] {
  const rows = db
    .prepare(
      `SELECT id, doc_id, raw_text, inline_marker, doi, arxiv_id, parsed_title, parsed_authors, parsed_year,
              status, registry_source, matched_title, matched_authors, matched_year, matched_journal,
              is_retracted, claim_excerpt, verification_notes
       FROM citations WHERE doc_id = ?`,
    )
    .all(docId) as Array<Omit<CitationRecord, 'is_retracted'> & { is_retracted: number }>;

  return rows.map((r) => ({
    ...r,
    is_retracted: Boolean(r.is_retracted),
  }));
}

export function getLatestManifest(docId: string): ManifestRecord | null {
  const row = db
    .prepare(
      'SELECT id, doc_id, version, sha256_hash, jsonld_manifest, signature_b64, public_key_pem, signed_at, signed_by FROM manifests WHERE doc_id = ? ORDER BY version DESC, signed_at DESC LIMIT 1',
    )
    .get(docId) as ManifestRecord | undefined;
  return row ?? null;
}

function extractManifestProvenanceSnapshotHash(jsonldManifest: string): string | null {
  try {
    const parsed = JSON.parse(jsonldManifest) as { '@graph'?: Array<Record<string, unknown>> };
    const graph = parsed?.['@graph'];
    if (!Array.isArray(graph)) return null;
    for (const node of graph) {
      if (node && typeof node['saksia:provenanceSnapshotHash'] === 'string') {
        return node['saksia:provenanceSnapshotHash'];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function verifyDocumentSignature(
  doc: DocumentSummary & { content_text: string },
  manifest: ManifestRecord | null,
  provenance?: {
    contributors: ContributorRecord[];
    aiDisclosures: AiDisclosureRecord[];
    citations: CitationRecord[];
  },
) {
  const currentHash = computeCanonicalContentHash(doc.title, doc.abstract, doc.content_text);
  if (!manifest) {
    return {
      hasManifest: false,
      isValid: false,
      expectedHash: '',
      currentHash,
      tampered: false,
      provenanceChanged: false,
      reason: 'Document has not yet been cryptographically signed.',
    };
  }

  const signatureOk = verifyManifestSignature(
    manifest.jsonld_manifest,
    manifest.signature_b64,
    manifest.public_key_pem,
  );
  const hashMatch = manifest.sha256_hash === currentHash;

  let provenanceChanged = false;
  if (hashMatch && signatureOk && provenance) {
    const expectedSnapshotHash = extractManifestProvenanceSnapshotHash(manifest.jsonld_manifest);
    if (expectedSnapshotHash) {
      const currentSnapshotHash = computeCanonicalProvenanceHash({
        contentHash: currentHash,
        contributors: provenance.contributors,
        aiDisclosures: provenance.aiDisclosures,
        citations: provenance.citations,
      });
      provenanceChanged = expectedSnapshotHash !== currentSnapshotHash;
    }
  }

  const isValid = signatureOk && hashMatch && !provenanceChanged;
  const tampered = !hashMatch || !signatureOk || provenanceChanged;

  let reason = 'Ed25519 manifest signature and SHA-256 content digest verified.';
  if (!hashMatch) {
    reason = 'Tamper detected: Document bytes differ from the signed SHA-256 digest.';
  } else if (!signatureOk) {
    reason = 'Tamper detected: Ed25519 manifest signature verification failed.';
  } else if (provenanceChanged) {
    reason =
      'Tamper detected: Provenance metadata (citations, authorship, or AI disclosure) changed after signing. Re-sign to seal the updated record.';
  }

  return {
    hasManifest: true,
    isValid,
    expectedHash: manifest.sha256_hash,
    currentHash,
    tampered,
    provenanceChanged,
    reason,
  };
}

function recomputeAndPersistPdsInternal(docId: string): ProvenanceDensityBreakdown | null {
  const doc = db
    .prepare('SELECT * FROM documents WHERE id = ?')
    .get(docId) as (DocumentSummary & { content_text: string }) | undefined;
  if (!doc) return null;

  const citations = getCitations(docId);
  const contributors = getContributors(docId);
  const aiDisclosures = getAiDisclosures(docId);
  const manifest = getLatestManifest(docId);
  const sigCheck = verifyDocumentSignature(doc, manifest, {
    contributors,
    aiDisclosures,
    citations,
  });

  const pds = computePdsBreakdown({
    citations,
    contributors,
    aiDisclosures,
    hasValidSignature: sigCheck.isValid,
  });

  db.prepare('UPDATE documents SET provenance_density_score = ? WHERE id = ?').run(
    pds.totalScore,
    docId,
  );

  return pds;
}

export function recomputeAndPersistPds(docId: string): ProvenanceDensityBreakdown | null {
  return runInTransaction(() => recomputeAndPersistPdsInternal(docId));
}

function recomputeAllPds(): void {
  const rows = db.prepare('SELECT id FROM documents').all() as Array<{ id: string }>;
  if (rows.length === 0) return;
  runInTransaction(() => {
    for (const row of rows) {
      recomputeAndPersistPdsInternal(row.id);
    }
  });
}

export function getLineage(docId: string): RevisionNode[] {
  const visited = new Set<string>();
  let currentId: string | null = docId;
  let rootId = docId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const row = db
      .prepare('SELECT id, parent_id FROM documents WHERE id = ?')
      .get(currentId) as { id: string; parent_id: string | null } | undefined;
    if (!row) break;
    rootId = row.id;
    currentId = row.parent_id;
  }

  const lineage: RevisionNode[] = [];
  const queue: string[] = [rootId];
  const seen = new Set<string>();

  while (queue.length > 0 && seen.size < 200) {
    const nextId = queue.shift()!;
    if (seen.has(nextId)) continue;
    seen.add(nextId);

    const node = db
      .prepare(
        'SELECT id, version, title, status, status_reason, sha256_hash, created_at, parent_id FROM documents WHERE id = ?',
      )
      .get(nextId) as RevisionNode | undefined;
    if (node) {
      lineage.push(node);
      const children = db
        .prepare('SELECT id FROM documents WHERE parent_id = ? ORDER BY version ASC')
        .all(nextId) as Array<{ id: string }>;
      for (const ch of children) {
        queue.push(ch.id);
      }
    }
  }

  return lineage.sort((a, b) => a.version - b.version);
}

function buildSafeFtsMatchQuery(rawQuery: string): string {
  // Keep only alphanumeric Unicode tokens so FTS5 operators/punctuation never cause syntax errors
  const tokens = rawQuery
    .trim()
    .slice(0, 120)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2)
    .slice(0, 8);
  return tokens.map((token) => `"${token}"*`).join(' ');
}

interface AggregatedDocRow extends DocumentSummary {
  has_sig_int: number;
  has_src_int: number;
  cit_total: number;
  cit_verified: number;
  cit_mismatch: number;
  cit_retracted: number;
  cit_not_found: number;
}

const SUMMARY_SELECT_WITH_AGGREGATES = `
  SELECT d.id, d.title, d.abstract, d.source_filename, d.source_mime,
         d.source_sha256, d.page_count, d.layout_mode, d.sha256_hash,
         d.status, d.status_reason, d.version, d.revision_seq, d.parent_id,
         d.provenance_density_score, d.privacy_mode, d.created_at, d.updated_at,
         COALESCE(c.cit_total, 0) AS cit_total,
         COALESCE(c.cit_verified, 0) AS cit_verified,
         COALESCE(c.cit_mismatch, 0) AS cit_mismatch,
         COALESCE(c.cit_retracted, 0) AS cit_retracted,
         COALESCE(c.cit_not_found, 0) AS cit_not_found,
         CASE WHEN m.doc_id IS NOT NULL THEN 1 ELSE 0 END AS has_sig_int,
         CASE WHEN s.doc_id IS NOT NULL THEN 1 ELSE 0 END AS has_src_int
  FROM documents d
  LEFT JOIN (
    SELECT doc_id,
           COUNT(*) AS cit_total,
           SUM(CASE WHEN status = 'verified' AND is_retracted = 0 THEN 1 ELSE 0 END) AS cit_verified,
           SUM(CASE WHEN status = 'mismatch' THEN 1 ELSE 0 END) AS cit_mismatch,
           SUM(CASE WHEN status = 'retracted' THEN 1 ELSE 0 END) AS cit_retracted,
           SUM(CASE WHEN status = 'not_found' THEN 1 ELSE 0 END) AS cit_not_found
    FROM citations
    GROUP BY doc_id
  ) c ON d.id = c.doc_id
  LEFT JOIN (
    SELECT DISTINCT doc_id FROM manifests
  ) m ON d.id = m.doc_id
  LEFT JOIN (
    SELECT doc_id FROM document_sources
  ) s ON d.id = s.doc_id
`;

const ALLOWED_STATUSES: ReadonlySet<string> = new Set([
  'draft',
  'active',
  'updated',
  'retracted',
  'superseded',
]);

export function listDocuments(query?: string, statusFilter?: string): DocumentSummary[] {
  const validStatus =
    statusFilter && statusFilter !== 'all' && ALLOWED_STATUSES.has(statusFilter)
      ? statusFilter
      : null;

  let rows: AggregatedDocRow[] = [];

  if (query && query.trim().length > 0) {
    const ftsQuery = buildSafeFtsMatchQuery(query);
    if (!ftsQuery) {
      return [];
    }
    const whereClause = validStatus
      ? 'WHERE documents_fts MATCH ? AND d.status = ?'
      : 'WHERE documents_fts MATCH ?';
    const sql = `${SUMMARY_SELECT_WITH_AGGREGATES} JOIN documents_fts f ON d.id = f.doc_id ${whereClause} ORDER BY d.updated_at DESC LIMIT 200`;
    rows = (
      validStatus ? db.prepare(sql).all(ftsQuery, validStatus) : db.prepare(sql).all(ftsQuery)
    ) as unknown as AggregatedDocRow[];
  } else {
    const whereClause = validStatus ? 'WHERE d.status = ?' : '';
    const sql = `${SUMMARY_SELECT_WITH_AGGREGATES} ${whereClause} ORDER BY d.updated_at DESC LIMIT 200`;
    rows = (
      validStatus ? db.prepare(sql).all(validStatus) : db.prepare(sql).all()
    ) as unknown as AggregatedDocRow[];
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    abstract: row.abstract,
    source_filename: row.source_filename,
    source_mime: row.source_mime,
    source_sha256: row.source_sha256 || '',
    has_source_file: Boolean(row.has_src_int),
    page_count: Number(row.page_count || 0),
    layout_mode: (row.layout_mode || 'flow') as LayoutMode,
    sha256_hash: row.sha256_hash,
    status: row.status,
    status_reason: row.status_reason,
    version: row.version,
    revision_seq: row.revision_seq ?? 1,
    parent_id: row.parent_id,
    provenance_density_score: row.provenance_density_score,
    privacy_mode: row.privacy_mode,
    created_at: row.created_at,
    updated_at: row.updated_at,
    has_signature: Boolean(row.has_sig_int),
    citation_counts: {
      total: Number(row.cit_total || 0),
      verified: Number(row.cit_verified || 0),
      mismatch: Number(row.cit_mismatch || 0),
      retracted: Number(row.cit_retracted || 0),
      not_found: Number(row.cit_not_found || 0),
    },
  }));
}

function safeParseLayout(raw: string | null | undefined): ManuscriptLayout | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ManuscriptLayout;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.pages)) return parsed;
    return null;
  } catch {
    return null;
  }
}

function safeParseWarnings(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function getDocumentDetail(docId: string): DocumentDetail | null {
  const row = db
    .prepare(
      `SELECT d.*, CASE WHEN s.doc_id IS NOT NULL THEN 1 ELSE 0 END AS has_src_int
       FROM documents d
       LEFT JOIN document_sources s ON d.id = s.doc_id
       WHERE d.id = ?`,
    )
    .get(docId) as
    | (DocumentSummary & {
        content_text: string;
        layout_json?: string | null;
        ingestion_warnings?: string | null;
        has_src_int?: number;
      })
    | undefined;
  if (!row) return null;

  const { layout_json, ingestion_warnings, has_src_int, ...doc } = row;
  const contributors = getContributors(docId);
  const ai_disclosures = getAiDisclosures(docId);
  const citations = getCitations(docId);
  const manifest = getLatestManifest(docId);
  const signature_check = verifyDocumentSignature(doc, manifest, {
    contributors,
    aiDisclosures: ai_disclosures,
    citations,
  });
  const pds_breakdown = computePdsBreakdown({
    citations,
    contributors,
    aiDisclosures: ai_disclosures,
    hasValidSignature: signature_check.isValid,
  });
  const lineage = getLineage(docId);

  return {
    ...doc,
    revision_seq: doc.revision_seq ?? 1,
    has_source_file: Boolean(has_src_int),
    source_sha256: doc.source_sha256 || '',
    page_count: Number(doc.page_count || 0),
    layout_mode: (doc.layout_mode || 'flow') as LayoutMode,
    layout: safeParseLayout(layout_json),
    ingestion_warnings: safeParseWarnings(ingestion_warnings),
    contributors,
    ai_disclosures,
    citations,
    manifest,
    pds_breakdown,
    lineage,
    signature_check,
  };
}

export interface DocumentSourceRecord {
  doc_id: string;
  filename: string;
  mime_type: string;
  sha256_hash: string;
  byte_size: number;
  data: Buffer;
}

export interface DocumentAssetRecord {
  id: string;
  doc_id: string;
  mime_type: string;
  byte_size: number;
  data: Buffer;
}

export function getDocumentSource(docId: string): DocumentSourceRecord | null {
  const row = db
    .prepare('SELECT doc_id, filename, mime_type, sha256_hash, byte_size, data FROM document_sources WHERE doc_id = ?')
    .get(docId) as
    | {
        doc_id: string;
        filename: string;
        mime_type: string;
        sha256_hash: string;
        byte_size: number;
        data: Uint8Array;
      }
    | undefined;
  if (!row) return null;
  return {
    ...row,
    data: Buffer.from(row.data),
  };
}

export function getDocumentAsset(docId: string, assetId: string): DocumentAssetRecord | null {
  const row = db
    .prepare('SELECT id, doc_id, mime_type, byte_size, data FROM document_assets WHERE doc_id = ? AND id = ?')
    .get(docId, assetId) as
    | {
        id: string;
        doc_id: string;
        mime_type: string;
        byte_size: number;
        data: Uint8Array;
      }
    | undefined;
  if (!row) return null;
  return {
    ...row,
    data: Buffer.from(row.data),
  };
}

export function createDocumentRecord(params: {
  id?: string;
  title: string;
  abstract: string;
  contentText: string;
  sourceFilename: string;
  sourceMime: string;
  sourceSha256?: string;
  layout?: ManuscriptLayout | null;
  pageCount?: number;
  layoutMode?: LayoutMode;
  ingestionWarnings?: string[];
  sourceFile?: { filename: string; mimeType: string; sha256: string; data: Buffer } | null;
  assets?: Array<{ id: string; mimeType: string; data: Buffer }>;
  status?: DocumentStatus;
  statusReason?: string;
  version?: number;
  parentId?: string | null;
  privacyMode: PrivacyMode;
}): string {
  return runInTransaction(() => createDocumentRecordInternal(params));
}

function createDocumentRecordInternal(params: {
  id?: string;
  title: string;
  abstract: string;
  contentText: string;
  sourceFilename: string;
  sourceMime: string;
  sourceSha256?: string;
  layout?: ManuscriptLayout | null;
  pageCount?: number;
  layoutMode?: LayoutMode;
  ingestionWarnings?: string[];
  sourceFile?: { filename: string; mimeType: string; sha256: string; data: Buffer } | null;
  assets?: Array<{ id: string; mimeType: string; data: Buffer }>;
  status?: DocumentStatus;
  statusReason?: string;
  version?: number;
  parentId?: string | null;
  privacyMode: PrivacyMode;
}): string {
  const id = params.id || `doc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const now = new Date().toISOString();
  const hash = computeCanonicalContentHash(params.title, params.abstract, params.contentText);
  const layoutJson = params.layout ? JSON.stringify(params.layout) : null;
  const pageCount = params.pageCount ?? params.layout?.pageCount ?? 0;
  const layoutMode: LayoutMode = params.layoutMode ?? params.layout?.mode ?? 'flow';
  const warningsJson = JSON.stringify((params.ingestionWarnings || []).slice(0, 20));

  db.prepare(
    `INSERT INTO documents (
      id, title, abstract, content_text, source_filename, source_mime, source_sha256,
      layout_json, page_count, layout_mode, ingestion_warnings, sha256_hash,
      status, status_reason, version, revision_seq, parent_id, provenance_density_score, privacy_mode,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?, ?)`,
  ).run(
    id,
    params.title,
    params.abstract,
    params.contentText,
    params.sourceFilename,
    params.sourceMime,
    params.sourceSha256 || '',
    layoutJson,
    pageCount,
    layoutMode,
    warningsJson,
    hash,
    params.status ?? 'draft',
    params.statusReason ?? '',
    params.version ?? 1,
    params.parentId ?? null,
    params.privacyMode,
    now,
    now,
  );

  if (params.sourceFile) {
    db.prepare(
      `INSERT INTO document_sources (doc_id, filename, mime_type, sha256_hash, byte_size, data, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      params.sourceFile.filename,
      params.sourceFile.mimeType,
      params.sourceFile.sha256,
      params.sourceFile.data.byteLength,
      params.sourceFile.data,
      now,
    );
  }

  if (params.assets && params.assets.length > 0) {
    const assetStmt = db.prepare(
      `INSERT OR REPLACE INTO document_assets (id, doc_id, mime_type, byte_size, data)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const a of params.assets) {
      assetStmt.run(a.id, id, a.mimeType, a.data.byteLength, a.data);
    }
  }

  syncFts(id, params.title, params.abstract, params.contentText);
  return id;
}

export function updateDocumentContent(
  docId: string,
  updates: { title?: string; abstract?: string; contentText?: string },
  expectedRevisionSeq?: number,
): void {
  runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    const existing = db
      .prepare('SELECT title, abstract, content_text FROM documents WHERE id = ?')
      .get(docId) as { title: string; abstract: string; content_text: string } | undefined;
    if (!existing) throw new NotFoundError();

    const title = updates.title ?? existing.title;
    const abstract = updates.abstract ?? existing.abstract;
    const contentText = updates.contentText ?? existing.content_text;
    const bodyChanged =
      typeof updates.contentText === 'string' &&
      updates.contentText.replace(/\r\n/g, '\n').trim() !==
        existing.content_text.replace(/\r\n/g, '\n').trim();
    const hash = computeCanonicalContentHash(title, abstract, contentText);
    const now = new Date().toISOString();

    if (bodyChanged) {
      // Clear stale layout AST when canonical body text is edited directly so the reader never shows outdated text
      db.prepare(
        `UPDATE documents
         SET title = ?, abstract = ?, content_text = ?, sha256_hash = ?,
             layout_json = NULL, layout_mode = 'flow', revision_seq = revision_seq + 1, updated_at = ?
         WHERE id = ?`,
      ).run(title, abstract, contentText, hash, now, docId);
    } else {
      db.prepare(
        'UPDATE documents SET title = ?, abstract = ?, content_text = ?, sha256_hash = ?, revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?',
      ).run(title, abstract, contentText, hash, now, docId);
    }

    syncFts(docId, title, abstract, contentText);
    recomputeAndPersistPdsInternal(docId);
  });
}

function replaceContributorsInternal(
  docId: string,
  contributors: Array<Omit<ContributorRecord, 'doc_id'>>,
): void {
  db.prepare('DELETE FROM contributors WHERE doc_id = ?').run(docId);
  const stmt = db.prepare(
    'INSERT INTO contributors (id, doc_id, name, orcid, ror_id, affiliation, credit_roles) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const c of contributors) {
    stmt.run(
      `contrib_${crypto.randomUUID().slice(0, 12)}`,
      docId,
      c.name,
      c.orcid ? normalizeOrcid(c.orcid) : '',
      c.ror_id || '',
      c.affiliation || '',
      JSON.stringify((c.credit_roles || []).filter((r) => VALID_CREDIT_ROLES.has(r))),
    );
  }
  db.prepare('UPDATE documents SET revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    docId,
  );
  recomputeAndPersistPdsInternal(docId);
}

export function replaceContributors(
  docId: string,
  contributors: Array<Omit<ContributorRecord, 'doc_id'>>,
  expectedRevisionSeq?: number,
): void {
  runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    replaceContributorsInternal(docId, contributors);
  });
}

function replaceAiDisclosuresInternal(
  docId: string,
  disclosures: Array<Omit<AiDisclosureRecord, 'doc_id'>>,
): void {
  db.prepare('DELETE FROM ai_disclosures WHERE doc_id = ?').run(docId);
  const stmt = db.prepare(
    `INSERT INTO ai_disclosures (id, doc_id, tool_name, model_version, delegation_category, scope_note, human_oversight_note, gaidet_level)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const d of disclosures) {
    stmt.run(
      `ai_${crypto.randomUUID().slice(0, 12)}`,
      docId,
      d.tool_name,
      d.model_version || '',
      d.delegation_category,
      d.scope_note || '',
      d.human_oversight_note || '',
      d.gaidet_level || '',
    );
  }
  db.prepare('UPDATE documents SET revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    docId,
  );
  recomputeAndPersistPdsInternal(docId);
}

export function replaceAiDisclosures(
  docId: string,
  disclosures: Array<Omit<AiDisclosureRecord, 'doc_id'>>,
  expectedRevisionSeq?: number,
): void {
  runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    replaceAiDisclosuresInternal(docId, disclosures);
  });
}

function makeCitationIdentityKey(c: Pick<CitationRecord, 'doi' | 'arxiv_id' | 'parsed_title' | 'parsed_year' | 'raw_text'>): string {
  const norm = (s: string | undefined | null) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const doi = norm(c.doi).replace(/^https?:\/\/doi\.org\//i, '');
  const arxiv = norm(c.arxiv_id).replace(/^arxiv:/i, '');
  return JSON.stringify([doi, arxiv, norm(c.parsed_title), norm(c.parsed_year), norm(c.raw_text)]);
}

function replaceCitationsInternal(
  docId: string,
  citations: Array<Omit<CitationRecord, 'doc_id'>>,
  options?: { trustIncomingAudit?: boolean },
): void {
  const trustIncomingAudit = Boolean(options?.trustIncomingAudit);
  const existingRows = getCitations(docId);
  const existingById = new Map<string, CitationRecord>();
  const existingByIdentity = new Map<string, CitationRecord[]>();

  for (const row of existingRows) {
    existingById.set(row.id, row);
    const key = makeCitationIdentityKey(row);
    const bucket = existingByIdentity.get(key) || [];
    bucket.push(row);
    existingByIdentity.set(key, bucket);
  }

  const usedExistingIds = new Set<string>();
  const usedNewIds = new Set<string>();

  const claimExisting = (c: Omit<CitationRecord, 'doc_id'>): CitationRecord | null => {
    const incomingKey = makeCitationIdentityKey(c);
    if (c.id && existingById.has(c.id) && !usedExistingIds.has(c.id)) {
      const candidate = existingById.get(c.id)!;
      if (makeCitationIdentityKey(candidate) === incomingKey) {
        usedExistingIds.add(candidate.id);
        return candidate;
      }
    }
    const bucket = existingByIdentity.get(incomingKey);
    if (bucket) {
      for (const candidate of bucket) {
        if (!usedExistingIds.has(candidate.id)) {
          usedExistingIds.add(candidate.id);
          return candidate;
        }
      }
    }
    return null;
  };

  const rowsToInsert = citations.map((c) => {
    const matchedExisting = claimExisting(c);
    let nextId = matchedExisting?.id || (trustIncomingAudit && c.id && existingById.has(c.id) ? c.id : '');
    if (!nextId || usedNewIds.has(nextId)) {
      nextId = `cit_${crypto.randomUUID().slice(0, 12)}`;
    }
    usedNewIds.add(nextId);

    if (trustIncomingAudit) {
      return {
        id: nextId,
        raw_text: c.raw_text,
        inline_marker: c.inline_marker || '',
        doi: c.doi || '',
        arxiv_id: c.arxiv_id || '',
        parsed_title: c.parsed_title || '',
        parsed_authors: c.parsed_authors || '',
        parsed_year: c.parsed_year || '',
        status: c.status || 'pending',
        registry_source: c.registry_source || '',
        matched_title: c.matched_title || '',
        matched_authors: c.matched_authors || '',
        matched_year: c.matched_year || '',
        matched_journal: c.matched_journal || '',
        is_retracted: c.is_retracted ? 1 : 0,
        claim_excerpt: c.claim_excerpt || '',
        verification_notes: c.verification_notes || '',
      };
    }

    // Client-submitted citation edits cannot forge server-verified registry status
    return {
      id: nextId,
      raw_text: c.raw_text,
      inline_marker: c.inline_marker || '',
      doi: c.doi || '',
      arxiv_id: c.arxiv_id || '',
      parsed_title: c.parsed_title || '',
      parsed_authors: c.parsed_authors || '',
      parsed_year: c.parsed_year || '',
      status: matchedExisting ? matchedExisting.status : 'pending',
      registry_source: matchedExisting ? matchedExisting.registry_source : '',
      matched_title: matchedExisting ? matchedExisting.matched_title : '',
      matched_authors: matchedExisting ? matchedExisting.matched_authors : '',
      matched_year: matchedExisting ? matchedExisting.matched_year : '',
      matched_journal: matchedExisting ? matchedExisting.matched_journal : '',
      is_retracted: matchedExisting && matchedExisting.is_retracted ? 1 : 0,
      claim_excerpt: c.claim_excerpt || '',
      verification_notes: matchedExisting ? matchedExisting.verification_notes : '',
    };
  });

  db.prepare('DELETE FROM citations WHERE doc_id = ?').run(docId);
  const stmt = db.prepare(
    `INSERT INTO citations (
      id, doc_id, raw_text, inline_marker, doi, arxiv_id, parsed_title, parsed_authors, parsed_year,
      status, registry_source, matched_title, matched_authors, matched_year, matched_journal,
      is_retracted, claim_excerpt, verification_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const r of rowsToInsert) {
    stmt.run(
      r.id,
      docId,
      r.raw_text,
      r.inline_marker,
      r.doi,
      r.arxiv_id,
      r.parsed_title,
      r.parsed_authors,
      r.parsed_year,
      r.status,
      r.registry_source,
      r.matched_title,
      r.matched_authors,
      r.matched_year,
      r.matched_journal,
      r.is_retracted,
      r.claim_excerpt,
      r.verification_notes,
    );
  }
  db.prepare('UPDATE documents SET revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    docId,
  );
  recomputeAndPersistPdsInternal(docId);
}

export function replaceCitations(
  docId: string,
  citations: Array<Omit<CitationRecord, 'doc_id'>>,
  expectedRevisionSeq?: number,
  options?: { trustIncomingAudit?: boolean },
): void {
  runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    replaceCitationsInternal(docId, citations, options);
  });
}

export function signAndPersistManifest(
  docId: string,
  signedBy: string,
  baseUrl: string,
  expectedRevisionSeq?: number,
): ManifestRecord | null {
  return runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    const detail = getDocumentDetail(docId);
    if (!detail) return null;

    const keypair = getOrCreateSigningKeyInternal();
    const signedAt = new Date().toISOString();
    const currentHash = computeCanonicalContentHash(
      detail.title,
      detail.abstract,
      detail.content_text,
    );

    const pds = computePdsBreakdown({
      citations: detail.citations,
      contributors: detail.contributors,
      aiDisclosures: detail.ai_disclosures,
      hasValidSignature: true,
    });

    const provenanceSnapshotHash = computeCanonicalProvenanceHash({
      contentHash: currentHash,
      contributors: detail.contributors,
      aiDisclosures: detail.ai_disclosures,
      citations: detail.citations,
    });

    const manifestObj = buildW3cProvRoCrateManifest({
      doc: { ...detail, sha256_hash: currentHash },
      contributors: detail.contributors,
      aiDisclosures: detail.ai_disclosures,
      citations: detail.citations,
      pds,
      provenanceSnapshotHash,
      signedAt,
      signedBy,
      publicKeyId: keypair.id,
      baseUrl,
    });

    const jsonldString = JSON.stringify(manifestObj, null, 2);
    const signatureB64 = signCanonicalManifest(jsonldString, keypair.privateKeyPem);
    const manifestId = `man_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    db.prepare(
      `INSERT INTO manifests (id, doc_id, version, sha256_hash, jsonld_manifest, signature_b64, public_key_pem, signed_at, signed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      manifestId,
      docId,
      detail.version,
      currentHash,
      jsonldString,
      signatureB64,
      keypair.publicKeyPem,
      signedAt,
      signedBy,
    );

    const nextStatus: DocumentStatus = detail.status === 'draft' ? 'active' : detail.status;
    db.prepare(
      'UPDATE documents SET sha256_hash = ?, status = ?, provenance_density_score = ?, revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?',
    ).run(currentHash, nextStatus, pds.totalScore, signedAt, docId);

    return getLatestManifest(docId);
  });
}

function getOrCreateSigningKeyInternal(): SigningKeyPair {
  const existing = db
    .prepare('SELECT id, public_key_pem, private_key_pem, created_at FROM signing_keys LIMIT 1')
    .get() as
    | { id: string; public_key_pem: string; private_key_pem: string; created_at: string }
    | undefined;

  if (existing) {
    return {
      id: existing.id,
      publicKeyPem: existing.public_key_pem,
      privateKeyPem: existing.private_key_pem,
      createdAt: existing.created_at,
    };
  }

  const kp = generateEd25519KeyPair();
  db.prepare(
    'INSERT OR IGNORE INTO signing_keys (id, public_key_pem, private_key_pem, created_at) VALUES (?, ?, ?, ?)',
  ).run(kp.id, kp.publicKeyPem, kp.privateKeyPem, kp.createdAt);

  const saved = db
    .prepare('SELECT id, public_key_pem, private_key_pem, created_at FROM signing_keys LIMIT 1')
    .get() as { id: string; public_key_pem: string; private_key_pem: string; created_at: string };

  return {
    id: saved.id,
    publicKeyPem: saved.public_key_pem,
    privateKeyPem: saved.private_key_pem,
    createdAt: saved.created_at,
  };
}

export function updateDocumentStatus(
  docId: string,
  status: DocumentStatus,
  reason: string,
  expectedRevisionSeq?: number,
): void {
  runInTransaction(() => {
    assertRevisionMatches(docId, expectedRevisionSeq);
    db.prepare(
      'UPDATE documents SET status = ?, status_reason = ?, revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?',
    ).run(status, reason, new Date().toISOString(), docId);
  });
}

export function createRevisionFromDocument(
  sourceDocId: string,
  params: {
    title?: string;
    abstract?: string;
    contentText?: string;
    reason: string;
    expectedRevisionSeq?: number;
  },
): string | null {
  return runInTransaction(() => {
    assertRevisionMatches(sourceDocId, params.expectedRevisionSeq);
    const source = getDocumentDetail(sourceDocId);
    if (!source) return null;

    const lineage = getLineage(sourceDocId);
    const maxVersion = lineage.reduce((max, node) => Math.max(max, node.version), source.version);
    const nextVersion = maxVersion + 1;

    const sourceFile = getDocumentSource(sourceDocId);
    const sourceAssets = (
      db
        .prepare('SELECT id, mime_type, data FROM document_assets WHERE doc_id = ?')
        .all(sourceDocId) as Array<{ id: string; mime_type: string; data: Uint8Array }>
    ).map((a) => ({ id: a.id, mimeType: a.mime_type, data: Buffer.from(a.data) }));
    const keepLayout =
      !params.contentText ||
      params.contentText.replace(/\r\n/g, '\n').trim() ===
        source.content_text.replace(/\r\n/g, '\n').trim();

    const newDocId = createDocumentRecordInternal({
      title: params.title ?? source.title,
      abstract: params.abstract ?? source.abstract,
      contentText: params.contentText ?? source.content_text,
      sourceFilename: source.source_filename,
      sourceMime: source.source_mime,
      sourceSha256: source.source_sha256 || '',
      layout: keepLayout ? source.layout : null,
      pageCount: keepLayout ? source.page_count : 0,
      layoutMode: keepLayout ? source.layout_mode : 'flow',
      ingestionWarnings: keepLayout ? source.ingestion_warnings : [],
      sourceFile: sourceFile
        ? {
            filename: sourceFile.filename,
            mimeType: sourceFile.mime_type,
            sha256: sourceFile.sha256_hash,
            data: sourceFile.data,
          }
        : null,
      assets: keepLayout ? sourceAssets : [],
      status: 'draft',
      statusReason: params.reason,
      version: nextVersion,
      parentId: source.id,
      privacyMode: source.privacy_mode,
    });

    db.prepare(
      'UPDATE documents SET status = ?, status_reason = ?, revision_seq = revision_seq + 1, updated_at = ? WHERE id = ?',
    ).run(
      'superseded',
      `Superseded by v${nextVersion}: ${params.reason}`,
      new Date().toISOString(),
      source.id,
    );

    replaceContributorsInternal(newDocId, source.contributors);
    replaceAiDisclosuresInternal(newDocId, source.ai_disclosures);
    replaceCitationsInternal(newDocId, source.citations, { trustIncomingAudit: true });

    return newDocId;
  });
}

export function deleteDocument(docId: string): boolean {
  return runInTransaction(() => {
    db.prepare('DELETE FROM documents_fts WHERE doc_id = ?').run(docId);
    const info = db.prepare('DELETE FROM documents WHERE id = ?').run(docId);
    return Number(info.changes || 0) > 0;
  });
}

// Keep cached ledger scores aligned with live PDS calculation on server startup
recomputeAllPds();
