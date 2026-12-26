import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { FamilyService } from "@/lib/family/service"
import type { FamilyStore } from "@/lib/family/store"
import { SCOPE_READ, SCOPE_WRITE, unauthorized, verifyBearer, type Caller, type OAuthConfig } from "./oauth"
import { buildFamilyServer } from "./tools"

export interface McpDeps {
  cfg: OAuthConfig
  store: FamilyStore
  /** The famtree user a valid token acts as, or null if they no longer may sign in. */
  resolveUser: (caller: Caller) => Promise<string | null>
}

/**
 * Stateless Streamable HTTP MCP endpoint: every request must carry a bearer
 * token; a fresh MCP server scoped to that user answers it.
 */
export async function handleMcp(req: Request, deps: McpDeps): Promise<Response> {
  const caller = verifyBearer(deps.cfg, req.headers.get("authorization"))
  if (!caller || !caller.scopes.includes(SCOPE_READ)) return unauthorized(deps.cfg)
  const userId = await deps.resolveUser(caller)
  if (!userId) return unauthorized(deps.cfg)

  if (req.method !== "POST")
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null },
      { status: 405, headers: { Allow: "POST" } }
    )

  const server = buildFamilyServer(new FamilyService(deps.store, userId), {
    canWrite: caller.scopes.includes(SCOPE_WRITE),
  })
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    return await transport.handleRequest(req)
  } finally {
    // JSON responses are complete once returned.
    void transport.close().catch(() => {})
    void server.close().catch(() => {})
  }
}
