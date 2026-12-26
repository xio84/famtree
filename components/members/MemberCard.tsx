"use client"

import { useState } from "react"
import type { MemberData, RelativeKind } from "@/types"
import type { FamilyGraph } from "@/lib/family/graph"
import { describeKinship } from "@/lib/family/kinship"
import { birthOf, deathOf, formatPartial, isDeceased } from "@/lib/family/dates"

interface MemberCardProps {
  member: MemberData
  members: MemberData[]
  graph: FamilyGraph
  selfId: string | null
  onClose?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onSetSelf?: () => void
  onFocus?: (id: string) => void
  /** Make `otherId` this person's parent / child / spouse / sibling. */
  onRelate?: (kind: RelativeKind, otherId: string) => Promise<string[] | void>
  onUnrelate?: (otherId: string) => Promise<void>
  /** Open the add-person form for a new relative of this person. */
  onAddRelative?: (kind: RelativeKind) => void
}

const KINDS: { kind: RelativeKind; label: string }[] = [
  { kind: "parent", label: "Parent" },
  { kind: "child", label: "Child" },
  { kind: "spouse", label: "Spouse" },
  { kind: "sibling", label: "Sibling" },
]

export function MemberCard({
  member,
  members,
  graph,
  selfId,
  onClose,
  onEdit,
  onDelete,
  onSetSelf,
  onFocus,
  onRelate,
  onUnrelate,
  onAddRelative,
}: MemberCardProps) {
  const isSelf = selfId === member.id
  const birth = birthOf(member)
  const death = deathOf(member)
  const kinship = selfId && !isSelf ? describeKinship(graph, selfId, member.id) : null
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown"

  const groups: { label: string; ids: string[]; removable: boolean }[] = [
    { label: "Parents", ids: graph.parentsOf(member.id), removable: true },
    { label: "Spouses", ids: graph.spousesOf(member.id), removable: true },
    { label: "Children", ids: graph.childrenOf(member.id), removable: true },
    { label: "Siblings", ids: graph.siblingsOf(member.id), removable: false },
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400 font-medium uppercase tracking-wide">Person</span>
        {onClose && (
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">
            ×
          </button>
        )}
      </div>
      {member.photoUrl && (
        <img src={member.photoUrl} alt={member.name} className="w-20 h-20 rounded-full object-cover mx-auto" />
      )}
      <div className="text-center">
        <p className="font-semibold text-gray-900">
          {member.name}
          {isSelf && (
            <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-white align-middle">
              You
            </span>
          )}
        </p>
        {member.nickname && <p className="text-xs text-gray-500">“{member.nickname}”</p>}
      </div>
      {birth && <p className="text-xs text-gray-500 text-center">Born {formatPartial(birth)}</p>}
      {isDeceased(member) && (
        <p className="text-xs text-gray-500 text-center">
          {death ? `Died ${formatPartial(death)}` : "Deceased"}
        </p>
      )}
      {kinship && (
        <div className="rounded-lg bg-blue-50 px-3 py-2 text-center">
          <p className="text-sm font-semibold text-blue-800">
            Your {kinship.en} · {kinship.id}
          </p>
          <p className="text-[11px] text-blue-700 mt-0.5">{kinship.path}</p>
          <p className="text-[11px] text-blue-600 italic">{kinship.pathId}</p>
        </div>
      )}
      {selfId && !isSelf && !kinship && (
        <p className="text-center text-xs text-gray-400">Not connected to you in this tree yet</p>
      )}
      {member.notes && <p className="text-sm text-gray-600 border-t border-gray-100 pt-2">{member.notes}</p>}

      <div className="flex gap-2">
        {onEdit && (
          <button
            onClick={onEdit}
            className="flex-1 text-center text-xs rounded-lg border border-gray-200 py-1.5 hover:bg-gray-50 transition text-gray-700"
          >
            Edit
          </button>
        )}
        {onDelete && (
          <button
            onClick={onDelete}
            className="flex-1 text-xs rounded-lg border border-red-200 py-1.5 hover:bg-red-50 transition text-red-600"
          >
            Remove
          </button>
        )}
      </div>
      {onSetSelf && (
        <button
          onClick={onSetSelf}
          disabled={isSelf}
          className="text-xs rounded-lg border border-amber-300 py-1.5 hover:bg-amber-50 transition text-amber-700 disabled:opacity-50 disabled:hover:bg-transparent"
        >
          {isSelf ? "This is you" : "This is me"}
        </button>
      )}

      <div className="border-t border-gray-100 pt-3 flex flex-col gap-2">
        <span className="text-xs text-gray-400 font-medium uppercase tracking-wide">Family</span>
        {groups.map((g) =>
          g.ids.length === 0 ? null : (
            <div key={g.label}>
              <p className="text-[11px] font-medium text-gray-500">{g.label}</p>
              <ul className="flex flex-col">
                {g.ids.map((id) => (
                  <li key={id} className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => onFocus?.(id)}
                      className="truncate text-left text-sm text-gray-800 hover:text-blue-600"
                    >
                      {nameOf(id)}
                    </button>
                    {g.removable && onUnrelate && (
                      <button
                        onClick={() => onUnrelate(id)}
                        title={`Remove the link between ${member.name} and ${nameOf(id)}`}
                        className="text-gray-300 hover:text-red-500 text-sm leading-none"
                      >
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
        {onRelate && <LinkExisting member={member} members={members} onRelate={onRelate} />}
        {onAddRelative && (
          <div>
            <p className="text-[11px] font-medium text-gray-500 mb-1">Add a new person as their…</p>
            <div className="grid grid-cols-2 gap-1.5">
              {KINDS.map(({ kind, label }) => (
                <button
                  key={kind}
                  onClick={() => onAddRelative(kind)}
                  className="rounded-lg border border-gray-200 py-1 text-xs text-gray-700 hover:bg-gray-50"
                >
                  + {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** "Set [someone already in the tree] as their [parent/child/spouse/sibling]". */
function LinkExisting({
  member,
  members,
  onRelate,
}: {
  member: MemberData
  members: MemberData[]
  onRelate: NonNullable<MemberCardProps["onRelate"]>
}) {
  const [kind, setKind] = useState<RelativeKind>("child")
  const [otherId, setOtherId] = useState("")
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const others = members
    .filter((m) => m.id !== member.id)
    .sort((a, b) => a.name.localeCompare(b.name))
  const cls =
    "rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!otherId) return
    setBusy(true)
    setMessage(null)
    try {
      const notes = await onRelate(kind, otherId)
      setMessage({ ok: true, text: (notes ?? []).join(" ") || "Linked." })
      setOtherId("")
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't link them." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <p className="text-[11px] font-medium text-gray-500">Link someone already in the tree</p>
      <select value={otherId} onChange={(e) => setOtherId(e.target.value)} className={cls}>
        <option value="">Choose a person…</option>
        {others.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.nickname ? ` (${m.nickname})` : ""}
          </option>
        ))}
      </select>
      <div className="flex gap-1.5">
        <span className="self-center text-xs text-gray-500">as their</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as RelativeKind)} className={`${cls} flex-1`}>
          {KINDS.map(({ kind, label }) => (
            <option key={kind} value={kind}>
              {label.toLowerCase()}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!otherId || busy}
          className="rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Link
        </button>
      </div>
      {message && (
        <p className={`text-[11px] ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p>
      )}
    </form>
  )
}
