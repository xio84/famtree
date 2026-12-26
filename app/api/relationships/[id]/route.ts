import { withFamily } from "@/lib/family/http"

type Ctx = { params: Promise<{ id: string }> }

export const DELETE = withFamily<Ctx>(async (service, _req, { params }) => {
  const { id } = await params
  await service.unlinkById(id)
  return new Response(null, { status: 204 })
})
