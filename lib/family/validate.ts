import type { FamilyGraph } from "./graph"

export type LinkInput =
  | { type: "PARENT_CHILD"; parentId: string; childId: string }
  | { type: "SPOUSE"; spouse1Id: string; spouse2Id: string }

/**
 * Checks a new link against the tree as it stands. Returns a sentence that can
 * be shown to the person (or Claude) when the link would make no sense, or
 * null when it is fine.
 */
export function validateLink(graph: FamilyGraph, input: LinkInput): string | null {
  const name = (id: string) => graph.get(id)?.name ?? "That person"
  if (input.type === "PARENT_CHILD") {
    const { parentId, childId } = input
    if (!graph.has(parentId) || !graph.has(childId)) return "Both people must be in this tree."
    if (parentId === childId) return "A person can't be their own parent."
    if (graph.isParent(parentId, childId))
      return `${name(parentId)} is already a parent of ${name(childId)}.`
    if (graph.parentsOf(childId).length >= 2)
      return `${name(childId)} already has two parents. Remove one first.`
    if (graph.isAncestor(childId, parentId))
      return `${name(childId)} is an ancestor of ${name(parentId)}, so they can't be their child.`
    if (graph.areSpouses(parentId, childId))
      return `${name(parentId)} and ${name(childId)} are married, so one can't be the other's child.`
    return null
  }
  const { spouse1Id: a, spouse2Id: b } = input
  if (!graph.has(a) || !graph.has(b)) return "Both people must be in this tree."
  if (a === b) return "A person can't be married to themselves."
  if (graph.areSpouses(a, b)) return `${name(a)} and ${name(b)} are already married.`
  if (graph.isAncestor(a, b) || graph.isAncestor(b, a))
    return `${name(a)} and ${name(b)} are parent and descendant, so they can't be spouses.`
  return null
}
