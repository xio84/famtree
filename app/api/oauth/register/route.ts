import { registerClient } from "@/lib/mcp/oauth"
import { oauthConfig } from "@/lib/mcp/server-deps"

/** Dynamic client registration for MCP clients such as Claude. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const result = registerClient(oauthConfig(), body)
  return Response.json(result, { status: "error" in result ? 400 : 201 })
}
