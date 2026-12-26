import type { MemberData, RelationshipData } from "@/types"
import type { FamilyStore, MemberColumns, TreeInfo, TreeSnapshot } from "./store"
import type { LinkInput } from "./validate"

/** In-memory FamilyStore for tests and local experiments. */
export class MemoryStore implements FamilyStore {
  trees: (TreeInfo & { ownerId: string })[] = []
  members: MemberData[] = []
  relationships: RelationshipData[] = []
  private seq = 0

  nextId(prefix = "c") {
    // cuid-shaped ids so API validation treats them like real ones.
    this.seq++
    return `${prefix}${this.seq.toString(36).padStart(24, "0")}`
  }

  addTree(ownerId: string, name: string, selfMemberId: string | null = null) {
    const t = { id: this.nextId(), name, ownerId, selfMemberId }
    this.trees.push(t)
    return t
  }

  async listTrees(userId: string) {
    return this.trees
      .filter((t) => t.ownerId === userId)
      .map(({ id, name, selfMemberId }) => ({ id, name, selfMemberId }))
  }

  async loadTree(userId: string, treeId: string): Promise<TreeSnapshot | null> {
    const t = this.trees.find((x) => x.id === treeId && x.ownerId === userId)
    if (!t) return null
    const members = this.members.filter((m) => m.treeId === treeId && !m.archived)
    const ids = new Set(this.members.filter((m) => m.treeId === treeId).map((m) => m.id))
    const relationships = this.relationships.filter((r) =>
      [r.parentId, r.childId, r.spouse1Id, r.spouse2Id].some((id) => id && ids.has(id))
    )
    return {
      tree: { id: t.id, name: t.name, selfMemberId: t.selfMemberId },
      members,
      relationships,
    }
  }

  async treeOfMember(userId: string, memberId: string) {
    const m = this.members.find((x) => x.id === memberId && !x.archived)
    const t = m && this.trees.find((x) => x.id === m.treeId && x.ownerId === userId)
    return t ? t.id : null
  }

  async treeOfRelationship(userId: string, relationshipId: string) {
    const r = this.relationships.find((x) => x.id === relationshipId)
    const memberId = r && (r.parentId ?? r.spouse1Id)
    if (!memberId) return null
    const m = this.members.find((x) => x.id === memberId)
    const t = m && this.trees.find((x) => x.id === m.treeId && x.ownerId === userId)
    return t ? t.id : null
  }

  async createMember(treeId: string, d: MemberColumns & { name: string }) {
    const now = new Date()
    const m: MemberData = {
      id: this.nextId(),
      treeId,
      name: d.name,
      nickname: null,
      gender: "UNKNOWN",
      birthYear: null,
      birthMonth: null,
      birthDay: null,
      birthCirca: false,
      deathYear: null,
      deathMonth: null,
      deathDay: null,
      deathCirca: false,
      deceased: false,
      birthDate: null,
      deathDate: null,
      notes: null,
      photoUrl: null,
      x: null,
      y: null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    this.members.push(m)
    return this.updateMember(m.id, d)
  }

  async updateMember(memberId: string, d: MemberColumns) {
    const m = this.members.find((x) => x.id === memberId)
    if (!m) throw new Error("not found")
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue
      const value = (k === "birthDate" || k === "deathDate") && v ? new Date(v as Date) : v
      ;(m as unknown as Record<string, unknown>)[k] = value === "" ? null : value
    }
    m.updatedAt = new Date()
    return m
  }

  async archiveMember(memberId: string) {
    const m = this.members.find((x) => x.id === memberId)
    if (m) m.archived = true
  }

  async createLink(input: LinkInput) {
    const r: RelationshipData = {
      id: this.nextId(),
      type: input.type,
      parentId: input.type === "PARENT_CHILD" ? input.parentId : null,
      childId: input.type === "PARENT_CHILD" ? input.childId : null,
      spouse1Id: input.type === "SPOUSE" ? input.spouse1Id : null,
      spouse2Id: input.type === "SPOUSE" ? input.spouse2Id : null,
    }
    this.relationships.push(r)
    return r
  }

  async deleteLink(relationshipId: string) {
    this.relationships = this.relationships.filter((r) => r.id !== relationshipId)
  }

  async setSelf(treeId: string, memberId: string | null) {
    const t = this.trees.find((x) => x.id === treeId)
    if (t) t.selfMemberId = memberId
  }
}
