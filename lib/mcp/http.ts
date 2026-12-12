// HTTP layer of the MCP endpoint (Streamable HTTP, stateless JSON mode).
// Two entry points share it:
//   POST /api/mcp          key in `Authorization: Bearer` / `X-API-Key` (Claude Code, API clients)
//   POST /api/mcp/{key}    key in the URL path (claude.ai custom connectors, which can't send headers)
//
// The key decides the scope (see mcpScope): CRM_API_KEY reads and records
// payments, MCP_WRITE_KEY can also create and edit invoices.

import { NextResponse } from "next/server";

import { keyFromHeaders, mcpScope } from "@/lib/api/core";
import { handleMcpPayload } from "@/lib/mcp/server";

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** Largest accepted request body. A 100-line invoice is well under this. */
const MAX_BODY_BYTES = 512 * 1024;

function rpcError(status: number, code: number, message: string) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code, message } },
    { status, headers: HEADERS },
  );
}

function keyFromPath(pathKey: string): string {
  try {
    return decodeURIComponent(pathKey).trim();
  } catch {
    return ""; // malformed escape → treated as a wrong key
  }
}

export async function mcpPost(req: Request, pathKey?: string): Promise<NextResponse> {
  const scope = mcpScope(pathKey !== undefined ? keyFromPath(pathKey) : keyFromHeaders(req));
  if (scope === "disabled") return rpcError(503, -32000, "MCP disabled: no API key is set on the server.");
  if (scope === "invalid") return rpcError(401, -32001, "Invalid or missing API key.");

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return rpcError(413, -32600, "Request too large");
  }
  let payload: unknown;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return rpcError(413, -32600, "Request too large");
    payload = JSON.parse(raw);
  } catch {
    return rpcError(400, -32700, "Parse error");
  }
  const body = await handleMcpPayload(payload, scope);
  if (body === null) return new NextResponse(null, { status: 202, headers: HEADERS });
  return NextResponse.json(body, { headers: HEADERS });
}

/** No server-initiated stream in stateless mode. */
export function mcpMethodNotAllowed(): NextResponse {
  return new NextResponse(null, { status: 405, headers: { ...HEADERS, Allow: "POST" } });
}
