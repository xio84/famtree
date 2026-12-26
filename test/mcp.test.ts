import { test } from "node:test"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { buildFamilyServer } from "@/lib/mcp/tools"
import { handleMcp } from "@/lib/mcp/handler"
import {
  exchangeToken,
  issueCode,
  loadOAuthConfig,
  parseAuthorize,
  registerClient,
  verifyBearer,
  SCOPE_READ,
  SCOPE_WRITE,
} from "@/lib/mcp/oauth"
import { FamilyService } from "@/lib/family/service"
import { sampleFamily, USER } from "./helpers"

async function connect(canWrite: boolean) {
  const f = sampleFamily()
  const server = buildFamilyServer(new FamilyService(f.store, USER), { canWrite })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: "test", version: "1" })
  await client.connect(b)
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean
      content: { type: string; text: string }[]
    }
    const text = r.content[0].text
    return { error: r.isError ? text : null, data: r.isError ? null : JSON.parse(text) }
  }
  return { f, client, call }
}

test("read-only connection lists only read tools", async () => {
  const { client } = await connect(false)
  const names = (await client.listTools()).tools.map((t) => t.name).sort()
  assert.deepEqual(names, ["find_people", "get_person", "how_related", "list_relatives", "list_trees"])
})

test("how_related answers in English and Indonesian with the chain", async () => {
  const { call } = await connect(false)
  const r = await call("how_related", { person: "tante" })
  assert.equal(r.data.kinship.en, "Aunt")
  assert.equal(r.data.kinship.id, "Bude")
  assert.equal(r.data.sentence, "Tante is your Aunt (Bude): your mother's older sister.")
  const r2 = await call("how_related", { person: "mertuaP", from: "ipar" })
  assert.equal(r2.data.kinship.en, "Mother")
  assert.match(r2.data.sentence, /Ipar's Mother/)
})

test("find, get and list relatives", async () => {
  const { call } = await connect(false)
  const trees = await call("list_trees")
  assert.equal(trees.data[0].me.name, "Me")
  const found = await call("find_people", { query: "sepupu" })
  assert.equal(found.data.total, 2)
  assert.ok(found.data.people.every((p: { relationToMe: { en: string } }) => p.relationToMe.en === "Cousin"))
  const p = await call("get_person", { person: "me" })
  assert.equal(p.data.isSelf, true)
  assert.deepEqual(p.data.parents.map((x: { name: string }) => x.name).sort(), ["Ani", "Budi"])
  const rel = await call("list_relatives")
  assert.equal(rel.data[0].path.split("'s").length, 1) // closest first
  assert.ok(rel.data.some((x: { en: string; id_term: string }) => x.en === "Father-in-law" && x.id_term === "Ayah mertua"))
})

test("ambiguous or unknown names come back as plain errors", async () => {
  const { call } = await connect(false)
  const r = await call("get_person", { person: "nenek" })
  assert.match(r.error!, /matches 2 people/)
  const r2 = await call("how_related", { person: "Joko" })
  assert.match(r2.error!, /No one in this tree matches/)
})

test("write tools: add as my child, link, unlink, update, set me, remove", async () => {
  const { call, f } = await connect(true)
  const added = await call("add_person", { name: "Bayi", gender: "FEMALE", birthDate: "2026-12-01", relative_of: "me", as: "child" })
  assert.equal(added.error, null)
  const how = await call("how_related", { person: "Bayi" })
  assert.equal(how.data.kinship.en, "Daughter")
  assert.equal(how.data.kinship.id, "Anak perempuan")

  const bad = await call("link_people", { person: "Bayi", kind: "child", other: "me" })
  assert.match(bad.error!, /ancestor/)

  const linked = await call("link_people", { person: "sepupu2", kind: "spouse", other: "kakak" })
  assert.equal(linked.error, null)
  assert.equal((await call("how_related", { person: "sepupu2" })).data.kinship.en, "Cousin")

  assert.equal((await call("unlink_people", { person: "sepupu2", other: "kakak" })).data.removedLinks, 1)
  const upd = await call("update_person", { person: "Bayi", nickname: "Dek Bayi" })
  assert.equal(upd.data.updated.nickname, "Dek Bayi")
  assert.equal((await call("get_person", { person: "dek bayi" })).data.name, "Bayi")
  await call("set_me", { person: "kakak" })
  assert.equal((await call("how_related", { person: "me" })).data.kinship.kind, "self") // "me" is now Kakak
  assert.equal((await call("how_related", { person: "Bayi" })).data.kinship.en, "Niece")
  await call("remove_person", { person: "Bayi" })
  assert.ok(!f.graph().people.some((p) => p.name === "Bayi"))
})

// ---------------------------------------------------------------- OAuth + HTTP

const env = {
  MCP_SIGNING_SECRET: "x".repeat(40),
  MCP_PUBLIC_URL: "https://famtree.example.com/",
  MCP_STATIC_TOKEN: "s".repeat(40),
  MCP_STATIC_TOKEN_EMAIL: "Owner@Example.com",
}

test("OAuth: register, approve, exchange with PKCE, refresh", () => {
  const cfg = loadOAuthConfig(env)
  assert.equal(cfg.issuer, "https://famtree.example.com")
  const reg = registerClient(cfg, { redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], client_name: "Claude" })
  assert.ok("client_id" in reg)
  assert.ok("error" in registerClient(cfg, { redirect_uris: ["https://evil.example/cb"] }))
  assert.ok("client_id" in registerClient(cfg, { redirect_uris: ["http://localhost:43210/callback"] }))

  const verifier = crypto.randomBytes(32).toString("base64url")
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url")
  const q = {
    client_id: (reg as { client_id: string }).client_id,
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    response_type: "code",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "abc",
    scope: `${SCOPE_READ} ${SCOPE_WRITE}`,
    resource: "https://famtree.example.com/api/mcp",
  }
  const parsed = parseAuthorize(cfg, q)
  assert.ok("ok" in parsed)
  assert.ok("error" in parseAuthorize(cfg, { ...q, redirect_uri: "https://claude.ai/other" }))
  assert.ok("error" in parseAuthorize(cfg, { ...q, code_challenge_method: "plain" }))

  // Read-only approval drops the write scope.
  const ro = new URL(issueCode(cfg, (parsed as { ok: never }).ok, "user-1", false))
  assert.equal(ro.searchParams.get("state"), "abc")
  const roTok = exchangeToken(cfg, new URLSearchParams({ grant_type: "authorization_code", code: ro.searchParams.get("code")!, code_verifier: verifier }))
  assert.equal(roTok.status, 200)
  assert.equal((roTok.body as { scope: string }).scope, SCOPE_READ)

  const url = new URL(issueCode(cfg, (parsed as { ok: never }).ok, "user-1", true))
  const code = url.searchParams.get("code")!
  const wrong = exchangeToken(cfg, new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: "nope" }))
  assert.equal(wrong.status, 400)
  const ok = exchangeToken(cfg, new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier }))
  assert.equal(ok.status, 200)
  const body = ok.body as { access_token: string; refresh_token: string; scope: string }
  assert.equal(body.scope, `${SCOPE_READ} ${SCOPE_WRITE}`)
  const caller = verifyBearer(cfg, `Bearer ${body.access_token}`)
  assert.deepEqual(caller, { userId: "user-1", scopes: [SCOPE_READ, SCOPE_WRITE] })
  assert.equal(verifyBearer(cfg, `Bearer ${body.refresh_token}`), null) // refresh token isn't an access token
  assert.equal(verifyBearer(loadOAuthConfig({ ...env, MCP_SIGNING_SECRET: "y".repeat(40) }), `Bearer ${body.access_token}`), null)

  const refreshed = exchangeToken(cfg, new URLSearchParams({ grant_type: "refresh_token", refresh_token: body.refresh_token }))
  assert.equal(refreshed.status, 200)
  assert.deepEqual(verifyBearer(cfg, `Bearer ${(refreshed.body as { access_token: string }).access_token}`)?.scopes, [SCOPE_READ, SCOPE_WRITE])

  // Static token for Claude Code: read-only unless MCP_STATIC_TOKEN_WRITE is on.
  assert.deepEqual(verifyBearer(cfg, `Bearer ${"s".repeat(40)}`), { email: "owner@example.com", scopes: [SCOPE_READ] })
  assert.deepEqual(verifyBearer(loadOAuthConfig({ ...env, MCP_STATIC_TOKEN_WRITE: "true" }), `Bearer ${"s".repeat(40)}`)?.scopes, [SCOPE_READ, SCOPE_WRITE])
})

test("HTTP endpoint: no token is 401 with metadata; read token can't edit; write token can", async () => {
  const cfg = loadOAuthConfig(env)
  const f = sampleFamily()
  const deps = { cfg, store: f.store, resolveUser: async (c: { userId?: string }) => (c.userId === USER ? USER : null) }
  const rpc = (token: string | null, method: string, params: unknown = {}) =>
    handleMcp(
      new Request("https://famtree.example.com/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      deps
    )
  const tokenFor = (scopes: string[], sub = USER) => {
    const verifier = "v".repeat(43)
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url")
    const code = new URL(
      issueCode(cfg, { clientId: "c", redirectUri: "https://claude.ai/api/mcp/auth_callback", codeChallenge: challenge, scopes }, sub, true)
    ).searchParams.get("code")!
    return (exchangeToken(cfg, new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier })).body as { access_token: string }).access_token
  }

  const none = await rpc(null, "tools/list")
  assert.equal(none.status, 401)
  assert.match(none.headers.get("www-authenticate")!, /resource_metadata="https:\/\/famtree\.example\.com\/\.well-known\/oauth-protected-resource\/api\/mcp"/)
  assert.equal((await rpc("garbage", "tools/list")).status, 401)
  assert.equal((await rpc(tokenFor([SCOPE_READ], "someone-removed"), "tools/list")).status, 401)

  const read = tokenFor([SCOPE_READ])
  const init = await rpc(read, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } })
  assert.equal(init.status, 200)
  const list = await (await rpc(read, "tools/list")).json()
  assert.ok(!list.result.tools.some((t: { name: string }) => t.name === "add_person"))
  const denied = await (await rpc(read, "tools/call", { name: "add_person", arguments: { name: "X" } })).json()
  assert.ok(denied.error || denied.result?.isError)

  const write = tokenFor([SCOPE_READ, SCOPE_WRITE])
  const added = await (await rpc(write, "tools/call", { name: "add_person", arguments: { name: "Baru", relative_of: "me", as: "sibling" } })).json()
  assert.equal(added.result.isError, undefined)
  assert.ok(f.graph().siblingsOf(f.ids.me).some((id) => f.graph().get(id)!.name === "Baru"))
})

test("security: HTTPS required, codes work once, pages can't be framed", async () => {
  assert.throws(() => loadOAuthConfig({ ...env, MCP_PUBLIC_URL: "http://famtree.example.com" }), /https/)
  assert.throws(() => loadOAuthConfig({ ...env, MCP_PUBLIC_URL: "http://203.0.113.5:7777" }), /https/)
  assert.doesNotThrow(() => loadOAuthConfig({ ...env, MCP_PUBLIC_URL: "http://localhost:3000" }))
  assert.throws(() => loadOAuthConfig({ ...env, MCP_SIGNING_SECRET: "short", AUTH_SECRET: "" }), /32/)
  assert.throws(() => loadOAuthConfig({ ...env, MCP_STATIC_TOKEN: "too-short" }), /32/)

  const cfg = loadOAuthConfig(env)
  const verifier = "w".repeat(43)
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url")
  const code = new URL(
    issueCode(cfg, { clientId: "c", redirectUri: "https://claude.ai/api/mcp/auth_callback", codeChallenge: challenge, scopes: [SCOPE_READ] }, USER, false)
  ).searchParams.get("code")!
  const form = () => new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier })
  assert.equal(exchangeToken(cfg, form()).status, 200)
  const again = exchangeToken(cfg, form())
  assert.equal(again.status, 400)
  assert.match(String((again.body as { error_description?: string }).error_description), /already used/)

  const { default: nextConfig } = await import("@/next.config")
  const rules = await nextConfig.headers!()
  const all = rules.find((r) => r.source === "/:path*")!.headers
  assert.ok(all.some((h) => h.key === "Content-Security-Policy" && h.value.includes("frame-ancestors 'none'")))
  assert.ok(all.some((h) => h.key === "X-Frame-Options" && h.value === "DENY"))
})

test("MCP: add and read partial dates", async () => {
  const { call } = await connect(true)
  await call("add_person", { name: "Zainal Abidin", gender: "MALE", birthDate: "1953", birthCirca: true, deceased: true, relative_of: "nenekB", as: "child" })
  const p = await call("get_person", { person: "Zainal" })
  assert.equal(p.data.birthDate, "1953")
  assert.equal(p.data.birthCirca, true)
  assert.equal(p.data.deceased, true)
  assert.equal(p.data.lifespan, "b. c. 1953, deceased")
  const bad = await call("update_person", { person: "Zainal", birthDate: "1953-13" })
  assert.ok(bad.error)
})
