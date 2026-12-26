import { auth } from "@/lib/auth"
import { FamilyError, FamilyService } from "./service"
import { prismaStore } from "./prisma-store"

/**
 * Wraps an API route: signs the caller in, hands it a FamilyService scoped to
 * them, and turns FamilyError into a JSON error with the right status.
 */
export function withFamily<C>(
  handler: (service: FamilyService, req: Request, ctx: C) => Promise<Response>
) {
  return async (req: Request, ctx: C) => {
    const session = await auth()
    if (!session?.user?.id) return new Response("Unauthorized", { status: 401 })
    try {
      return await handler(new FamilyService(prismaStore, session.user.id), req, ctx)
    } catch (e) {
      if (e instanceof FamilyError) return Response.json({ error: e.message }, { status: e.status })
      throw e
    }
  }
}

export const badRequest = (error: unknown) => Response.json({ error }, { status: 400 })

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    return null
  }
}
