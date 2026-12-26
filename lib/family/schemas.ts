import { z } from "zod"
import { isValidDateInput } from "./dates"

const date = z
  .string()
  .refine(isValidDateInput, "Use YYYY, YYYY-MM or YYYY-MM-DD with a real date")
  .nullable()
  .optional()

/** Person fields shared by the API routes and the MCP tools. */
export const personFields = {
  name: z.string().trim().min(1).max(200),
  nickname: z.string().max(100).nullable().optional(),
  gender: z.enum(["MALE", "FEMALE", "UNKNOWN"]).optional(),
  birthDate: date,
  birthCirca: z.boolean().optional(),
  deathDate: date,
  deathCirca: z.boolean().optional(),
  deceased: z.boolean().optional(),
  notes: z.string().max(5000).nullable().optional(),
  photoUrl: z.string().url().or(z.literal("")).nullable().optional(),
}

export const personSchema = z.object(personFields)
export const personPatchSchema = z.object(personFields).partial()

export const relativeKind = z.enum(["parent", "child", "spouse", "sibling"])

/** "" and null both mean "clear this field". */
export function cleanPerson<T extends Record<string, unknown>>(input: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input)) out[k] = v === "" ? null : v
  return out as T
}
