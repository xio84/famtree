import { z } from "zod"
import { withFamily, badRequest, readJson } from "@/lib/family/http"
import { relativeKind } from "@/lib/family/schemas"

type Ctx = { params: Promise<{ id: string }> }

const schema = z.object({ kind: relativeKind, otherId: z.string().min(1) })

/**
 * Sets another person as this person's parent, child, spouse or sibling.
 * Returns what changed and the tree as it now stands (a sibling link can add
 * parent links, or a placeholder parent).
 */
export const POST = withFamily<Ctx>(async (service, req, { params }) => {
  const { id } = await params
  const parsed = schema.safeParse(await readJson(req))
  if (!parsed.success) return badRequest(z.flattenError(parsed.error))
  const treeId = await service.treeOfMember(id)
  const notes = await service.relate(treeId, id, parsed.data.kind, parsed.data.otherId)
  return Response.json({ notes, ...(await service.snapshot(treeId)) })
})

/** Removes the direct link between this person and `otherId`. */
export const DELETE = withFamily<Ctx>(async (service, req, { params }) => {
  const { id } = await params
  const otherId = new URL(req.url).searchParams.get("otherId")
  if (!otherId) return badRequest("otherId required")
  const treeId = await service.treeOfMember(id)
  await service.unrelate(treeId, id, otherId)
  return Response.json(await service.snapshot(treeId))
})
