/**
 * Saksia Model Context Protocol (MCP) Server (stdio JSON-RPC 2.0)
 * ----------------------------------------------------------------
 * Zero-dependency MCP server exposing Saksia's live verification,
 * Indonesian journal lookup, OJS/OAI-PMH audit, and Ed25519 signature
 * endpoints to MCP-compatible AI editors and reviewer workflows.
 *
 * Environment:
 *   SAKSIA_BASE_URL  (default: http://localhost:3000)
 *
 * Run:
 *   npx tsx mcp/server.ts
 */

import readline from 'node:readline';

const BASE_URL = (process.env.SAKSIA_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const PROTOCOL_VERSION = '2024-11-05';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'saksia_lookup_indonesia_journal',
    description:
      'Lookup an Indonesian journal or article via live OpenAlex, DOAJ, configured SINTA/ARJUNA/GARUDA institutional APIs, and official Kemdiktisaintek portal deep-links.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Journal or article title search query.' },
        issn: { type: 'string', description: 'ISSN or e-ISSN (e.g., 2502-471X).' },
        doi: { type: 'string', description: 'Article DOI (e.g., 10.1038/sdata.2016.18).' },
        idOnly: { type: 'boolean', description: 'Limit OpenAlex/DOAJ matches to Indonesia (country_code: ID).' },
      },
    },
  },
  {
    name: 'saksia_verify_ojs_endpoint',
    description:
      'Verify an Indonesian OJS 3.x journal URL, article URL, or /oai endpoint for GARUDA OAI-PMH v2.0 harvesting readiness and citation_* metadata tags.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public OJS journal, article, or OAI-PMH URL.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'saksia_check_document_indonesia',
    description:
      'Run a live Indonesian journal ecosystem cross-check on all verified cited journals of a Saksia manuscript.',
    inputSchema: {
      type: 'object',
      properties: {
        docId: { type: 'string', description: 'Saksia document identifier (e.g., doc_abc123).' },
      },
      required: ['docId'],
    },
  },
  {
    name: 'saksia_get_document_pds',
    description:
      'Fetch the 4-layer Provenance Density Score (PDS) breakdown and current signature state for a Saksia manuscript.',
    inputSchema: {
      type: 'object',
      properties: {
        docId: { type: 'string', description: 'Saksia document identifier.' },
      },
      required: ['docId'],
    },
  },
  {
    name: 'saksia_verify_document_signature',
    description:
      'Verify the Ed25519 manifest signature, SHA-256 content digest, and provenance snapshot hash of a Saksia manuscript.',
    inputSchema: {
      type: 'object',
      properties: {
        docId: { type: 'string', description: 'Saksia document identifier.' },
      },
      required: ['docId'],
    },
  },
];

async function callSaksia(path: string, init?: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {
      // keep raw text
    }
    if (!res.ok) {
      const msg =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function assertDocId(raw: unknown): string {
  const docId = typeof raw === 'string' ? raw.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(docId)) {
    throw new Error('Invalid docId format.');
  }
  return docId;
}

async function handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'saksia_lookup_indonesia_journal': {
      const params = new URLSearchParams();
      if (typeof args.q === 'string' && args.q.trim()) params.set('q', args.q.trim());
      if (typeof args.issn === 'string' && args.issn.trim()) params.set('issn', args.issn.trim());
      if (typeof args.doi === 'string' && args.doi.trim()) params.set('doi', args.doi.trim());
      if (args.idOnly === true) params.set('idOnly', 'true');
      if ([...params.keys()].length === 0) {
        throw new Error('Provide at least one parameter: q, issn, or doi.');
      }
      return callSaksia(`/api/indonesia/lookup?${params.toString()}`);
    }
    case 'saksia_verify_ojs_endpoint': {
      const url = typeof args.url === 'string' ? args.url.trim() : '';
      if (!url) throw new Error('url is required.');
      return callSaksia('/api/indonesia/verify-ojs', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
    }
    case 'saksia_check_document_indonesia': {
      const docId = assertDocId(args.docId);
      return callSaksia(`/api/documents/${encodeURIComponent(docId)}/check-indonesia`, {
        method: 'POST',
      });
    }
    case 'saksia_get_document_pds': {
      const docId = assertDocId(args.docId);
      return callSaksia(`/api/documents/${encodeURIComponent(docId)}/pds`);
    }
    case 'saksia_verify_document_signature': {
      const docId = assertDocId(args.docId);
      return callSaksia(`/api/documents/${encodeURIComponent(docId)}/verify-signature`);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function writeResponse(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function handleRequest(msg: JsonRpcRequest): Promise<void> {
  const { id, method, params } = msg;

  // Notifications carry no id and expect no reply
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      writeResponse({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'saksia-provenance-mcp',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      writeResponse({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      writeResponse({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = typeof params?.name === 'string' ? params.name : '';
      const toolArgs =
        params?.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};
      try {
        const result = await handleToolCall(toolName, toolArgs);
        writeResponse({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
        });
      } catch (err) {
        writeResponse({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: err instanceof Error ? err.message : 'Tool execution failed.',
              },
            ],
          },
        });
      }
      return;
    }

    writeResponse({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    writeResponse({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : 'Internal server error',
      },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed) as JsonRpcRequest;
    void handleRequest(parsed);
  } catch {
    writeResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
  }
});
