export const CREDIT_ROLES = [
  'Conceptualization',
  'Data curation',
  'Formal analysis',
  'Funding acquisition',
  'Investigation',
  'Methodology',
  'Project administration',
  'Resources',
  'Software',
  'Supervision',
  'Validation',
  'Visualization',
  'Writing – original draft',
  'Writing – review & editing',
] as const;

export type CreditRole = (typeof CREDIT_ROLES)[number];

export const VALID_CREDIT_ROLES: ReadonlySet<string> = new Set(CREDIT_ROLES);

export function normalizeOrcid(raw: string): string {
  return raw.trim().replace(/^https?:\/\/orcid\.org\//i, '').toUpperCase();
}

export function isValidOrcid(raw: string): boolean {
  const clean = normalizeOrcid(raw);
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(clean)) return false;
  const digits = clean.replace(/-/g, '');
  let total = 0;
  for (let i = 0; i < 15; i += 1) {
    total = (total + Number(digits[i])) * 2;
  }
  const remainder = total % 11;
  const result = (12 - remainder) % 11;
  const expected = result === 10 ? 'X' : String(result);
  return digits[15] === expected;
}

export const AI_DELEGATION_CATEGORIES = [
  'Brainstorming & Ideation',
  'Literature Summarization',
  'Grammar & Language Editing',
  'Code & Statistical Scripts',
  'Translation & Localization',
  'Figure / Table Formatting',
  'None (100% Human-Authored)',
] as const;

export type AiDelegationCategory = (typeof AI_DELEGATION_CATEGORIES)[number];

export const GAIDET_LEVELS = [
  'Level 0 — No AI Assistance',
  'Level 1 — Editorial & Mechanical Aid Only',
  'Level 2 — Directed Analytic / Coding Assistance (Human-Verified)',
  'Level 3 — Co-Drafting Under Line-by-Line Human Authorship',
] as const;

export type GaidetLevel = (typeof GAIDET_LEVELS)[number];

export type DocumentStatus = 'draft' | 'active' | 'updated' | 'retracted' | 'superseded';

export type CitationStatus = 'verified' | 'mismatch' | 'retracted' | 'not_found' | 'pending';

export type PrivacyMode = 'local' | 'gemini';

export interface ContributorRecord {
  id: string;
  doc_id: string;
  name: string;
  orcid: string;
  ror_id: string;
  affiliation: string;
  credit_roles: CreditRole[];
}

export interface AiDisclosureRecord {
  id: string;
  doc_id: string;
  tool_name: string;
  model_version: string;
  delegation_category: string;
  scope_note: string;
  human_oversight_note: string;
  gaidet_level: string;
}

export interface CitationRecord {
  id: string;
  doc_id: string;
  raw_text: string;
  inline_marker: string;
  doi: string;
  arxiv_id: string;
  parsed_title: string;
  parsed_authors: string;
  parsed_year: string;
  status: CitationStatus;
  registry_source: string;
  matched_title: string;
  matched_authors: string;
  matched_year: string;
  matched_journal: string;
  is_retracted: boolean;
  claim_excerpt: string;
  verification_notes: string;
}

export interface ManifestRecord {
  id: string;
  doc_id: string;
  version: number;
  sha256_hash: string;
  jsonld_manifest: string;
  signature_b64: string;
  public_key_pem: string;
  signed_at: string;
  signed_by: string;
}

export interface ProvenanceDensityBreakdown {
  totalScore: number;
  citationScore: number;
  citationMax: number;
  verifiedCitations: number;
  totalCitations: number;
  authorshipScore: number;
  authorshipMax: number;
  contributorsWithCredit: number;
  contributorsWithOrcid: number;
  totalContributors: number;
  aiDisclosureScore: number;
  aiDisclosureMax: number;
  hasAiDisclosure: boolean;
  cryptographicScore: number;
  cryptographicMax: number;
  hasValidSignature: boolean;
}

export type LayoutMode = 'flow' | 'structured' | 'two-column' | 'paginated';

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  code?: boolean;
  href?: string;
  color?: string;
  footnoteRef?: string;
}

export interface TableCellBlock {
  runs: InlineRun[];
  paragraphs?: Array<{
    align?: TextAlign;
    runs: InlineRun[];
  }>;
  colSpan?: number;
  rowSpan?: number;
  isHeader?: boolean;
  align?: TextAlign;
  bgColor?: string;
}

export interface TableRowBlock {
  cells: TableCellBlock[];
  isHeader?: boolean;
}

export interface ListItemBlock {
  level: number;
  ordered: boolean;
  marker?: string;
  runs: InlineRun[];
}

export interface FootnoteBlock {
  id: string;
  label: string;
  runs: InlineRun[];
}

export type LayoutBlock =
  | {
      type: 'heading';
      level: 1 | 2 | 3 | 4 | 5 | 6;
      align?: TextAlign;
      spaceBeforePt?: number;
      runs: InlineRun[];
    }
  | {
      type: 'paragraph';
      align?: TextAlign;
      indentLeftPt?: number;
      firstLineIndentPt?: number;
      spaceBeforePt?: number;
      spaceAfterPt?: number;
      runs: InlineRun[];
    }
  | {
      type: 'blockquote';
      runs: InlineRun[];
    }
  | {
      type: 'list';
      ordered: boolean;
      items: ListItemBlock[];
    }
  | {
      type: 'table';
      caption?: string;
      rows: TableRowBlock[];
    }
  | {
      type: 'code';
      language?: string;
      text: string;
    }
  | {
      type: 'image';
      assetId: string;
      mimeType: string;
      alt?: string;
      caption?: string;
      widthPx?: number;
      heightPx?: number;
      align?: TextAlign;
    }
  | {
      type: 'hr';
    }
  | {
      type: 'page_break';
    }
  | {
      type: 'footnotes';
      items: FootnoteBlock[];
    };

export interface LayoutPage {
  pageNumber: number;
  widthPt?: number;
  heightPt?: number;
  marginsPt?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  columnLayout?: 'single' | 'two-column';
  blocks: LayoutBlock[];
  columnBlocks?: {
    fullWidthTop: LayoutBlock[];
    left: LayoutBlock[];
    right: LayoutBlock[];
    fullWidthBottom: LayoutBlock[];
  };
}

export interface ManuscriptLayout {
  version: 1;
  format: 'pdf' | 'docx' | 'html' | 'jats-xml' | 'markdown' | 'text';
  mode: LayoutMode;
  pageCount: number;
  stats: {
    headings: number;
    paragraphs: number;
    tables: number;
    lists: number;
    images: number;
    footnotes: number;
  };
  pages: LayoutPage[];
}

export interface ExtractedAuthorHint {
  name: string;
  orcid: string;
  affiliation: string;
  ror_id?: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  abstract: string;
  source_filename: string;
  source_mime: string;
  source_sha256?: string;
  has_source_file?: boolean;
  page_count?: number;
  layout_mode?: LayoutMode;
  sha256_hash: string;
  status: DocumentStatus;
  status_reason: string;
  version: number;
  revision_seq: number;
  parent_id: string | null;
  provenance_density_score: number;
  privacy_mode: PrivacyMode;
  created_at: string;
  updated_at: string;
  citation_counts?: {
    total: number;
    verified: number;
    mismatch: number;
    retracted: number;
    not_found: number;
  };
  has_signature?: boolean;
}

export interface RevisionNode {
  id: string;
  version: number;
  title: string;
  status: DocumentStatus;
  status_reason: string;
  sha256_hash: string;
  created_at: string;
  parent_id: string | null;
}

export interface DocumentDetail extends DocumentSummary {
  content_text: string;
  layout: ManuscriptLayout | null;
  ingestion_warnings: string[];
  contributors: ContributorRecord[];
  ai_disclosures: AiDisclosureRecord[];
  citations: CitationRecord[];
  manifest: ManifestRecord | null;
  pds_breakdown: ProvenanceDensityBreakdown;
  lineage: RevisionNode[];
  signature_check: {
    hasManifest: boolean;
    isValid: boolean;
    expectedHash: string;
    currentHash: string;
    tampered: boolean;
    provenanceChanged?: boolean;
    reason: string;
  };
}

export type IndonesiaServiceKey = 'sinta' | 'arjuna' | 'garuda';

export interface IndonesiaServiceStatus {
  key: IndonesiaServiceKey;
  label: string;
  configured: boolean;
  mode: 'institutional_api' | 'portal_link';
  portalUrl: string;
  note: string;
}

export interface IndonesiaEcosystemStatus {
  services: IndonesiaServiceStatus[];
  liveRegistries: {
    openAlexSources: boolean;
    doaj: boolean;
    crossrefJournals?: boolean;
  };
}

export type JournalRegistrySource = 'OpenAlex' | 'DOAJ' | 'Crossref';

export interface IndonesianJournalMatch {
  source: JournalRegistrySource;
  sources?: JournalRegistrySource[];
  title: string;
  publisher: string;
  countryCode: string;
  isIndonesian: boolean;
  issnList: string[];
  isOpenAccess: boolean;
  isInDoaj: boolean;
  license: string;
  hasApc: boolean | null;
  worksCount: number | null;
  citedByCount: number | null;
  homepageUrl: string;
  matchScore?: number;
  portalLinks: {
    sinta: string;
    garuda: string;
    arjuna: string;
  };
}

export interface InstitutionalApiResult {
  service: IndonesiaServiceKey;
  queried: boolean;
  ok: boolean;
  statusNote: string;
  records: Array<{
    title: string;
    subtitle: string;
    identifier: string;
    accreditation?: string;
    url?: string;
  }>;
}

export interface IndonesianLookupResult {
  query: string;
  issn: string;
  doi: string;
  resolvedFromDoi?: {
    doi: string;
    journalTitle: string;
    articleTitle: string;
    issnList: string[];
  } | null;
  totalCandidates?: number;
  mergedMatches?: IndonesianJournalMatch[];
  openAlexMatches: IndonesianJournalMatch[];
  doajMatches: IndonesianJournalMatch[];
  crossrefMatches?: IndonesianJournalMatch[];
  institutionalResults: InstitutionalApiResult[];
  portalLinks: {
    sintaJournals: string;
    sintaAuthors: string;
    garudaDocuments: string;
    arjunaPortal: string;
  };
}

export interface DocumentIndonesiaCitationCheck {
  journalQuery: string;
  citationMarkers: string[];
  openAlexMatch: IndonesianJournalMatch | null;
  doajMatch: IndonesianJournalMatch | null;
  portalLinks: {
    sinta: string;
    garuda: string;
    arjuna: string;
  };
}

export interface DocumentIndonesiaAuditReport {
  docId: string;
  checkedAt: string;
  services: IndonesiaServiceStatus[];
  manuscriptLinks: {
    garuda: string;
    sinta: string;
    arjuna: string;
  };
  authorLinks: Array<{
    name: string;
    orcid: string;
    sintaAuthorUrl: string;
  }>;
  journalChecks: DocumentIndonesiaCitationCheck[];
  institutionalResults: InstitutionalApiResult[];
  summary: {
    journalsChecked: number;
    openAlexMatched: number;
    indonesianJournals: number;
    doajIndexed: number;
    openAccessJournals: number;
  };
}

export interface OjsVerificationCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface OjsVerificationResult {
  inputUrl: string;
  normalizedUrl: string;
  mode: 'oai_pmh' | 'article_or_journal';
  reachable: boolean;
  httpStatus: number;
  checkedAt: string;
  error?: string;
  oai: {
    detected: boolean;
    endpointUrl: string;
    garudaReady: boolean;
    repositoryName: string;
    protocolVersion: string;
    baseUrl: string;
    adminEmailPresent: boolean;
    earliestDatestamp: string;
    deletedRecord: string;
    granularity: string;
    hasSampleRecords: boolean | null;
  };
  metadata: {
    title: string;
    authors: string[];
    journalTitle: string;
    issn: string;
    doi: string;
    publicationDate: string;
    volume: string;
    issue: string;
    pdfUrl: string;
    publisher: string;
  };
  checks: OjsVerificationCheck[];
  portalLinks: {
    sinta: string;
    garuda: string;
    arjuna: string;
  };
}
