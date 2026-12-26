import { handleMcp } from "@/lib/mcp/handler"
import { mcpDeps } from "@/lib/mcp/server-deps"

// The family tree MCP server (Streamable HTTP). See docs/MCP.md.
const handler = (req: Request) => handleMcp(req, mcpDeps())

export const POST = handler
export const GET = handler
export const DELETE = handler
