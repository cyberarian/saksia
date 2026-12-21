import path from 'node:path';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import type { DocumentDetail } from '../src/types/provenance.ts';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeArchiveFilename(rawName: string, fallback = 'manuscript.txt'): string {
  const base = path.basename((rawName || '').replace(/\\/g, '/'));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  if (!cleaned || cleaned.length === 0) return fallback;
  return cleaned.slice(0, 120);
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    type: 'image/png',
    margin: 1,
    width: 240,
    color: { dark: '#1C1917', light: '#FFFFFF' },
  });
}

export async function buildRoCrateZipBundle(
  doc: DocumentDetail,
  verifyUrl: string,
  sourceFile?: { filename: string; mime_type: string; sha256_hash: string; data: Buffer } | null,
): Promise<Buffer> {
  const zip = new JSZip();
  const qrDataUrl = await generateQrDataUrl(verifyUrl);

  const manuscriptFilename = sanitizeArchiveFilename(
    sourceFile?.filename || doc.source_filename,
    `${sanitizeArchiveFilename(doc.id, 'doc')}.md`,
  );
  if (sourceFile) {
    zip.file(manuscriptFilename, sourceFile.data);
    if (
      sourceFile.mime_type === 'application/pdf' ||
      sourceFile.mime_type.includes('wordprocessingml')
    ) {
      zip.file('manuscript-extracted.txt', doc.content_text);
    }
  } else {
    zip.file(manuscriptFilename, doc.content_text);
  }

  const roCrateJson =
    doc.manifest?.jsonld_manifest ||
    JSON.stringify(
      {
        '@context': 'https://w3id.org/ro/crate/1.1/context',
        '@graph': [
          {
            '@id': 'ro-crate-metadata.json',
            '@type': 'CreativeWork',
            conformsTo: { '@id': 'https://w3id.org/ro/crate/1.1' },
            about: { '@id': './' },
          },
          {
            '@id': './',
            '@type': 'Dataset',
            name: doc.title,
            description: doc.abstract,
            identifier: doc.id,
          },
        ],
      },
      null,
      2,
    );

  zip.file('ro-crate-metadata.json', roCrateJson);

  if (doc.manifest) {
    zip.file(
      'signature.ed25519.json',
      JSON.stringify(
        {
          manifestId: doc.manifest.id,
          documentId: doc.id,
          version: doc.version,
          sha256Digest: doc.manifest.sha256_hash,
          signatureBase64: doc.manifest.signature_b64,
          publicKeyPem: doc.manifest.public_key_pem,
          signedAt: doc.manifest.signed_at,
          signedBy: doc.manifest.signed_by,
        },
        null,
        2,
      ),
    );
  }

  const auditHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Saksia Provenance Audit Report — ${escapeHtml(doc.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #1c1917; max-width: 820px; margin: 40px auto; padding: 0 24px; line-height: 1.6; }
  h1, h2 { font-family: Georgia, serif; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #d6d3d1; padding-bottom: 20px; gap: 24px; }
  .meta { font-size: 13px; color: #57534e; font-family: monospace; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e7e5e4; vertical-align: top; }
  th { color: #57534e; font-weight: 600; }
  .mono { font-family: monospace; font-size: 12px; word-break: break-all; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="meta">SAKSIA ARCHIVAL AUDIT REPORT · ISO 15489 / 23081 ALIGNED</div>
      <h1>${escapeHtml(doc.title)}</h1>
      <p class="meta">Document ID: ${escapeHtml(doc.id)} · Version: v${doc.version} · Status: ${escapeHtml(doc.status.toUpperCase())}</p>
      <p class="meta">Provenance Density Score: ${doc.pds_breakdown.totalScore}/100</p>
    </div>
    <div><img src="${qrDataUrl}" alt="Verification QR" width="128" height="128" /></div>
  </div>

  <h2>1. Cryptographic Integrity</h2>
  <p><strong>Signature Check:</strong> ${escapeHtml(doc.signature_check.reason)}</p>
  <p class="mono"><strong>SHA-256 Digest:</strong> ${escapeHtml(doc.sha256_hash)}</p>
  <p class="mono"><strong>Live Verification URL:</strong> ${escapeHtml(verifyUrl)}</p>

  <h2>2. Contributors &amp; CRediT Roles</h2>
  <table>
    <thead><tr><th>Contributor</th><th>ORCID / Affiliation</th><th>CRediT Roles</th></tr></thead>
    <tbody>
      ${doc.contributors
        .map(
          (c) =>
            `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.orcid || '—')}<br/>${escapeHtml(c.affiliation)}</td><td>${escapeHtml(c.credit_roles.join(', '))}</td></tr>`,
        )
        .join('')}
    </tbody>
  </table>

  <h2>3. AI Delegation Disclosure (ICMJE / COPE / GAIDeT)</h2>
  <table>
    <thead><tr><th>Tool &amp; Version</th><th>Category &amp; GAIDeT Level</th><th>Scope &amp; Oversight</th></tr></thead>
    <tbody>
      ${doc.ai_disclosures
        .map(
          (d) =>
            `<tr><td>${escapeHtml(d.tool_name)} (${escapeHtml(d.model_version)})</td><td>${escapeHtml(d.delegation_category)}<br/>${escapeHtml(d.gaidet_level)}</td><td>${escapeHtml(d.scope_note)}<br/><em>Oversight:</em> ${escapeHtml(d.human_oversight_note)}</td></tr>`,
        )
        .join('')}
    </tbody>
  </table>

  <h2>4. Citation Integrity Snapshot (${doc.citations.length} References)</h2>
  <table>
    <thead><tr><th>Ref</th><th>Status</th><th>DOI / Source</th><th>Notes</th></tr></thead>
    <tbody>
      ${doc.citations
        .map(
          (cit) =>
            `<tr><td>${escapeHtml(cit.inline_marker)}</td><td><strong>${escapeHtml(cit.status.toUpperCase())}</strong></td><td class="mono">${escapeHtml(cit.doi || cit.arxiv_id || '—')}</td><td>${escapeHtml(cit.parsed_title || cit.raw_text)}<br/><small>${escapeHtml(cit.verification_notes)}</small></td></tr>`,
        )
        .join('')}
    </tbody>
  </table>
</body>
</html>`;

  zip.file('saksia-audit-report.html', auditHtml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
