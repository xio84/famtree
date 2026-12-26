import { test } from "node:test"
import assert from "node:assert/strict"
import { describeKinship, kinshipLabel } from "@/lib/family/kinship"
import { family, sampleFamily } from "./helpers"

const f = sampleFamily()
const g = f.graph()
const rel = (key: string, from = "me") => describeKinship(g, f.ids[from], f.ids[key])!

test("direct line in English and Indonesian", () => {
  assert.equal(rel("budi").en, "Father")
  assert.equal(rel("budi").id, "Ayah")
  assert.equal(rel("ani").id, "Ibu")
  assert.equal(rel("kakekB").en, "Grandfather")
  assert.equal(rel("nenekB").id, "Nenek")
  assert.equal(rel("anak").en, "Son")
  assert.equal(rel("cucu").en, "Granddaughter")
  assert.equal(rel("cucu").id, "Cucu")
  assert.equal(rel("me", "cucu").en, "Grandfather")
  assert.equal(rel("kakekA", "anak").en, "Great-Grandfather")
  assert.equal(rel("kakekA", "anak").id, "Kakek buyut")
  assert.equal(rel("kakekA", "cucu").en, "Great-Great-Grandfather")
})

test("siblings use kakak/adik by birth order", () => {
  const k = rel("kakak")
  assert.equal(k.en, "Sister")
  assert.equal(k.id, "Kakak perempuan")
  assert.equal(k.path, "your older sister")
  assert.equal(rel("me", "kakak").id, "Adik laki-laki")
})

test("aunts and uncles: Pakde/Bude for older, Om/Tante for younger", () => {
  assert.equal(rel("pakde").en, "Uncle")
  assert.equal(rel("pakde").id, "Pakde") // father's older brother
  assert.equal(rel("pakde").path, "your father's older brother")
  assert.equal(rel("pakde").pathId, "kakak laki-laki ayah")
  assert.equal(rel("tante").id, "Bude") // mother's older sister
  assert.equal(rel("om").en, "Uncle")
  assert.equal(rel("om").id, "Om") // mother's younger brother
  assert.equal(rel("om").path, "your mother's younger brother")
  assert.equal(rel("kakekB", "kakak").generation, 2)
})

test("cousins, removed cousins and nieces", () => {
  const s = rel("sepupu")
  assert.equal(s.en, "Cousin")
  assert.equal(s.id, "Sepupu")
  assert.equal(s.path, "your father's older brother's daughter")
  assert.equal(s.pathId, "anak perempuan dari kakak laki-laki ayah")
  assert.equal(rel("sepupu2").en, "Cousin")
  assert.equal(rel("anak", "sepupu").en, "Cousin Once Removed")
  assert.equal(rel("anak", "sepupu").id, "Keponakan") // cousin's son, one generation down
  assert.equal(rel("sepupu", "anak").id, "Tante") // father's cousin, one generation up
  assert.equal(rel("anak", "kakak").en, "Nephew")
  assert.equal(rel("anak", "kakak").id, "Keponakan")
  assert.equal(rel("kakak", "anak").en, "Aunt")
  assert.equal(rel("cucu", "kakak").en, "Grandniece")
  assert.equal(rel("pakde", "anak").en, "Great-Uncle")
  assert.equal(rel("pakde", "anak").id, "Kakek")
  assert.equal(rel("cucu", "sepupu").en, "Cousin Twice Removed")
  assert.equal(rel("cucu", "sepupu").id, "Cucu")
})

test("spouse and in-laws", () => {
  assert.equal(rel("wife").en, "Wife")
  assert.equal(rel("wife").id, "Istri")
  assert.equal(rel("mertuaL").en, "Father-in-law")
  assert.equal(rel("mertuaP").id, "Ibu mertua")
  assert.equal(rel("ipar").en, "Brother-in-law")
  assert.equal(rel("ipar").id, "Adik ipar") // younger than wife
  assert.equal(rel("me", "ipar").en, "Brother-in-law")
  assert.equal(rel("me", "ipar").id, "Kakak ipar")
  assert.equal(rel("menantu").en, "Daughter-in-law")
  assert.equal(rel("menantu").id, "Menantu")
  assert.equal(rel("besan").en, "Co-father-in-law")
  assert.equal(rel("besan").id, "Besan")
  assert.equal(rel("istriOm").en, "Aunt by marriage")
  assert.equal(rel("istriOm").id, "Tante")
  assert.equal(rel("istriOm").path, "your mother's younger brother's wife")
  // Married to a parent's older sibling: Pakde/Bude.
  const t = family()
    .person("dad", "M", "1960-01-01").person("aunt", "F", "1955-01-01").person("g", "M")
    .person("husband", "M", "1954-01-01").person("me", "M")
    .parents("dad", "g").parents("aunt", "g").parents("me", "dad").married("aunt", "husband")
  const k = describeKinship(t.graph(), t.ids.me, t.ids.husband)!
  assert.equal(k.en, "Uncle by marriage")
  assert.equal(k.id, "Pakde")
  assert.equal(rel("ani", "wife").en, "Mother-in-law")
})

test("step relations", () => {
  const t = family()
    .person("dad", "M")
    .person("mum", "F")
    .person("stepmum", "F")
    .person("me", "M")
    .person("stepsis", "F")
    .parents("me", "dad", "mum")
    .married("dad", "stepmum")
    .parents("stepsis", "stepmum")
  const gg = t.graph()
  const r = (a: string, b: string) => describeKinship(gg, t.ids[a], t.ids[b])!
  assert.equal(r("me", "stepmum").en, "Stepmother")
  assert.equal(r("me", "stepmum").id, "Ibu tiri")
  assert.equal(r("stepmum", "me").en, "Stepson")
  assert.equal(r("me", "stepsis").en, "Stepsister")
  assert.equal(r("me", "stepsis").id, "Saudara tiri")
})

test("half-siblings", () => {
  const t = family()
    .person("dad", "M")
    .person("mum", "F")
    .person("mum2", "F")
    .person("me", "M")
    .person("half", "F")
    .parents("me", "dad", "mum")
    .parents("half", "dad", "mum2")
  const gg = t.graph()
  const k = describeKinship(gg, t.ids.me, t.ids.half)!
  assert.equal(k.en, "Half-sister")
  assert.equal(k.id, "Saudara seayah")
})

test("anything further is described by the chain of links", () => {
  const k = rel("sepupu2", "wife") // wife → husband's mother's brother's son
  assert.equal(k.kind, "extended")
  assert.equal(k.path, "your husband's mother's younger brother's son")
  assert.equal(k.en, "Husband's mother's younger brother's son")
  assert.match(k.id, /^Anak laki-laki dari adik laki-laki dari ibu suami$/)
})

test("unrelated, unknown and self", () => {
  const t = family().person("a").person("b")
  assert.equal(describeKinship(t.graph(), t.ids.a, t.ids.b), null)
  assert.equal(describeKinship(g, f.ids.me, "nope"), null)
  assert.equal(rel("me").kind, "self")
  assert.equal(kinshipLabel(g, f.ids.me, f.ids.om), "Your Uncle")
  assert.equal(kinshipLabel(g, f.ids.me, f.ids.me), null)
})

test("unknown gender and dates fall back to neutral words", () => {
  const t = family().person("p").person("c").person("d").parents("c", "p").parents("d", "p")
  const gg = t.graph()
  const k = describeKinship(gg, t.ids.c, t.ids.d)!
  assert.equal(k.en, "Sibling")
  assert.equal(k.id, "Saudara kandung")
  assert.equal(describeKinship(gg, t.ids.c, t.ids.p)!.en, "Parent")
})
