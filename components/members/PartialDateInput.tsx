"use client"

import { useState } from "react"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

interface PartialDateInputProps {
  label: string
  /** "YYYY", "YYYY-MM", "YYYY-MM-DD" or "" */
  value: string
  circa: boolean
  onChange: (value: string, circa: boolean) => void
}

/**
 * Day, month and year as separate fields, each optional except the year, so a
 * date can be "1951", "March 1951" or "3 March 1951", plus "circa".
 */
export function PartialDateInput({ label, value, circa, onChange }: PartialDateInputProps) {
  const [y0, m0, d0] = value.split("-")
  const [year, setYear] = useState(y0 ?? "")
  const [month, setMonth] = useState(m0 ? String(Number(m0)) : "")
  const [day, setDay] = useState(d0 ? String(Number(d0)) : "")

  const emit = (next: { year?: string; month?: string; day?: string; circa?: boolean }) => {
    const y = next.year ?? year
    const m = next.month ?? month
    const d = next.day ?? day
    const pad = (s: string) => s.padStart(2, "0")
    const v = !y ? "" : !m ? y : !d ? `${y}-${pad(m)}` : `${y}-${pad(m)}-${pad(d)}`
    onChange(v, next.circa ?? circa)
  }

  const cls =
    "rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"

  return (
    <div>
      <label className="block text-xs font-medium text-gray-700 mb-1">{label}</label>
      <div className="flex gap-2">
        <select
          aria-label={`${label} day`}
          value={day}
          disabled={!month}
          onChange={(e) => {
            setDay(e.target.value)
            emit({ day: e.target.value })
          }}
          className={`${cls} w-16 disabled:opacity-50`}
        >
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} month`}
          value={month}
          onChange={(e) => {
            setMonth(e.target.value)
            if (!e.target.value) setDay("")
            emit({ month: e.target.value, day: e.target.value ? day : "" })
          }}
          className={`${cls} w-20`}
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <input
          aria-label={`${label} year`}
          inputMode="numeric"
          placeholder="Year"
          maxLength={4}
          value={year}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "")
            setYear(v)
            emit({ year: v })
          }}
          className={`${cls} w-20`}
        />
        <label className="flex items-center gap-1 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={circa}
            onChange={(e) => emit({ circa: e.target.checked })}
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          circa
        </label>
      </div>
    </div>
  )
}
