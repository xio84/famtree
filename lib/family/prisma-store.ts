import { prisma } from "@/lib/db"
import type { MemberData, RelationshipData } from "@/types"
import type { FamilyStore, PersonInput } from "./store"
import type { LinkInput } from "./validate"

const date = (s: string | null | undefined) =>
  s === undefined ? undefined : s ? new Date(s) : null

/** FamilyStore backed by the app's Postgres database. */
export const prismaStore: FamilyStore = {
  async listTrees(userId) {
    return prisma.tree.findMany({
      where: { ownerId: userId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, selfMemberId: true },
    })
  },

  async loadTree(userId, treeId) {
    const tree = await prisma.tree.findFirst({
      where: { id: treeId, ownerId: userId },
      include: { members: { where: { archived: false } } },
    })
    if (!tree) return null
    const relationships = await prisma.relationship.findMany({
      where: {
        OR: [
          { parent: { treeId } },
          { child: { treeId } },
          { spouse1: { treeId } },
          { spouse2: { treeId } },
        ],
      },
    })
    return {
      tree: { id: tree.id, name: tree.name, selfMemberId: tree.selfMemberId },
      members: tree.members as MemberData[],
      relationships: relationships as RelationshipData[],
    }
  },

  async treeOfMember(userId, memberId) {
    const m = await prisma.member.findFirst({
      where: { id: memberId, archived: false, tree: { ownerId: userId } },
      select: { treeId: true },
    })
    return m?.treeId ?? null
  },

  async treeOfRelationship(userId, relationshipId) {
    const r = await prisma.relationship.findUnique({
      where: { id: relationshipId },
      include: {
        parent: { select: { treeId: true, tree: { select: { ownerId: true } } } },
        spouse1: { select: { treeId: true, tree: { select: { ownerId: true } } } },
      },
    })
    const m = r?.parent ?? r?.spouse1
    return m && m.tree.ownerId === userId ? m.treeId : null
  },

  async createMember(treeId, d: PersonInput) {
    const m = await prisma.member.create({
      data: {
        treeId,
        name: d.name,
        nickname: d.nickname || null,
        gender: d.gender ?? "UNKNOWN",
        birthDate: date(d.birthDate) ?? null,
        deathDate: date(d.deathDate) ?? null,
        notes: d.notes || null,
        photoUrl: d.photoUrl || null,
      },
    })
    await touch(treeId)
    return m as MemberData
  },

  async updateMember(memberId, d) {
    const m = await prisma.member.update({
      where: { id: memberId },
      data: {
        ...(d.name !== undefined && { name: d.name }),
        ...(d.nickname !== undefined && { nickname: d.nickname || null }),
        ...(d.gender !== undefined && { gender: d.gender }),
        ...(d.birthDate !== undefined && { birthDate: date(d.birthDate) }),
        ...(d.deathDate !== undefined && { deathDate: date(d.deathDate) }),
        ...(d.notes !== undefined && { notes: d.notes || null }),
        ...(d.photoUrl !== undefined && { photoUrl: d.photoUrl || null }),
      },
    })
    return m as MemberData
  },

  async archiveMember(memberId) {
    await prisma.member.update({ where: { id: memberId }, data: { archived: true } })
  },

  async createLink(input: LinkInput) {
    const r = await prisma.relationship.create({ data: input })
    return r as RelationshipData
  },

  async deleteLink(relationshipId) {
    await prisma.relationship.delete({ where: { id: relationshipId } })
  },

  async setSelf(treeId, memberId) {
    await prisma.tree.update({ where: { id: treeId }, data: { selfMemberId: memberId } })
  },
}

/** Keeps "newest tree first" meaningful after edits. */
function touch(treeId: string) {
  return prisma.tree.update({ where: { id: treeId }, data: { updatedAt: new Date() } })
}
