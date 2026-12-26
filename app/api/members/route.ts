import { z } from "zod"
import { withFamily, badRequest, readJson } from "@/lib/family/http"
import { cleanPerson, personFields, relativeKind } from "@/lib/family/schemas"

const createSchema = z.object({
  treeId: z.string().min(1),
  ...personFields,
  /** Link the new person to someone in one step, e.g. as their child. */
  relateTo: z.object({ personId: z.string().min(1), as: relativeKind }).optional(),
})

export const GET = withFamily(async (service, req) => {
  const treeId = new URL(req.url).searchParams.get("treeId")
  if (!treeId) return badRequest("treeId required")
  return Response.json(await service.snapshot(treeId))
})

export const POST = withFamily(async (service, req) => {
  const parsed = createSchema.safeParse(await readJson(req))
  if (!parsed.success) return badRequest(z.flattenError(parsed.error))
  const { treeId, relateTo, ...person } = parsed.data
  const member = await service.addPerson(treeId, cleanPerson(person), relateTo)
  return Response.json(member, { status: 201 })
})
