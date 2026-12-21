import crypto from 'node:crypto';
import type {
  AiDisclosureRecord,
  CitationRecord,
  ContributorRecord,
  DocumentSummary,
  ProvenanceDensityBreakdown,
} from '../src/types/provenance.ts';

export interface SigningKeyPair {
  id: string;
  publicKeyPem: string;
  privateKeyPem: string;
  createdAt: string;
}

export function generateEd25519KeyPair(): SigningKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    id: `key_${crypto.randomUUID().slice(0, 8)}`,
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    createdAt: new Date().toISOString(),
  };
}

export function computeCanonicalContentHash(
  title: string,
  abstract: string,
  contentText: string,
): string {
  const canonical = JSON.stringify({
    title: title.trim(),
    abstract: abstract.trim(),
    content: contentText.replace(/\r\n/g, '\n').trim(),
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function computeCanonicalProvenanceHash(params: {
  contentHash: string;
  contributors: Array<Pick<ContributorRecord, 'name' | 'orcid' | 'ror_id' | 'affiliation' | 'credit_roles'>>;
  aiDisclosures: Array<
    Pick<
      AiDisclosureRecord,
      'tool_name' | 'model_version' | 'delegation_category' | 'scope_note' | 'human_oversight_note' | 'gaidet_level'
    >
  >;
  citations: Array<
    Pick<
      CitationRecord,
      'raw_text' | 'inline_marker' | 'doi' | 'arxiv_id' | 'parsed_title' | 'parsed_authors' | 'parsed_year' | 'status' | 'registry_source' | 'is_retracted'
    >
  >;
}): string {
  const norm = (s: string | undefined | null) => (s || '').trim().replace(/\s+/g, ' ');

  const contributors = params.contributors
    .map((c) => ({
      name: norm(c.name),
      orcid: norm(c.orcid).replace(/^https?:\/\/orcid\.org\//i, '').toUpperCase(),
      ror_id: norm(c.ror_id),
      affiliation: norm(c.affiliation),
      credit_roles: [...(c.credit_roles || [])].map((r) => norm(r)).sort(),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  const aiDisclosures = params.aiDisclosures
    .map((d) => ({
      tool_name: norm(d.tool_name),
      model_version: norm(d.model_version),
      delegation_category: norm(d.delegation_category),
      scope_note: norm(d.scope_note),
      human_oversight_note: norm(d.human_oversight_note),
      gaidet_level: norm(d.gaidet_level),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  const citations = params.citations
    .map((c) => ({
      raw_text: norm(c.raw_text),
      inline_marker: norm(c.inline_marker),
      doi: norm(c.doi).replace(/^https?:\/\/doi\.org\//i, '').toLowerCase(),
      arxiv_id: norm(c.arxiv_id).replace(/^arXiv:/i, '').toLowerCase(),
      parsed_title: norm(c.parsed_title),
      parsed_authors: norm(c.parsed_authors),
      parsed_year: norm(c.parsed_year),
      status: c.status || 'pending',
      registry_source: norm(c.registry_source),
      is_retracted: Boolean(c.is_retracted),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  const canonical = JSON.stringify({
    contentHash: params.contentHash,
    contributors,
    aiDisclosures,
    citations,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function signCanonicalManifest(
  manifestJsonString: string,
  privateKeyPem: string,
): string {
  const signature = crypto.sign(null, Buffer.from(manifestJsonString, 'utf8'), privateKeyPem);
  return signature.toString('base64');
}

export function verifyManifestSignature(
  manifestJsonString: string,
  signatureB64: string,
  publicKeyPem: string,
): boolean {
  try {
    return crypto.verify(
      null,
      Buffer.from(manifestJsonString, 'utf8'),
      publicKeyPem,
      Buffer.from(signatureB64, 'base64'),
    );
  } catch {
    return false;
  }
}

export function buildW3cProvRoCrateManifest(params: {
  doc: DocumentSummary & { content_text: string };
  contributors: ContributorRecord[];
  aiDisclosures: AiDisclosureRecord[];
  citations: CitationRecord[];
  pds: ProvenanceDensityBreakdown;
  provenanceSnapshotHash: string;
  signedAt: string;
  signedBy: string;
  publicKeyId: string;
  baseUrl: string;
}): Record<string, unknown> {
  const {
    doc,
    contributors,
    aiDisclosures,
    citations,
    pds,
    provenanceSnapshotHash,
    signedAt,
    signedBy,
    publicKeyId,
    baseUrl,
  } = params;

  const docUrn = `urn:saksia:doc:${doc.id}:v${doc.version}`;
  const verifyUrl = `${baseUrl}/verify/${doc.id}`;

  const graph: Array<Record<string, unknown>> = [
    {
      '@id': 'ro-crate-metadata.json',
      '@type': 'CreativeWork',
      conformsTo: { '@id': 'https://w3id.org/ro/crate/1.1' },
      about: { '@id': './' },
    },
    {
      '@id': './',
      '@type': ['Dataset', 'prov:Bundle'],
      name: doc.title,
      description: doc.abstract || 'Saksia Provenance & Trust Verification Crate',
      datePublished: signedAt,
      identifier: docUrn,
      url: verifyUrl,
      'prov:generatedAtTime': signedAt,
      hasPart: [
        { '@id': doc.source_filename || 'manuscript.txt' },
        { '@id': '#citation-audit' },
        { '@id': '#ai-delegation-log' },
      ],
      ...(doc.parent_id
        ? {
            'prov:wasRevisionOf': {
              '@id': `urn:saksia:doc:${doc.parent_id}`,
            },
          }
        : {}),
    },
    {
      '@id': doc.source_filename || 'manuscript.txt',
      '@type': ['ScholarlyArticle', 'prov:Entity'],
      name: doc.title,
      encodingFormat: doc.source_mime || 'text/plain',
      sha256: doc.sha256_hash,
      version: String(doc.version),
      creativeWorkStatus: doc.status,
      author: contributors.map((c) => ({ '@id': c.orcid ? `https://orcid.org/${c.orcid}` : `#person-${c.id}` })),
      'saksia:provenanceDensityScore': pds.totalScore,
      'saksia:provenanceSnapshotHash': provenanceSnapshotHash,
      'saksia:verificationUrl': verifyUrl,
    },
    {
      '@id': '#signing-activity',
      '@type': 'prov:Activity',
      'prov:startedAtTime': signedAt,
      'prov:endedAtTime': signedAt,
      'prov:wasAssociatedWith': { '@id': '#saksia-authority' },
      'prov:used': { '@id': doc.source_filename || 'manuscript.txt' },
      'saksia:signingKeyId': publicKeyId,
      'saksia:signedBy': signedBy,
      'saksia:algorithm': 'Ed25519 + SHA-256',
    },
    {
      '@id': '#saksia-authority',
      '@type': ['Organization', 'prov:Agent'],
      name: 'Saksia Institutional Trust Registry',
    },
  ];

  for (const c of contributors) {
    const personId = c.orcid ? `https://orcid.org/${c.orcid}` : `#person-${c.id}`;
    graph.push({
      '@id': personId,
      '@type': ['Person', 'prov:Agent'],
      name: c.name,
      ...(c.orcid ? { sameAs: `https://orcid.org/${c.orcid}` } : {}),
      ...(c.affiliation
        ? {
            affiliation: {
              '@type': 'Organization',
              name: c.affiliation,
              ...(c.ror_id ? { '@id': `https://ror.org/${c.ror_id}` } : {}),
            },
          }
        : {}),
      'credit:roles': c.credit_roles,
    });
  }

  graph.push({
    '@id': '#ai-delegation-log',
    '@type': ['CreativeWork', 'prov:Activity'],
    name: 'ICMJE / COPE / GAIDeT AI Delegation Disclosure',
    entries: aiDisclosures.map((d) => ({
      tool: d.tool_name,
      modelVersion: d.model_version,
      delegationCategory: d.delegation_category,
      gaidetLevel: d.gaidet_level,
      scopeNote: d.scope_note,
      humanOversight: d.human_oversight_note,
    })),
  });

  graph.push({
    '@id': '#citation-audit',
    '@type': ['Dataset', 'prov:Entity'],
    name: 'Automated Registry Citation Integrity Snapshot',
    totalReferences: citations.length,
    verifiedCount: citations.filter((c) => c.status === 'verified').length,
    mismatchCount: citations.filter((c) => c.status === 'mismatch').length,
    retractedCount: citations.filter((c) => c.status === 'retracted').length,
    notFoundCount: citations.filter((c) => c.status === 'not_found').length,
    references: citations.map((c) => ({
      inlineMarker: c.inline_marker,
      doi: c.doi || undefined,
      arxivId: c.arxiv_id || undefined,
      parsedTitle: c.parsed_title,
      verificationStatus: c.status,
      registrySource: c.registry_source,
      isRetracted: c.is_retracted,
    })),
  });

  return {
    '@context': [
      'https://w3id.org/ro/crate/1.1/context',
      {
        prov: 'http://www.w3.org/ns/prov#',
        credit: 'https://credit.niso.org/contributor-roles/',
        saksia: 'https://saksia.org/ns/',
      },
    ],
    '@graph': graph,
  };
}
