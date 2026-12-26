import { prisma, isEmailAllowed } from "@/lib/db"
import { isAdminEmail } from "@/lib/admin"
import { prismaStore } from "@/lib/family/prisma-store"
import type { McpDeps } from "./handler"
import { loadOAuthConfig, type OAuthConfig } from "./oauth"

let cfg: OAuthConfig | undefined
/** OAuth settings from the environment, read once. Throws if misconfigured. */
export function oauthConfig() {
  return (cfg ??= loadOAuthConfig())
}

/** Same sign-in rule as the web app: an admin email or one on the allowlist. */
async function mayUseApp(email: string | null | undefined) {
  if (!email) return false
  if (process.env.NODE_ENV !== "production" && email === "dev@famtree.local") return true
  return isAdminEmail(email) || (await isEmailAllowed(email))
}

export function mcpDeps(): McpDeps {
  return {
    cfg: oauthConfig(),
    store: prismaStore,
    async resolveUser(caller) {
      const user = caller.userId
        ? await prisma.user.findUnique({ where: { id: caller.userId } })
        : await prisma.user.findUnique({ where: { email: caller.email! } })
      return user && (await mayUseApp(user.email)) ? user.id : null
    },
  }
}

export { mayUseApp }
