import type { Gender, MemberData, RelationshipData } from "@/types"
import type { DateColumns } from "./dates"
import type { LinkInput } from "./validate"

export interface TreeInfo {
  id: string
  name: string
  selfMemberId: string | null
}

export interface TreeSnapshot {
  tree: TreeInfo
  members: MemberData[]
  relationships: RelationshipData[]
}

/**
 * Fields a person can be created or edited with. Dates are "YYYY",
 * "YYYY-MM" or "YYYY-MM-DD"; "" or null clears one.
 */
export interface PersonInput {
  name: string
  nickname?: string | null
  gender?: Gender
  birthDate?: string | null
  birthCirca?: boolean
  deathDate?: string | null
  deathCirca?: boolean
  deceased?: boolean
  notes?: string | null
  photoUrl?: string | null
}

/** What the store writes: plain fields plus the date columns. */
export type MemberColumns = Pick<PersonInput, "nickname" | "gender" | "notes" | "photoUrl"> & {
  name?: string
} & DateColumns

/**
 * Persistence used by FamilyService. Every method is scoped to the signed-in
 * user: reads return null for trees or people they don't own. The Prisma store
 * backs the app; the memory store backs tests.
 */
export interface FamilyStore {
  listTrees(userId: string): Promise<TreeInfo[]>
  loadTree(userId: string, treeId: string): Promise<TreeSnapshot | null>
  treeOfMember(userId: string, memberId: string): Promise<string | null>
  treeOfRelationship(userId: string, relationshipId: string): Promise<string | null>
  createMember(treeId: string, data: MemberColumns & { name: string }): Promise<MemberData>
  updateMember(memberId: string, data: MemberColumns): Promise<MemberData>
  archiveMember(memberId: string): Promise<void>
  createLink(input: LinkInput): Promise<RelationshipData>
  deleteLink(relationshipId: string): Promise<void>
  setSelf(treeId: string, memberId: string | null): Promise<void>
}
