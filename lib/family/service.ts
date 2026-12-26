import type { MemberData, RelativeKind } from "@/types"
import { FamilyGraph } from "./graph"
import { describeKinship, type Kinship } from "./kinship"
import { birthOf, dateColumnsFromInput, deathOf, formatPartial, isDeceased, toDateInput } from "./dates"
import type { FamilyStore, PersonInput, TreeInfo, TreeSnapshot } from "./store"
import { validateLink, type LinkInput } from "./validate"

/** An error whose message is safe to show the person or return from a tool. */
export class FamilyError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400
  ) {
    super(message)
  }
}

export interface PersonSummary {
  id: string
  name: string
  nickname: string | null
  gender: MemberData["gender"]
  /** "YYYY", "YYYY-MM" or "YYYY-MM-DD", as much as is known. */
  birthDate: string | null
  birthCirca: boolean
  deathDate: string | null
  deathCirca: boolean
  deceased: boolean
  /** Readable: "b. c. 1948, deceased", "3 Mar 1951 – Dec 2026". */
  lifespan: string
}

export interface PersonDetails extends PersonSummary {
  notes: string | null
  photoUrl: string | null
  isSelf: boolean
  parents: PersonSummary[]
  spouses: PersonSummary[]
  children: PersonSummary[]
  siblings: PersonSummary[]
  /** How this person is related to "me", when "me" is set. */
  relationToMe: Kinship | null
}

const ME = /^(me|myself|saya|aku)$/i

export function summarize(m: MemberData): PersonSummary {
  const b = birthOf(m)
  const d = deathOf(m)
  const dead = isDeceased(m)
  const lifespan =
    b && d
      ? `${formatPartial(b)} – ${formatPartial(d)}`
      : b
        ? `b. ${formatPartial(b)}${dead ? ", deceased" : ""}`
        : d
          ? `d. ${formatPartial(d)}`
          : dead
            ? "deceased"
            : ""
  return {
    id: m.id,
    name: m.name,
    nickname: m.nickname ?? null,
    gender: m.gender,
    birthDate: b ? toDateInput(b) : null,
    birthCirca: b?.circa ?? false,
    deathDate: d ? toDateInput(d) : null,
    deathCirca: d?.circa ?? false,
    deceased: dead,
    lifespan,
  }
}

/** Person input → columns to store, with dates checked and split. */
function toColumns(input: Partial<PersonInput>, current?: MemberData) {
  const { birthDate, birthCirca, deathDate, deathCirca, deceased, ...plain } = input
  try {
    return { ...plain, ...dateColumnsFromInput({ birthDate, birthCirca, deathDate, deathCirca, deceased }, current) }
  } catch (e) {
    throw new FamilyError(e instanceof Error ? e.message : "Invalid date.")
  }
}

/** Lowercase, strip accents and punctuation, for forgiving name search. */
const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

/**
 * Every read and change to a family tree goes through here, for both the web
 * app's API routes and the MCP server, so the rules (ownership, no impossible
 * links, sibling handling) live in one place.
 */
export class FamilyService {
  constructor(
    private readonly store: FamilyStore,
    readonly userId: string
  ) {}

  // ------------------------------------------------------------ reading

  trees(): Promise<TreeInfo[]> {
    return this.store.listTrees(this.userId)
  }

  /** The tree to use when a caller didn't name one: the only (or newest) tree. */
  async resolveTreeId(treeId?: string | null): Promise<string> {
    if (treeId) return treeId
    const trees = await this.trees()
    if (trees.length === 0) throw new FamilyError("You don't have a family tree yet.", 404)
    return trees[0].id
  }

  async snapshot(treeId: string): Promise<TreeSnapshot> {
    const snap = await this.store.loadTree(this.userId, treeId)
    if (!snap) throw new FamilyError("Tree not found.", 404)
    return snap
  }

  async graph(treeId: string) {
    const snap = await this.snapshot(treeId)
    return { snap, graph: new FamilyGraph(snap.members, snap.relationships) }
  }

  /** People whose name or nickname contains every word of the query. */
  async findPeople(treeId: string, query: string): Promise<PersonSummary[]> {
    const { snap } = await this.graph(treeId)
    const words = fold(query).split(" ").filter(Boolean)
    const hits = snap.members.filter((m) => {
      const hay = fold(`${m.name} ${m.nickname ?? ""}`)
      return words.every((w) => hay.includes(w))
    })
    return hits.map(summarize)
  }

  /**
   * Finds exactly one person by id, by a name or nickname that matches one
   * person, or "me" (also "saya"/"aku") for the tree's own person.
   */
  async resolvePerson(treeId: string, ref: string): Promise<MemberData> {
    const { snap } = await this.graph(treeId)
    const byId = snap.members.find((m) => m.id === ref)
    if (byId) return byId
    const isMe = ME.test(ref.trim())
    const me = isMe ? snap.members.find((m) => m.id === snap.tree.selfMemberId) : undefined
    if (me) return me
    const words = fold(ref).split(" ").filter(Boolean)
    if (words.length === 0) throw new FamilyError("Say who you mean.")
    const exact = snap.members.filter(
      (m) => fold(m.name) === fold(ref) || (m.nickname && fold(m.nickname) === fold(ref))
    )
    if (exact.length === 1) return exact[0]
    const hits = snap.members.filter((m) =>
      words.every((w) => fold(`${m.name} ${m.nickname ?? ""}`).includes(w))
    )
    if (hits.length === 1) return hits[0]
    if (hits.length === 0 && isMe)
      throw new FamilyError("I don't know who you are in this tree yet. Set yourself first (\"This is me\").")
    if (hits.length === 0) throw new FamilyError(`No one in this tree matches "${ref}".`, 404)
    throw new FamilyError(
      `"${ref}" matches ${hits.length} people: ${hits
        .slice(0, 8)
        .map((m) => `${m.name} (${m.id})`)
        .join(", ")}. Use one of the ids.`,
      409
    )
  }

  async person(treeId: string, ref: string): Promise<PersonDetails> {
    const target = await this.resolvePerson(treeId, ref)
    const { snap, graph } = await this.graph(treeId)
    const byId = new Map(snap.members.map((m) => [m.id, m]))
    const list = (ids: string[]) => ids.map((id) => summarize(byId.get(id)!))
    const selfId = snap.tree.selfMemberId
    return {
      ...summarize(target),
      notes: target.notes,
      photoUrl: target.photoUrl,
      isSelf: selfId === target.id,
      parents: list(graph.parentsOf(target.id)),
      spouses: list(graph.spousesOf(target.id)),
      children: list(graph.childrenOf(target.id)),
      siblings: list(graph.siblingsOf(target.id)),
      relationToMe: selfId && graph.has(selfId) ? describeKinship(graph, selfId, target.id) : null,
    }
  }

  /** How `targetRef` is related to `fromRef` (default: "me"). */
  async relationship(treeId: string, targetRef: string, fromRef?: string | null) {
    const { snap, graph } = await this.graph(treeId)
    let fromId = snap.tree.selfMemberId
    if (fromRef) fromId = (await this.resolvePerson(treeId, fromRef)).id
    if (!fromId || !graph.has(fromId))
      throw new FamilyError(
        "I don't know who you are in this tree yet. Set yourself first (\"This is me\")."
      )
    const target = await this.resolvePerson(treeId, targetRef)
    const from = graph.get(fromId)!
    return {
      from: { id: from.id, name: from.name },
      to: { id: target.id, name: target.name },
      kinship: describeKinship(graph, fromId, target.id),
    }
  }

  // ------------------------------------------------------------ changing

  async addPerson(
    treeId: string,
    input: PersonInput,
    relateTo?: { personId: string; as: RelativeKind }
  ): Promise<MemberData> {
    await this.snapshot(treeId) // ownership
    if (!input.name?.trim()) throw new FamilyError("A name is required.")
    let anchor: MemberData | undefined
    if (relateTo) anchor = await this.resolvePerson(treeId, relateTo.personId)
    const created = await this.store.createMember(treeId, { ...toColumns(input), name: input.name.trim() })
    if (anchor && relateTo) {
      try {
        await this.relate(treeId, anchor.id, relateTo.as, created.id)
      } catch (e) {
        await this.store.archiveMember(created.id) // don't leave a half-added person
        throw e
      }
    }
    return created
  }

  async updatePerson(treeId: string, ref: string, input: Partial<PersonInput>) {
    const m = await this.resolvePerson(treeId, ref)
    if (input.name !== undefined && !input.name.trim()) throw new FamilyError("A name is required.")
    return this.store.updateMember(m.id, toColumns(input, m))
  }

  async removePerson(treeId: string, ref: string) {
    const m = await this.resolvePerson(treeId, ref)
    await this.store.archiveMember(m.id)
    const snap = await this.snapshot(treeId)
    if (snap.tree.selfMemberId === m.id) await this.store.setSelf(treeId, null)
    return m
  }

  async setSelf(treeId: string, ref: string | null) {
    const id = ref ? (await this.resolvePerson(treeId, ref)).id : null
    await this.store.setSelf(treeId, id)
    return id
  }

  /** Adds one validated link. */
  async link(treeId: string, input: LinkInput) {
    const { graph } = await this.graph(treeId)
    const problem = validateLink(graph, input)
    if (problem) throw new FamilyError(problem, 409)
    return this.store.createLink(input)
  }

  /**
   * Makes `otherRef` the `kind` of `personRef`: relate(me, "child", Budi) sets
   * Budi as my child. A sibling gets the same parents; when neither has a parent
   * yet, a placeholder "Unknown parent" is added so the two can be siblings.
   * Returns a short note of what was changed.
   */
  async relate(treeId: string, personRef: string, kind: RelativeKind, otherRef: string) {
    const person = await this.resolvePerson(treeId, personRef)
    const other = await this.resolvePerson(treeId, otherRef)
    const changes: string[] = []
    switch (kind) {
      case "parent":
        await this.link(treeId, { type: "PARENT_CHILD", parentId: other.id, childId: person.id })
        changes.push(`${other.name} is now a parent of ${person.name}.`)
        break
      case "child":
        await this.link(treeId, { type: "PARENT_CHILD", parentId: person.id, childId: other.id })
        changes.push(`${other.name} is now a child of ${person.name}.`)
        break
      case "spouse":
        await this.link(treeId, { type: "SPOUSE", spouse1Id: person.id, spouse2Id: other.id })
        changes.push(`${person.name} and ${other.name} are now married.`)
        break
      case "sibling":
        changes.push(...(await this.makeSiblings(treeId, person, other)))
        break
    }
    return changes
  }

  private async makeSiblings(treeId: string, a: MemberData, b: MemberData) {
    if (a.id === b.id) throw new FamilyError("A person can't be their own sibling.")
    const { graph } = await this.graph(treeId)
    const pa = graph.parentsOf(a.id)
    const pb = graph.parentsOf(b.id)
    if (pa.length > 0 && pa.length === pb.length && pa.every((p) => pb.includes(p)))
      throw new FamilyError(`${a.name} and ${b.name} are already siblings.`, 409)
    const union = [...new Set([...pa, ...pb])]
    if (union.length > 2)
      throw new FamilyError(
        `${a.name} and ${b.name} have different parents listed. Fix their parents directly.`,
        409
      )
    const changes: string[] = []
    if (union.length === 0) {
      const placeholder = await this.store.createMember(treeId, {
        name: `Unknown parent of ${a.name}`,
        notes: "Added so two people could be linked as siblings. Rename or replace when known.",
      })
      union.push(placeholder.id)
      changes.push(`Added a placeholder parent, "${placeholder.name}", that you can rename later.`)
    }
    for (const p of union) {
      for (const child of [a, b]) {
        if (graph.isParent(p, child.id)) continue
        await this.link(treeId, { type: "PARENT_CHILD", parentId: p, childId: child.id })
      }
    }
    changes.push(`${a.name} and ${b.name} are now siblings.`)
    return changes
  }

  /** Removes the direct link(s) between two people (parent/child or spouse). */
  async unrelate(treeId: string, personRef: string, otherRef: string) {
    const person = await this.resolvePerson(treeId, personRef)
    const other = await this.resolvePerson(treeId, otherRef)
    const { graph } = await this.graph(treeId)
    const ids = [
      graph.parentLinkId(person.id, other.id),
      graph.parentLinkId(other.id, person.id),
      graph.spouseLinkId(person.id, other.id),
    ].filter((x): x is string => !!x)
    if (ids.length === 0) {
      const hint = graph.siblingsOf(person.id).includes(other.id)
        ? " They are siblings through shared parents: remove a parent link instead."
        : ""
      throw new FamilyError(`${person.name} and ${other.name} aren't directly linked.${hint}`, 404)
    }
    for (const id of ids) await this.store.deleteLink(id)
    return ids.length
  }

  async unlinkById(relationshipId: string) {
    const treeId = await this.store.treeOfRelationship(this.userId, relationshipId)
    if (!treeId) throw new FamilyError("Relationship not found.", 404)
    await this.store.deleteLink(relationshipId)
  }

  async treeOfMember(memberId: string) {
    const treeId = await this.store.treeOfMember(this.userId, memberId)
    if (!treeId) throw new FamilyError("Person not found.", 404)
    return treeId
  }
}
