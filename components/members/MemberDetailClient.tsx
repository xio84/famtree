"use client"

import { useState } from "react"
import { api } from "@/lib/api"
import { MemberForm } from "./MemberForm"
import type { MemberData, MemberFormValues } from "@/types"
import { useRouter } from "next/navigation"
import { dateFormValues, type DateColumns } from "@/lib/family/dates"

interface MemberDetailClientProps {
  member: Pick<MemberData, "id" | "name" | "nickname" | "gender" | "photoUrl" | "notes"> & DateColumns
}

export function MemberDetailClient({ member }: MemberDetailClientProps) {
  const router = useRouter()
  const [saved, setSaved] = useState(false)

  async function handleSubmit(values: MemberFormValues) {
    await api.members.update(member.id, values)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    router.refresh()
  }

  return (
    <div className="max-w-lg mx-auto px-6 py-10">
      <div className="flex items-center gap-3 mb-8">
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">
          ← Back
        </button>
        <h1 className="text-2xl font-bold text-gray-900">Edit Person</h1>
        {saved && <span className="text-sm text-green-600 ml-auto">Saved</span>}
      </div>
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
        <MemberForm
          defaultValues={{
            name: member.name,
            nickname: member.nickname ?? "",
            gender: member.gender as MemberFormValues["gender"],
            ...dateFormValues(member),
            notes: member.notes ?? "",
            photoUrl: member.photoUrl ?? "",
          }}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  )
}
