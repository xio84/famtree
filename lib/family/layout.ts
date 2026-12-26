import { FamilyGraph, type Link, type Person } from "./graph"

/*
 * Family tree layout.
 *
 * Generations sit on rows. Spouses (and co-parents) sit side by side in a
 * "unit"; a person with two spouses sits between them. Children hang from the
 * middle of their parents' line on right-angled connectors.
 *
 * Lines never cross: every connector is checked against the ones already
 * drawn, and a link that can't be drawn cleanly (for example a second family
 * whose in-laws already sit elsewhere) becomes a small badge on the person
 * ("Child of A & B", "Married to C") instead of a line across the tree.
 *
 * In-law families are placed right beside the child who married in, so in a
 * typical tree both sides of a marriage are joined by real lines.
 */

export const NODE_W = 144
export const NODE_H = 112
export const SPOUSE_GAP = 56
export const UNIT_GAP = 56
export const GEN_HEIGHT = 230
const BUS_OFFSETS = [0, -16, 16, -32, 32, -48, 48]

export interface Point {
  x: number
  y: number
}
/** An axis-aligned piece of a drawn line. */
export interface Segment {
  a: Point
  b: Point
}

export interface LaidOutPerson {
  id: string
  x: number // top-left
  y: number
  generation: number
}

export interface Connector {
  id: string
  familyId: string
  parentIds: string[]
  childId: string
  /** Polyline from the parents' junction to the top of the child. */
  points: Point[]
}

export interface SpouseLine {
  id: string
  a: string
  b: string
  married: boolean
  points: Point[]
}

export type Badge =
  | { kind: "parents"; personId: string; ids: string[] }
  | { kind: "spouse"; personId: string; ids: string[] }

export interface TreeLayout {
  people: LaidOutPerson[]
  connectors: Connector[]
  spouseLines: SpouseLine[]
  badges: Badge[]
}

interface Unit {
  id: number
  members: string[] // left to right
  gen: number
  center: number
  parentFamily?: Family // primary: the family this unit hangs under
  children: Unit[] // ordered
}

interface Family {
  id: string
  unit: Unit
  parents: string[] // 1 or 2 (adjacent in the unit)
  children: string[] // every child of these parents
}

interface Join {
  unit: Unit // unit holding the married-in child
  member: string // that child
  family: Family // the child's own parents' family (drawn beside)
}

export function layoutTree(
  people: Person[],
  links: Link[],
  options: { selfId?: string | null } = {}
): TreeLayout {
  const graph = new FamilyGraph(people, links)
  // Badges on "me" and my ancestors cost a little more, so my own blood
  // line gets the real lines when something has to give.
  const near = new Set<string>()
  if (options.selfId && graph.has(options.selfId))
    graph.ancestry(options.selfId).forEach((_, id) => near.add(id))
  const badgeCount = (l: TreeLayout) =>
    l.badges.reduce((n, b) => n + b.ids.length * (near.has(b.personId) ? 1.25 : 1), 0)
  const ids = people.map((p) => p.id)
  if (ids.length === 0) return { people: [], connectors: [], spouseLines: [], badges: [] }
  const gen = assignGenerations(graph, ids)

  // Where each in-law family goes is a choice; try the options and keep the
  // layout with the fewest links shown as badges. Small trees are searched
  // exhaustively, bigger ones greedily. Usually the first try already wins.
  const ancestryCache = new Map<string, number>()
  let best = build(graph, ids, gen, { reverse: false, levels: [], ancestryCache })
  if (badgeCount(best.layout) === 0) return best.layout
  const maxLevels = best.joinLevels
  const combos = maxLevels.reduce((n, l) => n * (l + 1), 1)
  const consider = (plan: Plan) => {
    const trial = build(graph, ids, gen, plan)
    if (badgeCount(trial.layout) < badgeCount(best.layout)) best = trial
  }
  // Each try costs about one pass over the tree; keep big trees snappy.
  const tries = Math.min(64, Math.max(6, Math.floor(6000 / ids.length)))
  if (combos * 2 <= tries) {
    for (const reverse of [false, true])
      for (let n = 0; n < combos; n++) {
        const levels: number[] = []
        let rest = n
        for (const l of maxLevels) {
          levels.push(rest % (l + 1))
          rest = Math.floor(rest / (l + 1))
        }
        if (n > 0 || reverse) consider({ reverse, levels, ancestryCache })
      }
  } else {
    let budget = tries
    for (const reverse of [false, true])
      for (const forward of [true, false]) {
        const idx = maxLevels.map((_, i) => i)
        if (!forward) idx.reverse()
        for (const j of idx)
          for (let level = 1; level <= maxLevels[j] && budget-- > 0; level++) {
            const levels = [...best.plan.levels]
            levels[j] = level
            consider({ reverse, levels, ancestryCache })
          }
      }
  }
  return best.layout
}

interface Plan {
  reverse: boolean // consider in-law joins in reverse order
  levels: number[] // per join: how many generations above the lowest anchor
  ancestryCache: Map<string, number> // shared across tries of one layout
}

function build(
  graph: FamilyGraph,
  ids: string[],
  gen: Map<string, number>,
  plan: Plan
): { layout: TreeLayout; plan: Plan; joinLevels: number[] } {

  // ------------------------------------------------------------ units
  const chainOf = new Map<string, string[]>()
  const pairKind = new Map<string, "married" | "coparent">()
  ids.forEach((id) => chainOf.set(id, [id]))
  const degree = (id: string) => {
    const c = chainOf.get(id)!
    const i = c.indexOf(id)
    return (i > 0 ? 1 : 0) + (i < c.length - 1 ? 1 : 0)
  }
  const join = (a: string, b: string, kind: "married" | "coparent") => {
    if (gen.get(a) !== gen.get(b)) return false
    const A = chainOf.get(a)!
    const B = chainOf.get(b)!
    if (A === B || degree(a) >= 2 || degree(b) >= 2) return false
    const left = A[A.length - 1] === a ? A : [...A].reverse()
    const right = B[0] === b ? B : [...B].reverse()
    const merged = [...left, ...right]
    merged.forEach((id) => chainOf.set(id, merged))
    pairKind.set(pairKey(a, b), kind)
    return true
  }
  const remoteSpouses: [string, string][] = []
  for (const id of ids)
    for (const s of graph.spousesOf(id))
      if (id < s && !join(id, s, "married")) remoteSpouses.push([id, s])
  for (const id of ids) {
    const ps = graph.parentsOf(id)
    if (ps.length === 2 && !graph.areSpouses(ps[0], ps[1])) join(ps[0], ps[1], "coparent")
  }

  const units: Unit[] = []
  const unitOf = new Map<string, Unit>()
  for (const id of ids) {
    if (unitOf.has(id)) continue
    const u: Unit = { id: units.length, members: chainOf.get(id)!, gen: gen.get(id)!, center: 0, children: [] }
    units.push(u)
    u.members.forEach((m) => unitOf.set(m, u))
  }
  const adjacent = (a: string, b: string) => {
    const u = unitOf.get(a)!
    if (u !== unitOf.get(b)) return false
    return Math.abs(u.members.indexOf(a) - u.members.indexOf(b)) === 1
  }

  // ------------------------------------------------------------ families
  const families = new Map<string, Family>()
  const familyOfChild = new Map<string, Family>()
  const missingParentBadge = new Map<string, string[]>() // child -> undrawn parents
  for (const child of ids) {
    const ps = graph.parentsOf(child)
    if (ps.length === 0) continue
    let parents: string[]
    if (ps.length >= 2 && adjacent(ps[0], ps[1])) parents = [ps[0], ps[1]]
    else {
      // Parents who aren't side by side: hang from the one a generation up.
      const near = ps.find((p) => gen.get(p)! === gen.get(child)! - 1) ?? ps[0]
      parents = [near]
      const rest = ps.filter((p) => p !== near)
      if (rest.length) missingParentBadge.set(child, rest)
    }
    const key = familyKey(parents)
    let fam = families.get(key)
    if (!fam) {
      fam = { id: key, unit: unitOf.get(parents[0])!, parents, children: [] }
      families.set(key, fam)
    }
    fam.children.push(child)
    familyOfChild.set(child, fam)
  }

  // ------------------------------------------------------------ primary parents
  const ancestrySize = (id: string) => {
    let n = plan.ancestryCache.get(id)
    if (n === undefined) plan.ancestryCache.set(id, (n = graph.ancestry(id).size))
    return n
  }
  const joins: Join[] = []
  for (const u of units) {
    const options = u.members
      .map((m) => ({ m, fam: familyOfChild.get(m) }))
      .filter((o): o is { m: string; fam: Family } => !!o.fam && o.fam.unit.gen < u.gen)
    if (options.length === 0) continue
    // The side with the deeper ancestry is the trunk; the other side's
    // family is drawn beside it.
    options.sort((a, b) => ancestrySize(b.m) - ancestrySize(a.m))
    u.parentFamily = options[0].fam
    for (const o of options.slice(1)) joins.push({ unit: u, member: o.m, family: o.fam })
  }
  const parentUnit = (u: Unit) => u.parentFamily?.unit
  const rootOf = (u: Unit): Unit => {
    let r = u
    for (let p = parentUnit(r); p; p = parentUnit(r)) r = p
    return r
  }

  // ------------------------------------------------------------ joins & pulls
  const insertAfter = new Map<Unit, Unit[]>()
  const claimed = new Set<Unit>()
  const firstChild = new Map<Unit, Unit>()
  const lastChild = new Map<Unit, Unit>()
  const orientVote = new Map<Unit, { id: string; side: "left" | "right" }>()
  const vote = (u: Unit, id: string, side: "left" | "right") => {
    if (!orientVote.has(u)) orientVote.set(u, { id, side })
  }
  const joinLevels = joins.map(() => 0)
  const order = joins.map((_, i) => i)
  if (plan.reverse) order.reverse()
  for (const ji of order) {
    const j = joins[ji]
    const t2 = rootOf(j.family.unit)
    if (t2 === rootOf(j.unit) || claimed.has(t2)) continue
    // Anchor: the in-law tree goes right after this unit's subtree. Lowest
    // choice: the highest ancestor still at or below the in-law tree's top
    // row; the plan may lift it further up the line.
    let anchor = j.unit
    for (let p = parentUnit(anchor); p && p.gen >= t2.gen; p = parentUnit(anchor)) anchor = p
    for (let p = parentUnit(anchor); p; p = parentUnit(p)) joinLevels[ji]++
    for (let k = 0; k < (plan.levels[ji] ?? 0) && parentUnit(anchor); k++) anchor = parentUnit(anchor)!
    // The joining child must be on the right edge of its tree, and the
    // in-law family on the left edge of theirs. Skip if another join already
    // needs those edges; its links then fall back to badges if need be.
    const lasts: [Unit, Unit][] = []
    for (let x = j.unit; ; ) {
      const p = parentUnit(x)
      if (!p) break
      lasts.push([p, x])
      if (x === anchor) break
      x = p
    }
    const firsts: [Unit, Unit][] = []
    for (let x = j.family.unit; x !== t2; x = parentUnit(x)!) firsts.push([parentUnit(x)!, x])
    const clash =
      lasts.some(([p, x]) => lastChild.has(p) && lastChild.get(p) !== x) ||
      firsts.some(([p, x]) => firstChild.has(p) && firstChild.get(p) !== x)
    if (clash) continue
    claimed.add(t2)
    insertAfter.set(anchor, [...(insertAfter.get(anchor) ?? []), t2])
    lasts.forEach(([p, x]) => lastChild.set(p, x))
    firsts.forEach(([p, x]) => firstChild.set(p, x))
    vote(j.unit, j.member, "right")
    for (const [p, x] of lasts) vote(p, x.parentFamily!.parents.at(-1)!, "right")
    vote(j.family.unit, j.family.parents[0], "left")
    for (const [p, x] of firsts) vote(p, x.parentFamily!.parents[0], "left")
  }
  for (const [u, v] of orientVote) {
    const i = u.members.indexOf(v.id)
    const onRightHalf = i > (u.members.length - 1) / 2
    if ((v.side === "right") !== onRightHalf && i !== (u.members.length - 1) / 2)
      u.members.reverse()
  }

  // ------------------------------------------------------------ child order
  const famPos = (f: Family) =>
    f.parents.reduce((s, p) => s + f.unit.members.indexOf(p), 0) / f.parents.length
  const birth = (id: string) => graph.birthTime(id) ?? Number.POSITIVE_INFINITY
  for (const u of units) if (u.parentFamily) u.parentFamily.unit.children.push(u)
  for (const u of units) {
    const childMember = (c: Unit) => c.members.find((m) => familyOfChild.get(m) === c.parentFamily)!
    u.children.sort((a, b) => {
      const fa = famPos(a.parentFamily!)
      const fb = famPos(b.parentFamily!)
      if (fa !== fb) return fa - fb
      const ba = birth(childMember(a))
      const bb = birth(childMember(b))
      if (ba !== bb) return ba - bb
      return graph.get(childMember(a))!.name.localeCompare(graph.get(childMember(b))!.name)
    })
    const first = firstChild.get(u)
    const last = lastChild.get(u)
    if (first) u.children = [first, ...u.children.filter((c) => c !== first)]
    if (last && last !== first) u.children = [...u.children.filter((c) => c !== last), last]
  }

  // ------------------------------------------------------------ placement
  const width = (u: Unit) => u.members.length * NODE_W + (u.members.length - 1) * SPOUSE_GAP
  const rightEdge = new Map<number, number>() // gen -> rightmost occupied x
  const placed = new Set<Unit>()
  const memberX = (id: string) => {
    const u = unitOf.get(id)!
    return u.center - width(u) / 2 + u.members.indexOf(id) * (NODE_W + SPOUSE_GAP) + NODE_W / 2
  }
  const secondaryKidsOf = new Map<Unit, string[]>()
  for (const j of joins) secondaryKidsOf.set(j.family.unit, [...(secondaryKidsOf.get(j.family.unit) ?? []), j.member])

  const place = (u: Unit): Unit[] => {
    if (placed.has(u)) return []
    placed.add(u)
    const group: Unit[] = []
    for (const c of u.children) group.push(...place(c))
    const xs = u.children.filter((c) => placed.has(c)).map((c) => c.center)
    for (const m of secondaryKidsOf.get(u) ?? [])
      if (placed.has(unitOf.get(m)!)) xs.push(memberX(m))
    const half = width(u) / 2
    const edge = rightEdge.get(u.gen)
    const minCenter = edge === undefined ? -Infinity : edge + UNIT_GAP + half
    let center = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : minCenter
    if (!Number.isFinite(center)) center = half
    if (center < minCenter) {
      const shift = minCenter - center
      for (const g of group) g.center += shift
      for (const g of group)
        rightEdge.set(g.gen, Math.max(rightEdge.get(g.gen) ?? -Infinity, g.center + width(g) / 2))
      center = minCenter
    }
    u.center = center
    rightEdge.set(u.gen, Math.max(rightEdge.get(u.gen) ?? -Infinity, center + half))
    group.push(u)
    for (const t of insertAfter.get(u) ?? []) group.push(...place(t))
    return group
  }
  const roots = units
    .filter((u) => !u.parentFamily && !claimed.has(u))
    .sort((a, b) => a.gen - b.gen || a.id - b.id)
  for (const r of roots) place(r)
  for (const u of units) place(u) // anything left (bad data)

  // ------------------------------------------------------------ output
  const pos = new Map<string, LaidOutPerson>()
  for (const u of units) {
    const left = u.center - width(u) / 2
    u.members.forEach((id, i) =>
      pos.set(id, { id, x: left + i * (NODE_W + SPOUSE_GAP), y: u.gen * GEN_HEIGHT, generation: u.gen })
    )
  }

  const rows = new Map<number, LaidOutPerson[]>()
  for (const p of pos.values()) rows.set(p.generation, [...(rows.get(p.generation) ?? []), p])

  const spouseLines: SpouseLine[] = []
  for (const u of units)
    for (let i = 0; i < u.members.length - 1; i++) {
      const a = u.members[i]
      const b = u.members[i + 1]
      const y = pos.get(a)!.y + NODE_H / 2
      spouseLines.push({
        id: `sp-${pairKey(a, b)}`,
        a,
        b,
        married: pairKind.get(pairKey(a, b)) === "married",
        points: [
          { x: pos.get(a)!.x + NODE_W, y },
          { x: pos.get(b)!.x, y },
        ],
      })
    }

  // Connectors, accepted one family at a time only if they cross nothing.
  const accepted = new SegmentIndex()
  for (const l of spouseLines)
    for (const seg of toSegments(l.points)) accepted.add(familyKey([l.a, l.b]), seg)
  const connectors: Connector[] = []
  const undrawnParents = new Map<string, Set<string>>()
  const noteUndrawn = (child: string, parents: string[]) => {
    const set = undrawnParents.get(child) ?? new Set<string>()
    parents.forEach((p) => set.add(p))
    undrawnParents.set(child, set)
  }
  for (const [child, rest] of missingParentBadge) noteUndrawn(child, rest)

  const primaryKids = (f: Family) =>
    f.children.filter((c) => unitOf.get(c)!.parentFamily === f && gen.get(c) === f.unit.gen + 1)
  const ordered = [...families.values()].sort((a, b) => a.unit.gen - b.unit.gen)
  const tryDraw = (f: Family, kids: string[], strict: boolean) => {
    if (kids.length === 0) return true
    const j = junction(f)
    const rowBottom = f.unit.gen * GEN_HEIGHT + NODE_H
    const midGap = rowBottom + (GEN_HEIGHT - NODE_H) / 2
    for (const off of BUS_OFFSETS) {
      const busY = midGap + off
      const paths = kids.map((c) => {
        const p = pos.get(c)!
        return [j, { x: j.x, y: busY }, { x: p.x + NODE_W / 2, y: busY }, { x: p.x + NODE_W / 2, y: p.y }]
      })
      const segs = paths.flatMap(toSegments)
      if (segs.some((seg) => accepted.hits(f.id, seg))) continue
      if (strict && busOverStranger(f, j, kids)) continue
      segs.forEach((seg) => accepted.add(f.id, seg))
      kids.forEach((c, i) =>
        connectors.push({ id: `pc-${f.id}-${c}`, familyId: f.id, parentIds: f.parents, childId: c, points: simplify(paths[i]) })
      )
      return true
    }
    return false
  }
  const junction = (f: Family): Point => {
    if (f.parents.length === 2) {
      const [a, b] = f.parents.map((p) => pos.get(p)!)
      const left = a.x < b.x ? a : b
      return { x: left.x + NODE_W + SPOUSE_GAP / 2, y: left.y + NODE_H / 2 }
    }
    const p = pos.get(f.parents[0])!
    return { x: p.x + NODE_W / 2, y: p.y + NODE_H }
  }
  // A bus that runs above someone who isn't one of the family's children
  // reads as if they were. Checked for links added beside a tidy family.
  const busOverStranger = (f: Family, j: Point, kids: string[]) => {
    const xs = [j.x, ...kids.map((c) => pos.get(c)!.x + NODE_W / 2)]
    const lo = Math.min(...xs)
    const hi = Math.max(...xs)
    return (rows.get(f.unit.gen + 1) ?? []).some(
      (p) => !f.children.includes(p.id) && p.x + NODE_W > lo && p.x < hi
    )
  }

  for (const f of ordered) {
    const prim = primaryKids(f)
    if (!tryDraw(f, prim, false)) prim.forEach((c) => noteUndrawn(c, f.parents))
  }
  for (const f of ordered) {
    const prim = primaryKids(f)
    for (const c of f.children.filter((k) => !prim.includes(k))) {
      // A married-in child: draw a line from their own parents only if it
      // stays clear of everything else.
      const oneRowDown = gen.get(c) === f.unit.gen + 1
      if (!oneRowDown || !tryDraw(f, [c], true)) noteUndrawn(c, f.parents)
    }
  }

  const badges: Badge[] = []
  for (const [child, set] of undrawnParents) badges.push({ kind: "parents", personId: child, ids: [...set] })
  for (const [a, b] of remoteSpouses) {
    badges.push({ kind: "spouse", personId: a, ids: [b] })
    badges.push({ kind: "spouse", personId: b, ids: [a] })
  }

  return {
    layout: { people: ids.map((id) => pos.get(id)!), connectors, spouseLines, badges: mergeBadges(badges) },
    plan,
    joinLevels,
  }
}

// ---------------------------------------------------------------- generations

/**
 * Rows: a child sits one row below its lowest parent, spouses share a row,
 * and people with no parents in the tree are pulled down next to their
 * spouse or just above their children (which also keeps siblings level).
 */
function assignGenerations(graph: FamilyGraph, ids: string[]): Map<string, number> {
  const gen = new Map<string, number>(ids.map((id) => [id, 0]))
  const limit = ids.length * 4 + 10
  for (let round = 0; round < limit; round++) {
    let changed = false
    for (const id of ids) {
      for (const p of graph.parentsOf(id))
        if (gen.get(id)! < gen.get(p)! + 1) {
          gen.set(id, gen.get(p)! + 1)
          changed = true
        }
      for (const s of graph.spousesOf(id))
        if (gen.get(id)! < gen.get(s)!) {
          gen.set(id, gen.get(s)!)
          changed = true
        }
    }
    // Parentless people: as low as their spouses / children allow.
    for (const id of ids) {
      if (graph.parentsOf(id).length) continue
      const kids = graph.childrenOf(id).map((c) => gen.get(c)! - 1)
      const spouses = graph.spousesOf(id).map((s) => gen.get(s)!)
      const want = Math.max(...kids, ...spouses)
      if (Number.isFinite(want) && want > gen.get(id)!) {
        gen.set(id, want)
        changed = true
      }
    }
    if (!changed) break
  }
  const min = Math.min(...gen.values())
  for (const id of ids) gen.set(id, gen.get(id)! - min)
  return gen
}

// ---------------------------------------------------------------- geometry

/** Accepted line segments, bucketed by height so checks stay local. */
class SegmentIndex {
  private buckets = new Map<number, { owner: string; seg: Segment }[]>()
  private static SIZE = 64
  private keys(seg: Segment) {
    const [y1, y2] = span(seg.a.y, seg.b.y)
    const out: number[] = []
    for (let k = Math.floor((y1 - 1) / SegmentIndex.SIZE); k <= Math.floor((y2 + 1) / SegmentIndex.SIZE); k++)
      out.push(k)
    return out
  }
  add(owner: string, seg: Segment) {
    for (const k of this.keys(seg)) {
      const list = this.buckets.get(k) ?? []
      list.push({ owner, seg })
      this.buckets.set(k, list)
    }
  }
  /** Does `seg` meet a segment owned by someone else? */
  hits(owner: string, seg: Segment) {
    for (const k of this.keys(seg))
      for (const a of this.buckets.get(k) ?? []) if (a.owner !== owner && touches(seg, a.seg)) return true
    return false
  }
}

function toSegments(points: Point[]): Segment[] {
  const out: Segment[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (a.x === b.x && a.y === b.y) continue
    out.push({ a, b })
  }
  return out
}

function simplify(points: Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (last && last.x === p.x && last.y === p.y) continue
    out.push(p)
  }
  return out
}

const EPS = 0.5
const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a])

/** True when two axis-aligned segments meet or overlap anywhere. */
export function touches(s: Segment, t: Segment): boolean {
  const [sx1, sx2] = span(s.a.x, s.b.x)
  const [sy1, sy2] = span(s.a.y, s.b.y)
  const [tx1, tx2] = span(t.a.x, t.b.x)
  const [ty1, ty2] = span(t.a.y, t.b.y)
  return sx1 <= tx2 + EPS && tx1 <= sx2 + EPS && sy1 <= ty2 + EPS && ty1 <= sy2 + EPS
}

/**
 * Pairs of lines from different families (or spouse pairs) that cross or
 * overlap, plus people whose boxes overlap. Empty for every layout this
 * module returns; exported for tests.
 */
export function findProblems(layout: TreeLayout): string[] {
  const problems: string[] = []
  const owned: { owner: string; seg: Segment }[] = [
    ...layout.spouseLines.flatMap((l) =>
      toSegments(l.points).map((seg) => ({ owner: familyKey([l.a, l.b]), seg }))
    ),
    ...layout.connectors.flatMap((c) => toSegments(c.points).map((seg) => ({ owner: c.familyId, seg }))),
  ]
  for (let i = 0; i < owned.length; i++)
    for (let k = i + 1; k < owned.length; k++)
      if (owned[i].owner !== owned[k].owner && touches(owned[i].seg, owned[k].seg))
        problems.push(`lines of ${owned[i].owner} and ${owned[k].owner} meet`)
  const ps = layout.people
  for (let i = 0; i < ps.length; i++)
    for (let k = i + 1; k < ps.length; k++)
      if (Math.abs(ps[i].x - ps[k].x) < NODE_W && Math.abs(ps[i].y - ps[k].y) < NODE_H)
        problems.push(`${ps[i].id} overlaps ${ps[k].id}`)
  // No line may pass through a person's box (drops end at its top edge).
  for (const { owner, seg } of owned)
    for (const p of ps) {
      const [l, r, t, b] = [p.x + 1, p.x + NODE_W - 1, p.y + 1, p.y + NODE_H - 1]
      const box: Segment[] = [
        { a: { x: l, y: t }, b: { x: r, y: t } },
        { a: { x: l, y: b }, b: { x: r, y: b } },
        { a: { x: l, y: t }, b: { x: l, y: b } },
        { a: { x: r, y: t }, b: { x: r, y: b } },
      ]
      if (box.some((b) => touches(seg, b))) problems.push(`line of ${owner} runs through ${p.id}`)
    }
  return problems
}

function mergeBadges(badges: Badge[]): Badge[] {
  const map = new Map<string, Badge>()
  for (const b of badges) {
    const key = `${b.kind}:${b.personId}`
    const prev = map.get(key)
    if (prev) prev.ids = [...new Set([...prev.ids, ...b.ids])]
    else map.set(key, { ...b, ids: [...b.ids] })
  }
  return [...map.values()]
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
const familyKey = (parents: string[]) => [...parents].sort().join("+")
