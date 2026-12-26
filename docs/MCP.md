# famtree MCP server

The app serves an MCP server at **`/api/mcp`** (Streamable HTTP, stateless), so
Claude can read and edit your family tree and answer questions like "how is
Tante Rini related to me?".

It runs inside the normal app container. There is nothing extra to deploy
beyond the app itself; the database migration in this branch
(`20261226000000_self_and_nickname`) runs on start like the others.

## Tools

| Tool | Needs | What it does |
|---|---|---|
| `list_trees` | read | Your trees, with who "me" is in each |
| `find_people` | read | Search by name or nickname (accents ignored); each hit says how they're related to you |
| `get_person` | read | Dates, nickname, notes, parents, spouses, children, siblings, relation to you |
| `how_related` | read | How someone is related to you (or to anyone): English + Indonesian name and the chain of links, e.g. *"Rini is your Aunt (Bude): your mother's older sister."* |
| `list_relatives` | read | Everyone connected to a person, closest first |
| `add_person` | write | Add someone, optionally linked in one step (`relative_of: "me", as: "child"`) |
| `update_person` | write | Change name, nickname, gender, dates, notes |
| `link_people` | write | Make someone a parent, child, spouse or sibling of someone else (validated: no third parent, nobody becomes their own ancestor) |
| `unlink_people` | write | Remove a direct parent/child or marriage link |
| `remove_person` | write | Archive a person |
| `set_me` | write | Mark which person is you |

People can be named by id, full name, nickname, or `me`. When a name matches
several people, the tool lists them instead of guessing.

## Sign-in

Every call needs a bearer token. There are two ways to get one.

### Claude (custom connector, OAuth)

1. In Claude, add a custom connector with the URL `https://<your famtree host>/api/mcp`.
2. Claude opens famtree's approval page. Sign in with Google as usual (same
   allowlist as the app), then pick **Allow reading and editing** or
   **Allow reading only**. The editing tools only exist on a read-and-edit
   connection.

Tokens are signed with `MCP_SIGNING_SECRET` (falls back to `AUTH_SECRET`):
access tokens last an hour, refresh tokens 30 days. Changing the secret signs
every connector out. Someone removed from the allowlist loses access on their
next call.

Your reverse proxy must pass `/.well-known/oauth-protected-resource/...` and
`/.well-known/oauth-authorization-server` through to the app.

### Claude Code or scripts (fixed token)

Set `MCP_STATIC_TOKEN` (32+ random characters) and `MCP_STATIC_TOKEN_EMAIL`
(the Google email of the tree's owner). It's read-only unless
`MCP_STATIC_TOKEN_WRITE=true`.

```bash
claude mcp add --transport http famtree https://<your famtree host>/api/mcp \
  --header "Authorization: Bearer <MCP_STATIC_TOKEN>"
```

## Settings

| Variable | Default | |
|---|---|---|
| `MCP_SIGNING_SECRET` | `AUTH_SECRET` | 32+ characters; signs OAuth codes and tokens |
| `MCP_PUBLIC_URL` | `AUTH_URL` | Public origin, e.g. `https://famtree.example.com` |
| `MCP_ALLOWED_REDIRECT_URIS` | Claude's callbacks + `http://localhost/callback` | Comma-separated; loopback entries accept any port |
| `MCP_ACCESS_TOKEN_TTL_SECONDS` | `3600` | |
| `MCP_REFRESH_TOKEN_TTL_SECONDS` | `2592000` | 30 days |
| `MCP_STATIC_TOKEN`, `MCP_STATIC_TOKEN_EMAIL`, `MCP_STATIC_TOKEN_WRITE` | off | Fixed token, see above |

## Code

- `lib/mcp/tools.ts`: the tools, on top of `lib/family/service.ts` (the same
  service the web app's API routes use, so the rules are identical)
- `lib/mcp/oauth.ts`: stateless OAuth 2.1 (dynamic registration, PKCE S256,
  signed codes and tokens)
- `lib/mcp/handler.ts`, `app/api/mcp/route.ts`: the HTTP endpoint
- `app/oauth/authorize/page.tsx`: the approval page
- Tests: `test/mcp.test.ts` (`npm test`)
