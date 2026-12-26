import crypto from "node:crypto"

/*
 * A small, stateless OAuth 2.1 server so Claude can connect to the famtree
 * MCP endpoint as a custom connector:
 *  - Claude registers itself (dynamic client registration); the client id is
 *    a signed record of its redirect URIs, so nothing is stored.
 *  - The person approves access on /oauth/authorize while signed in to
 *    famtree with Google, so the token acts as that famtree user.
 *  - Authorization codes and tokens are HMAC-signed with MCP_SIGNING_SECRET
 *    (or AUTH_SECRET). Change it to sign every connector out.
 *  - Two scopes: famtree.read, and famtree.write for the editing tools.
 */

export const SCOPE_READ = "famtree.read"
export const SCOPE_WRITE = "famtree.write"
export const SCOPES = [SCOPE_READ, SCOPE_WRITE] as const

const DEFAULT_REDIRECTS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "http://localhost/callback",
  "http://127.0.0.1/callback",
]

export interface OAuthConfig {
  secret: string
  /** Public origin of the app, e.g. https://famtree.example.com */
  issuer: string
  redirectAllow: string[]
  accessTtl: number
  refreshTtl: number
  /** Optional fixed token for Claude Code and scripts. */
  staticToken?: { token: string; email: string; scopes: string[] }
}

export function loadOAuthConfig(env: Record<string, string | undefined> = process.env): OAuthConfig {
  const secret = env.MCP_SIGNING_SECRET || env.AUTH_SECRET || ""
  if (secret.length < 32) throw new Error("Set MCP_SIGNING_SECRET (or AUTH_SECRET), at least 32 characters")
  const issuer = (env.MCP_PUBLIC_URL || env.AUTH_URL || "").replace(/\/+$/, "")
  if (!/^https?:\/\//.test(issuer)) throw new Error("Set MCP_PUBLIC_URL (or AUTH_URL) to the app's public URL")
  // Tokens travel in headers: anything but a loopback test needs HTTPS.
  const origin = new URL(issuer)
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
    throw new Error("MCP_PUBLIC_URL (or AUTH_URL) must be an https:// address for the MCP server")
  const token = env.MCP_STATIC_TOKEN?.trim()
  if (token && token.length < 32) throw new Error("MCP_STATIC_TOKEN must be at least 32 characters")
  return {
    secret,
    issuer: new URL(issuer).origin,
    redirectAllow: (env.MCP_ALLOWED_REDIRECT_URIS || DEFAULT_REDIRECTS.join(","))
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    accessTtl: Number(env.MCP_ACCESS_TOKEN_TTL_SECONDS) || 3600,
    refreshTtl: Number(env.MCP_REFRESH_TOKEN_TTL_SECONDS) || 30 * 24 * 3600,
    staticToken:
      token && env.MCP_STATIC_TOKEN_EMAIL
        ? {
            token,
            email: env.MCP_STATIC_TOKEN_EMAIL.toLowerCase(),
            scopes: ["true", "1", "yes"].includes((env.MCP_STATIC_TOKEN_WRITE || "").toLowerCase())
              ? [SCOPE_READ, SCOPE_WRITE]
              : [SCOPE_READ],
          }
        : undefined,
  }
}

export const mcpUrl = (cfg: OAuthConfig) => `${cfg.issuer}/api/mcp`

const now = () => Math.floor(Date.now() / 1000)
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url")

type Kind = "client" | "code" | "access" | "refresh"

export class Signer {
  private key: Buffer
  constructor(secret: string) {
    this.key = crypto.createHash("sha256").update(`famtree-mcp:${secret}`).digest()
  }
  sign(kind: Kind, payload: Record<string, unknown>, ttl?: number): string {
    const body = b64(JSON.stringify({ ...payload, t: kind, ...(ttl ? { exp: now() + ttl } : {}) }))
    return `${body}.${crypto.createHmac("sha256", this.key).update(body).digest("base64url")}`
  }
  verify<T>(kind: Kind, token: string | null | undefined): (T & { exp?: number }) | null {
    const [body, mac] = String(token ?? "").split(".")
    if (!body || !mac) return null
    const want = crypto.createHmac("sha256", this.key).update(body).digest()
    const got = Buffer.from(mac, "base64url")
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null
    try {
      const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
      if (p.t !== kind) return null
      if (typeof p.exp === "number" && p.exp < now()) return null
      return p
    } catch {
      return null
    }
  }
}

export function redirectAllowed(cfg: OAuthConfig, uri: string): boolean {
  let u: URL
  try {
    u = new URL(uri)
  } catch {
    return false
  }
  return cfg.redirectAllow.some((allowed) => {
    const a = new URL(allowed)
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(a.hostname)
    if (loopback) // native apps pick their own port (RFC 8252)
      return u.protocol === a.protocol && u.hostname === a.hostname && u.pathname === a.pathname && !u.search
    return u.href === a.href
  })
}

export interface ClientRecord {
  redirect_uris: string[]
  client_name?: string
}

/** Dynamic client registration (RFC 7591). Returns the response body or an error. */
export function registerClient(cfg: OAuthConfig, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : []
  if (uris.length === 0 || !uris.every((u) => redirectAllowed(cfg, u)))
    return { error: "invalid_redirect_uri", error_description: "redirect_uris are not allowed on this server" }
  const name = typeof b.client_name === "string" ? b.client_name.slice(0, 100) : undefined
  const clientId = new Signer(cfg.secret).sign("client", { redirect_uris: uris, client_name: name })
  return {
    client_id: clientId,
    client_id_issued_at: now(),
    redirect_uris: uris,
    client_name: name,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  }
}

export interface AuthorizeRequest {
  clientId: string
  clientName?: string
  redirectUri: string
  state?: string
  codeChallenge: string
  scopes: string[]
  resource?: string
}

/** Checks the query of an /oauth/authorize request. */
export function parseAuthorize(
  cfg: OAuthConfig,
  q: Record<string, string | undefined>
): { ok: AuthorizeRequest } | { error: string; redirect?: string } {
  const client = new Signer(cfg.secret).verify<ClientRecord>("client", q.client_id)
  if (!client) return { error: "Unknown client. Remove the connector and add it again." }
  const redirectUri = q.redirect_uri ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0] : "")
  if (!client.redirect_uris.includes(redirectUri) || !redirectAllowed(cfg, redirectUri))
    return { error: "This redirect address isn't allowed." }
  const back = (error: string) => {
    const u = new URL(redirectUri)
    u.searchParams.set("error", error)
    if (q.state) u.searchParams.set("state", q.state)
    return { error, redirect: u.href }
  }
  if (q.response_type !== "code") return back("unsupported_response_type")
  if (!q.code_challenge || q.code_challenge_method !== "S256") return back("invalid_request")
  if (q.resource && q.resource.replace(/\/+$/, "") !== mcpUrl(cfg)) return back("invalid_target")
  const asked = (q.scope ?? `${SCOPE_READ} ${SCOPE_WRITE}`).split(/\s+/).filter(Boolean)
  const scopes = asked.filter((s): s is string => (SCOPES as readonly string[]).includes(s))
  if (!scopes.includes(SCOPE_READ)) scopes.unshift(SCOPE_READ)
  return {
    ok: {
      clientId: q.client_id!,
      clientName: client.client_name,
      redirectUri,
      state: q.state,
      codeChallenge: q.code_challenge,
      scopes,
      resource: q.resource,
    },
  }
}

const CODE_TTL = 300

/**
 * Codes already exchanged, so each works once. Kept in memory: enough for the
 * single app container; a restart forgets them, but they expire in 5 minutes.
 */
const usedCodes = new Map<string, number>()
function claimCode(jti: string | undefined, exp: number | undefined) {
  const t = now()
  for (const [k, e] of usedCodes) if (e < t) usedCodes.delete(k)
  if (!jti || usedCodes.has(jti)) return false
  usedCodes.set(jti, exp ?? t + CODE_TTL)
  return true
}

/** After the person approves: the redirect back to the client, with a code. */
export function issueCode(cfg: OAuthConfig, req: AuthorizeRequest, userId: string, allowWrite: boolean) {
  const scopes = allowWrite ? req.scopes : req.scopes.filter((s) => s !== SCOPE_WRITE)
  const code = new Signer(cfg.secret).sign(
    "code",
    { cid: req.clientId, ru: req.redirectUri, cc: req.codeChallenge, sub: userId, sc: scopes, jti: crypto.randomUUID() },
    CODE_TTL
  )
  const u = new URL(req.redirectUri)
  u.searchParams.set("code", code)
  if (req.state) u.searchParams.set("state", req.state)
  return u.href
}

export function denyRedirect(req: AuthorizeRequest) {
  const u = new URL(req.redirectUri)
  u.searchParams.set("error", "access_denied")
  if (req.state) u.searchParams.set("state", req.state)
  return u.href
}

type TokenResult =
  | { status: 200; body: Record<string, unknown> }
  | { status: 400 | 401; body: { error: string; error_description?: string } }

/** The token endpoint: exchanges a code (with PKCE) or a refresh token. */
export function exchangeToken(cfg: OAuthConfig, form: URLSearchParams): TokenResult {
  const signer = new Signer(cfg.secret)
  const bad = (error: string, error_description?: string): TokenResult => ({
    status: 400,
    body: { error, error_description },
  })
  const grant = form.get("grant_type")
  let sub: string
  let scopes: string[]
  let clientId: string
  if (grant === "authorization_code") {
    const code = signer.verify<{ cid: string; ru: string; cc: string; sub: string; sc: string[]; jti: string }>(
      "code",
      form.get("code")
    )
    if (!code) return bad("invalid_grant", "The code is invalid or expired.")
    if (form.get("client_id") && form.get("client_id") !== code.cid) return bad("invalid_grant")
    if (form.get("redirect_uri") && form.get("redirect_uri") !== code.ru) return bad("invalid_grant")
    const verifier = form.get("code_verifier") ?? ""
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url")
    if (!verifier || challenge !== code.cc) return bad("invalid_grant", "PKCE check failed.")
    if (!claimCode(code.jti, code.exp)) return bad("invalid_grant", "The code was already used.")
    ;({ sub, sc: scopes, cid: clientId } = code)
  } else if (grant === "refresh_token") {
    const rt = signer.verify<{ sub: string; sc: string[]; cid: string }>("refresh", form.get("refresh_token"))
    if (!rt) return bad("invalid_grant", "The refresh token is invalid or expired.")
    if (form.get("client_id") && form.get("client_id") !== rt.cid) return bad("invalid_grant")
    const asked = form.get("scope")?.split(/\s+/).filter(Boolean)
    ;({ sub, cid: clientId } = rt)
    scopes = asked ? rt.sc.filter((s) => asked.includes(s)) : rt.sc
  } else return bad("unsupported_grant_type")

  return {
    status: 200,
    body: {
      access_token: signer.sign("access", { sub, sc: scopes, aud: mcpUrl(cfg) }, cfg.accessTtl),
      token_type: "Bearer",
      expires_in: cfg.accessTtl,
      refresh_token: signer.sign("refresh", { sub, sc: scopes, cid: clientId }, cfg.refreshTtl),
      scope: scopes.join(" "),
    },
  }
}

export interface Caller {
  userId?: string
  email?: string
  scopes: string[]
}

/** Reads the bearer token on an MCP request. */
export function verifyBearer(cfg: OAuthConfig, header: string | null): Caller | null {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "")
  if (!m) return null
  const token = m[1].trim()
  if (cfg.staticToken) {
    const a = crypto.createHash("sha256").update(token).digest()
    const b = crypto.createHash("sha256").update(cfg.staticToken.token).digest()
    if (crypto.timingSafeEqual(a, b)) return { email: cfg.staticToken.email, scopes: cfg.staticToken.scopes }
  }
  const t = new Signer(cfg.secret).verify<{ sub: string; sc: string[]; aud: string }>("access", token)
  if (!t || t.aud !== mcpUrl(cfg)) return null
  return { userId: t.sub, scopes: t.sc }
}

export function protectedResourceMetadata(cfg: OAuthConfig) {
  return {
    resource: mcpUrl(cfg),
    authorization_servers: [cfg.issuer],
    scopes_supported: [...SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Family tree",
  }
}

export function authorizationServerMetadata(cfg: OAuthConfig) {
  return {
    issuer: cfg.issuer,
    authorization_endpoint: `${cfg.issuer}/oauth/authorize`,
    token_endpoint: `${cfg.issuer}/api/oauth/token`,
    registration_endpoint: `${cfg.issuer}/api/oauth/register`,
    scopes_supported: [...SCOPES],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  }
}

export function unauthorized(cfg: OAuthConfig, error = "invalid_token") {
  return new Response(JSON.stringify({ error }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer error="${error}", resource_metadata="${cfg.issuer}/.well-known/oauth-protected-resource/api/mcp"`,
    },
  })
}
