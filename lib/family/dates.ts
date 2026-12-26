/**
 * Birth and death dates that may be only partly known: a year, a year and
 * month, or a full date, each optionally "circa" (approximate).
 *
 * Stored as separate year / month / day columns. The old birthDate /
 * deathDate columns are kept in sync as a sortable approximation (missing
 * parts become the 1st / January), so sorting and older app versions work.
 */

export interface PartialDate {
  year: number
  month: number | null
  day: number | null
  circa: boolean
}

/** The date columns a member row carries. */
export interface DateColumns {
  birthYear?: number | null
  birthMonth?: number | null
  birthDay?: number | null
  birthCirca?: boolean
  deathYear?: number | null
  deathMonth?: number | null
  deathDay?: number | null
  deathCirca?: boolean
  deceased?: boolean
  birthDate?: Date | string | null
  deathDate?: Date | string | null
}

const PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/

/**
 * Reads "1955", "1955-03" or "1955-03-03". Returns null for an empty value and
 * throws a readable message for anything invalid (month 13, 30 February…).
 */
export function parseDateInput(value: string | null | undefined): Omit<PartialDate, "circa"> | null {
  const s = (value ?? "").trim()
  if (!s) return null
  const m = PATTERN.exec(s)
  if (!m) throw new Error(`"${s}" isn't a date. Use YYYY, YYYY-MM or YYYY-MM-DD.`)
  const year = Number(m[1])
  const month = m[2] ? Number(m[2]) : null
  const day = m[3] ? Number(m[3]) : null
  if (year < 1 || year > 9999) throw new Error(`"${s}" has an impossible year.`)
  if (month !== null && (month < 1 || month > 12)) throw new Error(`"${s}" has an impossible month.`)
  if (day !== null && (day < 1 || day > daysIn(year, month!))) throw new Error(`"${s}" isn't a real date.`)
  return { year, month, day }
}

export const isValidDateInput = (value: string | null | undefined) => {
  try {
    parseDateInput(value)
    return true
  } catch {
    return false
  }
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** "1955", "1955-03" or "1955-03-03" (what the forms and the MCP use). */
export function toDateInput(p: PartialDate | null): string {
  if (!p) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return [String(p.year).padStart(4, "0"), p.month ? pad(p.month) : null, p.month && p.day ? pad(p.day) : null]
    .filter(Boolean)
    .join("-")
}

/** Sortable stand-in: missing month or day count as January / the 1st. */
export function toSortableDate(p: PartialDate | null): Date | null {
  if (!p) return null
  const d = new Date(Date.UTC(2000, (p.month ?? 1) - 1, p.day ?? 1))
  d.setUTCFullYear(p.year)
  return d
}

function fromColumns(
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
  circa: boolean | undefined,
  legacy: Date | string | null | undefined
): PartialDate | null {
  if (year != null) return { year, month: month ?? null, day: month != null ? (day ?? null) : null, circa: !!circa }
  if (!legacy) return null
  const d = new Date(legacy)
  if (Number.isNaN(d.getTime())) return null
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), circa: !!circa }
}

export const birthOf = (m: DateColumns) =>
  fromColumns(m.birthYear, m.birthMonth, m.birthDay, m.birthCirca, m.birthDate)
export const deathOf = (m: DateColumns) =>
  fromColumns(m.deathYear, m.deathMonth, m.deathDay, m.deathCirca, m.deathDate)
export const isDeceased = (m: DateColumns) => !!m.deceased || !!deathOf(m)

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "3 Mar 1951", "Mar 1951", "1951", with "c. " in front when approximate. */
export function formatPartial(p: PartialDate | null): string {
  if (!p) return ""
  const parts = [p.month && p.day ? String(p.day) : null, p.month ? MONTHS[p.month - 1] : null, String(p.year)]
  return `${p.circa ? "c. " : ""}${parts.filter(Boolean).join(" ")}`
}

/** Short life span for a tree card: "1955–2026", "c.1948–?", "b. 1990". */
export function lifeSpan(m: DateColumns): string {
  const b = birthOf(m)
  const d = deathOf(m)
  const y = (p: PartialDate | null) => (p ? `${p.circa ? "c." : ""}${p.year}` : "?")
  if (isDeceased(m)) return b || d ? `${y(b)}–${y(d)}` : "Deceased"
  return b ? y(b) : ""
}

/**
 * Who was born first, as far as the known parts tell: negative when `a` is
 * older, positive when younger, null when the dates can't settle it (missing,
 * or the same as far as both are known).
 */
export function comparePartial(a: PartialDate | null, b: PartialDate | null): number | null {
  if (!a || !b) return null
  if (a.year !== b.year) return a.year - b.year
  if (a.month == null || b.month == null) return null
  if (a.month !== b.month) return a.month - b.month
  if (a.day == null || b.day == null) return null
  return a.day === b.day ? null : a.day - b.day
}

/** Turns form / API / MCP input into the columns to store. */
export function dateColumnsFromInput(
  input: {
    birthDate?: string | null
    birthCirca?: boolean
    deathDate?: string | null
    deathCirca?: boolean
    deceased?: boolean
  },
  current?: DateColumns
): DateColumns {
  const out: DateColumns = {}
  if (input.birthDate !== undefined) {
    const p = parseDateInput(input.birthDate)
    out.birthYear = p?.year ?? null
    out.birthMonth = p?.month ?? null
    out.birthDay = p?.day ?? null
    if (!p) out.birthCirca = false
  }
  if (input.birthCirca !== undefined) out.birthCirca = input.birthCirca
  if (input.deathDate !== undefined) {
    const p = parseDateInput(input.deathDate)
    out.deathYear = p?.year ?? null
    out.deathMonth = p?.month ?? null
    out.deathDay = p?.day ?? null
    if (!p) out.deathCirca = false
    if (p) out.deceased = true
  }
  if (input.deathCirca !== undefined) out.deathCirca = input.deathCirca
  if (input.deceased !== undefined && !(input.deceased === false && out.deceased)) {
    out.deceased = input.deceased || out.deceased || false
    if (!out.deceased) {
      // Not deceased: no death date either.
      Object.assign(out, { deathYear: null, deathMonth: null, deathDay: null, deathCirca: false })
    }
  }
  // Keep the sortable dates in step with whatever is now stored.
  const merged = { ...current, ...out }
  if ("birthYear" in out || "birthMonth" in out || "birthDay" in out)
    out.birthDate = toSortableDate(birthOfColumns(merged))
  if ("deathYear" in out || "deathMonth" in out || "deathDay" in out)
    out.deathDate = toSortableDate(deathOfColumns(merged))
  return out
}

const birthOfColumns = (m: DateColumns) => fromColumns(m.birthYear, m.birthMonth, m.birthDay, m.birthCirca, null)
const deathOfColumns = (m: DateColumns) => fromColumns(m.deathYear, m.deathMonth, m.deathDay, m.deathCirca, null)

/** A member's dates as the edit form holds them. */
export function dateFormValues(m: DateColumns) {
  const b = birthOf(m)
  const d = deathOf(m)
  return {
    birthDate: toDateInput(b),
    birthCirca: b?.circa ?? false,
    deathDate: toDateInput(d),
    deathCirca: d?.circa ?? false,
    deceased: isDeceased(m),
  }
}
