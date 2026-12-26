import { test } from "node:test"
import assert from "node:assert/strict"
import { findProblems, layoutTree, NODE_W } from "@/lib/family/layout"
import { family, sampleFamily } from "./helpers"

const lay = (f: ReturnType<typeof family>) => {
  const people = f.store.members.filter((m) => !m.archived)
  return layoutTree(people, f.store.relationships, { selfId: f.tree.selfMemberId })
}
const at = (layout: ReturnType<typeof layoutTree>, id: string) => layout.people.find((p) => p.id === id)!

test("sample family: nothing crosses; my whole blood line is drawn", () => {
  const f = sampleFamily()
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  // Both grandparent couples, my wife's parents and my son's in-laws all have
  // in-law families; only one of those can't be beside its marriage here
  // (my parents' and my own both need the same spot), so it's a badge.
  assert.equal(l.badges.length, 1)
  const g = f.graph()
  const drawn = new Set(l.connectors.map((c) => c.childId))
  for (const id of g.ancestry(f.ids.me).keys())
    if (g.parentsOf(id).length) assert.ok(drawn.has(id), `${g.get(id)!.name} has a line`)
  assert.ok(drawn.has(f.ids.menantu)) // son's wife's father is beside them
  // Generations: grandparents above parents above me above my son.
  assert.ok(at(l, f.ids.kakekA).y < at(l, f.ids.budi).y)
  assert.equal(at(l, f.ids.budi).y, at(l, f.ids.ani).y)
  assert.ok(at(l, f.ids.me).y < at(l, f.ids.anak).y)
  // Spouses sit side by side, joined by a line.
  assert.equal(Math.abs(at(l, f.ids.me).x - at(l, f.ids.wife).x), NODE_W + 56)
  assert.ok(l.spouseLines.some((s) => [s.a, s.b].sort().join() === [f.ids.me, f.ids.wife].sort().join()))
})

test("siblings are ordered oldest to youngest", () => {
  const f = family()
    .person("p", "M").person("q", "F").married("p", "q")
    .person("young", "F", "2000-01-01").person("old", "M", "1990-01-01").person("mid", "F", "1995-01-01")
    .parents("young", "p", "q").parents("old", "p", "q").parents("mid", "p", "q")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  assert.ok(at(l, f.ids.old).x < at(l, f.ids.mid).x && at(l, f.ids.mid).x < at(l, f.ids.young).x)
})

test("a person with two spouses sits between them, each family under its own couple", () => {
  const f = family()
    .person("dad", "M").person("w1", "F").person("w2", "F")
    .person("a", "F").person("b", "M")
    .married("dad", "w1").married("dad", "w2")
    .parents("a", "dad", "w1").parents("b", "dad", "w2")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  assert.deepEqual(l.badges, [])
  const xs = ["w1", "dad", "w2"].map((k) => at(l, f.ids[k]).x).sort((x, y) => x - y)
  assert.equal(at(l, f.ids.dad).x, xs[1])
  const ca = l.connectors.find((c) => c.childId === f.ids.a)!
  const cb = l.connectors.find((c) => c.childId === f.ids.b)!
  assert.notEqual(ca.points[0].x, cb.points[0].x) // different junctions
})

test("three spouses: the extra marriage becomes a badge, not a crossing line", () => {
  const f = family()
    .person("x", "M").person("s1", "F").person("s2", "F").person("s3", "F")
    .married("x", "s1").married("x", "s2").married("x", "s3")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  assert.ok(l.badges.some((b) => b.kind === "spouse"))
})

test("parents not marked as married still sit together (dashed line)", () => {
  const f = family().person("a", "M").person("b", "F").person("c").parents("c", "a", "b")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  assert.equal(l.spouseLines.length, 1)
  assert.equal(l.spouseLines[0].married, false)
})

test("cousin marriage and remarriage never produce crossings", () => {
  const f = family()
    .person("g1", "M").person("g2", "F").married("g1", "g2")
    .person("s1", "M").person("s2", "F").parents("s1", "g1", "g2").parents("s2", "g1", "g2")
    .person("w1", "F").person("h2", "M").married("s1", "w1").married("s2", "h2")
    .person("c1", "M").person("c2", "F").parents("c1", "s1", "w1").parents("c2", "s2", "h2")
    .married("c1", "c2")
    .person("kid").parents("kid", "c1", "c2")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
})

test("an in-law family with its own ancestors is placed beside the marriage", () => {
  const f = family()
    .person("a1", "M").person("a2", "F").married("a1", "a2")
    .person("h", "M").person("hs", "F").parents("h", "a1", "a2").parents("hs", "a1", "a2")
    .person("b0", "M").person("b0w", "F").married("b0", "b0w")
    .person("b1", "M").person("b2", "F").married("b1", "b2").parents("b1", "b0", "b0w")
    .person("w", "F").person("ws", "M").parents("w", "b1", "b2").parents("ws", "b1", "b2")
    .married("h", "w")
    .person("kid").parents("kid", "h", "w")
  const l = lay(f)
  assert.deepEqual(findProblems(l), [])
  assert.deepEqual(l.badges, [])
})

test("random families: never a crossing or overlap", () => {
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
  for (let round = 0; round < 60; round++) {
    const f = family()
    const keys: string[] = []
    const add = (g: "M" | "F") => {
      const k = `p${keys.length}`
      f.person(k, g, `${1900 + Math.floor(rnd() * 120)}-01-01`)
      keys.push(k)
      return k
    }
    const couples: [string, string][] = []
    const a = add("M"), b = add("F")
    f.married(a, b)
    couples.push([a, b])
    const size = 8 + Math.floor(rnd() * 40)
    while (keys.length < size) {
      const [p, q] = couples[Math.floor(rnd() * couples.length)]
      const kid = add(rnd() < 0.5 ? "M" : "F")
      f.parents(kid, p, q)
      const r = rnd()
      if (r < 0.45) {
        // Marries someone new, sometimes with their own parents in the tree.
        const spouse = add(f.store.members.find((m) => m.id === f.ids[kid])!.gender === "MALE" ? "F" : "M")
        f.married(kid, spouse)
        couples.push([kid, spouse])
        if (rnd() < 0.4) {
          const sp1 = add("M"), sp2 = add("F")
          f.married(sp1, sp2).parents(spouse, sp1, sp2)
          if (rnd() < 0.5) f.parents(add("F"), sp1, sp2)
        }
        if (rnd() < 0.1) {
          const second = add("F")
          f.married(kid, second)
          couples.push([kid, second])
        }
      }
    }
    const l = lay(f)
    assert.deepEqual(findProblems(l), [], `round ${round}`)
  }
})

test("empty and single-person trees", () => {
  assert.deepEqual(layoutTree([], []).people, [])
  const f = family().person("solo")
  const l = lay(f)
  assert.equal(l.people.length, 1)
  assert.deepEqual(findProblems(l), [])
})
