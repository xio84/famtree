import type { Gender } from "@/types"
import type { FamilyGraph } from "./graph"

/**
 * How one person is related to another, from the first person's point of view.
 *
 *  - `en` / `id`: the relationship's name in English and Indonesian
 *    ("Aunt" / "Tante"). Indonesian names follow everyday usage: relatives are
 *    named by generation (Om/Tante, Kakek/Nenek, Keponakan, Cucu), siblings by
 *    relative age (kakak/adik), and Pakde/Bude for a parent's older sibling.
 *  - `path` / `pathId`: the chain of links that connects them
 *    ("your mother's younger sister" / "adik perempuan ibu").
 *  - `generation`: +1 = the parents' generation, -1 = the children's, etc.
 */
export interface Kinship {
  en: string
  id: string
  path: string
  pathId: string
  kind: "self" | "spouse" | "blood" | "in-law" | "step" | "extended"
  generation: number
}

type StepKind = "P" | "C" | "S" | "B" // to parent, child, spouse, sibling
interface Step {
  kind: StepKind
  from: string
  to: string
}

const ORDINAL = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"]
const ordinal = (n: number) => ORDINAL[n] ?? `${n}th`
const greats = (n: number) => "Great-".repeat(Math.max(0, n))
const ID_TIMES = ["", "", "dua kali", "tiga kali", "empat kali", "lima kali"]

const pick = (g: Gender, male: string, female: string, neutral: string) =>
  g === "MALE" ? male : g === "FEMALE" ? female : neutral
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function describeKinship(
  graph: FamilyGraph,
  selfId: string,
  targetId: string
): Kinship | null {
  if (!graph.has(selfId) || !graph.has(targetId)) return null
  const g = graph.genderOf(targetId)

  if (selfId === targetId)
    return { en: "You", id: "Anda", path: "you", pathId: "Anda", kind: "self", generation: 0 }

  if (graph.areSpouses(selfId, targetId)) {
    const steps: Step[] = [{ kind: "S", from: selfId, to: targetId }]
    return {
      en: pick(g, "Husband", "Wife", "Spouse"),
      id: pick(g, "Suami", "Istri", "Pasangan"),
      ...describePath(graph, steps),
      kind: "spouse",
      generation: 0,
    }
  }

  const blood = bloodRelation(graph, selfId, targetId)
  if (blood) return blood

  const steps = shortestPath(graph, selfId, targetId)
  if (!steps) return null
  return marriageRelation(graph, steps) ?? extended(graph, steps)
}

/** "Your Aunt"-style one-liner, kept for places that only need a short label. */
export function kinshipLabel(graph: FamilyGraph, selfId: string, targetId: string): string | null {
  if (selfId === targetId) return null
  const k = describeKinship(graph, selfId, targetId)
  return k ? `Your ${k.en}` : null
}

// ---------------------------------------------------------------- blood

function bloodRelation(graph: FamilyGraph, selfId: string, targetId: string): Kinship | null {
  const selfUp = graph.ancestry(selfId)
  const targetUp = graph.ancestry(targetId)

  let best: { id: string; up: number; down: number } | null = null
  for (const [id, up] of selfUp) {
    const down = targetUp.get(id)
    if (down === undefined) continue
    if (!best || up + down < best.up + best.down) best = { id, up, down }
  }
  if (!best) return null
  const { up, down } = best
  const steps = compress([
    ...climb(graph, selfId, best.id, up),
    ...descend(graph, best.id, targetId, down),
  ])
  const desc = describePath(graph, steps)
  const g = graph.genderOf(targetId)
  const generation = up - down
  const base = { ...desc, kind: "blood" as const, generation }

  if (up === 0) {
    // Descendant.
    const en =
      down === 1
        ? pick(g, "Son", "Daughter", "Child")
        : `${greats(down - 2)}Grand${pick(g, "son", "daughter", "child")}`
    const id =
      down === 1 ? pick(g, "Anak laki-laki", "Anak perempuan", "Anak") : idDescendant(down)
    return { ...base, en, id }
  }
  if (down === 0) {
    const en =
      up === 1
        ? pick(g, "Father", "Mother", "Parent")
        : `${greats(up - 2)}Grand${pick(g, "father", "mother", "parent")}`
    return { ...base, en, id: idAncestor(up, g) }
  }
  if (up === 1 && down === 1) {
    const older = olderThan(graph, targetId, selfId)
    if (isHalf(graph, selfId, targetId)) {
      const shared = graph.parentsOf(selfId).find((p) => graph.isParent(p, targetId))!
      return {
        ...base,
        en: pick(g, "Half-brother", "Half-sister", "Half-sibling"),
        id: pick(graph.genderOf(shared), "Saudara seayah", "Saudara seibu", "Saudara tiri"),
      }
    }
    const id =
      older === null
        ? pick(g, "Saudara laki-laki", "Saudara perempuan", "Saudara kandung")
        : `${older ? "Kakak" : "Adik"}${pick(g, " laki-laki", " perempuan", "")}`
    return { ...base, en: pick(g, "Brother", "Sister", "Sibling"), id }
  }
  if (Math.min(up, down) === 1) {
    const level = Math.max(up, down) // 2 = aunt / niece, 3 = great-aunt / grandniece, …
    const prefix = level === 2 ? "" : level === 3 ? "Great-" : `${greats(level - 3)}Great-`
    if (down === 1) {
      // Target is a sibling of one of self's ancestors.
      let id = idGeneration(generation, g)
      if (level === 2) {
        // Indonesian names a parent's older sibling Pakde/Bude.
        const viaParent = steps[0].to
        const older = olderThan(graph, targetId, viaParent)
        if (older) id = pick(g, "Pakde", "Bude", "Pakde/Bude")
      }
      return { ...base, en: `${prefix}${pick(g, "Uncle", "Aunt", "Aunt/Uncle")}`, id }
    }
    const enPrefix = level === 2 ? "" : `${greats(level - 3)}Grand`
    const noun = pick(g, "nephew", "niece", "niece/nephew")
    return {
      ...base,
      en: level === 2 ? cap(noun) : `${enPrefix}${noun}`,
      id: idGeneration(generation, g),
    }
  }

  // Cousins.
  const degree = Math.min(up, down) - 1
  const removed = Math.abs(up - down)
  let en = degree === 1 ? "Cousin" : `${ordinal(degree)} Cousin`
  if (removed === 1) en += " Once Removed"
  else if (removed === 2) en += " Twice Removed"
  else if (removed > 2) en += ` ${removed}× Removed`
  const id =
    removed === 0
      ? degree === 1
        ? "Sepupu"
        : `Sepupu ${ID_TIMES[degree] ?? `${degree} kali`}`
      : idGeneration(generation, g)
  return { ...base, en, id }
}

function idAncestor(up: number, g: Gender): string {
  if (up === 1) return pick(g, "Ayah", "Ibu", "Orang tua")
  if (up === 2) return pick(g, "Kakek", "Nenek", "Kakek/Nenek")
  if (up === 3) return pick(g, "Kakek buyut", "Nenek buyut", "Buyut")
  if (up === 4) return "Canggah"
  if (up === 5) return "Wareng"
  return `Leluhur (${up} generasi)`
}

function idDescendant(down: number): string {
  if (down === 1) return "Anak"
  if (down === 2) return "Cucu"
  if (down === 3) return "Cicit"
  if (down === 4) return "Piut"
  return `Keturunan (${down} generasi)`
}

/** Indonesian names relatives outside the direct line by their generation. */
function idGeneration(generation: number, g: Gender): string {
  if (generation >= 2) return idAncestor(generation, g)
  if (generation === 1) return pick(g, "Om", "Tante", "Om/Tante")
  if (generation === 0) return "Saudara"
  if (generation === -1) return "Keponakan"
  return idDescendant(-generation)
}

// ---------------------------------------------------------------- marriage

function marriageRelation(graph: FamilyGraph, steps: Step[]): Kinship | null {
  const pattern = steps.map((s) => s.kind).join("")
  const self = steps[0].from
  const target = steps[steps.length - 1].to
  const g = graph.genderOf(target)
  const desc = describePath(graph, steps)
  const generation = generationOf(steps)
  const make = (en: string, id: string, kind: Kinship["kind"] = "in-law"): Kinship => ({
    en,
    id,
    ...desc,
    kind,
    generation,
  })
  // For "kakak/adik ipar": compare the sibling (in the chain) with the spouse.
  const iparAge = (siblingId: string, otherId: string) => {
    const older = olderThan(graph, siblingId, otherId)
    return older === null ? "Ipar" : older ? "Kakak ipar" : "Adik ipar"
  }

  switch (pattern) {
    case "SP":
      return make(
        pick(g, "Father-in-law", "Mother-in-law", "Parent-in-law"),
        pick(g, "Ayah mertua", "Ibu mertua", "Mertua")
      )
    case "SPP":
      return make(
        pick(g, "Grandfather-in-law", "Grandmother-in-law", "Grandparent-in-law"),
        pick(g, "Kakek mertua", "Nenek mertua", "Kakek/Nenek mertua")
      )
    case "SB":
      return make(
        pick(g, "Brother-in-law", "Sister-in-law", "Sibling-in-law"),
        iparAge(target, steps[0].to)
      )
    case "BS":
      return make(
        pick(g, "Brother-in-law", "Sister-in-law", "Sibling-in-law"),
        iparAge(steps[0].to, self)
      )
    case "CS":
      return make(pick(g, "Son-in-law", "Daughter-in-law", "Child-in-law"), "Menantu")
    case "CCS":
      return make(
        pick(g, "Grandson-in-law", "Granddaughter-in-law", "Grandchild-in-law"),
        "Cucu menantu"
      )
    case "PS":
      return make(
        pick(g, "Stepfather", "Stepmother", "Step-parent"),
        pick(g, "Ayah tiri", "Ibu tiri", "Orang tua tiri"),
        "step"
      )
    case "PPS":
      return make(
        pick(g, "Step-grandfather", "Step-grandmother", "Step-grandparent"),
        pick(g, "Kakek tiri", "Nenek tiri", "Kakek/Nenek tiri"),
        "step"
      )
    case "SC":
      return make(
        pick(g, "Stepson", "Stepdaughter", "Stepchild"),
        "Anak tiri",
        "step"
      )
    case "PSC":
      return make(
        pick(g, "Stepbrother", "Stepsister", "Step-sibling"),
        "Saudara tiri",
        "step"
      )
    case "CSP":
      return make(
        pick(g, "Co-father-in-law", "Co-mother-in-law", "Co-parent-in-law"),
        "Besan"
      )
    case "PBS":
    case "SPB": {
      // Married to a parent's older sibling: Pakde/Bude, like the sibling.
      const sib = pattern === "PBS" ? steps[1] : null
      const older = sib ? olderThan(graph, sib.to, sib.from) : null
      return make(
        `${pick(g, "Uncle", "Aunt", "Aunt/Uncle")} by marriage`,
        older ? pick(g, "Pakde", "Bude", "Pakde/Bude") : pick(g, "Om", "Tante", "Om/Tante")
      )
    }
    case "BCS":
    case "SBC":
      return make(
        `${pick(g, "Nephew", "Niece", "Niece/Nephew")} by marriage`,
        "Keponakan"
      )
    case "SBS":
    case "BSB":
      return make(cap(desc.path.replace(/^your /, "")), "Ipar")
  }
  return null
}

function extended(graph: FamilyGraph, steps: Step[]): Kinship {
  const desc = describePath(graph, steps)
  return {
    en: cap(desc.path.replace(/^your /, "")),
    id: cap(desc.pathId),
    ...desc,
    kind: "extended",
    generation: generationOf(steps),
  }
}

function generationOf(steps: Step[]) {
  let gen = 0
  for (const s of steps) gen += s.kind === "P" ? 1 : s.kind === "C" ? -1 : 0
  return gen
}

// ---------------------------------------------------------------- paths

/** Shortest chain of parent/child/spouse links, preferring blood links. */
export function shortestPath(graph: FamilyGraph, from: string, to: string): Step[] | null {
  const COST: Record<"P" | "C" | "S", number> = { P: 1, C: 1, S: 1.25 }
  const dist = new Map<string, number>([[from, 0]])
  const prev = new Map<string, Step>()
  const done = new Set<string>()
  const queue: string[] = [from]
  while (queue.length) {
    queue.sort((a, b) => dist.get(a)! - dist.get(b)!)
    const cur = queue.shift()!
    if (done.has(cur)) continue
    done.add(cur)
    if (cur === to) break
    const edges: [StepKind, string][] = [
      ...graph.parentsOf(cur).map((n) => ["P", n] as [StepKind, string]),
      ...graph.childrenOf(cur).map((n) => ["C", n] as [StepKind, string]),
      ...graph.spousesOf(cur).map((n) => ["S", n] as [StepKind, string]),
    ]
    for (const [kind, next] of edges) {
      const d = dist.get(cur)! + COST[kind as "P" | "C" | "S"]
      if (d < (dist.get(next) ?? Infinity)) {
        dist.set(next, d)
        prev.set(next, { kind, from: cur, to: next })
        queue.push(next)
      }
    }
  }
  if (!prev.has(to)) return null
  const raw: Step[] = []
  for (let at = to; at !== from; at = prev.get(at)!.from) raw.unshift(prev.get(at)!)
  return compress(raw)
}

/** Parent then child (not back to the same person) reads as "sibling". */
function compress(steps: Step[]): Step[] {
  const out: Step[] = []
  for (let i = 0; i < steps.length; i++) {
    const a = steps[i]
    const b = steps[i + 1]
    if (a.kind === "P" && b?.kind === "C" && b.to !== a.from) {
      out.push({ kind: "B", from: a.from, to: b.to })
      i++
    } else out.push(a)
  }
  return out
}

function climb(graph: FamilyGraph, from: string, ancestor: string, gens: number): Step[] {
  const chain = findDescentChain(graph, ancestor, from, gens) // ancestor … from
  const steps: Step[] = []
  for (let i = chain.length - 1; i > 0; i--)
    steps.push({ kind: "P", from: chain[i], to: chain[i - 1] })
  return steps
}

function descend(graph: FamilyGraph, ancestor: string, to: string, gens: number): Step[] {
  const chain = findDescentChain(graph, ancestor, to, gens)
  const steps: Step[] = []
  for (let i = 0; i < chain.length - 1; i++)
    steps.push({ kind: "C", from: chain[i], to: chain[i + 1] })
  return steps
}

/** A chain ancestor → … → descendant of exactly `gens` parent links. */
function findDescentChain(graph: FamilyGraph, ancestor: string, desc: string, gens: number): string[] {
  if (gens === 0) return [desc]
  for (const p of graph.parentsOf(desc)) {
    const up = graph.ancestry(p)
    if (p === ancestor && gens === 1) return [ancestor, desc]
    if (up.get(ancestor) === gens - 1) return [...findDescentChain(graph, ancestor, p, gens - 1), desc]
  }
  return [ancestor, desc]
}

/** Both have two known parents and share exactly one of them. */
function isHalf(graph: FamilyGraph, a: string, b: string) {
  return (
    graph.parentsOf(a).length >= 2 &&
    graph.parentsOf(b).length >= 2 &&
    !graph.isFullSibling(a, b) &&
    graph.parentsOf(a).some((p) => graph.isParent(p, b))
  )
}

function olderThan(graph: FamilyGraph, a: string, b: string): boolean | null {
  const ta = graph.birthTime(a)
  const tb = graph.birthTime(b)
  if (ta === null || tb === null || ta === tb) return null
  return ta < tb
}

function describePath(graph: FamilyGraph, steps: Step[]): { path: string; pathId: string } {
  const en: string[] = []
  const id: string[] = []
  for (const s of steps) {
    const g = graph.genderOf(s.to)
    switch (s.kind) {
      case "P":
        en.push(pick(g, "father", "mother", "parent"))
        id.push(pick(g, "ayah", "ibu", "orang tua"))
        break
      case "C":
        en.push(pick(g, "son", "daughter", "child"))
        id.push(pick(g, "anak laki-laki", "anak perempuan", "anak"))
        break
      case "S":
        en.push(pick(g, "husband", "wife", "spouse"))
        id.push(pick(g, "suami", "istri", "pasangan"))
        break
      case "B": {
        const older = olderThan(graph, s.to, s.from)
        const half = isHalf(graph, s.from, s.to)
        const age = older === null ? "" : older ? "older " : "younger "
        en.push(`${half ? "half-" : age}${pick(g, "brother", "sister", "sibling")}`)
        if (half) {
          const shared = graph.parentsOf(s.from).find((p) => graph.isParent(p, s.to))!
          id.push(pick(graph.genderOf(shared), "saudara seayah", "saudara seibu", "saudara tiri"))
        } else {
          const base = older === null ? "saudara" : older ? "kakak" : "adik"
          id.push(`${base}${pick(g, " laki-laki", " perempuan", "")}`)
        }
        break
      }
    }
  }
  const rev = [...id].reverse()
  const pathId =
    rev.length <= 2
      ? rev.join(" ")
      : `${rev.slice(0, -2).map((w) => `${w} dari `).join("")}${rev.slice(-2).join(" ")}`
  return { path: `your ${en.join("'s ")}`, pathId }
}
