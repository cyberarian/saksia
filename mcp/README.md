# Saksia MCP Server

A zero-dependency Model Context Protocol (MCP) server over stdio exposing Saksia's live Indonesian journal verification, OJS/OAI-PMH checks, Provenance Density Score (PDS) breakdown, and Ed25519 signature verification tools to MCP-compatible editors and reviewer workflows.

## Exposed Tools

| Tool | Purpose |
| :--- | :--- |
| `saksia_lookup_indonesia_journal` | Query OpenAlex, DOAJ, configured SINTA/ARJUNA/GARUDA institutional APIs, and official portal deep-links |
| `saksia_verify_ojs_endpoint` | Verify an Indonesian OJS 3.x journal, article, or `/oai` endpoint for GARUDA OAI-PMH v2.0 readiness |
| `saksia_check_document_indonesia` | Cross-check all verified cited journals of a Saksia manuscript |
| `saksia_get_document_pds` | Retrieve the 4-layer PDS breakdown and current signature state |
| `saksia_verify_document_signature` | Verify Ed25519 manifest signature, SHA-256 content digest, and provenance snapshot hash |

## MCP Client Configuration

Point `SAKSIA_BASE_URL` at your running Saksia instance (defaults to `http://localhost:3000`):

```json
{
  "mcpServers": {
    "saksia": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "env": {
        "SAKSIA_BASE_URL": "http://localhost:3000"
      }
    }
  }
}
```
