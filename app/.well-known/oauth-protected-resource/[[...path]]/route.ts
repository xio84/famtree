import { protectedResourceMetadata } from "@/lib/mcp/oauth"
import { oauthConfig } from "@/lib/mcp/server-deps"

export function GET() {
  return Response.json(protectedResourceMetadata(oauthConfig()))
}

// Read the public URL at request time, not at build time.
export const dynamic = "force-dynamic"
