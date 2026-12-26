import type { Gender, MemberData } from "@/types"
import { MemoryStore } from "@/lib/family/memory-store"
import { FamilyService } from "@/lib/family/service"
import { FamilyGraph } from "@/lib/family/graph"
import { dateColumnsFromInput } from "@/lib/family/dates"

export const USER = "user-1"

/**
 * Builds a tree from a compact description so tests read like a family chart:
 *   person("budi", "M", "1960-01-01"); parents("oksi", "budi", "ani"); married("budi", "ani")
 */
export function family() {
  const store = new MemoryStore()
  const tree = store.addTree(USER, "Test family")
  const ids: Record<string, string> = {}
  const api = {
    store,
    tree,
    ids,
    service: new FamilyService(store, USER),
    /** `birth` may be "1990-01-01", "1990-03" or "1990", with "c." in front for circa. */
    person(key: string, g: "M" | "F" | "?" = "?", birth?: string) {
      const gender: Gender = g === "M" ? "MALE" : g === "F" ? "FEMALE" : "UNKNOWN"
      const now = new Date()
      const circa = !!birth?.startsWith("c.")
      const cols = dateColumnsFromInput({ birthDate: birth?.replace(/^c\./, "") ?? null, birthCirca: circa })
      const m: MemberData = {
        id: store.nextId(),
        treeId: tree.id,
        name: key[0].toUpperCase() + key.slice(1),
        nickname: null,
        gender,
        birthYear: cols.birthYear ?? null,
        birthMonth: cols.birthMonth ?? null,
        birthDay: cols.birthDay ?? null,
        birthCirca: circa,
        deathYear: null,
        deathMonth: null,
        deathDay: null,
        deathCirca: false,
        deceased: false,
        birthDate: (cols.birthDate as Date | null) ?? null,
        deathDate: null,
        notes: null,
        photoUrl: null,
        x: null,
        y: null,
        archived: false,
        createdAt: now,
        updatedAt: now,
      }
      store.members.push(m)
      ids[key] = m.id
      return api
    },
    parents(child: string, ...parentKeys: string[]) {
      for (const p of parentKeys)
        void store.createLink({ type: "PARENT_CHILD", parentId: ids[p], childId: ids[child] })
      return api
    },
    married(a: string, b: string) {
      void store.createLink({ type: "SPOUSE", spouse1Id: ids[a], spouse2Id: ids[b] })
      return api
    },
    self(key: string) {
      tree.selfMemberId = ids[key]
      return api
    },
    graph() {
      return new FamilyGraph(
        store.members.filter((m) => !m.archived),
        store.relationships
      )
    },
  }
  return api
}

/**
 * Oksi's sample family (fictional names), three generations each side:
 *
 *   kakekA ─ nenekA          kakekB ─ nenekB
 *        │                         │
 *   ┌────┴──────┐         ┌────────┼─────────┐
 * pakde  budi ─ ani      tante   om ─ istriOm
 * (1955) (1960) (1962)   (1958)  (1965)
 *   │       │                      │
 * sepupu  ┌─┴─────┐             sepupu2
 *         kakak  me ─ wife ─(parents: mertuaL, mertuaP)
 *         (1988) (1990)   └ ipar (wife's brother)
 *                 │
 *               anak ─ menantu (parents: besan)
 *                 │
 *               cucu
 */
export function sampleFamily() {
  return family()
    .person("kakekA", "M", "1930-01-01")
    .person("nenekA", "F", "1932-01-01")
    .person("kakekB", "M", "1931-01-01")
    .person("nenekB", "F", "1933-01-01")
    .person("pakde", "M", "1955-01-01")
    .person("budi", "M", "1960-01-01")
    .person("ani", "F", "1962-01-01")
    .person("tante", "F", "1958-01-01")
    .person("om", "M", "1965-01-01")
    .person("istriOm", "F", "1966-01-01")
    .person("sepupu", "F", "1985-01-01")
    .person("sepupu2", "M", "1995-01-01")
    .person("kakak", "F", "1988-01-01")
    .person("me", "M", "1990-01-01")
    .person("wife", "F", "1991-01-01")
    .person("mertuaL", "M", "1963-01-01")
    .person("mertuaP", "F", "1964-01-01")
    .person("ipar", "M", "1994-01-01")
    .person("anak", "M", "2015-01-01")
    .person("menantu", "F", "2016-01-01")
    .person("besan", "M", "1990-06-01")
    .person("cucu", "F", "2040-01-01")
    .married("kakekA", "nenekA")
    .married("kakekB", "nenekB")
    .parents("pakde", "kakekA", "nenekA")
    .parents("budi", "kakekA", "nenekA")
    .married("budi", "ani")
    .parents("ani", "kakekB", "nenekB")
    .parents("tante", "kakekB", "nenekB")
    .parents("om", "kakekB", "nenekB")
    .married("om", "istriOm")
    .parents("sepupu", "pakde")
    .parents("sepupu2", "om", "istriOm")
    .parents("kakak", "budi", "ani")
    .parents("me", "budi", "ani")
    .married("me", "wife")
    .married("mertuaL", "mertuaP")
    .parents("wife", "mertuaL", "mertuaP")
    .parents("ipar", "mertuaL", "mertuaP")
    .parents("anak", "me", "wife")
    .married("anak", "menantu")
    .parents("menantu", "besan")
    .parents("cucu", "anak", "menantu")
    .self("me")
}
