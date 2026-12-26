import { z } from "zod"
import { auth } from "@/lib/auth"
import { deleteTree } from "@/lib/db"
import { withFamily, badRequest, readJson } from "@/lib/family/http"

type Ctx = { params: Promise<{ id: string }> }

const patchSchema = z.object({ selfMemberId: z.string().min(1).nullable() })

/** Sets who "me" is in this tree (used for "your aunt"-style labels). */
export const PATCH = withFamily<Ctx>(async (service, req, { params }) => {
  const { id } = await params
  const parsed = patchSchema.safeParse(await readJson(req))
  if (!parsed.success) return badRequest(z.flattenError(parsed.error))
  await service.snapshot(id) // ownership
  const selfMemberId = await service.setSelf(id, parsed.data.selfMemberId)
  return Response.json({ id, selfMemberId })
})

export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await auth()
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 })

  const { id } = await params
  await deleteTree(id, session.user.id)
  return new Response(null, { status: 204 })
}
