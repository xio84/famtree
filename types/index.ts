import type { Gender, RelationshipType } from "@/app/generated/prisma/enums"

export type { Gender, RelationshipType }

export interface MemberData {
  id: string
  treeId: string
  name: string
  nickname: string | null
  birthYear: number | null
  birthMonth: number | null
  birthDay: number | null
  birthCirca: boolean
  deathYear: number | null
  deathMonth: number | null
  deathDay: number | null
  deathCirca: boolean
  deceased: boolean
  /** Sortable stand-ins; see lib/family/dates.ts. */
  birthDate: Date | null
  deathDate: Date | null
  gender: Gender
  photoUrl: string | null
  notes: string | null
  x: number | null
  y: number | null
  archived: boolean
  updatedAt: Date
  createdAt: Date
}

export interface RelationshipData {
  id: string
  type: RelationshipType
  parentId: string | null
  childId: string | null
  spouse1Id: string | null
  spouse2Id: string | null
}

export interface TreeData {
  id: string
  name: string
  ownerId: string
  selfMemberId: string | null
  members: MemberData[]
  createdAt: Date
  updatedAt: Date
}

export interface MemberFormValues {
  name: string
  nickname?: string
  /** "YYYY", "YYYY-MM" or "YYYY-MM-DD"; "" clears. */
  birthDate?: string
  birthCirca?: boolean
  deathDate?: string
  deathCirca?: boolean
  deceased?: boolean
  gender: Gender
  notes?: string
  photoUrl?: string | null
}

export interface RelationshipFormValues {
  type: RelationshipType
  parentId?: string
  childId?: string
  spouse1Id?: string
  spouse2Id?: string
}

/** How a person is linked to another, from the first person's side. */
export type RelativeKind = "parent" | "child" | "spouse" | "sibling"
