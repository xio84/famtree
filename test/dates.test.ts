import { test } from "node:test"
import assert from "node:assert/strict"
import {
  comparePartial,
  dateColumnsFromInput,
  formatPartial,
  lifeSpan,
  parseDateInput,
  toDateInput,
  birthOf,
} from "@/lib/family/dates"

test("parses year, year-month and full dates; rejects impossible ones", () => {
  assert.deepEqual(parseDateInput("1951"), { year: 1951, month: null, day: null })
  assert.deepEqual(parseDateInput("1951-03"), { year: 1951, month: 3, day: null })
  assert.deepEqual(parseDateInput("1951-03-03"), { year: 1951, month: 3, day: 3 })
  assert.equal(parseDateInput(""), null)
  assert.equal(parseDateInput(null), null)
  assert.throws(() => parseDateInput("1951-13"), /month/)
  assert.throws(() => parseDateInput("1951-02-30"), /real date/)
  assert.throws(() => parseDateInput("51"), /isn't a date/)
  assert.deepEqual(parseDateInput("2024-02-29"), { year: 2024, month: 2, day: 29 })
})

test("formats the known parts, with circa", () => {
  assert.equal(formatPartial({ year: 1951, month: 3, day: 3, circa: true }), "c. 3 Mar 1951")
  assert.equal(formatPartial({ year: 1948, month: null, day: null, circa: true }), "c. 1948")
  assert.equal(formatPartial({ year: 2026, month: 12, day: null, circa: false }), "Dec 2026")
  assert.equal(toDateInput({ year: 1951, month: 3, day: null, circa: false }), "1951-03")
})

test("life spans for the tree cards", () => {
  assert.equal(lifeSpan(dateColumnsFromInput({ birthDate: "1948", birthCirca: true, deceased: true })), "c.1948–?")
  assert.equal(lifeSpan(dateColumnsFromInput({ birthDate: "1955", deathDate: "2026-12" })), "1955–2026")
  assert.equal(lifeSpan(dateColumnsFromInput({ deceased: true })), "Deceased")
  assert.equal(lifeSpan(dateColumnsFromInput({ birthDate: "1990-05-01" })), "1990")
  assert.equal(lifeSpan({}), "")
})

test("input becomes columns, with a sortable stand-in date", () => {
  const c = dateColumnsFromInput({ birthDate: "1951-03", birthCirca: true })
  assert.equal(c.birthYear, 1951)
  assert.equal(c.birthMonth, 3)
  assert.equal(c.birthDay, null)
  assert.equal(c.birthCirca, true)
  assert.equal((c.birthDate as Date).toISOString().slice(0, 10), "1951-03-01")
  // A death date marks the person deceased; deceased=false clears the death date.
  assert.equal(dateColumnsFromInput({ deathDate: "2026-12" }).deceased, true)
  const alive = dateColumnsFromInput({ deceased: false })
  assert.equal(alive.deceased, false)
  assert.equal(alive.deathYear, null)
  assert.equal(alive.deathDate, null)
  // Clearing a date clears its circa flag too.
  assert.equal(dateColumnsFromInput({ birthDate: "" }).birthCirca, false)
  // Old rows with only a full date still read.
  assert.deepEqual(birthOf({ birthDate: new Date("1960-01-02T00:00:00Z") }), { year: 1960, month: 1, day: 2, circa: false })
  // Year 0050-style dates keep their year.
  assert.equal((dateColumnsFromInput({ birthDate: "0050" }).birthDate as Date).getUTCFullYear(), 50)
})

test("older / younger only when the known parts settle it", () => {
  const p = (s: string) => ({ ...parseDateInput(s)!, circa: false })
  assert.ok(comparePartial(p("1951"), p("1953"))! < 0)
  assert.equal(comparePartial(p("1951"), p("1951-06")), null)
  assert.ok(comparePartial(p("1951-03"), p("1951-06"))! < 0)
  assert.equal(comparePartial(p("1951-03"), p("1951-03-02")), null)
  assert.equal(comparePartial(null, p("1951")), null)
})
