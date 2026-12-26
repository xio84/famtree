import { z } from "zod"
import { withFamily, badRequest, readJson } from "@/lib/family/http"

const createSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PARENT_CHILD"), parentId: z.string().min(1), childId: z.string().min(1) }),
  z.object({ type: z.literal("SPOUSE"), spouse1Id: z.string().min(1), spouse2Id: z.string().min(1) }),
])

/** Adds a link drawn on the tree (drag from one person to another). */
export const POST = withFamily(async (service, req) => {
  const parsed = createSchema.safeParse(await readJson(req))
  if (!parsed.success) return badRequest(z.flattenError(parsed.error))
  const anyone = parsed.data.type === "PARENT_CHILD" ? parsed.data.parentId : parsed.data.spouse1Id
  const treeId = await service.treeOfMember(anyone)
  const rel = await service.link(treeId, parsed.data)
  return Response.json(rel, { status: 201 })
})
