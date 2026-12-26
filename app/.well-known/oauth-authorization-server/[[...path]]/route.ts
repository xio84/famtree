import { authorizationServerMetadata } from "@/lib/mcp/oauth"
import { oauthConfig } from "@/lib/mcp/server-deps"

export function GET() {
  return Response.json(authorizationServerMetadata(oauthConfig()))
}

// Read the public URL at request time, not at build time.
export const dynamic = "force-dynamic"
