# Saksia — Scientific Provenance & Trust Verification Platform

> **[English](#english-documentation)** · **[Bahasa Indonesia](#dokumentasi-bahasa-indonesia)**

---

## English Documentation

**Saksia** is a lightweight, open-standards **provenance and trust verification platform** for scientific manuscripts, policy briefs, and AI-assisted long-form documents—effectively *"C2PA for scholarly and institutional documents."*

Instead of guessing whether prose is "AI-generated," Saksia records, audits, and cryptographically seals **four independent layers of trust**:

1. **Identity & Role (*Authorship*):** Granular contributor attribution via **CRediT (14 NISO roles)**, verified against live **ORCID** and **ROR** registries.
2. **Delegation & Process (*AI Transparency*):** Structured AI delegation logging aligned with **ICMJE / COPE / GAIDeT** and **DIKTI / BRIN** guidelines, generating ready-to-publish English and Indonesian disclosure statements.
3. **Evidence & Lineage (*Provenance*):** Automated bibliographic verification against **Crossref**, **OpenAlex**, and **arXiv** to catch fabricated DOIs, metadata mismatches, and retracted citations, packaged in **W3C PROV-O** and **RO-Crate 1.1** JSON-LD.
4. **Integrity & Status (*Trustship*):** Deterministic **SHA-256** content digests, **Ed25519** asymmetric signatures, **Crossmark-style** post-publication status governance (*Active / Updated / Retracted / Superseded*), version lineage (`prov:wasRevisionOf`), and QR-linked public verification certificates.

---

### Core Features

- **Dual-Pane Editorial Workbench**
  - **Left Pane (Manuscript Reader):** Switch seamlessly between **Original Layout** (preserving pages, 2-column academic layouts, headings, alignment, inline formatting, merged-cell tables, nested lists, embedded figures, and footnotes), **Original PDF** (native inline preview for archived PDFs), and **Clean Reading**. Includes compound clickable citation markers (`[1]`, `[1, 2]`, `[1–3]`), layout stats, scanned-PDF notices, original file download, an in-place tamper-test editor, and a **New Revision (`v+1`)** workflow.
  - **Right Pane (Provenance Inspector):** Displays the 4-layer **Provenance Density Score (PDS)** breakdown and five specialized tabs: *Citations*, *Authorship & AI*, *SINTA / Garuda*, *Manifest & Sign*, and *Trust Badge*.
- **Bilingual Interface (`EN | ID`) & Day/Night Theme**
  - Instant **English / Bahasa Indonesia** toggle in the workspace utility bar.
  - **Day / Night** theme toggle (`saksia_theme` persisted in `localStorage`, dark-native obsidian default `#0a0a0a` with `#111111` cards and `#00dc82` mint accent, zero flash on reload). QR codes stay framed on white so mobile scanners read them reliably in either theme.
- **Clean, Real-Data Start**
  - Ships with **zero mock or pre-seeded manuscripts** so every record in the Archive Ledger comes from real uploads, live registry checks, and real Ed25519 signatures.
- **Layout-Preserving Multi-Format Ingestion & Privacy Sovereignty**
  - Accepts **drag-and-drop or file upload** (up to 10 MB) for **PDF** (`unpdf` coordinate & font metrics with 2-column reading order, hyperlink mapping, de-hyphenation, and scanned-page detection), **DOCX** (`jszip` OOXML parser preserving style inheritance, headings, formatting, alignment, indents, tables with merged cells & shading, lists, hyperlinks, embedded raster images, footnotes/endnotes, and page breaks), **JATS XML** (structured `<contrib-group>` authors/ORCIDs, `<table-wrap>`, `<fig>`, `<fn-group>`, and `<ref-list>` citations), **HTML** (`citation_*` metadata, tables, lists, and safe inline formatting), **Markdown** (GFM tables, fenced code blocks, nested lists, H1–H6), and plain text.
  - **Indonesian & International Bibliography Extraction:** Detects English and Indonesian headings (`Abstract`/`Abstrak`/`Ringkasan`/`Intisari`, `References`/`Daftar Pustaka`/`Referensi`/`Pustaka Acuan`), reconstructs wrapped multi-line entries, handles balanced-parenthesis DOIs and arXiv URLs, matches compound inline markers (`[1, 2]`, `[1–3]`), and stops before trailing `Footnotes`, `Appendix`, `Lampiran`, or `Acknowledgments`.
  - **Local-Only Deterministic Mode:** Extracts structure, metadata, inline markers, DOIs, arXiv IDs, and references completely on-server with zero third-party LLM calls—preserving data sovereignty for unpublished manuscripts.
  - **PII-Sanitized AI-Assisted Mode:** Redacts emails, Indonesian NIK (16-digit IDs), phone numbers, and IP addresses prior to optional structured extraction via `gemini-4-hydrogen` (`store: false`).
- **Live Bibliographic Integrity Audit (No API Keys Required)**
  - Queries open, unauthenticated public scholarly APIs directly from the server: **Crossref REST API**, **OpenAlex API**, **arXiv API**, and **DOAJ API** (plus **ORCID Public API v3.0** and **ROR API v2** for contributor and affiliation lookups).
  - Classifies every reference as **Verified**, **Metadata Mismatch**, **Retracted**, **Pending**, or **Not Found (Potential Hallucination)** using title token-overlap similarity, letter-suffixed year checks (e.g., `2024a`), same-work retraction guards, and transient rate-limit/timeout protection (`429`/`5xx` stay `pending` rather than false `not_found`).
- **Hardened Provenance Density Score (PDS, 0–100)**
  - **Citation Integrity (`45 pts`):** `(verifiedNonRetractedCitations / totalCitations) * 45` — client edits cannot forge `verified` status; modified or new citations reset to `pending` until verified server-side.
  - **Authorship Accountability (`25 pts`):** Non-empty author name with valid **14 NISO CRediT** roles (`15 pts`) + **ISO/IEC 7064 Mod 11-2** checksum-validated ORCID (`10 pts`).
  - **AI Delegation Transparency (`15 pts`):** Requires at least one substantive ICMJE / COPE / GAIDeT entry (tool + scope/oversight notes) or an explicit `None` declaration.
  - **Cryptographic Seal (`15 pts`):** Valid Ed25519 signature matching both the current canonical SHA-256 content digest and the signed provenance snapshot hash (`saksia:provenanceSnapshotHash`).
- **Cryptographic Signing, Tamper Detection & Archival Export**
  - Archives the exact original uploaded file (`source_sha256` in `document_sources`, kept separate from list queries) and clears stale layout snapshots automatically if canonical body text is edited directly.
  - Signs canonical **W3C PROV-O + RO-Crate 1.1 JSON-LD** manifests using a persistent **Ed25519** keypair (`node:crypto`).
  - Deterministically detects both **content byte tampering** and **post-signing provenance metadata changes** (flagging `Needs Re-Sign` and dropping the `15/15` seal score until re-signed).
  - Exports self-contained **RO-Crate `.zip` bundles** containing the exact original uploaded file (plus `manuscript-extracted.txt` for binary PDF/DOCX), `ro-crate-metadata.json`, `signature.ed25519.json`, and `saksia-audit-report.html` (with embedded PNG QR code).
- **Archive Ledger, Public Verification & About Page**
  - **Archive Ledger:** Instant full-text search powered by **SQLite FTS5** and status filtering, with cached scores kept synced to live PDS breakdowns on startup.
  - **Public Verify (`/verify/:id`):** Shareable read-only verification certificate displaying live status banners, PNG QR stamp, 4-layer PDS breakdown, reference audit table, CRediT/AI disclosure, and `prov:wasRevisionOf` revision history.
  - **Standards & About Views:** Open-standards compliance reference, downloadable SVG brand assets, and project maintainer details.

---

### Concurrency & Security

- **SQLite WAL Mode & Foreign Keys:** `node:sqlite` runs in Write-Ahead Logging mode with `foreign_keys = 1` for safe concurrent reads alongside serialized writes.
- **Optimistic Concurrency Control:** Updates and revisions enforce revision sequence checks and return HTTP `409 Conflict` when two editors modify the same manuscript concurrently.
- **Hardened API Surface:** Per-IP sliding-window rate limiters for ingestion, citation audits, exports, and registry lookups; server-only citation status trust boundary; ORCID Mod 11-2 checksum validation; strict document/asset ID, status, and `Host` validation; path-traversal-safe archive filenames; `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` response headers; `x-powered-by` disabled.
- **Safe Manuscript Rendering & File Delivery:** Structured layouts render exclusively via declarative React elements (no raw HTML injection), strip `<script>`/`<style>`/`<svg>` tags, reject unsafe link schemes (`javascript:`, `data:`), block XML DTD/entity expansion, restrict embedded images to safe raster formats (`png`, `jpeg`, `webp`, `gif`) with strict size/entry limits and `Content-Security-Policy: default-src 'none'`, and serve HTML/XML/DOCX source files as sandboxed attachments while allowing inline preview for PDFs only.
- **SSRF-Safe OJS/OAI-PMH Verifier:** Validates URL protocol/ports, resolves DNS prior to every hop, blocks loopback/private/link-local/metadata IP ranges (IPv4 & IPv6), caps response size (1.5 MB), and enforces timeouts.

---

### Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4 (`@custom-variant dark`), Lucide Icons (`Outfit` display sans, `Plus Jakarta Sans` UI/prose, `JetBrains Mono` tabular data)
- **Backend:** Node.js (v22+) + Express (`server.ts`)
- **Database:** Native `node:sqlite` (`DatabaseSync`) in **WAL mode** with **FTS5** full-text search (`saksia.db`)
- **Cryptography:** Node `node:crypto` (**SHA-256** canonical hashing + **Ed25519** signing & verification)
- **Parsing & Packaging:** `unpdf` (PDF), `jszip` (DOCX & RO-Crate ZIP export), `qrcode` (PNG data-URL QR stamps), `@google/genai` (optional PII-sanitized extraction)
- **External Open Registries (Unauthenticated):** Crossref API, OpenAlex API (works & Indonesian sources), arXiv API, DOAJ API, ORCID Public API v3.0, ROR API v2

---

### Project Structure

```text
├── server.ts                        # Express + Vite middleware, rate limits, security headers & API (port 3000)
├── server/
│   ├── db.ts                        # SQLite WAL + FTS5 store, BLOB source/asset tables, OCC & PDS
│   ├── crypto.ts                    # SHA-256 hashing, Ed25519 signing/verify, W3C PROV JSON-LD
│   ├── layoutParser.ts              # Multi-format structured layout AST parser (PDF/DOCX/JATS/HTML/MD)
│   ├── parser.ts                    # Ingestion orchestrator, multi-line refs & UU PDP PII sanitizer
│   ├── citations.ts                 # Crossref, OpenAlex & arXiv live verification connectors
│   ├── indonesia.ts                 # SINTA/ARJUNA/GARUDA connectors, portal links & OpenAlex/DOAJ ID lookup
│   ├── ojs.ts                       # SSRF-safe OJS 3.x & OAI-PMH v2.0 GARUDA harvesting verifier
│   └── exporter.ts                  # RO-Crate ZIP archival builder (with original file) & PNG QR generator
├── sidecar/
│   ├── server.ts                    # Optional institutional HTTP sidecar for SINTA/ARJUNA/GARUDA APIs
│   └── README.md                    # Sidecar setup & optional local api-anything bridge guide
├── mcp/
│   ├── server.ts                    # Zero-dependency stdio MCP server exposing Saksia tools
│   └── README.md                    # MCP client config & tool reference
├── src/
│   ├── App.tsx                      # Main SPA shell, utility strip & /verify/:id route handling
│   ├── main.tsx                     # Root mount with ThemeProvider & LanguageProvider
│   ├── index.css                    # Tailwind CSS v4, @custom-variant dark & design tokens
│   ├── i18n/
│   │   └── LanguageContext.tsx      # EN / ID bilingual provider & helper
│   ├── theme/
│   │   └── ThemeContext.tsx         # Day / Night theme provider & localStorage persistence
│   ├── types/provenance.ts          # Shared TypeScript interfaces, Layout AST & CRediT/GAIDeT constants
│   └── components/
│       ├── TopBar.tsx               # 3-zone header navigation
│       ├── SaksiaLogo.tsx           # Adaptive day/night brand mark & wordmark
│       ├── LanguageToggle.tsx       # EN | ID workspace toggle
│       ├── ThemeToggle.tsx          # Day | Night workspace toggle
│       ├── UploadModal.tsx          # Drag-and-drop manuscript ingestion & privacy mode modal
│       ├── LayoutDocumentRenderer.tsx # Pure-React layout renderer (pages, 2-col, tables, figures, notes)
│       ├── DocumentReaderPane.tsx   # Original Layout / Original PDF / Clean Reading & tamper editor
│       ├── ProvenanceInspectorPane.tsx
│       ├── ArchiveLedgerView.tsx    # SQLite FTS5 searchable archive
│       ├── PublicVerifyView.tsx     # Shareable read-only trust certificate
│       ├── StandardsView.tsx        # Open standards, compliance & downloadable SVG marks
│       ├── AboutView.tsx            # Platform overview & maintainer record
│       ├── StatusIndicator.tsx      # Accessible icon + label semantic states
│       └── inspector/
│           ├── CitationsTab.tsx     # Live registry audit & claim-excerpt inspector
│           ├── AuthorshipAiTab.tsx  # 14 CRediT roles, ORCID/ROR lookup, bilingual AI log
│           ├── IndonesiaTab.tsx     # SINTA/ARJUNA/GARUDA, OpenAlex/DOAJ ID & OJS/OAI-PMH verifier
│           ├── ManifestSignTab.tsx  # Ed25519 sign, governance, lineage & RO-Crate JSON-LD
│           └── TrustBadgeTab.tsx    # PNG QR stamp & embeddable HTML trust widget
├── public/
│   ├── saksia-mark.svg              # Standalone Saksia vector symbol mark
│   └── saksia-logo.svg              # Full Saksia horizontal wordmark logo
└── package.json
```

---

### Getting Started

#### Prerequisites
- **Node.js 22.14+** (required for built-in `node:sqlite` and native TypeScript execution)
- **npm**

#### Installation & Configuration

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional):**
   Copy `.env.example` to `.env` if running outside AI Studio:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"   # Only needed for optional AI-Assisted extraction mode
   APP_URL="http://localhost:3000"        # Public base URL for QR codes & RO-Crate links

   # Optional Kemdiktisaintek / BIMA / LLDIKTI institutional API connectors (or sidecar/)
   SINTA_API_URL=""
   SINTA_API_TOKEN=""
   ARJUNA_API_URL=""
   ARJUNA_API_TOKEN=""
   GARUDA_API_URL=""
   GARUDA_API_TOKEN=""
   ```

   **How API keys work in Saksia:**
   - **Citation, journal, and OJS checks require zero API keys.** The backend queries Crossref (with a polite `User-Agent: Saksia/1.0 (mailto:provenance@saksia.org)` header), OpenAlex, arXiv, DOAJ, and public OJS/OAI-PMH endpoints directly.
   - **ORCID and ROR lookups require zero API keys.** They use the open ORCID Public API v3.0 and ROR API v2 endpoints.
   - **`GEMINI_API_KEY` is optional.** It is read server-side from `process.env.GEMINI_API_KEY` and is only used when you select the **AI-Assisted** parsing mode during document upload. Local-only parsing, citation audits, Ed25519 signing, and RO-Crate exports all work completely without it.
   - **SINTA / ARJUNA / GARUDA tokens are optional.** When blank, Saksia uses live OpenAlex/DOAJ Indonesian journal checks plus pre-filled official Kemdiktisaintek portal deep-links. When set, Saksia queries your authorized endpoints automatically (see `sidecar/README.md`).

3. **Run in development mode (port 3000):**
   ```bash
   npm run dev
   ```

4. **Type-check, build, and run in production:**
   ```bash
   npm run lint
   npm run build
   NODE_ENV=production npm start
   ```

---

### REST API Summary

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/documents?q=&status=` | List or FTS5-search manuscripts |
| `GET` | `/api/documents/:id` | Full manuscript, citations, contributors, AI log, manifest & PDS |
| `POST` | `/api/documents/ingest` | Parse PDF/DOCX/MD/HTML/JATS XML (local or PII-sanitized Gemini) |
| `PATCH` | `/api/documents/:id` | Update manuscript title, abstract, or body (optimistic concurrency guarded) |
| `DELETE` | `/api/documents/:id` | Delete a manuscript and its associated records |
| `POST` | `/api/documents/:id/verify-citations` | Run live Crossref / OpenAlex / arXiv audit (no API key needed) |
| `PUT` | `/api/documents/:id/citations` | Replace or update parsed/manual citations |
| `PUT` | `/api/documents/:id/contributors` | Save CRediT contributors & ORCID/ROR metadata |
| `PUT` | `/api/documents/:id/ai-disclosures` | Save ICMJE / COPE / GAIDeT AI delegation log |
| `POST` | `/api/documents/:id/sign` | Seal SHA-256 digest & sign W3C PROV RO-Crate with Ed25519 |
| `GET` | `/api/documents/:id/verify-signature` | Deterministically verify SHA-256 + Ed25519 integrity |
| `POST` | `/api/documents/:id/status` | Update post-publication status (`draft`, `active`, `updated`, `retracted`, `superseded`) |
| `POST` | `/api/documents/:id/revise` | Create `v(n+1)` revision linked via `prov:wasRevisionOf` |
| `GET` | `/api/documents/:id/qr` | Generate PNG QR data URL pointing to `/verify/:id` |
| `GET` | `/api/documents/:id/source-file` | Serve archived original file (inline for PDF; sandboxed attachment otherwise) |
| `GET` | `/api/documents/:id/assets/:assetId` | Serve extracted safe raster figure (`png`/`jpeg`/`webp`/`gif`) with strict CSP |
| `GET` | `/api/documents/:id/export-crate` | Download self-contained RO-Crate `.zip` archival bundle (with original file) |
| `GET` | `/api/documents/:id/pds` | Lightweight 4-layer PDS breakdown & signature state |
| `GET` | `/api/lookup/orcid/:orcid` | Live proxy lookup to ORCID Public API v3.0 (Mod 11-2 checksum validated) |
| `GET` | `/api/lookup/ror?q=` | Live proxy lookup to ROR API v2 (no API key needed) |
| `GET` | `/api/indonesia/status` | SINTA, ARJUNA & GARUDA integration mode and live registry status |
| `GET` | `/api/indonesia/lookup?q=&issn=&doi=` | Live OpenAlex/DOAJ Indonesian journal lookup + official portal links |
| `POST` | `/api/documents/:id/check-indonesia` | Cross-check a manuscript's cited journals against OpenAlex/DOAJ & ID portals |
| `POST` | `/api/indonesia/verify-ojs` | SSRF-safe OJS 3.x & OAI-PMH v2.0 GARUDA harvesting readiness verifier |

### Indonesian Journal Ecosystem Toolkit

- **Live Journal Verification (No API Key):** Queries **OpenAlex** (`country_code:ID` filter) and **DOAJ** directly for Indonesian journal indexing, ISSN, publisher, Open Access, license, APC, and citation metrics.
- **OJS 3.x & OAI-PMH v2.0 Verifier:** Validates any public Indonesian OJS journal, article page, or `/oai` endpoint for **GARUDA** harvesting readiness (`Identify`, `oai_dc` sample records, admin email, HTTPS, and `citation_*` tags) with strict SSRF protection.
- **Official Portal Deep-Links & Optional Institutional APIs:** Pre-fills official **SINTA** (journals & authors), **GARUDA**, and **ARJUNA** links. Authorized institutions can plug credentials directly into `SINTA_API_URL`, `ARJUNA_API_URL`, and `GARUDA_API_URL` (see `sidecar/README.md`).
- **MCP Server:** Run `npx tsx mcp/server.ts` to expose Saksia's lookup, OJS verification, PDS, and signature verification tools to MCP-compatible AI editors (see `mcp/README.md`).

---

### Maintainer

Maintained by **Adnuri Mohamidi** (`abahgnu@gmail.com`). See the **About** page inside the app for platform background and open-standards references.

---

---

## Dokumentasi Bahasa Indonesia

**Saksia** adalah platform **verifikasi provenans (asal-usul) dan kepercayaan dokumen** berbasis standar terbuka untuk naskah ilmiah, kajian kebijakan, dan dokumen panjang berbantuan AI—secara konseptual berfungsi sebagai *"C2PA untuk dokumen ilmiah dan institusional."*

Alih-alih menebak secara probabilistik apakah suatu teks "dibuat oleh AI," Saksia mencatat, mengaudit, dan menyegel secara kriptografis **empat lapisan kepercayaan independen**:

1. **Identitas & Peran (*Kepenulisan*):** Pencatatan kontribusi spesifik menggunakan **CRediT (14 peran NISO)** yang terhubung dengan registri **ORCID** dan **ROR**.
2. **Delegasi & Proses (*Transparansi AI*):** Log delegasi AI terstruktur sesuai pedoman **ICMJE / COPE / GAIDeT** serta aturan **DIKTI / BRIN**, lengkap dengan generator pernyataan pengungkapan otomatis dalam **Bahasa Indonesia** dan **Bahasa Inggris**.
3. **Bukti & Silsilah (*Provenans*):** Verifikasi bibliografi otomatis terhadap **Crossref**, **OpenAlex**, dan **arXiv** untuk mendeteksi DOI fiktif (*halusinasi*), ketidakcocokan metadata, serta sitasi yang telah ditarik (*retracted*), dikemas dalam format JSON-LD **W3C PROV-O** dan **RO-Crate 1.1**.
4. **Integritas & Status (*Keandalan*):** Hash kanonik **SHA-256**, tanda tangan asimetris **Ed25519**, tata kelola status pasca-publikasi ala **Crossmark** (*Active / Updated / Retracted / Superseded*), silsilah revisi (`prov:wasRevisionOf`), serta sertifikat verifikasi publik berbasis kode QR.

---

### Fitur Utama

- **Meja Kerja Editorial Dua-Panel (*Dual-Pane Workbench*)**
  - **Panel Kiri (Pembaca Naskah):** Beralih mulus antara **Tata Letak Asli** (menjaga halaman, tata letak akademik 2-kolom, judul, perataan teks, format tebal/miring/sub/superskrip, tabel dengan sel gabungan, daftar bersarang, gambar, dan catatan kaki), **PDF Asli** (pratinjau langsung berkas PDF arsip), dan **Baca Bersih**. Dilengkapi penanda sitasi gabungan interaktif (`[1]`, `[1, 2]`, `[1–3]`), statistik tata letak, peringatan PDF hasil pindaian, unduhan berkas asli, editor sumber untuk menguji deteksi manipulasi (*tamper detection*), serta pembuatan revisi baru (`v+1`).
  - **Panel Kanan (Inspektur Provenans):** Menampilkan rincian transparan **Skor Kepadatan Provenans (PDS)** beserta lima tab: *Citations*, *Authorship & AI*, *SINTA / Garuda*, *Manifest & Sign*, dan *Trust Badge*.
- **Antarmuka Dwibahasa (`EN | ID`) & Tema Terang/Malam**
  - Tombol alih **Bahasa Inggris / Bahasa Indonesia** langsung di bilah utilitas ruang kerja.
  - Tombol tema **Terang / Malam** (*Day / Night*) yang tersimpan di `localStorage` (`saksia_theme`) dengan palet obsidian gelap bawaan (`#0a0a0a`, kartu `#111111`, aksen hijau mint `#00dc82`) dan bebas kilatan putih saat memuat ulang. Kode QR tetap berlatar putih agar mudah dipindai kamera ponsel di kedua tema.
- **Mulai Bersih Tanpa Data Tiruan (*Zero Mock Data*)**
  - Basis data awal kosong tanpa dokumen contoh, sehingga seluruh entri di Arsip berasal dari unggahan nyata, pemeriksaan registri langsung, dan tanda tangan Ed25519 asli.
- **Ingesti Multi-Format Penjaga Tata Letak & Kedaulatan Privasi (Kepatuhan UU PDP)**
  - Mendukung unggah berkas **seret & lepas (*drag-and-drop*)** hingga 10 MB untuk **PDF** (`unpdf` berbasis koordinat/font dengan urutan baca 2-kolom, tautan aktif, penghubung kata terpenggal, dan deteksi halaman pindaian), **DOCX** (`jszip` parser OOXML yang menjaga hierarki gaya, judul, format teks, perataan, indentasi, tabel dengan sel gabungan & arsiran, daftar bersarang, tautan, gambar raster, catatan kaki/akhir, dan batas halaman), **JATS XML** (`<contrib-group>` penulis/ORCID, `<table-wrap>`, `<fig>`, `<fn-group>`, dan `<ref-list>`), **HTML** (metadata `citation_*`, tabel, daftar, dan format sebaris aman), **Markdown** (tabel GFM, blok kode, daftar bersarang, H1–H6), maupun teks biasa.
  - **Ekstraksi Bibliografi Indonesia & Internasional:** Mengenali bagian berbahasa Indonesia dan Inggris (`Abstract`/`Abstrak`/`Ringkasan`/`Intisari`, `References`/`Daftar Pustaka`/`Referensi`/`Pustaka Acuan`), menyatukan entri referensi multi-baris, menangani DOI berkurung seimbang dan tautan arXiv, mencocokkan penanda sitasi gabungan (`[1, 2]`, `[1–3]`), serta berhenti sebelum bagian `Footnotes`, `Appendix`, `Lampiran`, atau `Acknowledgments`.
  - **Mode Deterministik Lokal (*Local-Only*):** Mengekstrak struktur, metadata, penanda sitasi, DOI, arXiv ID, dan daftar pustaka sepenuhnya di server lokal tanpa mengirim naskah yang belum terbit ke API LLM pihak ketiga.
  - **Mode AI dengan Penyaringan PII (*UU PDP Sanitizer*):** Menyensor otomatis alamat email, **NIK 16 digit**, nomor telepon Indonesia, dan alamat IP sebelum ekstraksi terstruktur opsional menggunakan `gemini-4-hydrogen` (`store: false`).
- **Audit Integritas Sitasi Langsung (Tanpa Kunci API)**
  - Melakukan kueri langsung ke API publik terbuka tanpa autentikasi: **Crossref REST API**, **OpenAlex API**, **arXiv API**, dan **DOAJ API** (serta **ORCID Public API v3.0** dan **ROR API v2** untuk pencarian penulis dan afiliasi).
  - Mengklasifikasikan setiap referensi sebagai **Verified**, **Metadata Mismatch**, **Retracted**, **Pending**, atau **Not Found (Potensi Halusinasi)** dengan pengecekan kemiripan judul, tahun berhuruf (mis. `2024a`), pelindung *retraction* lintas makalah, serta penanganan kesalahan jaringan sementara (`429`/`5xx` tetap `pending` alih-alih salah tandai `not_found`).
- **Skor Kepadatan Provenans (PDS, 0–100) yang Diperketat**
  - **Integritas Sitasi (`45 poin`):** `(sitasiTerverifikasiTanpaRetraction / totalSitasi) * 45` — penyimpanan klien tidak dapat memalsukan status `verified`; entri baru/diubah kembali ke `pending` hingga diaudit server.
  - **Akuntabilitas Penulis (`25 poin`):** Nama penulis valid dengan **14 peran NISO CRediT** (`15 poin`) + ORCID lolos checksum **ISO/IEC 7064 Mod 11-2** (`10 poin`).
  - **Transparansi Delegasi AI (`15 poin`):** Minimal satu entri ICMJE / COPE / GAIDeT substantif (alat + ruang lingkup/pengawasan) atau deklarasi eksplisit `None`.
  - **Segel Kriptografis (`15 poin`):** Tanda tangan Ed25519 valid yang cocok dengan digest SHA-256 teks **serta** hash snapshot metadata provenans (`saksia:provenanceSnapshotHash`).
- **Penandatanganan Kriptografis, Deteksi Manipulasi & Ekspor Arsip**
  - Mengarsipkan berkas asli yang diunggah (`source_sha256` pada tabel `document_sources`, terpisah dari kueri daftar) dan otomatis membersihkan snapshot tata letak lama bila isi teks disunting langsung.
  - Menandatangani manifes **W3C PROV-O + RO-Crate 1.1 JSON-LD** menggunakan pasangan kunci **Ed25519** persisten (`node:crypto`).
  - Mendeteksi secara deterministik baik **perubahan isi dokumen** maupun **perubahan metadata provenans pasca-segel** (menandai `Perlu Segel Ulang` dan menurunkan skor segel ke `0/15` hingga ditandatangani ulang).
  - Mengekspor bundel arsip **RO-Crate `.zip`** yang berisi berkas asli unggahan (ditambah `manuscript-extracted.txt` untuk PDF/DOCX biner), `ro-crate-metadata.json`, `signature.ed25519.json`, dan laporan audit siap cetak `saksia-audit-report.html` lengkap dengan kode QR PNG (selaras **ISO 15489 / 23081**).
- **Buku Besar Arsip, Verifikasi Publik & Halaman Tentang**
  - **Archive Ledger:** Pencarian teks penuh (*full-text search*) berbasis **SQLite FTS5** dan penyaringan status, dengan skor tersimpan otomatis disinkronkan saat startup.
  - **Public Verify (`/verify/:id`):** Halaman sertifikat verifikasi publik yang dapat dibagikan melalui tautan pendek atau kode QR PNG.
  - **Standar & Tentang:** Referensi kepatuhan standar terbuka, aset logo SVG yang dapat diunduh, dan informasi pengelola proyek.

---

### Konkurensi & Keamanan

- **SQLite Mode WAL & Foreign Keys:** `node:sqlite` berjalan dalam mode Write-Ahead Logging dengan `foreign_keys = 1` agar pembacaan konkuren tetap cepat dan aman.
- **Kontrol Konkurensi Optimistis:** Pembaruan dan revisi memeriksa nomor urut revisi dan mengembalikan HTTP `409 Conflict` bila dua pengguna mengubah dokumen yang sama secara bersamaan.
- **Pengamanan API:** Pembatasan laju (*rate limiter*) per IP untuk ingesti, audit sitasi, ekspor, dan pencarian registri; batas kepercayaan status sitasi hanya di sisi peladen; validasi checksum ORCID Mod 11-2; validasi ketat ID dokumen/aset, status, dan `Host`; sanitasi nama berkas arsip; serta header keamanan (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
- **Rendering Aman & Pengiriman Berkas:** Tata letak terstruktur dirender murni melalui elemen React (tanpa injeksi HTML mentah), membuang tag `<script>`/`<style>`/`<svg>`, menolak skema tautan berbahaya (`javascript:`, `data:`), mencegah ekspansi entitas/DTD XML, membatasi gambar pada format raster aman (`png`, `jpeg`, `webp`, `gif`) dengan batas ukuran/jumlah serta CSP `default-src 'none'`, dan mengirim berkas HTML/XML/DOCX sebagai lampiran *sandbox* (pratinjau langsung hanya untuk PDF).
- **Perlindungan SSRF pada Verifikator OJS/OAI-PMH:** Memvalidasi protokol/port URL, memeriksa hasil resolusi DNS di setiap *redirect*, memblokir IP privat/loopback/metadata (IPv4 & IPv6), membatasi ukuran respons (1,5 MB), dan menerapkan *timeout*.

---

### Arsitektur & Tumpukan Teknologi

- **Antarmuka (*Frontend*):** React 19, TypeScript, Tailwind CSS v4 (`@custom-variant dark`), Lucide Icons (tipografi `Outfit`, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Peladen (*Backend*):** Node.js (v22+) + Express (`server.ts`)
- **Basis Data (*Storage*):** `node:sqlite` (`DatabaseSync`) bawaan Node 22 dalam **mode WAL** dan **FTS5** (`saksia.db`)
- **Kriptografi:** `node:crypto` bawaan Node (**SHA-256** + **Ed25519**)
- **Ekstraksi & Pengemasan:** `unpdf` (PDF), `jszip` (DOCX & ekspor RO-Crate `.zip`), `qrcode` (stempel QR PNG data URL), `@google/genai` (opsional)
- **Konektor Registri Terbuka (Tanpa Kunci API):** Crossref API, OpenAlex API (karya & jurnal Indonesia), arXiv API, DOAJ API, ORCID Public API v3.0, ROR API v2

---

### Cara Menjalankan Secara Lokal

#### Prasyarat
- **Node.js versi 22.14 atau lebih baru** (untuk dukungan bawaan `node:sqlite` dan eksekusi TypeScript)
- **npm**

#### Langkah Instalasi

1. **Pasang dependensi:**
   ```bash
   npm install
   ```

2. **Konfigurasi variabel lingkungan (opsional):**
   Salin `.env.example` menjadi `.env` jika dijalankan di luar lingkungan AI Studio:
   ```env
   GEMINI_API_KEY="KUNCI_API_GEMINI_ANDA"   # Hanya diperlukan jika memakai mode AI-Assisted
   APP_URL="http://localhost:3000"          # URL dasar untuk QR code & tautan RO-Crate

   # Konektor API institusional Kemdiktisaintek / BIMA / LLDIKTI opsional (atau via sidecar/)
   SINTA_API_URL=""
   SINTA_API_TOKEN=""
   ARJUNA_API_URL=""
   ARJUNA_API_TOKEN=""
   GARUDA_API_URL=""
   GARUDA_API_TOKEN=""
   ```

   **Cara kerja kunci API di Saksia:**
   - **Pemeriksaan silang sitasi, jurnal, dan OJS tidak memerlukan kunci API.** Peladen langsung menghubungi Crossref (dengan header `User-Agent: Saksia/1.0 (mailto:provenance@saksia.org)`), OpenAlex, arXiv, DOAJ, serta endpoint publik OJS/OAI-PMH.
   - **Pencarian ORCID dan ROR tidak memerlukan kunci API.** Keduanya menggunakan endpoint terbuka ORCID Public API v3.0 dan ROR API v2.
   - **`GEMINI_API_KEY` bersifat opsional.** Kunci ini dibaca di sisi peladen dari `process.env.GEMINI_API_KEY` dan hanya dipakai jika Anda memilih mode ekstraksi **AI-Assisted** saat mengunggah dokumen. Mode parsing lokal, audit sitasi, tanda tangan Ed25519, dan ekspor RO-Crate `.zip` berjalan penuh tanpa kunci tersebut.
   - **Token SINTA / ARJUNA / GARUDA bersifat opsional.** Bila dikosongkan, Saksia memakai pemeriksaan langsung OpenAlex/DOAJ khusus Indonesia dan tautan resmi portal Kemdiktisaintek. Bila diisi, Saksia otomatis menghubungi endpoint resmi Anda (lihat `sidecar/README.md`).

3. **Jalankan mode pengembangan (port 3000):**
   ```bash
   npm run dev
   ```

4. **Pemeriksaan tipe, kompilasi, dan mode produksi:**
   ```bash
   npm run lint
   npm run build
   NODE_ENV=production npm start
   ```

---

### Kepatuhan Standar & Regulasi Indonesia

- **UU PDP (UU No. 27 Tahun 2022):** Mendukung pemrosesan *on-premise* sepenuhnya tanpa LLM eksternal serta penyaringan PII otomatis sebelum pemanggilan API eksternal.
- **SINTA / ARJUNA & Pedoman DIKTI / BRIN:** Menghasilkan teks pengungkapan penggunaan AI berbahasa Indonesia dan Inggris yang siap ditempel ke naskah jurnal atau repositori institusi.
- **Dewan Pers & Jurnalisme Terverifikasi:** Menyediakan *Trust & Status Widget* yang dapat disematkan di portal web dan terus diperbarui secara langsung apabila artikel dikoreksi atau ditarik.
- **Ekosistem Jurnal Indonesia (SINTA, ARJUNA, GARUDA, OJS/OAI-PMH):** Integrasi langsung OpenAlex (`ID`) dan DOAJ tanpa kunci API, verifikator **OJS 3.x / OAI-PMH v2.0** untuk kesiapan panen GARUDA, tautan resmi portal Kemdiktisaintek, template sidecar institusional (`sidecar/`), serta server **MCP** (`mcp/`) untuk alur kerja reviewer.
- **ISO 15489 / 23081 (Kearsipan):** Mengekspor paket arsip mandiri RO-Crate lengkap dengan bukti tanda tangan digital dan laporan audit HTML.

---

### Pengelola

Dikelola oleh **Adnuri Mohamidi** (`abahgnu@gmail.com`). Lihat halaman **Tentang** (*About*) di dalam aplikasi untuk informasi platform dan rujukan standar terbuka.
