"use client"

import { useState } from "react"
import type { MemberFormValues } from "@/types"
import { Gender } from "@/app/generated/prisma/enums"
import { PhotoUpload } from "./PhotoUpload"

interface MemberFormProps {
  defaultValues?: Partial<MemberFormValues>
  onSubmit: (values: MemberFormValues) => Promise<void>
  onCancel?: () => void
  submitLabel?: string
}

export function MemberForm({
  defaultValues,
  onSubmit,
  onCancel,
  submitLabel = "Save",
}: MemberFormProps) {
  const [values, setValues] = useState<MemberFormValues>({
    name: defaultValues?.name ?? "",
    nickname: defaultValues?.nickname ?? "",
    gender: defaultValues?.gender ?? Gender.UNKNOWN,
    birthDate: defaultValues?.birthDate ?? "",
    deathDate: defaultValues?.deathDate ?? "",
    notes: defaultValues?.notes ?? "",
    photoUrl: defaultValues?.photoUrl ?? "",
  })
  const [deceased, setDeceased] = useState(!!defaultValues?.deathDate)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function set<K extends keyof MemberFormValues>(key: K, value: MemberFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const clean: MemberFormValues = {
        name: values.name,
        nickname: values.nickname ?? "",
        gender: values.gender,
        // "" clears a field on edit; the API stores it as empty.
        birthDate: values.birthDate ?? "",
        deathDate: deceased ? (values.deathDate ?? "") : "",
        notes: values.notes ?? "",
        photoUrl: values.photoUrl ?? "",
      }
      await onSubmit(clean)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.")
    } finally {
      setLoading(false)
    }
  }

  const inputCls =
    "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <PhotoUpload currentUrl={values.photoUrl} onUpload={(url) => set("photoUrl", url)} />

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Full name *</label>
        <input
          required
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
          className={inputCls}
          placeholder="First Last"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Nickname / what you call them</label>
        <input
          value={values.nickname ?? ""}
          onChange={(e) => set("nickname", e.target.value)}
          className={inputCls}
          placeholder="e.g. Kak Oi, Tante Rini"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Gender</label>
        <select
          value={values.gender}
          onChange={(e) => set("gender", e.target.value as Gender)}
          className={inputCls}
        >
          <option value={Gender.UNKNOWN}>Unknown</option>
          <option value={Gender.MALE}>Male</option>
          <option value={Gender.FEMALE}>Female</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Birth date</label>
        <input
          type="date"
          value={values.birthDate ?? ""}
          onChange={(e) => set("birthDate", e.target.value)}
          className={inputCls}
        />
      </div>

      <div>
        <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
          <input
            type="checkbox"
            checked={deceased}
            onChange={(e) => {
              setDeceased(e.target.checked)
              if (!e.target.checked) set("deathDate", "")
            }}
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          Deceased
        </label>
        {deceased && (
          <div className="mt-2">
            <label className="block text-xs font-medium text-gray-700 mb-1">Death date</label>
            <input
              type="date"
              value={values.deathDate ?? ""}
              onChange={(e) => set("deathDate", e.target.value)}
              className={inputCls}
            />
          </div>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Notes</label>
        <textarea
          rows={3}
          value={values.notes ?? ""}
          onChange={(e) => set("notes", e.target.value)}
          className={`${inputCls} resize-none`}
          placeholder="Any additional notes…"
        />
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      <div className="flex gap-3 mt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg border border-gray-200 py-2 text-sm text-gray-700 hover:bg-gray-50 transition"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={loading}
          className="flex-1 rounded-lg bg-blue-600 text-white text-sm font-medium py-2 hover:bg-blue-700 disabled:opacity-60 transition"
        >
          {loading ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  )
}
