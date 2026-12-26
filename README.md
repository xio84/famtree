# famtree

A private family tree: Next.js, Postgres (Prisma), Google sign-in with an
allowlist, photos on S3-compatible storage.

## What it does

- **Tree view** laid out automatically: generations on rows, spouses side by
  side (someone with two spouses sits between them), children under their
  parents, siblings oldest to youngest. In-law families are placed beside the
  marriage. **Lines never cross**: every line is checked before it's drawn, and
  a link that can't be drawn cleanly shows as a small badge on the person
  ("Child of …", "Also married to …") that jumps to them.
- **Editing relationships** from the person panel: link someone already in
  the tree as their parent, child, spouse or sibling, add a new relative in
  one step, or remove a link. Impossible links are refused (a third parent,
  someone becoming their own ancestor). Making two people siblings gives them
  the same parents. You can also drag between the dots on the tree.
- **How you're related**, once you mark yourself with "This is me": English
  and Indonesian names (Pakde/Bude, Om/Tante, Kakak/Adik, Sepupu, Keponakan,
  Cucu, Mertua, Menantu, Ipar, Besan, tiri…) plus the chain, e.g.
  "your mother's older sister / kakak perempuan ibu".
- **MCP server** at `/api/mcp` so Claude can look people up, explain
  relationships and edit the tree. See [docs/MCP.md](docs/MCP.md).

## Develop

```bash
npm install
npx prisma migrate deploy   # needs DATABASE_URL
npm run dev
npm test                    # kinship, editing rules, layout, MCP
npm run lint
```

Code map: `lib/family/` holds the family logic (graph, kinship, validation,
service, layout); API routes and the MCP tools both go through
`lib/family/service.ts`.
