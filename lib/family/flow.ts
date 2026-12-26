import type { Edge, Node } from "@xyflow/react"
import type { MemberData, RelationshipData } from "@/types"
import { layoutTree, type Point } from "./layout"

export { NODE_W, NODE_H } from "./layout"

const LINE = { stroke: "#9ca3af", strokeWidth: 2 }

export interface PersonNodeData extends Record<string, unknown> {
  member: MemberData
  isSelf: boolean
  /** Links that couldn't be drawn without crossing others. */
  badges: { kind: "parents" | "spouse"; people: { id: string; name: string }[] }[]
}

export interface PolylineEdgeData extends Record<string, unknown> {
  points: Point[]
}

/** Lays the tree out and turns it into React Flow nodes and edges. */
export function buildFlow(
  members: MemberData[],
  relationships: RelationshipData[],
  selfId: string | null
): { nodes: Node<PersonNodeData>[]; edges: Edge<PolylineEdgeData>[] } {
  const layout = layoutTree(members, relationships, { selfId })
  const byId = new Map(members.map((m) => [m.id, m]))
  const ref = (id: string) => ({ id, name: byId.get(id)?.name ?? "Unknown" })

  const nodes: Node<PersonNodeData>[] = layout.people.map((p) => ({
    id: p.id,
    type: "person",
    position: { x: p.x, y: p.y },
    draggable: false,
    data: {
      member: byId.get(p.id)!,
      isSelf: p.id === selfId,
      badges: layout.badges
        .filter((b) => b.personId === p.id)
        .map((b) => ({ kind: b.kind, people: b.ids.map(ref) })),
    },
  }))

  const edges: Edge<PolylineEdgeData>[] = [
    ...layout.spouseLines.map((l) => ({
      id: l.id,
      source: l.a,
      target: l.b,
      type: "polyline",
      selectable: false,
      style: l.married ? LINE : { ...LINE, strokeDasharray: "6 4" },
      data: { points: l.points },
    })),
    ...layout.connectors.map((c) => ({
      id: c.id,
      source: c.parentIds[0],
      target: c.childId,
      type: "polyline",
      selectable: false,
      style: LINE,
      data: { points: c.points },
    })),
  ]
  return { nodes, edges }
}
