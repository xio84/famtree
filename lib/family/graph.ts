import type { Gender, MemberData, RelationshipData } from "@/types"
import { birthOf, comparePartial, toSortableDate, type DateColumns } from "./dates"

/** The minimal person shape the family logic needs. */
export type Person = Pick<MemberData, "id" | "name" | "gender" | "birthDate"> &
  Partial<Pick<MemberData, "deathDate" | "nickname">> &
  DateColumns

/** The minimal relationship shape the family logic needs. */
export type Link = Pick<
  RelationshipData,
  "id" | "type" | "parentId" | "childId" | "spouse1Id" | "spouse2Id"
>

/**
 * Read-only index over a tree's people and links, so every consumer (kinship,
 * layout, validation, MCP) asks the same questions the same way.
 * Links that point at people outside `people` (archived, other trees) are ignored.
 */
export class FamilyGraph {
  readonly people: Person[]
  private byId = new Map<string, Person>()
  private parents = new Map<string, string[]>()
  private children = new Map<string, string[]>()
  private spouses = new Map<string, string[]>()
  private linkIds = new Map<string, string>()

  constructor(people: Person[], links: Link[]) {
    this.people = people
    for (const p of people) this.byId.set(p.id, p)
    const push = (map: Map<string, string[]>, k: string, v: string) => {
      const list = map.get(k) ?? []
      if (!list.includes(v)) list.push(v)
      map.set(k, list)
    }
    for (const l of links) {
      if (l.type === "PARENT_CHILD" && l.parentId && l.childId) {
        if (!this.byId.has(l.parentId) || !this.byId.has(l.childId)) continue
        if (l.parentId === l.childId) continue
        push(this.parents, l.childId, l.parentId)
        push(this.children, l.parentId, l.childId)
        this.linkIds.set(pairKey("pc", l.parentId, l.childId), l.id)
      } else if (l.type === "SPOUSE" && l.spouse1Id && l.spouse2Id) {
        if (!this.byId.has(l.spouse1Id) || !this.byId.has(l.spouse2Id)) continue
        if (l.spouse1Id === l.spouse2Id) continue
        push(this.spouses, l.spouse1Id, l.spouse2Id)
        push(this.spouses, l.spouse2Id, l.spouse1Id)
        this.linkIds.set(spouseKey(l.spouse1Id, l.spouse2Id), l.id)
      }
    }
  }

  has(id: string) {
    return this.byId.has(id)
  }
  get(id: string): Person | undefined {
    return this.byId.get(id)
  }
  parentsOf(id: string): string[] {
    return this.parents.get(id) ?? []
  }
  childrenOf(id: string): string[] {
    return this.children.get(id) ?? []
  }
  spousesOf(id: string): string[] {
    return this.spouses.get(id) ?? []
  }

  /** Everyone who shares at least one parent with `id`. */
  siblingsOf(id: string): string[] {
    const out = new Set<string>()
    for (const p of this.parentsOf(id))
      for (const c of this.childrenOf(p)) if (c !== id) out.add(c)
    return [...out]
  }

  /** Siblings sharing every listed parent of both (full siblings). */
  isFullSibling(a: string, b: string): boolean {
    const pa = this.parentsOf(a)
    const pb = this.parentsOf(b)
    return pa.length >= 2 && pa.length === pb.length && pa.every((p) => pb.includes(p))
  }

  areSpouses(a: string, b: string) {
    return this.spousesOf(a).includes(b)
  }

  isParent(parentId: string, childId: string) {
    return this.parentsOf(childId).includes(parentId)
  }

  /** The relationship id behind a parent→child or spouse pair, if any. */
  parentLinkId(parentId: string, childId: string) {
    return this.linkIds.get(pairKey("pc", parentId, childId))
  }
  spouseLinkId(a: string, b: string) {
    return this.linkIds.get(spouseKey(a, b))
  }

  /** ancestorId -> fewest generations above `start` (start itself = 0). */
  ancestry(start: string): Map<string, number> {
    const dist = new Map<string, number>([[start, 0]])
    let frontier = [start]
    let gen = 0
    while (frontier.length) {
      gen++
      const next: string[] = []
      for (const id of frontier)
        for (const p of this.parentsOf(id))
          if (!dist.has(p)) {
            dist.set(p, gen)
            next.push(p)
          }
      frontier = next
    }
    return dist
  }

  isAncestor(ancestorId: string, ofId: string) {
    return ancestorId !== ofId && this.ancestry(ofId).has(ancestorId)
  }

  genderOf(id: string): Gender {
    return this.byId.get(id)?.gender ?? "UNKNOWN"
  }

  /** Birth time in ms for sorting (missing month/day count as the 1st), or null. */
  birthTime(id: string): number | null {
    const p = this.byId.get(id)
    const d = p ? toSortableDate(birthOf(p)) : null
    return d ? d.getTime() : null
  }

  /**
   * Negative when `a` was born before `b`, positive when after, null when the
   * known parts of their dates can't tell (e.g. both only "1951").
   */
  compareBirth(a: string, b: string): number | null {
    const pa = this.byId.get(a)
    const pb = this.byId.get(b)
    return pa && pb ? comparePartial(birthOf(pa), birthOf(pb)) : null
  }
}

const pairKey = (k: string, a: string, b: string) => `${k}:${a}>${b}`
const spouseKey = (a: string, b: string) => (a < b ? `sp:${a}|${b}` : `sp:${b}|${a}`)
