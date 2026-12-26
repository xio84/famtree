import { z } from "zod"
import { withFamily, badRequest, readJson } from "@/lib/family/http"
import { cleanPerson, personPatchSchema } from "@/lib/family/schemas"

type Ctx = { params: Promise<{ id: string }> }

export const GET = withFamily<Ctx>(async (service, _req, { params }) => {
  const { id } = await params
  const treeId = await service.treeOfMember(id)
  return Response.json(await service.person(treeId, id))
})

export const PATCH = withFamily<Ctx>(async (service, req, { params }) => {
  const { id } = await params
  const parsed = personPatchSchema.safeParse(await readJson(req))
  if (!parsed.success) return badRequest(z.flattenError(parsed.error))
  const treeId = await service.treeOfMember(id)
  return Response.json(await service.updatePerson(treeId, id, cleanPerson(parsed.data)))
})

export const DELETE = withFamily<Ctx>(async (service, _req, { params }) => {
  const { id } = await params
  const treeId = await service.treeOfMember(id)
  await service.removePerson(treeId, id)
  return new Response(null, { status: 204 })
})
