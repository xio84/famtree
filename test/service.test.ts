import { test } from "node:test"
import assert from "node:assert/strict"
import { FamilyError, FamilyService } from "@/lib/family/service"
import { family, sampleFamily } from "./helpers"

test("relate sets a child, parent and spouse with validation", async () => {
  const f = family().person("me", "M", "1990-01-01").person("budi", "M", "2020-01-01").person("x", "F")
  const t = f.tree.id
  await f.service.relate(t, f.ids.me, "child", f.ids.budi)
  let g = f.graph()
  assert.deepEqual(g.childrenOf(f.ids.me), [f.ids.budi])

  await f.service.relate(t, "me", "spouse", "x") // names work as well as ids
  g = f.graph()
  assert.ok(g.areSpouses(f.ids.me, f.ids.x))

  await assert.rejects(() => f.service.relate(t, f.ids.budi, "child", f.ids.me), /ancestor/)
  await assert.rejects(() => f.service.relate(t, f.ids.me, "child", f.ids.budi), /already a parent/)
  await assert.rejects(() => f.service.relate(t, f.ids.me, "spouse", f.ids.me), /themselves/)
  await assert.rejects(() => f.service.relate(t, f.ids.me, "spouse", f.ids.budi), /descendant/)
})

test("a child can't get a third parent", async () => {
  const f = family().person("a").person("b").person("c").person("kid")
  const t = f.tree.id
  await f.service.relate(t, f.ids.kid, "parent", f.ids.a)
  await f.service.relate(t, f.ids.kid, "parent", f.ids.b)
  await assert.rejects(() => f.service.relate(t, f.ids.kid, "parent", f.ids.c), /two parents/)
})

test("siblings share parents, or get a placeholder parent", async () => {
  const f = family().person("dad", "M").person("me").person("sis", "F").person("x").person("y")
  const t = f.tree.id
  await f.service.relate(t, f.ids.me, "parent", f.ids.dad)
  await f.service.relate(t, f.ids.me, "sibling", f.ids.sis)
  let g = f.graph()
  assert.deepEqual(g.parentsOf(f.ids.sis), [f.ids.dad])

  const notes = await f.service.relate(t, f.ids.x, "sibling", f.ids.y)
  g = f.graph()
  assert.equal(g.parentsOf(f.ids.x).length, 1)
  assert.deepEqual(g.parentsOf(f.ids.x), g.parentsOf(f.ids.y))
  assert.match(notes.join(" "), /placeholder/)
  await assert.rejects(() => f.service.relate(t, f.ids.x, "sibling", f.ids.y), /already siblings/)
})

test("addPerson can link the new person in one step, and rolls back on a bad link", async () => {
  const f = family().person("me", "M").person("wife", "F")
  const t = f.tree.id
  const kid = await f.service.addPerson(t, { name: "Budi", gender: "MALE" }, { personId: f.ids.me, as: "child" })
  assert.deepEqual(f.graph().childrenOf(f.ids.me), [kid.id])
  await f.service.relate(t, kid.id, "parent", f.ids.wife)
  await assert.rejects(
    () => f.service.addPerson(t, { name: "Third" }, { personId: kid.id, as: "parent" }),
    /two parents/
  )
  assert.ok(!f.graph().people.some((p) => p.name === "Third"))
  await assert.rejects(() => f.service.addPerson(t, { name: "  " }), /name is required/)
})

test("unrelate removes direct links only", async () => {
  const f = sampleFamily()
  const t = f.tree.id
  assert.equal(await f.service.unrelate(t, f.ids.me, f.ids.wife), 1)
  assert.ok(!f.graph().areSpouses(f.ids.me, f.ids.wife))
  await assert.rejects(() => f.service.unrelate(t, f.ids.me, f.ids.kakak), /siblings through shared parents/)
})

test("person details and relationship to me", async () => {
  const f = sampleFamily()
  const t = f.tree.id
  const p = await f.service.person(t, "om")
  assert.equal(p.relationToMe?.en, "Uncle")
  assert.equal(p.spouses[0].name, "IstriOm")
  assert.equal(p.children[0].name, "Sepupu2")
  assert.deepEqual(p.siblings.map((s) => s.name).sort(), ["Ani", "Tante"])
  const r = await f.service.relationship(t, "mertuaP")
  assert.equal(r.kinship?.id, "Ibu mertua")
  const r2 = await f.service.relationship(t, "sepupu", "anak")
  assert.equal(r2.kinship?.en, "Father's Cousin")
  assert.equal(r2.kinship?.formal, "Cousin Once Removed")
})

test("relationship needs to know who 'me' is", async () => {
  const f = family().person("a").person("b")
  await assert.rejects(() => f.service.relationship(f.tree.id, "b"), /Set yourself first/)
  await f.service.setSelf(f.tree.id, "a")
  const r = await f.service.relationship(f.tree.id, "b")
  assert.equal(r.kinship, null)
})

test("name lookup: nickname, accents and ambiguity", async () => {
  const f = family().person("siti").person("sitiAminah")
  f.store.members[0].name = "Siti Rahayu"
  f.store.members[0].nickname = "Kak Oi"
  f.store.members[1].name = "Siti Aminah"
  const t = f.tree.id
  assert.equal((await f.service.resolvePerson(t, "kak oi")).name, "Siti Rahayu")
  assert.equal((await f.service.resolvePerson(t, "aminah")).name, "Siti Aminah")
  await assert.rejects(() => f.service.resolvePerson(t, "siti"), (e: FamilyError) => e.status === 409)
  await assert.rejects(() => f.service.resolvePerson(t, "joko"), (e: FamilyError) => e.status === 404)
  assert.equal((await f.service.findPeople(t, "SÍTI")).length, 2)
})

test("another user's tree is invisible", async () => {
  const f = sampleFamily()
  const other = new FamilyService(f.store, "someone-else")
  await assert.rejects(() => other.person(f.tree.id, f.ids.me), /Tree not found/)
  assert.deepEqual(await other.trees(), [])
  await assert.rejects(() => other.unlinkById(f.store.relationships[0].id), /not found/)
})

test("removing 'me' clears the self pointer", async () => {
  const f = sampleFamily()
  await f.service.removePerson(f.tree.id, f.ids.me)
  assert.equal(f.tree.selfMemberId, null)
  assert.ok(!f.graph().has(f.ids.me))
})

test("partial and approximate dates through the service", async () => {
  const f = family().person("parent", "F")
  const t = f.tree.id
  const safrizal = await f.service.addPerson(t, { name: "Safrizal", gender: "MALE", birthDate: "1948", birthCirca: true, deceased: true }, { personId: f.ids.parent, as: "child" })
  const sum = await f.service.addPerson(t, { name: "Muhammad Sum", gender: "MALE", birthDate: "1955", deathDate: "2026-12" }, { personId: f.ids.parent, as: "child" })
  const rahman = await f.service.addPerson(t, { name: "Rahmansyah", gender: "MALE", birthDate: "1951-03-03", birthCirca: true }, { personId: f.ids.parent, as: "child" })

  const p = await f.service.person(t, safrizal.id)
  assert.equal(p.birthDate, "1948")
  assert.equal(p.birthCirca, true)
  assert.equal(p.deceased, true)
  assert.equal(p.deathDate, null)
  assert.equal(p.lifespan, "b. c. 1948, deceased")
  assert.equal((await f.service.person(t, sum.id)).lifespan, "1955 – Dec 2026")
  assert.equal((await f.service.person(t, rahman.id)).lifespan, "b. c. 3 Mar 1951")

  // Older/younger from partial years: Safrizal (c.1948) is Sum's kakak.
  const r = await f.service.relationship(t, "Safrizal", "Muhammad Sum")
  assert.equal(r.kinship?.id, "Kakak laki-laki")

  // Update: narrow a year to a month, then mark alive again.
  await f.service.updatePerson(t, sum.id, { birthDate: "1955-08" })
  const s2 = await f.service.person(t, sum.id)
  assert.equal(s2.birthDate, "1955-08")
  assert.equal(s2.deathDate, "2026-12") // untouched
  await f.service.updatePerson(t, sum.id, { deceased: false })
  assert.equal((await f.service.person(t, sum.id)).deceased, false)
  await assert.rejects(() => f.service.updatePerson(t, sum.id, { birthDate: "1955-02-30" }), /real date/)
})
