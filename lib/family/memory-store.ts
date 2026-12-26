import type { MemberData, RelationshipData } from "@/types"
import type { FamilyStore, PersonInput, TreeInfo, TreeSnapshot } from "./store"
import type { LinkInput } from "./validate"

const toDate = (s: string | null | undefined) => (s ? new Date(s) : null)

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

  async createMember(treeId: string, d: PersonInput) {
    const now = new Date()
    const m: MemberData = {
      id: this.nextId(),
      treeId,
      name: d.name,
      nickname: d.nickname ?? null,
      gender: d.gender ?? "UNKNOWN",
      birthDate: toDate(d.birthDate),
      deathDate: toDate(d.deathDate),
      notes: d.notes ?? null,
      photoUrl: d.photoUrl ?? null,
      x: null,
      y: null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    this.members.push(m)
    return m
  }

  async updateMember(memberId: string, d: Partial<PersonInput>) {
    const m = this.members.find((x) => x.id === memberId)
    if (!m) throw new Error("not found")
    if (d.name !== undefined) m.name = d.name
    if (d.nickname !== undefined) m.nickname = d.nickname
    if (d.gender !== undefined) m.gender = d.gender
    if (d.birthDate !== undefined) m.birthDate = toDate(d.birthDate)
    if (d.deathDate !== undefined) m.deathDate = toDate(d.deathDate)
    if (d.notes !== undefined) m.notes = d.notes
    if (d.photoUrl !== undefined) m.photoUrl = d.photoUrl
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
