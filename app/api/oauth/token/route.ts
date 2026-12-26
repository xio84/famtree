import { exchangeToken } from "@/lib/mcp/oauth"
import { oauthConfig } from "@/lib/mcp/server-deps"

export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? ""
  const form = type.includes("application/json")
    ? new URLSearchParams(Object.entries((await req.json().catch(() => ({}))) as Record<string, string>))
    : new URLSearchParams(await req.text())
  const result = exchangeToken(oauthConfig(), form)
  return Response.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  })
}
