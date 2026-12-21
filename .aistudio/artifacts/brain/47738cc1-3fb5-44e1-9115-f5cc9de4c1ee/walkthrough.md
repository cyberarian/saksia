# Security Summary

## Reviewed Files
- Backend: `server.ts`, `server/db.ts`, `server/citations.ts`, `server/parser.ts`, `server/exporter.ts`
- Shared types: `src/types/provenance.ts`
- Frontend: `src/App.tsx`, `src/components/ArchiveLedgerView.tsx`, `src/components/PublicVerifyView.tsx`, `src/components/UploadModal.tsx`, `src/components/inspector/TrustBadgeTab.tsx`, `src/components/inspector/ManifestSignTab.tsx`, `src/components/inspector/CitationsTab.tsx`
- Dependency check: `bun audit` checked 300 packages with 0 known vulnerabilities reported.

## Issues Resolved
- **Concurrent write collisions:** Added optimistic concurrency control (`revision_seq` + `expectedRevisionSeq` checks) across document edits, contributor updates, AI disclosures, citation updates, manifest signing, status transitions, and version revisions. Conflicting concurrent saves now return `409 Conflict` with the latest record so the client reloads instead of silently overwriting another user's changes.
- **Database locking & query efficiency:** Enabled SQLite WAL mode, `busy_timeout = 5000`, `synchronous = NORMAL`, foreign-key enforcement, and `BEGIN IMMEDIATE` transactions. Added indexes across hot lookup columns, replaced per-document N+1 summary queries with a single aggregated query, made signing key initialization race-safe, and skipped redundant empty citation writes during ingest so newly ingested records start at `revision_seq: 1`.
- **Non-blocking external lookups:** Kept Crossref, OpenAlex, and arXiv verification calls outside SQLite write transactions, capped per-audit concurrency at 4 parallel lookups, added a bounded 10-minute in-memory cache, and added strict DOI/arXiv format validation.
- **Request & file hygiene:** Added per-IP sliding-window rate limiters, strict document ID and ORCID validation, malformed JSON and body-size error handling, a JSON 404 handler for unknown API routes, `Host` header validation for verification URLs, and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) with `X-Powered-By` disabled. Added DOCX zip-bomb entry/byte caps and 10 MB file size checks on both client and server.
- **Safe rendering & archive exports:** Replaced raw inline SVG injection for QR codes with PNG data URLs rendered in `<img>` tags, validated DOI links before rendering anchors, escaped attribute/HTML content in embeds and exports, and sanitized filenames before placing entries in RO-Crate ZIP bundles or `Content-Disposition` headers.
- **Frontend race-condition safety:** Added `AbortController` and request sequence guards to document list and detail loaders so rapid switching cannot overwrite newer views with stale responses, and synchronized editor state when active documents update.

## Safeguards Verified
- Clean database state preserved (`0` residual test documents after verification).
- TypeScript check (`tsc --noEmit`) and production build (`compile_applet`) both succeeded with zero errors.
- SQLite runtime configuration confirmed as `journal_mode = wal` with `foreign_keys = 1`.
- Multi-instance note: the current single-instance SQLite WAL architecture safely supports concurrent users on one running server process. Before horizontally autoscaling across multiple server containers or opening to untrusted multi-tenant teams, migrate storage to a shared relational database (e.g., PostgreSQL), move signing keys to a dedicated key vault/KMS, and add user authentication with role-based permissions.

---

## PoC Verification

All checks below ran live against `http://localhost:3000` after restarting the server with the updated code. Every temporary document created during testing was deleted afterward.

| Scenario | Verified Outcome |
| --- | --- |
| Health & security headers (`GET /api/health`) | HTTP `200`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`, no `x-powered-by` |
| Search query edge cases (`GET /api/documents?q=foo:bar AND (test* "unclosed)`) | HTTP `200` (special characters safely quoted for FTS5) |
| Path traversal / malformed ID (`GET /api/documents/..%2F..%2Fetc%2Fpasswd`) | HTTP `400` rejected |
| Invalid ORCID lookup (`GET /api/lookup/orcid/not-an-orcid`) | HTTP `400` rejected |
| Unknown API endpoint (`GET /api/nonexistent`) | HTTP `404` JSON `{ error: "API endpoint not found" }` |
| Malformed JSON body (`POST /api/documents/ingest`) | HTTP `400` rejected |
| Filename sanitization on ingest (`../../evil/test-note.md`) | HTTP `201`, `revision_seq: 1`, stored as `test-note.md` |
| Spoofed `Host` header on QR endpoint (`evil.example/steal?x=1`) | HTTP `200`, `verifyUrl` safely resolved to the app's configured origin |
| Concurrent `PATCH` with same `expectedRevisionSeq: 1` | Exactly one `200` (`revision_seq: 2`) and one `409 Conflict` returning the latest record |
| Concurrent `POST /revise` with same `expectedRevisionSeq: 2` | Exactly one `201` and one `409 Conflict` |
| Ed25519 manifest signing & tamper detection | Signed state returned `isValid: true, tampered: false`; editing title afterward returned `isValid: false, tampered: true` |
| QR code & RO-Crate ZIP export | QR returned `data:image/png;base64,...`; export returned HTTP `200` `application/zip` (5,384 bytes) with sanitized filename |
| Concurrent reader burst (20 parallel `GET /api/documents/:id`) | `20/20` HTTP `200` |
| Database cleanup & WAL confirmation | `0` documents remaining; `journal_mode = wal`, `foreign_keys = 1` |
