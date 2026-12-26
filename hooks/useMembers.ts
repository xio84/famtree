"use client"

import { useEffect, useState, useCallback } from "react"
import { api } from "@/lib/api"
import type { MemberData, MemberFormValues } from "@/types"

export function useMembers(treeId: string) {
  const [loaded, setLoaded] = useState<{ treeId: string; members: MemberData[] }>({
    treeId: "",
    members: [],
  })
  const isLoading = !!treeId && loaded.treeId !== treeId
  const members = isLoading ? [] : loaded.members
  const setMembers = (fn: (prev: MemberData[]) => MemberData[]) =>
    setLoaded((l) => ({ ...l, members: fn(l.members) }))

  useEffect(() => {
    if (!treeId) return
    let live = true
    api.members.list(treeId).then(({ members }) => live && setLoaded({ treeId, members }))
    return () => {
      live = false
    }
  }, [treeId])

  const addMember = useCallback(
    async (values: MemberFormValues) => {
      const member = await api.members.create(treeId, values)
      setMembers((prev) => [...prev, member])
    },
    [treeId]
  )

  const removeMember = useCallback(async (id: string) => {
    await api.members.delete(id)
    setMembers((prev) => prev.filter((m) => m.id !== id))
  }, [])

  const updateMember = useCallback(async (id: string, values: Partial<MemberFormValues>) => {
    const updated = await api.members.update(id, values)
    setMembers((prev) => prev.map((m) => (m.id === id ? updated : m)))
  }, [])

  return { members, addMember, removeMember, updateMember, isLoading }
}
