import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { denyRedirect, issueCode, parseAuthorize, SCOPE_WRITE } from "@/lib/mcp/oauth"
import { mayUseApp, oauthConfig } from "@/lib/mcp/server-deps"

type Search = Promise<Record<string, string | string[] | undefined>>

const flat = (q: Record<string, string | string[] | undefined>) =>
  Object.fromEntries(Object.entries(q).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))

/** Approves an MCP client (e.g. Claude) to use your family tree. */
export default async function AuthorizePage({ searchParams }: { searchParams: Search }) {
  const q = flat(await searchParams)
  const query = new URLSearchParams(q as Record<string, string>).toString()
  const parsed = parseAuthorize(oauthConfig(), q)
  if ("error" in parsed) {
    if (parsed.redirect) redirect(parsed.redirect)
    return <Message title="Can't connect" text={parsed.error} />
  }
  const session = await auth()
  if (!session?.user?.id)
    redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`)
  if (!(await mayUseApp(session.user.email)))
    return <Message title="Not allowed" text="This Google account can't use this family tree." />

  const req = parsed.ok
  const wantsWrite = req.scopes.includes(SCOPE_WRITE)

  async function decide(formData: FormData) {
    "use server"
    const session = await auth()
    const again = parseAuthorize(oauthConfig(), Object.fromEntries(new URLSearchParams(String(formData.get("q")))))
    if (!session?.user?.id || "error" in again || !(await mayUseApp(session.user.email)))
      redirect("/oauth/authorize?" + String(formData.get("q")))
    const choice = String(formData.get("choice"))
    if (choice === "deny") redirect(denyRedirect(again.ok))
    redirect(issueCode(oauthConfig(), again.ok, session.user.id, choice === "write"))
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form action={decide} className="bg-white rounded-2xl shadow-md p-8 w-full max-w-sm flex flex-col gap-4">
        <input type="hidden" name="q" value={query} />
        <h1 className="text-xl font-bold text-gray-900">Connect {req.clientName || "an app"}?</h1>
        <p className="text-sm text-gray-600">
          It will be able to read your family trees as {session.user.email}: names, dates, notes and how
          people are related.
          {wantsWrite && " If you allow editing, it can also add, change, link and remove people."}
        </p>
        <p className="text-xs text-gray-400 break-all">Returns to {new URL(req.redirectUri).origin}</p>
        {wantsWrite && (
          <button
            name="choice"
            value="write"
            className="rounded-lg bg-blue-600 text-white text-sm font-medium py-2 hover:bg-blue-700"
          >
            Allow reading and editing
          </button>
        )}
        <button
          name="choice"
          value="read"
          className={
            wantsWrite
              ? "rounded-lg border border-gray-300 text-sm font-medium py-2 text-gray-700 hover:bg-gray-50"
              : "rounded-lg bg-blue-600 text-white text-sm font-medium py-2 hover:bg-blue-700"
          }
        >
          Allow reading only
        </button>
        <button name="choice" value="deny" className="text-sm text-gray-500 hover:text-red-600">
          Don&apos;t allow
        </button>
      </form>
    </div>
  )
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white rounded-2xl shadow-md p-8 w-full max-w-sm">
        <h1 className="text-xl font-bold text-gray-900 mb-2">{title}</h1>
        <p className="text-sm text-gray-600">{text}</p>
      </div>
    </div>
  )
}
